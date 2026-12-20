# SmartNexera AI SEO Manager (multi-website)

A multi-organization, multi-website SEO and website-security platform inside the SmartNexera app, at **`/seo`**. One owner (or agency) manages any number of websites from one dashboard. Every website has its own settings, keywords, competitors, Google connections, audits, reports and history, isolated in the database.

It never promises rankings. It works from each website's real data and labels anything that is missing, estimated or not connected.

---

## 1. What is built

| Area | Status | Where |
| --- | --- | --- |
| Organizations, website switcher; Add website wizard following the brief's 11 steps: 1 URL (with Detect: technology, page language and title read from the public homepage to pre-fill fields), 2 business information, 3 industry and target country, 4 website languages; then steps 5-11 tracked on the website's Overview (Search Console, Analytics, CMS or repository where supported (optional, with an honest note per technology), ownership verification, first SEO and security audits, 90-day strategy, approved monitoring). Technology is detected automatically on save, at verification and on every audit. Scheduled monitoring and automation start only after an owner or manager approves them (recorded with who and when; can be paused) | Done | `/seo/websites/new`, Overview tab |
| Ownership verification (meta tag, DNS TXT, or owner access in Search Console) before any crawl or scan | Done | Overview tab |
| Technology detection (WordPress, Shopify, Next.js, React, Wix, Webflow, Drupal, hosting/CDN hints) | Done | on verification and every audit |
| SEO crawler: robots.txt (rules + Crawl-delay), XML sitemaps (and indexes), one page at a time, page limit and delay per website, SSRF protection | Done | `src/lib/seo/crawler.ts`, `net.ts`, `robots.ts` |
| Technical SEO agent: 4xx/5xx with linking pages, redirect chains and loops, internal redirects, HTTPS redirect, mixed content, noindex, canonicals, duplicate content, orphan pages, sitemap URLs that are not indexable, click depth, viewport, server response time, JSON-LD presence and validity, broken external links, robots-blocked links, crawl budget (parameter URLs, wasted crawl share, high Crawl-delay), weakly linked pages, site architecture summary (click depth, most linked pages), Core Web Vitals issues from PageSpeed (real-user data first), Google index status for key URLs (URL Inspection API) | Done | `analyze.ts`, Technical SEO tab |
| On-page agent: titles, descriptions (missing, length, duplicates), H1, H2/H3 structure, image alt, image format/dimensions/lazy loading, internal links (dead ends, generic anchors), external links, breadcrumbs, keyword placement for mapped keywords, Open Graph, URL structure, html lang, page-by-page table with recommended fixes per page | Done | SEO Audit tab |
| Content agent checks: thin content, readability (average sentence length) | Done | |
| International agent: hreflang presence, codes, self-reference, x-default, reciprocity; international URL structure (subdirectory, subdomain, ccTLD, parameters, mixed); cross-language canonicals; title/description and html lang checked against the language's script (English, Arabic, Urdu, Hindi and more); untranslated duplicate language versions; language coverage per page; country targeting from Search Console country data; keywords per language and country with native AI keyword ideas per language | Done | International SEO tab |
| Local agent: multiple locations per website (countries, cities, service areas, landing page, Business Profile link); NAP checks on the website and in LocalBusiness structured data against the business and each location; location landing page checks (exists, mentions the city, shows the phone); directory listings (citations) with NAP consistency per location; local keywords from the keyword list and real Search Console queries; local competitor signals; location page drafts. Review monitoring needs Business Profile API approval (shown as NOT CONNECTED); fake reviews are never generated | Done | Local SEO tab |
| SEO health score with documented rules, statuses Excellent / Good / Needs Improvement / Critical, priority labels Critical / High / Medium / Low | Done | see section 6 |
| Central owner dashboard: connected websites, websites online (last availability check), websites requiring attention with reasons (unverified, availability failure, critical/high security alerts, health below Good, critical SEO issues, Google connection error), average SEO health, organic sessions, impressions, clicks, CTR, impression-weighted position, indexed pages (Google-reported from Search Console sitemaps, crawl-indexable where Search Console is not connected, source labeled), technical SEO issues (open technical and performance issue types with priority breakdown and affected URLs), security alerts, pending approvals; comparison table; scoring rules panel on the dashboard and each Overview tab ("not Google's ranking score"); 16 website tabs in the brief's order plus AI Assistant and Approvals | Done | `/seo`, `/seo/w/[id]/overview` |
| PageSpeed Insights (mobile + desktop): performance, accessibility, best practices and SEO scores, lab metrics, real-user Core Web Vitals (CrUX) with Google thresholds, failed accessibility / best-practice / SEO checks, biggest load-time opportunities | Done | Technical SEO tab |
| Google OAuth (read-only scopes), per-website encrypted tokens, automatic Search Console property match, GA4 property picker, disconnect + revoke | Done | Settings tab |
| Search Console data (official API): clicks, impressions, CTR, position, queries, top pages, countries, devices, search appearance, 7-vs-7-day comparison; indexing: submitted sitemaps (submitted vs indexed, errors, warnings, alerts) and Google index status of key URLs (URL Inspection API). Site-wide coverage totals are not offered by the API | Done | Search Console tab |
| GA4 data: organic sessions, users and new users, all-traffic sessions, users and new users, engagement rate and average session duration, key events (conversions), revenue, landing pages, channels, top sources/mediums | Done | Analytics tab |
| Keyword database: keyword, intent, volume, difficulty, country, language, position, clicks, impressions, target URL, priority, cluster, data source, estimate flag, last updated. Search Console queries imported automatically with rule-based intent; volume and difficulty stay "Not available" until imported from a named keyword tool export | Done | Keywords tab |
| Keyword opportunities: quick wins (Search Console positions 4-20), keyword gaps vs competitors (evidence from their public pages and sitemap), cluster overview | Done | Keywords tab |
| Keyword cannibalization from Search Console query × page data | Done | Keywords tab |
| Ranking history (daily average position of the top tracked queries) | Done | Google Rankings tab |
| Competitors per website; comparison dashboard (your homepage vs each competitor, measured the same way: content depth, headings, schema, local signals, hreflang, sitemap size and sections, technical basics, security headers, speed); provider metrics (authority, referring domains, backlinks, organic keywords and traffic) can be recorded with their source and are always labeled estimates; AI comparison, opportunities and keyword gaps (respects robots.txt) | Done | Competitors tab |
| Content quality checks on every draft (12 required elements, stuffing, headings, open fact checks, doorway-style near duplicates) and format rules per content type | Done | Content Manager tab |
| Backlinks: manual entry and CSV/TSV import; weekly live check of each linking page (respects robots.txt) for new/lost links, anchor and rel; profile analysis (anchor mix, rel mix, top domains) and suspicious-pattern flags (over-optimized anchors, concentration, spikes, spam); link reclaim for links to broken pages; competitor link intersect from pasted provider exports; AI link-building opportunities (industry sites, directories, digital PR, broken-link, resource pages). Every outreach is an approval request and outreach is a high-risk type that can never be auto-approved | Done (no provider) | Backlinks tab |
| AI Senior SEO Manager with 9 specialist agents (technical, keyword, on-page, content, competitor, off-page, local, international, security), each a separate module with its own focus and rules; the brief's 15 AI decision-making rules in order (plus website isolation and prompt-injection rules) in every agent prompt and the chat; code-level guardrails: recommendations without a reason are dropped (strategy tasks, keyword ideas, page suggestions, link opportunities), strategy tasks are ordered by priority, drafts and approval requests that guarantee rankings or propose paid links, PBNs, link schemes, cloaking, doorway pages, keyword stuffing or fake reviews are refused, and a chat reply that does is flagged | Done | `src/lib/seo/agents.ts`, `guardrails.ts`, `ai.ts` |
| AI SEO chat assistant per website: private per user; answers only from the selected website's data (audit, keywords, Search Console with week-over-week movers, GA4, competitors, backlinks and provider estimates, security audit and alerts, locations, strategy, reports); a second website is read only when the user picks it under "Compare with" (same organization, view access, kept labeled and separate, never used for changes); the 14 example questions from the brief as one-click starters in English, Arabic, Urdu and Hindi; reply language Auto or chosen (11 languages, RTL aware); tools: draft content, send changes to Approvals, add a competitor the user agrees to, generate the weekly/monthly SEO or security report (owner/manager). It never edits the website and cannot browse the web, so competitor suggestions are labeled candidates | Done | AI Assistant tab, `/api/seo/chat` |
| AI 90-day strategy built from the brief's roadmap template (Month 1 foundation: audit, fixes, Google, keywords, competitors, key pages; Month 2 growth: approved content, internal links, service/product pages, local SEO, legitimate backlinks; Month 3 review: rankings, content refresh, new keywords, competitor review, conversions, next 90 days), adjusted to the website's real condition and industry: each task names the template item it delivers, every skipped item carries a reason (already done, not relevant, moved), industry notes, tasks ordered by priority, KPIs with measured baselines only; template items the plan misses are shown, never hidden. Refreshed monthly by automation | Done | Overview tab, `src/lib/seo/roadmap.ts` |
| AI content brief + full draft with all 9 required elements and fact-check flags | Done | Content Manager tab |
| AI keyword ideas (labelled unmeasured) | Done | Keywords tab |
| AI on-page suggestions per page → approval requests with before/after | Done | SEO Audit tab → Suggest |
| Auto-optimization: Mode A (recommendation: analyze, identify issues, prepare changes with before/after, wait for approval) and Mode B (controlled automation: an owner allow-list of low-risk types is approved automatically). The weekly automation drafts metadata and heading changes for the weakest pages and sends them to Approvals. High-risk types (URL structure, deleting pages, robots.txt, canonicals, publishing, redirects, security and authentication settings, outreach) can never be auto-approved (database constraint and RPC checks). Each record keeps before/after values, who requested, decided, applied and rolled back with timestamps and notes; rollback keeps who applied it; approval records cannot be edited or deleted by users. Change history view per website and across websites. Approved sitemaps can be submitted to Search Console by the platform (and removed again as the rollback) when `GOOGLE_SITEMAP_SUBMIT=true` | Done | Approvals pages, Automation tab |
| Website Security Auditor (passive, verified websites only, read-only requests a browser would make): TLS certificate, expiry and protocol, HTTPS, HSTS, CSP, X-Frame-Options / frame-ancestors, nosniff, Referrer-Policy, Permissions-Policy, version disclosure, cookie flags; exposed API keys and credentials in HTML and own JS (AWS, Stripe, GitHub, Slack, Anthropic, OpenAI, SendGrid, private keys, Supabase service-role JWT, hard-coded passwords; Google browser keys as low); secret-looking public environment variables (NEXT_PUBLIC_/VITE_/REACT_APP_ … SECRET/PASSWORD/SERVICE_ROLE); exposed `.env` files, `.git`, config and database dumps, `.npmrc`, docker-compose, `.htpasswd`, phpinfo, server-status, directory listing; public database admin tools (phpMyAdmin, Adminer); authentication weaknesses visible from outside (password forms over HTTP, WordPress XML-RPC, public username listing, no firewall or rate-limit signal); outdated WordPress core and plugins (WordPress.org API) and vulnerable front-end libraries (OSV.dev); obfuscated scripts, off-site homepage, script and meta-refresh redirects, scripts over HTTP, third-party script hosts. Change monitoring against the previous audit (new script sources, removed security headers, changed form destinations, CMS version, robots.txt, own script files). GitHub repository (owner-authorized, read-only token): secret scanning and Dependabot alerts checked daily. Critical findings notify the owner immediately (in the app and by email) with an ordered, non-destructive remediation plan that starts with a backup; nothing is changed automatically. Monitoring coverage table, platform access review, and the 12 protection rules with how each is enforced | Done | Security Center tab |
| Owner security checklist (MFA, passwords, permissions, updates, backups, secrets, rate limiting, database exposure, dependency alerts, logs) | Done | Security Center tab |
| Automation engine. Daily: availability, critical technical errors (homepage status and noindex, robots.txt blocking, sitemap, key pages from the last audit), Search Console changes (28-day totals vs previous snapshot, pages that lost half their clicks), traffic drops, indexing problems (URL Inspection, sitemap errors), Business Profile refresh, critical security alerts, daily SEO and security reports, a daily notification summary. Weekly: keyword ranking movers, competitor monitoring (public homepage and sitemap re-observed, provider metrics refreshed), content performance (pages gaining/losing clicks), technical SEO audit, PageSpeed, backlink monitoring, keyword opportunities (positions 4-20), top recommendations, metadata drafts for weak pages, weekly SEO and security reports. Monthly: full SEO audit, competitor comparison, organic traffic month over month (Search Console + GA4), AI content and keyword strategy update with next-month action plan, performance report, security audit, monthly SEO and security reports. Per website: each schedule on/off, weekday for weekly jobs, day of month for monthly jobs, each task on/off, thresholds and alert email. Each run is recorded with status, detail and structured results; tasks missing a prerequisite are recorded as skipped with the reason | Done | Automation tab, `/api/seo/cron` |
| Google Business Profile (when Google approves API access, `GOOGLE_GBP_ENABLED=true`): location match by website domain or picker; views on Search and Maps, website clicks, calls, direction requests, messages, bookings; rating, review count and reviews without a reply (read-only; the platform never posts or edits) | Done (needs Google approval) | Settings, Local SEO tab |
| Other SEO data sources with the website's own key, encrypted server-side, tested on save, refreshed weekly: Bing Webmaster Tools (clicks, impressions, queries, crawl stats, pages in index), Ahrefs API v3 (Domain Rating, backlinks, referring domains, organic keywords and traffic), SEMrush API (Authority Score, backlinks, referring domains, organic keywords and traffic, per regional database), Moz Links API v2 (Domain Authority, Spam Score, linking domains); provider metrics fill competitor metrics automatically, labeled estimates with source and date. Screaming Frog: upload the Internal > All CSV export, analyzed into a summary and prioritized issues. No free access is assumed | Done | Settings, Technical SEO and Competitors tabs |
| Alerts in the app and by email (Resend) for critical events | Done | `/seo/notifications` |
| Reports: SEO and security, daily/weekly/monthly, generated on demand or by the schedule (daily, weekly and monthly report tasks, each switchable), downloadable as PDF and Excel, each with period, data sources, generated date and missing-data limitations; share with read-only clients. SEO report: website details, SEO health score (with previous audit and categories), keyword performance, ranking changes in the period, organic traffic and search impressions/clicks/CTR/position for the report period vs the previous period (cut from the daily rows; monthly compares with a snapshot about a month older, and no previous period is shown when none was measured), technical issues, PageSpeed, content performance (top search pages, pages gaining/losing clicks, GA4 landing pages, content pipeline), competitor insights, backlink insights (tracked links, link opportunities, provider domain metrics labeled estimates), recommendations, next-month strategy (the right month of the 90-day plan). Security report: audit results and score rule, findings by severity, vulnerabilities and misconfigurations with affected component, evidence, recommended solution and remediation status, remediation counts, affected components, detected software versions, safe remediation plan, owner checklist, monitoring history (audits and scheduled checks) | Done | Reports tab, `src/lib/seo/report.ts`, `report-period.ts` |
| SEO tasks per website: add by hand or import the latest audit's open critical/high issues or a strategy month; priority, assignee (members with access to the website), due date, overdue flag, status; assignees update their own task's status | Done | Tasks tab |
| Roles: Super Admin (platform admin, metadata only), Company Owner, SEO Manager, SEO Executive, Content Editor, Read-only Client; per-website assignment | Done (enforced by RLS) | `/seo/team` |
| MFA (authenticator app, Supabase Auth) | Done | `/seo/account` |
| Activity log of every change (who, what, when; field names only, never values) | Done | Settings tab |

