import { randomUUID } from "node:crypto";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { DM_BUCKET, DocError, removeFiles, service } from "@/lib/docmaster/engine";
import { dbError, docState, docsApi, log, mustOwn, problem, readableDoc } from "@/lib/docmaster/server";
import { insertDoc, runAnalyze, runExecute, runExport, runPlan, say, startJob, versionRow, type Source } from "@/lib/docmaster/jobs";
import { cleanTitle, exportsFor } from "@/lib/docmaster/formats";
import type { DmPlan, Plan } from "@/lib/docmaster/types";

export const maxDuration = 300;

const version = z.number().int().min(1);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("uploaded") }),
  z.object({ action: z.literal("chat"), text: z.string().trim().min(1).max(8000), version: version.nullable(), with: z.array(z.uuid()).max(9).default([]) }),
  z.object({ action: z.literal("approve"), messageId: z.uuid(), figuresChecked: z.boolean().default(false) }),
  z.object({ action: z.literal("reject"), messageId: z.uuid() }),
  z.object({ action: z.literal("export"), version, format: z.string().max(5) }),
  z.object({ action: z.literal("goto"), version }),
  z.object({ action: z.literal("rename"), title: z.string().trim().min(1).max(160) }),
  z.object({ action: z.literal("share"), team: z.boolean() }),
  z.object({ action: z.literal("favourite"), on: z.boolean() }),
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("untrash") }),
  z.object({ action: z.literal("destroy") }),
  z.object({ action: z.literal("duplicate"), version }),
  z.object({ action: z.literal("template"), version, name: z.string().trim().min(1).max(120) }),
]);

