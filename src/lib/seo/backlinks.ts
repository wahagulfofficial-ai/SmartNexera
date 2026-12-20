/** Simple, explainable red flags for team-entered backlinks (no provider data). */
const SPAM_TLD = /\.(xyz|top|loan|click|work|gq|ml|cf|tk|ga)(\/|$)/i;
const SPAM_ANCHOR = /\b(casino|viagra|cialis|porn|payday loans?|betting|crypto giveaway|replica watches)\b/i;

export function suspiciousReason(source: string, anchor: string) {
  if (SPAM_TLD.test(source)) return "Low-quality top-level domain often used for spam";
  if (SPAM_ANCHOR.test(anchor)) return "Spam keyword in anchor text";
  return null;
}

