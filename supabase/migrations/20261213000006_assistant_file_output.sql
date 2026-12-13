-- ===========================================================================
-- Assistant file output: the assistant can now edit uploaded Excel and Word
-- files and create new ones, and the user downloads the result.
--
--   * A private storage bucket, assistant-files, holds the original files a
--     user uploads (so the assistant can work on the real workbook, not only
--     on its text) and the files the assistant creates. Every object lives
--     under a folder named after its owner's user id, and only that user can
--     upload, read or delete it. Nobody else: not workspace owners, managers
--     or SmartNexera platform admins. The browser uploads straight to this
--     bucket, which lets files up to 25 MB through.
--   * assistant_attachments keeps the storage path and the AI provider's copy
--     of the original file (provider_file_id, with its expiry).
--   * assistant_conversations remembers the code sandbox used by the chat, so
--     follow-up requests ("now change the title on every sheet") work on the
--     same files.
--   * assistant_files lists the files the assistant created, author-only.
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('assistant-files', 'assistant-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "owner uploads assistant files" on storage.objects for insert to authenticated
  with check (bucket_id = 'assistant-files' and split_part(name, '/', 1) = auth.uid()::text);
create policy "owner reads assistant files" on storage.objects for select to authenticated
  using (bucket_id = 'assistant-files' and split_part(name, '/', 1) = auth.uid()::text);
create policy "owner deletes assistant files" on storage.objects for delete to authenticated
  using (bucket_id = 'assistant-files' and split_part(name, '/', 1) = auth.uid()::text);

-- Originals up to 25 MB (the text kept for the assistant is still capped).
alter table public.assistant_attachments drop constraint if exists assistant_attachments_size_bytes_check;
alter table public.assistant_attachments add constraint assistant_attachments_size_bytes_check
  check (size_bytes between 1 and 26214400);
alter table public.assistant_attachments
  add column if not exists storage_path text
    check (storage_path is null or (char_length(storage_path) <= 600 and split_part(storage_path, '/', 1) = user_id::text)),
  add column if not exists provider_file_id text check (provider_file_id is null or char_length(provider_file_id) <= 200),
  add column if not exists provider_expires_at timestamptz;

alter table public.assistant_conversations
  add column if not exists container_id text check (container_id is null or char_length(container_id) <= 200),
  add column if not exists container_expires_at timestamptz;

create table if not exists public.assistant_files (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.assistant_messages (id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (char_length(mime_type) between 1 and 200),
  size_bytes bigint not null check (size_bytes between 0 and 104857600),
  storage_path text not null check (char_length(storage_path) <= 600 and split_part(storage_path, '/', 1) = user_id::text),
  provider_file_id text check (provider_file_id is null or char_length(provider_file_id) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists assistant_files_message_idx on public.assistant_files (message_id);
create index if not exists assistant_files_conv_idx on public.assistant_files (conversation_id, created_at);

alter table public.assistant_files enable row level security;
revoke all on public.assistant_files from anon;

create policy "author reads files" on public.assistant_files for select to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id));

create policy "author adds files" on public.assistant_files for insert to authenticated
  with check (
    user_id = auth.uid() and public.ws_can_write(workspace_id)
    and exists (select 1 from public.assistant_messages m
                where m.id = message_id and m.user_id = auth.uid() and m.role = 'assistant'
                  and m.conversation_id = assistant_files.conversation_id
                  and m.workspace_id = assistant_files.workspace_id)
  );

create policy "author deletes files" on public.assistant_files for delete to authenticated
  using (user_id = auth.uid());
