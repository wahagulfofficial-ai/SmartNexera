-- ===========================================================================
-- SmartNexera FM Intelligence: facility management inside the AI assistant
--
-- Additive. Existing plans, prices, workspaces and chats are not changed.
--
--   * user_profiles           username, mobile, country and job details from sign-up
--   * facility job roles      FM manager, department engineers, supervisors, technician
--   * fm_departments          (column on workspace_members) which technical
--                             departments a member may see
--   * fm_settings             KPI targets and report defaults per workspace
--   * fm_contractors, fm_equipment, fm_work_orders (PPM + CM),
--     fm_observations, fm_checklists
--   * fm_documents, fm_document_chunks   shared document library with search
--   * fm_reports              client reports with submit / approve
--
-- Access: owners, admins and managers see every department of their own
-- workspace. Everyone else sees the departments they are assigned to, plus
-- records with no department. All of it is enforced here with RLS.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Usernames and sign-up details
-- ---------------------------------------------------------------------------
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  mobile text check (char_length(mobile) <= 30),
  country text check (char_length(country) <= 60),
  company_name text check (char_length(company_name) <= 120),
  job_title text check (char_length(job_title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger user_profiles_updated before update on public.user_profiles
  for each row execute function public.set_updated_at();
alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from anon;
revoke insert, update, delete on public.user_profiles from authenticated;
create policy "own profile" on public.user_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create or replace function public.is_valid_username(p text)
returns boolean
language sql immutable set search_path = public
as $$
  select coalesce(p ~ '^[a-z0-9][a-z0-9._-]{2,29}$', false)
     and p not in ('admin', 'administrator', 'root', 'support', 'owner', 'system', 'smartnexera', 'security', 'billing');
$$;

-- Used by the sign-up form before an account exists, so anon may call it.
create or replace function public.username_available(p_username text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_valid_username(lower(trim(p_username)))
     and not exists (select 1 from public.user_profiles where username = lower(trim(p_username)));
$$;

-- Null keeps the stored value; an empty string clears it (except the username).
create or replace function public.save_my_details(
  p_username text default null, p_mobile text default null, p_country text default null,
  p_company text default null, p_job_title text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  uname text := nullif(lower(trim(p_username)), '');
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if uname is not null and not public.is_valid_username(uname) then raise exception 'invalid_username'; end if;
  if uname is not null and exists (select 1 from public.user_profiles where username = uname and user_id <> uid) then
    raise exception 'username_taken' using errcode = '23505';
  end if;
  insert into public.user_profiles as p (user_id, username, mobile, country, company_name, job_title)
  values (uid, uname, nullif(trim(p_mobile), ''), nullif(trim(p_country), ''), nullif(trim(p_company), ''), nullif(trim(p_job_title), ''))
  on conflict (user_id) do update set
    username = coalesce(excluded.username, p.username),
    mobile = case when p_mobile is null then p.mobile else excluded.mobile end,
    country = case when p_country is null then p.country else excluded.country end,
    company_name = case when p_company is null then p.company_name else excluded.company_name end,
    job_title = case when p_job_title is null then p.job_title else excluded.job_title end;
exception when unique_violation then
  raise exception 'username_taken' using errcode = '23505';
end;
$$;

revoke all on function public.is_valid_username(text) from public;
grant execute on function public.is_valid_username(text) to anon, authenticated;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;
revoke all on function public.save_my_details(text, text, text, text, text) from public, anon;
grant execute on function public.save_my_details(text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Facility job roles and department access
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_job_role(ws uuid, job_role text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select job_role in ('ceo', 'general_manager', 'department_manager', 'project_manager', 'supervisor',
                      'engineer', 'technician', 'hr_admin', 'procurement', 'finance', 'sales_service', 'other',
                      'fm_manager', 'operations_manager', 'maintenance_manager',
                      'electrical_engineer', 'mechanical_engineer', 'hvac_engineer', 'bms_engineer',
                      'instrumentation_engineer', 'plumbing_engineer', 'civil_engineer',
                      'facility_supervisor', 'maintenance_supervisor', 'fm_technician')
      or exists (select 1 from public.workspace_job_roles r where r.workspace_id = ws and r.key = job_role);
$$;

create or replace function public.is_fm_department(d text)
returns boolean
language sql immutable set search_path = public
as $$ select d in ('electrical', 'mechanical', 'hvac', 'bms', 'instrumentation', 'plumbing', 'civil'); $$;

create or replace function public.fm_department_of_role(job_role text)
returns text
language sql immutable set search_path = public
as $$
  select case job_role
    when 'electrical_engineer' then 'electrical'
    when 'mechanical_engineer' then 'mechanical'
    when 'hvac_engineer' then 'hvac'
    when 'bms_engineer' then 'bms'
    when 'instrumentation_engineer' then 'instrumentation'
    when 'plumbing_engineer' then 'plumbing'
    when 'civil_engineer' then 'civil'
  end;
$$;

alter table public.workspace_members
  add column if not exists fm_departments text[] not null default '{}'
    check (fm_departments <@ array['electrical', 'mechanical', 'hvac', 'bms', 'instrumentation', 'plumbing', 'civil']);

-- A department engineer starts with access to their own department. Changing
-- the job role moves the access with it; other roles keep what an admin set.
create or replace function public.fm_default_departments()
returns trigger
language plpgsql set search_path = public
as $$
declare d text := public.fm_department_of_role(new.job_role);
begin
  if d is not null and (tg_op = 'INSERT' or new.job_role is distinct from old.job_role) then
    if tg_op = 'INSERT' and new.fm_departments <> '{}' then return new; end if;
    if tg_op = 'UPDATE' and new.fm_departments is distinct from old.fm_departments then return new; end if;
    new.fm_departments := array[d];
  end if;
  return new;
end;
$$;
create trigger workspace_members_fm_departments before insert or update on public.workspace_members
  for each row execute function public.fm_default_departments();

create or replace function public.set_member_fm_departments(p_member uuid, p_departments text[])
returns void
language plpgsql security definer set search_path = public
as $$
declare m public.workspace_members;
begin
  select * into m from public.workspace_members where id = p_member for update;
  if m.id is null or not public.ws_is_admin(m.workspace_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.workspace_members
  set fm_departments = coalesce((select array_agg(distinct d order by d) from unnest(p_departments) d where public.is_fm_department(d)), '{}')
  where id = p_member;
  perform public.ws_audit(m.workspace_id, 'member.fm_departments', m.user_id::text,
    jsonb_build_object('from', to_jsonb(m.fm_departments), 'to', to_jsonb(p_departments)));
end;
$$;

-- Owner, admin or manager of the workspace.
create or replace function public.fm_is_manager(ws uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.ws_role(ws) in ('owner', 'admin', 'manager'), false); $$;

create or replace function public.fm_can_read(ws uuid, dept text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.status = 'active'
      and (m.access_role in ('owner', 'admin', 'manager') or dept is null or dept = any (m.fm_departments)));
$$;

create or replace function public.fm_can_write(ws uuid, dept text)
returns boolean
language sql stable security definer set search_path = public
as $$ select public.ws_can_write(ws) and public.fm_can_read(ws, dept); $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.set_member_fm_departments(uuid, text[])', 'public.fm_is_manager(uuid)',
    'public.fm_can_read(uuid, text)', 'public.fm_can_write(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.fm_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  ppm_target numeric(5, 2) check (ppm_target between 0 and 100),
  cm_target numeric(5, 2) check (cm_target between 0 and 100),
  site_name text check (char_length(site_name) <= 160),
  project_name text check (char_length(project_name) <= 160),
  client_name text check (char_length(client_name) <= 160),
  -- Small logos (shrunk in the browser) as data URLs, for reports.
  company_logo text check (company_logo is null or (company_logo ~ '^data:image/png;base64,' and char_length(company_logo) <= 400000)),
  client_logo text check (client_logo is null or (client_logo ~ '^data:image/png;base64,' and char_length(client_logo) <= 400000)),
  updated_at timestamptz not null default now()
);
create trigger fm_settings_updated before update on public.fm_settings
  for each row execute function public.set_updated_at();

create table if not exists public.fm_contractors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  department text check (public.is_fm_department(department)),
  contact text check (char_length(contact) <= 300),
  notes text check (char_length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create unique index if not exists fm_contractors_name_uniq on public.fm_contractors (workspace_id, lower(name));
create trigger fm_contractors_updated before update on public.fm_contractors
  for each row execute function public.set_updated_at();

create table if not exists public.fm_equipment (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 80),
  name text not null check (char_length(name) between 1 and 160),
  department text check (public.is_fm_department(department)),
  location text check (char_length(location) <= 200),
  manufacturer text check (char_length(manufacturer) <= 120),
  model text check (char_length(model) <= 120),
  -- Manufacturer or approved limits as entered by the company. Never filled by AI.
  operating_limits text check (char_length(operating_limits) <= 2000),
  status text not null default 'in_service' check (status in ('in_service', 'standby', 'out_of_service')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create unique index if not exists fm_equipment_tag_uniq on public.fm_equipment (workspace_id, lower(tag));
create trigger fm_equipment_updated before update on public.fm_equipment
  for each row execute function public.set_updated_at();

-- Planned (ppm) and corrective (cm) maintenance in one table.
create table if not exists public.fm_work_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('ppm', 'cm')),
  reference text check (char_length(reference) <= 80),
  title text not null check (char_length(title) between 1 and 240),
  department text check (public.is_fm_department(department)),
  equipment_id uuid,
  contractor_id uuid,
  location text check (char_length(location) <= 200),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'critical')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  planned_date date,
  reported_at timestamptz,
  responded_at timestamptz,
  completed_at timestamptz,
  downtime_hours numeric(10, 2) check (downtime_hours >= 0),
  sla_hours numeric(10, 2) check (sla_hours > 0),
  findings text check (char_length(findings) <= 4000),
  assigned_to uuid references auth.users (id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'import', 'assistant')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (equipment_id, workspace_id) references public.fm_equipment (id, workspace_id) on delete set null (equipment_id),
  foreign key (contractor_id, workspace_id) references public.fm_contractors (id, workspace_id) on delete set null (contractor_id),
  check (completed_at is null or reported_at is null or completed_at >= reported_at),
  check (responded_at is null or reported_at is null or responded_at >= reported_at)
);
create unique index if not exists fm_work_orders_ref_uniq on public.fm_work_orders (workspace_id, kind, lower(reference)) where reference is not null;
create index if not exists fm_work_orders_planned_idx on public.fm_work_orders (workspace_id, kind, planned_date);
create index if not exists fm_work_orders_reported_idx on public.fm_work_orders (workspace_id, kind, reported_at);
create index if not exists fm_work_orders_equipment_idx on public.fm_work_orders (equipment_id);
create trigger fm_work_orders_updated before update on public.fm_work_orders
  for each row execute function public.set_updated_at();

-- Observations and the corrective action tracker.
create table if not exists public.fm_observations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 240),
  detail text check (char_length(detail) <= 4000),
  department text check (public.is_fm_department(department)),
  equipment_id uuid,
  contractor_id uuid,
  location text check (char_length(location) <= 200),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'critical')),
  corrective_action text check (char_length(corrective_action) <= 2000),
  responsible text check (char_length(responsible) <= 160),
  target_date date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  closed_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'checklist', 'assistant')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (equipment_id, workspace_id) references public.fm_equipment (id, workspace_id) on delete set null (equipment_id),
  foreign key (contractor_id, workspace_id) references public.fm_contractors (id, workspace_id) on delete set null (contractor_id)
);
create index if not exists fm_observations_ws_idx on public.fm_observations (workspace_id, status, target_date);
create trigger fm_observations_updated before update on public.fm_observations
  for each row execute function public.set_updated_at();

