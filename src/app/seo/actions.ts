"use server";

import { guessIntent, parseKeywordMetrics } from "@/lib/seo/keywords";
import { COMPETITOR_METRICS } from "@/lib/seo/competitors";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg, requireSeoUser, ORG_COOKIE } from "@/lib/seo/context";
import { verifyWebsite as runVerify, setIntegration, saveProviderKey, deleteProviderKey, syncProviders, importCrawlExport, syncRepoSecurity } from "@/lib/seo/jobs";
import { REPO_RE } from "@/lib/seo/repo-security";
import { PROVIDERS, type KeyProvider } from "@/lib/seo/providers";
import { isEncryptionConfigured } from "@/lib/seo/crypto";
import { TASK_KEYS } from "@/lib/seo/automation";
import { GSC_WRITE_SCOPE, googleAccessToken, hasGoogleScope, revokeGoogle, setGscSitemap } from "@/lib/seo/google";
import { domainOf } from "@/lib/seo/providers";
import { SECURITY_CHECKLIST } from "@/lib/seo/security";
import { getServiceClient } from "@/lib/supabase/admin";
import { suspiciousReason } from "@/lib/seo/backlinks";
import { fetchUrl } from "@/lib/seo/net";
import { detectFromHomepage } from "@/lib/seo/onboarding-detect";
import { rateLimit } from "@/lib/rate-limit";
import { isTaskStatus, normalizePriority, tasksFromIssues, tasksFromStrategy } from "@/lib/seo/tasks";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const list = (fd: FormData, k: string) => str(fd, k).split(/[\n,]/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
const uuid = z.string().uuid();

function code(err: { message?: string } | null | undefined) {
  const m = err?.message ?? "";
  const known = ["forbidden", "no_account", "already_member", "cannot_change_self", "invalid_role", "not_pending", "not_approved", "not_applied", "needs_person", "duplicate key", "row-level security", "website_not_verified", "invalid_assignee"];
  const hit = known.find((k) => m.includes(k));
  if (hit === "row-level security") return "You do not have permission for that.";
  if (hit === "duplicate key") return "That already exists.";
  if (hit === "no_account") return "No SmartNexera account uses that email. Ask them to sign up first, then add them.";
  return hit ? hit.replace(/_/g, " ") : "Something went wrong. Please try again.";
}

function back(path: string, params: Record<string, string>): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}`);
}

const safeBack = (fd: FormData, fallback: string) => {
  const b = str(fd, "back");
  return b.startsWith("/seo") && !b.startsWith("//") ? b.split("?")[0] : fallback;
};

/** Signed-in user who has the capability on the website (checked in the database). */
async function guard(siteId: string, cap: "view" | "analyst" | "content" | "manage") {
  if (!uuid.safeParse(siteId).success) redirect("/seo");
  const { supabase, user } = await requireSeoUser();
  const { data: ok } = await supabase.rpc("seo_can", { site: siteId, cap });
  if (!ok) redirect(`/seo?error=${encodeURIComponent("You do not have permission for that.")}`);
  return { supabase, user };
}

/* ---------------------------- Organizations ---------------------------- */

export async function createOrganization(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const name = str(fd, "name");
  if (name.length < 2) back("/seo/onboarding", { error: "Enter your organization name." });
  const { data, error } = await supabase.rpc("seo_create_organization", { p_name: name, p_full_name: str(fd, "full_name") });
  if (error) back("/seo/onboarding", { error: code(error) });
  (await cookies()).set(ORG_COOKIE, String(data), { httpOnly: true, sameSite: "lax", secure: true, path: "/seo", maxAge: 60 * 60 * 24 * 365 });
  redirect("/seo/websites/new");
}

/** Owner turns "require MFA for every member" on or off. Enabling needs the owner's own session at aal2. */
export async function setRequireMfa(fd: FormData) {
  const { supabase, org } = await requireOrg();
  if (org.role !== "owner") back("/seo/team", { error: "Only the owner can change this." });
  const on = str(fd, "require") === "1";
  if (on) {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.currentLevel !== "aal2") back("/seo/team", { error: "Turn on two-factor authentication for your own account first (Account security), then sign in with it." });
  }
  const { error } = await supabase.from("seo_organizations").update({ require_mfa: on }).eq("id", org.id);
  if (error) back("/seo/team", { error: code(error) });
  back("/seo/team", { saved: "1" });
}

export async function switchOrg(fd: FormData) {
  const id = str(fd, "org");
  if (uuid.safeParse(id).success) (await cookies()).set(ORG_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: true, path: "/seo", maxAge: 60 * 60 * 24 * 365 });
  redirect("/seo");
}

export async function addMember(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const { error } = await supabase.rpc("seo_add_member", { p_org: str(fd, "org"), p_email: str(fd, "email"), p_role: str(fd, "role"), p_full_name: str(fd, "full_name") });
  if (error) back("/seo/team", { error: code(error) });
  revalidatePath("/seo/team");
  back("/seo/team", { saved: "1" });
}

export async function updateMember(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const { error } = await supabase.rpc("seo_update_member", { p_member: str(fd, "member"), p_role: str(fd, "role"), p_status: str(fd, "status") });
  if (error) back("/seo/team", { error: code(error) });
  back("/seo/team", { saved: "1" });
}

export async function setWebsiteAccess(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const { error } = await supabase.rpc("seo_set_website_access", { p_website: str(fd, "website"), p_member: str(fd, "member"), p_grant: str(fd, "grant") === "1" });
  if (error) back("/seo/team", { error: code(error) });
  back("/seo/team", { saved: "1" });
}

/* ------------------------------ Websites ------------------------------ */

const LANG = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

function normalizeSiteUrl(raw: string) {
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const u = new URL(withProto);
  return `${u.protocol}//${u.host.toLowerCase()}${u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "")}`;
}

