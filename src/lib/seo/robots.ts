/**
 * robots.txt parser (RFC 9309): groups by user-agent, longest-match
 * Allow/Disallow with * and $ wildcards, Crawl-delay and Sitemap lines.
 */
export type RobotsRules = {
  found: boolean;
  allow: string[];
  disallow: string[];
  crawlDelaySec: number | null;
  sitemaps: string[];
  raw: string;
};

export function parseRobots(text: string, agent: string, found = true): RobotsRules {
  const groups: { agents: string[]; allow: string[]; disallow: string[]; delay: number | null }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [], delay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow") current.allow.push(value);
    else if (key === "disallow") { if (value) current.disallow.push(value); }
    else if (key === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.delay = n;
    }
  }
  const a = agent.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((x) => x !== "*" && a.includes(x)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  return {
    found,
    allow: chosen.flatMap((g) => g.allow),
    disallow: chosen.flatMap((g) => g.disallow),
    crawlDelaySec: chosen.map((g) => g.delay).find((d) => d !== null) ?? null,
    sitemaps,
    raw: text.slice(0, 20000),
  };
}

function patternToRegex(p: string) {
  const anchored = p.endsWith("$");
  const body = (anchored ? p.slice(0, -1) : p).replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + body + (anchored ? "$" : ""));
}

/** Longest matching rule wins; Allow wins a tie. */
export function isAllowed(rules: RobotsRules, pathWithQuery: string): boolean {
  let best = { len: -1, allow: true };
  for (const p of rules.disallow) {
    if (patternToRegex(p).test(pathWithQuery) && p.length > best.len) best = { len: p.length, allow: false };
  }
  for (const p of rules.allow) {
    if (p && patternToRegex(p).test(pathWithQuery) && p.length >= best.len) best = { len: p.length, allow: true };
  }
  return best.allow;
}

export function blocksEverything(rules: RobotsRules) {
  return !isAllowed(rules, "/");
}
