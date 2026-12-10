import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { chatSchema } from "@/lib/validation";
import { getClientIp, hashIp, rateLimit } from "@/lib/rate-limit";
import { buildSystemPrompt } from "@/lib/chat/system-prompt";
import { getServiceClient } from "@/lib/supabase/admin";
import { whatsappLink } from "@/lib/whatsapp";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { sendLeadNotification } from "@/lib/notify";
import { createLead } from "@/lib/crm/records";
import { getServices, getSettings } from "@/lib/content";
import {
  BUDGET_STATUSES,
  TIMELINES,
  qualificationSummary,
  CHAT_LANGUAGES,
  type ChatLanguage,
  scoreLead,
  stageForScore,
  type BudgetStatus,
  type Timeline,
} from "@/lib/chat/qualify";

export const maxDuration = 60;

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 3;

function buildSaveLeadTool(serviceSlugs: string[]): Anthropic.Beta.BetaTool {
  return {
    name: "save_lead",
    description:
      "Save or update the visitor as a qualified lead for the SmartNexera sales team. Call it once the visitor has shared their name and a WhatsApp number or email and agreed to be contacted. Call it again later in the same chat if you learn more (timeline, budget, demo request); it updates the same lead. Use \"unknown\" or empty strings for anything the visitor has not told you. Never guess.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string", description: "Visitor's name" },
        whatsapp: { type: "string", description: "WhatsApp number in international format, or empty string" },
        email: { type: "string", description: "Email address, or empty string" },
        business_name: { type: "string", description: "Business name, or empty string" },
        industry: { type: "string", description: "Industry, or empty string" },
        country: { type: "string", description: "Country (e.g. Qatar, UAE, Saudi Arabia, Kuwait, Bahrain, Oman), or empty string" },
        needs: { type: "string", description: "One or two sentences on the visitor's problem and goal, in English" },
        recommended_service: {
          type: "string",
          enum: [...serviceSlugs, "none"],
          description: "The catalogue service that best fits, or none",
        },
        timeline: { type: "string", enum: [...TIMELINES], description: "When they want to start, as the visitor said it" },
        budget: { type: "string", enum: [...BUDGET_STATUSES], description: "has_budget only if they said they have budget set aside" },
        budget_note: { type: "string", description: "Budget in the visitor's words, or empty string" },
        decision_maker: { type: "string", enum: ["yes", "no", "unknown"], description: "Whether the visitor makes the buying decision" },
        demo_requested: { type: "boolean", description: "True if the visitor asked for a demo, meeting or call" },
        preferred_time: { type: "string", description: "Preferred day/time for the call or demo, or empty string" },
        language: {
          type: "string",
          enum: [...CHAT_LANGUAGES],
          description: "The language the visitor is chatting in (Roman Urdu counts as urdu, Hinglish as hindi)",
        },
      },
      required: [
        "name", "whatsapp", "email", "business_name", "industry", "country", "needs", "recommended_service",
        "timeline", "budget", "budget_note", "decision_maker", "demo_requested", "preferred_time", "language",
      ],
    },
  };
}

type LeadToolInput = {
  name: string;
  whatsapp: string;
  email: string;
  business_name: string;
  industry: string;
  country: string;
  needs: string;
  recommended_service: string;
  timeline: string;
  budget: string;
  budget_note: string;
  decision_maker: string;
  demo_requested: boolean;
  preferred_time: string;
  language: string;
};