### Pending (designed for, not built yet)

| Item | Why / what is needed |
| --- | --- |
| Applying approved on-page changes automatically on the website (WordPress REST, Shopify Admin API, custom webhook) with one-click rollback | Needs a CMS connector per website. Today an approved change is applied by the team and then marked "applied"; the "before" value is kept and the rollback is recorded with who and when. Sitemaps are the exception (submitted to Search Console by the platform). |
| Google Business Profile | Built, but Google must approve Business Profile API access for the Cloud project first; until then it shows NOT CONNECTED. |
| Keyword search volume and difficulty from provider APIs | Today imported from a named tool export; never estimated. |
| Login-activity monitoring and server file-integrity monitoring | Need CMS or hosting logs and file access; an external auditor can only see public files (which are monitored). |
| Email invitations for team members | Today the owner adds people who already have a SmartNexera account. |
| Arabic/Urdu/Hindi interface | The AI chat answers in any language; the dashboard is English. PDF reports use standard fonts, so non-Latin text in PDFs shows as "?" (Excel keeps it). |

| Round-the-clock monitoring frequency | Scheduled monitoring runs once a day per website (Vercel cron at 03:00 UTC works on every plan). On Vercel Pro, switch the cron to hourly for more frequent checks; uptime/availability checks then run each hour. |

