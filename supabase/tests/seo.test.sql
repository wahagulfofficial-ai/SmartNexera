-- SEO Manager tests: organization and website isolation, roles, approvals,
-- credentials privacy, verification guard, activity log.
-- Run with supabase/tests/run.sh (local Postgres only).
set client_min_messages = warning;

insert into auth.users (id, email) values
  ('51000000-0000-0000-0000-00000000000a', 'seo-owner-a@acme.test'),
  ('51000000-0000-0000-0000-00000000000b', 'seo-manager-a@acme.test'),
  ('51000000-0000-0000-0000-00000000000c', 'seo-editor-a@acme.test'),
  ('51000000-0000-0000-0000-00000000000d', 'seo-client-a@acme.test'),
  ('51000000-0000-0000-0000-00000000000e', 'seo-exec-a@acme.test'),
  ('52000000-0000-0000-0000-00000000000a', 'seo-owner-b@beta.test');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

create temp table sids (k text primary key, v text);
grant all on sids to authenticated, anon;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from sids where k = key $$;

-- 1. Organizations ----------------------------------------------------------
select pg_temp.as_user('51000000-0000-0000-0000-00000000000a');
insert into sids values ('orgA', public.seo_create_organization('Acme Group', 'Owner A')::text);
with x as (insert into public.seo_websites (org_id, name, url) values (pg_temp.id('orgA'), 'Acme Shop', 'https://shop.acme.test') returning id) insert into sids select 'siteA1', id::text from x;
with x as (insert into public.seo_websites (org_id, name, url, verified_at) values (pg_temp.id('orgA'), 'Acme Blog', 'https://blog.acme.test', now()) returning id) insert into sids select 'siteA2', id::text from x;
do $$ begin
  assert (select verified_at from public.seo_websites where id = pg_temp.id('siteA2')) is null, 'users cannot insert a verified website';
  assert (select count(*) from public.seo_website_settings where website_id = pg_temp.id('siteA1')) = 1, 'settings row created';
end $$;

-- Users cannot mark a website verified.
update public.seo_websites set verified_at = now(), verification_method = 'meta_tag' where id = pg_temp.id('siteA1');
do $$ begin
  assert (select verified_at from public.seo_websites where id = pg_temp.id('siteA1')) is null, 'verification is server-only';
end $$;

insert into sids values ('mgr', public.seo_add_member(pg_temp.id('orgA'), 'SEO-Manager-A@acme.test', 'seo_manager')::text);
insert into sids values ('editor', public.seo_add_member(pg_temp.id('orgA'), 'seo-editor-a@acme.test', 'content_editor')::text);
insert into sids values ('client', public.seo_add_member(pg_temp.id('orgA'), 'seo-client-a@acme.test', 'client')::text);
insert into sids values ('exec', public.seo_add_member(pg_temp.id('orgA'), 'seo-exec-a@acme.test', 'seo_executive')::text);
do $$ begin
  begin perform public.seo_add_member(pg_temp.id('orgA'), 'nobody@x.test', 'client'); assert false, 'no account';
  exception when others then assert sqlerrm like '%no_account%', sqlerrm; end;
end $$;
-- Manager, editor, client and executive get only site A1.
select public.seo_set_website_access(pg_temp.id('siteA1'), pg_temp.id(k), true) from (values ('mgr'), ('editor'), ('client'), ('exec')) v(k);

-- Org B
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
insert into sids values ('orgB', public.seo_create_organization('Beta Co')::text);
with x as (insert into public.seo_websites (org_id, name, url) values (pg_temp.id('orgB'), 'Beta', 'https://beta.test') returning id) insert into sids select 'siteB', id::text from x;

-- 2. Server data (service role) -------------------------------------------
select pg_temp.as_service();
insert into public.seo_credentials (website_id, org_id, provider, ciphertext)
  values (pg_temp.id('siteA1'), pg_temp.id('orgB'), 'google', 'v1:encrypted');
