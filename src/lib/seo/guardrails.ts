/**
 * Code-level checks behind the AI decision rules, so they do not depend on the
 * model alone: every recommendation must carry a reason, and AI text that
 * promises rankings or proposes black-hat / spam tactics is caught before it is
 * saved or shown without a warning.
 */

const BANNED: { re: RegExp; rule: string }[] = [
  { re: /\bguarantee(?:d|s)?\b[^.\n]{0,60}\b(?:rank(?:ing|ings)?|first[- ]page|page (?:one|1)|#1|top (?:3|10|position|spot)|position)/i, rule: "Never guarantee rankings or first-page positions (rule 10)." },
  { re: /\b(?:first[- ]page|#1|top) (?:ranking|position|spot)s?\b[^.\n]{0,30}\bguarantee/i, rule: "Never guarantee rankings or first-page positions (rule 10)." },
  { re: /\b(?:buy|purchase|paid)\s+(?:back)?links?\b|\blinks? for sale\b/i, rule: "Never buy links (rule 8)." },
  { re: /\bprivate blog networks?\b|\bPBNs?\b/, rule: "Never use private blog networks (rule 8)." },
  { re: /\b(?:link (?:farm|wheel|scheme)s?|reciprocal link exchanges?)\b/i, rule: "Never use link schemes or manipulative exchanges (rule 8)." },
  { re: /\bcloaking\b|\bhidden text\b|\bdoorway pages?\b/i, rule: "No cloaking, hidden text or doorway pages (Google spam policies, rule 7)." },
  { re: /\bkeyword stuffing\b|\bstuff (?:the )?keywords\b/i, rule: "No keyword stuffing (rule 9)." },
  { re: /\b(?:fake|write|generate|post)\s+(?:[\w-]+\s+){0,3}reviews?\b/i, rule: "Never create fake reviews (rule 9)." },
];

/** Phrases that recommend a forbidden practice. Text that warns against them ("never buy links") is not flagged. */
export function complianceIssues(text: string): string[] {
  const out = new Set<string>();
  for (const line of text.split(/\n|(?<=[.!?])\s+/)) {
    if (/\b(?:never|nobody|no one|don't|do not|avoid|no|not|without|against|instead of|rather than|isn't|aren't|won't|cannot|can't)\b/i.test(line)) continue;
    for (const b of BANNED) if (b.re.test(line)) out.add(b.rule);
  }
  return [...out];
}

/** Keeps only recommendations that explain why (rule 15). */
export function withReason<T>(items: T[] | null | undefined, field: keyof T): T[] {
  return (items ?? []).filter((i) => typeof i[field] === "string" && (i[field] as string).trim().length >= 8);
}

/** Note appended to an AI reply when a check fires, so the owner never sees it unflagged. */
export function complianceNote(issues: string[]) {
  return issues.length ? `\n\n> Compliance check: part of this answer conflicts with the platform rules and must not be followed: ${issues.join(" ")}` : "";
}
