-- DocMaster tests: separation between customers and people, private and team
-- documents, limits, versions. Run with supabase/tests/run.sh (local only).
set client_min_messages = warning;
begin;

insert into auth.users (id, email) values
  ('60000000-0000-0000-0000-00000000000a', 'owner@dm-a.test'),
  ('60000000-0000-0000-0000-00000000000b', 'staff@dm-a.test'),
  ('60000000-0000-0000-0000-00000000000c', 'owner@dm-b.test');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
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
create temp table x (k text primary key, v uuid);
grant all on x to authenticated, service_role, anon;
create temp table tok (v text);
grant all on tok to authenticated;
create or replace function pg_temp.v(key text) returns uuid language sql as $$ select v from x where k = key $$;

select pg_temp.as_user('60000000-0000-0000-0000-00000000000a') \gset
insert into x values ('a', public.create_workspace('DM A', 'other', 'Qatar', 'Asia/Qatar', 'en', '1-10', 'Owner A', 'ceo'));
insert into tok values (public.create_invitation(pg_temp.v('a'), 'staff@dm-a.test', 'admin', 'other', null, 'Staff'));
select pg_temp.as_user('60000000-0000-0000-0000-00000000000b') \gset
select public.accept_invitation((select v from tok)) \gset
select pg_temp.as_user('60000000-0000-0000-0000-00000000000c') \gset
insert into x values ('b', public.create_workspace('DM B', 'other', 'Qatar', 'Asia/Qatar', 'en', '1-10', 'Owner B', 'ceo'));

-- The server adds a private and a team document for A
reset role;
set role service_role;
with d as (insert into public.dm_documents (workspace_id, owner_id, title, origin, ext) values (pg_temp.v('a'), '60000000-0000-0000-0000-00000000000a', 'Secret', 'uploaded', 'docx') returning id) insert into x select 'private', id from d;
with d as (insert into public.dm_documents (workspace_id, owner_id, title, origin, ext, visibility) values (pg_temp.v('a'), '60000000-0000-0000-0000-00000000000a', 'Shared', 'uploaded', 'docx', 'team') returning id) insert into x select 'team', id from d;
do $$ begin
  assert public.dm_add_version(pg_temp.v('private'), '60000000-0000-0000-0000-00000000000a', 'a/1', null, 'docx', 1000, 'Original', null, '{"type":"invoice"}', null, null) = 1;
  assert public.dm_add_version(pg_temp.v('private'), '60000000-0000-0000-0000-00000000000a', 'a/2', null, 'pdf', 500, 'As PDF', 1, null, null, null) = 2;
  assert public.dm_add_version(pg_temp.v('team'), '60000000-0000-0000-0000-00000000000a', 'a/3', null, 'docx', 100, 'Original', null, null, null, null) = 1;
  assert (select current_version = 2 and ext = 'pdf' and doc_type = 'invoice' from public.dm_documents where id = pg_temp.v('private')), 'document follows its newest version';
end $$;
insert into public.dm_messages (document_id, workspace_id, role, content) values (pg_temp.v('private'), pg_temp.v('a'), 'user', 'hidden');
insert into public.dm_activity (workspace_id, user_id, document_id, action, title) values
  (pg_temp.v('a'), '60000000-0000-0000-0000-00000000000a', pg_temp.v('private'), 'upload', 'Secret'), (pg_temp.v('a'), '60000000-0000-0000-0000-00000000000a', pg_temp.v('team'), 'upload', 'Shared');

-- A colleague, even a workspace admin, sees only the shared one
select pg_temp.as_user('60000000-0000-0000-0000-00000000000b') \gset
do $$ begin
  assert (select array_agg(title) from public.dm_documents) = array['Shared'], 'private documents stay private';
  assert (select count(*) from public.dm_versions) = 1, 'versions follow the document';
  assert (select count(*) from public.dm_messages) = 0, 'chat follows the document';
  assert (select array_agg(title) from public.dm_activity) = array['Shared'], 'titles do not leak through activity';
end $$;
-- Another customer sees nothing
select pg_temp.as_user('60000000-0000-0000-0000-00000000000c') \gset
do $$ begin
  assert (select count(*) from public.dm_documents) = 0 and (select count(*) from public.dm_versions) = 0 and (select count(*) from public.dm_activity) = 0
     and (select count(*) from public.dm_messages) = 0 and (select count(*) from public.dm_jobs) = 0, 'other customers see nothing';
end $$;
select pg_temp.fails(format('select public.dm_my_usage(%L)', pg_temp.v('a')), 'forbidden') \gset