do $$ begin
  assert (select org_id from public.seo_credentials where website_id = pg_temp.id('siteA1')) = pg_temp.id('orgA'),
    'org_id always comes from the website';
end $$;
insert into public.seo_security_alerts (website_id, org_id, code, title, severity) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'csp_missing', 'No CSP', 'medium');
insert into public.seo_reports (website_id, org_id, kind, period, period_start, period_end, data, shared_with_client) values
  (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'seo', 'monthly', '2026-11-01', '2026-11-30', '{}', true),
  (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'seo', 'weekly', '2026-12-01', '2026-12-07', '{}', false);
insert into public.seo_keywords (website_id, org_id, keyword) values (pg_temp.id('siteB'), pg_temp.id('orgB'), 'beta secret keyword');
update public.seo_websites set verified_at = now(), verification_method = 'meta_tag' where id = pg_temp.id('siteA1');
do $$ begin
  assert (select verified_at from public.seo_websites where id = pg_temp.id('siteA1')) is not null, 'service role can verify';
end $$;

-- 3. Isolation --------------------------------------------------------------
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.seo_websites) = 1, 'owner B sees only their website';
  assert (select count(*) from public.seo_reports) = 0, 'owner B sees no reports of A';
  assert (select count(*) from public.seo_security_alerts) = 0, 'owner B sees no alerts of A';
  assert (select count(*) from public.seo_members where org_id = pg_temp.id('orgA')) = 0, 'owner B cannot list A members';
  begin
    insert into public.seo_keywords (website_id, org_id, keyword) values (pg_temp.id('siteA1'), pg_temp.id('orgB'), 'x');
    assert false, 'cannot write keywords into another organization';
  exception when insufficient_privilege then null; end;
  begin perform public.seo_add_member(pg_temp.id('orgA'), 'seo-owner-b@beta.test', 'owner'); assert false, 'cannot join A';
  exception when others then assert sqlerrm like '%forbidden%', sqlerrm; end;
end $$;

select pg_temp.as_user('51000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.seo_websites) = 2, 'owner A sees both of their websites';
  assert (select count(*) from public.seo_keywords) = 0, 'owner A cannot see B keywords';
  begin
    perform * from public.seo_credentials;
    assert false, 'credentials are not readable by users';
  exception when insufficient_privilege then null; end;
end $$;

-- Manager: only assigned website
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from public.seo_websites) = 1, 'manager sees only assigned website';
  assert (select count(*) from public.seo_security_alerts) = 1, 'manager sees security alerts';
  assert public.seo_can(pg_temp.id('siteA1'), 'manage'), 'manager manages A1';
  assert not public.seo_can(pg_temp.id('siteA2'), 'view'), 'manager cannot view A2';
end $$;

-- Content editor: drafts yes, security no, keywords read-only
select pg_temp.as_user('51000000-0000-0000-0000-00000000000c');
insert into public.seo_content (website_id, org_id, content_type, title) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'blog_article', 'Guide');
do $$ begin
  assert (select count(*) from public.seo_security_alerts) = 0, 'editor sees no security alerts';
  assert (select count(*) from public.seo_reports) = 2, 'editor sees reports';
  begin
    insert into public.seo_keywords (website_id, org_id, keyword) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'kw');
    assert false, 'editor cannot add keywords';
  exception when insufficient_privilege then null; end;
  begin
    update public.seo_content set status = 'published' where title = 'Guide';
    assert false, 'editor cannot publish';
  exception when insufficient_privilege then null; end;
end $$;

-- Client: only shared reports
select pg_temp.as_user('51000000-0000-0000-0000-00000000000d');
do $$ begin
  assert (select count(*) from public.seo_reports) = 1, 'client sees only the shared report';
  assert (select count(*) from public.seo_content) = 0, 'client sees no drafts';
  assert (select count(*) from public.seo_website_settings) = 0, 'client sees no settings';
  assert (select count(*) from public.seo_websites) = 1, 'client sees the website name';
end $$;

