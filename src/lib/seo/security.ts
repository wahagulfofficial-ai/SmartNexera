import tls from "node:tls";
import { assertPublicHost, fetchUrl, type NetOptions } from "./net";
import type { Priority } from "./types";

/**
 * Passive, non-destructive website security audit. It only reads what any
 * browser can read: TLS certificate, response headers, cookies, public HTML
 * and JavaScript, and a short list of well-known files that should never be
 * public. No login attempts, no fuzzing, no exploit payloads. Runs only on
 * websites whose ownership was verified.
 */

export type SecurityFinding = {
  code: string;
  title: string;
  severity: Priority;
  component: string;
  evidence: string;
  remediation: string;
};

export type TlsInfo = { validTo: string | null; daysLeft: number | null; issuer: string | null; protocol: string | null; error?: string };

/* ------------------------------ Headers ------------------------------ */

export function analyzeHeaders(headers: Headers, isHttps: boolean): SecurityFinding[] {
  const f: SecurityFinding[] = [];
  const h = (k: string) => headers.get(k);
  const csp = h("content-security-policy");
  if (!csp) {
    f.push({ code: "csp_missing", title: "No Content-Security-Policy header", severity: "medium", component: "HTTP headers",
      evidence: "Content-Security-Policy is not set.", remediation: "Add a Content-Security-Policy, starting in Report-Only mode, to limit where scripts can load from (reduces XSS impact)." });
  } else if (/unsafe-inline/.test(csp) && /script-src[^;]*unsafe-inline/.test(csp) && !/nonce-|sha256-/.test(csp)) {
    f.push({ code: "csp_unsafe_inline", title: "CSP allows inline scripts", severity: "low", component: "HTTP headers",
      evidence: "script-src includes 'unsafe-inline' without nonces or hashes.", remediation: "Use nonces or hashes for inline scripts instead of 'unsafe-inline'." });
  }
  if (!h("x-frame-options") && !/frame-ancestors/i.test(csp ?? "")) {
    f.push({ code: "frame_protection_missing", title: "No clickjacking protection", severity: "medium", component: "HTTP headers",
      evidence: "Neither X-Frame-Options nor CSP frame-ancestors is set.", remediation: "Send X-Frame-Options: SAMEORIGIN or CSP frame-ancestors 'self'." });
  }
  if ((h("x-content-type-options") ?? "").toLowerCase() !== "nosniff") {
    f.push({ code: "nosniff_missing", title: "X-Content-Type-Options missing", severity: "low", component: "HTTP headers",
      evidence: "X-Content-Type-Options: nosniff is not set.", remediation: "Send X-Content-Type-Options: nosniff." });
  }
  if (!h("referrer-policy")) {
    f.push({ code: "referrer_policy_missing", title: "Referrer-Policy missing", severity: "low", component: "HTTP headers",
      evidence: "Referrer-Policy is not set.", remediation: "Send Referrer-Policy: strict-origin-when-cross-origin." });
  }
  if (!h("permissions-policy")) {
    f.push({ code: "permissions_policy_missing", title: "Permissions-Policy missing", severity: "low", component: "HTTP headers",
      evidence: "Permissions-Policy is not set.", remediation: "Send a Permissions-Policy that disables unused features, e.g. camera=(), microphone=(), geolocation=()." });
  }
  if (isHttps) {
    const hsts = h("strict-transport-security");
    const maxAge = Number(hsts?.match(/max-age=(\d+)/i)?.[1] ?? 0);
    if (!hsts) {
      f.push({ code: "hsts_missing", title: "HSTS not enabled", severity: "medium", component: "HTTPS",
        evidence: "Strict-Transport-Security is not set.", remediation: "Send Strict-Transport-Security: max-age=31536000; includeSubDomains once every subdomain supports HTTPS." });
    } else if (maxAge < 15552000) {
      f.push({ code: "hsts_short", title: "HSTS max-age is short", severity: "low", component: "HTTPS",
        evidence: `max-age=${maxAge}`, remediation: "Use a max-age of at least 6 months (15552000), ideally 1 year." });
    }
  }
  const disclosed = [h("server"), h("x-powered-by"), h("x-aspnet-version")].filter((v): v is string => Boolean(v && /\d/.test(v)));
  if (disclosed.length) {
    f.push({ code: "version_disclosure", title: "Server software version disclosed", severity: "low", component: "HTTP headers",
      evidence: disclosed.join(", "), remediation: "Hide version numbers in Server / X-Powered-By headers so attackers cannot match known vulnerabilities as easily." });
  }
  return f;
}