function websiteFields(fd: FormData) {
  let url: string;
  try {
    url = normalizeSiteUrl(str(fd, "url"));
  } catch {
    return { error: "Enter a valid website URL." } as const;
  }
  const primary = str(fd, "primary_language") || "en";
  const secondary = list(fd, "secondary_languages").filter((l) => LANG.test(l));
  if (!LANG.test(primary)) return { error: "Use a language code such as en, ar, ur or hi." } as const;
  const gbpUrl = str(fd, "gbp_profile_url").slice(0, 500) || null;
  if (gbpUrl && !/^https:\/\/\S+$/.test(gbpUrl)) return { error: "The Google Business Profile link must start with https://." } as const;
  return {
    values: {
      name: str(fd, "name").slice(0, 120) || new URL(url).hostname,
      url,
      business_name: str(fd, "business_name").slice(0, 200) || null,
      category: str(fd, "category").slice(0, 120) || null,
      industry: str(fd, "industry").slice(0, 120) || null,
      country: str(fd, "country").slice(0, 80) || null,
      target_locations: list(fd, "target_locations"),
      primary_language: primary,
      secondary_languages: secondary,
      products_services: str(fd, "products_services").slice(0, 4000) || null,
      target_customer: str(fd, "target_customer").slice(0, 2000) || null,
      target_keywords: list(fd, "target_keywords"),
      technology: str(fd, "technology").slice(0, 80) || null,
      hosting_provider: str(fd, "hosting_provider").slice(0, 120) || null,
      cms: str(fd, "cms").slice(0, 120) || null,
      contact_email: str(fd, "contact_email").slice(0, 200) || null,
      contact_phone: str(fd, "contact_phone").slice(0, 60) || null,
      address: str(fd, "address").slice(0, 500) || null,
      is_local_business: fd.get("is_local_business") === "on",
      gbp_profile_url: gbpUrl,
    },
  } as const;
}

export async function createWebsite(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const f = websiteFields(fd);
  if ("error" in f) back("/seo/websites/new", { error: f.error! });
  const { data, error } = await supabase.from("seo_websites").insert({ ...f.values, org_id: str(fd, "org") }).select("id").single();
  if (error || !data) back("/seo/websites/new", { error: code(error) });
  // Competitors entered at registration
  const comps = list(fd, "competitors").slice(0, 10).map((c) => {
    try {
      const u = normalizeSiteUrl(c);
      return { website_id: data.id, org_id: str(fd, "org"), name: new URL(u).hostname, url: u };
    } catch {
      return null;
    }
  }).filter((c): c is NonNullable<typeof c> => c !== null);
  if (comps.length) await supabase.from("seo_competitors").insert(comps);
  const kws = f.values.target_keywords.map((k) => ({ website_id: data.id, org_id: str(fd, "org"), keyword: k.slice(0, 200), source: "manual", priority: "high", language: f.values.primary_language, country: f.values.country }));
  if (kws.length) await supabase.from("seo_keywords").insert(kws);
  // Automatic technology detection from the public homepage (one polite request, SSRF-protected).
  try {
    const home = await fetchUrl(f.values.url, { maxBytes: 1_000_000, timeoutMs: 8000 });
    if (home.status === 200) {
      const d = detectFromHomepage(home.body, home.headers);
      const patch: Record<string, unknown> = {};
      if (d.technology.length) patch.detected_technology = d.technology;
      if (d.technology.length && !f.values.technology) patch.technology = d.technology[0];
      if (Object.keys(patch).length) await supabase.from("seo_websites").update(patch).eq("id", data.id);
    }
  } catch {
    // Detection is best effort; it runs again on verification and every audit.
  }
  redirect(`/seo/w/${data.id}/overview?setup=1`);
}

/** Wizard step 1: detect technology, declared language and title from the public homepage. */
export async function detectSite(url: string): Promise<{ ok: boolean; technology: string[]; language: string | null; title: string | null; error?: string }> {
  const { user } = await requireSeoUser();
  const empty = { technology: [], language: null, title: null };
  if (!rateLimit(`seo-detect:${user.id}`, 10, 60_000).ok) return { ok: false, ...empty, error: "Too many checks. Wait a minute." };
  let target: string;
  try { target = normalizeSiteUrl(url); } catch { return { ok: false, ...empty, error: "Enter a valid website URL." }; }
  try {
    const home = await fetchUrl(target, { maxBytes: 1_000_000, timeoutMs: 8000 });
    if (home.status !== 200) return { ok: false, ...empty, error: home.status ? `The homepage returned HTTP ${home.status}.` : "The website could not be reached." };
    return { ok: true, ...detectFromHomepage(home.body, home.headers) };
  } catch {
    return { ok: false, ...empty, error: "The website could not be reached." };
  }
}

/** Onboarding step 11: the owner or manager approves scheduled monitoring and automation. */
export async function approveMonitoring(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const on = str(fd, "approve") !== "0";
  const { error } = await supabase.from("seo_website_settings").update({ monitoring_approved_at: on ? new Date().toISOString() : null }).eq("website_id", id);
  if (error) back(`/seo/w/${id}/overview`, { error: code(error) });
  back(str(fd, "back") === "automation" ? `/seo/w/${id}/automation` : `/seo/w/${id}/overview`, { saved: "1" });
}