-- Nobody writes from the browser, or calls the server's functions
select pg_temp.as_user('60000000-0000-0000-0000-00000000000a') \gset
select pg_temp.fails('update public.dm_documents set title = ''x''', 'permission denied') \gset
select pg_temp.fails('delete from public.dm_versions', 'permission denied') \gset
select pg_temp.fails('update public.dm_plans set jobs_per_month = null', 'permission denied') \gset
select pg_temp.fails(format('insert into public.dm_workspace_plans (workspace_id, plan_key) values (%L, ''enterprise'')', pg_temp.v('a')), 'permission denied') \gset
select pg_temp.fails(format('select public.dm_start_job(%L, null, ''plan'', null, null)', pg_temp.v('a')), 'permission denied') \gset
select pg_temp.fails(format('select * from public.dm_usage_now(%L)', pg_temp.v('b')), 'permission denied') \gset
do $$ declare u jsonb := public.dm_my_usage(pg_temp.v('a')); begin
  assert u->'plan'->>'key' = 'free' and (u->>'storage_bytes')::int = 1600 and (u->>'jobs')::int = 0, 'usage is counted';
end $$;
reset role;
set role anon;
select pg_temp.fails('select * from public.dm_plans', 'permission denied') \gset

-- Limits
reset role;
set role service_role;
do $$
declare a uuid := pg_temp.v('a'); o uuid := '60000000-0000-0000-0000-00000000000a'; j uuid;
begin
  j := public.dm_start_job(a, o, 'execute', pg_temp.v('private'), '{}');
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''plan'', %L, null)', a, o, pg_temp.v('private')), 'document_busy');
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''plan'', %L, null)', pg_temp.v('b'), o, pg_temp.v('team')), 'not_found');
  -- A job the engine never answered is closed and does not count
  update public.dm_jobs set created_at = now() - interval '7 minutes' where id = j;
  perform public.dm_start_job(a, o, 'plan', pg_temp.v('private'), '{}');
  assert (select status = 'failed' and error_code = 'timeout' from public.dm_jobs where id = j), 'dead work is closed';
  update public.dm_jobs set status = 'done' where status = 'running';
  update public.dm_plans set jobs_per_month = 1, ai_tokens_per_month = 100, storage_mb = 1 where key = 'free';
  j := public.dm_start_job(a, o, 'execute', pg_temp.v('private'), '{}');
  update public.dm_jobs set status = 'done' where id = j;
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''execute'', null, null)', a, o), 'limit_jobs');
  insert into public.dm_usage (workspace_id, input_tokens, output_tokens) values (a, 90, 10);
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''plan'', null, null)', a, o), 'limit_ai');
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''analyze'', null, null, 1048000)', a, o), 'limit_storage');
  insert into public.dm_workspace_plans (workspace_id, plan_key) values (a, 'enterprise');
  perform public.dm_start_job(a, o, 'execute', null, null, 1048000);
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''analyze'', null, null, 60000000)', a, o), 'limit_file_size');
  update public.workspaces set status = 'suspended' where id = a;
  perform pg_temp.fails(format('select public.dm_start_job(%L, %L, ''plan'', null, null)', a, o), 'read_only');
end $$;
reset role;
do $$ begin
  assert not (select public from storage.buckets where id = 'docmaster'), 'files are private';
end $$;
-- The admin overview: platform administrators only, and never a title.
insert into auth.users (id, email) values ('60000000-0000-0000-0000-00000000000e', 'boss@dm.test');
insert into public.user_roles (user_id, role) values ('60000000-0000-0000-0000-00000000000e', 'owner');
select pg_temp.as_user('60000000-0000-0000-0000-00000000000a') \gset
select pg_temp.fails('select public.dm_admin_overview()', 'forbidden') \gset
reset role;
select pg_temp.as_user('60000000-0000-0000-0000-00000000000e') \gset
do $$ declare o jsonb := public.dm_admin_overview(); begin
  assert (o->>'documents')::int >= 2 and (o->>'failed')::int = 1, 'overview counts';
  assert o->'failures'->0->>'error_code' = 'timeout' and jsonb_array_length(o->'workspaces') = 2, 'failures and customers are listed';
  assert o::text not ilike '%title%', 'no titles';
  assert (select count(*) from public.dm_documents) = 0, 'a platform admin reads no documents of customers';
end $$;
reset role;
-- A copy in another format is remembered and counted
do $$ declare b bigint; begin
  select size_bytes into b from public.dm_versions where document_id = pg_temp.v('private') and number = 1;
  perform public.dm_add_export(pg_temp.v('private'), 1, 'pdf', 'x/y.pdf', 50);
  assert (select size_bytes = b + 50 and exports->'pdf'->>'path' = 'x/y.pdf' from public.dm_versions where document_id = pg_temp.v('private') and number = 1), 'export is kept';
end $$;
rollback;
