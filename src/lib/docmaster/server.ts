import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { isUuid } from "@/lib/fm/server";
import { DocError, readLink, service } from "./engine";
import type { Analysis, Brand, DocState, Message, OutlineItem, Plan, PlanStatus, Quality } from "./types";

export type Who = { supabase: SupabaseClient; userId: string; ws: string; isAdmin: boolean; canWrite: boolean; timeZone: string };

/** The signed-in member behind an API call, or a JSON error. */
export async function docsApi(opts: { write?: boolean; limit?: { key: string; max: number; minutes: number } } = {}): Promise<Who | NextResponse> {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  const supabase = await getServerClient();
  if (!supabase) return fail("not_configured", 503);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("unauthorized", 401);
  const { data: m } = await supabase.from("workspace_members").select("workspace_id, access_role, workspaces(time_zone)").eq("user_id", auth.user.id).eq("status", "active").maybeSingle();
  if (!m) return fail("forbidden", 403);
  if (opts.limit && !rateLimit(`dm:${opts.limit.key}:${auth.user.id}`, opts.limit.max, opts.limit.minutes * 60_000).ok) return fail("rate_limited", 429);
  const { data: ok } = await supabase.rpc("ws_can_write", { ws: m.workspace_id });
  if (opts.write && !ok) return fail("read_only", 402);
  return {
    supabase, userId: auth.user.id, ws: m.workspace_id as string, isAdmin: m.access_role === "owner" || m.access_role === "admin", canWrite: Boolean(ok),
    timeZone: (m.workspaces as unknown as { time_zone: string } | null)?.time_zone ?? "UTC",
  };
}

const LIMITS = ["read_only", "document_busy", "too_many_running", "limit_jobs", "limit_ai", "limit_storage", "limit_file_size", "not_found"];

/** Turns anything thrown into a JSON error without leaking internals. */
export function problem(e: unknown) {
  if (e instanceof DocError) {
    const status = e.code.startsWith("limit_") || e.code === "read_only" ? 402 : e.code === "not_found" ? 404 : e.code === "document_busy" || e.code === "too_many_running" ? 409 : 422;
    return NextResponse.json({ error: e.code, message: e.message }, { status });
  }
  console.error("[docmaster]", e);
  return NextResponse.json({ error: "error" }, { status: 500 });
}

/** A database refusal such as "limit_jobs" as a DocError. */
export function dbError(error: { message: string } | null): asserts error is null {
  if (!error) return;
  const code = LIMITS.find((c) => error.message.includes(c));
  if (code) throw new DocError(code, code);
  throw new Error(`docmaster db: ${error.message}`);
}

export type DocRow = {
  id: string; workspace_id: string; owner_id: string | null; title: string; origin: "uploaded" | "created"; visibility: "private" | "team";
  doc_type: string | null; ext: string; current_version: number; deleted_at: string | null; created_at: string; updated_at: string;
};

/**
 * Reads a document with the person's own session, so the database decides
 * whether they may see it. Everything the server does with its own rights
 * starts from a row that came through here.
 */
export async function readableDoc(who: Who, id: unknown, opts: { deleted?: boolean } = {}): Promise<DocRow> {
  if (!isUuid(id)) throw new DocError("not_found", "not_found");
  const { data } = await who.supabase.from("dm_documents").select("*").eq("id", id).eq("workspace_id", who.ws).maybeSingle();
  if (!data || (data.deleted_at && !opts.deleted)) throw new DocError("not_found", "not_found");
  return data as DocRow;
}

/** Only the owner removes a document or changes who sees it. */
export function mustOwn(who: Who, doc: DocRow) {
  if (doc.owner_id !== who.userId) throw new DocError("forbidden", "forbidden");
}

export async function log(who: Pick<Who, "ws" | "userId">, action: string, doc: { id: string; title: string } | null, details: Record<string, unknown> = {}) {
  const { error } = await service().from("dm_activity").insert({ workspace_id: who.ws, user_id: who.userId, document_id: doc?.id ?? null, action, title: (doc?.title ?? "").slice(0, 200), details });
  if (error) console.error("[docmaster] activity", error.message);
}

/** The saved company details as the engine wants them. The logo goes along as a short-lived link. */
export async function engineBrand(ws: string): Promise<Record<string, unknown>> {
  const { data } = await service().from("dm_brand").select("*").eq("workspace_id", ws).maybeSingle();
  const b = data as Brand | null;
  if (!b) return {};
  const out: Record<string, unknown> = {};
  for (const k of ["company_name", "address", "phone", "email", "website", "tax_number", "currency", "font"] as const) if (b[k]) out[k] = b[k];
  if (b.color) out.color = b.color.replace("#", "");
  if (b.vat_rate !== null) out.vat_rate = String(b.vat_rate);
  if (b.logo_path) {
    out.has_logo = true;
    out.logo_url = await readLink(b.logo_path);
  }
  return out;
}

