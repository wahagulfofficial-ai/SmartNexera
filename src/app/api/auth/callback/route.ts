import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getServerClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/workspace/safe-next";
import { saveSignUpDetails } from "@/lib/workspace/sign-up-details";

/**
 * Email verification, magic links and password reset land here.
 * Supports the PKCE "code" flow and the "token_hash" template flow.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const locale = request.cookies.get("NEXT_LOCALE")?.value === "ar" ? "ar" : "en";
  const fail = NextResponse.redirect(new URL(`/${locale}/sign-in?error=link`, url.origin));

  const supabase = await getServerClient();
  if (!supabase) return fail;

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail;
  } else {
    return fail;
  }
  await saveSignUpDetails(supabase);
  return NextResponse.redirect(new URL(next, url.origin));
}
