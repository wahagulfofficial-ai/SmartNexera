import { generateText, Output } from "ai";
import { z } from "zod";
import { hasForeignLetters, inScriptOf, normalizeLanguage } from "@/lib/translator/languages";
import { audioKind } from "./audio";
import { CONVERSATION_LISTENING_NOTE, CONVERSATION_PROMPT, CONVERSATION_PROMPT_VERSION } from "./conversation-prompt";
import { AppError, providerError } from "./errors";
import { BadReply, speechToText, spokenText, TIMEOUT_MS, withBackups } from "./pipeline";
import type { Models } from "./providers";

export type Side = "A" | "B";
export type Settings = {
  /** One of the two may be "auto": that person may speak any allowed language. */
  a: string;
  b: string;
  /** The language the "auto" person spoke last, or that was chosen for them. */
  known: string | null;
  pressedBy: Side | null;
  confirmed: string | null;
  allowed: string[];
};

export type ConversationTurn = {
  status: "ok" | "unclear" | "no_speech" | "language_uncertain" | "target_needed";
  sourceLanguage: string | null;
  targetLanguage: string | null;
  speaker: Side | null;
  transcript: string;
  translation: string;
  confidence: number | null;
  uncertaintyReason: string | null;
  topic: string;
  promptVersion: string;
  demo: boolean;
};

const Result = z.object({
  status: z.enum(["ok", "unclear", "no_speech", "language_uncertain", "target_needed"]),
  transcript: z.string(),
  sourceLanguage: z.string(),
  confidence: z.number(),
  targetLanguage: z.string(),
  translation: z.string(),
  uncertaintyReason: z.string(),
  topic: z.enum(["general", "medical", "legal", "emergency", "financial", "contract"]),
});
type Result = z.infer<typeof Result>;

const MIN_CONFIDENCE = 0.6;

export const AUTO = "auto";
export type Direction = { speaker: Side; source: string; target: string | null };

/**
 * Decides who spoke and which way to translate. Code does this, not the model, so that a translation can never go in the wrong
 * direction unnoticed. Null means the language is not clear enough. A null target means the "auto" person has no known language yet.
 */
export function resolveDirection(detected: string | undefined, confidence: number, s: Settings): Direction | null {
  const auto: Side | null = s.a === AUTO ? "A" : s.b === AUTO ? "B" : null;
  const of = (side: Side) => (side === "A" ? s.a : s.b);
  const other = (side: Side): Side => (side === "A" ? "B" : "A");
  const spoken = (side: Side, source = of(side)): Direction => ({
    speaker: side, source, target: auto === other(side) ? s.known : of(other(side)),
  });
  // Everyday Hindi and Urdu sound alike, so speech engines mix them up.
  const close = (x: string | null | undefined) => x === "hi" || x === "ur";

  if (!auto) {
    if (s.confirmed) return s.confirmed === s.a ? spoken("A") : s.confirmed === s.b ? spoken("B") : null;
    if (close(detected)) {
      if (close(s.a) && close(s.b)) return spoken(s.pressedBy ?? (detected === s.a ? "A" : "B"));
      if (close(s.a)) return spoken("A");
      if (close(s.b)) return spoken("B");
    }
    const side = detected === s.a ? "A" : detected === s.b ? "B" : null;
    return side && (confidence >= MIN_CONFIDENCE || side === s.pressedBy) ? spoken(side) : null;
  }

  const fixed = other(auto);
  if (s.confirmed) return s.confirmed === of(fixed) ? spoken(fixed) : spoken(auto, s.confirmed);
  if (!detected) return null;
  if (close(detected) && close(of(fixed))) {
    const theirs = detected !== of(fixed) ? detected : close(s.known) ? s.known : null;
    return theirs && s.pressedBy === auto ? spoken(auto, theirs) : spoken(fixed);
  }
  if (detected === of(fixed)) return confidence >= MIN_CONFIDENCE || s.pressedBy === fixed ? spoken(fixed) : null;
  if (close(detected) && close(s.known)) return spoken(auto, s.known!);
  // Someone who taps the "auto" button has told us that this is not the fixed language, so less certainty is enough.
  return confidence >= (s.pressedBy === auto ? 0.45 : MIN_CONFIDENCE) && s.allowed.includes(detected) ? spoken(auto, detected) : null;
}