### Not available by design

- Scraping Google results or third-party SEO tools. Rankings come from Search Console.
- Buying links, link schemes, PBNs, fake reviews, doorway pages, keyword stuffing.
- Penetration testing, exploit payloads, login attempts or scanning sites that are not verified.

---

## 2. Architecture

Same Next.js 16 app and Supabase project as the rest of SmartNexera. No new services.

```
/seo/onboarding                       create organization
/seo                                  all-websites overview and comparison
/seo/websites/new                     Add website wizard (onboarding steps 1-4)
/seo/mfa                              second sign-in step (authenticator code) or MFA setup when required
/seo/w/[id]/[tab]                     18 tabs: overview, assistant, audit, keywords, rankings, search-console,
                                      analytics, technical, content, competitors, backlinks, local, international,
                                      security, approvals, automation, reports, settings
/seo/approvals, /seo/notifications, /seo/team, /seo/account

/api/seo/jobs            POST  audits, PageSpeed, Google sync, AI jobs, reports (maxDuration 300 s)
/api/seo/chat            POST  AI SEO Manager chat
/api/seo/google/connect  GET   start Google OAuth (owner / SEO manager)
/api/seo/google/callback GET   finish OAuth, store encrypted tokens, pick properties
/api/seo/reports/[id]    GET   ?format=pdf|xlsx
/api/seo/cron            GET   Vercel Cron, Bearer CRON_SECRET
```