-- 4. Approvals --------------------------------------------------------------
-- Executive requests; cannot approve.
select pg_temp.as_user('51000000-0000-0000-0000-00000000000e');
with x as (insert into public.seo_approvals (website_id, org_id, title, change_type, status, decided_by)
  values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'New title', 'meta_title', 'approved', '51000000-0000-0000-0000-00000000000e') returning id) insert into sids select 'ap_title', id::text from x;
with x as (insert into public.seo_approvals (website_id, org_id, title, change_type, risk)
  values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'Edit robots', 'robots_txt', 'low') returning id) insert into sids select 'ap_robots', id::text from x;
do $$ begin
  assert (select status from public.seo_approvals where id = pg_temp.id('ap_title')) = 'pending', 'requests always start pending';
  assert (select risk from public.seo_approvals where id = pg_temp.id('ap_robots')) = 'high', 'robots.txt is high risk';
  begin perform public.seo_decide_approval(pg_temp.id('ap_title'), 'approved'); assert false, 'executive cannot approve';
  exception when others then assert sqlerrm like '%forbidden%', sqlerrm; end;
end $$;

-- Manager turns on controlled mode for meta titles and robots (robots must still wait).
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
update public.seo_website_settings set mode = 'controlled', allowed_auto_tasks = array['meta_title', 'robots_txt'] where website_id = pg_temp.id('siteA1');
with x as (insert into public.seo_approvals (website_id, org_id, title, change_type) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'Auto title', 'meta_title') returning id) insert into sids select 'ap_auto', id::text from x;
with x as (insert into public.seo_approvals (website_id, org_id, title, change_type) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'Robots again', 'robots_txt') returning id) insert into sids select 'ap_robots2', id::text from x;
do $$ begin
  assert (select status from public.seo_approvals where id = pg_temp.id('ap_auto')) = 'approved', 'allowed low-risk change auto-approved';
  assert (select auto_approved from public.seo_approvals where id = pg_temp.id('ap_auto')), 'marked auto-approved';
  assert (select status from public.seo_approvals where id = pg_temp.id('ap_robots2')) = 'pending', 'high-risk never auto-approved';
end $$;
select public.seo_decide_approval(pg_temp.id('ap_robots'), 'approved', 'Checked staging');
select public.seo_mark_approval(pg_temp.id('ap_robots'), 'applied');
do $$ begin
  assert (select decided_by from public.seo_approvals where id = pg_temp.id('ap_robots')) = '51000000-0000-0000-0000-00000000000b', 'decision records the person';
  assert (select status from public.seo_approvals where id = pg_temp.id('ap_robots')) = 'applied', 'applied';
  begin perform public.seo_decide_approval(pg_temp.id('ap_robots'), 'rejected'); assert false, 'decided once';
  exception when others then assert sqlerrm like '%not_pending%', sqlerrm; end;
  begin
    update public.seo_approvals set status = 'approved' where id = pg_temp.id('ap_robots2');
    assert (select status from public.seo_approvals where id = pg_temp.id('ap_robots2')) = 'pending', 'no direct updates';
  end;
end $$;
select public.seo_mark_approval(pg_temp.id('ap_robots'), 'rolled_back', 'Crawl errors after change');
do $$ begin
  assert (select status from public.seo_approvals where id = pg_temp.id('ap_robots')) = 'rolled_back', 'rolled back';
  assert (select applied_by from public.seo_approvals where id = pg_temp.id('ap_robots')) = '51000000-0000-0000-0000-00000000000b', 'rollback keeps who applied it';
  assert (select rolled_back_by from public.seo_approvals where id = pg_temp.id('ap_robots')) = '51000000-0000-0000-0000-00000000000b', 'rollback records the person';
  assert (select rollback_note from public.seo_approvals where id = pg_temp.id('ap_robots')) = 'Crawl errors after change', 'rollback reason kept';
  assert (select applied_via from public.seo_approvals where id = pg_temp.id('ap_robots')) = 'manual', 'applied manually';
  begin perform public.seo_mark_approval(pg_temp.id('ap_robots'), 'rolled_back'); assert false, 'rolled back once';
  exception when others then assert sqlerrm like '%not_applied%', sqlerrm; end;
