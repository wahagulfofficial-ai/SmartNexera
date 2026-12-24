import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createElevenLabs } from "@ai-sdk/elevenlabs";
import { createGateway } from "@ai-sdk/gateway";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel, SpeechModel, TranscriptionModel } from "ai";

/**
 * The only file that knows which AI companies are used. To change one, return a different model here.
 * Voice output must support Urdu. ElevenLabs lists Urdu for v3 and v4, but not for Multilingual v2 or Flash v2.5.
 */
export type Models = {
  /** Null when `llm` listens to the recording itself, which takes one request instead of two. */
  stt: TranscriptionModel | null;
  llm: LanguageModel;
  /** Tried in order when `llm` is overloaded, out of quota or withdrawn. */
  backups?: LanguageModel[];
  tts: SpeechModel;
  /** Same rule as `backups`, for the voice. Each Google model has its own free limit. */
  ttsBackups?: SpeechModel[];
  voice: string;
  speechFormat: "mp3" | "wav";
};
export type ProviderMode = "direct" | "gateway" | "free" | "demo";

type Env = Record<string, string | undefined>;
const DEFAULT_VOICE = "hpp4J3VqNfWAUOO0d1Us";

export function providerMode(env: Env = process.env): ProviderMode {
  if (env.DEMO_MODE === "1") return "demo";
  if (env.ELEVENLABS_API_KEY && env.ANTHROPIC_API_KEY) return "direct";
  if (env.AI_GATEWAY_API_KEY || env.USE_VERCEL_GATEWAY === "1") return "gateway";
  if (env.GEMINI_API_KEY) return "free";
  return "demo";
}

export function getModels(env: Env = process.env): Models | null {
  const mode = providerMode(env);
  const voice = env.TTS_VOICE_ID || DEFAULT_VOICE;
  if (mode === "direct") {
    const eleven = createElevenLabs({ apiKey: env.ELEVENLABS_API_KEY });
    const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_API_KEY });
    return {
      stt: eleven.transcription(env.STT_MODEL || "scribe_v2"),
      llm: anthropic(env.LLM_MODEL || "claude-sonnet-5-6"),
      tts: eleven.speech(env.TTS_MODEL || "eleven_v4_turbo"),
      voice,
      speechFormat: "mp3",
    };
  }
  if (mode === "gateway") {
    const gateway = createGateway({
      ...(env.AI_GATEWAY_API_KEY ? { apiKey: env.AI_GATEWAY_API_KEY } : {}),
      ...(env.AI_GATEWAY_BASE_URL ? { baseURL: env.AI_GATEWAY_BASE_URL } : {}),
    });
    return {
      stt: gateway.transcriptionModel(env.STT_MODEL || "elevenlabs/scribe-v2"),
      llm: gateway(env.LLM_MODEL || "anthropic/claude-sonnet-5.6"),
      tts: gateway.speechModel(env.TTS_MODEL || "elevenlabs/eleven-v4-turbo"),
      voice,
      speechFormat: "mp3",
    };
  }
  if (mode === "free") {
    const google = createGoogle({
      apiKey: env.GEMINI_API_KEY,
      ...(env.GEMINI_BASE_URL ? { baseURL: env.GEMINI_BASE_URL } : {}),
    });
    return {
      stt: null,
      llm: google(env.GEMINI_MODEL || "gemini-3.5-flash-lite"),
      backups: ["gemini-3.1-flash-lite", "gemini-3.8-flash"].map((id) => google(id)),
      tts: google.speech(env.GEMINI_TTS_MODEL || "gemini-3.8-flash-lite-tts"),
      ttsBackups: ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview"].map((id) => google.speech(id)),
      voice: env.GEMINI_VOICE || "Kore",
      speechFormat: "wav",
    };
  }
  return null;
}
