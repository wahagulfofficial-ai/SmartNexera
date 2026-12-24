export const ERROR_CODES = [
  "access_required", "rate_limited", "bad_audio", "too_long", "no_speech", "unclear", "stt_failed", "llm_failed", "tts_failed",
  "not_configured", "unsupported_language", "mic_denied", "mic_missing", "mic_busy", "mic_unsupported", "insecure", "offline", "network", "too_short",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
