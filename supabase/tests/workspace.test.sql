-- AI assistant SaaS tests: tenant isolation, roles, invitations, trial,
-- private conversations. Run with supabase/tests/run.sh (local Postgres only).
set client_min_messages = warning;

insert into auth.users (id, email, email_confirmed_at) values
  ('10000000-0000-0000-0000-00000000000a', 'owner-a@acme.test', now()),
  ('10000000-0000-0000-0000-00000000000b', 'employee-a@acme.test', now()),
  ('10000000-0000-0000-0000-00000000000c', 'admin-a@acme.test', now()),
  ('20000000-0000-0000-0000-00000000000a', 'owner-b@beta.test', now()),
  ('30000000-0000-0000-0000-00000000000a', 'unverified@x.test', null),
  ('30000000-0000-0000-0000-00000000000b', 'wrong-person@x.test', now());
-- A SmartNexera platform admin (from the CRM roles).
insert into auth.users (id, email) values ('40000000-0000-0000-0000-00000000000a', 'platform@smartnexera.test');
insert into public.user_roles (user_id, role) values ('40000000-0000-0000-0000-00000000000a', 'owner');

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
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

-- Session variables for the workspace ids
create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;

-- 1. Workspace creation and trial ------------------------------------------
select pg_temp.as_user('30000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  begin
    perform public.create_workspace('Unverified Co', 'trading', 'Qatar', 'Asia/Qatar', 'en', '1-10', 'U', 'ceo');
    assert false, 'unverified email must not create a workspace';
  exception when sqlstate '28000' then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
insert into ids values ('a', public.create_workspace('Acme Maintenance', 'maintenance', 'Qatar', 'Asia/Qatar', 'en', '11-50', 'Owner A', 'ceo')::text);
do $$
declare s public.workspace_subscriptions;
begin
  select * into s from public.workspace_subscriptions where workspace_id = (select v::uuid from ids where k = 'a');
  assert s.status = 'trialing', 'trial starts on workspace creation';
  assert s.trial_ends_at - s.trial_started_at = interval '30 days', 'trial lasts exactly 30 days (server time)';
  assert public.ws_role((select v::uuid from ids where k = 'a')) = 'owner', 'creator is owner';
  assert public.ws_can_write((select v::uuid from ids where k = 'a')), 'trial workspace can write';
  begin
    perform public.create_workspace('Second', 'trading', '', '', 'en', '', '', 'ceo');
    assert false, 'one active workspace per user';
  exception when unique_violation then null; end;
end $$;

select pg_temp.as_user('20000000-0000-0000-0000-00000000000a') \gset
insert into ids values ('b', public.create_workspace('Beta Construction', 'construction', 'UAE', 'Asia/Dubai', 'ar', '51-200', 'Owner B', 'general_manager')::text);

-- 2. Invitations --------------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
insert into ids values ('dept', public.upsert_department((select v::uuid from ids where k = 'a'), 'Operations')::text);
insert into ids values ('tok_emp', public.create_invitation((select v::uuid from ids where k = 'a'), 'Employee-A@acme.test', 'employee', 'technician', (select v::uuid from ids where k = 'dept'), 'Tech One'));
insert into ids values ('tok_admin', public.create_invitation((select v::uuid from ids where k = 'a'), 'admin-a@acme.test', 'admin', 'hr_admin', null, null));
do $$ begin
  assert (select count(*) from public.workspace_invitations where token_hash = (select v from ids where k = 'tok_emp')) = 0,
    'plain token is not stored';
  assert (select email from public.workspace_invitations where full_name = 'Tech One') = 'employee-a@acme.test', 'email lower-cased';
end $$;

-- Owner B cannot invite into workspace A or see its invitations.
select pg_temp.as_user('20000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  begin
    perform public.create_invitation((select v::uuid from ids where k = 'a'), 'x@x.test', 'employee', 'other', null, null);
    assert false, 'other tenant cannot invite';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.workspace_invitations where workspace_id = (select v::uuid from ids where k = 'a')) = 0,
    'other tenant sees no invitations';
end $$;

-- Wrong person cannot use someone else's invitation.
select pg_temp.as_user('30000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  begin
    perform public.accept_invitation((select v from ids where k = 'tok_emp'));
    assert false, 'email mismatch must fail';
  exception when insufficient_privilege then null; end;
  begin
    perform public.accept_invitation('not-a-real-token');
    assert false, 'bad token must fail';
  exception when raise_exception then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert public.accept_invitation((select v from ids where k = 'tok_emp')) = (select v::uuid from ids where k = 'a'), 'employee joins';
  assert public.ws_role((select v::uuid from ids where k = 'a')) = 'employee', 'employee role';
  begin
    perform public.accept_invitation((select v from ids where k = 'tok_emp'));
    assert false, 'token cannot be replayed';
  exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('10000000-0000-0000-0000-00000000000c') \gset
select public.accept_invitation((select v from ids where k = 'tok_admin')) \gset

-- 3. Roles: no self-elevation ------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000b') \gset
do $$
declare me uuid := (select id from public.workspace_members where user_id = '10000000-0000-0000-0000-00000000000b');
begin
  begin
    perform public.update_member(me, 'admin', 'technician', null, 'active', null);
    assert false, 'employee cannot elevate self';
  exception when insufficient_privilege then null; end;
  begin
    update public.workspace_members set access_role = 'owner' where id = me;
    assert (select access_role from public.workspace_members where id = me) = 'employee', 'direct update has no effect';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000c') \gset
do $$
declare
  me uuid := (select id from public.workspace_members where user_id = '10000000-0000-0000-0000-00000000000c');
  owner_m uuid := (select id from public.workspace_members where user_id = '10000000-0000-0000-0000-00000000000a');
  emp uuid := (select id from public.workspace_members where user_id = '10000000-0000-0000-0000-00000000000b');
begin
  begin
    perform public.update_member(me, 'owner', 'hr_admin', null, 'active', null);
    assert false, 'admin cannot make self owner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.update_member(owner_m, 'owner', 'ceo', null, 'deactivated', null);
    assert false, 'admin cannot deactivate owner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.update_member(emp, 'admin', 'technician', null, 'active', null);
    assert false, 'only owner promotes to admin';
  exception when insufficient_privilege then null; end;
  perform public.update_member(emp, 'manager', 'supervisor', null, 'active', 'Shift lead');
  assert (select job_role from public.workspace_members where id = emp) = 'supervisor', 'admin can change job role';
end $$;

-- 4. Private conversations ---------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000b') \gset
insert into public.assistant_conversations (id, workspace_id, user_id, title)
values ('50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'My private chat');
insert into public.assistant_messages (conversation_id, workspace_id, user_id, role, content)
values ('50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'user', 'private note');
do $$ begin
  assert (select count(*) from public.assistant_messages) = 1, 'author reads own messages';
end $$;
insert into public.assistant_attachments (message_id, conversation_id, workspace_id, user_id, file_name, file_type, size_bytes, text_content)
values ((select id from public.assistant_messages limit 1), '50000000-0000-0000-0000-000000000001',
        (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'site-report.docx', 'docx', 1200, 'Pump P-101 vibration high');
insert into public.assistant_attachments (message_id, conversation_id, workspace_id, user_id, file_name, file_type, size_bytes, media_type, image_base64)
values ((select id from public.assistant_messages limit 1), '50000000-0000-0000-0000-000000000001',
        (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'site-photo.jpg', 'image', 3, 'image/jpeg', '/9j/');
do $$ begin
  assert (select count(*) from public.assistant_attachments) = 2, 'author reads own attachments';
  begin
    insert into public.assistant_attachments (message_id, conversation_id, workspace_id, user_id, file_name, file_type, size_bytes)
    values ((select id from public.assistant_messages limit 1), '50000000-0000-0000-0000-000000000001',
            (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'empty.xlsx', 'xlsx', 3);
    assert false, 'a document needs text';
  exception when check_violation then null; end;
end $$;

-- Files the assistant creates, and originals in private storage
insert into public.assistant_messages (conversation_id, workspace_id, user_id, role, content)
values ('50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000b', 'assistant', 'Here is the workbook');
insert into public.assistant_files (message_id, conversation_id, workspace_id, user_id, file_name, mime_type, size_bytes, storage_path)
values ((select max(id) from public.assistant_messages), '50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'),
        '10000000-0000-0000-0000-00000000000b', 'daily-report.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 2048,
        '10000000-0000-0000-0000-00000000000b/outputs/x/daily-report.xlsx');
insert into storage.objects (bucket_id, name) values ('assistant-files', '10000000-0000-0000-0000-00000000000b/uploads/x/report.xlsx');
do $$ begin
  assert (select count(*) from public.assistant_files) = 1, 'author reads own generated files';
  assert (select count(*) from storage.objects where bucket_id = 'assistant-files') = 1, 'author reads own stored files';
  begin
    insert into public.assistant_files (message_id, conversation_id, workspace_id, user_id, file_name, mime_type, size_bytes, storage_path)
    values ((select max(id) from public.assistant_messages), '50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'),
            '10000000-0000-0000-0000-00000000000b', 'x.xlsx', 'application/octet-stream', 1, '10000000-0000-0000-0000-00000000000a/x.xlsx');
    assert false, 'generated file path must be in the author''s folder';
  exception when check_violation then null; end;
  begin
    insert into public.assistant_files (message_id, conversation_id, workspace_id, user_id, file_name, mime_type, size_bytes, storage_path)
    values ((select min(id) from public.assistant_messages), '50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'),
            '10000000-0000-0000-0000-00000000000b', 'x.xlsx', 'application/octet-stream', 1, '10000000-0000-0000-0000-00000000000b/x.xlsx');
    assert false, 'generated files attach only to assistant messages';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('assistant-files', '10000000-0000-0000-0000-00000000000a/uploads/evil.xlsx');
    assert false, 'cannot upload into another user''s folder';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.assistant_conversations) = 0, 'workspace owner cannot read employee conversations';
  assert (select count(*) from public.assistant_messages) = 0, 'workspace owner cannot read employee messages';
  assert (select count(*) from public.assistant_attachments) = 0, 'workspace owner cannot read employee attachments';
  assert (select count(*) from public.assistant_files) = 0, 'workspace owner cannot read employee generated files';
  assert (select count(*) from storage.objects where bucket_id = 'assistant-files') = 0, 'workspace owner cannot read employee stored files';
  begin
    insert into public.assistant_messages (conversation_id, workspace_id, user_id, role, content)
    values ('50000000-0000-0000-0000-000000000001', (select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000a', 'user', 'inject');
    assert false, 'cannot write into another user''s conversation';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('40000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert public.is_admin(), 'platform admin';
  assert (select count(*) from public.workspaces) = 2, 'platform admin sees workspace metadata';
  assert (select count(*) from public.assistant_conversations) = 0, 'platform admin cannot read conversations';
  assert (select count(*) from public.assistant_messages) = 0, 'platform admin cannot read messages';
  assert (select count(*) from public.assistant_attachments) = 0, 'platform admin cannot read attachments';
  assert (select count(*) from public.assistant_files) = 0, 'platform admin cannot read generated files';
  assert (select count(*) from storage.objects where bucket_id = 'assistant-files') = 0, 'platform admin cannot read stored files';
  assert (select count(*) from public.workspace_tasks) = 0, 'platform admin cannot read tasks';
end $$;

-- 5. Tenant isolation ----------------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
insert into public.workspace_tasks (workspace_id, created_by, title, visibility)
values ((select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000a', 'Team task A', 'team'),
       ((select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000a', 'Private task A', 'private');
do $$ begin
  begin
    insert into public.workspace_tasks (workspace_id, created_by, assignee_id, title)
    values ((select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'Assign outsider');
    assert false, 'cannot assign a task to another tenant''s user';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert (select count(*) from public.workspace_tasks) = 1, 'employee sees team task but not owner''s private task';
end $$;

select pg_temp.as_user('20000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.workspaces) = 1, 'tenant B sees only its workspace';
  assert (select count(*) from public.workspace_members) = 1, 'tenant B sees only its members';
  assert (select count(*) from public.workspace_tasks) = 0, 'tenant B sees no tasks of A';
  assert (select count(*) from public.workspace_departments) = 0, 'tenant B sees no departments of A';
  assert (select count(*) from public.workspace_audit_logs) >= 1, 'tenant B sees its own audit log';
  assert (select count(*) from public.workspace_audit_logs where workspace_id = (select v::uuid from ids where k = 'a')) = 0,
    'tenant B sees none of A''s audit log';
  begin
    insert into public.workspace_tasks (workspace_id, created_by, title)
    values ((select v::uuid from ids where k = 'a'), '20000000-0000-0000-0000-00000000000a', 'Cross-tenant write');
    assert false, 'cannot write tasks into another tenant';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.assistant_conversations (workspace_id, user_id)
    values ((select v::uuid from ids where k = 'a'), '20000000-0000-0000-0000-00000000000a');
    assert false, 'cannot create conversations in another tenant';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_anon() \gset
do $$ begin
  assert (select count(*) from public.workspaces) = 0, 'anon sees no workspaces';
  assert (select count(*) from public.saas_plans) = 1, 'anon reads the active plan for the pricing page';
end $$;

-- 6. Trial expiry keeps data and blocks writes --------------------------------
select pg_temp.as_service() \gset
update public.workspace_subscriptions set trial_ends_at = now() - interval '1 minute'
where workspace_id = (select v::uuid from ids where k = 'a');

select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'expired', 'trial expired by server time';
  assert not public.ws_can_write((select v::uuid from ids where k = 'a')), 'expired workspace is read-only';
  assert (select count(*) from public.workspace_tasks) = 2, 'expired workspace data is kept and readable';
  begin
    insert into public.workspace_tasks (workspace_id, created_by, title)
    values ((select v::uuid from ids where k = 'a'), '10000000-0000-0000-0000-00000000000a', 'After expiry');
    assert false, 'expired workspace cannot create tasks';
  exception when insufficient_privilege then null; end;
  begin
    perform public.platform_extend_trial((select v::uuid from ids where k = 'a'), 7, 'Customer asked for more time');
    assert false, 'workspace owner is not a platform admin';
  exception when insufficient_privilege then null; end;
end $$;

-- 7. Platform admin extends a trial (reason required, audited) ----------------
select pg_temp.as_user('40000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  begin
    perform public.platform_extend_trial((select v::uuid from ids where k = 'a'), 7, 'short');
    assert false, 'reason required';
  exception when raise_exception then null; end;
  perform public.platform_extend_trial((select v::uuid from ids where k = 'a'), 7, 'Onboarding delayed by customer IT');
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'trialing', 'trial extended';
  assert exists (select 1 from public.workspace_audit_logs
                 where action = 'platform.extend_trial' and actor_kind = 'platform_admin'), 'extension audited';
end $$;

-- 8. Suspended workspace is read-only ------------------------------------------
select public.platform_set_workspace_status((select v::uuid from ids where k = 'b'), 'suspended', 'Requested by the customer') \gset
select pg_temp.as_user('20000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert not public.ws_can_write((select v::uuid from ids where k = 'b')), 'suspended workspace cannot write';
end $$;

-- 9. Manual Fawran payments ----------------------------------------------------
select pg_temp.as_user('10000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  begin
    perform public.submit_payment((select v::uuid from ids where k = 'a'), 1, 'FAW-EMP-1', null, null);
    assert false, 'manager cannot submit payments';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
insert into ids values ('pay', public.submit_payment((select v::uuid from ids where k = 'a'), 3, 'FAW-123456', 'Acme', null)::text);
do $$
declare p public.workspace_payments;
begin
  select * into p from public.workspace_payments where id = (select v::uuid from ids where k = 'pay');
  assert p.status = 'pending', 'payment starts pending';
  assert p.seats = 3, 'seats = active members';
  assert p.amount_cents = 500 * 3 * 3, 'amount computed server-side';
  assert p.local_amount = 163.80, 'QAR amount at 3.64';
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'trialing', 'reporting a payment does not activate';
  begin
    perform public.submit_payment((select v::uuid from ids where k = 'a'), 1, 'faw-123456', null, null);
    assert false, 'duplicate reference rejected';
  exception when unique_violation then null; end;
  begin
    perform public.platform_confirm_payment((select v::uuid from ids where k = 'pay'), null);
    assert false, 'customer cannot confirm own payment';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('20000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.workspace_payments) = 0, 'other tenant sees no payments';
  begin
    perform public.submit_payment((select v::uuid from ids where k = 'b'), 1, 'FAW-SUSP-1', null, null);
    assert false, 'suspended workspace cannot submit';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('40000000-0000-0000-0000-00000000000a') \gset
do $$
declare s public.workspace_subscriptions;
begin
  perform public.platform_confirm_payment((select v::uuid from ids where k = 'pay'), 'Seen in bank');
  select * into s from public.workspace_subscriptions where workspace_id = (select v::uuid from ids where k = 'a');
  assert s.status = 'active' and s.provider = 'fawran', 'confirmed payment activates';
  assert s.current_period_end > now() + interval '89 days' and s.current_period_end < now() + interval '93 days', 'three months paid';
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'active', 'effective active';
  begin
    perform public.platform_confirm_payment((select v::uuid from ids where k = 'pay'), null);
    assert false, 'cannot confirm twice';
  exception when raise_exception then null; end;
  assert exists (select 1 from public.workspace_audit_logs where action = 'platform.confirm_payment'), 'confirmation audited';
end $$;

-- Paid period ends: grace (past_due, still writable), then expired (read-only).
select pg_temp.as_service() \gset
update public.workspace_subscriptions set current_period_end = now() - interval '1 day'
where workspace_id = (select v::uuid from ids where k = 'a');
select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'past_due', 'grace period after paid period';
  assert public.ws_can_write((select v::uuid from ids where k = 'a')), 'grace period keeps access';
end $$;
select pg_temp.as_service() \gset
update public.workspace_subscriptions set current_period_end = now() - interval '8 days'
where workspace_id = (select v::uuid from ids where k = 'a');
select pg_temp.as_user('10000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert public.ws_effective_status((select v::uuid from ids where k = 'a')) = 'expired', 'expired after 7-day grace';
  assert not public.ws_can_write((select v::uuid from ids where k = 'a')), 'expired paid workspace is read-only';
  assert (select count(*) from public.workspace_tasks) = 2, 'data kept after paid period ends';
end $$;

select pg_temp.as_service() \gset
\echo 'workspace.test.sql: all assertions passed'