export function analyzeCookies(setCookies: string[], isHttps: boolean): SecurityFinding[] {
  const weak = setCookies
    .map((c) => {
      const name = c.split("=")[0].trim();
      const missing = [
        isHttps && !/;\s*secure/i.test(c) ? "Secure" : null,
        !/;\s*httponly/i.test(c) ? "HttpOnly" : null,
        !/;\s*samesite=/i.test(c) ? "SameSite" : null,
      ].filter(Boolean);
      return missing.length ? `${name} (missing ${missing.join(", ")})` : null;
    })
    .filter((x): x is string => Boolean(x));
  return weak.length
    ? [{ code: "cookie_flags", title: "Cookies without security flags", severity: "low", component: "Cookies", evidence: weak.slice(0, 5).join("; "),
        remediation: "Set Secure, HttpOnly (for session cookies) and SameSite=Lax or Strict on cookies." }]
    : [];
}

/* ------------------------------ Secrets ------------------------------ */

const SECRET_PATTERNS: { code: string; name: string; re: RegExp; severity: Priority; note?: string }[] = [
  { code: "secret_aws", name: "AWS access key", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: "critical" },
  { code: "secret_stripe", name: "Stripe secret key", re: /\b(sk|rk)_live_[0-9a-zA-Z]{20,}\b/g, severity: "critical" },
  { code: "secret_private_key", name: "Private key", re: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g, severity: "critical" },
  { code: "secret_github", name: "GitHub token", re: /\b(ghp|gho|ghs|ghu)_[0-9A-Za-z]{36}\b|\bgithub_pat_[0-9A-Za-z_]{40,}\b/g, severity: "critical" },
  { code: "secret_slack", name: "Slack token", re: /\bxox[abpors]-[0-9A-Za-z-]{10,}\b/g, severity: "critical" },
  { code: "secret_anthropic", name: "Anthropic API key", re: /\bsk-ant-[0-9A-Za-z_-]{20,}\b/g, severity: "critical" },
  { code: "secret_openai", name: "OpenAI API key", re: /\bsk-(proj-)?[A-Za-z0-9_-]{32,}\b/g, severity: "critical" },
  { code: "secret_sendgrid", name: "SendGrid API key", re: /\bSG\.[0-9A-Za-z_-]{22}\.[0-9A-Za-z_-]{43}\b/g, severity: "critical" },
  { code: "secret_google_key", name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g, severity: "low",
    note: "Google browser keys are often public by design; make sure it is restricted to your domains and APIs in Google Cloud." },
];

export const redact = (s: string) => (s.length <= 10 ? "****" : `${s.slice(0, 6)}…${s.slice(-2)}`);

function b64urlJson(part: string): Record<string, unknown> | null {
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/** Finds credentials in public HTML/JS. Evidence is always redacted. */
export function scanSecrets(text: string, source: string): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  for (const p of SECRET_PATTERNS) {
    const hits = [...new Set([...text.matchAll(p.re)].map((m) => m[0]))];
    if (!hits.length) continue;
    out.push({ code: p.code, title: `${p.name} exposed in public code`, severity: p.severity, component: source,
      evidence: `${hits.length} match(es): ${hits.slice(0, 3).map(redact).join(", ")}${p.note ? `. ${p.note}` : ""}`,
      remediation: p.severity === "critical"
        ? "Revoke and rotate this credential now, remove it from frontend code, and keep it in server-side environment variables or a secrets vault."
        : "Restrict the key (HTTP referrers and allowed APIs) in its provider console." });
  }
  // Supabase service-role (or any JWT whose role is service_role) in the browser.
  for (const m of text.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}\b/g)) {
    const payload = b64urlJson(m[1]);
    if (payload?.role === "service_role") {
      out.push({ code: "secret_service_role_jwt", title: "Database service-role key exposed in public code", severity: "critical", component: source,
        evidence: `JWT with role=service_role: ${redact(m[0])}`, remediation: "Rotate the service-role key immediately and only use it on the server. Browsers must use the anon key with Row Level Security." });
      break;
    }
  }
  return out;
}

