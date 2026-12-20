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

select pg_temp.as_service();
\echo 'seo.test.sql: all assertions passed'