export async function updateWebsite(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const f = websiteFields(fd);
  const path = `/seo/w/${id}/settings`;
  if ("error" in f) back(path, { error: f.error! });
  const { error } = await supabase.from("seo_websites").update(f.values).eq("id", id);
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function deleteWebsite(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const { data: w } = await supabase.from("seo_websites").select("name").eq("id", id).single();
  if (!w || str(fd, "confirm") !== w.name) back(`/seo/w/${id}/settings`, { error: "Type the website name exactly to delete it." });
  await revokeGoogle(id);
  const { error } = await supabase.from("seo_websites").delete().eq("id", id);
  if (error) back(`/seo/w/${id}/settings`, { error: code(error) });
  redirect("/seo?deleted=1");
}

export async function verifyOwnership(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  const r = await runVerify(id);
  back(`/seo/w/${id}/overview`, r.ok ? { saved: "1", verified: "1" } : { error: r.detail });
}

export async function updateSettings(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const allowed = ["meta_title", "meta_description", "heading", "image_alt", "internal_links", "structured_data", "content_draft", "sitemap"];
  const values = {
    mode: str(fd, "mode") === "controlled" ? "controlled" : "recommend",
    allowed_auto_tasks: fd.getAll("allowed_auto_tasks").map(String).filter((t) => allowed.includes(t)),
    daily_enabled: fd.get("daily_enabled") === "on",
    weekly_enabled: fd.get("weekly_enabled") === "on",
    monthly_enabled: fd.get("monthly_enabled") === "on",
    weekly_day: Math.min(6, Math.max(0, Math.trunc(Number(str(fd, "weekly_day"))) || 0)),
    monthly_day: Math.min(28, Math.max(1, Math.trunc(Number(str(fd, "monthly_day"))) || 1)),
    disabled_tasks: TASK_KEYS.filter((k) => !fd.getAll("tasks").map(String).includes(k)),
    traffic_drop_pct: Math.min(90, Math.max(5, Number(str(fd, "traffic_drop_pct")) || 30)),
    notify_email: str(fd, "notify_email").includes("@") ? str(fd, "notify_email").slice(0, 200) : null,
    crawl_max_pages: Math.min(500, Math.max(1, Number(str(fd, "crawl_max_pages")) || 50)),
    crawl_delay_ms: Math.min(10000, Math.max(200, Number(str(fd, "crawl_delay_ms")) || 500)),
  };
  const { error } = await supabase.from("seo_website_settings").update(values).eq("website_id", id);
  const path = safeBack(fd, `/seo/w/${id}/automation`);
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function saveChecklist(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const values: Record<string, string> = {};
  for (const item of SECURITY_CHECKLIST) {
    const v = str(fd, item.key);
    if (["done", "partial", "not_done", "unknown"].includes(v)) values[item.key] = v;
  }
  await supabase.from("seo_website_settings").update({ security_checklist: values }).eq("website_id", id);
  back(`/seo/w/${id}/security`, { saved: "1" });
}

/* ------------------------------ Keywords ------------------------------ */

export async function addKeyword(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = safeBack(fd, `/seo/w/${id}/keywords`);
  const keywords = list(fd, "keyword");
  if (!keywords.length) back(path, { error: "Enter a keyword." });
  const intent = str(fd, "intent");
  const rows = keywords.map((k) => ({
    website_id: id, org_id: str(fd, "org"), keyword: k.slice(0, 200),
    intent: ["informational", "commercial", "navigational", "transactional"].includes(intent) ? intent : null,
    country: str(fd, "country") || null, language: str(fd, "language") || null,
    target_url: str(fd, "target_url") || null, priority: ["critical", "high", "medium", "low"].includes(str(fd, "priority")) ? str(fd, "priority") : "medium",
    cluster: str(fd, "cluster") || null, source: str(fd, "source") === "ai_suggestion" ? "ai_suggestion" : "manual", is_estimate: str(fd, "source") === "ai_suggestion",
  }));
  const { error } = await supabase.from("seo_keywords").upsert(rows, { onConflict: "website_id,keyword,country,language", ignoreDuplicates: true });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function updateKeyword(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const kw = str(fd, "keyword_id");
  if (fd.get("delete")) await supabase.from("seo_keywords").delete().eq("id", kw).eq("website_id", id);
  else {
    const p = str(fd, "priority");
    await supabase.from("seo_keywords").update({
      priority: ["critical", "high", "medium", "low"].includes(p) ? p : "medium",
      target_url: str(fd, "target_url") || null,
      cluster: str(fd, "cluster") || null,
    }).eq("id", kw).eq("website_id", id);
  }
  back(`/seo/w/${id}/keywords`, { saved: "1" });
}

/** Imports search volume and difficulty pasted from a keyword tool export, with its source named. */
export async function importKeywordMetrics(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/keywords`;
  const source = str(fd, "metrics_source").slice(0, 120);
  if (source.length < 3) back(path, { error: "Name the data source, e.g. \"Google Keyword Planner, Dec 2026\"." });
  const { rows, errors } = parseKeywordMetrics(str(fd, "rows"));
  if (!rows.length) back(path, { error: errors[0] ?? "Paste at least one row: keyword, volume, difficulty." });
  const { data: site } = await supabase.from("seo_websites").select("org_id, country, primary_language").eq("id", id).single();
  if (!site) back(path, { error: "Website not found." });
  const { data: existing } = await supabase.from("seo_keywords").select("id, keyword").eq("website_id", id).limit(5000);
  const byKw = new Map((existing ?? []).map((e) => [e.keyword.toLowerCase(), e.id]));
  const now = new Date().toISOString();
  const inserts = [];
  for (const r of rows) {
    const metrics = { search_volume: r.volume, difficulty: r.difficulty, metrics_source: source, last_updated: now };
    const match = byKw.get(r.keyword.toLowerCase());
    if (match) await supabase.from("seo_keywords").update(metrics).eq("id", match).eq("website_id", id);
    else inserts.push({ website_id: id, org_id: site.org_id, keyword: r.keyword, intent: guessIntent(r.keyword), country: site.country, language: site.primary_language, source: "import", priority: "medium", ...metrics });
  }
  if (inserts.length) {
    const { error } = await supabase.from("seo_keywords").upsert(inserts, { onConflict: "website_id,keyword,country,language", ignoreDuplicates: true });
    if (error) back(path, { error: code(error) });
  }
  back(path, { saved: "1", ...(errors.length ? { error: `${errors.length} row(s) skipped. ${errors[0]}` } : {}) });
}

/* ---------------------------- Competitors ---------------------------- */

export async function addCompetitor(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  let url: string;
  try {
    url = normalizeSiteUrl(str(fd, "url"));
  } catch {
    back(`/seo/w/${id}/competitors`, { error: "Enter a valid competitor URL." });
  }
  const { error } = await supabase.from("seo_competitors").insert({ website_id: id, org_id: str(fd, "org"), name: str(fd, "name") || new URL(url).hostname, url, notes: str(fd, "notes") || null });
  if (error) back(`/seo/w/${id}/competitors`, { error: code(error) });
  back(`/seo/w/${id}/competitors`, { saved: "1" });
}

export async function deleteCompetitor(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  await supabase.from("seo_competitors").delete().eq("id", str(fd, "competitor")).eq("website_id", id);
  back(`/seo/w/${id}/competitors`, { deleted: "1" });
}

/** Records provider metrics for a competitor (always shown as third-party estimates with their source). */
export async function updateCompetitorMetrics(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/competitors`;
  const source = str(fd, "metrics_source").slice(0, 120);
  const metrics: Record<string, number> = {};
  for (const [k] of COMPETITOR_METRICS) {
    const raw = str(fd, k).replace(/[\s,]/g, "");
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) back(path, { error: "Metrics must be positive numbers." });
    metrics[k] = Math.round(n);
  }
  if (Object.keys(metrics).length && source.length < 3) back(path, { error: "Name the source of the metrics, e.g. \"Ahrefs, Dec 2026\"." });
  await supabase.from("seo_competitors").update({
    metrics: Object.keys(metrics).length ? metrics : null,
    metrics_source: Object.keys(metrics).length ? source : null,
    metrics_updated_at: new Date().toISOString(),
  }).eq("id", str(fd, "competitor")).eq("website_id", id);
  back(path, { saved: "1" });
}

/* ------------------------------ Backlinks ------------------------------ */

export async function addBacklinks(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/backlinks`;
  // One link per line: source_url, target_url, anchor (CSV exports from Search Console, Ahrefs, etc.)
  const rows = str(fd, "links").split(/\r?\n/).slice(0, 2000).map((line) => {
    const [source, target, ...anchorParts] = line.split(/[,\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (!/^https?:\/\//i.test(source ?? "")) return null;
    const anchor = anchorParts.join(" ").slice(0, 300);
    const reason = suspiciousReason(source, anchor);
    return { website_id: id, org_id: str(fd, "org"), source_url: source.slice(0, 1000), target_url: (target && /^https?:/i.test(target) ? target : "").slice(0, 1000) || "(not provided)", anchor: anchor || null, source: str(fd, "mode") === "import" ? "import" : "manual", suspicious: Boolean(reason), suspicious_reason: reason };
  }).filter((r): r is NonNullable<typeof r> => r !== null);
  if (!rows.length) back(path, { error: "Add at least one line starting with the linking page URL (https://...)." });
  const { error } = await supabase.from("seo_backlinks").upsert(rows, { onConflict: "website_id,source_url,target_url", ignoreDuplicates: true });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function updateBacklink(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const link = str(fd, "link");
  if (fd.get("delete")) await supabase.from("seo_backlinks").delete().eq("id", link).eq("website_id", id);
  else await supabase.from("seo_backlinks").update({ status: str(fd, "status") === "lost" ? "lost" : "active", suspicious: fd.get("suspicious") === "on" }).eq("id", link).eq("website_id", id);
  back(`/seo/w/${id}/backlinks`, { saved: "1" });
}

/** Sends a link-building opportunity to Approvals as an outreach request. Nothing is sent automatically. */
export async function requestOutreach(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/backlinks`;
  const oppId = str(fd, "opportunity");
  const { data: o } = oppId ? await supabase.from("seo_link_opportunities").select("id, org_id, kind, title, target, why, approach").eq("id", oppId).eq("website_id", id).single() : { data: null };
  const title = o?.title ?? str(fd, "title");
  if (!title) back(path, { error: "Opportunity not found." });
  const { data: appr, error } = await supabase.from("seo_approvals").insert({
    website_id: id, org_id: o?.org_id ?? str(fd, "org"), title: `Outreach: ${title}`.slice(0, 300), change_type: "outreach", agent: "Off-Page SEO & Backlink Specialist",
    target_url: (o?.target ?? str(fd, "target")).slice(0, 1000) || null, after_value: (o?.approach ?? str(fd, "approach")).slice(0, 5000) || null,
    reason: (o?.why ?? str(fd, "why")).slice(0, 2000) || null, evidence: o ? `Link opportunity (${o.kind})` : "Data-driven link opportunity",
  }).select("id").single();
  if (error) back(path, { error: code(error) });
  if (o) await supabase.from("seo_link_opportunities").update({ status: "outreach_requested", approval_id: appr?.id ?? null }).eq("id", o.id);
  back(path, { saved: "1" });
}

export async function updateLinkOpportunity(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const status = str(fd, "status");
  if (["new", "won", "dismissed"].includes(status)) await supabase.from("seo_link_opportunities").update({ status }).eq("id", str(fd, "opportunity")).eq("website_id", id);
  back(`/seo/w/${id}/backlinks`, { saved: "1" });
}

/** Saves a competitor's referring domains pasted from a provider export (for link intersect). */
export async function saveCompetitorDomains(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const domains = [...new Set(str(fd, "domains").split(/[\s,;]+/).map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)))].slice(0, 5000);
  await supabase.from("seo_competitors").update({ referring_domains: domains }).eq("id", str(fd, "competitor")).eq("website_id", id);
  back(`/seo/w/${id}/backlinks`, { saved: "1" });
}

