import { NextResponse } from "next/server";
import { z } from "zod";
import { fmApi, FM_BUCKET, isUuid } from "@/lib/fm/server";
import { IngestError, classify, matchContractor, readDocument } from "@/lib/fm/ingest";
import { DOC_TYPES, isDepartment, type Department } from "@/lib/fm/departments";
import { ASSISTANT_BUCKET, isOwnUploadPath, mimeFor, storageKeyName } from "@/lib/workspace/assistant-files";

export const maxDuration = 300;

const bodySchema = z.object({
  path: z.string().max(600),
  name: z.string().trim().min(1).max(255),
  // "auto" lets the AI suggest it.
  docType: z.enum([...DOC_TYPES, "auto"]).default("auto"),
  department: z.string().max(20).default("auto"),
  contractorId: z.string().max(40).default(""),
  workOrderId: z.string().max(40).default(""),
  month: z.string().max(7).default(""),
});

/**
 * Adds a document to the shared library. The browser has put the file in the
 * user's own private folder; here it is read, classified, and moved to the
 * company folder. Everything runs with the user's own session, so the
 * database decides which departments they can file it under.
 */
export async function POST(request: Request) {
  const api = await fmApi({ write: true, limit: { key: "doc", max: 40, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, userId } = api;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isOwnUploadPath(userId, parsed.data.path)) return NextResponse.json({ error: "validation" }, { status: 422 });
  const input = parsed.data;

  const inbox = supabase.storage.from(ASSISTANT_BUCKET);
  try {
    const { data: blob, error } = await inbox.download(input.path);
    if (error || !blob) return NextResponse.json({ error: "unreadable" }, { status: 422 });

    const owner = { workspaceId: ws, userId };
    const doc = await readDocument(new File([blob], input.name), owner, input.docType !== "evidence");
    const wanted = input.docType === "auto" || input.department === "auto" ? await classify(doc.fileName, doc.chunks, owner) : null;

    let department: Department | null = isDepartment(input.department) ? input.department : null;
    if (input.department === "auto") {
      department = wanted?.department ?? null;
      // An employee can only file under their own departments.
      if (!api.isManager && (!department || !api.departments.includes(department))) department = api.departments.length === 1 ? api.departments[0] : null;
    }
    let contractorId = isUuid(input.contractorId) ? input.contractorId : null;
    if (!contractorId && wanted?.contractor) {
      const { data: list } = await supabase.from("fm_contractors").select("id, name").eq("workspace_id", ws);
      contractorId = matchContractor(wanted.contractor, (list ?? []) as { id: string; name: string }[])?.id ?? null;
    }
    const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(input.month) ? input.month : wanted?.month ?? null;
    const path = `${ws}/${crypto.randomUUID()}/${storageKeyName(doc.fileName)}`;

    const { data: row, error: rowError } = await supabase
      .from("fm_documents")
      .insert({
        workspace_id: ws,
        file_name: doc.fileName,
        file_type: doc.fileType,
        size_bytes: doc.bytes.length,
        page_count: doc.pageCount,
        doc_type: input.docType === "auto" ? wanted?.docType ?? "other" : input.docType,
        department,
        contractor_id: contractorId,
        work_order_id: isUuid(input.workOrderId) ? input.workOrderId : null,
        period_month: month ? `${month}-01` : null,
        storage_path: path,
        read_by_ai: doc.readByAi,
        classified_by_ai: !!wanted,
        truncated: doc.truncated,
        uploaded_by: userId,
      })
      .select("id")
      .single();
    if (rowError || !row) {
      console.error("[fm-documents] row not saved", rowError?.message);
      return NextResponse.json({ error: "storage" }, { status: 422 });
    }

    // The row exists first: storage policies follow it.
    const { error: upError } = await supabase.storage.from(FM_BUCKET).upload(path, doc.bytes, { contentType: mimeFor(doc.fileName), upsert: false });
    let failed = upError?.message;
    for (let i = 0; !failed && i < doc.chunks.length; i += 100) {
      const { error: chunkError } = await supabase.from("fm_document_chunks").insert(
        doc.chunks.slice(i, i + 100).map((c, j) => ({ document_id: row.id, workspace_id: ws, position: i + j, ref: c.ref, content: c.content })),
      );
      failed = chunkError?.message;
    }
    if (failed) {
      console.error("[fm-documents] save failed", failed);
      await supabase.storage.from(FM_BUCKET).remove([path]);
      await supabase.from("fm_documents").delete().eq("id", row.id);
      return NextResponse.json({ error: "storage" }, { status: 500 });
    }
    return NextResponse.json({ id: row.id });
  } catch (err) {
    if (err instanceof IngestError) return NextResponse.json({ error: err.code }, { status: err.code === "ai_unavailable" ? 502 : 422 });
    console.error("[fm-documents]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "error" }, { status: 500 });
  } finally {
    await inbox.remove([input.path]);
  }
}