const clip = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const minute = rateLimit(`chat:m:${ip}`, 12, 60 * 1000);
  const hour = rateLimit(`chat:h:${ip}`, 80, 60 * 60 * 1000);
  if (!minute.ok || !hour.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation" }, { status: 422 });
  }
  const input = parsed.data;
  const locale: Locale = isLocale(input.locale) ? input.locale : "en";
  const settings = await getSettings();
  const fallbackLink = whatsappLink(settings.whatsappNumber, "general", locale);

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "not_configured", whatsapp: fallbackLink }, { status: 503 });
  }

  const db = getServiceClient();
  const lastUser = input.messages[input.messages.length - 1];

  // Conversation logging (best effort)
  let conversationId = input.conversationId ?? null;
  if (db) {
    try {
      if (!conversationId) {
        const { data } = await db
          .from("conversations")
          .insert({ session_id: input.sessionId, locale: input.locale, page_url: input.pageUrl?.slice(0, 500) })
          .select("id")
          .single();
        conversationId = data?.id ?? null;
      }
      if (conversationId && lastUser.role === "user") {
        await db.from("messages").insert({ conversation_id: conversationId, role: "user", content: lastUser.content });
      }
    } catch (err) {
      console.error("[chat] logging failed", err);
    }
  }

  // A lead saved earlier in this chat is updated instead of duplicated.
  let leadId: string | null = null;
  if (db && conversationId) {
    const { data } = await db.from("conversations").select("lead_id").eq("id", conversationId).maybeSingle();
    leadId = (data?.lead_id as string | null) ?? null;
  }

  const client = new Anthropic();
  const [system, services] = await Promise.all([buildSystemPrompt(locale), getServices()]);
  const serviceSlugs = services.map((sv) => sv.slug);
  const saveLeadTool = buildSaveLeadTool(serviceSlugs);
  const messages: Anthropic.Beta.BetaMessageParam[] = input.messages.map((m) => ({ role: m.role, content: m.content }));
  let leadSaved = false;
  let reply = "";

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools: [saveLeadTool],
        tool_choice: { type: "auto" },
        messages,
      });

      if (response.stop_reason === "refusal") {
        reply = "";
        break;
      }

      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (text) reply = text;

      const toolUses = response.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
      );
      if (response.stop_reason !== "tool_use" || toolUses.length === 0 || round === MAX_TOOL_ROUNDS) break;

      messages.push({ role: "assistant", content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const tool of toolUses) {
        if (tool.name !== "save_lead") {
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Unknown tool", is_error: true });
          continue;
        }
        const lead = tool.input as Partial<LeadToolInput>;
        const name = clip(lead.name, 120);
        const whatsapp = clip(lead.whatsapp, 32);
        const email = clip(lead.email, 200);
        if (!name || (!whatsapp && !email)) {
          results.push({
            type: "tool_result",
            tool_use_id: tool.id,
            content: "Missing name or contact (WhatsApp or email). Ask the visitor for it.",
            is_error: true,
          });
          continue;
        }
        if (!db) {
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Lead storage unavailable. Ask the visitor to contact us on WhatsApp instead." });
          continue;
        }

        const timeline: Timeline = (TIMELINES as readonly string[]).includes(lead.timeline ?? "") ? (lead.timeline as Timeline) : "unknown";
        const budget: BudgetStatus = (BUDGET_STATUSES as readonly string[]).includes(lead.budget ?? "") ? (lead.budget as BudgetStatus) : "unknown";
        const recommended = lead.recommended_service && serviceSlugs.includes(lead.recommended_service) ? lead.recommended_service : null;
        const q = {
          hasContact: true,
          hasBusiness: Boolean(clip(lead.business_name, 160)),
          needClear: (clip(lead.needs, 1000)?.length ?? 0) >= 15,
          recommendedService: recommended,
          timeline,
          budget,
          decisionMaker: lead.decision_maker === "yes" ? true : lead.decision_maker === "no" ? false : null,
          demoRequested: lead.demo_requested === true,
          needs: clip(lead.needs, 1000),
          budgetNote: clip(lead.budget_note, 200),
          preferredTime: clip(lead.preferred_time, 120),
          language: (CHAT_LANGUAGES as readonly string[]).includes(lead.language ?? "") ? (lead.language as ChatLanguage) : null,
        };
        const { score, breakdown } = scoreLead(q);
        const summary = qualificationSummary(q, breakdown, score);
        const followUp = q.demoRequested ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null;

        if (leadId) {
          // Second call in the same chat: refresh the qualification on the same lead.
          const { data: current } = await db.from("leads").select("stage, score").eq("id", leadId).maybeSingle();
          const patch: Record<string, unknown> = { score, recommended_service: recommended };
          if (current?.stage === "new_lead" && stageForScore(score) === "qualified") patch.stage = "qualified";
          if (followUp) patch.next_follow_up_at = followUp;
          await db.from("leads").update(patch).eq("id", leadId);
          await db.from("lead_activities").insert({ lead_id: leadId, kind: "system", body: summary.slice(0, 8000), actor_label: "AI sales chat" });
          if (q.demoRequested) {
            await db.from("notifications").insert({
              kind: "demo_request",
              title: `Demo requested: ${clip(lead.business_name, 160) ?? name}`,
              body: q.preferredTime ? `Preferred time: ${q.preferredTime}` : "No preferred time given",
              link: `/admin/leads/${leadId}`,
            });
          }
          leadSaved = true;
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Lead updated. Continue helping the visitor." });
          continue;
        }

        const saved = await createLead(
          db,
          {
            name,
            phone: whatsapp,
            email,
            businessName: clip(lead.business_name, 160),
            industry: clip(lead.industry, 100),
            country: clip(lead.country, 60),
            service: recommended ? services.find((sv) => sv.slug === recommended)?.content.en.title ?? recommended : null,
            message: q.needs,
            sourceKey: "chatbot",
            consent: "inbound_enquiry",
            consentEvidence: `Agreed to be contacted in website chat${input.pageUrl ? ` on ${input.pageUrl.slice(0, 300)}` : ""}`,
            score,
            stage: stageForScore(score),
            nextFollowUpAt: followUp,
            extra: {
              recommended_service: recommended,
              page_url: input.pageUrl?.slice(0, 500),
              locale: input.locale,
              chat_language: q.language,
              ip_hash: hashIp(ip),
              user_agent: request.headers.get("user-agent")?.slice(0, 300),
            },
          },
          { mode: "inbound" },
        );
        if (saved.status !== "created" && saved.status !== "merged") {
          console.error("[chat] lead insert failed", saved.status === "error" ? saved.error : saved.status);
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Saving failed. Offer WhatsApp instead.", is_error: true });
          continue;
        }
        leadId = saved.leadId;
        leadSaved = true;
        await db.from("lead_activities").insert({ lead_id: leadId, kind: "system", body: summary.slice(0, 8000), actor_label: "AI sales chat" });
        if (conversationId) await db.from("conversations").update({ lead_id: leadId }).eq("id", conversationId);
        await sendLeadNotification({
          id: leadId,
          name,
          whatsapp,
          email,
          businessName: clip(lead.business_name, 160),
          industry: clip(lead.industry, 100),
          country: clip(lead.country, 60),
          service: recommended,
          message: summary,
          source: "chatbot",
          pageUrl: input.pageUrl,
          locale: input.locale,
        });
        results.push({
          type: "tool_result",
          tool_use_id: tool.id,
          content: q.demoRequested
            ? "Lead saved with the demo request. Tell the visitor the team will contact them to confirm a time. Do not say the demo is booked."
            : "Lead saved. Thank the visitor and tell them the team will contact them soon.",
        });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      console.error("[chat] AI rate limited");
    } else if (err instanceof Anthropic.APIError) {
      console.error("[chat] AI API error", err.status, err.message);
    } else {
      console.error("[chat] unexpected error", err);
    }
    return NextResponse.json({ error: "ai_error", whatsapp: fallbackLink, conversationId }, { status: 502 });
  }

  if (!reply) {
    return NextResponse.json({ error: "no_reply", whatsapp: fallbackLink, conversationId }, { status: 502 });
  }

  if (db && conversationId) {
    try {
      await db.from("messages").insert({ conversation_id: conversationId, role: "assistant", content: reply });
      await db
        .from("conversations")
        .update({ message_count: input.messages.length + 1 })
        .eq("id", conversationId);
    } catch (err) {
      console.error("[chat] logging failed", err);
    }
  }

  return NextResponse.json({ reply, conversationId, leadSaved, whatsapp: fallbackLink });
}