/* ------------------------------ Local SEO ------------------------------ */

export async function saveLocation(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/local`;
  const locId = str(fd, "location");
  if (fd.get("delete")) {
    await supabase.from("seo_locations").delete().eq("id", locId).eq("website_id", id);
    back(path, { deleted: "1" });
  }
  const name = str(fd, "name").slice(0, 200);
  if (!name) back(path, { error: "Give the location a name." });
  const url = (k: string, httpsOnly = false) => { const v = str(fd, k); return v && (httpsOnly ? /^https:\/\/\S+$/ : /^(https?:\/\/\S+|\/\S*)$/).test(v) ? v.slice(0, 1000) : null; };
  const values = {
    name, address: str(fd, "address").slice(0, 500) || null, city: str(fd, "city").slice(0, 120) || null, region: str(fd, "region").slice(0, 120) || null,
    country: str(fd, "country").slice(0, 80) || null, phone: str(fd, "phone").slice(0, 60) || null, service_areas: list(fd, "service_areas").slice(0, 50),
    landing_page_url: url("landing_page_url"), gbp_url: url("gbp_url", true),
  };
  const { error } = locId
    ? await supabase.from("seo_locations").update(values).eq("id", locId).eq("website_id", id)
    : await supabase.from("seo_locations").insert({ ...values, website_id: id, org_id: str(fd, "org") });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function saveCitation(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/local`;
  const citId = str(fd, "citation");
  if (fd.get("delete")) {
    await supabase.from("seo_citations").delete().eq("id", citId).eq("website_id", id);
    back(path, { deleted: "1" });
  }
  const directory = str(fd, "directory").slice(0, 200);
  if (!directory) back(path, { error: "Enter the directory name." });
  const listing = str(fd, "listing_url");
  const values = {
    directory, listing_url: /^https?:\/\/\S+$/.test(listing) ? listing.slice(0, 1000) : null, location_id: uuid.safeParse(str(fd, "location_id")).success ? str(fd, "location_id") : null,
    listed_name: str(fd, "listed_name").slice(0, 200) || null, listed_address: str(fd, "listed_address").slice(0, 500) || null, listed_phone: str(fd, "listed_phone").slice(0, 60) || null,
    status: ["listed", "not_listed", "planned"].includes(str(fd, "status")) ? str(fd, "status") : "listed", checked_at: new Date().toISOString().slice(0, 10),
  };
  const { error } = citId
    ? await supabase.from("seo_citations").update(values).eq("id", citId).eq("website_id", id)
    : await supabase.from("seo_citations").insert({ ...values, website_id: id, org_id: str(fd, "org") });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

/* ------------------------------- Content ------------------------------- */

const CONTENT_TYPES = ["service_page", "product_description", "blog_article", "industry_guide", "landing_page", "location_page", "faq", "comparison", "educational", "other"];

export async function saveContent(fd: FormData) {
  const id = str(fd, "website");
  const { supabase, user } = await guard(id, "content");
  const contentId = str(fd, "content");
  const type = CONTENT_TYPES.includes(str(fd, "content_type")) ? str(fd, "content_type") : "other";
  const status = ["draft", "in_review", "approved", "published"].includes(str(fd, "status")) ? str(fd, "status") : "draft";
  const values = { content_type: type, title: str(fd, "title").slice(0, 300) || "Untitled", target_keyword: str(fd, "target_keyword") || null, language: str(fd, "language") || "en", body: str(fd, "body").slice(0, 200_000) || null, status };
  const path = `/seo/w/${id}/content`;
  if (status === "published") {
    // Publishing major content is a high-impact change: it needs an approval request.
    const { data: canManage } = await supabase.rpc("seo_can", { site: id, cap: "manage" });
    if (!canManage) back(path, { error: "Only owners and SEO managers can mark content as published." });
  }
  if (contentId) {
    const { error } = await supabase.from("seo_content").update(values).eq("id", contentId).eq("website_id", id);
    if (error) back(path, { error: code(error) });
  } else {
    const { error } = await supabase.from("seo_content").insert({ ...values, website_id: id, org_id: str(fd, "org"), created_by: user.id });
    if (error) back(path, { error: code(error) });
  }
  back(path, { saved: "1" });
}

export async function requestPublish(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "content");
  const { data: c } = await supabase.from("seo_content").select("id, title, target_keyword, body").eq("id", str(fd, "content")).eq("website_id", id).single();
  if (!c) back(`/seo/w/${id}/content`, { error: "Draft not found." });
  const { error } = await supabase.from("seo_approvals").insert({
    website_id: id, org_id: str(fd, "org"), title: `Publish: ${c.title}`, change_type: "publish_content", agent: "Content SEO Specialist",
    after_value: (c.body ?? "").slice(0, 20000), reason: `Publish the approved draft targeting "${c.target_keyword ?? "—"}".`, evidence: `Draft ${c.id}`,
  });
  if (error) back(`/seo/w/${id}/content`, { error: code(error) });
  await supabase.from("seo_content").update({ status: "in_review" }).eq("id", c.id);
  back(`/seo/w/${id}/content`, { saved: "1" });
}

