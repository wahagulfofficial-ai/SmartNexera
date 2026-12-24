"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, postConverse } from "@/lib/translator/client/api";
import { VoicePlayer, type PlayState } from "@/lib/translator/client/player";
import { AudioRecorder, RecorderError } from "@/lib/translator/client/recorder";
import { toWav } from "@/lib/translator/client/wav";
import { languageName, OWN_NAMES, textDirection } from "@/lib/translator/languages";
import type { Side } from "@/lib/translator/server/conversation";
import type { ErrorCode } from "@/lib/translator/types";
import { Chat, Check, Copy, Down, Mic, Pause, Play, Share, Stop, Trash } from "./icons";
import { getTalkStrings, type TalkStrings } from "./strings";
import type { Locale } from "@/lib/i18n/config";
import "./talk.css";

type Language = { code: string; tried: boolean };
type Turn = { id: string; speaker: Side; source: string; target: string; transcript: string; translation: string; topic: string; demo: boolean };
type Phase = "idle" | "opening" | "recording" | "working";
type Last = { audio: Blob; pressed: Side; turnId?: string };

const CONSENT = "talk-consent-v1";
const PAIR = "talk-pair";
const FINAL: ErrorCode[] = ["bad_audio", "too_long", "unsupported_language", "no_speech", "unclear"];
/** One person may be set to this instead of a language. */
const AUTO = "auto";
const GREETINGS: Record<string, string> = {
  ur: "اپنا بٹن دبائیں اور بولیں", ar: "اضغط على زرّك وتحدّث", en: "Tap your button and speak", hi: "अपना बटन दबाएँ और बोलें",
  bn: "আপনার বোতাম চেপে কথা বলুন", fa: "دکمه خود را بزنید و صحبت کنید", tr: "Düğmenize dokunun ve konuşun", fr: "Touchez votre bouton et parlez",
  de: "Tippen Sie auf Ihre Taste und sprechen Sie", es: "Toque su botón y hable", pt: "Toque no seu botão e fale", ru: "Нажмите свою кнопку и говорите",
  zh: "点击您的按钮并说话", ja: "ボタンを押して話してください", ko: "버튼을 누르고 말씀하세요", id: "Ketuk tombol Anda dan bicaralah",
  tl: "Pindutin ang iyong button at magsalita", sw: "Gusa kitufe chako na uzungumze", [AUTO]: "Speak any language",
};
const TEXT = { A: "text-blue-700", B: "text-teal-700" };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const store = {
  get(key: string) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* Storage can be blocked. Nothing here depends on it. */ }
  },
};

/** Words in their own script and direction. Urdu gets Nastaliq. */
function Words({ text, code, className = "" }: { text: string; code: string; className?: string }) {
  const dir = textDirection(text, code);
  return <p lang={code} dir={dir} className={`${dir === "rtl" ? "text-right" : "text-left"} ${code === "ur" ? "talk-urdu" : "leading-snug"} ${className}`}>{text}</p>;
}