/* --------------------------- Exposed files --------------------------- */

const SENSITIVE_PATHS: { path: string; code: string; title: string; test: (body: string, ct: string) => boolean }[] = [
  { path: "/.env", code: "exposed_env", title: "Environment file (.env) is public", test: (b, ct) => !/html/i.test(ct) && /^[A-Z][A-Z0-9_]{2,}\s*=/m.test(b) },
  { path: "/.git/HEAD", code: "exposed_git", title: "Git repository is public", test: (b) => /^ref: refs\//.test(b.trim()) },
  { path: "/.git/config", code: "exposed_git_config", title: "Git configuration is public", test: (b) => /\[core\]/.test(b) },
  { path: "/wp-config.php.bak", code: "exposed_wp_config_backup", title: "WordPress config backup is public", test: (b) => /DB_PASSWORD/.test(b) },
  { path: "/phpinfo.php", code: "exposed_phpinfo", title: "phpinfo() page is public", test: (b) => /phpinfo\(\)|PHP Version/i.test(b) },
  { path: "/.DS_Store", code: "exposed_ds_store", title: ".DS_Store file is public", test: (b) => b.startsWith("\u0000\u0000\u0000\u0001Bud1") || b.includes("Bud1") },
  { path: "/server-status", code: "exposed_server_status", title: "Apache server-status is public", test: (b) => /Apache Server Status/i.test(b) },
];

/* -------------------------------- TLS -------------------------------- */

export function tlsInfo(host: string, port = 443, timeoutMs = 8000): Promise<TlsInfo> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout: timeoutMs }, () => {
      const cert = socket.getPeerCertificate();
      const validTo = cert?.valid_to ? new Date(cert.valid_to).toISOString() : null;
      const daysLeft = validTo ? Math.floor((Date.parse(validTo) - Date.now()) / 86_400_000) : null;
      const issuer = cert?.issuer ? [cert.issuer.O, cert.issuer.CN].filter(Boolean).join(" / ") : null;
      const authorized = socket.authorized;
      const protocol = socket.getProtocol();
      socket.end();
      resolve({ validTo, daysLeft, issuer, protocol, error: authorized ? undefined : String(socket.authorizationError ?? "untrusted") });
    });
    socket.on("error", (e) => resolve({ validTo: null, daysLeft: null, issuer: null, protocol: null, error: e.message }));
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ validTo: null, daysLeft: null, issuer: null, protocol: null, error: "timeout" });
    });
  });
}

export function tlsFindings(info: TlsInfo): SecurityFinding[] {
  const f: SecurityFinding[] = [];
  if (info.error && info.daysLeft === null) {
    f.push({ code: "tls_unavailable", title: "HTTPS connection failed", severity: "critical", component: "TLS certificate", evidence: info.error, remediation: "Install a valid TLS certificate (e.g. Let's Encrypt) and serve the site on port 443." });
    return f;
  }
  if (info.error) f.push({ code: "tls_untrusted", title: "TLS certificate is not trusted", severity: "critical", component: "TLS certificate", evidence: info.error, remediation: "Serve a certificate from a trusted authority that matches the domain, with the full chain." });
  if (info.daysLeft !== null && info.daysLeft < 0) f.push({ code: "tls_expired", title: "TLS certificate expired", severity: "critical", component: "TLS certificate", evidence: `Expired on ${info.validTo}`, remediation: "Renew the certificate now and enable automatic renewal." });
  else if (info.daysLeft !== null && info.daysLeft < 14) f.push({ code: "tls_expiring", title: "TLS certificate expires within 14 days", severity: "high", component: "TLS certificate", evidence: `Expires ${info.validTo} (${info.daysLeft} days)`, remediation: "Renew the certificate and check automatic renewal works." });
  else if (info.daysLeft !== null && info.daysLeft < 30) f.push({ code: "tls_expiring_soon", title: "TLS certificate expires within 30 days", severity: "medium", component: "TLS certificate", evidence: `Expires ${info.validTo} (${info.daysLeft} days)`, remediation: "Confirm automatic renewal is configured." });
  if (info.protocol && /TLSv1(\.0|\.1)?$/.test(info.protocol)) f.push({ code: "tls_old_protocol", title: "Outdated TLS protocol negotiated", severity: "high", component: "TLS", evidence: info.protocol, remediation: "Disable TLS 1.0 and 1.1; allow TLS 1.2 and 1.3 only." });
  return f;
}

