import "server-only";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { AppError } from "./errors";

const DAY = 86_400_000;

/** Accepts requests from this website only, and limits each visitor. Counts are per server instance. */
export function guard(req: Request, scope: "translate" | "speak") {
  const origin = req.headers.get("origin");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) throw new AppError("access_required", 403);
  const key = `talk-${scope}:${getClientIp(req.headers)}`;
  const minute = rateLimit(`${key}:m`, Number(process.env.TRANSLATOR_LIMIT_PER_MINUTE) || 12, 60_000);
  if (!minute.ok || !rateLimit(`${key}:d`, Number(process.env.TRANSLATOR_LIMIT_PER_DAY) || 100, DAY).ok) throw new AppError("rate_limited", 429);
}

export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) return Response.json({ error: error.code }, { status: error.status });
    console.error(JSON.stringify({ event: "translator_error", name: (error as Error)?.name }));
    return Response.json({ error: "network" }, { status: 500 });
  }
}
