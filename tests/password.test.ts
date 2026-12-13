import { describe, expect, it } from "vitest";
import { MIN_PASSWORD, signUpErrorReason } from "@/lib/workspace/password";

describe("sign-up errors", () => {
  it("keeps the password rule simple", () => {
    expect(MIN_PASSWORD).toBe(6);
  });
  it("explains each failure", () => {
    expect(signUpErrorReason({ code: "weak_password", status: 422, message: "Password should be at least 6 characters." })).toBe("weakPassword");
    expect(signUpErrorReason({ code: "user_already_exists", status: 422, message: "User already registered" })).toBe("alreadyRegistered");
    expect(signUpErrorReason({ code: "over_email_send_rate_limit", status: 429, message: "email rate limit exceeded" })).toBe("tooManyAttempts");
    expect(signUpErrorReason({ code: "email_address_invalid", status: 400, message: "Email address is invalid" })).toBe("invalidEmail");
    expect(signUpErrorReason({ code: "unexpected_failure", status: 500, message: "Error sending confirmation email" })).toBe("emailSendFailed");
    expect(signUpErrorReason({ code: "signup_disabled", status: 422, message: "Signups not allowed for this instance" })).toBe("signupDisabled");
    expect(signUpErrorReason({ status: 400, message: "Something odd" })).toBe("genericError");
  });
});
