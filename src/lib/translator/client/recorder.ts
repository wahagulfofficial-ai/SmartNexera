import { MAX_SECONDS, MIN_SECONDS } from "@/lib/translator/limits";
import type { ErrorCode } from "@/lib/translator/types";

const FORMATS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
/** Below this the microphone picked up nothing louder than room hiss, so there is nothing worth sending. */
const SILENCE = 0.006;

export class RecorderError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

type Events = { onLevel: (level: number, seconds: number) => void; onLimit: () => void };

/** Records one message. The microphone is opened by start() and always released by stop() or cancel(). */
export class AudioRecorder {
  private stream?: MediaStream;
  private media?: MediaRecorder;
  private context?: AudioContext;
  private chunks: Blob[] = [];
  private frame = 0;
  private startedAt = 0;
  private peak = 0;
  private metered = false;

  async start({ onLevel, onLimit }: Events) {
    if (!window.isSecureContext) throw new RecorderError("insecure");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new RecorderError("mic_unsupported");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (e) {
      const name = (e as Error).name;
      throw new RecorderError(
        name === "NotAllowedError" || name === "SecurityError" ? "mic_denied"
          : name === "NotFoundError" || name === "OverconstrainedError" ? "mic_missing" : "mic_busy",
      );
    }
    try {
      const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
      this.media = new MediaRecorder(this.stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 48_000 });
      this.media.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
      this.media.start();
    } catch {
      this.release();
      throw new RecorderError("mic_unsupported");
    }
    this.startedAt = performance.now();
    this.meter(onLevel, onLimit);
  }

  private meter(onLevel: Events["onLevel"], onLimit: Events["onLimit"]) {
    let analyser: AnalyserNode | undefined;
    try {
      this.context = new AudioContext();
      void this.context.resume();
      analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      this.context.createMediaStreamSource(this.stream!).connect(analyser);
    } catch {
      /* The level display is optional; recording continues without it. */
    }
    const samples = new Float32Array(1024);
    const tick = () => {
      let rms = 0;
      if (analyser && this.context?.state === "running") {
        analyser.getFloatTimeDomainData(samples);
        for (const s of samples) rms += s * s;
        rms = Math.sqrt(rms / samples.length);
        this.metered = true;
        this.peak = Math.max(this.peak, rms);
      }
      const seconds = (performance.now() - this.startedAt) / 1000;
      onLevel(Math.min(1, rms * 6), seconds);
      if (seconds >= MAX_SECONDS) return onLimit();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  async stop(): Promise<Blob> {
    const media = this.media;
    const seconds = (performance.now() - this.startedAt) / 1000;
    if (media && media.state !== "inactive") {
      await new Promise<void>((done) => {
        media.onstop = () => done();
        media.stop();
      });
    }
    this.release();
    if (seconds < MIN_SECONDS) throw new RecorderError("too_short");
    if (!this.chunks.length || (this.metered && this.peak < SILENCE)) throw new RecorderError("no_speech");
    return new Blob(this.chunks, { type: this.chunks[0].type || media?.mimeType });
  }

  cancel() {
    if (this.media && this.media.state !== "inactive") this.media.stop();
    this.release();
  }

  private release() {
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }
}
