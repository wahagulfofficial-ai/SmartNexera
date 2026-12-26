import { NextResponse } from "next/server";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { buildAssistantPrompt } from "@/lib/workspace/prompt";
import { FM_TOOLS, isFmTool, runFmTool } from "@/lib/fm/assistant-tools";
import { DEPARTMENTS, isDepartment } from "@/lib/fm/departments";
import {
  AttachmentError,
  MAX_FILES_PER_MESSAGE,
  MAX_STORED_BYTES,
  MAX_TOTAL_BYTES,
  attachmentBlock,
  extractFile,
  type ExtractedFile,
} from "@/lib/workspace/attachments";
import {
  ASSISTANT_BUCKET,
  CODE_EXECUTION_TOOL,
  MAX_OUTPUTS_PER_REPLY,
  MAX_OUTPUT_BYTES,
  PROVIDER_FILE_TTL_SECONDS,
  RECENT_OUTPUTS_IN_SANDBOX,
  isContainerError,
  isOwnUploadPath,
  mimeFor,
  outputFileIds,
  storageKeyName,
} from "@/lib/workspace/assistant-files";

// Editing a large workbook in the code sandbox can take a few minutes.
export const maxDuration = 300;
/** Stop starting new model rounds after this, so the reply is saved before the function times out. */
const TIME_BUDGET_MS = 230_000;

const MODEL = process.env.ASSISTANT_AI_MODEL || process.env.AI_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 6;
const MAX_ROUNDS = 12; // tool rounds plus sandbox pauses
const CONTAINER_DAYS = 29;
const HISTORY = 30;

const storedSchema = z.object({
  path: z.string().max(600),
  name: z.string().trim().min(1).max(255),
});
const bodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  message: z.string().trim().max(4000),
  // Documents the browser already put in the user's private storage folder.
  stored: z.array(storedSchema).max(MAX_FILES_PER_MESSAGE).default([]),
});

type Prepared = ExtractedFile & { storagePath: string | null; providerFileId: string | null; providerExpiresAt: string | null };