create table if not exists public.fm_checklists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  department text check (public.is_fm_department(department)),
  equipment_id uuid,
  location text check (char_length(location) <= 200),
  inspection_date date,
  inspector text check (char_length(inspector) <= 120),
  -- [{ "text": "...", "result": "ok" | "not_ok" | "na" | null, "remark": "..." }]
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100 and pg_column_size(items) < 200000),
  status text not null default 'open' check (status in ('open', 'completed')),
  source text not null default 'manual' check (source in ('manual', 'assistant')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (equipment_id, workspace_id) references public.fm_equipment (id, workspace_id) on delete set null (equipment_id)
);
create index if not exists fm_checklists_ws_idx on public.fm_checklists (workspace_id, created_at desc);
create trigger fm_checklists_updated before update on public.fm_checklists
  for each row execute function public.set_updated_at();

create table if not exists public.fm_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  file_type text not null check (char_length(file_type) <= 10),
  size_bytes integer not null check (size_bytes between 1 and 26214400),
  page_count integer,
  doc_type text not null default 'other' check (doc_type in (
    'contractor_report', 'ppm_schedule', 'cm_report', 'bms_report', 'inspection_report', 'manual', 'specification',
    'standard', 'sop', 'method_statement', 'risk_assessment', 'drawing', 'boq', 'contract', 'evidence', 'other')),
  department text check (public.is_fm_department(department)),
  contractor_id uuid,
  work_order_id uuid,
  period_month date check (period_month is null or extract(day from period_month) = 1),
  storage_path text not null unique check (char_length(storage_path) <= 400 and split_part(storage_path, '/', 1) = workspace_id::text),
  -- True when the text was read from a scan or photo by AI, so it can contain reading errors.
  read_by_ai boolean not null default false,
  -- True when type, department, contractor or month were suggested by AI.
  classified_by_ai boolean not null default false,
  truncated boolean not null default false,
  analysis jsonb check (analysis is null or pg_column_size(analysis) < 200000),
  analysed_at timestamptz,
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (contractor_id, workspace_id) references public.fm_contractors (id, workspace_id) on delete set null (contractor_id),
  foreign key (work_order_id, workspace_id) references public.fm_work_orders (id, workspace_id) on delete set null (work_order_id)
);
create index if not exists fm_documents_ws_idx on public.fm_documents (workspace_id, created_at desc);

