-- ===========================================================================
-- SmartNexera CRM foundation (Phase 2)
--
-- Additive only: existing tables, columns and policies keep working.
--   * roles and permissions (owner / admin / sales / viewer)
--   * companies, contacts, lead sources
--   * leads extended with pipeline stage, score, consent, owner, follow-up
--   * lead activity history (notes, stage changes)
--   * communication consents and opt-outs, can_contact()
--   * notifications, audit logs (insert-only)
--   * duplicate detection helpers
-- ===========================================================================

create extension if not exists "pg_trgm" with schema extensions;

-- Supabase keeps extensions in the "extensions" schema; functions below
-- that use trigram similarity include it in their search_path.

-- ---------------------------------------------------------------------------
-- Roles and permissions
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  key text primary key check (key ~ '^[a-z_]{2,30}$'),
  label text not null,
  description text
);

insert into public.roles (key, label, description) values
  ('owner',  'Owner',  'Full control, including approvals, pricing, users and settings'),
  ('admin',  'Admin',  'Manage CRM, content and settings; cannot change roles'),
  ('sales',  'Sales',  'Work with leads, companies, contacts and the pipeline'),
  ('viewer', 'Viewer', 'Read-only access to the CRM and reports')
on conflict (key) do nothing;

create table if not exists public.role_permissions (
  role text not null references public.roles (key) on delete cascade,
  permission text not null check (permission ~ '^[a-z_]+\.[a-z_]+$'),
  primary key (role, permission)
);

insert into public.role_permissions (role, permission)
select r, p from (values
  ('owner', 'crm.read'), ('owner', 'crm.write'), ('owner', 'crm.delete'), ('owner', 'crm.import'), ('owner', 'crm.export'),
  ('owner', 'content.write'), ('owner', 'settings.write'), ('owner', 'users.manage'), ('owner', 'audit.read'),
  ('owner', 'approvals.decide'), ('owner', 'pricing.approve'),
  ('admin', 'crm.read'), ('admin', 'crm.write'), ('admin', 'crm.delete'), ('admin', 'crm.import'), ('admin', 'crm.export'),
  ('admin', 'content.write'), ('admin', 'settings.write'), ('admin', 'audit.read'),
  ('sales', 'crm.read'), ('sales', 'crm.write'), ('sales', 'crm.import'), ('sales', 'crm.export'),
  ('viewer', 'crm.read')
) as v(r, p)
on conflict do nothing;

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null references public.roles (key),
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger user_roles_updated before update on public.user_roles
  for each row execute function public.set_updated_at();

-- Everyone already in admin_users becomes an owner, so the existing admin
-- keeps full access after this migration.
insert into public.user_roles (user_id, role)
select user_id, 'owner' from public.admin_users
on conflict (user_id) do nothing;

create or replace function public.current_role_key()
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select role from public.user_roles where user_id = auth.uid()),
    case when exists (select 1 from public.admin_users where user_id = auth.uid()) then 'owner' end
  );
$$;

create or replace function public.has_permission(perm text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.role_permissions
    where role = public.current_role_key() and permission = perm
  );
$$;

-- is_admin() now means "owner or admin". Existing policies and requireAdmin()
-- keep working unchanged.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.current_role_key() in ('owner', 'admin');
$$;

-- "Staff" = any dashboard user (owner, admin, sales, viewer).
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.current_role_key() is not null;
$$;