Code:

| Path | Purpose |
| --- | --- |
| `src/lib/seo/net.ts` | outbound HTTP with SSRF guard, manual redirects, size and time limits |
| `src/lib/seo/robots.ts`, `html.ts`, `crawler.ts` | robots.txt, HTML extraction, polite crawler |
| `src/lib/seo/analyze.ts` | issues per specialist agent + health score |
| `src/lib/seo/security.ts` | passive security auditor |
| `src/lib/seo/pagespeed.ts` | PageSpeed Insights |
| `src/lib/seo/google.ts`, `crypto.ts` | Google OAuth/APIs, AES-256-GCM token encryption, signed OAuth state |
| `src/lib/seo/agents.ts`, `ai.ts`, `guardrails.ts` | specialist agents, decision rules, website context, AI generators, rule checks |
| `src/lib/seo/llm.ts` | interchangeable AI provider (Anthropic Claude by default, or any OpenAI-compatible API via `SEO_AI_PROVIDER=openai`) |
| `src/lib/seo/jobs.ts`, `automation.ts` | jobs that write results; daily/weekly/monthly scheduler |
| `src/lib/seo/report.ts`, `report-files.ts`, `xlsx.ts` | report data, PDF (pdf-lib), Excel (jszip) |
| `src/app/seo/actions.ts` | server actions (each checks the capability in the database first) |
| `supabase/migrations/20261220000001_seo_manager.sql` | schema, triggers, RPCs, RLS |
| `supabase/tests/seo.test.sql`, `tests/seo-*.test.ts` | isolation/permission tests, engine tests |

### Technology

| Brief | Used | Notes |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 | the existing SmartNexera stack |
| Backend | Next.js server actions and route handlers on Node.js | every write re-checks permissions in the database |
| Database | PostgreSQL on Supabase, one migration, Row Level Security | see below |
| Authentication | Supabase Auth with TOTP MFA | a user with an authenticator must enter its code at sign-in (`/seo/mfa`); owners can require MFA for every member; the database refuses data access to a session that is not aal2 when MFA applies |
| AI | Claude API by default, interchangeable | `SEO_AI_PROVIDER`, `SEO_AI_MODEL`, `SEO_AI_API_KEY`, `SEO_AI_BASE_URL`; agents only call `structuredCall` / `toolChat` |
| SEO data | official Google APIs; Bing, Ahrefs, SEMrush, Moz APIs with the owner's keys; Screaming Frog exports | keys are encrypted per website |
| Scheduling | Vercel Cron to `/api/seo/cron`, protected by `CRON_SECRET` | per-website schedules and task switches |
| Reporting | PDF (pdf-lib) and Excel (generated XLSX) | |
| Hosting | Vercel | |

