-- Facility management tests: usernames, department access, tenant isolation,
-- KPI calculations, document search and report approval.
set client_min_messages = warning;
-- Everything is rolled back, so the other test files see a clean database.
begin;

insert into auth.users (id, email, email_confirmed_at) values
  ('50000000-0000-0000-0000-00000000000a', 'fm-owner@gulf.test', now()),
  ('50000000-0000-0000-0000-00000000000b', 'fm-hvac@gulf.test', now()),
  ('50000000-0000-0000-0000-00000000000c', 'fm-manager@gulf.test', now()),
  ('50000000-0000-0000-0000-00000000000d', 'fm-tech@gulf.test', now()),
  ('60000000-0000-0000-0000-00000000000a', 'fm-rival@rival.test', now()),
  ('60000000-0000-0000-0000-00000000000f', 'fm-platform@smartnexera.test', now());
insert into public.user_roles (user_id, role) values ('60000000-0000-0000-0000-00000000000f', 'owner');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

create temp table fx (k text primary key, v text);
grant all on fx to authenticated, anon;
create or replace function pg_temp.id(key text) returns uuid language sql stable as $$ select v::uuid from fx where k = key $$;

-- 1. Usernames ---------------------------------------------------------------
set role anon;
do $$ begin
  assert public.username_available('gulf.owner'), 'free username, checked before sign-up';
  assert not public.username_available('admin'), 'reserved name';
  assert not public.username_available('a b'), 'spaces are not allowed';
  assert not public.username_available('x@y.test'), 'an email is not a username';
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
select public.save_my_details('Gulf.Owner', '+97450000000', 'Qatar', 'Gulf FM', 'FM Manager') \gset
do $$ begin
  assert (select username from public.user_profiles) = 'gulf.owner', 'stored in lower case';
  assert not public.username_available('GULF.owner'), 'taken, whatever the case';
  perform public.save_my_details(p_mobile => '+97450000001');
  assert (select username || mobile || country from public.user_profiles) = 'gulf.owner+97450000001Qatar', 'other details are kept';
