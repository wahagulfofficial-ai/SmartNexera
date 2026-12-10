# SmartNexera AI Sales Platform: Project Plan

Status: **Phase 1 draft, waiting for owner approval.** Nothing in the repository or production has been changed.
Spec: `SMARTNEXERA_AI_BUSINESS_MASTER_CONTEXT.md` (owner's master instructions, 10 Dec 2026).
Companion documents: ARCHITECTURE.md, DATABASE.md, SECURITY.md, INTEGRATIONS.md, env.example.proposed.

---

## 1. What exists today (inspection report)

Repository `wahagulfofficial-ai/smartnexera`, branch `main` at `bcfb2f5` (1 Dec 2026). Live at https://smart-nexera.vercel.app.

| Area | Current state |
| --- | --- |
| Framework | Next.js 16.4 (App Router, `src/proxy.ts` instead of middleware), React 19.3, TypeScript, Tailwind CSS 4, Lucide icons |
| Hosting | Vercel project `smart-nexera`, auto-deploys from `main`. Last 3 production deploys READY, no runtime errors in the last 7 days |
| Public site | English + Arabic (RTL), Urdu-ready. Home, About, Services, 8 service pages, 20-agent catalogue, Industries, 7 GCC country pages, Pricing, Contact, Privacy Policy |
| Website chat | Floating "SmartNexera AI Assistant" → `/api/chat` (server side, Claude Opus 5.5, one `save_lead` tool, max 3 tool rounds), logs to `conversations` / `messages` |
| Lead capture | `/api/leads` with Zod validation, honeypot + fill-time check, in-memory per-IP rate limit, UTM/referrer tracking, saved to Supabase and emailed via Resend |
| WhatsApp | `wa.me` click-to-chat links with prefilled messages per topic. No WhatsApp Business API yet |
| Database | Supabase migrations: `admin_users`, `site_settings`, `private_settings`, `services`, `ai_agents`, `pricing`, `testimonials`, `leads`, `conversations`, `messages`. RLS on every table, `is_admin()` helper, `public-assets` storage bucket |
| Auth | Supabase email/password. `/admin/*` guarded in `proxy.ts` (session) and again in `requireAdmin()` (admin role) and by RLS |
| Admin | Overview, Leads (search, filters, 6 statuses, notes, CSV export), Conversations, AI agents/services/pricing/testimonials CRUD, Settings |
| SEO / security | Metadata, hreflang, sitemap, robots, OG images, JSON-LD, security headers |

### Problems found

1. **Production has no environment variables at all.** The Vercel project has zero env vars, so Supabase, the AI key and Resend are not connected. The public pages render from built-in default content, but in production the chatbot returns "not configured", form leads cannot be saved or emailed, and `/admin` cannot log in. **Any lead submitted since launch has most likely been lost.**
2. **There is no Supabase project for SmartNexera.** The connected Supabase account has two projects (`cheap-flight-agent`, `abihatcs-owner-dashboard`), which is the free-plan maximum of two active projects. A third project needs one of them paused or a paid plan.
3. **Vercel Hobby plan limits.** Hobby is for personal, non-commercial use, and its cron jobs can run at most once per day. The background jobs this spec needs (research, scoring, follow-ups, inbox sync) need something more frequent. Proposed low-cost answer: Supabase Cron (pg_cron, included free) calls a protected job endpoint every 5 to 15 minutes. Moving to Vercel Pro (about USD 20/month) is the owner's decision.
4. Rate limiting is in memory per server instance. It is fine for the public site, but cost and usage limits for AI agents must be enforced in the database.
5. The chatbot uses Opus 5.5 for every message. A cheaper routing (Haiku 5.5 for classification and simple replies) cuts cost a lot (spec §14).

Baseline build check (typecheck, lint, `next build`) results: see section 7.

---

## 2. Guiding decisions

- **Upgrade in place.** Same repo, same Next.js app, same Supabase-based auth, same Vercel project. Keep every public URL, all content, SEO and EN/AR as they are.
- **Evolve the database, don't replace it.** Existing tables stay. New tables are added by new migrations, and existing `leads` rows are migrated into companies/contacts/leads with a reversible mapping (see DATABASE.md).
- **Approval-first by construction.** Every outbound message, post, quotation and price change is an `approval_request` row. Senders only accept approved items, enforced in the database as well as in code.
- **Adapters for providers.** `AIProvider`, `MessagingChannel`, `CalendarProvider`, `EmailProvider` interfaces, so Claude, WhatsApp, Gmail, Resend, etc. can be swapped or disconnected without breaking the platform.
- **Async jobs.** Agents run as jobs in an `agent_tasks` queue, processed in small batches by a protected `/api/jobs/run` endpoint that Supabase Cron triggers. No long work inside page requests.
- **Low budget.** Free tiers first: Supabase Free, Resend Free, Google Workspace/Gmail API, Google Calendar API, WhatsApp Cloud API (free inbound and service replies), Meta Graph API. Claude pay-as-you-go with hard daily/monthly caps.
- **Honest claims.** Nothing is advertised on the public site until it is built and tested. Integrations show "Not connected" until real credentials pass a live test.

---

## 3. Phases and deliverables

Each phase ends with: typecheck + lint + build passing, the relevant acceptance tests (spec §18) run, a preview deployment reviewed by the owner, then merge. One pull request per phase (larger phases split into 2–3 PRs). A git tag `pre-phase-N` is created before each merge as the checkpoint.

### Phase 0: Make the current site actually work (prerequisite, small)
Needs owner action, about 30 minutes, guided step by step.
- Create the SmartNexera Supabase project (free plan after pausing one existing project, or Pro).
- Run the existing 4 migrations, create the owner user and admin row.
- Add env vars to Vercel: Supabase URL/anon/service-role, `ANTHROPIC_API_KEY`, Resend key, notification email.
- Verify in production: lead form saves + emails, chatbot answers, `/admin` login works.
- Tests covered: 1, 2, 20, 21, 22 (baseline).

### Phase 1: Inspection and planning (this document)
- PROJECT_PLAN.md, ARCHITECTURE.md, DATABASE.md, SECURITY.md, INTEGRATIONS.md, updated .env.example.
- After approval, these are committed to `docs/` in the repo (README links to them).

### Phase 2: Foundation (CRM + owner dashboard)
- Roles: `owner`, `admin`, `sales`, `viewer` (`roles_permissions`, replaces the single `admin_users` check, which keeps working). Session hardening, optional TOTP 2FA via Supabase MFA for the owner.
- CRM schema: companies, contacts, leads (extended), lead_sources, notes/activity, consents, opt-outs, audit_logs, notifications.
- Duplicate detection: normalised domain, email, phone (E.164), and fuzzy company name + country. Warnings on create, a merge tool.
- Leads: create/edit, table view with search and filters (industry, country, score, stage, source, owner, follow-up due), CSV import (with preview, dedupe, consent column) and export.
- Pipeline: 15 stages, Kanban (drag to move) + table, stage history, "Won" requires accepted quotation + payment/billing status.
- New admin layout with the 19-item navigation. Sections not built yet show as "Coming in Phase N", never as fake screens.
- Overview cards from real queries only.
- Website forms and chatbot write into the new CRM (company/contact/lead + source).
- Tests: 1, 2, 3, 4, 16 (opt-out flag blocks marketing), 19, 20, 21, 22.

### Phase 3: AI agents
- Agent runtime: `agent_tasks` queue, `agent_activity_logs`, per-agent config (instructions, model tier, daily task cap, monthly budget, status Active/Paused/Needs Attention/Disconnected).
- Cost control: token usage recorded per call with model price table → estimated cost; checks before every call (agent paused? daily cap? monthly budget? global kill switch?); duplicate-task hash; research cache (re-use results under 30 days).
- Model routing: Haiku 5.5 for classification, scoring and extraction; Opus 5.5 for research summaries, outreach drafts and the sales conversation (configurable per agent).
- Agents in this phase: **AI Sales Manager** (orchestrator, daily plan, daily report), **Lead Generation** (CSV import, manual add, inbound, and Google Places search as an opt-in paid-per-use source), **Business Research** (fetches the prospect's public site with robots.txt respected, separates verified facts from AI observations), **Lead Scoring** (0–100, owner-editable weights, Hot/Warm/Cold), **Outreach** (EN/AR drafts for email, WhatsApp, LinkedIn, Facebook/Instagram, saved as pending approvals), **Sales Conversation** (upgraded website chat: qualification, CRM updates, escalation), **Follow-up** (2–3 business days / 5–7 days / final, stops on opt-out or reply).
- AI Agent Control Centre page: status, last activity, current task, completed/failed counts, pending approvals, usage and cost; Start/Pause/Resume/Assign task/Edit instructions/History/Limits.
- Prompt-injection defences (see SECURITY.md).
- Tests: 5, 6, 7, 10, 15, 17, 18.

### Phase 4: Sales operations
- **Pending Approvals** centre: Approve, Reject, Edit, Schedule, Assign to human, Pause campaign; full record of who/what/when/final content/channel/result.
- Campaigns with owner-set limits (per day, per channel), pause switch.
- Unified Inbox (website chat first; other channels as they connect) showing channel, contact, conversation, time, assigned agent, approval status, Human/AI.
- Price book + quotation generator: QAR default, AED/SAR/USD/KWD/BHD/OMR configurable with owner-entered exchange rates; setup + monthly + add-ons; deliverables, exclusions, assumptions, timeline; PDF generation; statuses Draft → Pending Approval → Approved → Sent → Viewed → Accepted/Rejected/Expired; public quote view link with "viewed" tracking and an Accept button.
- Appointments and demo booking: public "Book a Free AI Demo" flow (service → details → AI questions → time slot) with real availability from Google Calendar (when connected) or owner-defined slots; confirmation via email; owner notification.
- Customers, projects, onboarding checklists, invoices and payment records (manual recording; no payment gateway unless the owner asks), feedback.
- Reports: daily AI Sales Manager report and weekly report from real data; dashboard charts (industry, country, source, monthly leads, funnel, revenue by service, agent and campaign performance), MRR.
- Service demo pages (restaurant ordering, AI receptionist, website chatbot, business automation) only for what is actually built and tested.
- Tests: 7, 8 (email), 11, 12, 13, 14, 15, 19.

### Phase 5: Channel integrations (each independent, each with a settings page and a live "Test connection")
1. Website chat (done in Phase 3/4).
2. Email: Resend for sending (already used) + Gmail API (OAuth) for sending from the owner's mailbox and reading replies, matched to CRM contacts; unsubscribe link + List-Unsubscribe header on marketing mail.
3. WhatsApp Business Cloud API: verified number, signed webhooks, templates for first contact, 24-hour window enforcement, human handover.
4. Meta (Facebook Page / Instagram professional account): messaging and publishing via Graph API after app review; clear "Disconnected" state otherwise.
5. LinkedIn: manual workflow (draft → copy → owner sends → mark as sent). API only if LinkedIn grants the permissions.
- Tests: 8, 9 per channel.

### Phase 6: Testing and deployment
- Automated tests: unit (scoring, dedupe, price calculations, approval rules, cost limits), integration tests against a local Supabase, Playwright end-to-end for the public site (EN/AR, mobile) and the admin flows.
- Security checks: RLS policy tests per role, secret scan of the client bundle, webhook signature tests, injection test cases.
- Vercel deployment guide, backup and restore drill, final delivery report (spec §20).
- All 22 acceptance tests.

---

## 4. What the owner needs to provide (and when)

| When | Item | Cost |
| --- | --- | --- |
| Phase 0 | Decide Supabase: pause one existing free project, or upgrade | Free, or about USD 25/month (Pro) |
| Phase 0 | Anthropic API key with a monthly spend limit set in the Console | Pay as you go |
| Phase 0 | Resend account (already supported) | Free tier |
| Phase 3 | Optional: Google Cloud project + Places API key for lead discovery | Pay per use after free allowance |
| Phase 4 | Google account for Calendar (and Gmail if used) | Free |
| Phase 5 | Meta Business verification, WhatsApp Business number not used in the WhatsApp app, message templates | Per-message fees for templates |
| Phase 5 | Meta app review for Pages/Instagram messaging | Free, takes days to weeks |
| Any | Decide whether to move Vercel to Pro (commercial use, more frequent cron) | About USD 20/month |

## 5. Estimated monthly running cost (low-volume start)

| Item | Estimate |
| --- | --- |
| Vercel Hobby / Pro | 0 / ~USD 20 |
| Supabase Free / Pro | 0 / ~USD 25 |
| Claude API (with routing + caps; e.g. 300 leads researched + 1,000 chat turns + daily reports) | roughly USD 10–40, hard-capped by the owner's monthly budget |
| Resend | 0 (free tier) |
| WhatsApp Cloud API | Inbound and in-window service replies free; template messages paid per message by country |
| Google Calendar / Gmail API | 0 |
| **Total** | **about USD 10–40 on free tiers, about USD 55–85 with Vercel Pro + Supabase Pro** |

Claude reference prices (per million tokens, input/output): Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20. Estimates in the dashboard will be shown separately from actual provider billing.

## 6. Risks and how they are handled

- **Spam / platform bans:** no automatic first contact, daily caps per channel, opt-outs enforced in the database, no unofficial WhatsApp or LinkedIn automation.
- **AI cost overrun:** pre-call budget checks, global kill switch, cheaper models for simple tasks, cached research.
- **Prompt injection from prospect websites or incoming messages:** untrusted content is isolated, tools are scoped per agent, no agent can approve or send.
- **Breaking the live site:** each phase on a branch with a Vercel preview, existing routes covered by smoke tests, tag checkpoint before merge.
- **Provider approvals take time (Meta, WhatsApp templates):** channels are independent, so the platform works without them.

## 7. Baseline checks on current `main`

Run on 10 Dec 2026 against `bcfb2f5`, in a clean clone:
- `npm ci`: OK.
- `npm run lint`: passes, no errors.
- `npm run build` (includes the type check): passes; all public, admin and API routes compile.
- Plain `tsc --noEmit` before a build reports `PageProps` missing. This is expected: Next.js 16 generates the global `PageProps` types during `next build` / `next typegen`. Phase 2 will add a `typecheck` script that runs `next typegen` first, so CI can check types on its own.

## 8. Next step

Owner approves this plan (or asks for changes). Then: Phase 0 (connect Supabase and env vars, guided) and Phase 2 on a feature branch with a preview deployment.
