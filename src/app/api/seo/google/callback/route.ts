import { NextResponse, type NextRequest } from "next/server";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/admin";
import { verifyState } from "@/lib/seo/crypto";
import { exchangeCode, GBP_SCOPE, listGa4Properties, listGbpLocations, listGscSites, matchGscProperty, saveGoogleTokens } from "@/lib/seo/google";
import { domainOf } from "@/lib/seo/providers";
import { markVerifiedBySearchConsole, setIntegration } from "@/lib/seo/jobs";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const state = verifyState<{ w: string; u: string; n: string }>(url.searchParams.get("state") ?? "");
  if (!state) return NextResponse.redirect(new URL("/seo?error=" + encodeURIComponent("The Google sign-in link expired. Please try again."), url.origin));
  const back = (q: string) => {
    const res = NextResponse.redirect(new URL(`/seo/w/${state.w}/settings?${q}`, url.origin));
    res.cookies.delete({ name: "seo_oauth_nonce", path: "/api/seo/google" });
    return res;
  };
  if (request.cookies.get("seo_oauth_nonce")?.value !== state.n) return back("error=" + encodeURIComponent("Google sign-in could not be confirmed in this browser. Please try again."));
  if (url.searchParams.get("error")) return back("error=" + encodeURIComponent("Google access was not granted."));

  const supabase = await getServerClient();
  const { data: auth } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
  if (!supabase || !auth.user || auth.user.id !== state.u) return back("error=" + encodeURIComponent("Please sign in as the same user and try again."));
  const { data: ok } = await supabase.rpc("seo_can", { site: state.w, cap: "manage" });
  if (!ok) return back("error=" + encodeURIComponent("You do not have permission for that."));
  const db = getServiceClient();
  if (!db) return back("error=" + encodeURIComponent("SUPABASE_SERVICE_ROLE_KEY is not configured."));
  const { data: site } = await db.from("seo_websites").select("id, org_id, url").eq("id", state.w).single();
  if (!site) return back("error=not_found");

  try {
    const tokens = await exchangeCode(url.origin, url.searchParams.get("code") ?? "");
    await saveGoogleTokens(site.id, site.org_id, tokens);
    await setIntegration(site, "google", "connected", { account_email: tokens.email, last_error: null });
    // Pick the matching Search Console property automatically when there is one.
    const sites = await listGscSites(tokens.access_token).catch(() => []);
    const match = matchGscProperty(sites, site.url);
    await setIntegration(site, "gsc", match ? "connected" : "needs_property", { property_id: match?.siteUrl ?? null, property_label: match ? `${match.siteUrl} (${match.permissionLevel})` : null, account_email: tokens.email });
    if (match && (match.permissionLevel === "siteOwner" || match.permissionLevel === "siteFullUser")) await markVerifiedBySearchConsole(site.id);
    const props = await listGa4Properties(tokens.access_token).catch(() => []);
    await setIntegration(site, "ga4", props.length === 1 ? "connected" : "needs_property", { property_id: props.length === 1 ? props[0].property : null, property_label: props.length === 1 ? `${props[0].displayName} (${props[0].account})` : null, account_email: tokens.email });
    // Business Profile: only when the approved scope was granted. Match the location by website domain.
    if (tokens.scope.includes(GBP_SCOPE)) {
      const locs = await listGbpLocations(tokens.access_token).catch(() => []);
      const hits = locs.filter((l) => l.website && domainOf(l.website) === domainOf(site.url));
      const pick = hits.length === 1 ? hits[0] : locs.length === 1 ? locs[0] : null;
      await setIntegration(site, "gbp", pick ? "connected" : "needs_property", { property_id: pick ? `${pick.account}~${pick.name}` : null, property_label: pick ? `${pick.title}${pick.address ? ` (${pick.address})` : ""}` : null, account_email: tokens.email });
    }
    return back("saved=1&google=connected");
  } catch (err) {
    console.error("[seo] google callback", err instanceof Error ? err.message : err);
    await setIntegration(site, "google", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
    return back("error=" + encodeURIComponent("Google connection failed. Please try again."));
  }
}
