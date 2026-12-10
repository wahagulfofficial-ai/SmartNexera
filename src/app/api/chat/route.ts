import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { chatSchema } from "@/lib/validation";
import { getClientIp, hashIp, rateLimit } from "@/lib/rate-limit";
import { buildSystemPrompt } from "@/lib/chat/system-prompt";
import { getServiceClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { sendLeadNotification } from "@/lib/notify";
import { createLead } from "@/lib/crm/records";

export const maxDuration = 60;

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 3;

const saveLeadTool: Anthropic.Beta.BetaTool = {
  name: "save_lead",
  description:
    "Save an interested visitor as a lead for the SmartNexera team. Call this only after the visitor has shared their name and at least a WhatsApp number or email, and agreed to be contacted.",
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
      service: { type: "string", description: "Service or package they are interested in, or empty string" },
      notes: { type: "string", description: "Short summary of their needs" },
    },
    required: ["name", "whatsapp", "email", "business_name", "industry", "country", "service", "notes"],
  },
};

type LeadToolInput = {
  name: string;
  whatsapp: string;
  email: string;
  business_name: string;
  industry: string;
  country: string;
  service: string;
  notes: string;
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

  const client = new Anthropic();
  const system = await buildSystemPrompt(locale);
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
        if (!db || leadSaved) {
          results.push({
            type: "tool_result",
            tool_use_id: tool.id,
            content: leadSaved ? "Lead already saved." : "Lead storage unavailable. Ask the visitor to contact us on WhatsApp instead.",
          });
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
            service: clip(lead.service, 100),
            message: clip(lead.notes, 4000),
            sourceKey: "chatbot",
            consent: "inbound_enquiry",
            consentEvidence: `Agreed to be contacted in website chat${input.pageUrl ? ` on ${input.pageUrl.slice(0, 300)}` : ""}`,
            extra: {
              page_url: input.pageUrl?.slice(0, 500),
              locale: input.locale,
              ip_hash: hashIp(ip),
              user_agent: request.headers.get("user-agent")?.slice(0, 300),
            },
          },
          { mode: "inbound" },
        );
        if (saved.status !== "created" && saved.status !== "merged") {
          console.error("[chat] lead insert failed", saved.status === "error" ? saved.error : saved.status);
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Saving failed. Offer WhatsApp instead.", is_error: true });
        } else {
          leadSaved = true;
          const data = { id: saved.leadId };
          await sendLeadNotification({
            id: data.id,
            name,
            whatsapp,
            email,
            businessName: clip(lead.business_name, 160),
            industry: clip(lead.industry, 100),
            country: clip(lead.country, 60),
            service: clip(lead.service, 100),
            message: clip(lead.notes, 4000),
            source: "chatbot",
            pageUrl: input.pageUrl,
            locale: input.locale,
          });
          if (conversationId) await db.from("conversations").update({ lead_id: data.id }).eq("id", conversationId);
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Lead saved. Thank the visitor and tell them the team will contact them soon." });
        }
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
