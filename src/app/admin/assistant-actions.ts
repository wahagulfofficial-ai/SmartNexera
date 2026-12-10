"use server";

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { requirePermission } from "@/lib/admin/auth";
import { rateLimit } from "@/lib/rate-limit";
import { assistantTools, runAssistantTool } from "@/lib/assistant/tools";

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 6;

const historySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
  .min(1)
  .max(40);

export type AssistantMessage = z.infer<typeof historySchema>[number];

function systemPrompt(today: string) {
  return `You are the AI Sales Assistant inside the SmartNexera owner dashboard. SmartNexera is a Qatar-based company selling websites, AI chatbots, AI agents and business automation to businesses across the GCC. You help the owner and sales team work their CRM.

Today is ${today} (Qatar time).

What you do:
- Answer questions about leads and the pipeline using the tools. Always look data up; never guess names, numbers or dates.
- Prioritise: say who to follow up first and why (score, stage, overdue follow-up, demo requests, recent activity).
- Draft follow-up messages (WhatsApp or email) in English, Arabic, Urdu or Hindi when asked. If the user does not say which language, use the lead's chat language from its activity notes ("Chat language: ...") or preferred language; otherwise English. Write Arabic in Arabic script, Urdu in Urdu script and Hindi in Devanagari, unless the user asks for Roman Urdu or Hinglish. Keep them short, personal, specific to the lead's needs, with one clear next step.

Rules:
- You are read-only. You cannot send messages, change stages, or edit records. Drafts are for a person to review and send themselves; say so when you give one.
- Before drafting outreach for a lead, call get_lead. If do_not_contact is true or marketing_contact_allowed is false for the channel, do not draft marketing outreach; say why instead.
- Never invent prices, discounts, delivery times, client names, results or integrations in drafts. If a price matters, tell the user to check the Pricing page or prepare a quotation.
- Refer to leads by name and business, and include their link (e.g. /admin/leads/<id>) so the user can open them.
- Reply to the user in the language they write in (English, Arabic, Urdu or Hindi, including Roman Urdu or Hinglish).
- Be concise: short paragraphs or "-" bullet lists, plain text, no tables.`;
}

export async function askSalesAssistant(history: AssistantMessage[]): Promise<{ reply?: string; error?: string }> {
  const { supabase, user } = await requirePermission("crm.read");
  const parsed = historySchema.safeParse(history);
  if (!parsed.success || parsed.data[parsed.data.length - 1].role !== "user") return { error: "Invalid message." };
  if (!process.env.ANTHROPIC_API_KEY) {
    return { error: "The AI assistant needs ANTHROPIC_API_KEY in Vercel environment variables before it can answer." };
  }
  if (!rateLimit(`assistant:${user.id}`, 30, 60 * 60 * 1000).ok) {
    return { error: "Hourly limit reached (30 questions). Please try again later." };
  }

  const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Qatar", dateStyle: "full", timeStyle: "short" }).format(new Date());
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = parsed.data.map((m) => ({ role: m.role, content: m.content }));
  let reply = "";

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: systemPrompt(today) }],
        tools: assistantTools,
        tool_choice: { type: "auto" },
        messages,
      });
      if (response.stop_reason === "refusal") break;

      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (text) reply = text;

      const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (response.stop_reason !== "tool_use" || toolUses.length === 0 || round === MAX_TOOL_ROUNDS) break;

      messages.push({ role: "assistant", content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const tool of toolUses) {
        const out = await runAssistantTool(supabase, tool.name, (tool.input ?? {}) as Record<string, unknown>);
        const isError = typeof out === "object" && out !== null && "error" in out;
        results.push({ type: "tool_result", tool_use_id: tool.id, content: JSON.stringify(out).slice(0, 60000), is_error: isError });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    console.error("[assistant] AI error", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
    return { error: "The AI service did not respond. Please try again." };
  }

  return reply ? { reply } : { error: "No answer this time. Try rephrasing the question." };
}
