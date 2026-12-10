-- CRM foundation tests. Run with supabase/tests/run.sh (local Postgres only).
-- Each block raises an exception on failure, which stops the run.
set client_min_messages = warning;

-- Test users
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'sales@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'legacy-admin@test.local');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'owner'),
  ('00000000-0000-0000-0000-00000000000b', 'sales'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer');
-- A user only in the legacy admin_users table still counts as owner.
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000e');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  execute 'set role anon';
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

-- 1. Permissions per role --------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert public.is_admin(), 'owner is admin';
  assert public.has_permission('users.manage'), 'owner manages users';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e') \gset
do $$ begin
  assert public.current_role_key() = 'owner', 'legacy admin_users row maps to owner';
  assert public.is_admin(), 'legacy admin still admin';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert not public.is_admin(), 'sales is not admin';
  assert public.is_staff(), 'sales is staff';
  assert public.has_permission('crm.write'), 'sales can write CRM';
  assert not public.has_permission('crm.delete'), 'sales cannot delete';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d') \gset
do $$ begin
  assert not public.is_staff(), 'stranger is not staff';
  assert not public.has_permission('crm.read'), 'stranger cannot read';
end $$;

-- 2. Unauthorised users see nothing -----------------------------------------
select pg_temp.as_service() \gset
insert into public.leads (name, email, source) values ('Inbound Person', 'inbound@example.com', 'contact_page');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d') \gset
do $$ begin
  assert (select count(*) from public.leads) = 0, 'stranger sees no leads';
  assert (select count(*) from public.audit_logs) = 0, 'stranger sees no audit logs';
end $$;
select pg_temp.as_anon() \gset
do $$ begin
  assert (select count(*) from public.leads) = 0, 'anon sees no leads';
  assert (select count(*) from public.companies) = 0, 'anon sees no companies';
end $$;

-- 3. Inserted lead: source key, stage, activity, notification -------------
select pg_temp.as_service() \gset
do $$
declare l public.leads;
begin
  select * into l from public.leads where email = 'inbound@example.com';
  assert l.lead_source_key = 'contact_page', 'lead_source_key derived from source';
  assert l.stage = 'new_lead', 'default stage new_lead';
  assert (select count(*) from public.lead_activities where lead_id = l.id and kind = 'created') = 1, 'created activity';
  assert (select count(*) from public.notifications where kind = 'new_lead') = 1, 'inbound lead notifies staff';
end $$;

-- 4. Sales user can create and edit, viewer cannot -------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
insert into public.companies (name, website, country, industry)
  values ('Al Noor Trading W.L.L.', 'https://www.alnoor.qa/home', 'Qatar', 'Retail');
do $$ begin
  assert (select domain from public.companies where name like 'Al Noor%') = 'alnoor.qa', 'domain normalised';
  assert (select normalized_name from public.companies where name like 'Al Noor%') = 'al noor', 'legal suffix stripped';
end $$;

-- duplicate domain is rejected
do $$ begin
  begin
    insert into public.companies (name, website) values ('Alnoor', 'http://alnoor.qa');
    raise exception 'duplicate domain was accepted';
  exception when unique_violation then null;
  end;
end $$;

-- similar names are suggested
do $$ begin
  assert exists (select 1 from public.find_similar_companies('Al-Noor Trading', null, 'Qatar')), 'similar company found';
  assert exists (select 1 from public.find_similar_companies('Anything', 'alnoor.qa/contact', null) where match_reason = 'same_website'), 'same website found';
  assert not exists (select 1 from public.find_similar_companies('Totally Different Bakery', null, 'Qatar')), 'no false match';
end $$;

-- contacts: email and phone unique
insert into public.contacts (full_name, email, phone_e164) values ('Sara', 'Sara@AlNoor.qa', '97455551234');
do $$ begin
  begin
    insert into public.contacts (full_name, email) values ('Sara 2', 'sara@alnoor.qa ');
    raise exception 'duplicate email accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.contacts (full_name, phone_e164) values ('Sara 3', '97455551234');
    raise exception 'duplicate phone accepted';
  exception when unique_violation then null;
  end;
end $$;

insert into public.leads (business_name, company_id, contact_id, source, lead_source_key, consent_status)
select 'Al Noor Trading', c.id, ct.id, 'manual', 'manual', 'public_business_contact'
from public.companies c, public.contacts ct where c.domain = 'alnoor.qa' and ct.email_normalized = 'sara@alnoor.qa';

do $$ begin
  assert (select count(*) from public.leads) = 2, 'sales sees all leads';
end $$;

-- sales cannot delete
do $$
declare n int;
begin
  delete from public.leads where business_name = 'Al Noor Trading';
  get diagnostics n = row_count;
  assert n = 0, 'sales delete blocked by RLS';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c') \gset
do $$ begin
  assert (select count(*) from public.leads) = 2, 'viewer can read';
  begin
    insert into public.leads (name, source) values ('Viewer Lead', 'manual');
    raise exception 'viewer insert accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. Pipeline: stage/status sync, history, won rule ------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
update public.leads set stage = 'qualified' where business_name = 'Al Noor Trading';
update public.leads set stage = 'proposal_sent' where business_name = 'Al Noor Trading';
do $$
declare l public.leads;
begin
  select * into l from public.leads where business_name = 'Al Noor Trading';
  assert l.status = 'quotation_sent', 'legacy status follows stage';
  assert (select count(*) from public.lead_activities where lead_id = l.id and kind = 'stage_change') = 2, 'stage history recorded';
  assert (select actor_id from public.lead_activities where lead_id = l.id and kind = 'stage_change' limit 1)
         = '00000000-0000-0000-0000-00000000000b', 'actor recorded';
end $$;

-- legacy code that only updates status moves the stage too
update public.leads set status = 'interested' where business_name = 'Al Noor Trading';
do $$ begin
  assert (select stage from public.leads where business_name = 'Al Noor Trading') = 'interested', 'status update maps to stage';
end $$;

-- cannot mark won without acceptance + billing
do $$ begin
  begin
    update public.leads set stage = 'won' where business_name = 'Al Noor Trading';
    raise exception 'won accepted without acceptance';
  exception when check_violation then null;
  end;
  begin
    update public.leads set stage = 'won', customer_accepted_at = now() where business_name = 'Al Noor Trading';
    raise exception 'won accepted without billing';
  exception when check_violation then null;
  end;
end $$;
update public.leads set stage = 'won', customer_accepted_at = now(), billing_status = 'agreed' where business_name = 'Al Noor Trading';
do $$ begin
  assert (select status from public.leads where business_name = 'Al Noor Trading') = 'converted', 'won maps to converted';
end $$;

-- legacy 'converted' status cannot bypass the won rule either
select pg_temp.as_service() \gset
insert into public.leads (name, source) values ('Legacy Person', 'chatbot');
do $$ begin
  begin
    update public.leads set status = 'converted' where name = 'Legacy Person';
    raise exception 'legacy converted bypassed won rule';
  exception when check_violation then null;
  end;
end $$;

-- 6. Notes: only as yourself, history is append-only ----------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
insert into public.lead_activities (lead_id, kind, body, actor_id)
select id, 'note', 'Called, interested in chatbot', '00000000-0000-0000-0000-00000000000b' from public.leads where name = 'Inbound Person';
do $$
declare n int;
begin
  begin
    insert into public.lead_activities (lead_id, kind, body, actor_id)
    select id, 'note', 'forged', '00000000-0000-0000-0000-00000000000a' from public.leads where name = 'Inbound Person';
    raise exception 'note as another user accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.lead_activities (lead_id, kind, to_stage, actor_id)
    select id, 'stage_change', 'won', '00000000-0000-0000-0000-00000000000b' from public.leads where name = 'Inbound Person';
    raise exception 'fake stage change accepted';
  exception when insufficient_privilege then null;
  end;
  update public.lead_activities set body = 'edited';
  get diagnostics n = row_count;
  assert n = 0, 'activity history cannot be edited';
end $$;

-- 7. Opt-out blocks marketing immediately ---------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
insert into public.leads (name, contact_id, source, consent_status)
select 'Sara second lead', id, 'manual', 'public_business_contact' from public.contacts where email_normalized = 'sara@alnoor.qa';
insert into public.communication_consents (contact_id, channel, basis, evidence)
select id, 'email', 'public_business_contact', 'Listed on company website' from public.contacts where email_normalized = 'sara@alnoor.qa';
do $$
declare cid uuid;
begin
  select id into cid from public.contacts where email_normalized = 'sara@alnoor.qa';
  assert public.can_contact(cid, 'email', 'marketing'), 'contact allowed before opt-out';
  assert not public.can_contact(cid, 'whatsapp', 'marketing'), 'no consent on whatsapp = no marketing';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
insert into public.opt_out_records (contact_id, email_normalized, channel, source, reason)
select id, email_normalized, 'all', 'manual', 'Asked not to be contacted' from public.contacts where email_normalized = 'sara@alnoor.qa';
do $$
declare cid uuid;
begin
  select id into cid from public.contacts where email_normalized = 'sara@alnoor.qa';
  assert not public.can_contact(cid, 'email', 'marketing'), 'opt-out blocks marketing';
  assert not public.can_contact(cid, 'email', 'service'), 'opt-out blocks service too';
  assert (select stage from public.leads where name = 'Sara second lead') = 'opted_out', 'open lead moved to opted_out';
  assert (select consent_status from public.leads where name = 'Sara second lead') = 'opted_out', 'consent set to opted_out';
  assert (select stage from public.leads where business_name = 'Al Noor Trading') = 'won', 'won lead untouched';
end $$;

-- opt-out also matches a new contact record with the same email
select pg_temp.as_service() \gset
delete from public.contacts where email_normalized = 'sara@alnoor.qa';
insert into public.contacts (full_name, email) values ('Sara again', 'sara@alnoor.qa');
insert into public.communication_consents (contact_id, channel, basis)
select id, 'all', 'opted_in' from public.contacts where email_normalized = 'sara@alnoor.qa';
do $$ begin
  assert not public.can_contact((select id from public.contacts where email_normalized = 'sara@alnoor.qa'), 'email', 'marketing'),
    'opt-out survives contact deletion and re-creation';
end $$;

-- sales cannot remove an opt-out
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
do $$
declare n int;
begin
  delete from public.opt_out_records;
  get diagnostics n = row_count;
  assert n = 0, 'sales cannot delete opt-outs';
end $$;

-- 8. Audit log --------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert (select count(*) from public.audit_logs) = 0, 'sales cannot read audit log';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
do $$ begin
  assert (select count(*) from public.audit_logs where entity = 'leads' and action = 'update'
          and actor_id = '00000000-0000-0000-0000-00000000000b') >= 3, 'lead updates audited with actor';
  assert (select count(*) from public.audit_logs where entity = 'opt_out_records') >= 1, 'opt-out audited';
  begin
    insert into public.audit_logs (action, entity) values ('fake', 'leads');
    raise exception 'direct audit insert accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
declare n int;
begin
  delete from public.audit_logs;
  get diagnostics n = row_count;
  assert n = 0, 'audit log cannot be deleted';
end $$;

-- 9. Role management: only owner ------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
do $$
declare n int;
begin
  update public.user_roles set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  assert n = 0, 'sales cannot promote itself';
end $$;

-- 10. Merge companies ------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
insert into public.companies (name, country) values ('Al Noor Trading Co', 'Qatar');
select public.merge_companies(
  (select id from public.companies where domain = 'alnoor.qa'),
  (select id from public.companies where name = 'Al Noor Trading Co'));
do $$ begin
  assert (select count(*) from public.companies where name like 'Al Noor%') = 1, 'merged company removed';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  begin
    perform public.merge_companies(gen_random_uuid(), gen_random_uuid());
    raise exception 'sales merge accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 11. Public content is still readable by anon ------------------------------
select pg_temp.as_anon() \gset
do $$ begin
  assert (select count(*) from public.services) = 8, 'anon reads services';
  assert (select count(*) from public.ai_agents) = 20, 'anon reads agents';
end $$;

select pg_temp.as_service() \gset
\echo 'crm.test.sql: all assertions passed'