export function Talk({ locale, mode, languages, feedbackNumber }: {
  locale: Locale; mode: "live" | "free" | "demo"; languages: Language[]; feedbackNumber: string;
}) {
  const t = getTalkStrings(locale);
  const nameOf = (code: string) => languageName(code, locale);
  const [pair, setPair] = useState<Record<Side, string>>({ A: languages[0].code, B: languages[1].code });
  /** The language the "auto" person spoke last. */
  const [known, setKnown] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [speaker, setSpeaker] = useState<Side>("A");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [question, setQuestion] = useState<{ kind: "source" | "target"; heard: string | null } | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [playing, setPlaying] = useState<PlayState>({ id: null, status: "idle" });

  const recorder = useRef<{ rec: AudioRecorder; side: Side } | null>(null);
  const player = useRef<VoicePlayer | null>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  useEffect(() => {
    player.current = new VoicePlayer(setPlaying, true);
    // Saved choices exist only in the browser, so they are read after the first render to match the server's HTML.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (store.get(CONSENT)) setAgreed(true);
    const [a, b] = (store.get(PAIR) ?? "").split("-");
    const valid = (c?: string) => c === AUTO || languages.some((l) => l.code === c);
    if (valid(a) && valid(b) && a !== b) setPair({ A: a, B: b });
    return () => {
      recorder.current?.rec.cancel();
      player.current?.clear();
    };
  }, [languages]);

  useEffect(() => {
    if (turns.length || error || question) list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, error, question]);

  const speak = useCallback(async (t: Turn) => {
    if (!(await player.current!.play(t.id, t.translation, t.target))) setError("tts_failed");
  }, []);

  /** Sends the latest recording. `source` is the language a person confirmed by hand. */
  const translate = useCallback(async (message: Last, source?: string, chosen?: string) => {
    setLast(message);
    setError(null);
    setQuestion(null);
    setPhase("working");
    try {
      const r = await postConverse(message.audio, pair.A, pair.B, message.pressed, { source, known: chosen ?? known });
      if (r.status === "ok" && r.speaker && r.sourceLanguage && r.targetLanguage && r.translation) {
        const turn: Turn = {
          id: `t${++count.current}`, speaker: r.speaker, source: r.sourceLanguage, target: r.targetLanguage,
          transcript: r.transcript, translation: r.translation, topic: r.topic, demo: r.demo,
        };
        const auto: Side | null = pair.A === AUTO ? "A" : pair.B === AUTO ? "B" : null;
        if (auto) setKnown(auto === r.speaker ? r.sourceLanguage : r.targetLanguage);
        setTurns((all) => [...all.filter((t) => t.id !== message.turnId), turn]);
        setLast({ ...message, turnId: turn.id });
        void speak(turn);
      } else if (r.status === "language_uncertain" && !source) {
        setQuestion({ kind: "source", heard: r.sourceLanguage });
      } else if (r.status === "target_needed") {
        setQuestion({ kind: "target", heard: r.sourceLanguage });
      } else {
        setLast(null);
        setError(r.status === "no_speech" ? "no_speech" : "unclear");
      }
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : "network";
      if (FINAL.includes(code)) setLast(null);
      setError(code);
    }
    setPhase("idle");
  }, [pair, known, speak]);

  const finish = useCallback(async () => {
    const active = recorder.current;
    if (!active) return;
    recorder.current = null;
    setPhase("working");
    try {
      await translate({ audio: await toWav(await active.rec.stop()), pressed: active.side });
    } catch (e) {
      setError(e instanceof RecorderError ? e.code : "bad_audio");
      setPhase("idle");
    }
  }, [translate]);

  // Leaving the page ends the recording and throws it away.
  useEffect(() => {
    const hidden = () => {
      if (!document.hidden || !recorder.current) return;
      recorder.current.rec.cancel();
      recorder.current = null;
      setPhase("idle");
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);

  async function tapMic(side: Side) {
    if (phase === "recording") {
      player.current!.unlock();
      return void finish();
    }
    if (phase !== "idle") return;
    player.current!.stop(); // The microphone must never hear our own voice.
    player.current!.unlock();
    setError(null);
    setQuestion(null);
    setLast(null);
    setSpeaker(side);
    setSeconds(0);
    setPhase("opening");
    const rec = new AudioRecorder();
    try {
      await rec.start({
        onLevel: (level, s) => {
          if (ring.current) ring.current.style.transform = `scale(${1 + level * 0.45})`;
          setSeconds((old) => (Math.floor(old) === Math.floor(s) ? old : s));
        },
        onLimit: () => void finish(),
      });
      recorder.current = { rec, side };
      setPhase("recording");
    } catch (e) {
      setError(e instanceof RecorderError ? e.code : "mic_busy");
      setPhase("idle");
    }
  }

  /** Choosing the other person's language swaps the two. */
  function choose(side: Side, code: string) {
    const other: Side = side === "A" ? "B" : "A";
    const next = { ...pair, [side]: code, ...(pair[other] === code ? { [other]: pair[side] } : {}) } as Record<Side, string>;
    setPair(next);
    setKnown(null);
    store.set(PAIR, `${next.A}-${next.B}`);
    setLast(null);
    setQuestion(null);
  }

  function clearAll() {
    player.current!.clear();
    setTurns([]);
    setLast(null);
    setError(null);
    setQuestion(null);
  }

  const label = (s: Side) => (pair[s] === AUTO ? (known ? nameOf(known) : t.anyLanguage) : nameOf(pair[s]));
  const hasAuto = pair.A === AUTO || pair.B === AUTO;
  const outside = !hasAuto && question?.heard && question.heard !== pair.A && question.heard !== pair.B;
  const feedback = `https://wa.me/${feedbackNumber}?text=${encodeURIComponent(
    ["SmartNexera Talk feedback (web)", `Languages: ${label("A")} and ${label("B")}`, "Was the translation correct? ", "Was the voice clear? ", "Phone model: ", "Comments: "].join("\n"),
  )}`;

  return (
    <div className="talk flex h-[min(44rem,calc(100dvh-11rem))] min-h-[27rem] flex-col overflow-hidden rounded-3xl bg-[#f4f6fb] shadow-2xl shadow-black/40">
      <div className="flex items-center gap-1 px-4 pt-2">
        <span className="flex-1 font-bold">SmartNexera Talk</span>
        <a className="talk-tool" aria-label={t.feedback} target="_blank" rel="noopener noreferrer" href={feedback}><Chat /></a>
        {turns.length > 0 && <button className="talk-tool" aria-label={t.clear} onClick={clearAll} disabled={phase !== "idle"}><Trash /></button>}
      </div>
      {mode === "demo" && <p className="mx-4 rounded-xl bg-amber-100 px-3.5 py-2.5 text-sm text-amber-950"><b>{t.demoLabel}</b> {t.demoText}</p>}

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {!turns.length && !error && !question && (
          <div className="flex min-h-full flex-col items-center justify-center gap-2 py-4 text-center">
            {(["A", "B"] as const).map((s) => GREETINGS[pair[s]] && <Words key={s} text={GREETINGS[pair[s]]} code={pair[s]} className={`mt-2 text-center! text-xl font-semibold ${TEXT[s]}`} />)}
          </div>
        )}
        <ol className="space-y-3.5" aria-live="polite">
          {turns.map((turn) => (
            <Message key={turn.id} t={t} locale={locale} turn={turn} playing={playing.id === turn.id ? playing.status : "idle"} onPlay={() => { setError(null); void speak(turn); }}
              onPause={() => player.current!.pause()} onStop={() => player.current!.stop()}
              onOther={hasAuto && last?.turnId === turn.id && phase === "idle" ? (code) => { player.current!.stop(); void translate(last, code); } : undefined} languages={languages}
              onWrong={!hasAuto && last?.turnId === turn.id && phase === "idle" ? () => { player.current!.stop(); void translate(last, turn.target); } : undefined} />
          ))}
        </ol>
        {question && last && (
          <div role="alert" className="mt-3.5 rounded-2xl bg-blue-50 p-4">
            <p className="font-bold">
              {question.kind === "target" ? t.targetQuestion : outside ? t.soundedLike(nameOf(question.heard!)) : t.sourceQuestion}
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              {question.kind === "target" ? t.targetHelp
                : outside ? t.outsideHelp(label("A"), label("B")) : t.sourceHelp}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {hasAuto ? (
                <select defaultValue="" aria-label={t.chooseLanguage} className="h-11 rounded-full border border-slate-400 bg-white px-4 text-base font-semibold"
                  onChange={(e) => {
                    const code = e.target.value;
                    if (question.kind === "target") {
                      setKnown(code);
                      void translate(last, undefined, code);
                    } else void translate(last, code);
                  }}>
                  <option value="" disabled>{t.chooseLanguage}</option>
                  <LanguageOptions t={t} locale={locale} languages={question.kind === "target" ? languages.filter((l) => l.code !== pair.A && l.code !== pair.B) : languages} />
                </select>
              ) : (["A", "B"] as const).map((s) => (
                // eslint-disable-next-line react-hooks/refs -- read on click, not during render
                <button key={s} onClick={() => void translate(last, pair[s])} className={`h-11 rounded-full px-5 font-semibold text-white ${s === "A" ? "bg-blue-600" : "bg-teal-700"}`}>{nameOf(pair[s])}</button>
              ))}
              <button onClick={() => { setQuestion(null); setLast(null); }} className="h-11 px-4 font-semibold text-slate-600">{t.skip}</button>
            </div>
          </div>
        )}
        {error && (
          <div role="alert" className="mt-3.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-950">
            <p className="font-semibold">{t.errors[error][0]}</p>
            <p className="mt-0.5 text-sm">{t.errors[error][1]}</p>
            {last && error !== "tts_failed" && <button onClick={() => void translate(last)} className="mt-3 h-11 rounded-full bg-rose-900 px-5 text-sm font-semibold text-white">{t.sendAgain}</button>}
          </div>
        )}
      </div>

      <div className="flex flex-col items-center rounded-t-3xl bg-white px-4 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgb(11_16_32/0.07)]">
        {!agreed ? (
          <Notice t={t} mode={mode} onAgree={() => { setAgreed(true); store.set(CONSENT, new Date().toISOString()); }} />
        ) : (
          <>
            <p role="status" className={`text-[15px] font-semibold tabular-nums ${phase === "recording" ? "text-rose-700" : ""}`}>
              {phase === "recording" ? t.recording(clock(seconds)) : t.phase[phase]}
            </p>
            <div className="mt-3 grid w-full grid-cols-2">
              {(["A", "B"] as const).map((s) => {
                const active = speaker === s && phase !== "idle";
                return (
                  <div key={s} className="flex flex-col items-center gap-2">
                    <button onClick={() => void tapMic(s)} disabled={phase !== "idle" && !(active && phase === "recording")} data-phase={active ? phase : "idle"}
                      className={`talk-mic ${s === "B" ? "b" : ""}`} aria-label={active && phase === "recording" ? t.finish : t.speak(label(s))}>
                      {active && phase === "recording" && <span ref={ring} className="talk-ring" />}
                      <span className="relative">{active && phase === "recording" ? <Stop size={32} /> : active ? <span className="talk-spinner" /> : <Mic />}</span>
                    </button>
                    <label className={`relative flex min-h-11 items-center gap-1.5 px-3 font-bold ${TEXT[s]}`}>
                      {pair[s] === AUTO ? (
                        <span className="text-center leading-tight">{known ? <>{OWN_NAMES[known]}<br /></> : null}<span className={known ? "text-xs font-medium" : ""}>{t.auto}</span></span>
                      ) : <span lang={pair[s]} className={pair[s] === "ur" ? "talk-urdu leading-[2]!" : ""}>{OWN_NAMES[pair[s]] ?? nameOf(pair[s])}</span>}
                      <Down />
                      <select value={pair[s]} disabled={phase !== "idle"} onChange={(e) => choose(s, e.target.value)}
                        aria-label={t.personLanguage(s === "A" ? 1 : 2)} className="absolute inset-0 w-full cursor-pointer text-base opacity-0">
                        <option value={AUTO}>{t.autoOption}</option>
                        <LanguageOptions t={t} locale={locale} languages={languages} />
                      </select>
                    </label>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Languages nobody has checked yet are listed apart, so that people know to be careful. */
function LanguageOptions({ t, locale, languages }: { t: TalkStrings; locale: Locale; languages: Language[] }) {
  const option = ({ code }: Language) => {
    const name = languageName(code, locale);
    return <option key={code} value={code}>{name === OWN_NAMES[code] ? name : `${name} (${OWN_NAMES[code]})`}</option>;
  };
  return (
    <>
      {languages.filter((l) => l.tried).map(option)}
      <optgroup label={t.newLanguages}>{languages.filter((l) => !l.tried).map(option)}</optgroup>
    </>
  );
}

function Message({ t, locale, turn, languages, playing, onPlay, onPause, onStop, onWrong, onOther }: {
  t: TalkStrings; locale: Locale; turn: Turn; languages: Language[]; onOther?: (code: string) => void; playing: PlayState["status"]; onPlay: () => void; onPause: () => void; onStop: () => void; onWrong?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(turn.translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt(t.copyPrompt, turn.translation);
    }
  }
  const share = () => (navigator.share ? navigator.share({ text: turn.translation }).catch(() => {}) : copy());
  return (
    <li className={`rounded-3xl bg-white px-4.5 pt-3.5 pb-1.5 shadow-[0_2px_16px_rgb(11_16_32/0.07)] ${turn.speaker === "A" ? "me-7" : "ms-7"}`}>
      <p className={`text-[13px] font-semibold ${TEXT[turn.speaker]}`}>{t.direction(languageName(turn.source, locale), languageName(turn.target, locale))}{turn.demo && ` ${t.sample}`}</p>
      <Words text={turn.transcript} code={turn.source} className="mt-1 text-[15px] text-slate-600" />
      <Words text={turn.translation} code={turn.target} className="mt-1.5 text-2xl font-semibold" />
      {t.warnings[turn.topic] && <p className="mt-2 text-[13px] text-orange-900">{t.warnings[turn.topic]}</p>}
      <div className={`-ms-3 flex items-center ${TEXT[turn.speaker]}`}>
        <button className="talk-tool" style={{ color: "inherit" }} disabled={playing === "loading"} onClick={playing === "playing" ? onPause : onPlay}
          aria-label={t.play[playing]}>
          {playing === "loading" ? <span className="talk-spinner small" /> : playing === "playing" ? <Pause /> : <Play />}
        </button>
        {(playing === "playing" || playing === "paused") && <button className="talk-tool" style={{ color: "inherit" }} aria-label={t.stop} onClick={onStop}><Stop /></button>}
        <button className="talk-tool" aria-label={copied ? t.copied : t.copy} onClick={() => void copy()}>{copied ? <Check /> : <Copy />}</button>
        <button className="talk-tool" aria-label={t.share} onClick={() => void share()}><Share /></button>
        {onOther && (
          <label className="relative ms-auto flex h-11 items-center px-2 text-[13px] font-semibold text-slate-600">
            {t.fix}
            <select value="" onChange={(e) => onOther(e.target.value)} aria-label={t.fixLabel} className="absolute inset-0 w-full text-base opacity-0">
              <option value="" disabled>{t.itWasOption}</option>
              <LanguageOptions t={t} locale={locale} languages={languages} />
            </select>
          </label>
        )}
        {onWrong && <button onClick={onWrong} className="ms-auto h-11 px-2 text-[13px] font-semibold text-slate-600">{t.itWas(languageName(turn.target, locale))}</button>}
      </div>
    </li>
  );
}

function Notice({ t, mode, onAgree }: { t: TalkStrings; mode: "live" | "free" | "demo"; onAgree: () => void }) {
  return (
    <section aria-labelledby="notice" className="w-full max-w-md pb-1">
      <h2 id="notice" className="text-lg font-bold">{t.notice.title}</h2>
      <ul className="mt-1.5 list-disc space-y-1 ps-5 text-[15px] text-slate-700">
        {[...(mode === "live" ? t.notice.live : t.notice.free), ...t.notice.all].map((line) => <li key={line}>{line}</li>)}
      </ul>
      <button onClick={onAgree} className="mt-3 h-12 w-full rounded-xl bg-blue-600 font-semibold text-white">{t.notice.agree}</button>
    </section>
  );
}