revoke all on function public.current_role_key() from public;
revoke all on function public.has_permission(text) from public;
revoke all on function public.is_staff() from public;
grant execute on function public.current_role_key() to anon, authenticated;
grant execute on function public.has_permission(text) to anon, authenticated;
grant execute on function public.is_staff() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Lead sources
-- ---------------------------------------------------------------------------
create table if not exists public.lead_sources (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label text not null,
  is_inbound boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.lead_sources (key, label, is_inbound) values
  ('website_form',  'Website form',          true),
  ('homepage_form', 'Homepage form',         true),
  ('contact_page',  'Contact page',          true),
  ('service_page',  'Service page',          true),
  ('gcc_page',      'GCC country page',      true),
  ('chatbot',       'Website AI chat',       true),
  ('demo_booking',  'Demo booking',          true),
  ('whatsapp',      'WhatsApp',              true),
  ('email',         'Email',                 true),
  ('referral',      'Referral',              true),
  ('manual',        'Added manually',        false),
  ('csv_import',    'CSV import',            false),
  ('directory',     'Public business directory', false),
  ('google_places', 'Google Places',         false),
  ('event',         'Event / networking',    false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Normalisation helpers (used for duplicate detection)
-- ---------------------------------------------------------------------------
create or replace function public.normalize_domain(url text)
returns text
language sql immutable
as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(url, ''))), '^[a-z]+://', ''),
        '^www\.', ''),
      '[/?#:].*$', ''),
    '');
$$;

create or replace function public.normalize_company_name(name text)
returns text
language sql immutable
as $$
  select nullif(trim(regexp_replace(
    regexp_replace(lower(coalesce(name, '')),
      '\m(w\.?l\.?l|l\.?l\.?c|ltd|limited|co|company|est|establishment|trading|group|inc|fze|fzco|qpsc|qsc|spc)\M\.?', ' ', 'g'),
    '[^[:alnum:]]+', ' ', 'g')), '');
$$;

