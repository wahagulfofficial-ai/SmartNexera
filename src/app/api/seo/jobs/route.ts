import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase/server";
import { getServiceClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { checkBacklinks, runPerformance, runSecurityAudit, runSeoAudit, syncGoogle, syncProviders, syncRepoSecurity } from "@/lib/seo/jobs";
import { hostOf, profileAnalysis } from "@/lib/seo/backlinks";
import { brandTerms } from "@/lib/seo/keywords";
import { competitorKeywordRows } from "@/lib/seo/competitors";
import { complianceIssues } from "@/lib/seo/guardrails";
import { aiConfigHint, analyzeCompetitor, CONTENT_TYPE_GUIDE, generateContentBrief, generateStrategy, isAiConfigured, SEO_MODEL, suggestKeywords, suggestLinkOpportunities, suggestPageChanges, websiteContext } from "@/lib/seo/ai";
import { saveReport } from "@/lib/seo/automation";

// Audits crawl politely (one page at a time with a delay) and AI drafts can take a minute or two.
export const maxDuration = 300;

const body = z.object({
  websiteId: z.string().uuid(),
  job: z.enum(["seo_audit", "security_audit", "pagespeed", "google_sync", "strategy", "content_brief", "keyword_ideas", "page_suggestions", "competitor", "report", "backlink_check", "link_opportunities", "provider_sync", "repo_security"]),
  params: z.record(z.string(), z.string().max(4000)).default({}),
});

// Capability each job needs (checked in the database with the user's session).
const CAP: Record<z.infer<typeof body>["job"], "manage" | "analyst" | "content"> = {
  seo_audit: "manage", security_audit: "manage", pagespeed: "manage", google_sync: "manage", strategy: "manage",
  content_brief: "content", keyword_ideas: "analyst", page_suggestions: "content", competitor: "analyst", report: "manage",
  backlink_check: "analyst", link_opportunities: "analyst", provider_sync: "manage", repo_security: "manage",
};
const AI_JOBS = new Set(["strategy", "content_brief", "keyword_ideas", "page_suggestions", "competitor", "link_opportunities"]);

export async function POST(request: Request) {
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 422 });
  const { websiteId, job, params } = parsed.data;
  const { data: allowed } = await supabase.rpc("seo_can", { site: websiteId, cap: CAP[job] });
  if (!allowed) return NextResponse.json({ error: "You do not have permission for that on this website." }, { status: 403 });
  if (!rateLimit(`seo-job:${auth.user.id}`, 30, 60 * 60 * 1000).ok) return NextResponse.json({ error: "Hourly limit reached. Try again later." }, { status: 429 });
  if (AI_JOBS.has(job) && !isAiConfigured()) return NextResponse.json({ error: aiConfigHint() }, { status: 503 });
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 503 });
  const { data: site } = await supabase.from("seo_websites").select("id, org_id").eq("id", websiteId).single();
  if (!site) return NextResponse.json({ error: "Website not found." }, { status: 404 });

  const log = async (status: "ok" | "failed", task: string, detail: string) => {
    await db.from("seo_automation_runs").insert({ org_id: site.org_id, website_id: websiteId, schedule: "manual", task, status, detail: detail.slice(0, 1000), finished_at: new Date().toISOString() });
  };

  try {
    let message = "Done.";
    switch (job) {
      case "seo_audit": {
        const r = await runSeoAudit(websiteId, params.trigger === "onboarding" ? "onboarding" : "manual", auth.user.id, 240_000);
        message = `Audit complete: score ${r.score}/100, ${r.pages} pages, ${r.issues} issue types.`;
        break;
      }
      case "security_audit": {
        const r = await runSecurityAudit(websiteId, "manual");
        message = `Security audit complete: score ${r.score}/100, ${r.findings} finding(s), ${r.newAlerts} new.`;
        break;
      }
      case "pagespeed":
        await runPerformance(websiteId);
        message = "PageSpeed Insights measured mobile and desktop.";
        break;
      case "google_sync": {
        const r = await syncGoogle(websiteId);
        message = !r.gsc && !r.ga4 && !r.gbp ? "Choose a Search Console or Analytics property first." : `Google data refreshed.${r.alerts.length ? " " + r.alerts.join(" ") : ""}`;
        break;
      }
      case "strategy": {
        const ctx = await websiteContext(supabase, websiteId);
        const plan = await generateStrategy(ctx);
        await db.from("seo_strategies").insert({ org_id: site.org_id, website_id: websiteId, plan, model: SEO_MODEL, created_by: auth.user.id });
        message = "90-day strategy generated.";
        break;
      }
      case "content_brief": {
        if (params.contentType && !(params.contentType in CONTENT_TYPE_GUIDE)) throw new Error("Unknown content type.");
        const ctx = await websiteContext(supabase, websiteId);
        const brief = await generateContentBrief(ctx, { contentType: params.contentType || "blog_article", topic: params.topic || "", keyword: params.keyword || "", language: params.language || ctx.website?.primary_language || "en", notes: params.notes || "" });
        const { draft_markdown, ...rest } = brief;
        const issues = complianceIssues(`${brief.title}\n${draft_markdown}`);
        if (issues.length) throw new Error(`The draft broke the content rules and was not saved (${issues.join(" ")}). Please try again.`);
        const { error } = await supabase.from("seo_content").insert({
          website_id: websiteId, org_id: site.org_id, content_type: params.contentType || "blog_article", title: brief.title, target_keyword: brief.primary_keyword,
          language: params.language || "en", brief: rest, body: draft_markdown, ai_generated: true, created_by: auth.user.id,
        });
        if (error) throw error;
        message = `Draft created: ${brief.title}`;
        break;
      }
      case "keyword_ideas": {
        const ctx = await websiteContext(supabase, websiteId);
        const ideas = await suggestKeywords(ctx, params.language || ctx.website?.primary_language || "en", params.country || ctx.website?.country || "");
        const rows = ideas.map((i) => ({
          website_id: websiteId, org_id: site.org_id, keyword: i.keyword.slice(0, 200), intent: i.intent, cluster: i.cluster.slice(0, 120),
          target_url: i.target_url === "new page" ? null : i.target_url.slice(0, 1000), priority: i.priority, source: "ai_suggestion", is_estimate: true,
          language: params.language || ctx.website?.primary_language || null, country: params.country || ctx.website?.country || null,
        }));
        const { error } = await supabase.from("seo_keywords").upsert(rows, { onConflict: "website_id,keyword,country,language", ignoreDuplicates: true });
        if (error) throw error;
        message = `${rows.length} keyword ideas added (AI suggestions, volume not measured).`;
        break;
      }
      case "page_suggestions": {
        const { data: page } = await supabase.from("seo_pages").select("url, title, meta_description, h1, word_count").eq("website_id", websiteId).eq("id", Number(params.pageId)).single();
        if (!page) throw new Error("Page not found in the latest audit.");
        const ctx = await websiteContext(supabase, websiteId);
        const suggestions = await suggestPageChanges(ctx, page);
        for (const s of suggestions) {
          const { error } = await supabase.from("seo_approvals").insert({
            website_id: websiteId, org_id: site.org_id, title: `${s.change_type.replace("meta_", "").replace("_", " ")} for ${new URL(page.url).pathname}`, change_type: s.change_type,
            agent: "On-Page SEO Specialist", target_url: page.url, before_value: s.before, after_value: s.after, reason: s.reason, evidence: "Latest SEO audit and Search Console data",
          });
          if (error) throw error;
        }
        message = `${suggestions.length} change(s) sent for approval.`;
        break;
      }
      case "repo_security": {
        const r = await syncRepoSecurity(websiteId);
        message = !r ? "Connect a GitHub repository first." : `Repository checked: ${r.secrets ? `${r.secrets.open} secret alert(s)` : "secret scanning not available"}, ${r.dependencies ? `${r.dependencies.open} Dependabot alert(s)` : "Dependabot alerts not available"}.`;
        break;
      }
      case "provider_sync": {
        const r = await syncProviders(websiteId);
        message = !r.done.length && !r.errors.length ? "No optional data source is connected." : [r.done.length ? `Refreshed: ${r.done.join(", ")}.` : "", ...r.errors].filter(Boolean).join(" ");
        break;
      }
      case "backlink_check": {
        const r = await checkBacklinks(websiteId, 240_000);
        message = `Checked ${r.checked} linking page(s): ${r.found} still link, ${r.missing} no longer link, ${r.errors} could not be loaded. ${r.lost} newly lost.`;
        break;
      }
      case "link_opportunities": {
        const ctx = await websiteContext(supabase, websiteId);
        const { data: links } = await supabase.from("seo_backlinks").select("source_url, target_url, anchor, rel, status, suspicious, first_seen, lost_at").eq("website_id", websiteId).limit(2000);
        const { data: w } = await supabase.from("seo_websites").select("name, business_name, url").eq("id", websiteId).single();
        const profile = profileAnalysis(links ?? [], w ? brandTerms(w) : [], ctx.keywords.map((k) => k.keyword));
        const opps = await suggestLinkOpportunities(ctx, profile, [...new Set((links ?? []).map((l) => hostOf(l.source_url)))]);
        if (opps.length) {
          const { error } = await supabase.from("seo_link_opportunities").insert(opps.map((o) => ({ website_id: websiteId, org_id: site.org_id, kind: o.kind, title: o.title.slice(0, 300), target: o.target.slice(0, 500), why: o.why.slice(0, 2000), approach: o.approach.slice(0, 2000), priority: o.priority, source: "ai" })));
          if (error) throw error;
        }
        message = `${opps.length} link-building opportunities added. Outreach needs approval.`;
        break;
      }
      case "competitor": {
        const { data: comp } = await supabase.from("seo_competitors").select("id, name, url, metrics, metrics_source").eq("id", params.competitorId ?? "").eq("website_id", websiteId).single();
        if (!comp) throw new Error("Competitor not found.");
        const ctx = await websiteContext(supabase, websiteId);
        const analysis = await analyzeCompetitor(ctx, comp);
        await supabase.from("seo_competitors").update({ analysis, analyzed_at: new Date().toISOString() }).eq("id", comp.id);
        const rows = competitorKeywordRows(analysis.keyword_gaps, ctx.keywords.map((k) => k.keyword as string));
        if (rows.length) await supabase.from("seo_competitor_keywords").upsert(rows.map((r) => ({ ...r, website_id: websiteId, org_id: site.org_id, competitor_id: comp.id, found_at: new Date().toISOString() })), { onConflict: "competitor_id,keyword" });
        message = `Analyzed ${comp.name}.`;
        break;
      }
      case "report": {
        const kind = params.kind === "security" ? "security" : "seo";
        if (kind === "security") {
          const { data: ok } = await supabase.rpc("seo_can", { site: websiteId, cap: "analyst" });
          if (!ok) throw new Error("forbidden");
        }
        const period = (["daily", "weekly", "monthly"].includes(params.period) ? params.period : "monthly") as "daily" | "weekly" | "monthly";
        await saveReport(db, site, kind, period, auth.user.id);
        message = "Report generated.";
        break;
      }
    }
    await log("ok", job, message);
    return NextResponse.json({ ok: true, message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "failed";
    console.error(`[seo] job ${job} failed`, msg);
    await log("failed", job, msg);
    const friendly = msg === "website_not_verified" ? "Verify website ownership first (Overview tab)." : msg.startsWith("google_") ? "Google connection problem. Reconnect Google in Settings." : msg;
    return NextResponse.json({ error: friendly.slice(0, 300) }, { status: 500 });
  }
}
