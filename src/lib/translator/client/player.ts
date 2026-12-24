import { postSpeak } from "./api";

export type PlayState = { id: string | null; status: "idle" | "loading" | "playing" | "paused" };

// A tenth of a second of silence. Playing it during a tap lets iPhones play the translation later without another tap.
const SILENT =
  "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAAC" + "AgICA".repeat(160);

/** One audio element for the whole page, so only one translation is ever heard at a time. */
export class VoicePlayer {
  private audio = new Audio();
  private urls = new Map<string, string>();
  private state: PlayState = { id: null, status: "idle" };
  private request = 0;

  /** With `preferDevice`, the phone's own voice is tried first. It is free and quick. Otherwise it is only the fallback. */
  constructor(private onChange: (s: PlayState) => void, private preferDevice = false) {
    this.audio.onended = () => this.set({ id: null, status: "idle" });
    // Phones load their list of voices only after it is first asked for.
    globalThis.speechSynthesis?.getVoices();
  }

  private set(s: PlayState) {
    this.state = s;
    this.onChange(s);
  }

  /** Must be called directly inside a tap. */
  unlock() {
    if (this.state.status !== "idle") return;
    if (this.preferDevice && globalThis.speechSynthesis) {
      const quiet = new SpeechSynthesisUtterance(" ");
      quiet.volume = 0;
      speechSynthesis.speak(quiet);
    }
    this.audio.src = SILENT;
    void this.audio.play().catch(() => {});
  }

  /** Resolves to false when Urdu speech could not be produced at all. */
  async play(id: string, text: string, language = "ur"): Promise<boolean> {
    if (this.state.id === id && this.state.status === "paused") {
      if (this.usingBrowserVoice) speechSynthesis.resume();
      else await this.audio.play().catch(() => {});
      this.set({ id, status: "playing" });
      return true;
    }
    this.stop();
    const mine = ++this.request;
    this.set({ id, status: "loading" });
    if (this.preferDevice && !this.urls.has(id)) {
      if (await this.browserVoice(id, text, language)) return true;
      if (mine !== this.request) return true;
    }
    try {
      let url = this.urls.get(id);
      if (!url) {
        url = URL.createObjectURL(await postSpeak(text, language));
        this.urls.set(id, url);
      }
      if (mine !== this.request) return true;
      this.audio.src = url;
      await this.audio.play();
      if (mine === this.request) this.set({ id, status: "playing" });
      return true;
    } catch (e) {
      if (mine !== this.request) return true;
      if ((e as Error).name === "NotAllowedError") {
        // The browser wants a tap first. The audio is ready, so the Play button will work at once.
        this.set({ id: null, status: "idle" });
        return true;
      }
      const spoken = !this.preferDevice && (await this.browserVoice(id, text, language));
      if (!spoken && mine === this.request) this.set({ id: null, status: "idle" });
      return spoken;
    }
  }

  private usingBrowserVoice = false;
  /** Resolves once the voice has really started. Some phones accept the request and then stay silent. */
  private browserVoice(id: string, text: string, language: string): Promise<boolean> {
    const codes = language === "tl" ? ["fil", "tl"] : [language];
    const voice = globalThis.speechSynthesis?.getVoices().find((v) => codes.includes(v.lang.toLowerCase().split(/[-_]/)[0]));
    if (!voice) return Promise.resolve(false);
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    const mine = this.request;
    return new Promise((resolve) => {
      let started = false;
      const giveUp = setTimeout(() => {
        if (started) return;
        u.onstart = u.onend = u.onerror = null;
        if (mine === this.request) speechSynthesis.cancel();
        resolve(false);
      }, 1500);
      u.onstart = () => {
        started = true;
        clearTimeout(giveUp);
        if (mine === this.request) {
          this.usingBrowserVoice = true;
          this.set({ id, status: "playing" });
        }
        resolve(true);
      };
      u.onend = u.onerror = () => {
        clearTimeout(giveUp);
        if (!started) resolve(false);
        else if (mine === this.request) {
          this.usingBrowserVoice = false;
          this.set({ id: null, status: "idle" });
        }
      };
      speechSynthesis.cancel(); // Clears the silent one from unlock().
      speechSynthesis.speak(u);
      this.current = u;
    });
  }
  /** Safari drops the events of an utterance that nothing refers to. */
  private current?: SpeechSynthesisUtterance;

  pause() {
    if (this.usingBrowserVoice) speechSynthesis.pause();
    else this.audio.pause();
    this.set({ ...this.state, status: "paused" });
  }

  stop() {
    this.request++;
    this.audio.pause();
    if (this.usingBrowserVoice) speechSynthesis.cancel();
    this.usingBrowserVoice = false;
    if (this.state.status !== "idle") this.set({ id: null, status: "idle" });
  }

  clear() {
    this.stop();
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls.clear();
  }
}
