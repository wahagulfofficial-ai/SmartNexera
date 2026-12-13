/** Simple rule on purpose: any 6 or more characters, no complexity requirements. */
export const MIN_PASSWORD = 6;

export type SignUpErrorReason = "weakPassword" | "signupDisabled" | "alreadyRegistered" | "tooManyAttempts" | "invalidEmail" | "emailSendFailed" | "genericError";

/** Turns a Supabase sign-up error into a message the user can act on. */
export function signUpErrorReason(error: { code?: string; status?: number; message?: string }): SignUpErrorReason {
  const code = error.code ?? "";
  const message = error.message ?? "";
  if (code === "signup_disabled" || /signups not allowed/i.test(message)) return "signupDisabled";
  if (code === "weak_password" || /password/i.test(message)) return "weakPassword";
  if (code === "user_already_exists" || code === "email_exists" || /already registered/i.test(message)) return "alreadyRegistered";
  if (error.status === 429 || code.startsWith("over_") || /rate limit/i.test(message)) return "tooManyAttempts";
  if (code === "email_address_invalid" || code === "validation_failed" || /invalid.*email|email.*invalid/i.test(message)) return "invalidEmail";
  // A 500 on sign-up is almost always the confirmation email failing to send (SMTP settings).
  if ((error.status ?? 0) >= 500 || code === "unexpected_failure" || /sending.*email|smtp/i.test(message)) return "emailSendFailed";
  return "genericError";
}
