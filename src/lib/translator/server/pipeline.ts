import "server-only";
import { APICallError, generateSpeech, type LanguageModel, NoTranscriptGeneratedError, RetryError, transcribe } from "ai";
import { normalizeLanguage } from "@/lib/translator/languages";
import { providerError } from "./errors";
import type { Models } from "./providers";

export const TIMEOUT_MS = 18_000;

/** A reply that is not usable as a translation. Another model may do better. */
export class BadReply extends Error {}

/** Runs `call` on the main model, then on each backup while the failure is one that another model may not have. */
export const withBackups = <T>(models: Models, call: (model: LanguageModel) => Promise<T>) =>
  firstWorking([models.llm, ...(models.backups ?? [])], call);

async function firstWorking<M, T>(queue: M[], call: (model: M) => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await call(queue.shift()!);
    } catch (error) {
      const inner = RetryError.isInstance(error) ? error.lastError : error;
      const status = APICallError.isInstance(inner) ? (inner.statusCode ?? 0) : 0;
      if (!queue.length || !(error instanceof BadReply || status >= 500 || status === 429 || status === 404)) throw error;
      console.warn(JSON.stringify({ event: "model_backup_used", status, badReply: error instanceof BadReply }));
    }
  }
}

/** Speech engines describe sounds as (music) or [laughs]. Those were not spoken. */
export const spokenText = (text: string) =>
  text.replace(/\[[^\]]*\]|\([^)\d]*\)/g, " ").replace(/\s+/g, " ").trim();

export async function speechToText(model: NonNullable<Models["stt"]>, audio: Uint8Array) {
  try {
    const result = await transcribe({
      model,
      audio,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      // No language is passed: the engine must detect it from the voice.
      providerOptions: { elevenlabs: { tagAudioEvents: false, diarize: false } },
    });
    return { text: spokenText(result.text), language: normalizeLanguage(result.language) };
  } catch (error) {
    if (NoTranscriptGeneratedError.isInstance(error)) return { text: "", language: undefined };
    throw providerError("stt_failed", error);
  }
}

export async function speakAloud(models: Models, text: string, language = "ur") {
  try {
    const { audio } = await firstWorking([models.tts, ...(models.ttsBackups ?? [])], (model) => generateSpeech({
      model,
      // Eleven v3 and v4 act out [bracketed] words instead of reading them.
      text: text.replace(/[[\]]/g, " "),
      voice: models.voice,
      language,
      outputFormat: models.speechFormat,
      maxRetries: models.ttsBackups?.length ? 0 : 1,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    }));
    return audio;
  } catch (error) {
    throw providerError("tts_failed", error);
  }
}
