import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runAutomation } from "@/lib/seo/automation";

export const maxDuration = 300;

/** Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET". */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const r = await runAutomation(new Date(), 270_000);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    console.error("[seo-cron]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
