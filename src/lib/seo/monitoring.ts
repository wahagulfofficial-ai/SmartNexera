/**
 * Pure comparisons used by the scheduled automation: Search Console changes between
 * two snapshots, ranking and page movers, and the daily technical check. Only measured
 * data goes in; nothing is estimated.
 */

export type Row = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
export type Totals = { clicks: number; impressions: number; ctr: number; position: number };

const pct = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

/** Notable differences between the previous and the latest Search Console snapshot. */
export function gscChanges(prev: { totals: Totals; by_page: Row[] } | null, cur: { totals: Totals; by_page: Row[] }, minPct = 20) {
  if (!prev) return { messages: [] as string[], significant: false, totals: null };
  const totals = {
    clicks: pct(cur.totals.clicks, prev.totals.clicks),
    impressions: pct(cur.totals.impressions, prev.totals.impressions),
    position: Math.round((cur.totals.position - prev.totals.position) * 10) / 10,
  };
  const messages: string[] = [];
  if (totals.clicks !== null && Math.abs(totals.clicks) >= minPct) messages.push(`Clicks ${totals.clicks > 0 ? "up" : "down"} ${Math.abs(totals.clicks)}% (${prev.totals.clicks} → ${cur.totals.clicks}, 28-day totals).`);
  if (totals.impressions !== null && Math.abs(totals.impressions) >= minPct) messages.push(`Impressions ${totals.impressions > 0 ? "up" : "down"} ${Math.abs(totals.impressions)}%.`);
  if (Math.abs(totals.position) >= 2) messages.push(`Average position ${totals.position > 0 ? "worsened" : "improved"} by ${Math.abs(totals.position)}.`);
  const prevPages = new Map(prev.by_page.map((r) => [r.keys[0], r]));
  const lostPages = cur.by_page
    .map((r) => ({ page: r.keys[0], before: prevPages.get(r.keys[0])?.clicks ?? 0, now: r.clicks }))
    .filter((p) => p.before >= 20 && p.now <= p.before * 0.5)
    .sort((a, b) => b.before - b.now - (a.before - a.now))
    .slice(0, 5);
  // Pages with clicks before that disappeared from the report entirely.
  const curSet = new Set(cur.by_page.map((r) => r.keys[0]));
  for (const [page, r] of prevPages) if (r.clicks >= 20 && !curSet.has(page) && lostPages.length < 5) lostPages.push({ page, before: r.clicks, now: 0 });
  if (lostPages.length) messages.push(`Pages that lost at least half their clicks: ${lostPages.map((p) => `${p.page} (${p.before} → ${p.now})`).join(", ")}.`);
  const significant = (totals.clicks ?? 0) <= -minPct || lostPages.length > 0;
  return { messages, significant, totals, lostPages };
}

/**
 * Week-over-week movers between two Search Console row lists. For queries the measure is the
 * average position (lower is better); for pages it is clicks.
 */
export function movers(prev: Row[], cur: Row[], kind: "query" | "page", opts: { minImpressions?: number; limit?: number } = {}) {
  const minImp = opts.minImpressions ?? 20;
  const limit = opts.limit ?? 10;
  const before = new Map(prev.map((r) => [r.keys[0], r]));
  const rows = cur
    .filter((r) => r.impressions >= minImp && before.has(r.keys[0]))
    .map((r) => {
      const b = before.get(r.keys[0])!;
      const change = kind === "query" ? Math.round((b.position - r.position) * 10) / 10 : r.clicks - b.clicks;
      return { key: r.keys[0], before: kind === "query" ? Math.round(b.position * 10) / 10 : b.clicks, now: kind === "query" ? Math.round(r.position * 10) / 10 : r.clicks, change, impressions: r.impressions };
    });
  const threshold = kind === "query" ? 1 : 5;
  const up = rows.filter((r) => r.change >= threshold).sort((a, b) => b.change - a.change).slice(0, limit);
  const down = rows.filter((r) => r.change <= -threshold).sort((a, b) => a.change - b.change).slice(0, limit);
  const fresh = cur.filter((r) => r.impressions >= minImp && !before.has(r.keys[0])).sort((a, b) => b.impressions - a.impressions).slice(0, limit).map((r) => ({ key: r.keys[0], impressions: r.impressions, clicks: r.clicks }));
  return { compared: rows.length, up, down, new: fresh };
}

export type TechnicalCheck = {
  home: { status: number; noindex: boolean; ms: number | null };
  robots: { status: number; disallowAll: boolean };
  sitemap: { status: number; isXml: boolean } | null;
  pages: { url: string; status: number; was: number }[];
};

/** Problems worth an alert today. Critical ones are emailed. */
export function technicalProblems(c: TechnicalCheck) {
  const out: { severity: "critical" | "warning"; message: string }[] = [];
  if (c.home.status >= 400 || c.home.status === 0) out.push({ severity: "critical", message: `Homepage returned ${c.home.status || "no response"}.` });
  if (c.home.noindex) out.push({ severity: "critical", message: "The homepage has a noindex directive: Google will drop it from search." });
  if (c.robots.disallowAll) out.push({ severity: "critical", message: "robots.txt blocks all crawlers (Disallow: / for *)." });
  if (c.robots.status >= 500) out.push({ severity: "warning", message: `robots.txt returned ${c.robots.status}; Google may pause crawling.` });
  if (c.sitemap && (c.sitemap.status !== 200 || !c.sitemap.isXml)) out.push({ severity: "warning", message: `The XML sitemap returned ${c.sitemap.status}${c.sitemap.status === 200 ? " but is not valid XML" : ""}.` });
  const broken = c.pages.filter((p) => p.was === 200 && (p.status >= 400 || p.status === 0));
  if (broken.length) out.push({ severity: broken.length >= 3 ? "critical" : "warning", message: `Important pages now failing: ${broken.map((p) => `${p.url} (${p.status || "no response"})`).join(", ")}.` });
  if ((c.home.ms ?? 0) > 5000) out.push({ severity: "warning", message: `Homepage took ${c.home.ms} ms to respond.` });
  return out;
}
