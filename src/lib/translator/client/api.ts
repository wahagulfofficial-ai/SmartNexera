import type { ConversationTurn } from "@/lib/translator/server/conversation";
import { ERROR_CODES, type ErrorCode } from "@/lib/translator/types";

export class ApiFailure extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

async function post(url: string, init: RequestInit): Promise<Response> {
  if (!navigator.onLine) throw new ApiFailure("offline");
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(60_000), ...init });
  } catch {
    throw new ApiFailure(navigator.onLine ? "network" : "offline");
  }
  if (res.ok) return res;
  const code = ((await res.json().catch(() => null)) as { error?: ErrorCode } | null)?.error;
  throw new ApiFailure(code && ERROR_CODES.includes(code) ? code : res.status === 413 ? "too_long" : "network");
}

export const postConverse = async (audio: Blob, a: string, b: string, pressed: "A" | "B", more: { source?: string; known?: string | null } = {}): Promise<ConversationTurn> => {
  const query = new URLSearchParams({ a, b, pressed, ...(more.source ? { source: more.source } : {}), ...(more.known ? { known: more.known } : {}) });
  return (await post(`/api/talk/converse?${query}`, { body: audio, headers: { "Content-Type": "audio/wav" } })).json();
};

export const postSpeak = async (text: string, language = "ur"): Promise<Blob> =>
  (await post("/api/talk/speak", { body: JSON.stringify({ text, language }), headers: { "Content-Type": "application/json" } })).blob();