Nothing is hardcoded: credentials, API keys and the app URL come from environment variables (`.env.example`), and every website's URL, business details, keywords and provider keys are stored per website in the database.

### Database

32 tables, all prefixed `seo_` so nothing collides with the CRM or the assistant SaaS. How the brief's recommended tables map to them:

| Brief | Table | Notes |
| --- | --- | --- |
| users | `auth.users` + `seo_members` | Supabase accounts; membership and role per organization |
| organizations | `seo_organizations` | the tenant |
| websites | `seo_websites` (+ `seo_website_access` for per-user assignment) | |
| website_settings | `seo_website_settings` | |
| website_credentials | `seo_credentials` | AES-256-GCM encrypted, server-only (no browser privileges) |
| seo_audits / seo_issues | `seo_audits`, `seo_issues` (+ `seo_pages`, `seo_performance_snapshots`) | |
| keywords / keyword_rankings | `seo_keywords`, `seo_keyword_rankings` | |
| tasks | `seo_tasks` | team work list; assignee must be an active member (trigger); non-analyst assignees can change only the status |
| competitors / competitor_keywords | `seo_competitors`, `seo_competitor_keywords` | competitor keywords come from analyses (evidence) or providers (labeled estimates) |
| content_pages / content_recommendations | `seo_content` / `seo_approvals` (+ `seo_strategies`) | recommendations become approval requests with before/after values |
| backlinks | `seo_backlinks`, `seo_link_opportunities` | |
| google_integrations | `seo_integrations` | Google and the other providers; tokens live in `seo_credentials` |
| analytics_snapshots / search_console_snapshots | `seo_ga_snapshots` / `seo_gsc_snapshots` (+ `seo_provider_snapshots`) | |
| security_audits / security_alerts | `seo_security_audits`, `seo_security_alerts` | |
| automation_jobs | `seo_automation_runs` (schedule settings in `seo_website_settings`) | |
| approval_requests | `seo_approvals` | |
| activity_logs | `seo_activity_log` | trigger-written |
| reports / notifications | `seo_reports`, `seo_notifications` | |
| (extra) | `seo_locations`, `seo_citations`, `seo_chat_messages` | local SEO and private AI chats |

Isolation:

- Every website row carries `org_id`; every website-related row carries `org_id` and `website_id` (both NOT NULL; notifications and the activity log may be organization-level). A trigger always copies `org_id` from the website, so no one, not even the server by mistake, can write a row into another organization.
- Rows that point at another record (issues and pages to their audit, security alerts to their security audit, citations to their location, competitor keywords to their competitor) use composite foreign keys on `(id, website_id)`, so a row of one website can never reference another website's record.
- Users can only change `read_at` on notifications (column privilege).
- A database test checks that every `seo_` table has RLS on and carries the tenant and website identifiers, and tests cross-organization and cross-website reads and writes.
- RLS on every table. Access goes through `seo_site_role(website)` and `seo_can(website, capability)`; owners see every website of their organization, everyone else only websites they are assigned to.
- `seo_credentials` has RLS on and **no policies**, and browser roles have no privileges on it: only the service role (server) can read the encrypted tokens.
- Users cannot mark a website verified or move it to another organization (guard trigger). Changing the URL clears verification.
- Approval requests created by people always start as pending; decisions only through `seo_decide_approval` / `seo_mark_approval`, which record the person and time. A CHECK constraint makes it impossible to approve a high-risk change without a named person, even with the service role.
- The activity log is written by triggers (who, action, changed field names) and cannot be edited by users.
- Chats are private to their author, even from the owner.

Permission matrix (database-enforced):

| | Owner | SEO Manager | SEO Executive | Content Editor | Client | Super Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Websites visible | all in org | assigned | assigned | assigned | assigned | metadata of all |
| Add website | ✓ | ✓ | | | | |
| Edit settings, connect Google, run audits, decide approvals | ✓ | ✓ | | | | |
| Keywords, competitors, backlinks (write) | ✓ | ✓ | ✓ | | | |
| Security alerts (read) | ✓ | ✓ | ✓ | | | |
| Content drafts, approval requests | ✓ | ✓ | ✓ | ✓ | | |
| Publish content | ✓ | ✓ | | | | |
| Reports | all | all | all | all | shared only | |
| Team and website access, delete website | ✓ | | | | | |
| Tokens and secrets | server only | | | | | |
| Suspend or reactivate an organization (`/admin/seo-platform`) | | | | | | ✓ |
| SEO data, chats, reports of any tenant | own org | assigned | assigned | assigned | shared only | none |

