"use client";
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export function getBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  );
}

/**
 * Asks Supabase to email a password reset link. It uses the implicit flow, because
 * the default (PKCE) link only works in the browser that asked for it, and on phones
 * the mail app usually opens links in a different one.
 */
export function requestPasswordReset(email: string, redirectTo: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "password-reset" },
  });
  return client.auth.resetPasswordForEmail(email, { redirectTo });
}
