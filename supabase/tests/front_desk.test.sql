-- Front desk tests: salon set-up, isolation, roles, booking page limits,
-- answering requests. Run with supabase/tests/run.sh (local Postgres only).
set client_min_messages = warning;
begin;

insert into auth.users (id, email) values
  ('50000000-0000-0000-0000-00000000000a', 'owner@salon-a.test'),
  ('50000000-0000-0000-0000-00000000000b', 'desk@salon-a.test'),
  ('50000000-0000-0000-0000-00000000000c', 'owner@salon-b.test'),
  ('50000000-0000-0000-0000-00000000000d', 'platform2@smartnexera.test');
insert into public.user_roles (user_id, role) values ('50000000-0000-0000-0000-00000000000d', 'owner');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
  execute 'set role anon';
end $$;
create or replace function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'expected "%", got "%" for %', want, sqlerrm, q; end if;
    return;
  end;
  raise exception 'expected "%" but it succeeded: %', want, q;
end $$;
create temp table fd (k text primary key, v text);
grant all on fd to authenticated, anon;
create or replace function pg_temp.v(key text) returns text language sql as $$ select v from fd where k = key $$;
-- Tomorrow at 10:00 in Qatar
insert into fd values ('t', (((now() at time zone 'Asia/Qatar')::date + 1 + time '10:00') at time zone 'Asia/Qatar')::text);

-- Two salons, one receptionist
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
insert into fd values ('a', public.create_workspace('Rose Salon', 'salon', 'Qatar', 'Asia/Qatar', 'en', '1-10', 'Owner A', 'ceo')::text);
select public.fd_setup(pg_temp.v('a')::uuid) \gset
select public.fd_setup(pg_temp.v('a')::uuid) \gset
insert into fd values ('tok', public.create_invitation(pg_temp.v('a')::uuid, 'desk@salon-a.test', 'employee', 'other', null, 'Desk'));
insert into public.fd_services (workspace_id, name_en, name_ar) values (pg_temp.v('a')::uuid, 'Haircut', 'قص شعر');
insert into fd select 'svc', id::text from public.fd_services;
do $$ begin
  assert (select slug from public.fd_settings) = 'rose-salon', 'link comes from the name';
  assert (select count(*) from public.fd_hours) = 7, 'a week of hours';
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
select public.accept_invitation(pg_temp.v('tok')) \gset
select pg_temp.as_user('50000000-0000-0000-0000-00000000000c') \gset
insert into fd values ('b', public.create_workspace('Rose Salon', 'salon', 'Qatar', 'Asia/Qatar', 'ar', '1-10', 'Owner B', 'ceo')::text);
select public.fd_setup(pg_temp.v('b')::uuid) \gset
do $$ begin
  assert (select slug from public.fd_settings) like 'rose-salon-%', 'same name gets a different link';
end $$;
select pg_temp.fails(format('select public.fd_setup(%L)', pg_temp.v('a')), 'forbidden') \gset

