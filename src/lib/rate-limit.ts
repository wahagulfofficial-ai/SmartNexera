import "server-only";
import { createHash } from "node:crypto";

/**
 * Sliding-window rate limiter kept in memory per server instance.
 * On Vercel each instance keeps its own window, which is enough to stop
 * bursts and simple abuse. For strict global limits, swap the store for
 * Upstash Redis / Vercel KV behind the same function signature.
 */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    const retryAfter = Math.ceil((windowMs - (now - hits[0])) / 1000);
    return { ok: false as const, retryAfter };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
  }
  return { ok: true as const, remaining: limit - hits.length };
}

export function getClientIp(headers: Headers) {
  return (
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

/** Store only a salted hash of the IP, never the raw address. */
export function hashIp(ip: string) {
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(0, 16) ?? "smartnexera";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
