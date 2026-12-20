import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Interchangeable AI provider for the SEO Manager. Every specialist agent and the chat
 * call only `structuredCall` and `toolChat`, so the provider can be swapped by
 * configuration:
 *
 *   SEO_AI_PROVIDER=anthropic (default)  ANTHROPIC_API_KEY, SEO_AI_MODEL (default claude-opus-5-5)
 *   SEO_AI_PROVIDER=openai               any OpenAI-compatible Chat Completions API with tool calling:
 *                                        SEO_AI_API_KEY, SEO_AI_BASE_URL (default https://api.openai.com/v1), SEO_AI_MODEL (required)
 *
 * Keys come from the server environment only; nothing is sent to the browser.
 */

export type AiProvider = "anthropic" | "openai";
export type JsonSchema = Record<string, unknown>;
export type LlmTool = { name: string; description: string; input_schema: JsonSchema };
export type ChatTurn = { role: "user" | "assistant"; content: string };

export const AI_PROVIDER: AiProvider = process.env.SEO_AI_PROVIDER === "openai" ? "openai" : "anthropic";
export const SEO_MODEL = process.env.SEO_AI_MODEL || (AI_PROVIDER === "anthropic" ? process.env.AI_MODEL || "claude-opus-5-5" : "");
const OPENAI_BASE = (process.env.SEO_AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");

export const isAiConfigured = () => (AI_PROVIDER === "anthropic" ? Boolean(process.env.ANTHROPIC_API_KEY) : Boolean(process.env.SEO_AI_API_KEY && SEO_MODEL));
export const aiConfigHint = () =>
  AI_PROVIDER === "anthropic" ? "The AI needs ANTHROPIC_API_KEY in the server environment." : "The AI needs SEO_AI_API_KEY and SEO_AI_MODEL in the server environment.";

/* ------------------------------ Anthropic ------------------------------ */

const anthropicBase = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

async function anthropicStructured(system: string, prompt: string, tool: LlmTool, maxTokens: number) {
  const res = await new Anthropic().beta.messages.create({
    model: SEO_MODEL,
    max_tokens: maxTokens,
    ...anthropicBase,
    output_config: { effort: "medium" },
    system: [{ type: "text", text: system }],
    tools: [{ ...tool, input_schema: tool.input_schema as Anthropic.Beta.BetaTool.InputSchema }],
    tool_choice: { type: "tool", name: tool.name },
    messages: [{ role: "user", content: prompt }],
  });
  const block = res.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
  return block ? (block.input as unknown) : null;
}

async function anthropicToolChat(o: ToolChatOptions) {
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = o.history.map((m) => ({ role: m.role, content: m.content }));
  const tools = o.tools.map((t) => ({ ...t, input_schema: t.input_schema as Anthropic.Beta.BetaTool.InputSchema }));
  let reply = "";
  for (let round = 0; round <= o.maxRounds; round++) {
    const res = await client.beta.messages.create({
      model: SEO_MODEL,
      max_tokens: o.maxTokens,
      ...anthropicBase,
      output_config: { effort: "low" },
      system: o.system.map((s) => ({ type: "text" as const, text: s.text, ...(s.cache ? { cache_control: { type: "ephemeral" as const } } : {}) })),
      tools,
      tool_choice: { type: "auto" },
      messages,
    });
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
    if (text) reply = text;
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || !uses.length || round === o.maxRounds) break;
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      const out = await o.runTool(u.name, (u.input ?? {}) as Record<string, string>);
      results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out), is_error: "error" in out });
    }
    messages.push({ role: "user", content: results });
  }
  return reply;
}

/* ------------------------ OpenAI-compatible APIs ------------------------ */

type OaMessage = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: OaToolCall[]; tool_call_id?: string };
type OaToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export const toOpenAiTools = (tools: LlmTool[]) => tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }));

export async function openAiChat(body: Record<string, unknown>, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`${OPENAI_BASE}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SEO_AI_API_KEY ?? ""}` },
    body: JSON.stringify({ model: SEO_MODEL, ...body }),
    signal: AbortSignal.timeout(110_000),
  });
  if (!res.ok) throw new Error(`ai_provider_${res.status}`);
  const j = (await res.json()) as { choices?: { message?: OaMessage; finish_reason?: string }[] };
  const c = j.choices?.[0];
  if (!c?.message) throw new Error("ai_no_result");
  return { message: c.message, finish: c.finish_reason ?? "stop" };
}

/** Parses a tool call's JSON arguments; providers occasionally return invalid JSON. */
export function parseToolArgs(raw: string | undefined): Record<string, unknown> | null {
  try {
    const v = JSON.parse(raw ?? "");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function openAiStructured(system: string, prompt: string, tool: LlmTool, maxTokens: number, fetchImpl?: typeof fetch) {
  const { message } = await openAiChat({
    max_tokens: maxTokens,
    messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
    tools: toOpenAiTools([tool]),
    tool_choice: { type: "function", function: { name: tool.name } },
  }, fetchImpl);
  return parseToolArgs(message.tool_calls?.find((c) => c.function.name === tool.name)?.function.arguments);
}

async function openAiToolChat(o: ToolChatOptions, fetchImpl?: typeof fetch) {
  const messages: OaMessage[] = [{ role: "system", content: o.system.map((s) => s.text).join("\n\n") }, ...o.history.map((m) => ({ role: m.role, content: m.content }))];
  let reply = "";
  for (let round = 0; round <= o.maxRounds; round++) {
    const { message, finish } = await openAiChat({ max_tokens: o.maxTokens, messages, tools: toOpenAiTools(o.tools), tool_choice: "auto" }, fetchImpl);
    if (message.content?.trim()) reply = message.content.trim();
    const calls = message.tool_calls ?? [];
    if (!calls.length || finish !== "tool_calls" || round === o.maxRounds) break;
    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: calls });
    for (const c of calls) {
      const args = parseToolArgs(c.function.arguments);
      const out = args ? await o.runTool(c.function.name, args as Record<string, string>) : { error: "invalid tool arguments" };
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out) });
    }
  }
  return reply;
}

/* ------------------------------ Public API ------------------------------ */

/** One forced tool call returning structured JSON (used by every specialist agent). */
export async function structuredCall<T>(system: string, prompt: string, name: string, schema: JsonSchema, maxTokens = 8000, fetchImpl?: typeof fetch): Promise<T> {
  const tool = { name, description: `Return the ${name.replace(/_/g, " ")}.`, input_schema: schema };
  const out = AI_PROVIDER === "openai" ? await openAiStructured(system, prompt, tool, maxTokens, fetchImpl) : await anthropicStructured(system, prompt, tool, maxTokens);
  if (!out) throw new Error("ai_no_result");
  return out as T;
}

export type ToolChatOptions = {
  system: { text: string; cache?: boolean }[];
  history: ChatTurn[];
  tools: LlmTool[];
  maxRounds: number;
  maxTokens: number;
  runTool: (name: string, input: Record<string, string>) => Promise<Record<string, unknown>>;
};

/** A chat turn in which the model may call the given tools; returns the final text. */
export function toolChat(o: ToolChatOptions, fetchImpl?: typeof fetch): Promise<string> {
  return AI_PROVIDER === "openai" ? openAiToolChat(o, fetchImpl) : anthropicToolChat(o);
}

/** For tests: run the OpenAI-compatible path regardless of configuration. */
export const __openAi = { structured: openAiStructured, toolChat: openAiToolChat };