type AttachmentRow = {
  message_id: number;
  file_name: string;
  file_type: string;
  page_count: number | null;
  text_content: string | null;
  truncated: boolean;
  media_type: string | null;
  image_base64: string | null;
  provider_file_id: string | null;
  provider_expires_at: string | null;
};
type OutputRow = { id: string; message_id: number; file_name: string; size_bytes: number; provider_file_id: string | null };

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
      let stored: unknown = [];
      try {
        stored = JSON.parse(String(form.get("stored") ?? "[]"));
      } catch {
        stored = null;
      }
      body = { conversationId: form.get("conversationId") || null, message: String(form.get("message") ?? ""), stored };
      files = form.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
    } else {
      body = await request.json();
    }
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 422 });
  const stored = parsed.data.stored;
  if (stored.some((f) => !isOwnUploadPath(user.id, f.path))) return NextResponse.json({ error: "validation" }, { status: 422 });
  const fileCount = files.length + stored.length;
  if (fileCount > MAX_FILES_PER_MESSAGE) return NextResponse.json({ error: "too_many_files" }, { status: 422 });
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
    return NextResponse.json({ error: "file_too_large", fileName: files[files.length - 1]?.name ?? "" }, { status: 422 });
  }
  if (!parsed.data.message && fileCount === 0) return NextResponse.json({ error: "validation" }, { status: 422 });
  const input = {
    ...parsed.data,
    message: parsed.data.message || (fileCount === 1 ? "Please review the attached file." : "Please review the attached files."),
  };

  // Membership, workspace and access are read with the user's own session, so RLS applies.
  const { data: member } = await supabase
    .from("workspace_members")
    .select("workspace_id, access_role, job_role, full_name, title, department_id, fm_departments")
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "no_workspace" }, { status: 403 });
  const ws = member.workspace_id as string;

  const { data: canWrite } = await supabase.rpc("ws_can_write", { ws });
  if (!canWrite) return NextResponse.json({ error: "inactive" }, { status: 402 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ai_not_configured" }, { status: 503 });

  // Read the files before writing anything, so a bad file saves nothing.
  const storage = supabase.storage.from(ASSISTANT_BUCKET);
  const dropStored = async () => {
    if (stored.length) await storage.remove(stored.map((f) => f.path));
  };
  const extracted: Prepared[] = [];
  try {
    for (const file of files) {
      extracted.push({ ...(await extractFile(file)), storagePath: null, providerFileId: null, providerExpiresAt: null });
    }
    for (const f of stored) {
      // Downloaded with the user's own session: storage policies allow only their own folder.
      const { data: blob, error } = await storage.download(f.path);
      if (error || !blob) throw new AttachmentError("unreadable", f.name);
      if (blob.size > MAX_STORED_BYTES) throw new AttachmentError("too_large", f.name);
      const file = new File([blob], f.name);
      extracted.push({ ...(await extractFile(file, MAX_STORED_BYTES)), storagePath: f.path, providerFileId: null, providerExpiresAt: null });
    }
  } catch (err) {
    await dropStored();
    if (err instanceof AttachmentError) {
      return NextResponse.json({ error: `file_${err.code}`, fileName: err.fileName }, { status: 422 });
    }
    throw err;
  }

  // Give the code sandbox the real documents, so the assistant can edit them
  // and not only read their text. A failure here only turns editing off.
  const client = new Anthropic();
  await Promise.all(
    extracted
      .filter((f) => f.fileType !== "image")
      .map(async (f) => {
        try {
          const meta = await client.files.upload({
            file: await toFile(Buffer.from(f.bytes), f.fileName, { type: mimeFor(f.fileName) }),
            expires_in_seconds: PROVIDER_FILE_TTL_SECONDS,
          });
          f.providerFileId = meta.id;
          f.providerExpiresAt = meta.expires_at ?? new Date(Date.now() + PROVIDER_FILE_TTL_SECONDS * 1000).toISOString();
        } catch (err) {
          console.error("[ws-assistant] file upload to sandbox failed", err instanceof Error ? err.message : err);
        }
      }),
  );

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
  let containerId: string | null = null;
  if (conversationId) {
    const { data } = await supabase
      .from("assistant_conversations")
      .select("id, container_id, container_expires_at")
      .eq("id", conversationId)
      .maybeSingle();
    if (!data) conversationId = null;
    else if (data.container_id && data.container_expires_at && new Date(data.container_expires_at as string) > new Date()) {
      containerId = data.container_id as string;
    }
  }
  if (!conversationId) {
    const { data, error } = await supabase
      .from("assistant_conversations")
      .insert({ workspace_id: ws, user_id: user.id, title: (parsed.data.message || extracted[0]?.fileName || input.message).slice(0, 80) })
      .select("id")
      .single();
    if (error || !data) {
      await dropStored();
      return NextResponse.json({ error: "storage" }, { status: 500 });
    }
    conversationId = data.id as string;
  }
  const { data: userMsg, error: msgErr } = await supabase
    .from("assistant_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, user_id: user.id, role: "user", content: input.message })
    .select("id")
    .single();
  if (msgErr || !userMsg) {
    await dropStored();
    return NextResponse.json({ error: "storage" }, { status: 500 });
  }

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
        storage_path: f.storagePath,
        provider_file_id: f.providerFileId,
        provider_expires_at: f.providerExpiresAt,
      })),
    );
    if (attErr) {
      console.error("[ws-assistant] attachment save failed", attErr.message);
      await supabase.from("assistant_messages").delete().eq("id", userMsg.id);
      await dropStored();
      return NextResponse.json({ error: "storage" }, { status: 500 });
    }
  }

  // History comes from the database, never from the client.
  const [{ data: history }, { data: attachmentRows }, { data: outputRows }] = await Promise.all([
    supabase
      .from("assistant_messages")
      .select("id, role, content")
      .eq("conversation_id", conversationId)
      .order("id", { ascending: false })
      .limit(HISTORY),
    supabase
      .from("assistant_attachments")
      .select("message_id, file_name, file_type, page_count, text_content, truncated, media_type, image_base64, provider_file_id, provider_expires_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true }),
    supabase
      .from("assistant_files")
      .select("id, message_id, file_name, size_bytes, provider_file_id")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true }),
  ]);
  const outputsByMessage = new Map<number, OutputRow[]>();
  for (const o of (outputRows ?? []) as OutputRow[]) {
    outputsByMessage.set(o.message_id, [...(outputsByMessage.get(o.message_id) ?? []), o]);
  }
  const now = Date.now();
  let sandboxFiles = 0;
  const byMessage = new Map<number, AttachmentRow[]>();
  for (const a of (attachmentRows ?? []) as AttachmentRow[]) {
    byMessage.set(a.message_id, [...(byMessage.get(a.message_id) ?? []), a]);
  }
  type DocBlock = Anthropic.Beta.BetaTextBlockParam | Anthropic.Beta.BetaImageBlockParam | Anthropic.Beta.BetaContainerUploadBlockParam;
  let lastDocBlock: DocBlock | null = null;
  const messages: Anthropic.Beta.BetaMessageParam[] = (history ?? []).reverse().map((m) => {
    if (m.role === "assistant") {
      // Remind the model which files it already handed over in that reply.
      const made = outputsByMessage.get(m.id as number);
      const note = made?.length ? `\n\n[Files you created in this reply: ${made.map((o) => o.file_name).join(", ")}]` : "";
      return { role: "assistant" as const, content: `${m.content as string}${note}` };
    }
    const docs = byMessage.get(m.id as number);
    if (!docs?.length) return { role: "user" as const, content: m.content as string };
    const blocks: DocBlock[] = docs.flatMap((d): DocBlock[] => {
      const inSandbox = !!d.provider_file_id && !!d.provider_expires_at && new Date(d.provider_expires_at).getTime() > now + 60_000;
      if (inSandbox) sandboxFiles++;
      const sandbox: DocBlock[] = inSandbox
        ? [
            { type: "text", text: `<sandbox_file name="${d.file_name.replace(/"/g, "'")}">The original file is loaded in your code sandbox.</sandbox_file>` },
            { type: "container_upload", file_id: d.provider_file_id! },
          ]
        : [];
      return [...sandbox, ...docBlocks(d)];
    });
    lastDocBlock = blocks[blocks.length - 1];
    return { role: "user" as const, content: [...blocks, { type: "text", text: m.content as string }] };
  });
  function docBlocks(d: AttachmentRow): DocBlock[] {
    return d.image_base64 && d.media_type
        ? [
            { type: "text", text: `<attached_image name="${d.file_name.replace(/"/g, "'")}" />` },
            {
              type: "image",
              source: { type: "base64", media_type: d.media_type as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: d.image_base64 },
            },
          ]
      : d.text_content
        ? [{ type: "text", text: attachmentBlock({ ...d, text_content: d.text_content }) }]
        : [];
  }
  // Cache up to the newest document, so follow-up questions about it are cheaper.
  if (lastDocBlock) (lastDocBlock as DocBlock).cache_control = { type: "ephemeral" };
  while (messages.length && messages[0].role !== "user") messages.shift();

  // Files the assistant made earlier go back into the sandbox, so "change the
  // date format in that workbook" works on the real file.
  const recentOutputs = ((outputRows ?? []) as OutputRow[]).filter((o) => o.provider_file_id).slice(-RECENT_OUTPUTS_IN_SANDBOX);
  const last = messages[messages.length - 1];
  const withOutputs = (msgs: Anthropic.Beta.BetaMessageParam[], include: boolean) => {
    if (!include || !recentOutputs.length || !last || last.role !== "user") return msgs;
    const extra: DocBlock[] = [
      { type: "text", text: `<sandbox_note>Files you created earlier in this chat are loaded in your code sandbox again: ${recentOutputs.map((o) => o.file_name).join(", ")}</sandbox_note>` },
      ...recentOutputs.map((o): DocBlock => ({ type: "container_upload", file_id: o.provider_file_id! })),
    ];
    const content = typeof last.content === "string" ? [{ type: "text" as const, text: last.content }] : last.content;
    return [...msgs.slice(0, -1), { role: "user" as const, content: [...extra, ...content] }];
  };
  const useSandbox = sandboxFiles > 0 || recentOutputs.length > 0;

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
    fmDepartments: member.access_role === "employee" ? ((member.fm_departments ?? []) as string[]).filter(isDepartment) : [...DEPARTMENTS],
    customRole: customRole as { key: string; label: string; responsibilities: string | null } | null,
  });

  const started = Date.now();
  let reply = "";
  const outputIds: string[] = [];
  const links: string[] = [];
  let tasksChanged = false;
  let inputTokens = 0;
  let outputTokens = 0;

  // First try with the stored sandbox and earlier files. If the provider says
  // the sandbox or an old file is gone, start once more in a fresh sandbox.
  let convo = withOutputs(messages, true);
  let retried = false;
  const ask = async () => {
    const params = {
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default" as const,
      output_config: { effort: useSandbox ? ("medium" as const) : ("low" as const) },
      system: [{ type: "text" as const, text: system, cache_control: { type: "ephemeral" as const } }],
      tools: [...tools, ...FM_TOOLS, CODE_EXECUTION_TOOL],
      tool_choice: { type: "auto" as const },
      messages: convo,
      ...(containerId ? { container: containerId } : {}),
    };
    try {
      return await client.beta.messages.create(params);
    } catch (err) {
      if (retried || !(err instanceof Anthropic.APIError) || (err.status !== 400 && err.status !== 404)) throw err;
      if (!isContainerError(err) && !recentOutputs.length) throw err;
      console.warn("[ws-assistant] retrying in a fresh sandbox:", err.message);
      retried = true;
      containerId = null;
      convo = withOutputs(messages, false);
      return await client.beta.messages.create({ ...params, messages: convo, container: undefined });
    }
  };
  const startContainer = containerId;
  let toolRounds = 0;

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const response = await ask();
      inputTokens += response.usage?.input_tokens ?? 0;
      outputTokens += response.usage?.output_tokens ?? 0;
      if (response.container?.id) containerId = response.container.id;
      outputIds.push(...outputFileIds(response.content));
      if (response.stop_reason === "refusal") break;

      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (text) reply = text;
      const outOfTime = Date.now() - started > TIME_BUDGET_MS;

      // Long sandbox work: the API pauses the turn; send it back to continue.
      if (response.stop_reason === "pause_turn") {
        if (outOfTime) break;
        convo = [...convo, { role: "assistant", content: response.content }];
        continue;
      }

      const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (response.stop_reason !== "tool_use" || toolUses.length === 0 || toolRounds >= MAX_TOOL_ROUNDS || outOfTime) break;
      toolRounds++;

      convo = [...convo, { role: "assistant", content: response.content }];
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
        } else if (isFmTool(tool.name)) {
          const a = await runFmTool(tool.name, tool.input, { supabase, ws, userId: user.id, timeZone: workspace.time_zone });
          if (a.link && !links.includes(a.link)) links.push(a.link);
          results.push({ type: "tool_result", tool_use_id: tool.id, content: a.content, is_error: a.isError });
        } else {
          results.push({ type: "tool_result", tool_use_id: tool.id, content: "Unknown tool", is_error: true });
        }
      }
      convo = [...convo, { role: "user", content: results }];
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

  if (!reply && outputIds.length) reply = "Your file is ready.";
  if (!reply) return NextResponse.json({ error: "no_reply", conversationId }, { status: 502 });
  const { data: botMsg } = await supabase
    .from("assistant_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, user_id: user.id, role: "assistant", content: reply.slice(0, 20000) })
    .select("id")
    .single();

  // Copy each created file into the user's private storage, then list it.
  const created: { id: string; name: string; size: number }[] = [];
  if (botMsg && outputIds.length) {
    for (const fileId of [...new Set(outputIds)].slice(0, MAX_OUTPUTS_PER_REPLY)) {
      try {
        const meta = await client.files.retrieveMetadata(fileId);
        if (meta.size_bytes > MAX_OUTPUT_BYTES) continue;
        const bytes = Buffer.from(await (await client.files.download(fileId)).arrayBuffer());
        const name = meta.filename.split(/[\\/]/).pop() || "file";
        const mime = mimeFor(name);
        const path = `${user.id}/outputs/${crypto.randomUUID()}/${storageKeyName(name)}`;
        const { error: upErr } = await storage.upload(path, bytes, { contentType: mime, upsert: false });
        if (upErr) throw new Error(upErr.message);
        const { data: row, error: rowErr } = await supabase
          .from("assistant_files")
          .insert({
            message_id: botMsg.id,
            conversation_id: conversationId,
            workspace_id: ws,
            user_id: user.id,
            file_name: name.slice(0, 255),
            mime_type: mime,
            size_bytes: bytes.length,
            storage_path: path,
            provider_file_id: fileId,
          })
          .select("id")
          .single();
        if (rowErr || !row) {
          await storage.remove([path]);
          throw new Error(rowErr?.message ?? "row not saved");
        }
        created.push({ id: row.id as string, name, size: bytes.length });
      } catch (err) {
        console.error("[ws-assistant] saving created file failed", err instanceof Error ? err.message : err);
      }
    }
  }

  const convUpdate: Record<string, string | null> = { updated_at: new Date().toISOString() };
  if (containerId && containerId !== startContainer) {
    convUpdate.container_id = containerId;
    convUpdate.container_expires_at = new Date(Date.now() + CONTAINER_DAYS * 24 * 60 * 60 * 1000).toISOString();
  }
  await supabase.from("assistant_conversations").update(convUpdate).eq("id", conversationId);

  return NextResponse.json({
    reply,
    conversationId,
    tasksChanged,
    attachments: extracted.map((f) => f.fileName),
    files: created,
    links,
  });
}
