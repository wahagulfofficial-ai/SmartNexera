-- ===========================================================================
-- More attachment types for the assistant chat: Excel (.xlsx), PowerPoint
-- (.pptx), CSV and text files are stored as extracted text, like PDF and Word.
-- Photos and images are stored as a small picture (shrunk in the browser
-- first, at most ~5.5 MB as base64) so the assistant can look at them again
-- in follow-up questions. The privacy rules of assistant_attachments are
-- unchanged: only the author can read their attachments.
-- ===========================================================================

alter table public.assistant_attachments drop constraint if exists assistant_attachments_file_type_check;
alter table public.assistant_attachments add constraint assistant_attachments_file_type_check
  check (file_type in ('pdf', 'docx', 'doc', 'xlsx', 'pptx', 'csv', 'txt', 'image'));

alter table public.assistant_attachments drop constraint if exists assistant_attachments_text_content_check;
alter table public.assistant_attachments alter column text_content drop not null;
alter table public.assistant_attachments add constraint assistant_attachments_text_content_check
  check (text_content is null or char_length(text_content) between 1 and 200000);

alter table public.assistant_attachments
  add column if not exists media_type text
    check (media_type is null or media_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  add column if not exists image_base64 text
    check (image_base64 is null or char_length(image_base64) <= 6000000);

alter table public.assistant_attachments drop constraint if exists assistant_attachments_content_check;
alter table public.assistant_attachments add constraint assistant_attachments_content_check check (
  (file_type = 'image' and image_base64 is not null and media_type is not null and text_content is null)
  or (file_type <> 'image' and text_content is not null and image_base64 is null)
);
