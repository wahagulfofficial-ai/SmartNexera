/** Only same-site relative paths under /app or /seo are allowed as post-login targets. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!(next.startsWith("/app") || next === "/seo" || next.startsWith("/seo/")) || next.startsWith("//") || next.includes("\\") || /[\r\n]/.test(next)) return fallback;
  return next;
}
