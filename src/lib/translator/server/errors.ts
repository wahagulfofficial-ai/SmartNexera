import { APICallError, RetryError } from "ai";
import type { ErrorCode } from "@/lib/translator/types";

export class AppError extends Error {
  constructor(readonly code: ErrorCode, readonly status: number, cause?: unknown) {
    super(code, { cause });
  }
}

/** Turns a provider failure into a user-facing code. Logs the status only, never speech or translations. */
export function providerError(stage: "stt_failed" | "llm_failed" | "tts_failed", error: unknown): AppError {
  const inner = RetryError.isInstance(error) ? error.lastError : error;
  const status =
    APICallError.isInstance(inner) ? inner.statusCode : (inner as { statusCode?: number } | undefined)?.statusCode;
  console.error(JSON.stringify({ event: "provider_error", stage, status, name: (inner as Error)?.name }));
  if (status === 401 || status === 402 || status === 403) return new AppError("not_configured", 503, error);
  if (status === 429) return new AppError("rate_limited", 429, error);
  return new AppError(stage, 502, error);
}
