import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/admin";
import { getServerClient } from "@/lib/supabase/server";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { USERNAME_PATTERN } from "@/lib/workspace/sign-up-details";

const bodySchema = z.object({ username: z.string().trim().toLowerCase().regex(USERNAME_PATTERN), password: z.string().min(1).max(200) });

/**
 * Sign in with a username. The matching email is looked up on the server and
 * never sent to the browser. A wrong username and a wrong password give the
 * same answer.
 */
export async function POST(request: Request) {
  // Browsers cannot send JSON across sites without a preflight, so another site cannot sign a visitor in here.
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) {
    return NextResponse.json({ error: "invalid" }, { status: 415 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 401 });
  const { username, password } = parsed.data;

  const byIp = rateLimit(`login:ip:${getClientIp(request.headers)}`, 20, 10 * 60 * 1000);
  const byName = rateLimit(`login:name:${username}`, 10, 10 * 60 * 1000);
  if (!byIp.ok || !byName.ok) return NextResponse.json({ error: "tooManyAttempts" }, { status: 429 });

  const service = getServiceClient();
  const supabase = await getServerClient();
  if (!service || !supabase) return NextResponse.json({ error: "notConfigured" }, { status: 503 });

  const { data: profile, error: lookupError } = await service.from("user_profiles").select("user_id").eq("username", username).maybeSingle();
  if (lookupError) {
    console.error("[auth-username] lookup failed", lookupError.message);
    return NextResponse.json({ error: "genericError" }, { status: 500 });
  }
  const email = profile ? (await service.auth.admin.getUserById(profile.user_id as string)).data.user?.email : null;
  if (!email) return NextResponse.json({ error: "invalid" }, { status: 401 });

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return NextResponse.json({ error: /confirm/i.test(error.message) ? "notVerified" : "invalid" }, { status: 401 });
  return NextResponse.json({ ok: true });
}
