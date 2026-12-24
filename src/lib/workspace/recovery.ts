/** Reads what Supabase puts after the # when someone opens a password reset link. */
export type RecoveryHash =
  | { kind: "none" }
  | { kind: "error" }
  | { kind: "tokens"; accessToken: string; refreshToken: string };

export function parseRecoveryHash(hash: string): RecoveryHash {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  if (p.get("error_code") || p.get("error_description")) return { kind: "error" };
  const accessToken = p.get("access_token");
  const refreshToken = p.get("refresh_token");
  if (p.get("type") === "recovery" && accessToken && refreshToken) return { kind: "tokens", accessToken, refreshToken };
  return { kind: "none" };
}

/** Turns a failed reset request into a message, instead of claiming that the email was sent. */
export function resetErrorReason(error: { code?: string; status?: number; message?: string }): "tooManyAttempts" | "invalidEmail" | "resetSendFailed" {
  const code = error.code ?? "";
  if (error.status === 429 || code.startsWith("over_")) return "tooManyAttempts";
  if (code === "email_address_invalid" || code === "validation_failed") return "invalidEmail";
  return "resetSendFailed";
}