end $$;
select pg_temp.as_user('60000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.user_profiles) = 0, 'cannot read other profiles';
  begin
    perform public.save_my_details('gulf.owner');
    assert false, 'username must be unique';
  exception when unique_violation then null; end;
  begin
    insert into public.user_profiles (user_id, username) values ('60000000-0000-0000-0000-00000000000a', 'direct');
    assert false, 'no direct writes';
  exception when insufficient_privilege then null; end;
end $$;

-- 2. Workspaces, roles and departments --------------------------------------
insert into fx values ('rival', public.create_workspace('Rival FM', 'facilities_management', 'UAE', 'Asia/Dubai', 'en', '', 'Rival', 'fm_manager')::text);
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
insert into fx values ('ws', public.create_workspace('Gulf FM', 'facilities_management', 'Qatar', 'Asia/Qatar', 'en', '', 'Omar', 'fm_manager')::text);
insert into fx values ('t1', public.create_invitation(pg_temp.id('ws'), 'fm-hvac@gulf.test', 'employee', 'hvac_engineer', null, 'Hana'));
insert into fx values ('t2', public.create_invitation(pg_temp.id('ws'), 'fm-manager@gulf.test', 'manager', 'maintenance_manager', null, 'Majid'));
insert into fx values ('t3', public.create_invitation(pg_temp.id('ws'), 'fm-tech@gulf.test', 'employee', 'fm_technician', null, 'Tariq'));
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
select public.accept_invitation((select v from fx where k = 't1')) \gset
select pg_temp.as_user('50000000-0000-0000-0000-00000000000c') \gset
select public.accept_invitation((select v from fx where k = 't2')) \gset
select pg_temp.as_user('50000000-0000-0000-0000-00000000000d') \gset
select public.accept_invitation((select v from fx where k = 't3')) \gset
do $$ begin
  assert (select job_role from public.workspace_members where full_name = 'Omar') = 'fm_manager', 'facility job role accepted';
  assert (select fm_departments from public.workspace_members where full_name = 'Hana') = '{hvac}', 'engineer starts in their department';
  assert (select fm_departments from public.workspace_members where full_name = 'Tariq') = '{}', 'technician waits for an admin';
  begin
    perform public.set_member_fm_departments((select id from public.workspace_members where full_name = 'Tariq'), '{electrical}');
    assert false, 'members cannot give themselves departments';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
select public.set_member_fm_departments((select id from public.workspace_members where full_name = 'Tariq'), '{plumbing,nonsense,electrical}') \gset
do $$ begin
  assert (select fm_departments from public.workspace_members where full_name = 'Tariq') = '{electrical,plumbing}', 'only known departments are stored';
end $$;

-- 3. Records and department access ------------------------------------------
insert into public.fm_contractors (id, workspace_id, name, department) values
  ('70000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 'CoolAir', 'hvac'),
  ('70000000-0000-0000-0000-000000000002', pg_temp.id('ws'), 'VoltPro', 'electrical');
insert into public.fm_equipment (id, workspace_id, tag, name, department) values
  ('71000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 'CH-01', 'Chiller 1', 'hvac'),
  ('71000000-0000-0000-0000-000000000002', pg_temp.id('ws'), 'DB-07', 'Distribution board 7', 'electrical');
insert into public.fm_work_orders (workspace_id, kind, title, department, contractor_id, planned_date, status, completed_at) values
  (pg_temp.id('ws'), 'ppm', 'Chiller service A', 'hvac', '70000000-0000-0000-0000-000000000001', '2026-11-05', 'completed', '2026-11-05 09:00+03'),
  (pg_temp.id('ws'), 'ppm', 'Chiller service B', 'hvac', '70000000-0000-0000-0000-000000000001', '2026-11-10', 'completed', '2026-11-14 09:00+03'),
  (pg_temp.id('ws'), 'ppm', 'AHU filters', 'hvac', '70000000-0000-0000-0000-000000000001', '2026-11-20', 'open', null),
  (pg_temp.id('ws'), 'ppm', 'Cancelled visit', 'hvac', '70000000-0000-0000-0000-000000000001', '2026-11-21', 'cancelled', null),
  (pg_temp.id('ws'), 'ppm', 'No date yet', 'hvac', null, null, 'open', null),
  (pg_temp.id('ws'), 'ppm', 'December visit', 'hvac', null, '2026-12-01', 'open', null),
  (pg_temp.id('ws'), 'ppm', 'DB inspection', 'electrical', '70000000-0000-0000-0000-000000000002', '2026-11-12', 'completed', '2026-11-12 10:00+03');
insert into public.fm_work_orders (workspace_id, kind, title, department, equipment_id, reported_at, responded_at, completed_at, status, sla_hours, downtime_hours) values
  (pg_temp.id('ws'), 'cm', 'High pressure trip', 'hvac', '71000000-0000-0000-0000-000000000001', '2026-11-03 08:00+03', '2026-11-03 09:00+03', '2026-11-03 14:00+03', 'completed', 8, 6),
  (pg_temp.id('ws'), 'cm', 'Trip again', 'hvac', '71000000-0000-0000-0000-000000000001', '2026-11-18 08:00+03', '2026-11-18 11:00+03', '2026-11-19 08:00+03', 'completed', 8, null),
  -- 23:30 UTC on 31 October is 1 November in Qatar.
  (pg_temp.id('ws'), 'cm', 'Night call', 'hvac', null, '2026-10-31 23:30+00', null, null, 'open', null, null);

do $$
declare k record;
begin
  select sum(ppm_planned) p, sum(ppm_completed) c, sum(ppm_on_time) ot, sum(ppm_overdue) od, sum(cm_total) t, sum(cm_closed) cl,
         sum(response_hours) rh, sum(response_n) rn, sum(resolution_hours) sh, sum(sla_met) sm, sum(sla_n) sn, sum(k2.downtime_hours) dh, sum(downtime_n) dn
    into k from public.fm_kpi_rows(pg_temp.id('ws'), '2026-11-01', '2026-11-30') k2 where department = 'hvac';
  assert k.p = 3 and k.c = 2 and k.ot = 1 and k.od = 1, 'PPM: planned, completed, on time, overdue; cancelled and undated left out';
  assert k.t = 3 and k.cl = 2, 'CM counted by reported day in the workspace time zone';
  assert k.rh = 4 and k.rn = 2 and k.sh = 30, 'response and resolution hours only where recorded';
  assert k.sm = 1 and k.sn = 2, 'SLA met only for measurable jobs';
  assert k.dh = 6 and k.dn = 1, 'missing downtime is not zero';
  assert (select ppm from public.fm_undated(pg_temp.id('ws'))) = 1, 'undated PPM is reported';
  assert (select failures from public.fm_repeat_failures(pg_temp.id('ws'), '2026-11-01', '2026-11-30') where tag = 'CH-01') = 2, 'repeat failure found';
end $$;

-- HVAC engineer: own department only.
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert (select count(*) from public.fm_work_orders where department = 'electrical') = 0, 'no other department';
  assert (select count(*) from public.fm_work_orders where department = 'hvac') = 9, 'own department';
  assert (select count(*) from public.fm_kpi_rows(pg_temp.id('ws'), '2026-11-01', '2026-11-30') where department = 'electrical') = 0, 'KPIs follow the same access';
  begin
    insert into public.fm_work_orders (workspace_id, kind, title, department) values (pg_temp.id('ws'), 'cm', 'x', 'electrical');
    assert false, 'cannot add to another department';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.fm_contractors (workspace_id, name) values (pg_temp.id('ws'), 'Mine');
    assert false, 'only managers add contractors';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.fm_work_orders (workspace_id, kind, title, department, assigned_to)
    values (pg_temp.id('ws'), 'cm', 'x', 'hvac', '60000000-0000-0000-0000-00000000000a');
    assert false, 'assignee must be in the workspace';
  exception when raise_exception then null; end;
  delete from public.fm_work_orders;
  assert (select count(*) from public.fm_work_orders where department = 'hvac') = 9, 'only managers delete';
end $$;

-- 4. Documents and search ----------------------------------------------------
insert into public.fm_documents (id, workspace_id, file_name, file_type, size_bytes, doc_type, department, storage_path)
values ('72000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 'CoolAir November.pdf', 'pdf', 1000, 'contractor_report', 'hvac',
        (select v from fx where k = 'ws') || '/abc12345/report.pdf');
insert into public.fm_document_chunks (document_id, workspace_id, position, ref, content) values
  ('72000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 0, 'Page 1', 'Chiller CH-01 suction pressure was low. Filters replaced on AHU-3.'),
  ('72000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 1, 'Page 2', 'تم استبدال المرشحات في وحدة مناولة الهواء');
insert into storage.objects (bucket_id, name) values ('fm-documents', (select v from fx where k = 'ws') || '/abc12345/report.pdf');
do $$ begin
  assert (select ref from public.fm_search_documents(pg_temp.id('ws'), 'What was the suction pressure?') limit 1) = 'Page 1', 'search finds the page';
  assert (select ref from public.fm_search_documents(pg_temp.id('ws'), 'المرشحات') limit 1) = 'Page 2', 'Arabic search';
  assert (select count(*) from public.fm_search_documents(pg_temp.id('ws'), '''; drop table x; --  & | ! :*')) = 0, 'odd input is safe';
  assert (select count(*) from public.fm_search_documents(pg_temp.id('ws'), '')) = 0, 'empty query';
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000d') \gset
do $$ begin
  assert (select count(*) from public.fm_documents) = 0, 'technician of other departments cannot see the document';
  assert (select count(*) from public.fm_document_chunks) = 0, 'nor its text';
  assert (select count(*) from public.fm_search_documents(pg_temp.id('ws'), 'suction')) = 0, 'nor find it';
  assert (select count(*) from storage.objects where bucket_id = 'fm-documents') = 0, 'nor download it';
end $$;

-- 5. Reports: drafts, no forged approval ------------------------------------
do $$ begin
  begin
    insert into public.fm_reports (workspace_id, title, period_from, period_to) values (pg_temp.id('ws'), 'x', '2026-11-01', '2026-11-30');
    assert false, 'employees cannot create client reports';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000c') \gset
do $$ begin
  begin
    insert into public.fm_reports (workspace_id, title, period_from, period_to, status, approved_name) values (pg_temp.id('ws'), 'x', '2026-11-01', '2026-11-30', 'approved', 'Someone');
    assert false, 'cannot insert an approved report';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.fm_reports (id, workspace_id, title, period_from, period_to) values ('73000000-0000-0000-0000-000000000001', pg_temp.id('ws'), 'November', '2026-11-01', '2026-11-30');
do $$ begin
  begin
    update public.fm_reports set approved_name = 'Someone';
    assert false, 'signature fields cannot be written';
  exception when insufficient_privilege then null; end;
  begin
    perform public.fm_review_report('73000000-0000-0000-0000-000000000001', 'approve');
    assert false, 'must be submitted first';
  exception when raise_exception then null; end;
  perform public.fm_review_report('73000000-0000-0000-0000-000000000001', 'submit');
  update public.fm_reports set title = 'changed';
  assert (select title from public.fm_reports) = 'November', 'a submitted report is locked';
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  begin
    perform public.fm_review_report('73000000-0000-0000-0000-000000000001', 'approve');
    assert false, 'engineers cannot approve';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  perform public.fm_review_report('73000000-0000-0000-0000-000000000001', 'approve');
  assert (select approved_name || '/' || submitted_name from public.fm_reports) = 'Omar/Majid', 'real names of who approved and submitted';
end $$;

-- 6. Other companies and the platform owner see nothing ---------------------
do $$
declare
  uid text;
  t text;
  n bigint;
begin
  foreach uid in array array['60000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-00000000000f'] loop
    perform pg_temp.as_user(uid);
    foreach t in array array['fm_settings', 'fm_contractors', 'fm_equipment', 'fm_work_orders', 'fm_observations', 'fm_checklists',
                             'fm_documents', 'fm_document_chunks', 'fm_reports'] loop
      execute format('select count(*) from public.%I', t) into n;
      assert n = 0, format('%s hidden from %s', t, uid);
    end loop;
    select count(*) into n from public.fm_search_documents(pg_temp.id('ws'), 'suction');
    assert n = 0, 'search hidden';
    select count(*) into n from storage.objects where bucket_id = 'fm-documents';
    assert n = 0, 'files hidden';
    begin
      insert into public.fm_work_orders (workspace_id, kind, title) values (pg_temp.id('ws'), 'cm', 'x');
      assert false, 'cannot write into another company';
    exception when insufficient_privilege then null; end;
    begin
      insert into storage.objects (bucket_id, name) values ('fm-documents', pg_temp.id('ws')::text || '/abc12345/evil.pdf');
      assert false, 'cannot upload into another company';
    exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.as_user('60000000-0000-0000-0000-00000000000a');
  -- A rival cannot point a record at another company's contractor.
  begin
    insert into public.fm_work_orders (workspace_id, kind, title, contractor_id) values (pg_temp.id('rival'), 'cm', 'x', '70000000-0000-0000-0000-000000000001');
    assert false, 'links stay inside a workspace';
  exception when foreign_key_violation then null; end;
end $$;

-- 7. Ended trial: readable, not writable ------------------------------------
reset role;
update public.workspace_subscriptions set trial_ends_at = now() - interval '1 day' where workspace_id = pg_temp.id('ws');
select pg_temp.as_user('50000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.fm_work_orders) > 0, 'data stays readable';
  begin
    insert into public.fm_work_orders (workspace_id, kind, title) values (pg_temp.id('ws'), 'cm', 'x');
    assert false, 'read-only after the trial';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'fm.test.sql: all assertions passed'
