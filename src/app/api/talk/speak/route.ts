import { z } from "zod";
import { TARGET_LANGUAGES } from "@/lib/translator/languages";
import { MAX_SPEAK_CHARS } from "@/lib/translator/limits";
import { AppError } from "@/lib/translator/server/errors";
import { guard, handle } from "@/lib/translator/server/guard";
import { speakAloud } from "@/lib/translator/server/pipeline";
import { getModels } from "@/lib/translator/server/providers";

export const maxDuration = 60;
const Body = z.object({ text: z.string().trim().min(1).max(MAX_SPEAK_CHARS), language: z.enum(TARGET_LANGUAGES).default("ur") });

export const POST = (req: Request) =>
  handle(async () => {
    guard(req, "speak");
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new AppError("tts_failed", 400);
    const models = getModels();
    if (!models) throw new AppError("tts_failed", 503);
    // To the listener a used-up voice limit is a missing voice. The translation itself is fine.
    const audio = await speakAloud(models, body.data.text, body.data.language).catch((e) => {
      throw e instanceof AppError && e.code === "rate_limited" ? new AppError("tts_failed", 429, e) : e;
    });
    return new Response(new Uint8Array(audio.uint8Array), {
      headers: { "Content-Type": audio.mediaType || "audio/mpeg", "Cache-Control": "no-store" },
    });
  });