export async function GET(request: Request, ctx: RouteContext<"/api/workspace/docs/[id]">) {
  const who = await docsApi();
  if (who instanceof NextResponse) return who;
  try {
    const v = Number(new URL(request.url).searchParams.get("v"));
    return NextResponse.json(await docState(who, (await ctx.params).id, Number.isInteger(v) && v > 0 ? v : undefined), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return problem(e);
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/workspace/docs/[id]">) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 400 });
  const b = parsed.data;
  // Favourites and the bin still work while the workspace is read-only.
  const who = await docsApi({ write: !["favourite", "trash", "untrash", "destroy"].includes(b.action), limit: { key: b.action === "chat" ? "chat" : "act", max: b.action === "chat" ? 40 : 200, minutes: 10 } });
  if (who instanceof NextResponse) return who;
  const db = service();
  try {
    const doc = await readableDoc(who, (await ctx.params).id, { deleted: b.action === "untrash" || b.action === "destroy" });
    const ok = () => NextResponse.json({ ok: true });
    switch (b.action) {
      case "uploaded": {
        mustOwn(who, doc);
        if (doc.origin !== "uploaded" || doc.current_version > 0) throw new DocError("not_found", "not_found");
        const path = `${who.ws}/${doc.id}/original.${doc.ext}`;
        const { data: info } = await db.storage.from(DM_BUCKET).info(path);
        if (!info) throw new DocError("missing_file", "The upload did not arrive. Please try again.");
        try {
          const job = await startJob(who, "analyze", doc.id, {}, info.size ?? 0);
          after(() => runAnalyze(who, job, doc, { path, name: `${doc.title}.${doc.ext}` }, "Original"));
        } catch (e) {
          await removeFiles([path]);
          await db.from("dm_documents").delete().eq("id", doc.id);
          throw e;
        }
        return ok();
      }
      case "chat": {
        const sources: Source[] = [];
        if (doc.current_version > 0) sources.push({ doc, version: b.version ?? doc.current_version });
        for (const id of new Set(b.with.filter((x) => x !== doc.id))) {
          const other = await readableDoc(who, id);
          if (other.current_version > 0) sources.push({ doc: other, version: other.current_version });
        }
        const job = await startJob(who, "plan", doc.id, { versions: sources.map((s) => [s.doc.id, s.version]) });
        await say(doc.id, who.ws, "user", b.text, { userId: who.userId });
        after(() => runPlan(who, job, doc, sources, b.text));
        return ok();
      }
      case "approve": {
        const { data: m } = await who.supabase.from("dm_messages").select("id, plan, plan_status").eq("id", b.messageId).eq("document_id", doc.id).maybeSingle();
        const plan = m?.plan as Plan | null;
        if (!plan || (m!.plan_status !== "proposed" && m!.plan_status !== "failed")) throw new DocError("not_found", "not_found");
        if (!b.figuresChecked && plan.steps.some((s) => s.new_figures?.length)) throw new DocError("confirm_figures", "Please confirm the new figures first.");
        // The person approving must still be able to see every file the plan uses.
        for (const f of plan.files) await readableDoc(who, f.documentId);
        const job = await startJob(who, "execute", doc.id, { messageId: b.messageId });
        await db.from("dm_messages").update({ plan_status: "running" }).eq("id", b.messageId);
        await log(who, "approve", doc, { steps: plan.steps.map((s) => s.op), figures: plan.steps.flatMap((s) => s.new_figures ?? []).slice(0, 50) });
        after(() => runExecute(who, job, doc, plan, { messageId: b.messageId }));
        return ok();
      }
      case "reject":
        await db.from("dm_messages").update({ plan_status: "rejected" }).eq("id", b.messageId).eq("document_id", doc.id).eq("plan_status", "proposed");
        return ok();
      case "export": {
        const v = await versionRow(doc.id, b.version);
        if (!exportsFor(v.ext).includes(b.format)) throw new DocError("unsupported", "This format is not available for this file.");
        const job = await startJob(who, "execute", doc.id, { export: b.format, version: b.version });
        after(() => runExport(who, job, doc, b.version, b.format));
        return ok();
      }
      case "goto": {
        // Undo, redo and restore only move a pointer. No version is ever changed or removed.
        const v = await versionRow(doc.id, b.version);
        dbError((await db.from("dm_documents").update({ current_version: v.number, ext: v.ext, doc_type: v.analysis?.type ?? doc.doc_type, updated_at: new Date().toISOString() }).eq("id", doc.id)).error);
        await db.from("dm_messages").update({ plan_status: "replaced" }).eq("document_id", doc.id).eq("plan_status", "proposed");
        await log(who, "restore", doc, { from: doc.current_version, to: v.number });
        return ok();
      }
      case "rename":
        dbError((await db.from("dm_documents").update({ title: cleanTitle(b.title) }).eq("id", doc.id)).error);
        await log(who, "rename", { id: doc.id, title: cleanTitle(b.title) }, { from: doc.title });
        return ok();
      case "share": {
        mustOwn(who, doc);
        if (b.team) {
          const { data } = await who.supabase.rpc("dm_my_usage", { ws: who.ws });
          if (!(data as { plan: DmPlan } | null)?.plan.allow_team_sharing) throw new DocError("limit_team", "Sharing with the team is not part of your plan.");
        }
        dbError((await db.from("dm_documents").update({ visibility: b.team ? "team" : "private" }).eq("id", doc.id)).error);
        await log(who, b.team ? "share" : "unshare", doc);
        return ok();
      }
      case "favourite":
        if (b.on) await db.from("dm_favourites").upsert({ user_id: who.userId, document_id: doc.id });
        else await db.from("dm_favourites").delete().eq("user_id", who.userId).eq("document_id", doc.id);
        return ok();
      case "trash":
      case "untrash":
        mustOwn(who, doc);
        dbError((await db.from("dm_documents").update({ deleted_at: b.action === "trash" ? new Date().toISOString() : null }).eq("id", doc.id)).error);
        await log(who, b.action === "trash" ? "trash" : "untrash", doc);
        return ok();
      case "destroy": {
        mustOwn(who, doc);
        if (!doc.deleted_at) throw new DocError("not_found", "not_found");
        const { data: vs } = await db.from("dm_versions").select("file_path, preview_path, exports").eq("document_id", doc.id);
        await log(who, "destroy", { id: doc.id, title: doc.title }, { versions: vs?.length ?? 0 });
        dbError((await db.from("dm_documents").delete().eq("id", doc.id)).error);
        await removeFiles((vs ?? []).flatMap((v) => [v.file_path, v.preview_path, ...Object.values((v.exports ?? {}) as Record<string, { path: string }>).map((x) => x.path)]));
        return ok();
      }
      case "duplicate":
      case "template": {
        const v = await versionRow(doc.id, b.version);
        const name = b.action === "template" ? cleanTitle(b.name).slice(0, 120) : cleanTitle(`${doc.title} (2)`);
        if (b.action === "template") {
          const path = `${who.ws}/templates/${randomUUID()}.${v.ext}`;
          const { data: use } = await who.supabase.rpc("dm_my_usage", { ws: who.ws });
          const u = use as { plan: DmPlan; storage_bytes: number } | null;
          if (u?.plan.storage_mb != null && u.storage_bytes + Number(v.size_bytes) >= u.plan.storage_mb * 1048576) throw new DocError("limit_storage", "limit_storage");
          const { error } = await db.storage.from(DM_BUCKET).copy(v.file_path, path);
          if (error) throw new DocError("not_saved", "The template could not be saved.");
          dbError((await db.from("dm_templates").insert({ workspace_id: who.ws, name, ext: v.ext, file_path: path, size_bytes: v.size_bytes, created_by: who.userId })).error);
          await log(who, "save_template", { id: doc.id, title: name });
          return ok();
        }
        const copy = await insertDoc(who, { title: name, ext: v.ext, origin: "created" });
        const path = `${who.ws}/${copy.id}/${randomUUID()}.${v.ext}`;
        try {
          const { error } = await db.storage.from(DM_BUCKET).copy(v.file_path, path);
          if (error) throw new DocError("not_saved", "The copy could not be saved.");
          const job = await startJob(who, "analyze", copy.id, { copyOf: doc.id }, Number(v.size_bytes));
          after(() => runAnalyze(who, job, copy, { path, name: `${name}.${v.ext}` }, doc.title));
        } catch (e) {
          await removeFiles([path]);
          await db.from("dm_documents").delete().eq("id", copy.id);
          throw e;
        }
        return NextResponse.json({ id: copy.id });
      }
    }
  } catch (e) {
    return problem(e);
  }
}
