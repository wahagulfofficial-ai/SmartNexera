import type { SecurityFinding } from "./security";

/**
 * Security alerts from an authorized GitHub repository: secret scanning and Dependabot
 * alerts, read with a token the owner provides (read-only permissions on that repository).
 * Nothing is changed in the repository.
 */

export const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

type SecretAlert = { number?: number; secret_type_display_name?: string; secret_type?: string; created_at?: string; html_url?: string; locations_url?: string };
type DependabotAlert = { number?: number; security_advisory?: { severity?: string; summary?: string; ghsa_id?: string }; security_vulnerability?: { package?: { name?: string; ecosystem?: string }; first_patched_version?: { identifier?: string } | null }; html_url?: string };

export function summarizeRepoAlerts(secrets: SecretAlert[] | null, deps: DependabotAlert[] | null) {
  const bySeverity: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const d of deps ?? []) {
    const s = (d.security_advisory?.severity ?? "low").toLowerCase();
    bySeverity[s === "moderate" ? "medium" : s] = (bySeverity[s === "moderate" ? "medium" : s] ?? 0) + 1;
  }
  return {
    secrets: secrets === null ? null : { open: secrets.length, types: [...new Set(secrets.map((a) => a.secret_type_display_name ?? a.secret_type ?? "secret"))].slice(0, 10), alerts: secrets.slice(0, 20).map((a) => ({ number: a.number, type: a.secret_type_display_name ?? a.secret_type, created: a.created_at, url: a.html_url })) },
    dependencies: deps === null ? null : {
      open: deps.length, bySeverity,
      alerts: deps.slice(0, 30).map((d) => ({ number: d.number, package: d.security_vulnerability?.package?.name, ecosystem: d.security_vulnerability?.package?.ecosystem, severity: d.security_advisory?.severity, summary: d.security_advisory?.summary, fixed_in: d.security_vulnerability?.first_patched_version?.identifier ?? null, url: d.html_url })),
    },
  };
}

export type RepoSummary = ReturnType<typeof summarizeRepoAlerts>;

export function repoFindings(repo: string, s: RepoSummary): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  if (s.secrets?.open) out.push({ code: "repo_secret_alerts", title: "Secrets detected in the code repository", severity: "critical", component: `GitHub ${repo}`,
    evidence: `${s.secrets.open} open secret scanning alert(s): ${s.secrets.types.join(", ")}.`, remediation: "Revoke and rotate each exposed credential first (removing it from history alone is not enough), then close the alert in GitHub. Keep secrets in environment variables or a vault." });
  const d = s.dependencies;
  if (d && (d.bySeverity.critical || d.bySeverity.high)) out.push({ code: "repo_dependency_alerts", title: "Vulnerable dependencies in the code repository", severity: d.bySeverity.critical ? "critical" : "high", component: `GitHub ${repo}`,
    evidence: `${d.open} open Dependabot alert(s): critical ${d.bySeverity.critical}, high ${d.bySeverity.high}, medium ${d.bySeverity.medium}, low ${d.bySeverity.low}. ${d.alerts.filter((a) => a.severity === "critical" || a.severity === "high").slice(0, 4).map((a) => `${a.package}${a.fixed_in ? ` (fixed in ${a.fixed_in})` : ""}`).join(", ")}`,
    remediation: "Update the affected packages to the fixed versions on a branch, run the tests, deploy to staging, then production. Review Dependabot's pull requests if enabled." });
  else if (d && d.open) out.push({ code: "repo_dependency_alerts", title: "Dependencies with moderate or low vulnerabilities", severity: "low", component: `GitHub ${repo}`, evidence: `${d.open} open Dependabot alert(s), none high or critical.`, remediation: "Schedule the updates with your next maintenance release." });
  return out;
}

async function gh<T>(token: string, path: string): Promise<T | null> {
  const res = await fetch(`https://api.github.com${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "SmartNexera-SEO-Security" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (res.status === 404 || res.status === 403) {
    // 403/404 on alert endpoints means the feature is off or the token lacks that permission.
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (/not found|disabled|not enabled|must have/i.test(body.message ?? "") || res.status === 404) return null;
    throw new Error(`GitHub ${res.status}: ${body.message ?? "forbidden"}`);
  }
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchRepoAlerts(token: string, repo: string) {
  const repoInfo = await gh<{ full_name: string }>(token, `/repos/${repo}`);
  if (!repoInfo) throw new Error("Repository not found or the token has no access to it.");
  const [secrets, deps] = await Promise.all([
    gh<SecretAlert[]>(token, `/repos/${repo}/secret-scanning/alerts?state=open&per_page=100`),
    gh<DependabotAlert[]>(token, `/repos/${repo}/dependabot/alerts?state=open&per_page=100`),
  ]);
  return summarizeRepoAlerts(secrets, deps);
}
