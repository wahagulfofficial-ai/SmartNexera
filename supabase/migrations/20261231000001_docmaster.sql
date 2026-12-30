-- DocMaster AI: documents, versions, jobs, chat, templates, branding, plans.
--
-- Additive only: nothing existing is changed. An organisation is a workspace,
-- so sign-in, roles and separation between customers are the ones the site
-- already has. See docs/DOCMASTER.md.
--
-- Rules the database keeps by itself:
--   * people read only documents of their own workspace that are theirs or shared
--     with the team. Workspace admins do not see private documents of others
--   * nobody writes these tables or the files from the browser. The website's
--     server does, after checking the signed-in user
--   * limits are checked under a lock, so two clicks can't slip past them
--   * versions are only ever added

-- ---------------------------------------------------------------------------
-- Plans. Every limit and price is edited in /admin/docmaster. null = no limit,
-- a null price is shown as "Contact us".
-- ---------------------------------------------------------------------------
create table public.dm_plans (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null check (char_length(name) between 1 and 60),
  name_ar text not null default '',
  description text not null default '' check (char_length(description) <= 400),
  description_ar text not null default '' check (char_length(description_ar) <= 400),
  price_cents integer check (price_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  jobs_per_month integer check (jobs_per_month >= 0),
  ai_tokens_per_month bigint check (ai_tokens_per_month >= 0),
  storage_mb integer check (storage_mb >= 0),
  max_file_mb integer not null default 25 check (max_file_mb between 1 and 50),
  allow_team_sharing boolean not null default true,
  sort integer not null default 0,
  is_active boolean not null default true,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);
create unique index dm_plans_one_default on public.dm_plans (is_default) where is_default;

insert into public.dm_plans (key, name, name_ar, description, description_ar, jobs_per_month, ai_tokens_per_month, storage_mb, max_file_mb, allow_team_sharing, sort, is_default) values
  ('free', 'Free', 'مجاني', 'To try DocMaster on real documents.', 'لتجربة DocMaster على مستندات حقيقية.', 30, 500000, 200, 10, false, 1, true),
  ('pro', 'Pro', 'احترافي', 'For one person who works with documents every day.', 'لشخص يعمل على المستندات يومياً.', 300, 5000000, 5120, 25, false, 2, false),
  ('business', 'Business', 'أعمال', 'For a team that shares documents and branding.', 'لفريق يتشارك المستندات والهوية.', 1500, 25000000, 25600, 50, true, 3, false),
  ('enterprise', 'Enterprise', 'مؤسسات', 'Limits agreed with you.', 'حدود يتم الاتفاق عليها معكم.', null, null, null, 50, true, 4, false);

-- The other prices are set by an administrator; until then they show as "Contact us".
update public.dm_plans set price_cents = 0 where key = 'free';

create table public.dm_workspace_plans (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  plan_key text not null references public.dm_plans(key) on update cascade,
  note text not null default '' check (char_length(note) <= 400),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Platform settings: which built-in templates are switched off, which AI is used. Never keys.
create table public.dm_settings (
  id boolean primary key default true check (id),
  disabled_templates text[] not null default '{}',
  ai_provider text check (ai_provider in ('anthropic', 'openai')),
  ai_model text check (char_length(ai_model) <= 80),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.dm_settings default values;

-- ---------------------------------------------------------------------------
-- Company details used in new documents
-- ---------------------------------------------------------------------------
create table public.dm_brand (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  company_name text not null default '' check (char_length(company_name) <= 160),
  address text not null default '' check (char_length(address) <= 400),
  phone text not null default '' check (char_length(phone) <= 60),
  email text not null default '' check (char_length(email) <= 160),
  website text not null default '' check (char_length(website) <= 160),
  tax_number text not null default '' check (char_length(tax_number) <= 60),
  currency text not null default '' check (currency ~ '^([A-Z]{3})?$'),
  vat_rate numeric(5, 2) check (vat_rate between 0 and 100),
  color text not null default '' check (color ~ '^(#[0-9A-Fa-f]{6})?$'),
  font text not null default '' check (char_length(font) <= 60),
  logo_path text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Documents and their versions
-- ---------------------------------------------------------------------------
create table public.dm_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  origin text not null check (origin in ('uploaded', 'created')),
  visibility text not null default 'private' check (visibility in ('private', 'team')),
  doc_type text,
  ext text not null check (ext ~ '^[a-z0-9]{2,5}$'),
  current_version integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index dm_documents_ws_idx on public.dm_documents (workspace_id, updated_at desc);
create index dm_documents_owner_idx on public.dm_documents (owner_id);

create table public.dm_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  workspace_id uuid not null,
  number integer not null check (number >= 1),
  based_on integer,
  file_path text not null unique,
  preview_path text,
  ext text not null check (ext ~ '^[a-z0-9]{2,5}$'),
  size_bytes bigint not null check (size_bytes >= 0),
  summary text not null default '' check (char_length(summary) <= 1000),
  analysis jsonb,
  quality jsonb,
  steps jsonb,
  -- The same version in other formats, made when someone asks: {"pdf": {"path", "size"}}
  exports jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, number),
  foreign key (document_id, workspace_id) references public.dm_documents(id, workspace_id) on delete cascade
);
create index dm_versions_ws_idx on public.dm_versions (workspace_id);

create table public.dm_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  document_id uuid not null references public.dm_documents(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, document_id)
);
create index dm_favourites_doc_idx on public.dm_favourites (document_id);

-- Templates a workspace saved from its own documents. Built-in ones are in the code.
create table public.dm_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  ext text not null,
  file_path text not null unique,
  size_bytes bigint not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index dm_templates_ws_idx on public.dm_templates (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Work: one row per request to the engine
-- ---------------------------------------------------------------------------
create table public.dm_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  document_id uuid references public.dm_documents(id) on delete cascade,
  kind text not null check (kind in ('analyze', 'plan', 'execute')),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  input jsonb not null default '{}'::jsonb,
  result jsonb,
  error_code text,
  error_message text check (char_length(error_message) <= 1000),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index dm_jobs_ws_idx on public.dm_jobs (workspace_id, created_at desc);
create index dm_jobs_doc_idx on public.dm_jobs (document_id, created_at desc);
create index dm_jobs_status_idx on public.dm_jobs (status, created_at desc);
-- One piece of work at a time on a document.
create unique index dm_jobs_one_per_document on public.dm_jobs (document_id) where status = 'running' and document_id is not null;

create table public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  workspace_id uuid not null,
  user_id uuid references auth.users(id) on delete set null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 12000),
  -- {steps, questions, result, base_version}; only assistant messages that propose work have one
  plan jsonb,
  plan_status text check (plan_status in ('proposed', 'running', 'done', 'failed', 'rejected', 'replaced')),
  version_number integer,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (document_id, workspace_id) references public.dm_documents(id, workspace_id) on delete cascade
);
create index dm_messages_doc_idx on public.dm_messages (document_id, created_at);

