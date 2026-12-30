import "server-only";
import { randomUUID } from "node:crypto";
import { DocError, engine, readLink, removeFiles, service, writeLink } from "./engine";
import { dbError, engineBrand, log, type DocRow, type Who } from "./server";
import { cleanTitle, extOf } from "./formats";
import type { Analysis, Plan, Quality, Step } from "./types";

type Actor = Pick<Who, "ws" | "userId">;
type Used = { model?: string; input_tokens: number; output_tokens: number };

/** Reserves the work in the database, which checks the plan's limits under a lock. */
export async function startJob(who: Actor, kind: "analyze" | "plan" | "execute", documentId: string | null, input: object, newBytes = 0): Promise<string> {
  const { data, error } = await service().rpc("dm_start_job", { ws: who.ws, uid: who.userId, p_kind: kind, doc: documentId, p_input: input, p_new_bytes: newBytes });
  dbError(error);
  return data as string;
}

async function endJob(id: string, patch: { result?: unknown; error?: DocError }) {
  await service().from("dm_jobs").update({
    status: patch.error ? "failed" : "done", result: patch.result ?? null, error_code: patch.error?.code ?? null, error_message: patch.error?.message.slice(0, 1000) ?? null, finished_at: new Date().toISOString(),
  }).eq("id", id).eq("status", "running");
}

/** Runs work and always closes its job row, so the screen never waits for nothing. */
async function guarded(jobId: string, work: () => Promise<unknown>, onError?: (e: DocError) => Promise<unknown>) {
  try {
    await endJob(jobId, { result: await work() });
  } catch (e) {
    const err = e instanceof DocError ? e : new DocError("error", "Something went wrong. Nothing was changed.");
    if (!(e instanceof DocError)) console.error("[docmaster] job", jobId, e);
    try {
      await onError?.(err);
    } finally {
      await endJob(jobId, { error: err });
    }
  }
}

async function addUsage(who: Actor, jobId: string, u: Used | undefined) {
  if (u && u.input_tokens + u.output_tokens > 0) {
    await service().from("dm_usage").insert({ workspace_id: who.ws, user_id: who.userId, job_id: jobId, model: u.model ?? "", input_tokens: u.input_tokens, output_tokens: u.output_tokens });
  }
}

async function aiChoice() {
  const { data } = await service().from("dm_settings").select("ai_provider, ai_model").maybeSingle();
  return data?.ai_provider || data?.ai_model ? { provider: data.ai_provider, model: data.ai_model } : null;
}

const newPath = (ws: string, doc: string, ext: string) => `${ws}/${doc}/${randomUUID()}.${ext}`;

type NewVersion = { file: string; preview: string | null; ext: string; size: number; summary: string; basedOn?: number | null; analysis?: unknown; quality?: unknown; steps?: unknown };
export async function addVersion(documentId: string, userId: string, v: NewVersion): Promise<number> {
  const { data, error } = await service().rpc("dm_add_version", {
    doc: documentId, uid: userId, p_file: v.file, p_preview: v.preview, p_ext: v.ext, p_size: v.size, p_summary: v.summary, p_based_on: v.basedOn ?? null,
    p_analysis: v.analysis ?? null, p_quality: v.quality ?? null, p_steps: v.steps ?? null,
  });
  dbError(error);
  return data as number;
}

export async function say(documentId: string, ws: string, role: "user" | "assistant", content: string, extra: { userId?: string; plan?: Plan; planStatus?: string; version?: number } = {}) {
  const { data, error } = await service().from("dm_messages").insert({
    document_id: documentId, workspace_id: ws, role, content: content.slice(0, 12000), user_id: extra.userId ?? null, plan: extra.plan ?? null, plan_status: extra.planStatus ?? null, version_number: extra.version ?? null,
  }).select("id").single();
  dbError(error);
  return data!.id as string;
}

export async function insertDoc(who: Actor, d: { title: string; ext: string; origin: "uploaded" | "created"; visibility?: string }): Promise<DocRow> {
  const { data, error } = await service().from("dm_documents").insert({ workspace_id: who.ws, owner_id: who.userId, title: cleanTitle(d.title), ext: d.ext, origin: d.origin, visibility: d.visibility ?? "private" }).select("*").single();
  dbError(error);
  return data as DocRow;
}

/* ------------------------------- Analyze ------------------------------- */

