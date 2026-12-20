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

import { compareFingerprints, componentFindings, detectComponents, knownVulnerable, remediationPlan, scanInsecureConfig, scanPageRisks, versionLt, type Fingerprint } from "@/lib/seo/security";
import { repoFindings, summarizeRepoAlerts } from "@/lib/seo/repo-security";

describe("insecure configuration and page risks", () => {
  it("flags secret-looking public env vars and hard-coded passwords, not placeholders", () => {
    const f = scanInsecureConfig('const a = "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"; cfg={"password":"S3cretPass!"}; x={"password":"changeme"}', "Script /app.js");
    expect(f.map((x) => x.code)).toEqual(["insecure_public_env", "hardcoded_credentials"]);
    expect(f[1].evidence).not.toContain("S3cretPass!");
    expect(scanInsecureConfig('NEXT_PUBLIC_SITE_URL x={"password":"********"}', "x")).toEqual([]);
  });
  it("flags password forms over HTTP and off-site script redirects", () => {
    const html = '<form action="http://a.test/login"><input type="password"></form><script>window.location.href="https://evil.example/x"</script><script>location.href="https://a.test/ok"</script>';
    expect(scanPageRisks(html, "https://a.test/").map((x) => x.code)).toEqual(["form_posts_http", "script_redirect"]);
    expect(scanPageRisks('<input type="password">', "http://a.test/")[0].code).toBe("password_over_http");
    expect(scanPageRisks('<meta http-equiv="refresh" content="0;url=https://www.a.test/home">', "https://a.test/")).toEqual([]);
  });
});

describe("components and vulnerable versions", () => {
  const html = `<meta name="generator" content="WordPress 6.2.1" />
    <script src="/wp-includes/js/jquery/jquery.min.js?ver=3.4.1"></script>
    <link href="/wp-content/plugins/contact-form-7/style.css?ver=5.7.2">
    <link href="/wp-content/plugins/akismet/a.css?ver=6.2.1">
    <script src="https://cdn.jsdelivr.net/npm/bootstrap@4.1.0/dist/js/bootstrap.min.js"></script>`;
  it("detects CMS, plugins (ignoring the core ?ver=) and libraries", () => {
    const c = detectComponents(html);
    expect(c.map((x) => `${x.ecosystem}:${x.name}@${x.version}`)).toEqual(["wordpress-core:wordpress@6.2.1", "wordpress-plugin:contact-form-7@5.7.2", "npm:jquery@3.4.1", "npm:bootstrap@4.1.0"]);
  });
  it("compares versions and reports outdated and vulnerable components", () => {
    expect(versionLt("3.4.1", "3.5.0")).toBe(true);
    expect(versionLt("6.10", "6.9.1")).toBe(false);
    expect(knownVulnerable({ name: "jquery", version: "3.7.1", ecosystem: "npm", source: "" })).toBeNull();
    expect(knownVulnerable({ name: "bootstrap", version: "3.4.1", ecosystem: "npm", source: "" })).toBeNull();
    const f = componentFindings(detectComponents(html), { "jquery@3.4.1": ["GHSA-gxr4-xjj5-5px2"] }, { wordpress: "6.7.1", "plugin:contact-form-7": "6.0.1" });
    const by = Object.fromEntries(f.map((x) => [x.code, x]));
    expect(by.vulnerable_js_library.evidence).toMatch(/jquery 3.4.1: GHSA-gxr4-xjj5-5px2; bootstrap 4.1.0: XSS/);
    expect(by.outdated_cms.severity).toBe("medium");
    expect(by.outdated_plugins.evidence).toMatch(/contact-form-7 5.7.2 → 6.0.1/);
  });
});

describe("change monitoring and remediation plan", () => {
  const base: Fingerprint = { scriptHosts: ["www.googletagmanager.com"], ownScripts: ["/app.js?v=1"], securityHeaders: ["content-security-policy", "strict-transport-security"], generator: null, title: "Home", robotsHash: "aa", formActions: ["https://a.test/contact"] };
  it("reports new script hosts, removed headers, new form targets and other changes", () => {
    expect(compareFingerprints(null, base)).toEqual([]);
    expect(compareFingerprints(base, base)).toEqual([]);
    const f = compareFingerprints(base, { ...base, scriptHosts: [...base.scriptHosts, "cdn.evil.example"], securityHeaders: ["strict-transport-security"], formActions: ["https://collect.example/post"], robotsHash: "bb" });
    expect(f.map((x) => [x.code, x.severity])).toEqual([["change_new_script_host", "high"], ["change_header_removed", "medium"], ["change_form_action", "high"], ["change_detected", "low"]]);
  });
  it("orders the plan by severity and starts with a backup when critical", () => {
    const plan = remediationPlan([{ title: "B", severity: "medium", component: "x", remediation: "fix b" }, { title: "A", severity: "critical", component: "y", remediation: "fix a" }]);
    expect(plan[0]).toMatch(/backup/);
    expect(plan[1]).toMatch(/\[critical\] A/);
    expect(plan[2]).toMatch(/\[medium\] B/);
    expect(remediationPlan([{ title: "C", severity: "low", component: "z", remediation: "r" }])).toHaveLength(1);
  });
});

describe("repository security alerts", () => {
  it("summarizes secret scanning and Dependabot alerts into findings", () => {
    const s = summarizeRepoAlerts([{ secret_type_display_name: "Stripe API Key" }], [{ security_advisory: { severity: "critical" }, security_vulnerability: { package: { name: "next" }, first_patched_version: { identifier: "15.2.3" } } }, { security_advisory: { severity: "moderate" } }]);
    expect(s.dependencies?.bySeverity).toMatchObject({ critical: 1, medium: 1 });
    const f = repoFindings("acme/site", s);
    expect(f.map((x) => [x.code, x.severity])).toEqual([["repo_secret_alerts", "critical"], ["repo_dependency_alerts", "critical"]]);
    expect(f[1].evidence).toMatch(/next \(fixed in 15.2.3\)/);
    expect(repoFindings("a/b", summarizeRepoAlerts(null, null))).toEqual([]);
    expect(repoFindings("a/b", summarizeRepoAlerts([], [{ security_advisory: { severity: "low" } }]))[0].severity).toBe("low");
  });
});
