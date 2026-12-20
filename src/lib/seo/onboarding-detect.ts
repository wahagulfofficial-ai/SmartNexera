import "server-only";
import { detectTechnology } from "./html";

/** What the homepage tells us: technology, declared language and title (best effort, nothing guessed). */
export function detectFromHomepage(html: string, headers: Headers) {
  const lang = html.match(/<html[^>]*\slang=["']?([a-zA-Z]{2,3})(?:[-_][a-zA-Z]{2,4})?/i)?.[1]?.toLowerCase() ?? null;
  const title = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1]?.trim().replace(/\s+/g, " ") ?? null;
  return { technology: detectTechnology(html, headers), language: lang, title };
}
