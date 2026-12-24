import { audioKind, readAudio } from "@/lib/translator/server/audio";
import { AUTO, demoTurn, interpret, type Settings } from "@/lib/translator/server/conversation";
import { AppError } from "@/lib/translator/server/errors";
import { guard, handle } from "@/lib/translator/server/guard";
import { getModels, providerMode } from "@/lib/translator/server/providers";
import { enabledLanguages } from "@/lib/translator/server/registry";

export const maxDuration = 60;

function settings(req: Request): Settings {
  const q = new URL(req.url).searchParams;
  const codes = enabledLanguages().map((l) => l.code);
  const a = q.get("a") ?? "", b = q.get("b") ?? "";
  const ok = (c: string | null) => c !== null && codes.includes(c);
  const auto = a === AUTO || b === AUTO;
  if (a === b || !(a === AUTO || ok(a)) || !(b === AUTO || ok(b))) throw new AppError("unsupported_language", 400);
  const pressed = q.get("pressed"), confirmed = q.get("source") || null, known = (auto && q.get("known")) || null;
  if (confirmed && !(auto ? ok(confirmed) : confirmed === a || confirmed === b)) throw new AppError("unsupported_language", 400);
  if (known && (!ok(known) || known === a || known === b)) throw new AppError("unsupported_language", 400);
  return { a, b, known, pressedBy: pressed === "A" || pressed === "B" ? pressed : null, confirmed, allowed: codes };
}

export const POST = (req: Request) =>
  handle(async () => {
    guard(req, "translate");
    const s = settings(req);
    const audio = await readAudio(req);
    const models = getModels();
    const started = Date.now();
    const turn = models ? await interpret(models, audio, s) : demoTurn(s);
    if (!turn) throw new AppError("unsupported_language", 400);
    // Counts only. What was said is never logged.
    console.log(JSON.stringify({
      event: "turn", mode: providerMode(), pair: [s.a, s.b].sort().join("-"), source: turn.sourceLanguage, status: turn.status, confidence: turn.confidence,
      seconds: audioKind(audio) === "wav" ? Math.round((audio.length - 44) / 32_000) : null, ms: Date.now() - started,
    }));
    return Response.json(turn, { headers: { "Cache-Control": "no-store" } });
  });
