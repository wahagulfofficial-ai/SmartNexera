import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { isAiConfigured, managerSystemPrompt, SEO_MODEL, websiteContext } from "@/lib/seo/ai";

export const maxDuration = 120;

const bodySchema = z.object({ websiteId: z.string().uuid(), message: z.string().trim().min(1).max(4000) });
const HISTORY = 20;
const MAX_ROUNDS = 3;

const CHANGE_TYPES = ["meta_title", "meta_description", "heading", "image_alt", "internal_links", "structured_data", "content_draft", "sitemap", "url_structure", "delete_page", "robots_txt", "canonical", "publish_content", "redirect", "security_config", "auth_settings", "outreach", "other"];

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "request_approval",
    description: "Send ONE proposed website change to the owner's approval queue (nothing is changed on the website). Use only when the user asks you to prepare or propose a concrete change. Include before and after values.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        change_type: { type: "string", enum: CHANGE_TYPES },
        target_url: { type: "string", description: "Page URL or empty string" },
        before_value: { type: "string" },
        after_value: { type: "string" },
        reason: { type: "string", description: "Why this matters, with evidence" },
        specialist: { type: "string" },
      },
      required: ["title", "change_type", "target_url", "before_value", "after_value", "reason", "specialist"],
    },
  },
  {
    name: "save_content_draft",
    description: "Save a content draft (brief and body in Markdown) to the Content Manager as a draft. Use when the user asks you to write or draft content.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        content_type: { type: "string", enum: ["service_page", "product_description", "blog_article", "industry_guide", "landing_page", "location_page", "faq", "comparison", "other"] },
        target_keyword: { type: "string" },
        language: { type: "string", description: "Language code, e.g. en, ar" },
        body_markdown: { type: "string" },
      },
      required: ["title", "content_type", "target_keyword", "language", "body_markdown"],
    },
  },
];

export async function POST(request: Request) {
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message." }, { status: 422 });
  const { websiteId, message } = parsed.data;

  // Chat uses only the selected website; RLS limits every read to what this user may see there.
  const { data: canView } = await supabase.rpc("seo_can", { site: websiteId, cap: "view" });
  if (!canView) return NextResponse.json({ error: "You do not have access to this website's data." }, { status: 403 });
  if (!isAiConfigured()) return NextResponse.json({ error: "The AI needs ANTHROPIC_API_KEY in the server environment." }, { status: 503 });
  if (!rateLimit(`seo-chat:${user.id}`, 20, 60_000).ok || !rateLimit(`seo-chat-d:${user.id}`, 300, 86_400_000).ok) {
    return NextResponse.json({ error: "Too many questions. Please wait a moment." }, { status: 429 });
  }

  const { data: site } = await supabase.from("seo_websites").select("org_id").eq("id", websiteId).single();
  if (!site) return NextResponse.json({ error: "Website not found." }, { status: 404 });
  const { data: hist } = await supabase.from("seo_chat_messages").select("role, content").eq("website_id", websiteId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(HISTORY);
  await supabase.from("seo_chat_messages").insert({ website_id: websiteId, org_id: site.org_id, user_id: user.id, role: "user", content: message });

  const ctx = await websiteContext(supabase, websiteId);
  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" }).format(new Date());
  const messages: Anthropic.Beta.BetaMessageParam[] = [...(hist ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })), { role: "user", content: message }];
  // History must start with a user turn and alternate.
  while (messages.length && messages[0].role !== "user") messages.shift();

  const client = new Anthropic();
  const actions: string[] = [];
  let reply = "";
  try {
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const res = await client.beta.messages.create({
        model: SEO_MODEL,
        max_tokens: 6000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [
          { type: "text", text: managerSystemPrompt(today) },
          { type: "text", text: `Data for the selected website only (JSON, read with the user's permissions):\n<website_data>\n${JSON.stringify(ctx).slice(0, 160_000)}\n</website_data>`, cache_control: { type: "ephemeral" } },
        ],
        tools,
        tool_choice: { type: "auto" },
        messages,
      });
      const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      if (text) reply = text;
      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || !uses.length || round === MAX_ROUNDS) break;
      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const u of uses) {
        const i = (u.input ?? {}) as Record<string, string>;
        let out: Record<string, unknown>;
        if (u.name === "request_approval") {
          const { data, error } = await supabase.from("seo_approvals").insert({
            website_id: websiteId, org_id: site.org_id, title: String(i.title).slice(0, 300), change_type: CHANGE_TYPES.includes(i.change_type) ? i.change_type : "other",
            target_url: i.target_url || null, before_value: i.before_value || null, after_value: i.after_value || null, reason: i.reason || null, agent: i.specialist || "AI SEO Manager", evidence: "AI SEO chat",
          }).select("id, status").single();
          out = error ? { error: "Could not create the approval request (permission?)." } : { ok: true, status: data.status };
          if (!error) actions.push(`Approval request: ${i.title} (${data.status})`);
        } else if (u.name === "save_content_draft") {
          const { error } = await supabase.from("seo_content").insert({
            website_id: websiteId, org_id: site.org_id, title: String(i.title).slice(0, 300), content_type: i.content_type, target_keyword: i.target_keyword || null,
            language: i.language || "en", body: String(i.body_markdown).slice(0, 200_000), ai_generated: true, created_by: user.id,
          });
          out = error ? { error: "Could not save the draft (permission?)." } : { ok: true };
          if (!error) actions.push(`Draft saved: ${i.title}`);
        } else out = { error: "unknown tool" };
        results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out), is_error: "error" in out });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    console.error("[seo-chat] AI error", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
    return NextResponse.json({ error: "The AI service did not respond. Please try again." }, { status: 502 });
  }
  if (!reply) reply = actions.length ? "Done." : "No answer this time. Try rephrasing the question.";
  await supabase.from("seo_chat_messages").insert({ website_id: websiteId, org_id: site.org_id, user_id: user.id, role: "assistant", content: reply });
  return NextResponse.json({ reply, actions });
}