-- ---------------------------------------------------------------------------
-- Companies
-- ---------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  normalized_name text generated always as (public.normalize_company_name(name)) stored,
  website text check (char_length(website) <= 300),
  domain text generated always as (public.normalize_domain(website)) stored,
  country text check (char_length(country) <= 60),
  city text check (char_length(city) <= 80),
  industry text check (char_length(industry) <= 100),
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 200),
  address text check (char_length(address) <= 400),
  notes text check (char_length(notes) <= 8000),
  source_key text references public.lead_sources (key),
  source_detail text check (char_length(source_detail) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists companies_domain_uniq on public.companies (domain) where domain is not null;
create index if not exists companies_name_trgm on public.companies using gin (normalized_name extensions.gin_trgm_ops);
create index if not exists companies_country_idx on public.companies (country);
create trigger companies_updated before update on public.companies
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Contacts
-- ---------------------------------------------------------------------------
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete set null,
  full_name text check (char_length(full_name) <= 120),
  job_title text check (char_length(job_title) <= 120),
  email text check (char_length(email) <= 200),
  email_normalized text generated always as (nullif(lower(trim(coalesce(email, ''))), '')) stored,
  phone text check (char_length(phone) <= 40),
  -- E.164 digits without "+", filled by the application (e.g. 97450063073)
  phone_e164 text check (phone_e164 ~ '^[1-9][0-9]{6,14}$'),
  whatsapp text check (char_length(whatsapp) <= 40),
  linkedin_url text check (char_length(linkedin_url) <= 300),
  preferred_language text check (preferred_language in ('en', 'ar', 'ur')),
  notes text check (char_length(notes) <= 8000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists contacts_email_uniq on public.contacts (email_normalized) where email_normalized is not null;
create unique index if not exists contacts_phone_uniq on public.contacts (phone_e164) where phone_e164 is not null;
create index if not exists contacts_company_idx on public.contacts (company_id);
create trigger contacts_updated before update on public.contacts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Leads: pipeline, score, consent, ownership
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.sales_stage as enum (
    'new_lead', 'researching', 'qualified', 'approval_required', 'contacted',
    'responded', 'interested', 'demo_booked', 'proposal_preparing', 'proposal_sent',
    'negotiation', 'won', 'lost', 'not_interested', 'opted_out');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.consent_status as enum (
    'unknown',                 -- no basis recorded yet: no marketing contact
    'inbound_enquiry',         -- they contacted SmartNexera first
    'opted_in',                -- explicit opt-in (form tick box, written request)
    'existing_customer',
    'public_business_contact', -- published business contact; first contact needs owner approval
    'opted_out');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.billing_status as enum ('none', 'agreed', 'invoiced', 'partially_paid', 'paid');
exception when duplicate_object then null; end $$;

alter table public.leads
  alter column name drop not null,
  add column if not exists company_id uuid references public.companies (id) on delete set null,
  add column if not exists contact_id uuid references public.contacts (id) on delete set null,
  add column if not exists lead_source_key text references public.lead_sources (key),
  add column if not exists stage public.sales_stage not null default 'new_lead',
  add column if not exists stage_changed_at timestamptz not null default now(),
  add column if not exists score int check (score between 0 and 100),
  add column if not exists score_band text generated always as (
    case when score is null then null when score >= 75 then 'hot' when score >= 45 then 'warm' else 'cold' end) stored,
  add column if not exists recommended_service text check (char_length(recommended_service) <= 100),
  add column if not exists research_summary text check (char_length(research_summary) <= 8000),
  add column if not exists website text check (char_length(website) <= 300),
  add column if not exists owner_id uuid references auth.users (id) on delete set null,
  add column if not exists next_follow_up_at timestamptz,
  add column if not exists consent_status public.consent_status not null default 'unknown',
  add column if not exists lost_reason text check (char_length(lost_reason) <= 500),
  add column if not exists estimated_value numeric(12, 2) check (estimated_value is null or estimated_value >= 0),
  add column if not exists currency text not null default 'QAR' check (currency ~ '^[A-Z]{3}$'),
  add column if not exists customer_accepted_at timestamptz,
  add column if not exists billing_status public.billing_status not null default 'none',
  add column if not exists created_by uuid references auth.users (id) on delete set null;

-- A lead must have at least a person or a company.
do $$ begin
  alter table public.leads add constraint leads_name_or_company
    check (name is not null or business_name is not null or company_id is not null);
exception when duplicate_object then null; end $$;

-- Relax the old minimum name length for imported leads (names like "Al" exist).
alter table public.leads drop constraint if exists leads_name_check;
do $$ begin
  alter table public.leads add constraint leads_name_len check (name is null or char_length(name) between 1 and 120);
exception when duplicate_object then null; end $$;

create index if not exists leads_stage_idx on public.leads (stage);
create index if not exists leads_score_idx on public.leads (score desc nulls last);
create index if not exists leads_follow_up_idx on public.leads (next_follow_up_at) where next_follow_up_at is not null;
create index if not exists leads_company_idx on public.leads (company_id);
create index if not exists leads_contact_idx on public.leads (contact_id);
create index if not exists leads_owner_idx on public.leads (owner_id);
create index if not exists leads_industry_idx on public.leads (industry);

-- Legacy status <-> pipeline stage mapping
create or replace function public.stage_from_status(s public.lead_status)
returns public.sales_stage language sql immutable as $$
  select case s
    when 'new' then 'new_lead'
    when 'contacted' then 'contacted'
    when 'interested' then 'interested'
    when 'quotation_sent' then 'proposal_sent'
    when 'converted' then 'won'
    when 'lost' then 'lost'
  end::public.sales_stage;
$$;

create or replace function public.status_from_stage(s public.sales_stage)
returns public.lead_status language sql immutable as $$
  select case
    when s in ('new_lead', 'researching', 'qualified', 'approval_required') then 'new'
    when s in ('contacted', 'responded') then 'contacted'
    when s in ('interested', 'demo_booked', 'proposal_preparing', 'negotiation') then 'interested'
    when s = 'proposal_sent' then 'quotation_sent'
    when s = 'won' then 'converted'
    else 'lost'
  end::public.lead_status;
$$;

-- One-time back-fill of existing leads
update public.leads set
  stage = public.stage_from_status(status),
  lead_source_key = coalesce((select s.key from public.lead_sources s where s.key = split_part(source, ':', 1)), 'website_form'),
  consent_status = case when consent_status = 'unknown' then 'inbound_enquiry' else consent_status end
where lead_source_key is null;

-- Keep status and stage in sync, enforce the "won" rule and record history.
create or replace function public.leads_pipeline_guard()
returns trigger
language plpgsql
as $$
begin
  -- Unknown source keys never block a lead from being saved.
  if new.lead_source_key is not null and not exists (select 1 from public.lead_sources s where s.key = new.lead_source_key) then
    new.lead_source_key := null;
  end if;
  if new.lead_source_key is null then
    new.lead_source_key := coalesce(
      (select s.key from public.lead_sources s where s.key = split_part(new.source, ':', 1)),
      'website_form');
  end if;

  if tg_op = 'INSERT' then
    if new.stage = 'new_lead' and new.status <> 'new' then
      new.stage := public.stage_from_status(new.status);
    end if;
  elsif new.stage is distinct from old.stage then
    null; -- stage changed directly: derive status below
  elsif new.status is distinct from old.status then
    new.stage := public.stage_from_status(new.status); -- legacy code changed status
  end if;

  new.status := public.status_from_stage(new.stage);

  if new.stage = 'won' and (tg_op = 'INSERT' or old.stage is distinct from 'won') then
    if new.customer_accepted_at is null or new.billing_status not in ('agreed', 'invoiced', 'partially_paid', 'paid') then
      raise exception 'A lead can only be marked Won after the customer has accepted and billing is agreed or paid'
        using errcode = 'check_violation';
    end if;
  end if;

  if new.stage = 'opted_out' then
    new.consent_status := 'opted_out';
    new.next_follow_up_at := null;
  end if;

  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    new.stage_changed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists leads_pipeline_guard on public.leads;
create trigger leads_pipeline_guard before insert or update on public.leads
  for each row execute function public.leads_pipeline_guard();

-- ---------------------------------------------------------------------------
-- Lead activity (notes, stage changes, system events)
-- ---------------------------------------------------------------------------
create table if not exists public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  kind text not null check (kind in ('created', 'note', 'stage_change', 'field_change', 'import', 'merge', 'opt_out', 'system')),
  body text check (char_length(body) <= 8000),
  from_stage public.sales_stage,
  to_stage public.sales_stage,
  actor_id uuid references auth.users (id) on delete set null,
  actor_label text check (char_length(actor_label) <= 120), -- e.g. 'Website form', 'AI Sales Manager'
  created_at timestamptz not null default now()
);
create index if not exists lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);

