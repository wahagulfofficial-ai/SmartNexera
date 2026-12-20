/** Simple, explainable red flags for team-entered backlinks (no provider data). */
const SPAM_TLD = /\.(xyz|top|loan|click|work|gq|ml|cf|tk|ga)(\/|$)/i;
const SPAM_ANCHOR = /\b(casino|viagra|cialis|porn|payday loans?|betting|crypto giveaway|replica watches)\b/i;

export function suspiciousReason(source: string, anchor: string) {
  if (SPAM_TLD.test(source)) return "Low-quality top-level domain often used for spam";
  if (SPAM_ANCHOR.test(anchor)) return "Spam keyword in anchor text";
  return null;
}


/* ------------------------- Backlink profile analysis ------------------------- */

export type BacklinkRow = { source_url: string; target_url: string; anchor: string | null; rel: string | null; status: string; suspicious: boolean; first_seen: string; lost_at?: string | null };

const GENERIC_ANCHOR = /^(click here|here|read more|more|learn more|website|visit|link|this|source|homepage|home)$/i;

export const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

export function anchorKind(anchor: string | null, brands: string[], keywords: string[]): "branded" | "url" | "exact_keyword" | "generic" | "empty" | "other" {
  const a = (anchor ?? "").trim().toLowerCase();
  if (!a) return "empty";
  if (/^(https?:\/\/|www\.)|\.[a-z]{2,}(\/|$)/.test(a)) return "url";
  if (brands.some((b) => b && a.includes(b))) return "branded";
  if (GENERIC_ANCHOR.test(a)) return "generic";
  if (keywords.some((k) => k && a === k.toLowerCase())) return "exact_keyword";
  return "other";
}

/** Explainable profile summary and pattern flags from the links the team tracks (no provider scores). */
export function profileAnalysis(links: BacklinkRow[], brands: string[], keywords: string[], now = new Date()) {
  const active = links.filter((l) => l.status === "active");
  const anchors: Record<string, number> = {};
  const rel: Record<string, number> = { follow: 0, nofollow: 0, sponsored: 0, ugc: 0 };
  const byDomain = new Map<string, number>();
  for (const l of active) {
    const k = anchorKind(l.anchor, brands, keywords);
    anchors[k] = (anchors[k] ?? 0) + 1;
    const r = (l.rel ?? "").toLowerCase();
    if (/sponsored/.test(r)) rel.sponsored++; else if (/ugc/.test(r)) rel.ugc++; else if (/nofollow/.test(r)) rel.nofollow++; else rel.follow++;
    const h = hostOf(l.source_url);
    byDomain.set(h, (byDomain.get(h) ?? 0) + 1);
  }
  const topDomains = [...byDomain.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([domain, links]) => ({ domain, links }));
  const days = (d: string | null | undefined) => (d ? (now.getTime() - new Date(d).getTime()) / 86_400_000 : Infinity);
  const newLinks = links.filter((l) => days(l.first_seen) <= 30);
  const lostLinks = links.filter((l) => l.status === "lost" && days(l.lost_at ?? null) <= 30);

  const flags: { pattern: string; detail: string; priority: "high" | "medium" | "low" }[] = [];
  const n = active.length;
  if (n >= 10) {
    const exact = (anchors.exact_keyword ?? 0) / n;
    if (exact > 0.3) flags.push({ pattern: "Over-optimized anchors", detail: `${Math.round(exact * 100)}% of active links use an exact target keyword as anchor text. Natural profiles are mostly branded and URL anchors.`, priority: "high" });
    const [top] = topDomains;
    if (top && top.links / n > 0.4 && byDomain.size > 1) flags.push({ pattern: "Links concentrated on one domain", detail: `${top.domain} accounts for ${Math.round((top.links / n) * 100)}% of active links (often sitewide footer links).`, priority: "medium" });
    const spikeDay = Object.entries(links.reduce<Record<string, number>>((m, l) => ((m[l.first_seen] = (m[l.first_seen] ?? 0) + 1), m), {})).find(([, c]) => c >= Math.max(20, n * 0.5));
    if (spikeDay) flags.push({ pattern: "Sudden spike of new links", detail: `${spikeDay[1]} links first seen on ${spikeDay[0]}. Check whether they are natural (press coverage) or part of a link scheme.`, priority: "medium" });
    if (rel.sponsored === 0 && (anchors.exact_keyword ?? 0) >= 5 && rel.follow / n > 0.95) flags.push({ pattern: "No nofollow or sponsored links at all", detail: "Every link passes authority. Paid or partner links must carry rel=\"sponsored\".", priority: "low" });
  }
  const suspicious = links.filter((l) => l.suspicious).length;
  if (suspicious) flags.push({ pattern: "Suspicious links", detail: `${suspicious} link(s) flagged (spam domains or spam anchors). Review them; disavow only clearly manipulative links you cannot get removed, and only after approval.`, priority: suspicious >= 5 ? "high" : "medium" });
  return { active: n, referringDomains: byDomain.size, anchors, rel, topDomains, newLinks: newLinks.length, lostLinks: lostLinks.length, flags };
}

/** Finds our link on a linking page: anchor text and rel, or null when it is gone. */
export function findLinkTo(links: { url: string; anchor: string; nofollow: boolean; rel?: string }[], siteHost: string, targetUrl?: string) {
  const want = siteHost.replace(/^www\./, "").toLowerCase();
  const exact = targetUrl && /^https?:/i.test(targetUrl) ? targetUrl.replace(/\/$/, "") : null;
  const hits = links.filter((l) => hostOf(l.url) === want || hostOf(l.url).endsWith(`.${want}`));
  const best = (exact && hits.find((l) => l.url.replace(/\/$/, "") === exact)) || hits[0];
  return best ? { anchor: best.anchor, rel: best.rel ?? (best.nofollow ? "nofollow" : null) } : null;
}

/** Domains that link to competitors but not to us (link intersect). */
export function linkIntersect(competitors: { name: string; domains: string[] }[], ourDomains: string[]) {
  const ours = new Set(ourDomains.map((d) => d.replace(/^www\./, "").toLowerCase()));
  const map = new Map<string, string[]>();
  for (const c of competitors) {
    for (const raw of c.domains) {
      const d = raw.replace(/^www\./, "").toLowerCase();
      if (!d || ours.has(d)) continue;
      map.set(d, [...new Set([...(map.get(d) ?? []), c.name])]);
    }
  }
  return [...map.entries()].map(([domain, competitors]) => ({ domain, competitors })).sort((a, b) => b.competitors.length - a.competitors.length);
}

/** True when a date is within the last `days` days. */
export function withinDays(date: string | null | undefined, days: number, now = new Date()) {
  return Boolean(date) && (now.getTime() - new Date(date!).getTime()) / 86_400_000 <= days;
}
