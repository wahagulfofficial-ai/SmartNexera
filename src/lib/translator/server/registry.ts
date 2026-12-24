import { languageName, TARGET_LANGUAGES } from "@/lib/translator/languages";

/**
 * What has actually been proven for each language, stage by stage, on real speech.
 * "untested" is the honest default. Change a stage only after a person has checked it, and note the date in docs/LANGUAGE_TESTS.md.
 */
export type Stage = "untested" | "passed" | "failed";
export type Capability = { recognition: Stage; translation: Stage; voice: Stage };
type Code = (typeof TARGET_LANGUAGES)[number];

const TESTED: Partial<Record<Code, Partial<Capability>>> = {};

/** Used in a real conversation, with no fault left open. Not yet the same as fully verified. The app marks all others as new. */
const TRIED: Code[] = ["ur", "ar", "en"];

const DEFAULT = ["ur", "ar", "en", "hi", "sw", ...[...TARGET_LANGUAGES].sort((x, y) => languageName(x).localeCompare(languageName(y)))];

export function enabledLanguages(env: Record<string, string | undefined> = process.env) {
  const wanted = env.ENABLED_LANGUAGES ? env.ENABLED_LANGUAGES.split(",").map((c) => c.trim()) : DEFAULT;
  const codes = [...new Set(wanted)].filter((c): c is Code => (TARGET_LANGUAGES as readonly string[]).includes(c));
  return codes.map((code) => {
    const c: Capability = { recognition: "untested", translation: "untested", voice: "untested", ...TESTED[code] };
    return { code: code as string, name: languageName(code), ...c, tried: TRIED.includes(code), verified: Object.values(c).every((s) => s === "passed") };
  });
}