-- What people did, for the audit trail and "recent activity"
create table public.dm_activity (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  document_id uuid references public.dm_documents(id) on delete set null,
  action text not null check (action ~ '^[a-z_]{2,40}$'),
  title text not null default '' check (char_length(title) <= 200),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index dm_activity_ws_idx on public.dm_activity (workspace_id, created_at desc);
create index dm_activity_doc_idx on public.dm_activity (document_id);

create table public.dm_usage (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  job_id uuid references public.dm_jobs(id) on delete set null,
  model text not null default '',
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now()
);
create index dm_usage_ws_idx on public.dm_usage (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public.dm_can_read(doc uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.dm_documents d
    where d.id = doc and public.ws_is_member(d.workspace_id)
      and (d.owner_id = auth.uid() or d.visibility = 'team'));
$$;

create function public.dm_plan(ws uuid)
returns public.dm_plans
language sql stable security definer set search_path = public
as $$
  select p.* from public.dm_plans p
  where p.key = coalesce((select w.plan_key from public.dm_workspace_plans w where w.workspace_id = ws), (select d.key from public.dm_plans d where d.is_default))
$$;

-- What this workspace used this calendar month (UTC) and stores in total.
create function public.dm_usage_now(ws uuid)
returns table (jobs bigint, ai_tokens bigint, storage_bytes bigint)
language sql stable security definer set search_path = public
as $$
  select
    (select count(*) from public.dm_jobs j where j.workspace_id = ws and j.kind = 'execute' and j.status <> 'failed' and j.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'),
    (select coalesce(sum(u.input_tokens + u.output_tokens), 0)::bigint from public.dm_usage u where u.workspace_id = ws and u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'),
    (select coalesce(sum(v.size_bytes), 0)::bigint from public.dm_versions v where v.workspace_id = ws)
      + (select coalesce(sum(t.size_bytes), 0)::bigint from public.dm_templates t where t.workspace_id = ws);
$$;

-- For the dashboard: plan and use of the caller's own workspace.
create function public.dm_my_usage(ws uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.ws_is_member(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_build_object('plan', to_jsonb(public.dm_plan(ws)), 'jobs', u.jobs, 'ai_tokens', u.ai_tokens, 'storage_bytes', u.storage_bytes) from public.dm_usage_now(ws) u);
end $$;

-- Starts a piece of work, or refuses. Server only.
create function public.dm_start_job(ws uuid, uid uuid, p_kind text, doc uuid, p_input jsonb, p_new_bytes bigint default 0)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  p public.dm_plans;
  u record;
  id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('dm:' || ws::text, 0));
  -- The engine stops after five minutes, so older work is dead.
  update public.dm_jobs set status = 'failed', error_code = 'timeout', error_message = 'This took too long and was stopped. Nothing was changed.', finished_at = now()
  where workspace_id = ws and status = 'running' and created_at < now() - interval '6 minutes';
  update public.dm_messages m set plan_status = 'failed'
  where m.workspace_id = ws and m.plan_status = 'running'
    and not exists (select 1 from public.dm_jobs j where j.document_id = m.document_id and j.status = 'running');

  if coalesce(public.ws_effective_status(ws), '') not in ('trialing', 'active', 'past_due') then raise exception 'read_only'; end if;
  if doc is not null and not exists (select 1 from public.dm_documents d where d.id = doc and d.workspace_id = ws) then raise exception 'not_found'; end if;
  if doc is not null and exists (select 1 from public.dm_jobs j where j.document_id = doc and j.status = 'running') then raise exception 'document_busy'; end if;
  if (select count(*) from public.dm_jobs j where j.workspace_id = ws and j.status = 'running') >= 5 then raise exception 'too_many_running'; end if;

  p := public.dm_plan(ws);
  select * into u from public.dm_usage_now(ws);
  if p_kind = 'execute' and p.jobs_per_month is not null and u.jobs >= p.jobs_per_month then raise exception 'limit_jobs'; end if;
  if p_kind = 'plan' and p.ai_tokens_per_month is not null and u.ai_tokens >= p.ai_tokens_per_month then raise exception 'limit_ai'; end if;
  if p_kind <> 'plan' and p.storage_mb is not null and u.storage_bytes + p_new_bytes >= p.storage_mb::bigint * 1048576 then raise exception 'limit_storage'; end if;
  if p_new_bytes > p.max_file_mb::bigint * 1048576 then raise exception 'limit_file_size'; end if;

  insert into public.dm_jobs (workspace_id, user_id, document_id, kind, input) values (ws, uid, doc, p_kind, coalesce(p_input, '{}'::jsonb)) returning dm_jobs.id into id;
  return id;
end $$;

-- Adds the next version of a document. Server only.
create function public.dm_add_version(doc uuid, uid uuid, p_file text, p_preview text, p_ext text, p_size bigint, p_summary text, p_based_on integer, p_analysis jsonb, p_quality jsonb, p_steps jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  d public.dm_documents;
  n integer;
begin
  select * into d from public.dm_documents where id = doc for update;
  if d.id is null then raise exception 'not_found'; end if;
  select coalesce(max(number), 0) + 1 into n from public.dm_versions where document_id = doc;
  insert into public.dm_versions (document_id, workspace_id, number, based_on, file_path, preview_path, ext, size_bytes, summary, analysis, quality, steps, created_by)
  values (doc, d.workspace_id, n, p_based_on, p_file, p_preview, p_ext, p_size, left(coalesce(p_summary, ''), 1000), p_analysis, p_quality, p_steps, uid);
  update public.dm_documents set current_version = n, ext = p_ext, doc_type = coalesce(p_analysis->>'type', doc_type), updated_at = now() where id = doc;
  return n;
end $$;

-- Remembers a version in another format. Its size counts as storage. Server only.
create function public.dm_add_export(doc uuid, p_number integer, p_format text, p_path text, p_size bigint)
returns void
language sql security definer set search_path = public
as $$
  update public.dm_versions
  set exports = exports || jsonb_build_object(p_format, jsonb_build_object('path', p_path, 'size', p_size)), size_bytes = size_bytes + p_size
  where document_id = doc and number = p_number;
$$;

-- For /admin/docmaster. Counts and error codes only: no titles, no file names, no text.
create function public.dm_admin_overview()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
begin
  if public.is_admin() is not true then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'documents', (select count(*) from public.dm_documents where deleted_at is null),
    'versions', (select count(*) from public.dm_versions),
    'users', (select count(distinct user_id) from public.dm_jobs where created_at > now() - interval '30 days'),
    'jobs', (select count(*) from public.dm_jobs where created_at >= month_start),
    'failed', (select count(*) from public.dm_jobs where created_at >= month_start and status = 'failed'),
    'running', (select count(*) from public.dm_jobs where status = 'running'),
    'input_tokens', (select coalesce(sum(input_tokens), 0) from public.dm_usage where created_at >= month_start),
    'output_tokens', (select coalesce(sum(output_tokens), 0) from public.dm_usage where created_at >= month_start),
    'storage_bytes', (select coalesce(sum(size_bytes), 0) from public.dm_versions) + (select coalesce(sum(size_bytes), 0) from public.dm_templates),
    'models', (select coalesce(jsonb_agg(m order by m.calls desc), '[]'::jsonb) from (
      select model, count(*) as calls, sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens from public.dm_usage where created_at >= month_start group by model limit 20) m),
    'failures', (select coalesce(jsonb_agg(f order by f.created_at desc), '[]'::jsonb) from (
      select j.id, j.kind, j.error_code, j.created_at, w.name as workspace from public.dm_jobs j join public.workspaces w on w.id = j.workspace_id
      where j.status = 'failed' order by j.created_at desc limit 25) f),
    'workspaces', (select coalesce(jsonb_agg(x order by x.jobs desc, x.name), '[]'::jsonb) from (
      select w.id, w.name, (public.dm_plan(w.id)).key as plan, u.jobs, u.ai_tokens, u.storage_bytes
      from public.workspaces w cross join lateral public.dm_usage_now(w.id) u
      order by u.jobs desc, w.name limit 200) x)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['dm_plans', 'dm_workspace_plans', 'dm_settings', 'dm_brand', 'dm_documents', 'dm_versions', 'dm_favourites', 'dm_templates', 'dm_jobs', 'dm_messages', 'dm_activity', 'dm_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create policy "read active plans" on public.dm_plans for select to authenticated using (is_active or public.is_admin());
create policy "members read own plan" on public.dm_workspace_plans for select to authenticated using (public.ws_is_member(workspace_id) or public.is_admin());
create policy "read settings" on public.dm_settings for select to authenticated using (true);
create policy "members read brand" on public.dm_brand for select to authenticated using (public.ws_is_member(workspace_id));
create policy "read own and team documents" on public.dm_documents for select to authenticated
  using (public.ws_is_member(workspace_id) and (owner_id = auth.uid() or visibility = 'team'));
create policy "read versions" on public.dm_versions for select to authenticated using (public.dm_can_read(document_id));
create policy "read own favourites" on public.dm_favourites for select to authenticated using (user_id = auth.uid());
create policy "members read templates" on public.dm_templates for select to authenticated using (public.ws_is_member(workspace_id));
create policy "read jobs" on public.dm_jobs for select to authenticated
  using (public.ws_is_member(workspace_id) and (user_id = auth.uid() or public.dm_can_read(document_id)));
create policy "read messages" on public.dm_messages for select to authenticated using (public.dm_can_read(document_id));
-- Titles of private documents must not leak through the activity list.
create policy "read activity" on public.dm_activity for select to authenticated
  using (public.ws_is_member(workspace_id) and (user_id = auth.uid() or public.dm_can_read(document_id)));
create policy "admins read usage" on public.dm_usage for select to authenticated using (public.ws_is_admin(workspace_id));

revoke all on function public.dm_can_read(uuid), public.dm_plan(uuid), public.dm_usage_now(uuid), public.dm_my_usage(uuid),
  public.dm_start_job(uuid, uuid, text, uuid, jsonb, bigint), public.dm_add_version(uuid, uuid, text, text, text, bigint, text, integer, jsonb, jsonb, jsonb),
  public.dm_add_export(uuid, integer, text, text, bigint), public.dm_admin_overview() from public, anon, authenticated;
grant execute on function public.dm_can_read(uuid), public.dm_my_usage(uuid), public.dm_admin_overview() to authenticated;
grant execute on function public.dm_plan(uuid), public.dm_usage_now(uuid), public.dm_start_job(uuid, uuid, text, uuid, jsonb, bigint),
  public.dm_add_version(uuid, uuid, text, text, text, bigint, text, integer, jsonb, jsonb, jsonb),
  public.dm_add_export(uuid, integer, text, text, bigint) to service_role;

-- Private storage: <workspace>/<document>/<random>.<ext>. No policies on purpose: only the
-- server hands out short-lived signed links, after checking who asks.
insert into storage.buckets (id, name, public, file_size_limit)
values ('docmaster', 'docmaster', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
