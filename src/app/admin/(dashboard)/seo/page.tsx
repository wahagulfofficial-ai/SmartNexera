import { headers } from "next/headers";
import { ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { siteConfig } from "@/lib/site";
import { analyzeHtml, sitemapUrls, type SeoCheck } from "@/lib/seo-audit";

export const metadata = { title: "SEO Health" };
export const maxDuration = 60;

/** Audits the deployment being viewed (preview or live), never an arbitrary host. */
async function auditOrigin() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
  const own = new URL(siteConfig.url);
  if (host === own.host) return own.origin;
  if (/^[a-z0-9-]+\.vercel\.app$/.test(host)) return `https://${host}`;
  if (/^localhost:\d+$/.test(host)) return `http://${host}`;
  return siteConfig.url;
}

async function runAudit(origin: string): Promise<{ checks: SeoCheck[]; error?: string; robotsOk: boolean }> {
  const fetchText = async (path: string) => {
    const res = await fetch(origin + path, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) });
    return { status: res.status, text: res.status === 200 ? await res.text() : "" };
  };
  let urls: string[];
  let robotsOk = false;
  try {
    const [sm, robots] = await Promise.all([fetchText("/sitemap.xml"), fetchText("/robots.txt")]);
    robotsOk = robots.status === 200 && /Sitemap:/i.test(robots.text) && /Disallow: \/admin/.test(robots.text);
    urls = sitemapUrls(sm.text);
    if (!urls.length) return { checks: [], robotsOk, error: `The sitemap returned no pages (HTTP ${sm.status}).` };
  } catch {
    return { checks: [], robotsOk, error: "Could not load the sitemap." };
  }

  const checks: SeoCheck[] = [];
  const queue = urls.map((u) => new URL(u).pathname);
  const worker = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      try {
        const r = await fetchText(path);
        checks.push(analyzeHtml(path, r.status, r.text, `${siteConfig.url}${path}`));
      } catch {
        checks.push(analyzeHtml(path, 0, "", `${siteConfig.url}${path}`));
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  checks.sort((a, b) => a.path.localeCompare(b.path));
  return { checks, robotsOk };
}

export default async function SeoPage() {
  await requireAdmin();
  const origin = await auditOrigin();
  const { checks, error, robotsOk } = await runAudit(origin);
  const withIssues = checks.filter((c) => c.issues.length).length;
  const withWarnings = checks.filter((c) => !c.issues.length && c.warnings.length).length;
  const healthy = checks.length - withIssues - withWarnings;
  const home = `${siteConfig.url}/en`;

  const tools = [
    { label: "Sitemap", href: `${origin}/sitemap.xml` },
    { label: "robots.txt", href: `${origin}/robots.txt` },
    { label: "Google Search Console", href: "https://search.google.com/search-console" },
    { label: "Bing Webmaster Tools", href: "https://www.bing.com/webmasters" },
    { label: "Rich Results Test", href: `https://search.google.com/test/rich-results?url=${encodeURIComponent(home)}` },
    { label: "PageSpeed Insights", href: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(home)}` },
  ];

  return (
    <>
      <PageHeader title="SEO Health" />
      <p className="mb-6 max-w-3xl text-sm text-slate-400">
        Live check of every public page in the sitemap on <span className="text-slate-200">{origin}</span>: titles, descriptions,
        canonical links, English/Arabic hreflang, social images, headings and structured data. Reload the page to run it again.
      </p>

      {error ? <p className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p> : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Pages checked" value={checks.length} />
        <Stat label="Healthy" value={healthy} tone="text-emerald-300" />
        <Stat label="Warnings only" value={withWarnings} tone="text-amber-300" />
        <Stat label="With issues" value={withIssues} tone={withIssues ? "text-red-300" : "text-slate-200"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm">
          <h2 className="mb-3 font-semibold">Site setup</h2>
          <ul className="space-y-2 text-slate-300">
            <Row ok={robotsOk} text="robots.txt lists the sitemap and blocks /admin" />
            <Row ok={Boolean(process.env.GOOGLE_SITE_VERIFICATION)} text="Google Search Console verification tag (GOOGLE_SITE_VERIFICATION)" />
            <Row ok={Boolean(process.env.BING_SITE_VERIFICATION)} text="Bing verification tag (BING_SITE_VERIFICATION)" />
            <Row ok={!siteConfig.url.endsWith(".vercel.app")} text={`Own domain (currently ${new URL(siteConfig.url).host})`} />
          </ul>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm">
          <h2 className="mb-3 font-semibold">Tools</h2>
          <div className="flex flex-wrap gap-2">
            {tools.map((t) => (
              <a key={t.label} href={t.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-slate-200 hover:bg-white/5">
                {t.label} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Page</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Desc.</th>
              <th className="px-4 py-3">Schema</th>
              <th className="px-4 py-3">Findings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {checks.map((c) => (
              <tr key={c.path} className="align-top">
                <td className="px-4 py-3">
                  <a href={`${origin}${c.path}`} target="_blank" rel="noopener noreferrer" className="font-medium text-cyan hover:underline">{c.path}</a>
                </td>
                <td className="max-w-xs px-4 py-3 text-slate-300" dir="auto">
                  {c.title ?? "—"} <span className="text-xs text-slate-500">({c.title?.length ?? 0})</span>
                </td>
                <td className="px-4 py-3 text-slate-400">{c.description?.length ?? 0}</td>
                <td className="px-4 py-3 text-slate-400">{c.jsonLd}</td>
                <td className="px-4 py-3">
                  {!c.issues.length && !c.warnings.length ? <span className="text-emerald-300">All good</span> : null}
                  <ul className="space-y-0.5">
                    {c.issues.map((i) => <li key={i} className="text-red-300">{i}</li>)}
                    {c.warnings.map((w) => <li key={w} className="text-amber-300">{w}</li>)}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Stat({ label, value, tone = "text-white" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

function Row({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className="flex gap-2">
      <span className={ok ? "text-emerald-300" : "text-amber-300"}>{ok ? "✓" : "!"}</span>
      {text}
    </li>
  );
}