create or replace function public.leads_activity_log()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_activities (lead_id, kind, to_stage, actor_id, actor_label, body)
    values (new.id, 'created', new.stage, auth.uid(),
            case when auth.uid() is null then coalesce(new.lead_source_key, new.source) end,
            null);
  elsif new.stage is distinct from old.stage then
    insert into public.lead_activities (lead_id, kind, from_stage, to_stage, actor_id, actor_label)
    values (new.id, 'stage_change', old.stage, new.stage, auth.uid(),
            case when auth.uid() is null then 'System' end);
  end if;
  return null;
end;
$$;

drop trigger if exists leads_activity_log on public.leads;
create trigger leads_activity_log after insert or update on public.leads
  for each row execute function public.leads_activity_log();

-- ---------------------------------------------------------------------------
-- Consent and opt-outs
-- ---------------------------------------------------------------------------
create table if not exists public.communication_consents (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts (id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp', 'phone', 'linkedin', 'facebook', 'instagram', 'sms', 'all')),
  basis public.consent_status not null,
  evidence text check (char_length(evidence) <= 1000), -- e.g. "Contact form 2026-12-10, page /en/contact"
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists consents_contact_idx on public.communication_consents (contact_id, channel);

create table if not exists public.opt_out_records (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.contacts (id) on delete set null,
  -- Kept even if the contact is deleted, so the person is never contacted again.
  email_normalized text check (char_length(email_normalized) <= 200),
  phone_e164 text check (phone_e164 ~ '^[1-9][0-9]{6,14}$'),
  channel text not null default 'all' check (channel in ('email', 'whatsapp', 'phone', 'linkedin', 'facebook', 'instagram', 'sms', 'all')),
  reason text check (char_length(reason) <= 500),
  source text not null default 'manual' check (char_length(source) <= 60), -- manual, unsubscribe_link, stop_keyword, ...
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (contact_id is not null or email_normalized is not null or phone_e164 is not null)
);
create index if not exists opt_out_contact_idx on public.opt_out_records (contact_id);
create index if not exists opt_out_email_idx on public.opt_out_records (email_normalized);
create index if not exists opt_out_phone_idx on public.opt_out_records (phone_e164);

-- Recording an opt-out moves every open lead of that contact to "opted_out".
create or replace function public.opt_out_apply()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.contact_id is not null and new.channel = 'all' then
    update public.leads set stage = 'opted_out'
    where contact_id = new.contact_id and stage not in ('won', 'opted_out');
  end if;
  return null;
end;
$$;

drop trigger if exists opt_out_apply on public.opt_out_records;
create trigger opt_out_apply after insert on public.opt_out_records
  for each row execute function public.opt_out_apply();

-- The single check every sender must call before any outbound message.
-- purpose: 'marketing' (outreach, campaigns, follow-ups) or 'service'
-- (replying to a customer's own message, booking confirmations).
create or replace function public.can_contact(p_contact_id uuid, p_channel text, p_purpose text default 'marketing')
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  c public.contacts;
  basis public.consent_status;
begin
  select * into c from public.contacts where id = p_contact_id;
  if not found then return false; end if;

  if exists (
    select 1 from public.opt_out_records o
    where (o.channel = 'all' or o.channel = p_channel)
      and (o.contact_id = c.id
        or (c.email_normalized is not null and o.email_normalized = c.email_normalized)
        or (c.phone_e164 is not null and o.phone_e164 = c.phone_e164))
  ) then
    return false;
  end if;

  if p_purpose = 'service' then
    return true;
  end if;

  select cc.basis into basis from public.communication_consents cc
  where cc.contact_id = c.id and (cc.channel = 'all' or cc.channel = p_channel)
  order by cc.created_at desc limit 1;

  -- public_business_contact allows a contact only through an owner-approved
  -- message; the approval centre (Phase 4) enforces that part.
  return coalesce(basis, 'unknown') in ('inbound_enquiry', 'opted_in', 'existing_customer', 'public_business_contact');
end;
$$;

revoke all on function public.can_contact(uuid, text, text) from public;
grant execute on function public.can_contact(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications (owner alerts)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade, -- null = all staff
  kind text not null check (char_length(kind) <= 60),
  title text not null check (char_length(title) <= 200),
  body text check (char_length(body) <= 2000),
  link text check (char_length(link) <= 300),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- New inbound leads notify staff.
create or replace function public.leads_notify()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from public.lead_sources s where s.key = new.lead_source_key and s.is_inbound) then
    insert into public.notifications (kind, title, body, link)
    values ('new_lead',
            'New enquiry: ' || coalesce(new.business_name, new.name, 'Unknown'),
            left(coalesce(new.service, '') || case when new.message is not null then ' · ' || new.message else '' end, 300),
            '/admin/leads/' || new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists leads_notify on public.leads;
create trigger leads_notify after insert on public.leads
  for each row execute function public.leads_notify();

-- ---------------------------------------------------------------------------
-- Audit log (insert-only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_label text,
  action text not null check (char_length(action) <= 60),  -- insert, update, delete, export, import, merge, login, ...
  entity text not null check (char_length(entity) <= 60),
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity, entity_id);

create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  b jsonb;
  a jsonb;
  k text;
begin
  b := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  a := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  if tg_op = 'UPDATE' then
    -- keep only changed keys to keep the log small
    for k in select jsonb_object_keys(a) loop
      if b -> k = a -> k then
        b := b - k;
        a := a - k;
      end if;
    end loop;
    if a = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_logs (actor_id, actor_label, action, entity, entity_id, before, after)
  values (auth.uid(), case when auth.uid() is null then 'system' end, lower(tg_op), tg_table_name,
          coalesce(a ->> 'id', b ->> 'id', a ->> 'key', b ->> 'key', a ->> 'user_id', b ->> 'user_id'), b, a);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['leads', 'companies', 'contacts', 'user_roles', 'role_permissions', 'pricing',
                           'services', 'site_settings', 'private_settings', 'opt_out_records', 'communication_consents']
  loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row_change()', t);
  end loop;
end $$;

-- Application events that are not row changes (exports, imports, merges).
create or replace function public.log_audit(p_action text, p_entity text, p_entity_id text default null, p_details jsonb default null)
returns void
language sql security definer set search_path = public
as $$
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  select auth.uid(), left(p_action, 60), left(p_entity, 60), left(p_entity_id, 100), p_details
  where public.is_staff();
$$;
revoke all on function public.log_audit(text, text, text, jsonb) from public;
grant execute on function public.log_audit(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Duplicate detection
-- ---------------------------------------------------------------------------
create or replace function public.find_similar_companies(p_name text, p_website text default null, p_country text default null, p_exclude uuid default null)
returns table (id uuid, name text, website text, country text, match_reason text, similarity real)
language sql stable security definer set search_path = public, extensions
as $$
  select c.id, c.name, c.website, c.country,
         case when c.domain is not null and c.domain = public.normalize_domain(p_website) then 'same_website'
              else 'similar_name' end,
         case when c.domain is not null and c.domain = public.normalize_domain(p_website) then 1::real
              else similarity(c.normalized_name, public.normalize_company_name(p_name)) end as sim
  from public.companies c
  where public.has_permission('crm.read')
    and (p_exclude is null or c.id <> p_exclude)
    and (
      (c.domain is not null and c.domain = public.normalize_domain(p_website))
      or (public.normalize_company_name(p_name) is not null
          and similarity(c.normalized_name, public.normalize_company_name(p_name)) >= 0.6
          and (p_country is null or c.country is null or lower(c.country) = lower(p_country)))
    )
  order by sim desc
  limit 5;
$$;
revoke all on function public.find_similar_companies(text, text, text, uuid) from public;
grant execute on function public.find_similar_companies(text, text, text, uuid) to authenticated;

-- Merge one company into another (moves contacts and leads), owner/admin only.
create or replace function public.merge_companies(p_keep uuid, p_merge uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.has_permission('crm.delete') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_keep = p_merge then raise exception 'cannot merge a company into itself'; end if;
  update public.contacts set company_id = p_keep where company_id = p_merge;
  update public.leads set company_id = p_keep where company_id = p_merge;
  update public.companies k set
    website = coalesce(k.website, m.website),
    country = coalesce(k.country, m.country),
    city = coalesce(k.city, m.city),
    industry = coalesce(k.industry, m.industry),
    phone = coalesce(k.phone, m.phone),
    email = coalesce(k.email, m.email),
    notes = nullif(concat_ws(E'\n\n', k.notes, m.notes), '')
  from public.companies m where k.id = p_keep and m.id = p_merge;
  delete from public.companies where id = p_merge;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'merge', 'companies', p_keep::text, jsonb_build_object('merged', p_merge));
end;
$$;
revoke all on function public.merge_companies(uuid, uuid) from public;
grant execute on function public.merge_companies(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.lead_sources enable row level security;
alter table public.companies enable row level security;
alter table public.contacts enable row level security;
alter table public.lead_activities enable row level security;
alter table public.communication_consents enable row level security;
alter table public.opt_out_records enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "staff read roles" on public.roles for select to authenticated using (public.is_staff());
create policy "staff read role permissions" on public.role_permissions for select to authenticated using (public.is_staff());
create policy "owner manage role permissions" on public.role_permissions for all to authenticated
  using (public.has_permission('users.manage')) with check (public.has_permission('users.manage'));

create policy "read own role or manage" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_permission('users.manage'));
create policy "owner manage user roles" on public.user_roles for all to authenticated
  using (public.has_permission('users.manage')) with check (public.has_permission('users.manage'));

create policy "staff read lead sources" on public.lead_sources for select to authenticated using (public.is_staff());
create policy "admins manage lead sources" on public.lead_sources for all to authenticated
  using (public.has_permission('settings.write')) with check (public.has_permission('settings.write'));

-- CRM tables: read / write / delete permissions
do $$
declare t text;
begin
  foreach t in array array['companies', 'contacts', 'communication_consents']
  loop
    execute format('create policy "crm read %1$s" on public.%1$I for select to authenticated using (public.has_permission(''crm.read''))', t);
    execute format('create policy "crm insert %1$s" on public.%1$I for insert to authenticated with check (public.has_permission(''crm.write''))', t);
    execute format('create policy "crm update %1$s" on public.%1$I for update to authenticated using (public.has_permission(''crm.write'')) with check (public.has_permission(''crm.write''))', t);
    execute format('create policy "crm delete %1$s" on public.%1$I for delete to authenticated using (public.has_permission(''crm.delete''))', t);
  end loop;
end $$;

-- Leads: replace the admin-only policy with permission-based ones.
drop policy if exists "admins manage leads" on public.leads;
create policy "crm read leads" on public.leads for select to authenticated using (public.has_permission('crm.read'));
create policy "crm insert leads" on public.leads for insert to authenticated with check (public.has_permission('crm.write'));
create policy "crm update leads" on public.leads for update to authenticated
  using (public.has_permission('crm.write')) with check (public.has_permission('crm.write'));
create policy "crm delete leads" on public.leads for delete to authenticated using (public.has_permission('crm.delete'));

-- Conversations / messages: staff with CRM read can view.
drop policy if exists "admins manage conversations" on public.conversations;
drop policy if exists "admins manage messages" on public.messages;
create policy "crm read conversations" on public.conversations for select to authenticated using (public.has_permission('crm.read'));
create policy "crm write conversations" on public.conversations for all to authenticated
  using (public.has_permission('crm.delete')) with check (public.has_permission('crm.delete'));
create policy "crm read messages" on public.messages for select to authenticated using (public.has_permission('crm.read'));
create policy "crm write messages" on public.messages for all to authenticated
  using (public.has_permission('crm.delete')) with check (public.has_permission('crm.delete'));

-- Activities: anyone with write can add notes; nobody edits history.
create policy "crm read activities" on public.lead_activities for select to authenticated using (public.has_permission('crm.read'));
create policy "crm add notes" on public.lead_activities for insert to authenticated
  with check (public.has_permission('crm.write') and kind = 'note' and actor_id = auth.uid());

-- Opt-outs: anyone with CRM write can record one; only owners can remove one.
create policy "crm read opt outs" on public.opt_out_records for select to authenticated using (public.has_permission('crm.read'));
create policy "crm add opt outs" on public.opt_out_records for insert to authenticated with check (public.has_permission('crm.write'));
create policy "owner delete opt outs" on public.opt_out_records for delete to authenticated using (public.has_permission('users.manage'));

create policy "read own notifications" on public.notifications for select to authenticated
  using (public.is_staff() and (user_id is null or user_id = auth.uid()));
create policy "mark own notifications" on public.notifications for update to authenticated
  using (public.is_staff() and (user_id is null or user_id = auth.uid()))
  with check (public.is_staff() and (user_id is null or user_id = auth.uid()));

-- Audit logs: read with permission; no insert/update/delete policies, so
-- rows are written only by the security-definer functions above.
create policy "read audit logs" on public.audit_logs for select to authenticated using (public.has_permission('audit.read'));