- **Super Admin** is a SmartNexera platform admin (`is_admin()`: owner or admin in the main dashboard). They see each organization's name, size and status and can suspend or reactivate it through `seo_admin_set_org_status` (recorded in the activity log). They cannot read any website, keyword, chat, report or credential. Only that function can change an organization's status (guard trigger).
- A **suspended** organization is closed to all its members at the database level (`seo_org_active` inside `seo_org_role` / `seo_site_role`), its members see a "suspended" page, and automation skips its websites. Nothing is deleted; reactivating restores access.
- **Content editors** create and edit drafts and approval requests, but they cannot see security alerts, provider keys or Google tokens.
- **Read-only clients** see only the reports a manager has marked "Approve for client view".

---

## 3. Environment variables

Add to Vercel (Production, and Preview if wanted) and to `.env.local` for development.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | yes (existing) | database and auth |
| `ANTHROPIC_API_KEY` | for AI features (default provider) | AI SEO Manager with Claude |
| `SEO_AI_PROVIDER` | optional | `anthropic` (default) or `openai` for any OpenAI-compatible API |
| `SEO_AI_API_KEY`, `SEO_AI_BASE_URL` | only with `SEO_AI_PROVIDER=openai` | key and base URL of the OpenAI-compatible provider |
| `SEO_AI_MODEL` | optional | model name; defaults to `AI_MODEL`, then `claude-opus-5-5` |
| `AI_MODEL` | optional (existing) | site-wide model fallback |
| `SEO_ENCRYPTION_KEY` | for Google | 32 bytes, base64 or hex: `openssl rand -base64 32`. Encrypts Google tokens and provider API keys (Bing, Ahrefs, SEMrush, Moz) and signs OAuth state. Keep it stable; changing it disconnects them everywhere |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | for Google | OAuth client (Web application) |
| `GOOGLE_OAUTH_REDIRECT_BASE` | optional | base URL for the callback if it differs from the request origin, e.g. `https://smart-nexera.vercel.app` |
| `GOOGLE_PAGESPEED_API_KEY` | recommended | higher PageSpeed Insights quota |
| `GOOGLE_GBP_ENABLED` | optional | `true` only after Google approves Business Profile API access; adds the `business.manage` scope (used read-only) |
| `GOOGLE_SITEMAP_SUBMIT` | optional | `true` adds Search Console's write scope, used only to submit or remove approved sitemaps |
| `CRON_SECRET` | for automation | Vercel sends it as `Authorization: Bearer …` to `/api/seo/cron` |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional (existing) | critical alert emails |
| `NEXT_PUBLIC_SITE_URL` | existing | shown in the crawler's user agent |

Never put any of these in frontend code. Only `NEXT_PUBLIC_*` values reach the browser.

---

## 4. Installation and deployment (staging first)