create table if not exists public.fm_document_chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.fm_documents (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  position integer not null,
  -- Where the text is: "Page 3", "Sheet: PPM", "Slide 2".
  ref text not null check (char_length(ref) <= 160),
  content text not null check (char_length(content) between 1 and 6000),
  search tsvector generated always as (to_tsvector('simple', content)) stored,
  unique (document_id, position)
);
create index if not exists fm_document_chunks_search_idx on public.fm_document_chunks using gin (search);

create table if not exists public.fm_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  report_no text check (char_length(report_no) <= 60),
  revision text not null default '0' check (char_length(revision) <= 20),
  period_from date not null,
  period_to date not null,
  site_name text check (char_length(site_name) <= 160),
  project_name text check (char_length(project_name) <= 160),
  client_name text check (char_length(client_name) <= 160),
  prepared_by text check (char_length(prepared_by) <= 120),
  language text not null default 'en' check (language in ('en', 'ar')),
  -- Numbers calculated from the records when the report was generated.
  metrics jsonb not null default '{}'::jsonb check (pg_column_size(metrics) < 400000),
  -- [{ "key": "...", "body": "..." }]: text drafted by AI, editable until submitted.
  sections jsonb not null default '[]'::jsonb check (jsonb_typeof(sections) = 'array' and pg_column_size(sections) < 400000),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved')),
  -- Filled only by fm_review_report with the person who really did it.
  submitted_by uuid, submitted_name text, submitted_at timestamptz,
  approved_by uuid, approved_name text, approved_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_to >= period_from)
);
create index if not exists fm_reports_ws_idx on public.fm_reports (workspace_id, created_at desc);
create trigger fm_reports_updated before update on public.fm_reports
  for each row execute function public.set_updated_at();

