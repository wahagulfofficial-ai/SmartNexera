import "server-only";
import { cache } from "react";
import { getServerClient } from "@/lib/supabase/server";
import type { Hours } from "./time";

export type PublicPage = {
  name: string; country: string | null; timeZone: string; whatsapp: string | null; introEn: string | null; introAr: string | null;
  services: { id: string; en: string; ar: string | null }[]; hours: Hours[];
};

/** What visitors may see of a salon, or null when its page is off or does not exist. */
export const getPublicPage = cache(async (slug: string): Promise<PublicPage | null> => {
  const supabase = await getServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("fd_public_page", { p_slug: slug });
  if (error) throw new Error(`booking page failed: ${error.message}`);
  return data as PublicPage | null;
});