end $$;

-- Service role cannot approve a high-risk change without a person either.
select pg_temp.as_service();
do $$ begin
  begin
    update public.seo_approvals set status = 'approved' where id = pg_temp.id('ap_robots2');
    assert false, 'high-risk approval needs decided_by';
  exception when check_violation then null; end;
end $$;

-- 5. Activity log and chat privacy -----------------------------------------
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
insert into public.seo_chat_messages (website_id, org_id, user_id, role, content) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), '51000000-0000-0000-0000-00000000000b', 'user', 'private question');
select pg_temp.as_user('51000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.seo_chat_messages) = 0, 'owner cannot read the manager''s chat';
  assert (select count(*) from public.seo_activity_log where action = 'seo_approvals.update' and actor_id = '51000000-0000-0000-0000-00000000000b') >= 2,
    'approval decisions are in the activity log with the actor';
  assert (select count(*) from public.seo_activity_log where org_id = pg_temp.id('orgB')) = 0, 'owner A cannot read B activity';
  begin
    perform public.seo_update_member((select id from public.seo_members where user_id = '51000000-0000-0000-0000-00000000000a'), 'client', 'active');
    assert false, 'owner cannot demote themselves';
  exception when others then assert sqlerrm like '%cannot_change_self%', sqlerrm; end;
end $$;

-- 6. Database architecture: same-website references, tenant ids, notifications ----
select pg_temp.as_service();
with x as (insert into public.seo_audits (website_id, org_id, status) values (pg_temp.id('siteA2'), pg_temp.id('orgB'), 'completed') returning id) insert into sids select 'auditA2', id::text from x;
with x as (insert into public.seo_competitors (website_id, org_id, name, url) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'Rival', 'https://rival.test') returning id) insert into sids select 'compA1', id::text from x;
insert into public.seo_competitor_keywords (website_id, org_id, competitor_id, keyword, evidence) values (pg_temp.id('siteA1'), pg_temp.id('orgB'), pg_temp.id('compA1'), 'rival topic', '/rival-topic');
insert into public.seo_notifications (org_id, website_id, title) values (pg_temp.id('orgB'), pg_temp.id('siteA1'), 'site A1 alert');
do $$ begin
  assert (select org_id from public.seo_audits where id = pg_temp.id('auditA2')) = pg_temp.id('orgA'), 'tenant id always comes from the website';
  assert (select org_id from public.seo_competitor_keywords where keyword = 'rival topic') = pg_temp.id('orgA'), 'competitor keyword gets the website tenant';
  assert (select org_id from public.seo_notifications where title = 'site A1 alert') = pg_temp.id('orgA'), 'notification tenant follows its website';
  -- An issue of site A1 cannot point at an audit of site A2.
  begin
    insert into public.seo_issues (website_id, org_id, audit_id, agent, code, title, priority) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), pg_temp.id('auditA2'), 'technical', 'x', 'x', 'low');
    assert false, 'cross-website audit reference';
  exception when foreign_key_violation then null; end;
  -- A competitor keyword cannot attach site A1's competitor to site A2.
  begin
    insert into public.seo_competitor_keywords (website_id, org_id, competitor_id, keyword) values (pg_temp.id('siteA2'), pg_temp.id('orgA'), pg_temp.id('compA1'), 'leak');
    assert false, 'cross-website competitor reference';
  exception when foreign_key_violation then null; end;
end $$;

select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.seo_competitor_keywords) = 0, 'org B cannot read org A competitor keywords';
  assert (select count(*) from public.seo_notifications where title = 'site A1 alert') = 0, 'org B cannot read org A notifications';
  begin
    insert into public.seo_competitor_keywords (website_id, org_id, competitor_id, keyword) values (pg_temp.id('siteA1'), pg_temp.id('orgB'), pg_temp.id('compA1'), 'b writes a');
    assert false, 'org B cannot write into org A';
  exception when insufficient_privilege then null; end;
end $$;