-- Booking page: closed until switched on
select pg_temp.as_anon() \gset
do $$ begin assert public.fd_public_page('rose-salon') is null, 'closed page shows nothing'; end $$;
select pg_temp.fails(format('select public.fd_submit_request(''rose-salon'', %L, %L, ''Sara'', ''97450000001'', '''', ''en'')', pg_temp.v('svc'), pg_temp.v('t')), 'page_closed') \gset
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
-- Reception cannot change settings
update public.fd_settings set booking_enabled = true;
do $$ begin assert not (select booking_enabled from public.fd_settings), 'reception cannot open the page'; end $$;
select pg_temp.fails(format('insert into public.fd_services (workspace_id, name_en) values (%L, ''X'')', pg_temp.v('a')), 'row-level security') \gset
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
update public.fd_settings set booking_enabled = true;

select pg_temp.as_anon() \gset
do $$ begin
  assert public.fd_public_page('rose-salon') ->> 'name' = 'Rose Salon', 'open page';
  assert not (public.fd_public_page('rose-salon') ? 'alertEmail'), 'alert address is never public';
end $$;
insert into fd values ('ref', public.fd_submit_request('rose-salon', pg_temp.v('svc')::uuid, pg_temp.v('t')::timestamptz, 'Sara', '97450000001', 'Short hair', 'ar'));
select pg_temp.fails(format('select public.fd_submit_request(''rose-salon'', %L, now() - interval ''1 hour'', ''Sara'', ''97450000001'', '''', ''en'')', pg_temp.v('svc')), 'time_unavailable') \gset
select pg_temp.fails(format('select public.fd_submit_request(''rose-salon'', %L, %L::timestamptz + interval ''13 hours'', ''Sara'', ''97450000001'', '''', ''en'')', pg_temp.v('svc'), pg_temp.v('t')), 'time_unavailable') \gset
select pg_temp.fails(format('select public.fd_submit_request(''rose-salon'', %L, %L, ''Sara'', ''50000001'', '''', ''en'')', gen_random_uuid(), pg_temp.v('t')), 'validation') \gset
select public.fd_submit_request('rose-salon', pg_temp.v('svc')::uuid, pg_temp.v('t')::timestamptz, 'Someone else', '97450000001', '', 'en') \gset
select public.fd_submit_request('rose-salon', pg_temp.v('svc')::uuid, pg_temp.v('t')::timestamptz, 'Sara', '97450000001', '', 'en') \gset
select pg_temp.fails(format('select public.fd_submit_request(''rose-salon'', %L, %L, ''Sara'', ''97450000001'', '''', ''en'')', pg_temp.v('svc'), pg_temp.v('t')), 'too_many') \gset
-- Visitors cannot read or write the tables directly
select pg_temp.fails('select * from public.fd_requests', 'permission denied') \gset
select pg_temp.fails('select * from public.fd_customers', 'permission denied') \gset
select pg_temp.fails('select public.fd_customer_for(gen_random_uuid(), ''x'', ''97450000009'')', 'permission denied') \gset

-- Reception works on requests
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
insert into fd select 'req', id::text from public.fd_requests where reference = pg_temp.v('ref');
do $$ begin
  assert (select count(*) from public.fd_requests) = 3, 'staff see the requests';
  assert (select name from public.fd_customers) = 'Sara', 'a visitor cannot rename a saved customer';
end $$;
select public.fd_answer_request(pg_temp.v('req')::uuid, 'suggest', pg_temp.v('t')::timestamptz + interval '1 hour') \gset
select public.fd_answer_request(pg_temp.v('req')::uuid, 'confirm') \gset
do $$ begin
  assert (select status = 'confirmed' and starts_at = pg_temp.v('t')::timestamptz + interval '1 hour' and suggested_at is null
          from public.fd_requests where id = pg_temp.v('req')::uuid), 'confirming takes the suggested time';
end $$;
select pg_temp.fails(format('select public.fd_answer_request(%L, ''confirm'')', pg_temp.v('req')), 'already_answered') \gset
select pg_temp.fails(format('select public.fd_answer_request(%L, ''suggest'', now() - interval ''1 day'')', pg_temp.v('req')), 'time_passed') \gset
insert into fd values ('cust', public.fd_customer_for(pg_temp.v('a')::uuid, 'Other name', '97450000001')::text);
insert into public.fd_followups (workspace_id, customer_id, reason, due_on, assignee_id)
  values (pg_temp.v('a')::uuid, pg_temp.v('cust')::uuid, 'Call back', current_date, '50000000-0000-0000-0000-00000000000a');
select pg_temp.fails(format('insert into public.fd_followups (workspace_id, customer_id, reason, due_on, assignee_id) values (%L, %L, ''x'', current_date, ''50000000-0000-0000-0000-00000000000c'')', pg_temp.v('a'), pg_temp.v('cust')), 'row-level security') \gset
delete from public.fd_customers;
do $$ begin assert (select count(*) from public.fd_customers) = 1, 'reception cannot delete customers'; end $$;

-- The other salon sees nothing and cannot link to it
select pg_temp.as_user('50000000-0000-0000-0000-00000000000c') \gset
do $$ begin
  assert (select count(*) from public.fd_requests) = 0 and (select count(*) from public.fd_customers) = 0
     and (select count(*) from public.fd_followups) = 0 and (select count(*) from public.fd_settings) = 1, 'salons are separate';
end $$;
select pg_temp.fails(format('select public.fd_answer_request(%L, ''decline'')', pg_temp.v('req')), 'forbidden') \gset
select pg_temp.fails(format('insert into public.fd_enquiries (workspace_id, customer_id, question) values (%L, %L, ''x'')', pg_temp.v('b'), pg_temp.v('cust')), 'foreign key') \gset
select pg_temp.fails(format('select public.fd_customer_for(%L, ''x'', ''97450000009'')', pg_temp.v('a')), 'row-level security') \gset

-- SmartNexera staff cannot read a salon's customers
select pg_temp.as_user('50000000-0000-0000-0000-00000000000d') \gset
do $$ begin
  assert (select count(*) from public.fd_customers) = 0 and (select count(*) from public.fd_requests) = 0, 'platform admins see no customer details';
end $$;

-- An ended trial: readable, not writable, booking page closed
reset role;
update public.workspace_subscriptions set trial_ends_at = now() - interval '1 day' where workspace_id = pg_temp.v('a')::uuid;
select pg_temp.as_anon() \gset
do $$ begin assert public.fd_public_page('rose-salon') is null, 'expired page is closed'; end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
do $$ begin assert (select count(*) from public.fd_requests) = 3, 'data stays readable'; end $$;
select pg_temp.fails(format('select public.fd_customer_for(%L, ''x'', ''97450000009'')', pg_temp.v('a')), 'row-level security') \gset
-- Removing a customer removes everything about them
delete from public.fd_customers;
do $$ begin assert (select count(*) from public.fd_requests) + (select count(*) from public.fd_followups) = 0, 'deleting a customer removes their records'; end $$;
reset role;
rollback;
\echo 'front_desk.test.sql: all assertions passed'