const heading = (b: OutlineItem) => /^(title|heading)/i.test(b.style ?? "");

/** The parts of a document for the navigation list. */
export function sectionsOf(a: Pick<Analysis, "format" | "outline">) {
  const out: { id: string; text: string; level: number }[] = [];
  for (const [i, b] of (a.outline ?? []).entries()) {
    if (b.type === "paragraph" && heading(b) && b.text) out.push({ id: b.id, text: b.text, level: /title/i.test(b.style!) ? 1 : Number(b.style!.replace(/\D/g, "")) || 1 });
    else if (b.type === "sheet") out.push({ id: `s${i}`, text: b.name ?? b.id, level: 1 });
    else if (b.type === "slide") {
      const first = (b as unknown as { shapes?: { text?: string }[] }).shapes?.find((s) => s.text)?.text ?? "";
      out.push({ id: b.id, text: `${i + 1}. ${first.split("\n")[0]}`, level: 1 });
    }
  }
  return out.slice(0, 200).map((s) => ({ ...s, text: s.text.slice(0, 120) }));
}

/** Everything the workspace screen shows. All reads use the person's own session. */
export async function docState(who: Who, id: string, wanted?: number): Promise<DocState> {
  const doc = await readableDoc(who, id);
  const [{ data: versions }, { data: messages }, { data: jobs }, { data: fav }, { data: people }] = await Promise.all([
    who.supabase.from("dm_versions").select("number, based_on, ext, size_bytes, summary, created_at, created_by").eq("document_id", id).order("number", { ascending: false }).limit(200),
    who.supabase.from("dm_messages").select("id, role, content, plan, plan_status, version_number, created_at").eq("document_id", id).order("created_at", { ascending: false }).limit(100),
    who.supabase.from("dm_jobs").select("id, kind, status, error_code, error_message, created_at").eq("document_id", id).order("created_at", { ascending: false }).limit(1),
    who.supabase.from("dm_favourites").select("document_id").eq("document_id", id).maybeSingle(),
    who.supabase.from("workspace_members").select("user_id, full_name").eq("workspace_id", who.ws),
  ]);
  const names = new Map((people ?? []).map((p) => [p.user_id as string, p.full_name as string | null]));
  const number = wanted && versions?.some((v) => v.number === wanted) ? wanted : doc.current_version;
  const { data: v } = number
    ? await who.supabase.from("dm_versions").select("number, ext, analysis, quality, exports").eq("document_id", id).eq("number", number).maybeSingle()
    : { data: null };
  const a = v?.analysis as Analysis | null;
  const last = jobs?.[0];
  // The engine stops after five minutes. Older work is dead, whatever its row says.
  const running = last?.status === "running" && Date.now() - new Date(last.created_at).getTime() < 6 * 60_000;
  return {
    id: doc.id, title: doc.title, ext: doc.ext, mine: doc.owner_id === who.userId, visibility: doc.visibility, favourite: Boolean(fav), origin: doc.origin, current: doc.current_version,
    versions: (versions ?? []).map((x) => ({ number: x.number, basedOn: x.based_on, ext: x.ext, size: Number(x.size_bytes), summary: x.summary, createdAt: x.created_at, by: names.get(x.created_by) ?? null })),
    view: v && {
      number: v.number, type: a?.type ?? "document", language: a?.language ?? "", words: a?.words ?? 0, pages: a?.pages ?? null, warnings: a?.warnings ?? [], missing: a?.missing ?? [],
      problems: a?.money?.problems ?? [], scan: a?.scan ?? null, sections: a ? sectionsOf(a) : [], files: (a?.files ?? []).map((f) => ({ id: f.id, name: f.name })),
      quality: v.quality as Quality | null, exports: Object.keys((v.exports as Record<string, unknown>) ?? {}),
    },
    messages: (messages ?? []).reverse().map((m) => ({ id: m.id, role: m.role, content: m.content, plan: m.plan as Plan | null, planStatus: m.plan_status as PlanStatus | null, version: m.version_number, createdAt: m.created_at }) as Message),
    job: running ? { id: last.id, kind: last.kind, startedAt: last.created_at } : null,
    lastError: last && !running && last.status !== "done" ? { code: last.error_code ?? "timeout", message: last.error_message ?? "" } : null,
    canWrite: who.canWrite,
  };
}