type Analyzed = { analysis: Analysis; preview: boolean; ext: string; size: number };

/** Reads a just-uploaded file and makes it version 1. The uploaded file itself is never touched. */
export async function runAnalyze(who: Actor, jobId: string, doc: DocRow, file: { path: string; name: string }, summary: string) {
  await guarded(jobId, async () => {
    const preview = newPath(who.ws, doc.id, "pdf");
    const r = await engine<Analyzed>("analyze", { file: { id: "f1", url: await readLink(file.path), name: file.name }, preview: { url: await writeLink(preview) } });
    await addVersion(doc.id, who.userId, { file: file.path, preview: r.preview ? preview : null, ext: r.ext, size: r.size, summary, analysis: r.analysis });
    await log(who, doc.origin === "uploaded" ? "upload" : "create", doc, { ext: r.ext, size: r.size });
    return { version: 1 };
  });
}

/* --------------------------------- Plan --------------------------------- */

type VersionRow = { document_id: string; number: number; ext: string; file_path: string; preview_path: string | null; analysis: Analysis | null; size_bytes: number };
export async function versionRow(documentId: string, number: number): Promise<VersionRow> {
  const { data } = await service().from("dm_versions").select("document_id, number, ext, file_path, preview_path, analysis, size_bytes").eq("document_id", documentId).eq("number", number).maybeSingle();
  if (!data) throw new DocError("not_found", "not_found");
  return data as VersionRow;
}

export type Source = { doc: DocRow; version: number };

/** Archives go to the planner as the documents inside them. */
export function planFiles(sources: { id: string; name: string; analysis: Analysis }[]) {
  return sources.flatMap((s) =>
    s.analysis.format === "zip" ? (s.analysis.files ?? []).map((f) => ({ id: f.id.replace(/^f\d+/, s.id), name: f.name, analysis: f.analysis })) : [s],
  ).map((f) => ({ id: f.id, name: f.name, analysis: { ...f.analysis, files: undefined } }));
}

export async function runPlan(who: Actor & { timeZone: string }, jobId: string, doc: DocRow, sources: Source[], text: string) {
  await guarded(jobId, async () => {
    const [rows, { data: history }, brand, ai] = await Promise.all([
      Promise.all(sources.map((s) => versionRow(s.doc.id, s.version))),
      service().from("dm_messages").select("role, content").eq("document_id", doc.id).order("created_at", { ascending: false }).limit(13),
      engineBrand(who.ws),
      aiChoice(),
    ]);
    if (rows.some((r) => !r.analysis)) throw new DocError("missing_file", "This version has not been read yet.");
    delete brand.logo_url;
    const refs = sources.map((s, i) => ({ id: `f${i + 1}`, documentId: s.doc.id, version: s.version }));
    const r = await engine<{ reply: string; questions: string[]; steps: Step[]; result: string[]; usage: Used }>("plan", {
      instruction: text,
      files: planFiles(rows.map((v, i) => ({ id: refs[i].id, name: `${sources[i].doc.title}.${v.ext}`, analysis: v.analysis! }))),
      brand, ai,
      // The newest message is the request itself.
      history: (history ?? []).slice(1).reverse(),
      today: new Intl.DateTimeFormat("en-CA", { timeZone: who.timeZone }).format(new Date()),
    });
    await addUsage(who, jobId, r.usage);
    const reply = [r.reply, ...r.questions.filter((q) => !r.reply.includes(q))].filter(Boolean).join("\n\n");
    const has = r.steps.length > 0;
    await service().from("dm_messages").update({ plan_status: "replaced" }).eq("document_id", doc.id).eq("plan_status", "proposed");
    await say(doc.id, who.ws, "assistant", reply || "Done.", has ? { plan: { steps: r.steps, questions: r.questions, result: r.result, files: refs }, planStatus: "proposed" } : {});
    return { steps: r.steps.length };
  }, async (e) => say(doc.id, who.ws, "assistant", e.message));
}

/* -------------------------------- Execute ------------------------------- */

type Executed = { ext: string; size: number; stem: string; creates: boolean; log: { step: number; op: string; done: string }[]; quality: Quality; analysis: Analysis; usage: Used };

/**
 * Runs steps on stored versions and saves the outcome as a new version, or as
 * a new document when the steps made a new file next to an existing one.
 */
