-- SmartNexera database schema
-- Tables: leads, services, ai_agents, conversations, messages, pricing,
-- site_settings, testimonials, admin_users. Row Level Security is enabled on all.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Admins are auth users listed in this table. Add the first admin manually:
--   insert into public.admin_users (user_id) values ('<auth user uuid>');
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Website settings (key/value). Do NOT store secrets here: it is publicly readable.
-- ---------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger site_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Services
-- content: { "en": { title, short, description, benefits[], features[] }, "ar": {...}, "ur": {...} }
-- ---------------------------------------------------------------------------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  icon text not null default 'bot',
  whatsapp_topic text not null default 'general',
  pricing_key text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger services_updated before update on public.services
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- AI agents catalogue
-- content: { "en": { name, description, features[] }, "ar": {...} }
-- ---------------------------------------------------------------------------
create table if not exists public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  icon text not null default 'bot',
  image_url text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_agents_updated before update on public.ai_agents
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pricing. price NULL = "Contact for Pricing".
-- content: { "en": { name, period, description, features[] }, "ar": {...} }
-- ---------------------------------------------------------------------------
create table if not exists public.pricing (
  id uuid primary key default gen_random_uuid(),
  service_key text not null,
  price numeric(12, 2) check (price is null or price >= 0),
  currency text not null default 'QAR',
  sort_order int not null default 0,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger pricing_updated before update on public.pricing
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Testimonials (only genuine reviews should be published)
-- ---------------------------------------------------------------------------
create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author_name text not null,
  author_role text,
  company text,
  rating int check (rating between 1 and 5),
  content jsonb not null,
  is_published boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger testimonials_updated before update on public.testimonials
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.lead_status as enum
    ('new', 'contacted', 'interested', 'quotation_sent', 'converted', 'lost');
exception when duplicate_object then null; end $$;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  business_name text check (char_length(business_name) <= 160),
  whatsapp text check (char_length(whatsapp) <= 32),
  email text check (char_length(email) <= 200),
  industry text check (char_length(industry) <= 100),
  service text check (char_length(service) <= 100),
  message text check (char_length(message) <= 4000),
  status public.lead_status not null default 'new',
  notes text,
  source text not null default 'website_form',
  page_url text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  locale text,
  ip_hash text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_status_idx on public.leads (status);
create trigger leads_updated before update on public.leads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Chatbot conversations and messages
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  locale text,
  page_url text,
  lead_id uuid references public.leads (id) on delete set null,
  message_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversations_updated_idx on public.conversations (updated_at desc);
create index if not exists conversations_session_idx on public.conversations (session_id);
create trigger conversations_updated before update on public.conversations
  for each row execute function public.set_updated_at();

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Public (anon) may only READ published content. Leads, conversations and
-- messages are written by server API routes with the service-role key after
-- validation and rate limiting, and are readable only by admins.
-- ---------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.site_settings enable row level security;
alter table public.services enable row level security;
alter table public.ai_agents enable row level security;
alter table public.pricing enable row level security;
alter table public.testimonials enable row level security;
alter table public.leads enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- admin_users: an admin can see the list; nobody can modify it through the API.
create policy "admins read admin_users" on public.admin_users
  for select to authenticated using (public.is_admin());

-- Public content
create policy "public read settings" on public.site_settings for select using (true);
create policy "public read active services" on public.services for select using (is_active or public.is_admin());
create policy "public read active agents" on public.ai_agents for select using (is_active or public.is_admin());
create policy "public read active pricing" on public.pricing for select using (is_active or public.is_admin());
create policy "public read published testimonials" on public.testimonials for select using (is_published or public.is_admin());

-- Admin write access to content
create policy "admins write settings" on public.site_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins write services" on public.services for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins write agents" on public.ai_agents for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins write pricing" on public.pricing for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins write testimonials" on public.testimonials for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Private data: admins only
create policy "admins manage leads" on public.leads for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins manage conversations" on public.conversations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins manage messages" on public.messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage bucket for logo and agent images (public read, admin write)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('public-assets', 'public-assets', true)
on conflict (id) do nothing;

create policy "public read assets" on storage.objects
  for select using (bucket_id = 'public-assets');
create policy "admins upload assets" on storage.objects
  for insert to authenticated with check (bucket_id = 'public-assets' and public.is_admin());
create policy "admins update assets" on storage.objects
  for update to authenticated using (bucket_id = 'public-assets' and public.is_admin());
create policy "admins delete assets" on storage.objects
  for delete to authenticated using (bucket_id = 'public-assets' and public.is_admin());
