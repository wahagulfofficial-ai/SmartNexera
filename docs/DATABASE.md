# SmartNexera Database Design (proposed)

Supabase Postgres. All tables: `id uuid pk`, `created_at`, `updated_at` (trigger), RLS enabled. Existing migrations stay untouched; changes come in new, additive migrations. Seed/demo data lives in `supabase/seed.dev.sql`, which is never run in production.

## Mapping from the spec's 29 tables

| Spec table | Plan |
| --- | --- |
| users | Supabase `auth.users` + new `profiles` (name, role, locale) |
| roles_permissions | new `roles`, `role_permissions`, `user_roles`. `admin_users` kept and back-filled as `owner` |
| companies | new. Unique on normalised domain; index on `lower(name), country` |
| contacts | new. Unique on normalised email and on E.164 phone (when present) |
| leads | **existing table extended**: `company_id`, `contact_id`, `stage`, `score`, `score_band`, `recommended_service`, `research_summary`, `owner_id`, `next_follow_up_at`, `consent_status`, `lost_reason`, `lead_source_id`. Old columns kept |
| lead_sources | new (website_form, chatbot, csv_import, manual, google_places, referral, whatsapp, …) |
| lead_research | new: `facts jsonb` (verified, with source URL), `observations jsonb` (AI, labelled), `opportunities`, `model`, `cached_until` |
| lead_scores | new: score history with factor breakdown and rule version |
| conversations | **existing, extended**: `channel`, `contact_id`, `lead_id`, `assigned_agent`, `handled_by` (ai/human), `status`, `external_thread_id`, `last_inbound_at` (WhatsApp 24h window) |
| messages | **existing, extended**: `direction`, `channel`, `approval_request_id`, `delivery_status`, `external_id`, `author` (ai/human/customer), `role` check widened |
| communication_consents | new: contact, channel, basis (inbound enquiry, opt-in form, existing customer, public business contact), evidence, date |
| opt_out_records | new: contact/email/phone, channel or all, source, date. Checked by DB function `can_contact()` |
| campaigns | new: channel, audience filter, daily limit, status (draft/active/paused/finished), approval |
| campaign_drafts | new: per contact message drafts in EN/AR, linked to approval |
| approval_requests | new: type, payload, proposed_content, final_content, status, requested_by_agent, decided_by, decided_at, channel, scheduled_for, result |
| agent_tasks | new: queue (see ARCHITECTURE.md), `dedupe_key` unique |
| agent_activity_logs | new: agent, task, model, tokens in/out/cached, est_cost_usd, outcome, error |
| services | **existing, extended**: `setup_price`, `monthly_price`, `delivery_days`, `terms`, `addons jsonb`, `currency` |
| price_book | new: line items per service (setup, monthly, add-on), currency, valid_from/to, approved_by. Public `pricing` table kept for the public pricing page |
| quotations, quotation_items | new: number, currency, fx_rate, totals, deliverables, exclusions, assumptions, timeline, status (8 values), `view_token`, viewed_at, accepted_at, valid_until, pdf_path |
| appointments | new: lead, service, start/end, timezone, calendar_event_id, status, notes |
| projects | new: customer company, quotation, status, onboarding checklist, tasks jsonb |
| invoices, payments | new: manual recording (amount, currency, status, method, reference) |
| customer_feedback | new |
| integrations | new: provider, status (connected/disconnected/error), last_checked, non-secret config. **Tokens stored encrypted** (pgsodium/Vault) or as env vars, never readable by the browser |
| notifications | new: owner alerts (hot lead, demo booked, approval waiting, integration failure, budget threshold) |
| audit_logs | new: actor, action, entity, before/after, IP hash, time. Insert-only (no update/delete policy) |

Also: `agent_configs` (per agent instructions, model tier, limits, status), `ai_budget` (daily/monthly caps, kill switch), `exchange_rates`, `scoring_rules`.

## Pipeline stages

Enum `sales_stage`: new_lead, researching, qualified, approval_required, contacted, responded, interested, demo_booked, proposal_preparing, proposal_sent, negotiation, won, lost, not_interested, opted_out.

Existing `lead_status` values are mapped once: new→new_lead, contacted→contacted, interested→interested, quotation_sent→proposal_sent, converted→won, lost→lost. The old `status` column stays (kept in sync by trigger) until the new UI is confirmed, then it can be retired.

`won` is blocked by a check trigger unless the lead has an accepted quotation and a payment or agreed billing status.

## Duplicate rules

1. Same normalised website domain → same company.
2. Same email (lower-case) or same phone (E.164) → same contact.
3. Similar company name (trigram similarity ≥ 0.85) in the same country → flagged as possible duplicate for the owner to merge; never auto-merged.

## Indexes

Stage, score, country, industry, owner, next_follow_up_at, created_at on leads; channel + last message time on conversations; status + run_after on agent_tasks; status on approval_requests; GIN trigram on company name.

## Retention

Chat transcripts with no lead: deleted after 180 days. Opted-out contacts: personal fields removed, opt-out record kept (hash) so they are never contacted again. Audit logs: 2 years. All configurable. A "delete contact" action removes the person's data across tables and writes an audit entry.

## Backups

Supabase Free has no point-in-time recovery. A weekly `pg_dump` to private storage (GitHub Action or Supabase CLI, free) plus a manual "Export all data" button. Pro plan adds daily backups.
