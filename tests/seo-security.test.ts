import { describe, expect, it } from "vitest";
import { analyzeHeaders, analyzeCookies, scanSecrets, securityScore, tlsFindings, redact } from "@/lib/seo/security";
import { encryptSecret, decryptSecret, signState, verifyState } from "@/lib/seo/crypto";
import { suspiciousReason } from "@/lib/seo/backlinks";

describe("security headers", () => {
  it("flags missing headers and accepts a hardened response", () => {
    const bad = analyzeHeaders(new Headers({ server: "Apache/2.4.1", "x-powered-by": "PHP/7.2" }), true).map((f) => f.code);
    expect(bad).toEqual(expect.arrayContaining(["csp_missing", "frame_protection_missing", "nosniff_missing", "referrer_policy_missing", "permissions_policy_missing", "hsts_missing", "version_disclosure"]));
    const good = analyzeHeaders(new Headers({
      "content-security-policy": "default-src 'self'; frame-ancestors 'self'",
      "x-content-type-options": "nosniff", "referrer-policy": "strict-origin", "permissions-policy": "camera=()", "strict-transport-security": "max-age=31536000",
    }), true);
    expect(good).toEqual([]);
  });
  it("checks cookie flags", () => {
    expect(analyzeCookies(["sid=1; Path=/"], true)[0].evidence).toContain("Secure, HttpOnly, SameSite");
    expect(analyzeCookies(["sid=1; Secure; HttpOnly; SameSite=Lax"], true)).toEqual([]);
  });
});

describe("secret scanning", () => {
  it("finds credentials and always redacts them", () => {
    const aws = "AKIAABCDEFGHIJKLMNOP";
    const f = scanSecrets(`var k="${aws}"; var s="sk_live_${"a".repeat(24)}";`, "app.js");
    expect(f.map((x) => x.code)).toEqual(expect.arrayContaining(["secret_aws", "secret_stripe"]));
    expect(f.every((x) => !x.evidence.includes(aws))).toBe(true);
    expect(redact(aws)).toBe("AKIAAB…OP");
  });
  it("detects a Supabase service-role JWT but not the public anon key", () => {
    const jwt = (role: string) => ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url"), "c2lnbmF0dXJlc2lnbmF0dXJl"].join(".");
    expect(scanSecrets(jwt("service_role"), "x").map((f) => f.code)).toContain("secret_service_role_jwt");
    expect(scanSecrets(jwt("anon"), "x")).toEqual([]);
  });
  it("treats Google browser keys as low severity", () => {
    expect(scanSecrets("AIza" + "b".repeat(35), "x")[0].severity).toBe("low");
  });
});

describe("TLS and score", () => {
  it("rates certificate expiry", () => {
    expect(tlsFindings({ validTo: "2020-01-01", daysLeft: -5, issuer: "x", protocol: "TLSv1.3" })[0].code).toBe("tls_expired");
    expect(tlsFindings({ validTo: "x", daysLeft: 10, issuer: "x", protocol: "TLSv1.3" })[0].severity).toBe("high");
    expect(tlsFindings({ validTo: "x", daysLeft: 200, issuer: "x", protocol: "TLSv1.3" })).toEqual([]);
    expect(tlsFindings({ validTo: "x", daysLeft: 200, issuer: "x", protocol: "TLSv1" })[0].code).toBe("tls_old_protocol");
  });
  it("scores 100 minus severity penalties", () => {
    expect(securityScore([])).toBe(100);
    expect(securityScore([{ code: "a", title: "", severity: "critical", component: "", evidence: "", remediation: "" }])).toBe(75);
  });
});

describe("credential encryption and OAuth state", () => {
  process.env.SEO_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  it("round-trips and detects tampering", () => {
    const c = encryptSecret('{"refresh_token":"abc"}');
    expect(c).not.toContain("abc");
    expect(decryptSecret(c)).toBe('{"refresh_token":"abc"}');
    const parts = c.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
  });
  it("signs state, rejects forgeries and expired states", () => {
    const s = signState({ w: "site", u: "user", exp: Date.now() + 60_000 });
    expect(verifyState<{ w: string }>(s)?.w).toBe("site");
    expect(verifyState(s.replace(/.$/, s.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(verifyState(signState({ w: "x", exp: Date.now() - 1 }))).toBeNull();
  });
});

describe("backlink red flags", () => {
  it("flags spam patterns without false positives on normal words", () => {
    expect(suspiciousReason("https://cheap-links.xyz/p", "brand")).toBeTruthy();
    expect(suspiciousReason("https://blog.example.com/p", "best casino bonus")).toBeTruthy();
    expect(suspiciousReason("https://blog.example.com/p", "better office cleaning")).toBeNull();
  });
});
