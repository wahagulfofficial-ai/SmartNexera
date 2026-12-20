import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Outbound HTTP for the crawler, verifier and security auditor.
 * - Blocks private, loopback, link-local and metadata addresses (SSRF guard),
 *   on the first request and on every redirect hop.
 * - Follows redirects manually so chains and loops can be reported.
 * - Caps time and body size.
 */

export const USER_AGENT = `SmartNexeraSEOBot/1.0 (+${(process.env.NEXT_PUBLIC_SITE_URL || "https://smartnexera.com").replace(/\/$/, "")}/seo-bot)`;
export const BOT_TOKEN = "SmartNexeraSEOBot";

export class BlockedHostError extends Error {
  constructor(host: string) {
    super(`Blocked address: ${host}`);
    this.name = "BlockedHostError";
  }
}

function ipv4Private(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) || a >= 224
  );
}

/** True for addresses the crawler must never contact. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return ipv4Private(ip);
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return ipv4Private(mapped[1]);
    return x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb") || x.startsWith("ff");
  }
  return true;
}

export type NetOptions = { allowPrivate?: boolean; timeoutMs?: number; maxBytes?: number };

export async function assertPublicHost(hostname: string, opts: NetOptions = {}) {
  if (opts.allowPrivate) return;
  const host = hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) throw new BlockedHostError(host);
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new BlockedHostError(host);
}

export type FetchResult = {
  url: string; // requested URL
  finalUrl: string;
  status: number; // final status (0 = network error)
  chain: { url: string; status: number }[]; // every redirect hop, in order
  loop: boolean;
  headers: Headers;
  body: string;
  ms: number;
  bytes: number;
  error?: string;
};

async function readCapped(res: Response, maxBytes: number) {
  if (!res.body) return { text: "", bytes: 0 };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      chunks.push(value.slice(0, Math.max(0, value.byteLength - (bytes - maxBytes))));
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
  }
  return { text: Buffer.concat(chunks).toString("utf8"), bytes };
}

/** GET (or HEAD) with manual redirects. Never throws for HTTP errors. */
export async function fetchUrl(url: string, opts: NetOptions & { method?: "GET" | "HEAD"; maxRedirects?: number; readBody?: boolean } = {}): Promise<FetchResult> {
  const timeoutMs = opts.timeoutMs ?? 15000;
  const maxBytes = opts.maxBytes ?? 3_000_000;
  const maxRedirects = opts.maxRedirects ?? 8;
  const chain: { url: string; status: number }[] = [];
  const seen = new Set<string>();
  const started = Date.now();
  let current = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    let u: URL;
    try {
      u = new URL(current);
    } catch {
      return { url, finalUrl: current, status: 0, chain, loop: false, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: "invalid_url" };
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return { url, finalUrl: current, status: 0, chain, loop: false, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: "unsupported_protocol" };
    }
    try {
      await assertPublicHost(u.hostname, opts);
    } catch (e) {
      return { url, finalUrl: current, status: 0, chain, loop: false, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: e instanceof Error ? e.message : "blocked" };
    }
    if (seen.has(current)) {
      return { url, finalUrl: current, status: chain[chain.length - 1]?.status ?? 0, chain, loop: true, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: "redirect_loop" };
    }
    seen.add(current);
    let res: Response;
    try {
      res = await fetch(current, {
        method: opts.method ?? "GET",
        redirect: "manual",
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (e) {
      const msg = e instanceof Error ? (e.name === "TimeoutError" ? "timeout" : e.message) : "network_error";
      return { url, finalUrl: current, status: 0, chain, loop: false, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: msg };
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      chain.push({ url: current, status: res.status });
      await res.body?.cancel().catch(() => {});
      current = new URL(location, current).toString();
      continue;
    }
    const readBody = opts.readBody ?? opts.method !== "HEAD";
    const { text, bytes } = readBody ? await readCapped(res, maxBytes) : { text: "", bytes: 0 };
    if (!readBody) await res.body?.cancel().catch(() => {});
    return { url, finalUrl: current, status: res.status, chain, loop: false, headers: res.headers, body: text, ms: Date.now() - started, bytes };
  }
  return { url, finalUrl: current, status: 0, chain, loop: false, headers: new Headers(), body: "", ms: Date.now() - started, bytes: 0, error: "too_many_redirects" };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Normalizes a URL for de-duplication: no hash, default port dropped. */
export function normalizeUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}