async function ask(models: Models, s: Settings, audio: Uint8Array | null, heard?: { text: string; language?: string }): Promise<Result> {
  const settings = JSON.stringify({
    personA: s.a, personB: s.b, autoLanguage: s.known, pressedBy: s.pressedBy, confirmedSource: s.confirmed,
    engineGuess: heard?.language ?? null, ...(heard ? { transcript: heard.text } : {}),
  });
  try {
    return await withBackups(models, async (model) => {
      const { output } = await generateText({
      model,
      instructions: CONVERSATION_PROMPT + (audio ? CONVERSATION_LISTENING_NOTE : "\n\nThe settings include the transcript. Copy it into transcript unchanged."),
      messages: [{
        role: "user",
        content: [
          { type: "text", text: settings },
          ...(audio ? [{ type: "file" as const, data: audio, mediaType: `audio/${audioKind(audio) ?? "wav"}` }] : []),
        ],
      }],
      output: Output.object({ schema: Result }),
      maxOutputTokens: 4_000,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const way = resolveDirection(normalizeLanguage(output.sourceLanguage), output.confidence, s);
      const said = normalizeLanguage(output.targetLanguage);
      if (output.status === "ok" && way?.target && ((said && said !== way.target) || !inScriptOf(output.translation, way.target) || hasForeignLetters(output.translation, way.target))) {
        throw new BadReply("wrong language or mixed scripts");
      }
      return output;
    });
  } catch (error) {
    throw providerError("llm_failed", error);
  }
}

const HAS_WORDS = /[\p{L}\p{N}]/u;

export async function interpret(models: Models, audio: Uint8Array, s: Settings): Promise<ConversationTurn> {
  const none: ConversationTurn = {
    status: "no_speech", sourceLanguage: null, targetLanguage: null, speaker: null, transcript: "", translation: "",
    confidence: null, uncertaintyReason: null, topic: "general", promptVersion: CONVERSATION_PROMPT_VERSION, demo: false,
  };
  let r: Result;
  if (models.stt) {
    const heard = await speechToText(models.stt, audio);
    if (!HAS_WORDS.test(heard.text)) return none;
    r = { ...(await ask(models, s, null, heard)), transcript: heard.text };
  } else {
    r = await ask(models, s, audio);
  }

  // The model named the language but held back the translation. Our own rules settle the direction, so ask once more with the language fixed.
  if ((r.status === "language_uncertain" || r.status === "target_needed") && !s.confirmed) {
    const settled = resolveDirection(normalizeLanguage(r.sourceLanguage), r.confidence, s);
    if (settled?.target) {
      const heard = models.stt ? { text: r.transcript, language: settled.source } : undefined;
      const again = await ask(models, { ...s, confirmed: settled.source }, heard ? null : audio, heard);
      r = { ...again, sourceLanguage: settled.source, confidence: r.confidence, transcript: heard ? r.transcript : again.transcript };
    }
  }

  const transcript = spokenText(r.transcript);
  if (r.status === "no_speech" || !HAS_WORDS.test(transcript)) return none;
  const detected = normalizeLanguage(r.sourceLanguage);
  const base = {
    ...none, transcript, topic: r.topic, sourceLanguage: detected ?? null,
    confidence: Math.max(0, Math.min(1, r.confidence)), uncertaintyReason: r.uncertaintyReason.trim() || null,
  };
  if (r.status === "unclear") return { ...base, status: "unclear" };

  const way = resolveDirection(detected, r.confidence, s);
  if (!way) return { ...base, status: "language_uncertain" };
  const known = { ...base, speaker: way.speaker, sourceLanguage: way.source, targetLanguage: way.target };
  if (!way.target) return { ...known, status: "target_needed" };
  const translation = r.translation.trim();
  // No text means the model was not sure of the direction.
  if (r.status !== "ok" || !HAS_WORDS.test(translation)) return { ...base, status: "language_uncertain" };
  if (!inScriptOf(translation, way.target)) throw new AppError("llm_failed", 502);
  return { ...known, status: "ok", translation, uncertaintyReason: null };
}

const DEMO: Record<string, string> = {
  ur: "میں کل آپ کے دفتر آؤں گا۔", ar: "سآتي إلى مكتبك غداً.", en: "I will visit your office tomorrow.", hi: "मैं कल आपके दफ़्तर आऊँगा।",
};
/** A labelled sample. Null when there is no sample for the pair. */
export function demoTurn(s: Settings): ConversationTurn | null {
  const [a, b] = [s.a, s.b].map((c) => (c === AUTO ? (s.known ?? (s.a === "ar" || s.b === "ar" ? "ur" : "ar")) : c));
  const speaker: Side = s.confirmed ? (s.confirmed === b ? "B" : "A") : (s.pressedBy ?? "A");
  const [source, target] = speaker === "B" ? [b, a] : [a, b];
  if (!DEMO[source] || !DEMO[target]) return null;
  return {
    status: "ok", sourceLanguage: source, targetLanguage: target, speaker, transcript: DEMO[source], translation: DEMO[target],
    confidence: null, uncertaintyReason: null, topic: "general", promptVersion: CONVERSATION_PROMPT_VERSION, demo: true,
  };
}
