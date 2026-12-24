"use client";

import { useEffect } from "react";
import { parseRecoveryHash } from "@/lib/workspace/recovery";

/**
 * Supabase sends people to the site's home page when the reset page is not in
 * its list of allowed addresses. The sign-in details are still in the URL hash,
 * so this passes them on to the page where the new password is set.
 */
export function RecoveryRedirect({ locale }: { locale: string }) {
  useEffect(() => {
    const target = `/${locale}/reset-password`;
    const { pathname, hash } = window.location;
    if (pathname !== target && parseRecoveryHash(hash).kind !== "none") window.location.replace(target + hash);
  }, [locale]);
  return null;
}