export async function runExecute(who: Actor, jobId: string, doc: DocRow, plan: Plan, opts: { messageId?: string; summary?: string; base?: number } = {}) {
  const saved: string[] = [];
  await guarded(jobId, async () => {
    const [rows, brand, ai] = await Promise.all([Promise.all(plan.files.map((f) => versionRow(f.documentId, f.version))), engineBrand(who.ws), aiChoice()]);
    const { data: titles } = await service().from("dm_documents").select("id, title").in("id", plan.files.length ? plan.files.map((f) => f.documentId) : [doc.id]);
    const title = new Map((titles ?? []).map((t) => [t.id as string, t.title as string]));
    // The final type is only known at the end, so the file is stored without one.
    const file = `${who.ws}/${doc.id}/${randomUUID()}`;
    const preview = newPath(who.ws, doc.id, "pdf");
    saved.push(file, preview);
    const r = await engine<Executed>("execute", {
      files: await Promise.all(rows.map(async (v, i) => ({ id: plan.files[i].id, url: await readLink(v.file_path), name: `${title.get(v.document_id) ?? "Document"}.${v.ext}` }))),
      steps: plan.steps.map((s) => ({ op: s.op, file: s.file ?? null, args: s.args })),
      result: plan.result, brand, ai,
      before_text: rows[0]?.document_id === doc.id ? rows[0].analysis?.text ?? null : null,
      output: { url: await writeLink(file) }, preview: { url: await writeLink(preview) },
    });
    await addUsage(who, jobId, r.usage);
    const summary = opts.summary ?? r.log.map((l) => l.done).join(" ");
    const main = plan.files.find((f) => f.documentId === doc.id);
    const separate = r.creates && doc.current_version > 0;
    const target = separate ? await insertDoc(who, { title: r.stem, ext: r.ext, origin: "created" }) : doc;
    const number = await addVersion(target.id, who.userId, { file, preview, ext: r.ext, size: r.size, summary, basedOn: separate ? null : main?.version ?? opts.base ?? null, analysis: r.analysis, quality: r.quality, steps: plan.steps });
    saved.length = 0;
    if (doc.current_version === 0 && doc.origin === "created" && r.stem) await service().from("dm_documents").update({ title: cleanTitle(r.stem) }).eq("id", doc.id);
    if (opts.messageId) await service().from("dm_messages").update({ plan_status: "done" }).eq("id", opts.messageId);
    if (separate) await say(doc.id, who.ws, "assistant", `${summary}\n\n[${target.title}](/app/docs/${target.id})`);
    else if (opts.messageId) await say(doc.id, who.ws, "assistant", summary, { version: number });
    await log(who, separate || doc.current_version === 0 ? "create" : "edit", { id: target.id, title: target.title }, { version: number, steps: plan.steps.map((s) => s.op), quality: r.quality.result });
    return { documentId: target.id, version: number };
  }, async (e) => {
    await removeFiles(saved);
    if (opts.messageId) {
      await service().from("dm_messages").update({ plan_status: "failed" }).eq("id", opts.messageId);
      await say(doc.id, who.ws, "assistant", e.message);
    }
  });
}

/** One version in another format, for downloading. Kept, so the next download is instant. */
export async function runExport(who: Actor, jobId: string, doc: DocRow, version: number, format: string) {
  const saved: string[] = [];
  await guarded(jobId, async () => {
    const v = await versionRow(doc.id, version);
    const file = `${who.ws}/${doc.id}/${randomUUID()}`;
    const preview = newPath(who.ws, doc.id, "pdf");
    saved.push(file, preview);
    const r = await engine<Executed>("execute", {
      files: [{ id: "f1", url: await readLink(v.file_path), name: `${doc.title}.${v.ext}` }],
      steps: [{ op: "convert", file: "f1", args: { to: format } }], result: ["f1"], brand: {},
      output: { url: await writeLink(file) }, preview: { url: await writeLink(preview) },
    });
    const { error } = await service().rpc("dm_add_export", { doc: doc.id, p_number: version, p_format: format, p_path: file, p_size: r.size });
    dbError(error);
    saved.splice(0, 1);
    await removeFiles(saved);
    return { format, notes: r.quality.checks.filter((c) => c.check === "note").map((c) => c.detail) };
  }, async () => removeFiles(saved));
}

export { extOf };
