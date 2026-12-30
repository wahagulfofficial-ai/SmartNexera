"use client";

import { SUPPORTED, extOf } from "@/lib/docmaster/formats";

export type ApiError = { error?: string; message?: string };

/** Calls a document API. Throws {error, message}, which `errorText` turns into words. */
export async function call<T = { ok: true }>(path: string, body: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/workspace/docs${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw { error: "error" } satisfies ApiError;
  }
  const d = await r.json().catch(() => ({ error: "error" }));
  if (!r.ok) throw d as ApiError;
  return d as T;
}

export const supported = (name: string) => SUPPORTED.includes(extOf(name));

/** Stores a file straight in private storage with a one-time link, then has it read. Returns the document id. */
export async function uploadFile(file: File, onProgress: (share: number) => void): Promise<string> {
  const { id, url } = await call<{ id: string; url: string }>("", { action: "upload", name: file.name, size: file.size });
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", file.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? resolve() : reject({ error: "error" }));
    x.onerror = () => reject({ error: "error" });
    x.send(file);
  });
  await call(`/${id}`, { action: "uploaded" });
  return id;
}
