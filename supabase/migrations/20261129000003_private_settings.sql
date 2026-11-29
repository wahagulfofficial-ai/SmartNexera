-- Private settings (admin-only). Unlike site_settings, nothing here is
-- readable by website visitors. Used for the lead notification email.
create table if not exists public.private_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger private_settings_updated before update on public.private_settings
  for each row execute function public.set_updated_at();

alter table public.private_settings enable row level security;

create policy "admins manage private settings" on public.private_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Set the inbox that receives new-lead emails from Admin > Settings,
-- or with:  insert into public.private_settings (key, value)
--           values ('notificationEmail', '"you@example.com"')
--           on conflict (key) do update set value = excluded.value;
