-- ===========================================================================
-- Front desk for salons: appointment requests, enquiries, follow-ups,
-- customers, services, opening hours and a public booking page.
--
-- Additive. The only change to an existing table is one more allowed value
-- ('salon') for workspaces.industry. All new tables use the fd_ prefix.
--
-- Isolation: every row carries workspace_id, every policy checks membership,
-- and every link between two fd_ rows includes workspace_id, so a row can
-- never point at another business's customer or service. SmartNexera platform
-- admins have no policy here on purpose: customer details belong to the salon.
--
-- The public booking page uses two functions that anyone can call. They
-- return no customer details and enforce their own limits.
-- ===========================================================================

alter table public.workspaces drop constraint if exists workspaces_industry_check;
alter table public.workspaces add constraint workspaces_industry_check check (industry in (
  'maintenance', 'construction', 'engineering', 'trading', 'facilities_management', 'general_office', 'salon', 'other'));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.fd_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$'),
  booking_enabled boolean not null default false,
  whatsapp text check (whatsapp ~ '^[1-9][0-9]{6,14}$'),
  alert_email text check (alert_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(alert_email) <= 200),
  intro_en text check (char_length(intro_en) <= 400),
  intro_ar text check (char_length(intro_ar) <= 400),
  updated_at timestamptz not null default now()
);
create trigger fd_settings_updated before update on public.fd_settings
  for each row execute function public.set_updated_at();

-- weekday: 0 = Sunday. Minutes after midnight in the workspace time zone.
create table if not exists public.fd_hours (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  closed boolean not null default false,
  open_min smallint not null default 540 check (open_min between 0 and 1425),
  close_min smallint not null default 1260 check (close_min between 15 and 1440),
  primary key (workspace_id, weekday),
  check (close_min > open_min)
);

create table if not exists public.fd_services (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name_en text not null check (char_length(name_en) between 1 and 100),
  name_ar text check (char_length(name_ar) <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index if not exists fd_services_ws_idx on public.fd_services (workspace_id, name_en);

create table if not exists public.fd_customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- Digits with country code, e.g. 97450000000
  phone text not null check (phone ~ '^[1-9][0-9]{6,14}$'),
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, phone),
  unique (id, workspace_id)
);
create trigger fd_customers_updated before update on public.fd_customers
  for each row execute function public.set_updated_at();

create table if not exists public.fd_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  reference text not null check (reference ~ '^[A-Z0-9]{6}$'),
  customer_id uuid not null,
  service_id uuid,
  -- Kept as sent, so the request still reads correctly after later changes.
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  service_name_en text not null check (char_length(service_name_en) <= 100),
  service_name_ar text check (char_length(service_name_ar) <= 100),
  starts_at timestamptz not null,
  suggested_at timestamptz,
  note text check (char_length(note) <= 500),
  locale text not null default 'en' check (locale in ('en', 'ar')),
  status text not null default 'new' check (status in ('new', 'suggested', 'confirmed', 'declined')),
  answered_by uuid references auth.users (id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, reference),
  check (status <> 'suggested' or suggested_at is not null),
  foreign key (customer_id, workspace_id) references public.fd_customers (id, workspace_id) on delete cascade,
  foreign key (service_id, workspace_id) references public.fd_services (id, workspace_id) on delete set null (service_id)
);
create index if not exists fd_requests_ws_idx on public.fd_requests (workspace_id, status, starts_at);
create index if not exists fd_requests_customer_idx on public.fd_requests (customer_id);
create index if not exists fd_requests_recent_idx on public.fd_requests (workspace_id, created_at);

create table if not exists public.fd_enquiries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid not null,
  question text not null check (char_length(question) between 1 and 1000),
  channel text not null default 'phone' check (channel in ('phone', 'whatsapp', 'instagram', 'walk_in', 'other')),
  status text not null default 'new' check (status in ('new', 'replied', 'closed')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (customer_id, workspace_id) references public.fd_customers (id, workspace_id) on delete cascade
);
create trigger fd_enquiries_updated before update on public.fd_enquiries
  for each row execute function public.set_updated_at();
create index if not exists fd_enquiries_ws_idx on public.fd_enquiries (workspace_id, status, created_at desc);
create index if not exists fd_enquiries_customer_idx on public.fd_enquiries (customer_id);

