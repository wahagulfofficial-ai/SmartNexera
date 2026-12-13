-- ===========================================================================
-- SmartNexera AI Personal Assistant SaaS (multi-company workspaces)
--
-- Additive only. Nothing here changes the existing website, CRM or admin
-- tables. All new tables use the workspace_ / assistant_ / saas_ prefixes so
-- they never clash with the CRM's companies, conversations or audit_logs.
--
--   * saas_plans                 configurable plan (price, unit, trial days)
--   * workspaces                 one row per customer company (tenant)
--   * workspace_subscriptions    trial / subscription state per workspace
--   * workspace_departments      departments inside a workspace
--   * workspace_job_roles        custom office roles per workspace
--   * workspace_members          users in a workspace (access + job role)
--   * workspace_invitations      email invitations (hashed tokens)
--   * assistant_conversations    private AI chats (owner-only)
--   * assistant_messages
--   * workspace_tasks            personal and team tasks
--   * workspace_usage_records    AI usage per user (tokens), for cost tracking
--   * workspace_audit_logs       billing, permission and admin actions
--
-- Tenant isolation: every row carries workspace_id and every policy checks
-- membership through security-definer helpers. Private conversations are
-- readable only by their author: not by managers, workspace owners or
-- SmartNexera platform admins.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Plans (one plan at launch; the owner can change it in /admin)
-- ---------------------------------------------------------------------------
create table if not exists public.saas_plans (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  price_cents integer check (price_cents is null or price_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  billing_unit text not null default 'per_active_user' check (billing_unit in ('per_active_user', 'per_workspace')),
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year')),
  trial_days integer not null default 30 check (trial_days between 0 and 90),
  grace_days integer not null default 7 check (grace_days between 0 and 60),
  read_only_days integer not null default 60 check (read_only_days between 0 and 365),
  tax_note text check (char_length(tax_note) <= 300),
  checkout_enabled boolean not null default false,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger saas_plans_updated before update on public.saas_plans
  for each row execute function public.set_updated_at();

-- Launch offer from the owner's brief: 30 days free, then USD 5 per active
-- user per month. Checkout stays disabled until the payment provider,
-- jurisdiction, tax and legal terms are confirmed.
insert into public.saas_plans (key, name, price_cents, currency, billing_unit, billing_interval, trial_days, tax_note)
values ('assistant_standard', 'SmartNexera AI Assistant', 500, 'USD', 'per_active_user', 'month', 30,
        'Prices exclude any taxes that apply in your country. Taxes, if any, are shown before checkout.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Workspaces
-- ---------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  industry text not null check (industry in (
    'maintenance', 'construction', 'engineering', 'trading', 'facilities_management', 'general_office', 'other')),
  country text check (char_length(country) <= 60),
  time_zone text not null default 'Asia/Qatar' check (char_length(time_zone) <= 60),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ar', 'ur', 'hi')),
  company_size text check (company_size in ('1-10', '11-50', '51-200', '201-500', '500+')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger workspaces_updated before update on public.workspaces
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_subscriptions (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  plan_key text not null references public.saas_plans (key),
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  current_period_end timestamptz,
  grace_until timestamptz,
  -- Payment provider references only. Never card data.
  provider text check (char_length(provider) <= 30),
  provider_customer_id text check (char_length(provider_customer_id) <= 120),
  provider_subscription_id text check (char_length(provider_subscription_id) <= 120),
  updated_at timestamptz not null default now()
);
create trigger workspace_subscriptions_updated before update on public.workspace_subscriptions
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_departments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index if not exists workspace_departments_name_uniq on public.workspace_departments (workspace_id, lower(name));

create table if not exists public.workspace_job_roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null check (key ~ '^custom_[a-z0-9_]{2,40}$'),
  label text not null check (char_length(label) between 2 and 80),
  responsibilities text check (char_length(responsibilities) <= 1500),
  created_at timestamptz not null default now(),
  unique (workspace_id, key)
);

-- Built-in job roles (assistant personas). Custom ones start with custom_.
create or replace function public.is_valid_job_role(ws uuid, job_role text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select job_role in ('ceo', 'general_manager', 'department_manager', 'project_manager', 'supervisor',
                      'engineer', 'technician', 'hr_admin', 'procurement', 'finance', 'sales_service', 'other')
      or exists (select 1 from public.workspace_job_roles r where r.workspace_id = ws and r.key = job_role);
$$;

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  access_role text not null check (access_role in ('owner', 'admin', 'manager', 'employee')),
  job_role text not null default 'other' check (char_length(job_role) <= 50),
  department_id uuid references public.workspace_departments (id) on delete set null,
  full_name text check (char_length(full_name) <= 120),
  title text check (char_length(title) <= 120),
  status text not null default 'active' check (status in ('active', 'deactivated')),
  joined_at timestamptz not null default now(),
  deactivated_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create trigger workspace_members_updated before update on public.workspace_members
  for each row execute function public.set_updated_at();
-- Phase 1: one active workspace per user. Multi-workspace users need an
-- explicit workspace switcher and are deliberately not supported yet.
create unique index if not exists workspace_members_one_active on public.workspace_members (user_id) where status = 'active';
create index if not exists workspace_members_ws_idx on public.workspace_members (workspace_id, status);

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  access_role text not null check (access_role in ('admin', 'manager', 'employee')),
  job_role text not null default 'other' check (char_length(job_role) <= 50),
  department_id uuid references public.workspace_departments (id) on delete set null,
  full_name text check (char_length(full_name) <= 120),
  token_hash text not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists workspace_invitations_ws_idx on public.workspace_invitations (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Assistant data
-- ---------------------------------------------------------------------------
create table if not exists public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text check (char_length(title) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger assistant_conversations_updated before update on public.assistant_conversations
  for each row execute function public.set_updated_at();
create index if not exists assistant_conversations_user_idx on public.assistant_conversations (workspace_id, user_id, updated_at desc);

create table if not exists public.assistant_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 20000),
  created_at timestamptz not null default now()
);
create index if not exists assistant_messages_conv_idx on public.assistant_messages (conversation_id, id);

create table if not exists public.workspace_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  assignee_id uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  notes text check (char_length(notes) <= 4000),
  due_at timestamptz,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'open' check (status in ('open', 'done')),
  visibility text not null default 'private' check (visibility in ('private', 'team')),
  source text not null default 'manual' check (source in ('manual', 'assistant')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger workspace_tasks_updated before update on public.workspace_tasks
  for each row execute function public.set_updated_at();
create index if not exists workspace_tasks_ws_idx on public.workspace_tasks (workspace_id, status, due_at);

create table if not exists public.workspace_usage_records (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null default 'ai_message' check (kind in ('ai_message')),
  model text check (char_length(model) <= 80),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now()
);
create index if not exists workspace_usage_ws_idx on public.workspace_usage_records (workspace_id, created_at desc);

create table if not exists public.workspace_audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  actor_id uuid,
  actor_kind text not null default 'member' check (actor_kind in ('member', 'platform_admin', 'system')),
  action text not null check (char_length(action) <= 60),
  target text check (char_length(target) <= 200),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists workspace_audit_ws_idx on public.workspace_audit_logs (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers (security definer so policies don't recurse through RLS)
-- ---------------------------------------------------------------------------
create or replace function public.ws_role(ws uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select m.access_role from public.workspace_members m
  where m.workspace_id = ws and m.user_id = auth.uid() and m.status = 'active';
$$;

create or replace function public.ws_is_member(ws uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select public.ws_role(ws) is not null; $$;

create or replace function public.ws_is_admin(ws uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.ws_role(ws) in ('owner', 'admin'), false); $$;

-- Effective subscription status: a trial past its end date is "expired"
-- even before any background job runs. Server time only.
create or replace function public.ws_effective_status(ws uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when w.status = 'suspended' then 'suspended'
    when s.status = 'trialing' and now() >= s.trial_ends_at then 'expired'
    when s.status = 'past_due' and s.grace_until is not null and now() >= s.grace_until then 'expired'
    else s.status
  end
  from public.workspaces w
  join public.workspace_subscriptions s on s.workspace_id = w.id
  where w.id = ws;
$$;

-- Writes and AI requests are allowed only while the workspace is in trial,
-- paid, or inside the payment grace period. Expired workspaces stay readable.
create or replace function public.ws_can_write(ws uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.ws_is_member(ws)
     and coalesce(public.ws_effective_status(ws) in ('trialing', 'active', 'past_due'), false);
$$;

create or replace function public.ws_audit(ws uuid, p_action text, p_target text, p_details jsonb, p_kind text default 'member')
returns void
language sql security definer set search_path = public
as $$
  insert into public.workspace_audit_logs (workspace_id, actor_id, actor_kind, action, target, details)
  values (ws, auth.uid(), p_kind, p_action, left(p_target, 200), coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.ws_audit(uuid, text, text, jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPCs: every membership change goes through these, never direct writes
-- ---------------------------------------------------------------------------

-- Creates a workspace for the signed-in, email-verified user, makes them the
-- owner and starts the trial using the plan's trial length (server time).
create or replace function public.create_workspace(
  p_name text, p_industry text, p_country text, p_time_zone text, p_language text,
  p_company_size text, p_full_name text, p_job_role text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ws uuid;
  plan public.saas_plans;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'email_not_verified' using errcode = '28000';
  end if;
  if exists (select 1 from public.workspace_members where user_id = uid and status = 'active') then
    raise exception 'already_in_workspace' using errcode = '23505';
  end if;
  select * into plan from public.saas_plans where key = 'assistant_standard' and is_active;
  if plan.key is null then raise exception 'no_active_plan'; end if;

  insert into public.workspaces (name, industry, country, time_zone, preferred_language, company_size, created_by)
  values (trim(p_name), p_industry, nullif(trim(p_country), ''), coalesce(nullif(p_time_zone, ''), 'Asia/Qatar'),
          coalesce(nullif(p_language, ''), 'en'), nullif(p_company_size, ''), uid)
  returning id into ws;

  insert into public.workspace_members (workspace_id, user_id, access_role, job_role, full_name)
  values (ws, uid, 'owner',
          case when public.is_valid_job_role(ws, p_job_role) then p_job_role else 'ceo' end,
          nullif(trim(p_full_name), ''));

  insert into public.workspace_subscriptions (workspace_id, plan_key, status, trial_started_at, trial_ends_at)
  values (ws, plan.key, 'trialing', now(), now() + make_interval(days => plan.trial_days));

  perform public.ws_audit(ws, 'workspace.create', p_name, jsonb_build_object('trial_days', plan.trial_days));
  return ws;
end;
$$;

create or replace function public.update_workspace_settings(
  ws uuid, p_name text, p_industry text, p_country text, p_time_zone text, p_language text, p_company_size text
)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.ws_is_admin(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.workspaces set
    name = trim(p_name), industry = p_industry, country = nullif(trim(p_country), ''),
    time_zone = coalesce(nullif(p_time_zone, ''), time_zone),
    preferred_language = coalesce(nullif(p_language, ''), preferred_language),
    company_size = nullif(p_company_size, '')
  where id = ws;
  perform public.ws_audit(ws, 'workspace.settings', p_name, '{}'::jsonb);
end;
$$;

-- Returns the plain token once; only its SHA-256 hash is stored.
create or replace function public.create_invitation(
  ws uuid, p_email text, p_access_role text, p_job_role text, p_department uuid, p_full_name text
)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  caller_role text := public.ws_role(ws);
  token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  em text := lower(trim(p_email));
begin
  if caller_role not in ('owner', 'admin') or caller_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_access_role not in ('admin', 'manager', 'employee') then raise exception 'invalid_role'; end if;
  if p_access_role = 'admin' and caller_role <> 'owner' then
    raise exception 'only_owner_can_invite_admin' using errcode = '42501';
  end if;
  if not public.is_valid_job_role(ws, p_job_role) then raise exception 'invalid_job_role'; end if;
  if p_department is not null and not exists (
    select 1 from public.workspace_departments where id = p_department and workspace_id = ws) then
    raise exception 'invalid_department';
  end if;
  if exists (
    select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
    where m.workspace_id = ws and m.status = 'active' and lower(u.email) = em) then
    raise exception 'already_member' using errcode = '23505';
  end if;

  -- A new invitation replaces any pending one for the same email.
  update public.workspace_invitations set revoked_at = now()
  where workspace_id = ws and email = em and accepted_at is null and revoked_at is null;

  insert into public.workspace_invitations (workspace_id, email, access_role, job_role, department_id, full_name, token_hash, invited_by)
  values (ws, em, p_access_role, p_job_role, p_department, nullif(trim(p_full_name), ''),
          encode(sha256(convert_to(token, 'UTF8')), 'hex'), auth.uid());

  perform public.ws_audit(ws, 'invitation.create', em, jsonb_build_object('access_role', p_access_role, 'job_role', p_job_role));
  return token;
end;
$$;

create or replace function public.revoke_invitation(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare ws uuid;
begin
  select workspace_id into ws from public.workspace_invitations where id = p_id;
  if ws is null or not public.ws_is_admin(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.workspace_invitations set revoked_at = now() where id = p_id and accepted_at is null;
  perform public.ws_audit(ws, 'invitation.revoke', p_id::text, '{}'::jsonb);
end;
$$;

-- Joins the workspace if the token is valid and the signed-in user's
-- verified email matches the invited address.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  inv public.workspace_invitations;
  user_email text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select lower(email) into user_email from auth.users where id = uid and email_confirmed_at is not null;
  if user_email is null then raise exception 'email_not_verified' using errcode = '28000'; end if;

  select * into inv from public.workspace_invitations
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;
  if inv.id is null or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at <= now() then
    raise exception 'invalid_invitation';
  end if;
  if inv.email <> user_email then raise exception 'email_mismatch' using errcode = '42501'; end if;
  if exists (select 1 from public.workspace_members where user_id = uid and status = 'active') then
    raise exception 'already_in_workspace' using errcode = '23505';
  end if;

  insert into public.workspace_members (workspace_id, user_id, access_role, job_role, department_id, full_name)
  values (inv.workspace_id, uid, inv.access_role, inv.job_role, inv.department_id, inv.full_name)
  on conflict (workspace_id, user_id) do update
    set access_role = excluded.access_role, job_role = excluded.job_role, department_id = excluded.department_id,
        status = 'active', deactivated_at = null;

  update public.workspace_invitations set accepted_at = now(), accepted_by = uid where id = inv.id;
  perform public.ws_audit(inv.workspace_id, 'invitation.accept', inv.email, '{}'::jsonb);
  return inv.workspace_id;
end;
$$;

-- Role, job role, department and status changes. Nobody can change their own
-- access role or deactivate themselves; only the owner manages admins; the
-- owner row cannot be changed here (ownership transfer is a separate flow).
create or replace function public.update_member(
  p_member uuid, p_access_role text, p_job_role text, p_department uuid, p_status text, p_title text
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m public.workspace_members;
  caller_role text;
begin
  select * into m from public.workspace_members where id = p_member for update;
  if m.id is null then raise exception 'not_found'; end if;
  caller_role := public.ws_role(m.workspace_id);
  if caller_role is null or caller_role not in ('owner', 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if m.user_id = auth.uid() and (p_access_role is distinct from m.access_role or p_status is distinct from m.status) then
    raise exception 'cannot_change_own_role' using errcode = '42501';
  end if;
  if m.access_role = 'owner' and (p_access_role <> 'owner' or p_status <> 'active') then
    raise exception 'owner_is_protected' using errcode = '42501';
  end if;
  if m.access_role <> 'owner' and p_access_role = 'owner' then
    raise exception 'owner_is_protected' using errcode = '42501';
  end if;
  if caller_role <> 'owner' and (m.access_role = 'admin' or p_access_role = 'admin') and m.user_id <> auth.uid() then
    raise exception 'only_owner_manages_admins' using errcode = '42501';
  end if;
  if p_access_role not in ('owner', 'admin', 'manager', 'employee') or p_status not in ('active', 'deactivated') then
    raise exception 'invalid_value';
  end if;
  if not public.is_valid_job_role(m.workspace_id, p_job_role) then raise exception 'invalid_job_role'; end if;
  if p_department is not null and not exists (
    select 1 from public.workspace_departments where id = p_department and workspace_id = m.workspace_id) then
    raise exception 'invalid_department';
  end if;

  update public.workspace_members set
    access_role = p_access_role, job_role = p_job_role, department_id = p_department,
    title = nullif(trim(p_title), ''),
    status = p_status,
    deactivated_at = case when p_status = 'deactivated' and m.status = 'active' then now()
                          when p_status = 'active' then null else deactivated_at end
  where id = p_member;

  perform public.ws_audit(m.workspace_id, 'member.update', m.user_id::text, jsonb_build_object(
    'from', jsonb_build_object('access_role', m.access_role, 'job_role', m.job_role, 'status', m.status),
    'to', jsonb_build_object('access_role', p_access_role, 'job_role', p_job_role, 'status', p_status)));
end;
$$;

-- Each member can update their own display name and title (not role).
create or replace function public.update_my_profile(ws uuid, p_full_name text, p_title text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update public.workspace_members set full_name = nullif(trim(p_full_name), ''), title = nullif(trim(p_title), '')
  where workspace_id = ws and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
end;
$$;

create or replace function public.upsert_department(ws uuid, p_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare d uuid;
begin
  if not public.ws_is_admin(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.workspace_departments (workspace_id, name) values (ws, trim(p_name))
  on conflict (workspace_id, lower(name)) do update set name = excluded.name
  returning id into d;
  perform public.ws_audit(ws, 'department.upsert', p_name, '{}'::jsonb);
  return d;
end;
$$;

create or replace function public.add_custom_job_role(ws uuid, p_label text, p_responsibilities text)
returns text
language plpgsql security definer set search_path = public
as $$
declare k text;
begin
  if not public.ws_is_admin(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  k := 'custom_' || left(trim(both '_' from regexp_replace(lower(p_label), '[^a-z0-9]+', '_', 'g')), 40);
  if char_length(k) < 9 then k := 'custom_role_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6); end if;
  insert into public.workspace_job_roles (workspace_id, key, label, responsibilities)
  values (ws, k, trim(p_label), nullif(trim(p_responsibilities), ''))
  on conflict (workspace_id, key) do update set label = excluded.label, responsibilities = excluded.responsibilities;
  perform public.ws_audit(ws, 'job_role.upsert', k, '{}'::jsonb);
  return k;
end;
$$;

-- Platform owner actions (SmartNexera admins). Always need a reason; audited.
create or replace function public.platform_extend_trial(ws uuid, p_days integer, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_days not between 1 and 90 then raise exception 'invalid_days'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'reason_required'; end if;
  update public.workspace_subscriptions
  set trial_ends_at = greatest(trial_ends_at, now()) + make_interval(days => p_days),
      status = case when status in ('trialing', 'expired') then 'trialing' else status end
  where workspace_id = ws and status in ('trialing', 'expired');
  if not found then raise exception 'not_in_trial'; end if;
  perform public.ws_audit(ws, 'platform.extend_trial', ws::text, jsonb_build_object('days', p_days, 'reason', trim(p_reason)), 'platform_admin');
end;
$$;

create or replace function public.platform_set_workspace_status(ws uuid, p_status text, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'invalid_status'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'reason_required'; end if;
  update public.workspaces set status = p_status where id = ws;
  if not found then raise exception 'not_found'; end if;
  perform public.ws_audit(ws, 'platform.set_status', p_status, jsonb_build_object('reason', trim(p_reason)), 'platform_admin');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.is_valid_job_role(uuid, text)', 'public.ws_role(uuid)', 'public.ws_is_member(uuid)', 'public.ws_is_admin(uuid)',
    'public.ws_effective_status(uuid)', 'public.ws_can_write(uuid)',
    'public.create_workspace(text, text, text, text, text, text, text, text)',
    'public.update_workspace_settings(uuid, text, text, text, text, text, text)',
    'public.create_invitation(uuid, text, text, text, uuid, text)', 'public.revoke_invitation(uuid)',
    'public.accept_invitation(text)', 'public.update_member(uuid, text, text, uuid, text, text)',
    'public.update_my_profile(uuid, text, text)', 'public.upsert_department(uuid, text)',
    'public.add_custom_job_role(uuid, text, text)',
    'public.platform_extend_trial(uuid, integer, text)', 'public.platform_set_workspace_status(uuid, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.saas_plans enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_subscriptions enable row level security;
alter table public.workspace_departments enable row level security;
alter table public.workspace_job_roles enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.workspace_tasks enable row level security;
alter table public.workspace_usage_records enable row level security;
alter table public.workspace_audit_logs enable row level security;

-- Plans: anyone can read active plans (pricing page); platform admins edit.
create policy "read active plans" on public.saas_plans for select using (is_active or public.is_admin());
create policy "platform admins edit plans" on public.saas_plans for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Workspace metadata: members, and platform admins (metadata only).
-- Writes go through the RPCs above.
create policy "members read workspace" on public.workspaces for select to authenticated
  using (public.ws_is_member(id) or public.is_admin());
create policy "members read subscription" on public.workspace_subscriptions for select to authenticated
  using (public.ws_is_member(workspace_id) or public.is_admin());
create policy "members read departments" on public.workspace_departments for select to authenticated
  using (public.ws_is_member(workspace_id));
create policy "members read job roles" on public.workspace_job_roles for select to authenticated
  using (public.ws_is_member(workspace_id));
create policy "members read members" on public.workspace_members for select to authenticated
  using (public.ws_is_member(workspace_id) or user_id = auth.uid() or public.is_admin());
create policy "admins read invitations" on public.workspace_invitations for select to authenticated
  using (public.ws_is_admin(workspace_id));

-- Private conversations: the author only. No manager, owner or platform
-- admin policy on purpose.
create policy "author reads conversations" on public.assistant_conversations for select to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id));
create policy "author creates conversations" on public.assistant_conversations for insert to authenticated
  with check (user_id = auth.uid() and public.ws_can_write(workspace_id));
create policy "author updates conversations" on public.assistant_conversations for update to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id))
  with check (user_id = auth.uid() and public.ws_is_member(workspace_id));
create policy "author deletes conversations" on public.assistant_conversations for delete to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id));

create policy "author reads messages" on public.assistant_messages for select to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id));
create policy "author writes messages" on public.assistant_messages for insert to authenticated
  with check (
    user_id = auth.uid() and public.ws_can_write(workspace_id)
    and exists (select 1 from public.assistant_conversations c
                where c.id = conversation_id and c.user_id = auth.uid() and c.workspace_id = assistant_messages.workspace_id)
  );

-- Tasks: private tasks are visible to their creator and assignee; team tasks
-- to every member of the workspace.
create policy "members read tasks" on public.workspace_tasks for select to authenticated
  using (public.ws_is_member(workspace_id)
         and (created_by = auth.uid() or assignee_id = auth.uid() or visibility = 'team'));
create policy "members create tasks" on public.workspace_tasks for insert to authenticated
  with check (
    created_by = auth.uid() and public.ws_can_write(workspace_id)
    and (assignee_id is null or exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_tasks.workspace_id and m.user_id = assignee_id and m.status = 'active'))
  );
create policy "creator or assignee updates tasks" on public.workspace_tasks for update to authenticated
  using (public.ws_can_write(workspace_id) and (created_by = auth.uid() or assignee_id = auth.uid()))
  with check (public.ws_can_write(workspace_id) and (created_by = auth.uid() or assignee_id = auth.uid())
    and (assignee_id is null or exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_tasks.workspace_id and m.user_id = assignee_id and m.status = 'active')));
create policy "creator deletes tasks" on public.workspace_tasks for delete to authenticated
  using (created_by = auth.uid() and public.ws_is_member(workspace_id));

-- Usage: workspace admins see their own workspace's totals; platform admins
-- see all (token counts only, never content). Inserted by the server.
create policy "admins read usage" on public.workspace_usage_records for select to authenticated
  using (public.ws_is_admin(workspace_id) or public.is_admin());

create policy "admins read workspace audit" on public.workspace_audit_logs for select to authenticated
  using (public.ws_is_admin(workspace_id) or public.is_admin());

-- Platform-wide audit trail for plan price changes.
create trigger audit_saas_plans after insert or update or delete on public.saas_plans
  for each row execute function public.audit_row_change();