1. **Install**: `npm install` (adds `node-html-parser` and `pdf-lib`).
2. **Database**: apply `supabase/migrations/20261220000001_seo_manager.sql` on a staging project or Supabase branch first (`supabase db push` or the SQL editor). It is additive and does not touch existing tables. Then production.
3. **Auth**: same Supabase Auth as the rest of the site. Add `/seo` users through the normal sign-up (`/en/sign-up`). Under Authentication > Multi-Factor, keep TOTP enabled (default) for MFA.
4. **Google Cloud** (one project for the platform):
   1. Create a project, enable **Google Search Console API**, **Google Analytics Data API**, **Google Analytics Admin API** and **PageSpeed Insights API**.
   2. OAuth consent screen: External, app name, support email, scopes `openid`, `email`, `.../auth/webmasters.readonly`, `.../auth/analytics.readonly`. These are sensitive scopes: add test users while in Testing, then submit for verification before public use.
   3. Credentials > Create OAuth client ID > Web application. Authorized redirect URIs: `https://YOUR-DOMAIN/api/seo/google/callback` (and `http://localhost:3000/api/seo/google/callback` for development).
   4. Credentials > Create API key, restrict it to PageSpeed Insights API → `GOOGLE_PAGESPEED_API_KEY`.
   5. Optional, Business Profile: request access to the Business Profile APIs (Google's application form), and once approved enable **My Business Account Management API**, **My Business Business Information API**, **Business Profile Performance API** and **Google My Business API** (reviews), add the `.../auth/business.manage` scope to the consent screen and set `GOOGLE_GBP_ENABLED=true`.
   6. Optional, sitemap submission: add `.../auth/webmasters` to the consent screen and set `GOOGLE_SITEMAP_SUBMIT=true`. Users then reconnect Google once.
5. **Secrets**: set `SEO_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `CRON_SECRET` in Vercel.
6. **Cron**: `vercel.json` schedules `/api/seo/cron` daily at 03:00 UTC (allowed on every Vercel plan). Each run processes websites until about 4.5 minutes are used; websites not reached run first next time. With many websites on Vercel Pro, change the schedule to hourly (`0 * * * *`); each website still runs once per UTC day.
7. Deploy, open `/seo`, create the organization, add the first website.
8. **Super Admin**: platform admins are the existing SmartNexera dashboard owners and admins. They manage SEO organizations at `/admin/seo-platform`.

Rules for production: apply the migration to staging first; it only adds `seo_*` tables, functions and policies and does not change existing tables or settings. Do not replace existing Vercel environment variables or Supabase settings; only add the new ones above. Every new variable is optional for the rest of the site: features without their variable show **NOT CONNECTED** with the setup steps instead of failing.

**Demo data.** The platform ships with no demo or sample data, and no screen shows simulated SEO numbers. If you need a demonstration, create a separate Supabase project (or branch) and Vercel preview named "Demo", add a website you own there, and run real audits against it. Never seed fake metrics into production.

### Local development

```bash
npm run dev               # http://localhost:3000/seo
npm test                  # unit tests (includes a crawler test against a local test website)
npm run test:db           # migrations + RLS tests on a local Postgres (needs psql)
npm run typecheck && npm run lint && npm run build
```

---

## 5. Administrator manual

**Add a website.** Overview → Add website. The wizard asks for the URL (press Detect to read the technology and language from the homepage), business information, industry and target country, and languages. Then the website's Overview tab lists steps 5-11 with their status:

1. **Connect Google** and, where supported, the repository or CMS (see Settings).
2. **Verify ownership**: add the meta tag to the homepage `<head>` or the DNS TXT record shown, then press Verify. Or connect Google: owner/full access to the matching Search Console property verifies it too. Until then no crawl or security scan runs.
3. **Google details**: Settings → Integrations → Connect Google, sign in with an account that has access to the property. The Search Console property is matched automatically when possible; otherwise pick it, and pick the GA4 property. Press "Refresh Google data" on the Search Console tab for the first load.
4. **Run the first audits**: SEO audit (up to 4 minutes; the crawler is deliberately slow) and security audit.
5. **Generate the 90-day strategy** on the Overview tab.
6. **Approve monitoring** (Overview or Automation tab): nothing runs on a schedule before this. Then choose Mode A or B, the daily/weekly/monthly switches, tasks, the traffic-drop threshold and the alert email. Scheduled runs appear in the Automation tab's run history.

**Approvals.** Everything the AI proposes lands in Approvals with before/after values, the reason and the evidence. Approve or reject with a note. After your team (or developer) makes the change on the website, press "Mark as applied". If you undo it, press "Mark as rolled back". High-impact changes always wait for a person.

**Team.** Team & access → add a member by the email of their SmartNexera account, choose the role, then tick the websites they may work on. Owners see everything. Deactivate people who leave.

**Clients.** Add them as Read-only Client, give them their website, and press "Approve for client view" on the reports they should see (Automation tab). Clients see nothing else.

**Super Admin (platform).** In the main dashboard, AI Assistant SaaS → SEO Manager orgs lists every organization with its websites, members by role, MFA setting and status. Suspend an organization (a reason is required) to pause all its members' access and its automation at once; Reactivate restores it. Nothing is deleted, and the Super Admin never sees the organization's SEO data, chats, reports or credentials.

**Failed or interrupted runs.** If an audit stops at the server time limit, it is marked failed with "Interrupted" after 10 minutes (automatically, at the next run or audit), and you can run it again. Google, AI and provider errors are recorded in the Automation tab's run history and never replaced with estimates.

**Security alerts.** Critical alerts are emailed (if an alert email and `RESEND_API_KEY` are set) and appear under Alerts. Open the Security Center, follow the safe remediation, then mark the alert resolved (or "accept risk" with care). Full audits also close alerts that are no longer found. Fill in the owner checklist for the things a scan cannot see.

**Reports.** Reports tab → generate daily, weekly or monthly SEO reports or a monthly security report, download PDF or Excel. Weekly and monthly reports are also generated by automation.

**Backups and recovery.** Platform data lives in Supabase: enable daily backups / Point-in-Time Recovery on the Supabase project and test a restore to a branch at least quarterly. Google tokens can always be re-created by reconnecting Google. If `SEO_ENCRYPTION_KEY` is lost, stored tokens cannot be decrypted: reconnect Google for each website.

**Removing a website.** Settings → Delete website (owner only). It revokes the Google token and deletes the website's data.

---

## 6. SEO health score (documented rules)

The score is SmartNexera's own checklist score. It is **not** Google's ranking score and does not predict rankings.

- Each issue type found by the audit deducts **base × (0.5 + 0.5 × share)** points, where *share* is the fraction of crawled pages affected (site-wide issues such as a missing sitemap count as 1).
- Bases by priority: **Critical 15, High 8, Medium 4, Low 1.5**.
- **Score = 100 − total deductions**, minimum 0. Category scores (Technical, On-page, Content, Performance, International, Local) apply the same rule to that category's issues.
- Status: **90–100 Excellent, 75–89 Good, 50–74 Needs Improvement, 0–49 Critical**.

Security score: 100 minus 25 per critical, 12 per high, 6 per medium and 2 per low finding, minimum 0.

Core Web Vitals use Google's thresholds: LCP ≤ 2.5 s good, ≤ 4 s needs improvement; INP ≤ 200 ms / ≤ 500 ms; CLS ≤ 0.1 / ≤ 0.25. Field data (real Chrome users) and lab data (Lighthouse) are shown separately.

---

## 7. Crawler and scanner etiquette

- User agent `SmartNexeraSEOBot/1.0 (+https://YOUR-SITE/seo-bot)`; robots.txt rules for that agent (or `*`) are obeyed, and `Crawl-delay` is honoured (max 10 s).
- One request at a time, configurable delay (default 500 ms), default 50 pages (max 500) per audit, 3 MB per page, 15 s timeout.
- Only the website's own host (www and non-www), plus a sample of 30 external links checked with HEAD.
- Private, loopback, link-local and cloud-metadata addresses are refused on every hop.
- Competitor analysis fetches only the competitor's homepage, robots.txt and sitemap, and only if its robots.txt allows it.

---

## 8. Testing

- `tests/seo-engine.test.ts`: robots.txt, SSRF guard, HTML extraction, sitemap parsing, technology detection, an end-to-end crawl of a local test website (broken links, redirect chains and loops, duplicates, orphans, robots.txt respected, page limit), scoring rules.
- `tests/seo-security.test.ts`: header and cookie checks, secret detection and redaction (including service-role JWTs), TLS expiry rules, token encryption and tamper detection, OAuth state signing, backlink flags.
- `tests/seo-data.test.ts`: Search Console property matching, totals, cannibalization, traffic-drop detection, GA4 flattening, PageSpeed parsing and CWV thresholds, schedules, report periods, Excel (opens, keeps Arabic, neutralizes formulas) and PDF generation, agent rules.
- `supabase/tests/seo.test.sql`: organization isolation, per-website assignment, role capabilities, credentials unreadable by users, verification guard, approvals (pending start, auto-approval only for allowed low-risk types, high-risk needs a person even for the service role), activity log, private chats.

- `tests/seo-recovery.test.ts`: interrupted-run detection; `tests/seo-tasks.test.ts`: tasks from issues and strategy, overdue; `tests/seo-llm.test.ts`: AI provider switching and missing-key errors.
- Tenant isolation and permissions (§17.14): `supabase/tests/seo.test.sql` sections for organization isolation, per-website roles, MFA gate, Super Admin metadata-only access and suspension, plus a catalog check that every `seo_*` table has RLS, `org_id` and `website_id`.

Google APIs, OAuth and the AI calls are not exercised against live services in tests; their response parsing and error paths are unit-tested. Before going live, test each integration once on staging with a real account (connect Google, refresh data, run an AI strategy, send a test alert).

---

## 9. Final development requirements (spec §17)

| # | Requirement | Where |
| --- | --- | --- |
| 1–2 | Inspect the repository; framework and database | Existing Next.js 16 App Router + Supabase (Postgres, Auth, RLS) reused; nothing replaced |
| 3–4 | Architecture; modular phases | §2 Architecture; `src/lib/seo/*` modules, one migration, PR built section by section |
| 5 | Responsive desktop, tablet, mobile | Tailwind breakpoints: sidebar collapses above content on mobile, scrollable tabs and tables, wrapping forms |
| 6 | Authentication and access control | Supabase Auth, optional/required MFA, six roles, RLS (§2 Database) |
| 7 | Multi-website | Organizations → websites, per-website access, dashboard comparison |
| 8 | Specialist AI agents | `agents.ts` (agents and the 15 decision rules), `llm.ts` provider layer |
| 9 | Google APIs | Search Console, GA4, PageSpeed, URL Inspection, Business Profile (when approved) |
| 10 | SEO and security audit engines | `crawler.ts`, `analyze.ts`, `security.ts`, `repo-security.ts` |
| 11 | Approval workflows | `seo_approvals`, `seo_decide_approval`, risk levels |
| 12 | Reports and analytics | `report.ts`, PDF and Excel, daily/weekly/monthly |
| 13 | Automated monitoring | `automation.ts`, `/api/seo/cron`, Mode A/B |
| 14–16 | Tests: isolation and permissions, integrations, error handling | §8 Testing |
| 17 | Environment variables | §3 and `.env.example` |
| 18–19 | Installation and deployment | §4 |
| 20 | Administrator manual | §5 |

No fake integrations: every integration without credentials shows NOT CONNECTED with its setup steps, estimates are labeled as estimates, and no demo data is shipped.

---

## 10. Definition of success (spec §18)

| One owner can | Status | Where |
| --- | --- | --- |
| Add unlimited websites | Done (no limit in code or database) | Websites → Add website |
| Manage all websites from one dashboard | Done | `/seo` |
| Run independent SEO audits | Done, per website | Website → SEO Audit |
| Research keywords for every website | Done (Search Console data, AI ideas, imported tool exports; no invented volumes) | Website → Keywords |
| Monitor Google Search Console | Done, when Google is connected | Website → Search Console |
| Monitor organic traffic | Done, with GA4 connected | Website → Analytics |
| Analyze competitors | Done (public pages, robots.txt respected; metrics from provider keys) | Website → Competitors |
| Optimize website content | Done (page suggestions, briefs, drafts, approval before publishing) | Website → Content Manager |
| Manage SEO tasks | Done (by hand, from audit issues and the strategy; assignee, due date, status) | Website → Tasks |
| Monitor website security | Done (passive checks on verified sites, repository alerts) | Website → Security Center |
| Receive automatic alerts | Done (in-app; email with `RESEND_API_KEY`) | Notifications |
| Approve or reject AI changes | Done | Approvals |
| Generate individual website reports | Done (PDF, Excel) | Website → Reports |
| Compare SEO performance across websites | Done (health, clicks, impressions, CTR, position, sessions, security, pending) | Dashboard → Compare websites; AI chat compare |