create table if not exists public.fd_followups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 300),
  due_on date not null,
  assignee_id uuid references auth.users (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (customer_id, workspace_id) references public.fd_customers (id, workspace_id) on delete cascade
);
create index if not exists fd_followups_ws_idx on public.fd_followups (workspace_id, status, due_on);
create index if not exists fd_followups_customer_idx on public.fd_followups (customer_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fd_settings', 'fd_hours', 'fd_services', 'fd_customers', 'fd_requests', 'fd_enquiries', 'fd_followups'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy "members read %1$s" on public.%1$I for select to authenticated using (public.ws_is_member(workspace_id))', t);
  end loop;
  -- Set-up: owner and workspace admins only.
  foreach t in array array['fd_settings', 'fd_hours', 'fd_services'] loop
    execute format('create policy "admins add %1$s" on public.%1$I for insert to authenticated with check (public.ws_is_admin(workspace_id) and public.ws_can_write(workspace_id))', t);
    execute format('create policy "admins change %1$s" on public.%1$I for update to authenticated using (public.ws_is_admin(workspace_id) and public.ws_can_write(workspace_id)) with check (public.ws_is_admin(workspace_id) and public.ws_can_write(workspace_id))', t);
  end loop;
  -- Daily work: every member, while the trial or subscription is running.
  foreach t in array array['fd_customers', 'fd_enquiries', 'fd_requests'] loop
    execute format('create policy "members change %1$s" on public.%1$I for update to authenticated using (public.ws_can_write(workspace_id)) with check (public.ws_can_write(workspace_id))', t);
  end loop;
  foreach t in array array['fd_customers', 'fd_enquiries'] loop
    execute format('create policy "members add %1$s" on public.%1$I for insert to authenticated with check (public.ws_can_write(workspace_id))', t);
  end loop;
end $$;

create policy "admins delete services" on public.fd_services for delete to authenticated
  using (public.ws_is_admin(workspace_id));
-- Deleting a customer removes their requests, enquiries and follow-ups. This
-- stays possible after a trial ends, because people can ask to be removed.
create policy "admins delete customers" on public.fd_customers for delete to authenticated
  using (public.ws_is_admin(workspace_id));

create policy "members add followups" on public.fd_followups for insert to authenticated
  with check (public.ws_can_write(workspace_id) and (assignee_id is null or exists (
    select 1 from public.workspace_members m
    where m.workspace_id = fd_followups.workspace_id and m.user_id = assignee_id and m.status = 'active')));
create policy "members change followups" on public.fd_followups for update to authenticated
  using (public.ws_can_write(workspace_id)) with check (public.ws_can_write(workspace_id));

-- ---------------------------------------------------------------------------
-- Set-up: called when a salon workspace is opened for the first time
-- ---------------------------------------------------------------------------
create or replace function public.fd_setup(ws uuid)
returns public.fd_settings
language plpgsql security definer set search_path = public
as $$
declare
  base text;
  candidate text;
  result public.fd_settings;
begin
  if not public.ws_is_member(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into result from public.fd_settings where workspace_id = ws;
  if result.workspace_id is not null then return result; end if;
  if not exists (select 1 from public.workspaces where id = ws and industry = 'salon') then
    raise exception 'not_a_salon';
  end if;
  select trim(both '-' from left(regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'), 40)) into base
  from public.workspaces where id = ws;
  -- Names in Arabic script leave nothing to build a link from.
  if char_length(base) < 3 then base := 'salon-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6); end if;
  candidate := base;
  while exists (select 1 from public.fd_settings where slug = candidate) loop
    candidate := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end loop;
  insert into public.fd_settings (workspace_id, slug) values (ws, candidate) on conflict do nothing;
  insert into public.fd_hours (workspace_id, weekday) select ws, d from generate_series(0, 6) d on conflict do nothing;
  select * into result from public.fd_settings where workspace_id = ws;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff actions. Security invoker: the policies above decide who may do it.
-- ---------------------------------------------------------------------------

-- Finds the customer by phone, or adds them. A saved name is never replaced.
create or replace function public.fd_customer_for(ws uuid, p_name text, p_phone text)
returns uuid
language plpgsql security invoker set search_path = public
as $$
declare c uuid;
begin
  insert into public.fd_customers (workspace_id, name, phone) values (ws, trim(p_name), p_phone)
  on conflict (workspace_id, phone) do nothing returning id into c;
  if c is null then
    select id into c from public.fd_customers where workspace_id = ws and phone = p_phone;
  end if;
  return c;
end;
$$;

-- Confirm, decline or suggest another time. Confirming after a suggestion
-- moves the appointment to the suggested time.
create or replace function public.fd_answer_request(p_id uuid, p_action text, p_time timestamptz default null)
returns text
language plpgsql security invoker set search_path = public
as $$
declare r public.fd_requests;
begin
  select * into r from public.fd_requests where id = p_id for update;
  if r.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action = 'confirm' then
    if r.status not in ('new', 'suggested') then raise exception 'already_answered'; end if;
    if (case when r.status = 'suggested' then r.suggested_at else r.starts_at end) <= now() then raise exception 'time_passed'; end if;
    update public.fd_requests set status = 'confirmed', suggested_at = null,
      starts_at = case when r.status = 'suggested' then r.suggested_at else r.starts_at end,
      answered_by = auth.uid(), answered_at = now() where id = p_id;
  elsif p_action = 'suggest' then
    if r.status = 'declined' then raise exception 'already_answered'; end if;
    if p_time is null or p_time <= now() then raise exception 'time_passed'; end if;
    update public.fd_requests set status = 'suggested', suggested_at = p_time,
      answered_by = auth.uid(), answered_at = now() where id = p_id;
  elsif p_action = 'decline' then
    if r.status = 'declined' then raise exception 'already_answered'; end if;
    update public.fd_requests set status = 'declined', suggested_at = null,
      answered_by = auth.uid(), answered_at = now() where id = p_id;
  else
    raise exception 'invalid_value';
  end if;
  return p_action;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public booking page
-- ---------------------------------------------------------------------------

-- What visitors may see: name, services, hours, WhatsApp. Null when the page
-- does not exist, is switched off, or the workspace is expired or suspended.
create or replace function public.fd_public_page(p_slug text)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'name', w.name, 'country', w.country, 'timeZone', w.time_zone, 'whatsapp', s.whatsapp,
    'introEn', s.intro_en, 'introAr', s.intro_ar,
    'services', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'en', v.name_en, 'ar', v.name_ar) order by v.name_en), '[]'::jsonb)
                 from public.fd_services v where v.workspace_id = w.id and v.active),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('weekday', h.weekday, 'closed', h.closed, 'open', h.open_min, 'close', h.close_min) order by h.weekday), '[]'::jsonb)
              from public.fd_hours h where h.workspace_id = w.id))
  from public.fd_settings s join public.workspaces w on w.id = s.workspace_id
  where s.slug = p_slug and s.booking_enabled and w.industry = 'salon'
    and public.ws_effective_status(w.id) in ('trialing', 'active', 'past_due');
