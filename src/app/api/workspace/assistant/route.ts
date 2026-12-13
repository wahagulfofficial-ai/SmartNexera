import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { buildAssistantPrompt } from "@/lib/workspace/prompt";
import {
  AttachmentError,
  MAX_FILES_PER_MESSAGE,
  MAX_TOTAL_BYTES,
  attachmentBlock,
  extractFile,
  type ExtractedFile,
} from "@/lib/workspace/attachments";

export const maxDuration = 180;

const MODEL = process.env.ASSISTANT_AI_MODEL || process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 3;
const HISTORY = 30;

const bodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  message: z.string().trim().max(4000),
});

type AttachmentRow = {
  message_id: number;
  file_name: string;
  file_type: string;
  page_count: number | null;
  text_content: string | null;
  truncated: boolean;
  media_type: string | null;
  image_base64: string | null;
};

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

  // JSON for plain messages; multipart form data when files are attached.
  let body: unknown;
  let files: File[] = [];
  try {
    if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const form = await request.formData();
      body = { conversationId: form.get("conversationId") || null, message: String(form.get("message") ?? "") };
      files = form.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
    } else {
      body = await request.json();
    }
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 422 });
  if (files.length > MAX_FILES_PER_MESSAGE) return NextResponse.json({ error: "too_many_files" }, { status: 422 });
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
    return NextResponse.json({ error: "file_too_large", fileName: files[files.length - 1]?.name ?? "" }, { status: 422 });
  }
  if (!parsed.data.message && files.length === 0) return NextResponse.json({ error: "validation" }, { status: 422 });
  const input = {
    ...parsed.data,
    message: parsed.data.message || (files.length === 1 ? "Please review the attached file." : "Please review the attached files."),
  };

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

  // Read the files before writing anything, so a bad file saves nothing.
  const extracted: ExtractedFile[] = [];
  for (const file of files) {
    try {
      extracted.push(await extractFile(file));
    } catch (err) {
      if (err instanceof AttachmentError) {
        return NextResponse.json({ error: `file_${err.code}`, fileName: err.fileName }, { status: 422 });
      }
      throw err;
    }
  }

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
      .insert({ workspace_id: ws, user_id: user.id, title: (parsed.data.message || extracted[0]?.fileName || input.message).slice(0, 80) })
      .select("id")
      .single();
    if (error || !data) return NextResponse.json({ error: "storage" }, { status: 500 });
    conversationId = data.id as string;
  }
  const { data: userMsg, error: msgErr } = await supabase
    .from("assistant_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, user_id: user.id, role: "user", content: input.message })
    .select("id")
    .single();
  if (msgErr || !userMsg) return NextResponse.json({ error: "storage" }, { status: 500 });

  if (extracted.length) {
    const { error: attErr } = await supabase.from("assistant_attachments").insert(
      extracted.map((f) => ({
        message_id: userMsg.id,
        conversation_id: conversationId,
        workspace_id: ws,
        user_id: user.id,
        file_name: f.fileName,
        file_type: f.fileType,
        size_bytes: f.sizeBytes,
        page_count: f.pageCount,
        text_content: f.text,
        truncated: f.truncated,
        media_type: f.image?.mediaType ?? null,
        image_base64: f.image?.base64 ?? null,
      })),
    );
    if (attErr) {
      console.error("[ws-assistant] attachment save failed", attErr.message);
      await supabase.from("assistant_messages").delete().eq("id", userMsg.id);
      return NextResponse.json({ error: "storage" }, { status: 500 });
    }
  }

  // History comes from the database, never from the client.
  const [{ data: history }, { data: attachmentRows }] = await Promise.all([
    supabase
      .from("assistant_messages")
      .select("id, role, content")
      .eq("conversation_id", conversationId)
      .order("id", { ascending: false })
      .limit(HISTORY),
    supabase
      .from("assistant_attachments")
      .select("message_id, file_name, file_type, page_count, text_content, truncated, media_type, image_base64")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true }),
  ]);
  const byMessage = new Map<number, AttachmentRow[]>();
  for (const a of (attachmentRows ?? []) as AttachmentRow[]) {
    byMessage.set(a.message_id, [...(byMessage.get(a.message_id) ?? []), a]);
  }
  type DocBlock = Anthropic.Beta.BetaTextBlockParam | Anthropic.Beta.BetaImageBlockParam;
  let lastDocBlock: DocBlock | null = null;
  const messages: Anthropic.Beta.BetaMessageParam[] = (history ?? []).reverse().map((m) => {
    const docs = m.role === "user" ? byMessage.get(m.id as number) : undefined;
    if (!docs?.length) return { role: m.role as "user" | "assistant", content: m.content as string };
    const blocks: DocBlock[] = docs.flatMap((d): DocBlock[] =>
      d.image_base64 && d.media_type
        ? [
            { type: "text", text: `<attached_image name="${d.file_name.replace(/"/g, "'")}" />` },
            {
              type: "image",
              source: { type: "base64", media_type: d.media_type as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: d.image_base64 },
            },
          ]
        : d.text_content
          ? [{ type: "text", text: attachmentBlock({ ...d, text_content: d.text_content }) }]
          : [],
    );
    lastDocBlock = blocks[blocks.length - 1];
    return { role: "user" as const, content: [...blocks, { type: "text", text: m.content as string }] };
  });
  // Cache up to the newest document, so follow-up questions about it are cheaper.
  if (lastDocBlock) (lastDocBlock as DocBlock).cache_control = { type: "ephemeral" };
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
        max_tokens: 8000,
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

  return NextResponse.json({ reply, conversationId, tasksChanged, attachments: extracted.map((f) => f.fileName) });
}
