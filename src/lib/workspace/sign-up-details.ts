import type { SupabaseClient } from "@supabase/supabase-js";

/** What the sign-up form collects next to email and password. Kept in the auth user's metadata until there is a session. */
export type SignUpDetails = {
  username: string;
  mobile: string;
  country: string;
  company: string;
  job_role: string;
  department: string;
};

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,29}$/;

/**
 * Copies the details from the sign-up metadata into the user's profile.
 * Runs on first sign-in (straight after sign-up, or from the confirmation
 * link). A username taken in the meantime is left empty: the user can pick
 * another one on the Account page.
 */
export async function saveSignUpDetails(supabase: SupabaseClient): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const meta = data.user?.user_metadata as Partial<SignUpDetails> | undefined;
  if (!data.user || !meta?.username) return;
  const { data: existing } = await supabase.from("user_profiles").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (existing) return;
  const rest = { p_mobile: meta.mobile ?? "", p_country: meta.country ?? "", p_company: meta.company ?? "", p_job_title: "" };
  const { error } = await supabase.rpc("save_my_details", { p_username: meta.username, ...rest });
  if (error) await supabase.rpc("save_my_details", rest);
}
