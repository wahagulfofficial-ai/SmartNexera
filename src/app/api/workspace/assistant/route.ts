import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { buildAssistantPrompt } from "@/lib/workspace/prompt";

export const maxDuration = 60;

const MODEL = process.env.ASSISTANT_AI_MODEL || process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 3;
const HISTORY = 30;

const bodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  message: z.string().trim().min(1).max(4000),
});

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "create_task",
    description:
      "Create a task in the user's own task list (approval level 2: internal change). Only call this when the user asks for a task or reminder, or clearly agrees to your suggestion. The task is private to the user.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string", description: "Short task title, max 200 characters" },
        notes: { type: "string", description: "Optional details, or empty string" },
        due_at: { type: "string", description: "Due date-time in ISO 8601 with the user's UTC offset, or empty string if none" },
        priority: { type: "string", enum: ["low", "normal", "high"] },
      },
      required: ["title", "notes", "due_at", "priority"],
    },
  },
  {
    name: "list_tasks",
    description: "List the user's open tasks (their own, assigned to them, and team tasks), soonest due first.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { limit: { type: "integer", description: "Max tasks to return (1-50)" } },
      required: ["limit"],
    },
  },
];

export async function POST(request: Request) {
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const minute = rateLimit(`ws-assistant:m:${user.id}`, 15, 60 * 1000);
  const day = rateLimit(`ws-assistant:d:${user.id}`, 400, 24 * 60 * 60 * 1000);
  if (!minute.ok || !day.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 422 });
  const input = parsed.data;

  // Membership, workspace and access are read with the user's own session, so RLS applies.
  const { data: member } = await supabase
    .from("workspace_members")
    .select("workspace_id, access_role, job_role, full_name, title, department_id")
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "no_workspace" }, { status: 403 });
  const ws = member.workspace_id as string;

  const { data: canWrite } = await supabase.rpc("ws_can_write", { ws });
  if (!canWrite) return NextResponse.json({ error: "inactive" }, { status: 402 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ai_not_configured" }, { status: 503 });

  const [{ data: workspace }, { data: dept }, { data: customRole }] = await Promise.all([
    supabase.from("workspaces").select("name, industry, country, time_zone").eq("id", ws).single(),
    member.department_id
      ? supabase.from("workspace_departments").select("name").eq("id", member.department_id).maybeSingle()
      : Promise.resolve({ data: null }),
    String(member.job_role).startsWith("custom_")
      ? supabase.from("workspace_job_roles").select("key, label, responsibilities").eq("workspace_id", ws).eq("key", member.job_role).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!workspace) return NextResponse.json({ error: "no_workspace" }, { status: 403 });

  // Conversation (own only, enforced by RLS)
  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const { data } = await supabase.from("assistant_conversations").select("id").eq("id", conversationId).maybeSingle();
    if (!data) conversationId = null;
  }
  if (!conversationId) {
    const { data, error } = await supabase
      .from("assistant_conversations")
      .insert({ workspace_id: ws, user_id: user.id, title: input.message.slice(0, 80) })
      .select("id")
      .single();
    if (error || !data) return NextResponse.json({ error: "storage" }, { status: 500 });
    conversationId = data.id as string;
  }
  const { error: msgErr } = await supabase
    .from("assistant_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, user_id: user.id, role: "user", content: input.message });
  if (msgErr) return NextResponse.json({ error: "storage" }, { status: 500 });

  // History comes from the database, never from the client.
  const { data: history } = await supabase
    .from("assistant_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(HISTORY);
  const messages: Anthropic.Beta.BetaMessageParam[] = (history ?? [])
    .reverse()
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content as string }));
  while (messages.length && messages[0].role !== "user") messages.shift();

  const system = buildAssistantPrompt({
    companyName: workspace.name,
    industry: workspace.industry,
    country: workspace.country,
    timeZone: workspace.time_zone,
    userName: member.full_name,
    userTitle: member.title,
    jobRole: member.job_role,
    accessRole: member.access_role,
    department: (dept as { name?: string } | null)?.name ?? null,
    customRole: customRole as { key: string; label: string; responsibilities: string | null } | null,
  });

  const client = new Anthropic();
  let reply = "";
  let tasksChanged = false;
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools,
        tool_choice: { type: "auto" },
        messages,
      });
      inputTokens += response.usage?.input_tokens ?? 0;
      outputTokens += response.usage?.output_tokens ?? 0;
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
        if (tool.name === "create_task") {
          const t = tool.input as { title?: string; notes?: string; due_at?: string; priority?: string };
          const title = (t.title ?? "").trim().slice(0, 200);
          const due = t.due_at ? new Date(t.due_at) : null;
          if (!title) {
            results.push({ type: "tool_result", tool_use_id: tool.id, content: "Title is required.", is_error: true });
            continue;
          }
          const { data, error } = await supabase
            .from("workspace_tasks")
            .insert({
              workspace_id: ws,
              created_by: user.id,
              assignee_id: user.id,
              title,
              notes: (t.notes ?? "").trim().slice(0, 4000) || null,
              due_at: due && !Number.isNaN(due.getTime()) ? due.toISOString() : null,
              priority: ["low", "normal", "high"].includes(t.priority ?? "") ? t.priority : "normal",
              source: "assistant",
            })
            .select("id, title, due_at")
            .single();
          if (error || !data) {
            results.push({ type: "tool_result", tool_use_id: tool.id, content: "Could not save the task.", is_error: true });
          } else {
            tasksChanged = true;
            results.push({ type: "tool_result", tool_use_id: tool.id, content: JSON.stringify({ saved: true, ...data }) });
          }
        } else if (tool.name === "list_tasks") {
          const limit = Math.min(50, Math.max(1, Number((tool.input as { limit?: number }).limit) || 20));
          const { data } = await supabase
            .from("workspace_tasks")
            .select("title, due_at, priority, visibility, notes")
            .eq("workspace_id", ws)
            .eq("status", "open")
            .order("due_at", { ascending: true, nullsFirst: false })
            .limit(limit);
          results.push({ type: "tool_result", tool_use_id: tool.id, content: JSON.stringify(data ?? []) });
        } else {
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Unknown tool", is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.error("[ws-assistant] AI API error", err.status, err.message);
    else console.error("[ws-assistant] unexpected error", err);
    return NextResponse.json({ error: "ai_error", conversationId }, { status: 502 });
  }

  // Usage is token counts only (no content); written with the service role.
  const service = getServiceClient();
  if (service) {
    const { error } = await service
      .from("workspace_usage_records")
      .insert({ workspace_id: ws, user_id: user.id, model: MODEL, input_tokens: inputTokens, output_tokens: outputTokens });
    if (error) console.error("[ws-assistant] usage record failed", error.message);
  }

  if (!reply) return NextResponse.json({ error: "no_reply", conversationId }, { status: 502 });
  await supabase
    .from("assistant_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, user_id: user.id, role: "assistant", content: reply.slice(0, 20000) });
  await supabase.from("assistant_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  return NextResponse.json({ reply, conversationId, tasksChanged });
}
