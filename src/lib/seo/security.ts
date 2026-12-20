import tls from "node:tls";
import { createHash } from "node:crypto";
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

/** Secret-looking variables shipped to the browser, and hard-coded credentials in public code. */
export function scanInsecureConfig(text: string, source: string): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  const envs = [...new Set([...text.matchAll(/\b(?:NEXT_PUBLIC|VITE|REACT_APP|NUXT_PUBLIC|GATSBY|EXPO_PUBLIC)_[A-Z0-9_]*(?:SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|ADMIN_KEY)[A-Z0-9_]*\b/g)].map((m) => m[0]))];
  if (envs.length) out.push({ code: "insecure_public_env", title: "Secret-looking environment variable exposed to the browser", severity: "high", component: source,
    evidence: envs.slice(0, 5).join(", "), remediation: "Variables with a public prefix (NEXT_PUBLIC_, VITE_, REACT_APP_…) are bundled into frontend code. Rename them without the prefix, read them only on the server, and rotate the values." });
  const creds = [...text.matchAll(/["'](?:password|passwd|db_?pass(?:word)?|admin_?pass(?:word)?)["']\s*:\s*["']([^"'\s]{6,})["']/gi)].map((m) => m[1]).filter((v) => !/^(\*+|password|changeme|your[-_ ]?password|\{\{.*\}\})$/i.test(v));
  if (creds.length) out.push({ code: "hardcoded_credentials", title: "Hard-coded password in public code", severity: "critical", component: source,
    evidence: `${creds.length} value(s): ${creds.slice(0, 2).map(redact).join(", ")}`, remediation: "Remove the password from frontend code, change it everywhere it is used, and keep credentials only in server-side environment variables or a vault." });
  return out;
}

/** Password forms on insecure pages or posting to http://, and off-site JavaScript / meta-refresh redirects. */
export function scanPageRisks(html: string, pageUrl: string): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  const hasPassword = /<input[^>]+type=["']?password/i.test(html);
  if (hasPassword && pageUrl.startsWith("http://")) out.push({ code: "password_over_http", title: "Password field on a page without HTTPS", severity: "critical", component: "Authentication", evidence: pageUrl, remediation: "Serve every page with a login form over HTTPS only." });
  const httpAction = [...html.matchAll(/<form[^>]+action=["'](http:\/\/[^"']+)["']/gi)].map((m) => m[1]);
  if (hasPassword && httpAction.length) out.push({ code: "form_posts_http", title: "Login form submits over unencrypted HTTP", severity: "high", component: "Authentication", evidence: httpAction.slice(0, 2).join(", "), remediation: "Point form actions to https:// URLs." });
  const targets = [
    ...[...html.matchAll(/(?:window\.|document\.|top\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]),
    ...[...html.matchAll(/location\.(?:replace|assign)\(\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]),
    ...[...html.matchAll(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'>\s]+)/gi)].map((m) => m[1]),
  ];
  const offsite = [...new Set(targets.filter((t) => { try { return new URL(t, pageUrl).hostname.replace(/^www\./, "") !== host; } catch { return false; } }))];
  if (offsite.length) out.push({ code: "script_redirect", title: "Page sends visitors to another domain (script or meta refresh)", severity: "high", component: "Redirects", evidence: offsite.slice(0, 3).join(", "), remediation: "Confirm every redirect is yours. Unknown redirects in page code are a common sign of injected malware: compare with your theme or repository and remove them." });
  return out;
}

/* --------------------------- Components --------------------------- */

export type Component = { name: string; version: string; ecosystem: "npm" | "wordpress-core" | "wordpress-plugin" | "wordpress-theme"; source: string };

const LIBS: [string, RegExp][] = [
  ["jquery", /jquery[.-](\d+\.\d+\.\d+)(?:\.min)?\.js|jquery(?:\.min)?\.js\?ver=(\d+\.\d+\.\d+)|jquery@(\d+\.\d+\.\d+)|jquery\/(\d+\.\d+\.\d+)\/jquery/i],
  ["bootstrap", /bootstrap[.-](\d+\.\d+\.\d+)(?:\.min)?\.js|bootstrap@(\d+\.\d+\.\d+)|bootstrap\/(\d+\.\d+\.\d+)\//i],
  ["angular", /angular(?:js)?[.-@/](1\.\d+\.\d+)/i],
  ["lodash", /lodash[.-@/](\d+\.\d+\.\d+)/i],
  ["moment", /moment[.-@/](\d+\.\d+\.\d+)/i],
  ["vue", /vue@(\d+\.\d+\.\d+)|vue\/(\d+\.\d+\.\d+)\//i],
];

/** Versions visible in public HTML: CMS generator, WordPress plugins/themes from asset URLs, and common JavaScript libraries. */
export function detectComponents(html: string): Component[] {
  const out: Component[] = [];
  const gen = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']WordPress (\d+\.\d+(?:\.\d+)?)["']/i);
  if (gen) out.push({ name: "wordpress", version: gen[1], ecosystem: "wordpress-core", source: "generator meta tag" });
  const seen = new Set<string>();
  for (const m of html.matchAll(/\/wp-content\/(plugins|themes)\/([a-z0-9_-]+)\/[^"'\s]*?\?ver=(\d+(?:\.\d+){1,3})/gi)) {
    const key = `${m[1]}:${m[2]}`;
    // ?ver= equal to the WordPress version is the core version, not the plugin's.
    if (seen.has(key) || (gen && m[3] === gen[1])) continue;
    seen.add(key);
    out.push({ name: m[2].toLowerCase(), version: m[3], ecosystem: m[1].toLowerCase() === "plugins" ? "wordpress-plugin" : "wordpress-theme", source: "asset URL ?ver=" });
  }
  for (const [name, re] of LIBS) {
    const m = html.match(re);
    const v = m?.slice(1).find(Boolean);
    if (v) out.push({ name, version: v, ecosystem: "npm", source: "script URL" });
  }
  return out;
}

export function versionLt(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** Well-known, published fixes for front-end libraries (used when no vulnerability database answer is available). */
const KNOWN_FIXED: Record<string, { below: string; note: string; when?: (v: string) => boolean }[]> = {
  jquery: [{ below: "3.5.0", note: "XSS in htmlPrefilter (CVE-2020-11022, CVE-2020-11023)" }],
  bootstrap: [{ below: "3.4.1", note: "XSS in data attributes (CVE-2019-8331)", when: (v) => v.startsWith("3.") }, { below: "4.3.1", note: "XSS in tooltip/popover (CVE-2019-8331)", when: (v) => v.startsWith("4.") }],
  angular: [{ below: "99", note: "AngularJS 1.x reached end of life in January 2022 and gets no security fixes" }],
  lodash: [{ below: "4.17.21", note: "Command injection and prototype pollution (CVE-2021-23337, CVE-2020-8203)" }],
  moment: [{ below: "2.29.4", note: "ReDoS in RFC 2822 parsing (CVE-2022-31129)" }],
};

export function knownVulnerable(c: Component): string | null {
  for (const r of KNOWN_FIXED[c.name] ?? []) if ((!r.when || r.when(c.version)) && versionLt(c.version, r.below)) return r.note;
  return null;
}

/** OSV.dev (open vulnerability database, official free API) for detected npm libraries. */
export async function osvLookup(components: Component[]): Promise<Record<string, string[]>> {
  const npm = components.filter((c) => c.ecosystem === "npm");
  if (!npm.length) return {};
  const res = await fetch("https://api.osv.dev/v1/querybatch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ queries: npm.map((c) => ({ package: { name: c.name, ecosystem: "npm" }, version: c.version })) }), signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`OSV ${res.status}`);
  const j = (await res.json()) as { results?: { vulns?: { id: string }[] }[] };
  return Object.fromEntries(npm.map((c, i) => [`${c.name}@${c.version}`, (j.results?.[i]?.vulns ?? []).map((v) => v.id)]));
}

/** Latest WordPress core and plugin versions from the official WordPress.org API. */
export async function wordpressLatest(components: Component[]) {
  const out: Record<string, string> = {};
  const get = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" }); return r.ok ? r.json() : null; };
  if (components.some((c) => c.ecosystem === "wordpress-core")) {
    const j = (await get("https://api.wordpress.org/core/version-check/1.7/").catch(() => null)) as { offers?: { current?: string }[] } | null;
    if (j?.offers?.[0]?.current) out.wordpress = j.offers[0].current;
  }
  for (const c of components.filter((x) => x.ecosystem === "wordpress-plugin").slice(0, 15)) {
    const j = (await get(`https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request[slug]=${encodeURIComponent(c.name)}`).catch(() => null)) as { version?: string } | null;
    if (j?.version) out[`plugin:${c.name}`] = j.version;
  }
  return out;
}

export function componentFindings(components: Component[], osv: Record<string, string[]>, latest: Record<string, string>): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  const vulnerable = components.filter((c) => c.ecosystem === "npm").map((c) => ({ c, ids: osv[`${c.name}@${c.version}`] ?? [], known: knownVulnerable(c) })).filter((x) => x.ids.length || x.known);
  if (vulnerable.length) out.push({ code: "vulnerable_js_library", title: "JavaScript library with known vulnerabilities", severity: "high", component: "Front-end dependencies",
    evidence: vulnerable.map((x) => `${x.c.name} ${x.c.version}: ${x.ids.length ? `${x.ids.slice(0, 4).join(", ")}${x.ids.length > 4 ? ` +${x.ids.length - 4}` : ""}` : x.known}`).join("; "),
    remediation: "Update these libraries to a fixed version (test on staging first). If a plugin or theme bundles them, update or replace that plugin." });
  const core = components.find((c) => c.ecosystem === "wordpress-core");
  if (core && latest.wordpress && versionLt(core.version, latest.wordpress)) out.push({ code: "outdated_cms", title: "WordPress core is out of date", severity: Number(core.version.split(".")[0]) < Number(latest.wordpress.split(".")[0]) ? "high" : "medium", component: "CMS",
    evidence: `Detected ${core.version}, latest ${latest.wordpress} (WordPress.org).`, remediation: "Back up, update WordPress on staging, test, then update production. Enable automatic minor (security) updates." });
  const oldPlugins = components.filter((c) => c.ecosystem === "wordpress-plugin" && latest[`plugin:${c.name}`] && versionLt(c.version, latest[`plugin:${c.name}`]));
  if (oldPlugins.length) out.push({ code: "outdated_plugins", title: "WordPress plugins appear out of date", severity: "medium", component: "Plugins",
    evidence: oldPlugins.map((c) => `${c.name} ${c.version} → ${latest[`plugin:${c.name}`]}`).join("; ") + " (version read from asset URLs; confirm in the WordPress admin).", remediation: "Update the plugins after a backup, and remove plugins you no longer use." });
  return out;
}

/* --------------------------- Change monitoring --------------------------- */

export type Fingerprint = { scriptHosts: string[]; ownScripts: string[]; securityHeaders: string[]; generator: string | null; title: string | null; robotsHash: string | null; formActions: string[] };

const SEC_HEADERS = ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"];
export const presentSecurityHeaders = (h: Headers) => SEC_HEADERS.filter((k) => h.get(k));

/** Unexpected changes since the previous audit: new script hosts, removed security headers, changed forms, CMS, robots.txt. */
export function compareFingerprints(prev: Fingerprint | null | undefined, cur: Fingerprint): SecurityFinding[] {
  if (!prev) return [];
  const out: SecurityFinding[] = [];
  const added = cur.scriptHosts.filter((h) => !prev.scriptHosts.includes(h));
  if (added.length) out.push({ code: "change_new_script_host", title: "New third-party script source since the last check", severity: "high", component: "Homepage scripts", evidence: added.join(", "), remediation: "Confirm your team added these scripts. Unknown script sources can skim forms or inject redirects: remove them and check admin accounts and recently changed files." });
  const removed = prev.securityHeaders.filter((h) => !cur.securityHeaders.includes(h));
  if (removed.length) out.push({ code: "change_header_removed", title: "Security header removed since the last check", severity: "medium", component: "HTTP headers", evidence: removed.join(", "), remediation: "Restore the header in the server or CDN configuration; check recent deployments or configuration changes." });
  const newForms = cur.formActions.filter((a) => !prev.formActions.includes(a) && /^https?:/i.test(a));
  if (newForms.length) out.push({ code: "change_form_action", title: "Form now submits to a new address", severity: "high", component: "Homepage forms", evidence: newForms.slice(0, 3).join(", "), remediation: "Confirm the form destination is yours. Changed form actions can send visitors' data to attackers." });
  const changed: string[] = [];
  if (prev.generator !== cur.generator) changed.push(`CMS generator: ${prev.generator ?? "none"} → ${cur.generator ?? "none"}`);
  if (prev.robotsHash !== cur.robotsHash) changed.push("robots.txt content changed");
  if (prev.title !== cur.title) changed.push(`homepage title: "${prev.title ?? ""}" → "${cur.title ?? ""}"`);
  const scriptChanges = cur.ownScripts.filter((s) => !prev.ownScripts.includes(s)).length;
  if (scriptChanges) changed.push(`${scriptChanges} own script file(s) changed or added`);
  if (changed.length) out.push({ code: "change_detected", title: "Website changes detected since the last check", severity: "low", component: "Change monitoring", evidence: changed.join("; "), remediation: "If these changes were not made by your team or a planned update, review admin accounts, recent file changes and hosting logs." });
  return out;
}

/** Ordered, non-destructive remediation plan for open findings (critical first). Never applied automatically. */
export function remediationPlan(findings: Pick<SecurityFinding, "title" | "severity" | "component" | "remediation">[]) {
  const order: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const steps = [...findings].sort((a, b) => order[a.severity] - order[b.severity]).map((f, i) => `${i + 1}. [${f.severity}] ${f.title} (${f.component}): ${f.remediation}`);
  if (findings.some((f) => f.severity === "critical")) steps.unshift("0. Before changing anything: take a full backup (files and database) and note the current configuration, so every step can be undone.");
  return steps;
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
  { path: "/.env.local", code: "exposed_env", title: "Environment file (.env.local) is public", test: (b, ct) => !/html/i.test(ct) && /^[A-Z][A-Z0-9_]{2,}\s*=/m.test(b) },
  { path: "/.env.production", code: "exposed_env", title: "Environment file (.env.production) is public", test: (b, ct) => !/html/i.test(ct) && /^[A-Z][A-Z0-9_]{2,}\s*=/m.test(b) },
  { path: "/backup.sql", code: "exposed_db_dump", title: "Database dump is public", test: (b, ct) => !/html/i.test(ct) && /CREATE TABLE|INSERT INTO/i.test(b) },
  { path: "/dump.sql", code: "exposed_db_dump", title: "Database dump is public", test: (b, ct) => !/html/i.test(ct) && /CREATE TABLE|INSERT INTO/i.test(b) },
  { path: "/database.sql", code: "exposed_db_dump", title: "Database dump is public", test: (b, ct) => !/html/i.test(ct) && /CREATE TABLE|INSERT INTO/i.test(b) },
  { path: "/.npmrc", code: "exposed_npmrc", title: "npm configuration with a possible token is public", test: (b, ct) => !/html/i.test(ct) && /_authToken|registry=/i.test(b) },
  { path: "/docker-compose.yml", code: "exposed_compose", title: "docker-compose file is public", test: (b, ct) => !/html/i.test(ct) && /^services:/m.test(b) },
  { path: "/.htpasswd", code: "exposed_htpasswd", title: ".htpasswd password file is public", test: (b, ct) => !/html/i.test(ct) && /^[\w.-]+:\$?[\w./$]{10,}/m.test(b) },
];

/** Database admin tools reachable by anyone (public database configuration). Severity high: the login page itself is the risk. */
const DB_ADMIN_PATHS: { path: string; name: string; test: (body: string) => boolean }[] = [
  { path: "/phpmyadmin/", name: "phpMyAdmin", test: (b) => /phpMyAdmin/i.test(b) && /pma_username|input_username|login/i.test(b) },
  { path: "/adminer.php", name: "Adminer", test: (b) => /Adminer/i.test(b) && /auth\[username\]|Login/i.test(b) },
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

export type SecurityAuditResult = { findings: SecurityFinding[]; score: number; tls: TlsInfo | null; thirdPartyScripts: string[]; generator: string | null; components?: Component[]; fingerprint?: Fingerprint; protection?: string[] };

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
  findings.push(...scanInsecureConfig(home.body, "Homepage HTML"));
  findings.push(...scanPageRisks(home.body, home.finalUrl));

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
      if (r.status === 200) findings.push(...scanSecrets(r.body, `Script ${new URL(s).pathname}`), ...scanInsecureConfig(r.body, `Script ${new URL(s).pathname}`));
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

  // Components: outdated CMS, plugins and vulnerable libraries (official WordPress.org and OSV.dev APIs).
  const components = detectComponents(home.body);
  if (!opts.quick && components.length) {
    const [osv, latest] = await Promise.all([osvLookup(components).catch(() => ({})), wordpressLatest(components).catch(() => ({}))]);
    findings.push(...componentFindings(components, osv, latest));
  } else if (components.length) {
    findings.push(...componentFindings(components, {}, {}));
  }
  const isWp = /wp-content|wp-includes/i.test(home.body);
  if (!opts.quick && isWp) {
    // Authentication weaknesses visible from outside (read-only GET requests).
    const x = await fetchUrl(`${u.origin}/xmlrpc.php`, { ...opts, maxRedirects: 0, maxBytes: 5_000, timeoutMs: 8000 });
    if ((x.status === 200 || x.status === 405) && /XML-RPC server accepts POST requests only/i.test(x.body)) {
      findings.push({ code: "wp_xmlrpc_enabled", title: "WordPress XML-RPC is enabled", severity: "medium", component: "Authentication", evidence: `${u.origin}/xmlrpc.php answers.`, remediation: "Disable XML-RPC if no app needs it (security plugin or server rule). It allows many password guesses per request." });
    }
    const users = await fetchUrl(`${u.origin}/wp-json/wp/v2/users`, { ...opts, maxRedirects: 0, maxBytes: 50_000, timeoutMs: 8000 });
    if (users.status === 200 && /^\s*\[\s*\{[^]*"slug"\s*:/.test(users.body)) {
      const n = (users.body.match(/"slug"\s*:/g) ?? []).length;
      findings.push({ code: "wp_user_enumeration", title: "WordPress usernames are publicly listed", severity: "medium", component: "Authentication", evidence: `/wp-json/wp/v2/users lists ${n} account(s).`, remediation: "Restrict the users REST endpoint to logged-in users, use login names that differ from display names, enforce strong passwords and MFA, and limit login attempts." });
    }
    const waf = ["cf-ray", "x-sucuri-id", "x-akamai-transformed", "x-cdn", "ratelimit-limit", "x-ratelimit-limit"].some((k) => home.headers.get(k)) || /cloudflare|sucuri|akamai|imperva/i.test(home.headers.get("server") ?? "");
    if (!waf) findings.push({ code: "no_waf_signal", title: "No sign of a firewall or login rate limiting", severity: "low", component: "Rate limiting", evidence: "No WAF/CDN or rate-limit headers on the homepage of a WordPress site.", remediation: "Put the site behind a web application firewall (e.g. Cloudflare) and limit login attempts. Confirm it in the owner checklist if it is already in place." });
  }
  if (!opts.quick) {
    for (const p of DB_ADMIN_PATHS) {
      const r = await fetchUrl(u.origin + p.path, { ...opts, maxRedirects: 0, maxBytes: 30_000, timeoutMs: 8000 });
      if (r.status === 200 && p.test(r.body)) findings.push({ code: "public_db_admin", title: `${p.name} is reachable from the internet`, severity: "high", component: p.path, evidence: `${u.origin}${p.path} shows the ${p.name} login page.`, remediation: "Remove the tool from the web root, or restrict it by IP / VPN and HTTP authentication. Databases should only accept connections from the application." });
    }
  }
  // Fingerprint for change monitoring (compared with the previous audit by the caller).
  const robotsRes = await fetchUrl(`${u.origin}/robots.txt`, { ...opts, maxBytes: 100_000, timeoutMs: 8000 }).catch(() => null);
  const fingerprint: Fingerprint = {
    scriptHosts: [...thirdPartyScripts].sort(),
    ownScripts: ownScripts.map((x) => new URL(x).pathname + new URL(x).search).sort().slice(0, 60),
    securityHeaders: presentSecurityHeaders(home.headers),
    generator,
    title: home.body.match(/<title[^>]*>([^<]{0,200})<\/title>/i)?.[1]?.trim() ?? null,
    robotsHash: robotsRes?.status === 200 ? createHash("sha256").update(robotsRes.body).digest("hex").slice(0, 16) : null,
    formActions: [...new Set([...home.body.matchAll(/<form[^>]+action=["']([^"']+)["']/gi)].map((m) => { try { return new URL(m[1], home.finalUrl).toString(); } catch { return m[1]; } }))].sort().slice(0, 20),
  };

  // Merge duplicates of the same code (e.g. the same key in several scripts).
  const merged = new Map<string, SecurityFinding>();
  for (const f of findings) {
    const prev = merged.get(f.code);
    merged.set(f.code, prev ? { ...prev, component: `${prev.component}, ${f.component}`.slice(0, 300) } : f);
  }
  const list = [...merged.values()];
  return { findings: list, score: securityScore(list), tls: tlsResult, thirdPartyScripts, generator, components, fingerprint };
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
