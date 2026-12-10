# SmartNexera Platform Architecture (proposed)

One Next.js application on Vercel, one Supabase project. No second website, no new framework.

```
                ┌──────────────────────── Vercel (Next.js 16) ───────────────────────┐
 Visitors ───▶  │ Public site  /[locale]/...   (existing, EN/AR)                     │
                │   chat widget, lead forms, Book a Free AI Demo, quote view page   │
                │                                                                    │
 Owner ──────▶  │ Owner dashboard  /admin/...  (server components + server actions) │
                │                                                                    │
                │ API routes                                                         │
                │   /api/chat            website sales conversation (streaming)     │
                │   /api/leads           forms (existing)                           │
                │   /api/demo            booking                                    │
                │   /api/webhooks/{whatsapp,meta,gmail,resend}  signed webhooks     │
                │   /api/jobs/run        job worker (secret-protected)              │
                └───────────────┬───────────────────────────────┬───────────────────┘
                                │ service-role (server only)    │ HTTPS
                ┌───────────────▼──────────────┐   ┌────────────▼─────────────────────┐
                │ Supabase                      │   │ Providers (via adapters)          │
                │  Postgres + RLS               │   │  Claude API (Haiku/Opus 5.5)      │
                │  Auth (owner/admin/sales)     │   │  Resend, Gmail API                │
                │  Storage (quotes PDF, assets) │   │  WhatsApp Cloud API, Meta Graph   │
                │  Cron (pg_cron + pg_net) ─────┼──▶│  Google Calendar, Places (opt.)   │
                └───────────────────────────────┘   └──────────────────────────────────┘
```

## Source layout (additions to the current `src/`)

```
src/
  app/admin/(dashboard)/
    overview, agents-team, lead-finder, research, crm, pipeline, inbox,
    approvals, campaigns, appointments, quotations, customers, projects,
    services-pricing, marketing, reports, integrations, settings, audit
  app/api/jobs/run/route.ts        job worker
  app/api/webhooks/*/route.ts      inbound channels
  app/(site)/[locale]/book-demo/   public demo booking
  app/(site)/[locale]/demos/*      service demo pages (only tested ones)
  app/q/[token]/                   public quotation view (unguessable token)
  server/                          server-only domain logic (no UI)
    crm/          companies, contacts, leads, dedupe, import/export, pipeline rules
    approvals/    create, decide, guard (canSend)
    quotes/       price book, calculator, PDF
    reports/      daily/weekly, dashboard queries
    audit/        audit log writer
  agents/                          AI orchestration
    runtime.ts    task claim, run, retry, logging
    budget.ts     limits, cost estimate, kill switch
    router.ts     model selection per task type
    sales-manager.ts lead-gen.ts research.ts scoring.ts outreach.ts
    conversation.ts demo.ts quotation.ts follow-up.ts marketing.ts onboarding.ts analytics.ts
    prompts/      versioned system prompts
  integrations/                    provider adapters
    ai/          AIProvider  → anthropic.ts
    email/       EmailProvider → resend.ts, gmail.ts
    messaging/   MessagingChannel → whatsapp-cloud.ts, meta.ts, website.ts, linkedin-manual.ts
    calendar/    CalendarProvider → google.ts, manual-slots.ts
    places/      LeadSource → csv.ts, manual.ts, google-places.ts
```

Separation required by the spec: frontend = `app/` + `components/`; backend = `server/` + API routes; database = `supabase/migrations`; AI orchestration = `agents/`; integrations = `integrations/`; background jobs = `agents/runtime.ts` + `/api/jobs/run`; reporting = `server/reports`.

## Background jobs

- `agent_tasks` is the queue (status `queued → running → succeeded | failed | needs_approval | cancelled`, attempts, `run_after`, `dedupe_key` unique).
- Supabase Cron calls `POST /api/jobs/run` every 5 minutes (configurable) with a secret header. The worker claims up to N tasks with `FOR UPDATE SKIP LOCKED`, runs each within the Vercel function time limit, and records results. Long jobs are split into steps.
- Schedules: Sales Manager daily plan (07:00 Qatar), follow-up scan (hourly), daily report (19:00), weekly report (Sunday 08:00), inbox sync (every 5 min where polling is needed).
- If cron is down, nothing breaks: the owner can press "Run now" in the Agent Control Centre.

## AI orchestration

- **Sales Manager** reads pipeline state and creates tasks for specialists. It never calls external channels itself.
- Each agent has: system prompt (versioned, editable by owner), allowed tools (narrow, server-side functions), model tier, limits.
- Agents cannot send anything. "Send" tools only create `approval_requests`. The single sending path (`server/approvals/dispatch.ts`) checks approval status, consent, opt-out, channel connection and campaign pause before it calls an adapter.
- Model routing: `simple` (classify, score, extract, translate short text) → Haiku 5.5; `complex` (research summary, outreach copy, sales chat, quotation wording, reports) → Opus 5.5. Per-agent override in settings.
- Every call records input/output/cached tokens and the estimated cost in `agent_activity_logs`.

## Auth and access

- Supabase Auth (email + password, optional TOTP MFA for owner).
- `user_roles` + `role_permissions` drive both UI and RLS (`has_permission('leads.write')`). The existing `is_admin()` keeps working (owner/admin → true) so nothing breaks during migration.
- Public pages use the anon key and can only read published content. Every private write goes through server actions or API routes that check permission server-side.

## Internationalisation

Existing dictionaries (`en`, `ar`, `ur`-ready) are reused for public pages and for message drafts (outreach drafts store `language`). The owner dashboard is English first, with the structure ready for Arabic.
