import "server-only";
import { getServiceClient } from "@/lib/supabase/admin";

/** Private bucket. Only the server hands out links to it, after checking who asks. */
export const DM_BUCKET = "docmaster";

export class DocError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export const engineConfigured = () => Boolean(process.env.DOCMASTER_URL && process.env.DOCMASTER_SECRET);

/** Calls the document engine. Its own refusals come back as DocError with a message for the user. */
export async function engine<T>(path: string, body: unknown): Promise<T> {
  if (!engineConfigured()) throw new DocError("not_configured", "The document engine is not connected yet.");
  let res: Response;
  try {
    res = await fetch(`${process.env.DOCMASTER_URL!.replace(/\/$/, "")}/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.DOCMASTER_SECRET}` },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(285_000),
    });
  } catch (e) {
    console.error("[docmaster] engine unreachable", path, (e as Error).name);
    throw new DocError((e as Error).name === "TimeoutError" ? "timeout" : "engine_down", "The document engine did not answer. Nothing was changed. Please try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!res.ok || !data) {
    console.error("[docmaster] engine", path, res.status, data?.error);
    throw new DocError(data?.error ?? "engine_down", data?.message ?? "The document engine could not do this. Nothing was changed.");
  }
  return data;
}

export async function engineHealth(): Promise<{ up: boolean; ai: boolean; configured: boolean }> {
  if (!engineConfigured()) return { up: false, ai: false, configured: false };
  try {
    const r = await fetch(`${process.env.DOCMASTER_URL!.replace(/\/$/, "")}/healthz`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const d = (await r.json()) as { ok?: boolean; ai?: boolean; configured?: boolean };
    return { up: Boolean(r.ok && d.ok), ai: Boolean(d.ai), configured: Boolean(d.configured) };
  } catch {
    return { up: false, ai: false, configured: true };
  }
}

export function service() {
  const c = getServiceClient();
  if (!c) throw new DocError("not_configured", "The database is not connected.");
  return c;
}

export async function readLink(path: string, seconds = 600, download?: string) {
  const { data, error } = await service().storage.from(DM_BUCKET).createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error || !data) throw new DocError("missing_file", "The file could not be read from storage.");
  return data.signedUrl;
}

/** A one-time link that lets the holder store one file at this path. */
export async function writeLink(path: string) {
  const { data, error } = await service().storage.from(DM_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new DocError("not_saved", "The file could not be saved.");
  return data.signedUrl;
}

export async function removeFiles(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => Boolean(p));
  for (let i = 0; i < list.length; i += 100) await service().storage.from(DM_BUCKET).remove(list.slice(i, i + 100));
}
