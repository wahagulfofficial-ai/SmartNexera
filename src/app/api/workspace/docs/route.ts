import { randomUUID } from "node:crypto";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { DM_BUCKET, DocError, engine, engineConfigured, removeFiles, service } from "@/lib/docmaster/engine";
import { dbError, docsApi, log, problem, readableDoc, type Who } from "@/lib/docmaster/server";
import { insertDoc, runAnalyze, runExecute, runPlan, say, startJob, versionRow } from "@/lib/docmaster/jobs";
import { SUPPORTED, cleanTitle, extOf } from "@/lib/docmaster/formats";
import { templateByKey, templateStep } from "@/lib/docmaster/templates";
import type { Comparison, DmPlan } from "@/lib/docmaster/types";

export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("upload"), name: z.string().min(1).max(260), size: z.number().int().min(1) }),
  z.object({ action: z.literal("new"), prompt: z.string().trim().max(8000).default("") }),
  z.object({ action: z.literal("template"), key: z.string().max(60), language: z.enum(["en", "ar"]).default("en"), values: z.record(z.string(), z.unknown()) }),
  z.object({ action: z.literal("saved"), templateId: z.uuid() }),
  z.object({ action: z.literal("compare"), a: z.object({ id: z.uuid(), version: z.number().int() }), b: z.object({ id: z.uuid(), version: z.number().int() }) }),
]);

/** Uploads that were started but never finished leave an empty row. Clears the person's own after a day. */
async function clearUnfinished(who: Who) {
  const { data } = await service().from("dm_documents").select("id").eq("owner_id", who.userId).eq("origin", "uploaded").eq("current_version", 0).lt("created_at", new Date(Date.now() - 86_400_000).toISOString()).limit(20);
  for (const d of data ?? []) {
    const { data: files } = await service().storage.from(DM_BUCKET).list(`${who.ws}/${d.id}`);
    await removeFiles((files ?? []).map((f) => `${who.ws}/${d.id}/${f.name}`));
    await service().from("dm_documents").delete().eq("id", d.id);
  }
}

export async function POST(request: Request) {
  const who = await docsApi({ write: true, limit: { key: "new", max: 60, minutes: 10 } });
  if (who instanceof NextResponse) return who;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 400 });
  const b = parsed.data;
  try {
    if (!engineConfigured()) throw new DocError("not_configured", "The document engine is not connected yet.");
    if (b.action === "upload") {
      const ext = extOf(b.name);
      if (!SUPPORTED.includes(ext)) throw new DocError("unsupported", `Files of type .${ext || "?"} are not supported.`);
      const { data: use, error } = await who.supabase.rpc("dm_my_usage", { ws: who.ws });
      dbError(error);
      const { plan, storage_bytes } = use as { plan: DmPlan; storage_bytes: number };
      if (b.size > plan.max_file_mb * 1048576) throw new DocError("limit_file_size", `Your plan allows files up to ${plan.max_file_mb} MB.`);
      if (plan.storage_mb !== null && storage_bytes + b.size >= plan.storage_mb * 1048576) throw new DocError("limit_storage", "limit_storage");
      after(() => clearUnfinished(who).catch((e) => console.error("[docmaster] clear", e)));
      const doc = await insertDoc(who, { title: b.name.replace(/\.[^.]+$/, ""), ext, origin: "uploaded" });
      const { data, error: e } = await service().storage.from(DM_BUCKET).createSignedUploadUrl(`${who.ws}/${doc.id}/original.${ext}`);
      if (e || !data) throw new DocError("not_saved", "The upload could not be started.");
      return NextResponse.json({ id: doc.id, url: data.signedUrl });
    }

    if (b.action === "new") {
      const doc = await insertDoc(who, { title: cleanTitle(b.prompt.split("\n")[0].slice(0, 60), "New document"), ext: "docx", origin: "created" });
      if (b.prompt) {
        await say(doc.id, who.ws, "user", b.prompt, { userId: who.userId });
        const job = await startJob(who, "plan", doc.id, {});
        after(() => runPlan(who, job, doc, [], b.prompt));
      }
      return NextResponse.json({ id: doc.id });
    }

    if (b.action === "template") {
      const { data: settings } = await who.supabase.from("dm_settings").select("disabled_templates").maybeSingle();
      const t = templateByKey(b.key);
      if (!t || (settings?.disabled_templates ?? []).includes(b.key)) throw new DocError("not_found", "not_found");
      const { data: brand } = await who.supabase.from("dm_brand").select("currency, vat_rate").eq("workspace_id", who.ws).maybeSingle();
      const step = templateStep(t, b.values, b.language, { currency: brand?.currency || undefined, vatRate: brand?.vat_rate ?? undefined });
      const doc = await insertDoc(who, { title: String(step.args.name), ext: t.kind === "sheet" ? "xlsx" : "docx", origin: "created" });
      try {
        const job = await startJob(who, "execute", doc.id, { template: t.key });
        after(() => runExecute(who, job, doc, { steps: [step], questions: [], result: ["n1"], files: [] }, { summary: b.language === "ar" ? `من القالب: ${t.name.ar}` : `From the template: ${t.name.en}` }));
      } catch (e) {
        await service().from("dm_documents").delete().eq("id", doc.id);
        throw e;
      }
      return NextResponse.json({ id: doc.id });
    }

    if (b.action === "saved") {
      const { data: t } = await who.supabase.from("dm_templates").select("id, name, ext, file_path, size_bytes").eq("id", b.templateId).eq("workspace_id", who.ws).maybeSingle();
      if (!t) throw new DocError("not_found", "not_found");
      const doc = await insertDoc(who, { title: t.name, ext: t.ext, origin: "created" });
      const path = `${who.ws}/${doc.id}/${randomUUID()}.${t.ext}`;
      try {
        const { error } = await service().storage.from(DM_BUCKET).copy(t.file_path, path);
        if (error) throw new DocError("missing_file", "The template file could not be read.");
        const job = await startJob(who, "analyze", doc.id, { template: t.id }, Number(t.size_bytes));
        after(() => runAnalyze(who, job, doc, { path, name: `${t.name}.${t.ext}` }, t.name));
      } catch (e) {
        await removeFiles([path]);
        await service().from("dm_documents").delete().eq("id", doc.id);
        throw e;
      }
      return NextResponse.json({ id: doc.id });
    }

    const [da, dbb] = await Promise.all([readableDoc(who, b.a.id), readableDoc(who, b.b.id)]);
    const [va, vb] = await Promise.all([versionRow(da.id, b.a.version), versionRow(dbb.id, b.b.version)]);
    const result = await engine<Comparison>("compare", { before: va.analysis?.text ?? "", after: vb.analysis?.text ?? "" });
    await log(who, "compare", dbb, { with: da.id, versions: [va.number, vb.number] });
    return NextResponse.json(result);
  } catch (e) {
    return problem(e);
  }
}