/* ------------------------------ Approvals ------------------------------ */

export async function createApproval(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "content");
  const { error } = await supabase.from("seo_approvals").insert({
    website_id: id, org_id: str(fd, "org"), title: str(fd, "title").slice(0, 300) || "Change request", change_type: str(fd, "change_type") || "other",
    target_url: str(fd, "target_url") || null, before_value: str(fd, "before_value") || null, after_value: str(fd, "after_value") || null,
    reason: str(fd, "reason") || null, evidence: str(fd, "evidence") || null, agent: str(fd, "agent") || null,
  });
  const path = safeBack(fd, `/seo/w/${id}/overview`);
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

export async function decideApproval(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const decision = str(fd, "decision");
  const path = safeBack(fd, "/seo/approvals");
  const { error } = ["approved", "rejected"].includes(decision)
    ? await supabase.rpc("seo_decide_approval", { p_id: str(fd, "approval"), p_decision: decision, p_note: str(fd, "note") })
    : await supabase.rpc("seo_mark_approval", { p_id: str(fd, "approval"), p_state: decision, p_note: str(fd, "note"), p_via: "manual" });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

/**
 * Approved sitemap change: the platform submits it to Search Console (or removes it again
 * as the rollback). Needs the Search Console write scope (GOOGLE_SITEMAP_SUBMIT=true).
 */
export async function sitemapApproval(fd: FormData) {
  const { supabase } = await requireSeoUser();
  const path = safeBack(fd, "/seo/approvals");
  const action = str(fd, "action") === "remove" ? "remove" : "submit";
  const { data: a } = await supabase.from("seo_approvals").select("id, website_id, change_type, status, applied_via, after_value").eq("id", str(fd, "approval")).maybeSingle();
  if (!a || a.change_type !== "sitemap") back(path, { error: "Approval not found." });
  const { data: ok } = await supabase.rpc("seo_can", { site: a.website_id, cap: "manage" });
  if (!ok) back(path, { error: "You do not have permission for that." });
  if (action === "submit" && a.status !== "approved") back(path, { error: "Only approved sitemap changes can be submitted." });
  if (action === "remove" && !(a.status === "applied" && a.applied_via === "search_console")) back(path, { error: "Only sitemaps submitted by the platform can be removed here." });
  const db = getServiceClient()!;
  const [{ data: w }, { data: gsc }] = await Promise.all([
    db.from("seo_websites").select("url").eq("id", a.website_id).single(),
    db.from("seo_integrations").select("property_id").eq("website_id", a.website_id).eq("provider", "gsc").maybeSingle(),
  ]);
  const url = (a.after_value ?? "").trim();
  if (!/^https?:\/\/\S+$/.test(url) || !w || domainOf(url) !== domainOf(w.url)) back(path, { error: "The approved \"after\" value must be a sitemap URL on this website." });
  if (!gsc?.property_id) back(path, { error: "Connect Search Console and choose the property first." });
  if (!(await hasGoogleScope(a.website_id, GSC_WRITE_SCOPE))) back(path, { error: "Reconnect Google to grant sitemap submission (needs GOOGLE_SITEMAP_SUBMIT=true on the server)." });
  try {
    await setGscSitemap(await googleAccessToken(a.website_id), gsc.property_id, url, action);
  } catch (err) {
    back(path, { error: err instanceof Error ? err.message.slice(0, 200) : "Search Console request failed." });
  }
  const { error } = await supabase.rpc("seo_mark_approval", { p_id: a.id, p_state: action === "submit" ? "applied" : "rolled_back", p_note: action === "submit" ? "Submitted to Google Search Console by the platform" : "Sitemap removed from Search Console", p_via: "search_console" });
  if (error) back(path, { error: code(error) });
  back(path, { saved: "1" });
}

/* -------------------------------- SEO tasks -------------------------------- */

/** Members who can work on this website: owners, plus members given access to it. */
async function siteAssignees(supabase: Awaited<ReturnType<typeof guard>>["supabase"], siteId: string) {
  const { data: site } = await supabase.from("seo_websites").select("org_id").eq("id", siteId).single();
  if (!site) return new Set<string>();
  const [{ data: members }, { data: access }] = await Promise.all([
    supabase.from("seo_members").select("id, user_id, role").eq("org_id", site.org_id).eq("status", "active"),
    supabase.from("seo_website_access").select("member_id").eq("website_id", siteId),
  ]);
  const allowed = new Set((access ?? []).map((a) => a.member_id));
  return new Set((members ?? []).filter((m) => m.role !== "client" && (m.role === "owner" || allowed.has(m.id))).map((m) => m.user_id as string));
}

const taskSchema = z.object({
  title: z.string().min(1).max(300),
  detail: z.string().max(4000).optional(),
  priority: z.string(),
  due: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  assignee: z.union([z.literal(""), z.string().uuid()]),
});

export async function createTask(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/tasks`;
  const p = taskSchema.safeParse({ title: str(fd, "title"), detail: str(fd, "detail") || undefined, priority: str(fd, "priority"), due: str(fd, "due"), assignee: str(fd, "assignee") });
  if (!p.success) back(path, { error: "Give the task a title (up to 300 characters) and a valid date." });
  if (p.data.assignee && !(await siteAssignees(supabase, id)).has(p.data.assignee)) back(path, { error: "That person cannot work on this website." });
  const { data: site } = await supabase.from("seo_websites").select("org_id").eq("id", id).single();
  const { error } = await supabase.from("seo_tasks").insert({
    website_id: id, org_id: site?.org_id, title: p.data.title, detail: p.data.detail ?? null, priority: normalizePriority(p.data.priority),
    due_date: p.data.due || null, assignee_id: p.data.assignee || null, source: "manual",
  });
  if (error) back(path, { error: code(error) });
  revalidatePath(path);
  back(path, { saved: "1" });
}

export async function updateTask(fd: FormData) {
  const id = str(fd, "website");
  const path = `/seo/w/${id}/tasks`;
  const { supabase } = await guard(id, "view");
  const task = Number(str(fd, "task"));
  const patch: Record<string, unknown> = {};
  const status = str(fd, "status");
  if (status) {
    if (!isTaskStatus(status)) back(path, { error: "Unknown status." });
    patch.status = status;
  }
  if (fd.has("assignee")) {
    const a = str(fd, "assignee");
    if (a && !(await siteAssignees(supabase, id)).has(a)) back(path, { error: "That person cannot work on this website." });
    patch.assignee_id = a || null;
  }
  if (fd.has("due")) {
    const d = str(fd, "due");
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) back(path, { error: "Invalid date." });
    patch.due_date = d || null;
  }
  if (!Object.keys(patch).length || !Number.isInteger(task)) back(path, {});
  // RLS: analysts edit any task on the website; assignees only their own task's status.
  const { data, error } = await supabase.from("seo_tasks").update(patch).eq("id", task).eq("website_id", id).select("id");
  if (error) back(path, { error: code(error) });
  if (!data?.length) back(path, { error: "You do not have permission for that." });
  revalidatePath(path);
  back(path, { saved: "1" });
}

export async function deleteTask(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  await supabase.from("seo_tasks").delete().eq("id", Number(str(fd, "task"))).eq("website_id", id);
  back(`/seo/w/${id}/tasks`, { deleted: "1" });
}

/** Adds open critical/high issues from the latest audit, or one month of the strategy, to the task list. */
export async function importTasks(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const path = `/seo/w/${id}/tasks`;
  const from = str(fd, "from");
  const { data: site } = await supabase.from("seo_websites").select("org_id").eq("id", id).single();
  const { data: existing } = await supabase.from("seo_tasks").select("title, issue_id").eq("website_id", id).limit(5000);
  let rows: ReturnType<typeof tasksFromIssues> = [];
  if (from === "issues") {
    const { data: audit } = await supabase.from("seo_audits").select("id").eq("website_id", id).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (!audit) back(path, { error: "Run an SEO audit first." });
    const { data: issues } = await supabase.from("seo_issues").select("id, title, priority, affected_count, recommendation, evidence, status").eq("website_id", id).eq("audit_id", audit.id).limit(1000);
    rows = tasksFromIssues(issues ?? [], new Set((existing ?? []).map((e) => e.issue_id).filter((x): x is number => x != null)));
  } else if (from === "strategy") {
    const month = Number(str(fd, "month"));
    const { data: st } = await supabase.from("seo_strategies").select("plan").eq("website_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!st) back(path, { error: "Generate the 90-day strategy first (Overview tab)." });
    rows = tasksFromStrategy(st.plan, month, new Set((existing ?? []).map((e) => e.title)));
  } else back(path, {});
  if (!rows.length) back(path, { error: "Nothing new to add: those items are already on the list." });
  const { error } = await supabase.from("seo_tasks").insert(rows.map((r) => ({ ...r, website_id: id, org_id: site?.org_id })));
  if (error) back(path, { error: code(error) });
  revalidatePath(path);
  back(path, { saved: "1" });
}

/* ------------------------- Issues, alerts, reports ------------------------- */

export async function updateIssue(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "analyst");
  const status = ["open", "fixed", "ignored"].includes(str(fd, "status")) ? str(fd, "status") : "open";
  await supabase.from("seo_issues").update({ status }).eq("id", Number(str(fd, "issue"))).eq("website_id", id);
  back(safeBack(fd, `/seo/w/${id}/audit`), { saved: "1" });
}

export async function updateAlert(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  const status = ["open", "resolved", "accepted"].includes(str(fd, "status")) ? str(fd, "status") : "open";
  await supabase.from("seo_security_alerts").update({ status, resolved_at: status === "open" ? null : new Date().toISOString() }).eq("id", Number(str(fd, "alert"))).eq("website_id", id);
  back(`/seo/w/${id}/security`, { saved: "1" });
}

export async function shareReport(fd: FormData) {
  const id = str(fd, "website");
  const { supabase } = await guard(id, "manage");
  await supabase.from("seo_reports").update({ shared_with_client: str(fd, "share") === "1" }).eq("id", str(fd, "report")).eq("website_id", id);
  back(`/seo/w/${id}/reports`, { saved: "1" });
}

export async function markNotificationsRead() {
  const { supabase } = await requireSeoUser();
  await supabase.from("seo_notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  redirect("/seo/notifications");
}

/* ---------------------------- Integrations ---------------------------- */

export async function selectGoogleProperty(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  const provider = str(fd, "provider");
  if (provider !== "gsc" && provider !== "ga4" && provider !== "gbp") redirect(`/seo/w/${id}/settings`);
  const [property, label] = str(fd, "property").split("|");
  const { data: w } = await (getServiceClient()!).from("seo_websites").select("id, org_id").eq("id", id).single();
  if (!w) redirect("/seo");
  await setIntegration(w, provider, property ? "connected" : "needs_property", { property_id: property || null, property_label: label || property || null, last_error: null });
  back(`/seo/w/${id}/settings`, { saved: "1" });
}

export async function disconnectGoogle(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  await revokeGoogle(id);
  const db = getServiceClient()!;
  await db.from("seo_integrations").update({ status: "not_connected", property_id: null, property_label: null, account_email: null, last_error: null }).eq("website_id", id).in("provider", ["google", "gsc", "ga4", "gbp"]);
  back(`/seo/w/${id}/settings`, { saved: "1" });
}

/* ------------------------ Optional SEO data sources ------------------------ */

const KEY_PROVIDERS: KeyProvider[] = ["bing", "ahrefs", "semrush", "moz"];

/** Stores the website's own API key (encrypted, server-side only) and tests it with one real request. */
export async function connectProvider(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  const path = `/seo/w/${id}/settings`;
  const provider = str(fd, "provider") as KeyProvider;
  if (!KEY_PROVIDERS.includes(provider)) back(path, { error: "Unknown provider." });
  if (!isEncryptionConfigured()) back(path, { error: "SEO_ENCRYPTION_KEY is not configured on the server, so API keys cannot be stored safely." });
  const key = str(fd, "api_key");
  if (key.length < 8 || key.length > 500 || /\s/.test(key)) back(path, { error: `Enter a valid ${PROVIDERS[provider].keyHint}.` });
  const option = str(fd, "option").slice(0, 300); // Bing: verified site URL; SEMrush: regional database
  if (provider === "bing" && option && !/^https?:\/\/\S+$/.test(option)) back(path, { error: "The Bing site URL must start with http:// or https://." });
  if (provider === "semrush" && option && !/^[a-z]{2,6}(-[a-z]{2,6})?$/.test(option)) back(path, { error: "The SEMrush database is a short code such as us, uk, ae or in." });
  const db = getServiceClient();
  if (!db) back(path, { error: "SUPABASE_SERVICE_ROLE_KEY is not configured." });
  const { data: w } = await db.from("seo_websites").select("id, org_id").eq("id", id).single();
  if (!w) redirect("/seo");
  await saveProviderKey(w, provider, key);
  await setIntegration(w, provider, "connected", { property_id: option || null, property_label: option ? (provider === "semrush" ? `Database: ${option}` : option) : null, last_error: null });
  const r = await syncProviders(id, provider);
  if (r.errors.length) back(path, { error: `Key saved, but the first request failed: ${r.errors[0]}`.slice(0, 300) });
  back(path, { saved: "1" });
}

export async function disconnectProvider(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  const provider = str(fd, "provider") as KeyProvider;
  if (KEY_PROVIDERS.includes(provider)) {
    await deleteProviderKey(id, provider);
    await getServiceClient()!.from("seo_integrations").update({ status: "not_connected", property_id: null, property_label: null, last_error: null }).eq("website_id", id).eq("provider", provider);
  }
  back(`/seo/w/${id}/settings`, { saved: "1" });
}

/** Screaming Frog "Internal: All" CSV export, up to 15 MB. */
export async function importScreamingFrog(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "analyst");
  const path = `/seo/w/${id}/technical`;
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) back(path, { error: "Choose the CSV file exported from Screaming Frog (Internal > All)." });
  if (file.size > 15 * 1024 * 1024) back(path, { error: "The file is larger than 15 MB. Export Internal > HTML only, or crawl fewer URLs." });
  try {
    await importCrawlExport(id, await file.text(), file.name);
  } catch (err) {
    back(path, { error: err instanceof Error ? err.message.slice(0, 200) : "Import failed." });
  }
  back(path, { saved: "1" });
}

/* ----------------------- Repository security (GitHub) ----------------------- */

/** Owner-authorized repository: a token with read access to secret scanning and Dependabot alerts. */
export async function connectRepo(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  const path = `/seo/w/${id}/security`;
  const repo = str(fd, "repo").replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
  const token = str(fd, "token");
  if (!REPO_RE.test(repo)) back(path, { error: "Enter the repository as owner/name." });
  if (!/^(github_pat_|ghp_|gho_|ghs_)[A-Za-z0-9_]{20,}$/.test(token)) back(path, { error: "Enter a GitHub token (fine-grained, read-only)." });
  if (!isEncryptionConfigured()) back(path, { error: "SEO_ENCRYPTION_KEY is not configured on the server, so the token cannot be stored safely." });
  const db = getServiceClient();
  if (!db) back(path, { error: "SUPABASE_SERVICE_ROLE_KEY is not configured." });
  const { data: w } = await db.from("seo_websites").select("id, org_id").eq("id", id).single();
  if (!w) redirect("/seo");
  await saveProviderKey(w, "github", token);
  await setIntegration(w, "github", "connected", { property_id: repo, property_label: repo, last_error: null });
  try {
    await syncRepoSecurity(id);
  } catch (err) {
    back(path, { error: `Token saved, but GitHub answered: ${err instanceof Error ? err.message : "error"}`.slice(0, 300) });
  }
  back(path, { saved: "1" });
}

export async function disconnectRepo(fd: FormData) {
  const id = str(fd, "website");
  await guard(id, "manage");
  await deleteProviderKey(id, "github");
  await getServiceClient()!.from("seo_integrations").update({ status: "not_connected", property_id: null, property_label: null, last_error: null }).eq("website_id", id).eq("provider", "github");
  back(`/seo/w/${id}/security`, { saved: "1" });
}
