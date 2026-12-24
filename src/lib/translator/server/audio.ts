import { AppError } from "./errors";
import { MAX_AUDIO_BYTES } from "@/lib/translator/limits";

/** Checks the file's own signature. The browser's content type can be wrong or forged. */
export function audioKind(b: Uint8Array): "webm" | "mp4" | "ogg" | "wav" | "mp3" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (ascii(4, 8) === "ftyp") return "mp4";
  if (ascii(0, 4) === "OggS") return "ogg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "wav";
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}

/** Reads the recording into memory only. Nothing is written to disk or a database. */
export async function readAudio(req: Request): Promise<Uint8Array> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_AUDIO_BYTES) throw new AppError("too_long", 413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_AUDIO_BYTES) {
      await reader.cancel();
      throw new AppError("too_long", 413);
    }
    chunks.push(value);
  }
  const audio = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    audio.set(c, at);
    at += c.length;
  }
  if (!audioKind(audio)) throw new AppError("bad_audio", 415);
  return audio;
}