$$;

-- Saves a request and returns its reference.
create or replace function public.fd_submit_request(
  p_slug text, p_service uuid, p_starts_at timestamptz, p_name text, p_phone text, p_note text, p_locale text
)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  ws uuid;
  tz text;
  local_time timestamp;
  mins integer;
  svc public.fd_services;
  c uuid;
  ref text;
begin
  select w.id, w.time_zone into ws, tz
  from public.fd_settings s join public.workspaces w on w.id = s.workspace_id
  where s.slug = p_slug and s.booking_enabled and w.industry = 'salon'
    and public.ws_effective_status(w.id) in ('trialing', 'active', 'past_due');
  if ws is null then raise exception 'page_closed'; end if;

  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120
     or coalesce(p_phone, '') !~ '^[1-9][0-9]{6,14}$' or char_length(coalesce(p_note, '')) > 500 then
    raise exception 'validation';
  end if;
  select * into svc from public.fd_services where id = p_service and workspace_id = ws and active;
  if svc.id is null then raise exception 'validation'; end if;

  if p_starts_at is null or p_starts_at <= now() or p_starts_at > now() + interval '60 days' then raise exception 'time_unavailable'; end if;
  local_time := p_starts_at at time zone tz;
  mins := extract(hour from local_time)::int * 60 + extract(minute from local_time)::int;
  if not exists (
    select 1 from public.fd_hours h where h.workspace_id = ws and h.weekday = extract(dow from local_time)::int
      and not h.closed and mins >= h.open_min and mins < h.close_min) then
    raise exception 'time_unavailable';
  end if;

  -- One at a time per salon, so the limits below cannot be raced.
  perform pg_advisory_xact_lock(hashtext('fd_request:' || ws::text));
  if (select count(*) from public.fd_requests where workspace_id = ws and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'too_many';
  end if;
  if (select count(*) from public.fd_requests r join public.fd_customers k on k.id = r.customer_id
      where r.workspace_id = ws and k.phone = p_phone and r.status in ('new', 'suggested') and r.starts_at > now()) >= 3 then
    raise exception 'too_many';
  end if;

  insert into public.fd_customers (workspace_id, name, phone) values (ws, trim(p_name), p_phone)
  on conflict (workspace_id, phone) do nothing returning id into c;
  if c is null then select id into c from public.fd_customers where workspace_id = ws and phone = p_phone; end if;

  loop
    ref := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.fd_requests where workspace_id = ws and reference = ref);
  end loop;
  insert into public.fd_requests (workspace_id, reference, customer_id, service_id, customer_name, service_name_en, service_name_ar, starts_at, note, locale)
  values (ws, ref, c, svc.id, trim(p_name), svc.name_en, svc.name_ar, p_starts_at, nullif(trim(p_note), ''), case when p_locale = 'ar' then 'ar' else 'en' end);
  return ref;
end;
$$;

revoke all on function public.fd_setup(uuid) from public, anon;
revoke all on function public.fd_customer_for(uuid, text, text) from public, anon;
revoke all on function public.fd_answer_request(uuid, text, timestamptz) from public, anon;
grant execute on function public.fd_setup(uuid) to authenticated;
grant execute on function public.fd_customer_for(uuid, text, text) to authenticated;
grant execute on function public.fd_answer_request(uuid, text, timestamptz) to authenticated;
revoke all on function public.fd_public_page(text) from public;
revoke all on function public.fd_submit_request(text, uuid, timestamptz, text, text, text, text) from public;
grant execute on function public.fd_public_page(text) to anon, authenticated;
grant execute on function public.fd_submit_request(text, uuid, timestamptz, text, text, text, text) to anon, authenticated;
