import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getServiceClient } from "@/lib/supabase/admin";
import { aiConfigHint, isAiConfigured, managerSystemPrompt, websiteContext } from "@/lib/seo/ai";
import { toolChat, type LlmTool } from "@/lib/seo/llm";
import { complianceIssues, complianceNote } from "@/lib/seo/guardrails";
import { saveReport } from "@/lib/seo/automation";
import { CHAT_LANGUAGES, languageInstruction } from "@/lib/seo/chat-language";

export const maxDuration = 120;

const bodySchema = z.object({
  websiteId: z.string().uuid(),
  message: z.string().trim().min(1).max(4000),
  // Only when the owner explicitly picks a second website to compare with.
  compareWebsiteId: z.string().uuid().optional(),
  language: z.enum(Object.keys(CHAT_LANGUAGES) as [string, ...string[]]).optional(),
});
const HISTORY = 20;
const MAX_ROUNDS = 3;

const CHANGE_TYPES = ["meta_title", "meta_description", "heading", "image_alt", "internal_links", "structured_data", "content_draft", "sitemap", "url_structure", "delete_page", "robots_txt", "canonical", "publish_content", "redirect", "security_config", "auth_settings", "outreach", "other"];

const tools: LlmTool[] = [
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
  {
    name: "generate_report",
    description: "Generate and save an SEO or security report for the selected website from its stored data (Reports tab, PDF/Excel download). Use when the user asks to prepare a report.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { kind: { type: "string", enum: ["seo", "security"] }, period: { type: "string", enum: ["weekly", "monthly"] } },
      required: ["kind", "period"],
    },
  },
  {
    name: "add_competitor",
    description: "Add a competitor website to the selected website's Competitors list, only after the user agrees with the candidate. Note where the evidence came from.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { name: { type: "string" }, url: { type: "string", description: "https:// homepage URL" }, notes: { type: "string", description: "Why it is a competitor and the evidence" } },
      required: ["name", "url", "notes"],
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
  const { websiteId, message, compareWebsiteId, language } = parsed.data;

  // Chat uses only the selected website; RLS limits every read to what this user may see there.
  const { data: canView } = await supabase.rpc("seo_can", { site: websiteId, cap: "view" });
  if (!canView) return NextResponse.json({ error: "You do not have access to this website's data." }, { status: 403 });
  if (!isAiConfigured()) return NextResponse.json({ error: aiConfigHint() }, { status: 503 });
  if (!rateLimit(`seo-chat:${user.id}`, 20, 60_000).ok || !rateLimit(`seo-chat-d:${user.id}`, 300, 86_400_000).ok) {
    return NextResponse.json({ error: "Too many questions. Please wait a moment." }, { status: 429 });
  }

  const { data: site } = await supabase.from("seo_websites").select("org_id").eq("id", websiteId).single();
  if (!site) return NextResponse.json({ error: "Website not found." }, { status: 404 });
  if (compareWebsiteId) {
    if (compareWebsiteId === websiteId) return NextResponse.json({ error: "Pick a different website to compare." }, { status: 422 });
    const [{ data: canCompare }, { data: other }] = await Promise.all([
      supabase.rpc("seo_can", { site: compareWebsiteId, cap: "view" }),
      supabase.from("seo_websites").select("org_id").eq("id", compareWebsiteId).maybeSingle(),
    ]);
    if (!canCompare || !other || other.org_id !== site.org_id) return NextResponse.json({ error: "You do not have access to the website to compare." }, { status: 403 });
  }
  const { data: hist } = await supabase.from("seo_chat_messages").select("role, content").eq("website_id", websiteId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(HISTORY);
  await supabase.from("seo_chat_messages").insert({ website_id: websiteId, org_id: site.org_id, user_id: user.id, role: "user", content: message });

  const [ctx, compare] = await Promise.all([websiteContext(supabase, websiteId), compareWebsiteId ? websiteContext(supabase, compareWebsiteId) : Promise.resolve(null)]);
  const today = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" }).format(new Date());
  const messages: { role: "user" | "assistant"; content: string }[] = [...(hist ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })), { role: "user", content: message }];
  // History must start with a user turn and alternate.
  while (messages.length && messages[0].role !== "user") messages.shift();

  const system = [
    { text: managerSystemPrompt(today) + languageInstruction(language) },
    { text: `Data for the selected website only (JSON, read with the user's permissions):\n<website_data>\n${JSON.stringify(ctx).slice(0, compare ? 100_000 : 160_000)}\n</website_data>`, cache: true },
    ...(compare ? [{ text: `For THIS message only, the user asked to compare with a second website they manage. Its data is below. Keep the two websites clearly separate: label every figure with its website, compare like for like (same source, same period), never merge their totals, and never use this data for suggestions, approvals, drafts or reports, which always apply to the selected website.\n<comparison_website_data>\n${JSON.stringify(compare).slice(0, 60_000)}\n</comparison_website_data>` }] : []),
  ];

  const actions: string[] = [];
  const runTool = async (name: string, i: Record<string, string>): Promise<Record<string, unknown>> => {
    if (name === "request_approval") {
      if (!String(i.reason ?? "").trim()) return { error: "Every proposed change needs a reason with evidence (rule 15)." };
      const issues = complianceIssues(`${i.title}\n${i.after_value}\n${i.reason}`);
      if (issues.length) return { error: `Not sent: ${issues.join(" ")}` };
      const { data, error } = await supabase.from("seo_approvals").insert({
        website_id: websiteId, org_id: site.org_id, title: String(i.title).slice(0, 300), change_type: CHANGE_TYPES.includes(i.change_type) ? i.change_type : "other",
        target_url: i.target_url || null, before_value: i.before_value || null, after_value: i.after_value || null, reason: i.reason || null, agent: i.specialist || "AI SEO Manager", evidence: "AI SEO chat",
      }).select("id, status").single();
      if (error) return { error: "Could not create the approval request (permission?)." };
      actions.push(`Approval request: ${i.title} (${data.status})`);
      return { ok: true, status: data.status };
    }
    if (name === "save_content_draft") {
      const issues = complianceIssues(`${i.title}\n${i.body_markdown}`);
      if (issues.length) return { error: `Draft not saved: it conflicts with the content rules. Rewrite it without this: ${issues.join(" ")}` };
      const { error } = await supabase.from("seo_content").insert({
        website_id: websiteId, org_id: site.org_id, title: String(i.title).slice(0, 300), content_type: i.content_type, target_keyword: i.target_keyword || null,
        language: i.language || "en", body: String(i.body_markdown).slice(0, 200_000), ai_generated: true, created_by: user.id,
      });
      if (error) return { error: "Could not save the draft (permission?)." };
      actions.push(`Draft saved: ${i.title}`);
      return { ok: true };
    }
    if (name === "generate_report") {
      const { data: canManage } = await supabase.rpc("seo_can", { site: websiteId, cap: "manage" });
      if (!canManage) return { error: "Only the owner or SEO manager can generate reports." };
      const admin = getServiceClient();
      if (!admin) return { error: "Reports need the server's Supabase service key." };
      try {
        const kind = i.kind === "security" ? "security" : "seo";
        const period = i.period === "weekly" ? "weekly" : "monthly";
        await saveReport(admin, { id: websiteId, org_id: site.org_id }, kind, period, user.id);
        actions.push(`${period === "weekly" ? "Weekly" : "Monthly"} ${kind === "seo" ? "SEO" : "security"} report generated (Reports tab)`);
        return { ok: true, where: "Reports tab" };
      } catch {
        return { error: "Could not generate the report." };
      }
    }
    if (name === "add_competitor") {
      let url: URL | null = null;
      try { url = new URL(String(i.url)); } catch { /* invalid */ }
      if (!url || !/^https?:$/.test(url.protocol)) return { error: "Invalid URL." };
      const { error } = await supabase.from("seo_competitors").insert({ website_id: websiteId, org_id: site.org_id, name: String(i.name).slice(0, 200), url: url.origin, notes: String(i.notes ?? "").slice(0, 2000) || null });
      if (error) return { error: "Could not add the competitor (permission or duplicate?)." };
      actions.push(`Competitor added: ${i.name} (${url.origin})`);
      return { ok: true };
    }
    return { error: "unknown tool" };
  };

  let reply = "";
  try {
    reply = await toolChat({ system, history: messages, tools, maxRounds: MAX_ROUNDS, maxTokens: 6000, runTool });
  } catch (err) {
    console.error("[seo-chat] AI error", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "The AI service did not respond. Please try again." }, { status: 502 });
  }
  if (!reply) reply = actions.length ? "Done." : "No answer this time. Try rephrasing the question.";
  reply += complianceNote(complianceIssues(reply));
  await supabase.from("seo_chat_messages").insert({ website_id: websiteId, org_id: site.org_id, user_id: user.id, role: "assistant", content: reply });
  return NextResponse.json({ reply, actions });
}
