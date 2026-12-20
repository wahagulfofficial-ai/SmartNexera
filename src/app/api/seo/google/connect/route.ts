import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getServerClient } from "@/lib/supabase/server";
import { googleAuthUrl, isGoogleConfigured } from "@/lib/seo/google";
import { isEncryptionConfigured, signState } from "@/lib/seo/crypto";

/** Starts Google OAuth for one website (owner or SEO manager only). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const website = url.searchParams.get("website") ?? "";
  const back = (msg: string) => NextResponse.redirect(new URL(`/seo/w/${website}/settings?error=${encodeURIComponent(msg)}`, url.origin));
  if (!/^[0-9a-f-]{36}$/.test(website)) return NextResponse.redirect(new URL("/seo", url.origin));
  if (!isGoogleConfigured() || !isEncryptionConfigured()) return back("Google is not set up on the server yet (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, SEO_ENCRYPTION_KEY). See docs/SEO_MANAGER.md.");
  const supabase = await getServerClient();
  const { data: auth } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
  if (!supabase || !auth.user) return NextResponse.redirect(new URL("/en/sign-in?next=/seo", url.origin));
  const { data: ok } = await supabase.rpc("seo_can", { site: website, cap: "manage" });
  if (!ok) return back("Only the owner or an SEO manager can connect Google.");
  const nonce = randomBytes(16).toString("base64url");
  const state = signState({ w: website, u: auth.user.id, n: nonce, exp: Date.now() + 10 * 60 * 1000 });
  const res = NextResponse.redirect(googleAuthUrl(url.origin, state));
  res.cookies.set("seo_oauth_nonce", nonce, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/seo/google", maxAge: 600 });
  return res;
}
