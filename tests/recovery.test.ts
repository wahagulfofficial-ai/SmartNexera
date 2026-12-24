import { describe, expect, it } from "vitest";
import { parseRecoveryHash, resetErrorReason } from "@/lib/workspace/recovery";

describe("password reset", () => {
  it("reads the sign-in details from a reset link", () => {
    expect(parseRecoveryHash("#access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer&type=recovery")).toEqual({ kind: "tokens", accessToken: "a.b.c", refreshToken: "r1" });
  });
  it("spots an expired link", () => {
    expect(parseRecoveryHash("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired")).toEqual({ kind: "error" });
  });
  it("ignores other hashes", () => {
    for (const hash of ["", "#pricing", "#access_token=a&refresh_token=b&type=signup", "#type=recovery"]) expect(parseRecoveryHash(hash).kind).toBe("none");
  });
  it("reports a failed email instead of success", () => {
    expect(resetErrorReason({ status: 500, code: "unexpected_failure" })).toBe("resetSendFailed");
    expect(resetErrorReason({ status: 400, code: "email_address_not_authorized" })).toBe("resetSendFailed");
    expect(resetErrorReason({ status: 429, code: "over_email_send_rate_limit" })).toBe("tooManyAttempts");
  });
});
