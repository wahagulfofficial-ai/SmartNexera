"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { AudioRecorder, RecorderError } from "@/lib/translator/client/recorder";
import { toWav } from "@/lib/translator/client/wav";

export type VoiceLabels = {
  speak: string; stop: string; listening: string; transcribing: string; readAloud: string; stopReading: string;
  denied: string; failed: string; unavailable: string;
};

/** Records one spoken message and returns its text, so the user can check it before sending. */
export function MicButton({ labels, disabled, onText, onError }: { labels: VoiceLabels; disabled: boolean; onText: (text: string) => void; onError: (message: string | null) => void }) {
  const [state, setState] = useState<"idle" | "listening" | "working">("idle");
  const recorder = useRef<AudioRecorder | null>(null);
  useEffect(() => () => recorder.current?.cancel(), []);

  async function start() {
    onError(null);
    const r = new AudioRecorder();
    recorder.current = r;
    try {
      await r.start({ onLevel: () => {}, onLimit: () => void finish() });
      setState("listening");
    } catch (err) {
      recorder.current = null;
      onError(err instanceof RecorderError && err.code === "mic_denied" ? labels.denied : labels.failed);
    }
  }

  async function finish() {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null;
    setState("working");
    try {
      const recording = await r.stop();
      const audio = await toWav(recording).catch(() => recording);
      const res = await fetch("/api/workspace/fm/transcribe", { method: "POST", body: audio });
      const data = await res.json().catch(() => ({}));
      if (res.status === 503) onError(labels.unavailable);
      else if (!res.ok || !data.text) onError(labels.failed);
      else onText(data.text);
    } catch {
      onError(labels.failed);
    } finally {
      setState("idle");
    }
  }

  const label = state === "listening" ? labels.stop : state === "working" ? labels.transcribing : labels.speak;
  return (
    <button
      type="button"
      onClick={() => void (state === "listening" ? finish() : start())}
      disabled={state === "working" || (disabled && state === "idle")}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border disabled:opacity-50 ${
        state === "listening" ? "animate-pulse border-red-400/60 bg-red-500/20 text-red-200" : "border-white/10 text-slate-300 hover:border-cyan/40 hover:text-white"
      }`}
    >
      {state === "working" ? <Loader2 className="h-4 w-4 animate-spin" /> : state === "listening" ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
    </button>
  );
}

const never = () => () => {};

/** Reads a reply with the voice of the user's own device. Hidden where the browser has none. */
export function ReadAloud({ text, labels }: { text: string; labels: VoiceLabels }) {
  const [reading, setReading] = useState(false);
  const supported = useSyncExternalStore(never, () => "speechSynthesis" in window, () => false);
  useEffect(() => () => { if (reading) window.speechSynthesis.cancel(); }, [reading]);
  if (!supported) return null;

  function toggle() {
    window.speechSynthesis.cancel();
    if (reading) return setReading(false);
    const u = new SpeechSynthesisUtterance(text.replace(/[*#|`_]+/g, " "));
    u.lang = /[ٹڈڑںےگچپ]/.test(text) ? "ur-PK" : /[\u0600-\u06FF]/.test(text) ? "ar" : /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-GB";
    u.onend = u.onerror = () => setReading(false);
    setReading(true);
    window.speechSynthesis.speak(u);
  }

  return (
    <button type="button" onClick={toggle} className="mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-slate-400 hover:bg-white/5 hover:text-white">
      {reading ? <Square className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />} {reading ? labels.stopReading : labels.readAloud}
    </button>
  );
}