/* ------------------------------- Score ------------------------------- */

const SEV_PENALTY: Record<Priority, number> = { critical: 25, high: 12, medium: 6, low: 2 };
export function securityScore(findings: SecurityFinding[]) {
  return Math.max(0, 100 - findings.reduce((n, f) => n + SEV_PENALTY[f.severity], 0));
}

/* ------------------------------- Audit ------------------------------- */

export type SecurityAuditResult = { findings: SecurityFinding[]; score: number; tls: TlsInfo | null; thirdPartyScripts: string[]; generator: string | null };

export async function auditSecurity(siteUrl: string, opts: NetOptions & { quick?: boolean } = {}): Promise<SecurityAuditResult> {
  const u = new URL(siteUrl);
  const isHttps = u.protocol === "https:";
  const findings: SecurityFinding[] = [];
  await assertPublicHost(u.hostname, opts);

  let tlsResult: TlsInfo | null = null;
  if (isHttps) {
    tlsResult = await tlsInfo(u.hostname, Number(u.port) || 443);
    findings.push(...tlsFindings(tlsResult));
  } else {
    findings.push({ code: "no_https", title: "Website is not using HTTPS", severity: "critical", component: "HTTPS", evidence: siteUrl, remediation: "Serve the website over HTTPS with a valid certificate and redirect HTTP to HTTPS." });
  }

  const home = await fetchUrl(siteUrl, opts);
  if (home.status === 0) {
    findings.push({ code: "site_unreachable", title: "Website not reachable", severity: "critical", component: "Availability", evidence: home.error ?? "no response", remediation: "Check hosting, DNS and firewall." });
    return { findings, score: securityScore(findings), tls: tlsResult, thirdPartyScripts: [], generator: null };
  }
  // Cross-domain redirect of the homepage can indicate a hijack.
  const finalHost = new URL(home.finalUrl).hostname.replace(/^www\./, "");
  if (finalHost !== u.hostname.replace(/^www\./, "")) {
    findings.push({ code: "offsite_redirect", title: "Homepage redirects to another domain", severity: "high", component: "Redirects",
      evidence: `${siteUrl} → ${home.finalUrl}`, remediation: "Confirm this redirect is intended. Unexpected off-site redirects are a common sign of a compromised website." });
  }
  findings.push(...analyzeHeaders(home.headers, home.finalUrl.startsWith("https://")));
  const setCookies = typeof home.headers.getSetCookie === "function" ? home.headers.getSetCookie() : [];
  findings.push(...analyzeCookies(setCookies, isHttps));
  findings.push(...scanSecrets(home.body, "Homepage HTML"));

  const generator = home.body.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? null;
  if (generator && /\d/.test(generator)) {
    findings.push({ code: "cms_version_disclosed", title: "CMS version is public", severity: "low", component: "CMS", evidence: generator,
      remediation: "Keep the CMS, theme and plugins on the latest supported versions and hide the generator tag." });
  }
  if (/eval\(\s*(atob|unescape)\(|document\.write\(\s*unescape\(|String\.fromCharCode\((\s*\d+\s*,){30,}/i.test(home.body)) {
    findings.push({ code: "obfuscated_script", title: "Obfuscated inline script found", severity: "high", component: "Homepage HTML",
      evidence: "eval(atob(...)), document.write(unescape(...)) or long String.fromCharCode sequences.", remediation: "Review the script. Obfuscated injected code is a common malware pattern. Compare with your theme and remove anything unknown." });
  }

  const scriptSrcs = [...home.body.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => {
    try {
      return new URL(m[1], home.finalUrl).toString();
    } catch {
      return null;
    }
  }).filter((x): x is string => Boolean(x));
  const thirdPartyScripts = [...new Set(scriptSrcs.filter((s) => new URL(s).hostname.replace(/^www\./, "") !== finalHost).map((s) => new URL(s).hostname))];
  const ownScripts = scriptSrcs.filter((s) => new URL(s).hostname.replace(/^www\./, "") === finalHost);
  if (scriptSrcs.some((s) => s.startsWith("http://")) && isHttps) {
    findings.push({ code: "insecure_script", title: "Script loaded over HTTP", severity: "high", component: "Homepage HTML", evidence: scriptSrcs.filter((s) => s.startsWith("http://")).slice(0, 3).join(", "), remediation: "Load every script over HTTPS." });
  }

  if (!opts.quick) {
    for (const s of ownScripts.slice(0, 12)) {
      const r = await fetchUrl(s, { ...opts, maxBytes: 4_000_000 });
      if (r.status === 200) findings.push(...scanSecrets(r.body, `Script ${new URL(s).pathname}`));
    }
  }
  for (const p of opts.quick ? SENSITIVE_PATHS.slice(0, 2) : SENSITIVE_PATHS) {
    const r = await fetchUrl(u.origin + p.path, { ...opts, maxRedirects: 0, maxBytes: 20_000, timeoutMs: 8000 });
    if (r.status === 200 && p.test(r.body, r.headers.get("content-type") ?? "")) {
      findings.push({ code: p.code, title: p.title, severity: "critical", component: p.path, evidence: `${u.origin}${p.path} returned HTTP 200 with matching content.`,
        remediation: "Block public access to this path at the web server now, remove the file from the web root, and rotate any credentials it contained." });
    }
  }
  if (!opts.quick && /wp-content/i.test(home.body)) {
    const r = await fetchUrl(`${u.origin}/wp-content/uploads/`, { ...opts, maxRedirects: 0, maxBytes: 20_000 });
    if (r.status === 200 && /<title>Index of/i.test(r.body)) {
      findings.push({ code: "directory_listing", title: "Directory listing enabled", severity: "medium", component: "/wp-content/uploads/", evidence: "The folder lists its files.", remediation: "Disable directory indexes (Options -Indexes, or an empty index.php)." });
    }
  }

  // Merge duplicates of the same code (e.g. the same key in several scripts).
  const merged = new Map<string, SecurityFinding>();
  for (const f of findings) {
    const prev = merged.get(f.code);
    merged.set(f.code, prev ? { ...prev, component: `${prev.component}, ${f.component}`.slice(0, 300) } : f);
  }
  const list = [...merged.values()];
  return { findings: list, score: securityScore(list), tls: tlsResult, thirdPartyScripts, generator };
}

/** Items no external scan can see: the owner confirms them in the Security Center. */
export const SECURITY_CHECKLIST: { key: string; label: string; help: string }[] = [
  { key: "mfa", label: "MFA enabled for all admin accounts", help: "CMS, hosting, domain registrar, Google accounts." },
  { key: "password_policy", label: "Strong password policy", help: "Long unique passwords and a password manager." },
  { key: "least_privilege", label: "Least-privilege user permissions reviewed", help: "Remove unused admin accounts; give editors only what they need." },
  { key: "updates", label: "CMS, plugins and dependencies up to date", help: "Enable automatic security updates where possible." },
  { key: "backups", label: "Regular, tested backups", help: "Automatic off-site backups, with a restore tested at least every quarter." },
  { key: "secrets", label: "Secrets in environment variables or a vault", help: "No API keys or passwords in code or the repository." },
  { key: "rate_limit", label: "Login rate limiting / WAF", help: "Limit login attempts; use a web application firewall (e.g. Cloudflare)." },
  { key: "db_private", label: "Database not publicly reachable", help: "Database accepts connections only from the application (or uses RLS if it is a hosted API)." },
  { key: "dependency_alerts", label: "Dependency vulnerability alerts on", help: "e.g. GitHub Dependabot or npm audit in CI." },
  { key: "logging", label: "Login and admin activity logs kept", help: "Review suspicious login activity." },
];