-- The manager (site A1 only) reads A1 competitor keywords but can only mark notifications read; the client sees no SEO data.
select pg_temp.as_user('51000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from public.seo_competitor_keywords) = 0, 'client role sees no competitor data'; end $$;
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from public.seo_competitor_keywords) = 1, 'assigned manager reads its website''s competitor keywords';
  begin
    update public.seo_notifications set title = 'changed' where title = 'site A1 alert';
    assert false, 'only read_at can be updated';
  exception when insufficient_privilege then null; end;
end $$;
update public.seo_notifications set read_at = now() where title = 'site A1 alert';

-- Every website table carries both identifiers and has RLS on.
select pg_temp.as_service();
do $$
declare bad text;
begin
  select string_agg(c.relname, ', ') into bad from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'seo\_%' and not c.relrowsecurity;
  assert bad is null, 'RLS disabled on: ' || coalesce(bad, '');
  select string_agg(t.table_name, ', ') into bad from information_schema.tables t
  where t.table_schema = 'public' and t.table_name like 'seo\_%' and t.table_type = 'BASE TABLE'
    and t.table_name not in ('seo_organizations', 'seo_members', 'seo_websites', 'seo_activity_log', 'seo_notifications')
    and not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'website_id' and c.is_nullable = 'NO')
    or (t.table_schema = 'public' and t.table_name like 'seo\_%' and t.table_type = 'BASE TABLE' and t.table_name <> 'seo_organizations'
        and not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'org_id' and c.is_nullable = 'NO'));
  assert bad is null, 'missing tenant or website id: ' || coalesce(bad, '');
end $$;

-- 7. MFA gate ------------------------------------------------------------------
-- Manager B enrols a second factor: until the session is aal2 they reach no data.
select pg_temp.as_service();
insert into auth.mfa_factors (user_id, status) values ('51000000-0000-0000-0000-00000000000b', 'verified');
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
do $$ begin
  assert public.seo_site_role(pg_temp.id('siteA1')) is null, 'aal1 session with a verified factor has no site role';
  assert (select count(*) from public.seo_websites) = 0, 'no websites before the second factor';
  assert (select count(*) from public.seo_members where user_id = '51000000-0000-0000-0000-00000000000b') = 1, 'own membership stays visible';
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
do $$ begin
  assert public.seo_site_role(pg_temp.id('siteA1')) = 'seo_manager', 'aal2 session restores access';
end $$;
select set_config('request.jwt.claims', '', false);

-- Org A requires MFA: the editor (no factor) loses access; the owner without a factor too.
select pg_temp.as_service();
update public.seo_organizations set require_mfa = true where id = pg_temp.id('orgA');
select pg_temp.as_user('51000000-0000-0000-0000-00000000000c');
do $$ begin
  assert public.seo_site_role(pg_temp.id('siteA1')) is null, 'org requires MFA: aal1 has no access';
  assert (select count(*) from public.seo_organizations where id = pg_temp.id('orgA')) = 1, 'the member can still see the org (to be sent to MFA setup)';
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
do $$ begin
  assert public.seo_site_role(pg_temp.id('siteA1')) = 'content_editor', 'aal2 satisfies the org rule';
end $$;
select set_config('request.jwt.claims', '', false);
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.seo_org_role(pg_temp.id('orgB')) = 'owner', 'other organizations are not affected';
end $$;
select pg_temp.as_service();
update public.seo_organizations set require_mfa = false where id = pg_temp.id('orgA');
delete from auth.mfa_factors;

-- 8. Onboarding step 11: monitoring approval is recorded with the approver --------
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
update public.seo_website_settings set monitoring_approved_at = '2000-01-01', monitoring_approved_by = '51000000-0000-0000-0000-00000000000a' where website_id = pg_temp.id('siteA1');
do $$ begin
  assert (select monitoring_approved_by from public.seo_website_settings where website_id = pg_temp.id('siteA1')) = '51000000-0000-0000-0000-00000000000b', 'approver is the signed-in user';
  assert (select monitoring_approved_at from public.seo_website_settings where website_id = pg_temp.id('siteA1')) > now() - interval '1 minute', 'approval time is now';
