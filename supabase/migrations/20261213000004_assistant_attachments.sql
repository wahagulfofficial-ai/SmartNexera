-- ===========================================================================
-- Assistant attachments: Word and PDF files a user attaches to a chat message.
--
-- Only the text extracted on the server is kept, never the original file, so
-- there is no storage bucket to secure. Each row belongs to one private
-- conversation and, like assistant_messages, is readable only by its author:
-- not by managers, workspace owners or SmartNexera platform admins.
-- ===========================================================================

create table if not exists public.assistant_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.assistant_messages (id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  file_type text not null check (file_type in ('pdf', 'docx', 'doc')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  page_count integer check (page_count is null or page_count >= 0),
  text_content text not null check (char_length(text_content) between 1 and 200000),
  truncated boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists assistant_attachments_message_idx on public.assistant_attachments (message_id);
create index if not exists assistant_attachments_conv_idx on public.assistant_attachments (conversation_id, created_at);

alter table public.assistant_attachments enable row level security;
revoke all on public.assistant_attachments from anon;

create policy "author reads attachments" on public.assistant_attachments for select to authenticated
  using (user_id = auth.uid() and public.ws_is_member(workspace_id));

create policy "author adds attachments" on public.assistant_attachments for insert to authenticated
  with check (
    user_id = auth.uid() and public.ws_can_write(workspace_id)
    and exists (select 1 from public.assistant_messages m
                where m.id = message_id and m.user_id = auth.uid() and m.role = 'user'
                  and m.conversation_id = assistant_attachments.conversation_id
                  and m.workspace_id = assistant_attachments.workspace_id)
  );

create policy "author deletes attachments" on public.assistant_attachments for delete to authenticated
  using (user_id = auth.uid());