-- AI usage kinds for the facility features and voice.
alter table public.workspace_usage_records drop constraint if exists workspace_usage_records_kind_check;
alter table public.workspace_usage_records add constraint workspace_usage_records_kind_check
  check (kind in ('ai_message', 'fm_document', 'fm_report', 'fm_checklist'));

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fm_settings', 'fm_contractors', 'fm_equipment', 'fm_work_orders', 'fm_observations',
                           'fm_checklists', 'fm_documents', 'fm_document_chunks', 'fm_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create policy "members read" on public.fm_settings for select to authenticated using (public.ws_is_member(workspace_id));
create policy "managers add" on public.fm_settings for insert to authenticated
  with check (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
create policy "managers change" on public.fm_settings for update to authenticated
  using (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id))
  with check (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));

create policy "read" on public.fm_contractors for select to authenticated using (public.fm_can_read(workspace_id, department));
create policy "managers add" on public.fm_contractors for insert to authenticated
  with check (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
create policy "managers change" on public.fm_contractors for update to authenticated
  using (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id))
  with check (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
create policy "managers delete" on public.fm_contractors for delete to authenticated
  using (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['fm_equipment', 'fm_work_orders', 'fm_observations', 'fm_checklists'] loop
    execute format('create policy "read" on public.%I for select to authenticated using (public.fm_can_read(workspace_id, department))', t);
    execute format('create policy "department adds" on public.%I for insert to authenticated with check (public.fm_can_write(workspace_id, department))', t);
    execute format('create policy "department changes" on public.%I for update to authenticated using (public.fm_can_write(workspace_id, department)) with check (public.fm_can_write(workspace_id, department))', t);
    execute format('create policy "managers delete" on public.%I for delete to authenticated using (public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id))', t);
  end loop;
end $$;

-- A row can never move to another workspace, and an assignee must be a member.
create or replace function public.fm_guard_row()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Nested on purpose: only fm_work_orders has the assigned_to column.
  if tg_table_name = 'fm_work_orders' then
    if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
       and not exists (select 1 from public.workspace_members m
                       where m.workspace_id = new.workspace_id and m.user_id = new.assigned_to and m.status = 'active') then
      raise exception 'invalid_assignee';
    end if;
  end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['fm_settings', 'fm_contractors', 'fm_equipment', 'fm_work_orders', 'fm_observations', 'fm_checklists', 'fm_documents', 'fm_reports'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.fm_guard_row()', t || '_guard', t);
  end loop;
end $$;

create policy "read" on public.fm_documents for select to authenticated using (public.fm_can_read(workspace_id, department));
create policy "department adds" on public.fm_documents for insert to authenticated
  with check (uploaded_by = auth.uid() and public.fm_can_write(workspace_id, department));
create policy "uploader or manager changes" on public.fm_documents for update to authenticated
  using ((uploaded_by = auth.uid() or public.fm_is_manager(workspace_id)) and public.fm_can_write(workspace_id, department))
  with check ((uploaded_by = auth.uid() or public.fm_is_manager(workspace_id)) and public.fm_can_write(workspace_id, department));
create policy "uploader or manager deletes" on public.fm_documents for delete to authenticated
  using ((uploaded_by = auth.uid() or public.fm_is_manager(workspace_id)) and public.fm_can_write(workspace_id, department));

-- Chunks follow their document (the inner select is filtered by its own policy).
create policy "read with document" on public.fm_document_chunks for select to authenticated
  using (exists (select 1 from public.fm_documents d where d.id = document_id));
create policy "uploader adds" on public.fm_document_chunks for insert to authenticated
  with check (exists (select 1 from public.fm_documents d
                      where d.id = document_id and d.workspace_id = fm_document_chunks.workspace_id and d.uploaded_by = auth.uid())
              and public.ws_can_write(workspace_id));

-- Client reports cover every department, so only managers and above.
create policy "managers read" on public.fm_reports for select to authenticated using (public.fm_is_manager(workspace_id));
create policy "managers add drafts" on public.fm_reports for insert to authenticated
  with check (created_by = auth.uid() and status = 'draft' and submitted_by is null and approved_by is null and approved_name is null
              and public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
create policy "managers edit drafts" on public.fm_reports for update to authenticated
  using (status = 'draft' and public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id))
  with check (status = 'draft' and public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
create policy "managers delete drafts" on public.fm_reports for delete to authenticated
  using (status = 'draft' and public.fm_is_manager(workspace_id) and public.ws_can_write(workspace_id));
-- Status and signatures can only change through fm_review_report.
revoke update on public.fm_reports from authenticated;
grant update (title, report_no, revision, site_name, project_name, client_name, prepared_by, sections) on public.fm_reports to authenticated;

create or replace function public.fm_review_report(p_report uuid, p_action text, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r public.fm_reports;
  who text;
begin
  select * into r from public.fm_reports where id = p_report for update;
  if r.id is null or not public.fm_is_manager(r.workspace_id) or not public.ws_can_write(r.workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select coalesce(m.full_name, u.email) into who
  from public.workspace_members m join auth.users u on u.id = m.user_id
  where m.workspace_id = r.workspace_id and m.user_id = auth.uid() and m.status = 'active';

  if p_action = 'submit' and r.status = 'draft' then
    update public.fm_reports set status = 'submitted', submitted_by = auth.uid(), submitted_name = who, submitted_at = now(), review_note = null
    where id = r.id;
  elsif p_action = 'approve' and r.status = 'submitted' then
    update public.fm_reports set status = 'approved', approved_by = auth.uid(), approved_name = who, approved_at = now(),
      review_note = nullif(trim(left(p_note, 1000)), '') where id = r.id;
  elsif p_action = 'return' and r.status = 'submitted' then
    update public.fm_reports set status = 'draft', submitted_by = null, submitted_name = null, submitted_at = null,
      review_note = nullif(trim(left(p_note, 1000)), '') where id = r.id;
  else
    raise exception 'invalid_status';
  end if;
  perform public.ws_audit(r.workspace_id, 'fm_report.' || p_action, r.title, jsonb_build_object('report', r.id));
end;
$$;
revoke all on function public.fm_review_report(uuid, text, text) from public, anon;
grant execute on function public.fm_review_report(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Calculations and search (run as the caller, so RLS decides what counts)
-- ---------------------------------------------------------------------------

-- PPM counts by planned date, CM counts by reported date, in the workspace's
-- time zone. Cancelled work is left out. Records without that date cannot be
-- placed in a period; they are counted by fm_undated, never as zero.
create or replace function public.fm_kpi_rows(ws uuid, p_from date, p_to date)
returns table (
  department text, contractor_id uuid,
  ppm_planned bigint, ppm_completed bigint, ppm_on_time bigint, ppm_overdue bigint,
  cm_total bigint, cm_closed bigint, cm_open bigint,
  response_hours numeric, response_n bigint, resolution_hours numeric, resolution_n bigint,
  downtime_hours numeric, downtime_n bigint, sla_met bigint, sla_n bigint
)
language sql stable security invoker set search_path = public
as $$
  with tz as (select time_zone as z from public.workspaces where id = ws),
  rows as (
    select o.*, (now() at time zone tz.z)::date as today,
           (o.completed_at at time zone tz.z)::date as completed_day,
           (o.reported_at at time zone tz.z)::date as reported_day
    from public.fm_work_orders o cross join tz
    where o.workspace_id = ws and o.status <> 'cancelled'
  )
  select r.department, r.contractor_id,
    count(*) filter (where r.kind = 'ppm'),
    count(*) filter (where r.kind = 'ppm' and r.status = 'completed'),
    count(*) filter (where r.kind = 'ppm' and r.status = 'completed' and r.completed_day <= r.planned_date),
    count(*) filter (where r.kind = 'ppm' and r.status <> 'completed' and r.planned_date < r.today),
    count(*) filter (where r.kind = 'cm'),
    count(*) filter (where r.kind = 'cm' and r.status = 'completed'),
    count(*) filter (where r.kind = 'cm' and r.status <> 'completed'),
    sum(extract(epoch from r.responded_at - r.reported_at) / 3600) filter (where r.kind = 'cm'),
    count(r.responded_at) filter (where r.kind = 'cm'),
    sum(extract(epoch from r.completed_at - r.reported_at) / 3600) filter (where r.kind = 'cm' and r.status = 'completed'),
    count(r.completed_at) filter (where r.kind = 'cm' and r.status = 'completed'),
    sum(r.downtime_hours) filter (where r.kind = 'cm'),
    count(r.downtime_hours) filter (where r.kind = 'cm'),
    count(*) filter (where r.kind = 'cm' and r.status = 'completed' and r.sla_hours is not null
                       and r.completed_at <= r.reported_at + r.sla_hours * interval '1 hour'),
    count(*) filter (where r.kind = 'cm' and r.status = 'completed' and r.sla_hours is not null and r.completed_at is not null)
  from rows r
  where (r.kind = 'ppm' and r.planned_date between p_from and p_to)
     or (r.kind = 'cm' and r.reported_day between p_from and p_to)
  group by r.department, r.contractor_id;
$$;

create or replace function public.fm_undated(ws uuid)
returns table (ppm bigint, cm bigint)
language sql stable security invoker set search_path = public
as $$
  select count(*) filter (where kind = 'ppm' and planned_date is null),
         count(*) filter (where kind = 'cm' and reported_at is null)
  from public.fm_work_orders where workspace_id = ws and status <> 'cancelled';
$$;

-- Equipment with two or more corrective jobs reported in the period.
create or replace function public.fm_repeat_failures(ws uuid, p_from date, p_to date)
returns table (equipment_id uuid, tag text, name text, department text, failures bigint, downtime_hours numeric)
language sql stable security invoker set search_path = public
as $$
  select e.id, e.tag, e.name, e.department, count(*), sum(o.downtime_hours)
  from public.fm_work_orders o
  join public.fm_equipment e on e.id = o.equipment_id
  join public.workspaces w on w.id = o.workspace_id
  where o.workspace_id = ws and o.kind = 'cm' and o.status <> 'cancelled'
    and (o.reported_at at time zone w.time_zone)::date between p_from and p_to
  group by e.id having count(*) >= 2
  order by count(*) desc, e.tag limit 50;
$$;

-- Keyword search over the document library. Any word may match (prefixes
-- too); passages with more of the words, closer together, come first.
create or replace function public.fm_search_documents(
  ws uuid, p_query text, p_department text default null, p_doc_type text default null, p_document uuid default null, p_limit integer default 8
)
returns table (document_id uuid, file_name text, doc_type text, department text, period_month date, read_by_ai boolean, ref text, content text, rank real)
language sql stable security invoker set search_path = public
as $$
  with words as (
    select distinct lower(w) as w
    from regexp_split_to_table(left(p_query, 400), '[^[:alnum:]]+') w
    where char_length(w) >= 2 limit 24
  ),
  q as (select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' | ')) as tsq from words)
  select d.id, d.file_name, d.doc_type, d.department, d.period_month, d.read_by_ai, c.ref, c.content,
         ts_rank_cd(c.search, q.tsq, 1)
  from q
  join public.fm_document_chunks c on c.search @@ q.tsq
  join public.fm_documents d on d.id = c.document_id
  where d.workspace_id = ws
    and (p_department is null or d.department = p_department or d.department is null)
    and (p_doc_type is null or d.doc_type = p_doc_type)
    and (p_document is null or d.id = p_document)
  order by 9 desc, c.id
  limit least(greatest(p_limit, 1), 20);
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.fm_kpi_rows(uuid, date, date)', 'public.fm_undated(uuid)', 'public.fm_repeat_failures(uuid, date, date)',
    'public.fm_search_documents(uuid, text, text, text, uuid, integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Private storage for the document library: <workspace id>/<random id>/<name>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('fm-documents', 'fm-documents', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "members upload fm documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'fm-documents' and exists (
    select 1 from public.workspace_members m
    where m.workspace_id::text = split_part(objects.name, '/', 1) and m.user_id = auth.uid() and m.status = 'active'
      and public.ws_can_write(m.workspace_id)));
-- Readable when the document's own row is readable (department access applies).
create policy "read fm documents" on storage.objects for select to authenticated
  using (bucket_id = 'fm-documents' and exists (select 1 from public.fm_documents d where d.storage_path = objects.name));
create policy "uploader or manager deletes fm documents" on storage.objects for delete to authenticated
  using (bucket_id = 'fm-documents' and exists (
    select 1 from public.fm_documents d
    where d.storage_path = objects.name and (d.uploaded_by = auth.uid() or public.fm_is_manager(d.workspace_id))));