end $$;

-- 9. Super Admin: platform management without tenant data -----------------------
select pg_temp.as_service();
insert into auth.users (id, email) values ('59000000-0000-0000-0000-00000000000a', 'platform-admin@smartnexera.test');
insert into public.admin_users (user_id) values ('59000000-0000-0000-0000-00000000000a');
select pg_temp.as_user('59000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.seo_organizations) >= 2, 'super admin lists organizations';
  assert (select count(*) from public.seo_keywords) = 0, 'super admin reads no tenant SEO data';
  assert (select count(*) from public.seo_chat_messages) = 0, 'super admin reads no chats';
end $$;
select public.seo_admin_set_org_status(pg_temp.id('orgB'), 'suspended', 'unpaid');
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.seo_org_role(pg_temp.id('orgB')) is null, 'suspended organization: no role';
  assert (select count(*) from public.seo_websites) = 0, 'suspended organization: no websites';
  begin perform public.seo_admin_set_org_status(pg_temp.id('orgB'), 'active'); assert false, 'owner cannot reactivate';
  exception when others then assert sqlerrm like '%forbidden%', sqlerrm; end;
end $$;
select pg_temp.as_user('51000000-0000-0000-0000-00000000000a');
update public.seo_organizations set status = 'suspended' where id = pg_temp.id('orgA');
do $$ begin
  assert (select status from public.seo_organizations where id = pg_temp.id('orgA')) = 'active', 'owners cannot change the organization status';
end $$;
select pg_temp.as_user('59000000-0000-0000-0000-00000000000a');
select public.seo_admin_set_org_status(pg_temp.id('orgB'), 'active');
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin assert public.seo_org_role(pg_temp.id('orgB')) = 'owner', 'reactivated'; end $$;

-- 10. SEO tasks ----------------------------------------------------------------
-- Manager creates a task for A1 and assigns the editor; org B's owner cannot be assigned.
select pg_temp.as_user('51000000-0000-0000-0000-00000000000b');
insert into public.seo_tasks (website_id, org_id, title, priority, assignee_id)
  values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'Fix missing titles', 'high', '51000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select created_by from public.seo_tasks where title = 'Fix missing titles') = '51000000-0000-0000-0000-00000000000b', 'creator recorded';
  begin
    insert into public.seo_tasks (website_id, org_id, title, assignee_id) values (pg_temp.id('siteA1'), pg_temp.id('orgA'), 'x', '52000000-0000-0000-0000-00000000000a');
    assert false, 'assignee outside the organization';
  exception when others then assert sqlerrm like '%invalid_assignee%', sqlerrm; end;
  begin
    insert into public.seo_tasks (website_id, org_id, title) values (pg_temp.id('siteA2'), pg_temp.id('orgA'), 'not my site');
    assert false, 'manager cannot add tasks to an unassigned website';
  exception when insufficient_privilege then null; end;
end $$;
-- The assignee (content editor) can move the status but not rewrite the task.
select pg_temp.as_user('51000000-0000-0000-0000-00000000000c');
update public.seo_tasks set status = 'done' where title = 'Fix missing titles';
do $$ begin
  assert (select completed_at from public.seo_tasks where title = 'Fix missing titles') is not null, 'completion recorded';
  begin
    update public.seo_tasks set title = 'changed' where title = 'Fix missing titles';
    assert false, 'assignee cannot edit other fields';
  exception when others then assert sqlerrm like '%forbidden%', sqlerrm; end;
end $$;
-- Client and other organization see no tasks.
select pg_temp.as_user('51000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from public.seo_tasks) = 0, 'client sees no tasks'; end $$;
select pg_temp.as_user('52000000-0000-0000-0000-00000000000a');
do $$ begin assert (select count(*) from public.seo_tasks) = 0, 'other organization sees no tasks'; end $$;

select pg_temp.as_service();
\echo 'seo.test.sql: all assertions passed'
