-- Senior AI SEO Manager: multi-organization, multi-website SEO and security platform.
-- Additive only. Every table is prefixed seo_ and carries org_id (tenant) and,
-- where it belongs to a website, website_id. Row Level Security is enabled on
-- every table; helper functions below decide access per website and role.
--
-- Roles (seo_members.role):
--   owner          Company Owner: everything in the organization
--   seo_manager    manages assigned websites, decides approvals, settings
--   seo_executive  analyses assigned websites: keywords, competitors, backlinks, security view
--   content_editor creates and edits drafts on assigned websites; no security data
--   client         read-only client: sees only reports shared with clients
-- Super Admin = SmartNexera platform admin (public.is_admin()): reads organization
-- and website metadata only.
--
-- Google tokens live in seo_credentials, encrypted by the server (AES-256-GCM)
-- and readable only by the service role (no policies at all).

create extension if not exists pgcrypto;

/* ------------------------------------------------------------------ */
/* Organizations and members                                          */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  -- When on, every member must sign in with a second factor (aal2) to reach any data.
  require_mfa boolean not null default false,
  -- Set only by the Super Admin (platform admin); a suspended organization has no data access or automation.
  status text not null default 'active' check (status in ('active', 'suspended')),
  status_reason text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.seo_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'seo_manager', 'seo_executive', 'content_editor', 'client')),
  email text,
  full_name text,
  status text not null default 'active' check (status in ('active', 'deactivated')),
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index if not exists seo_members_user_idx on public.seo_members(user_id);

/* ------------------------------------------------------------------ */
/* Websites                                                           */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_websites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  url text not null check (url ~ '^https?://'),
  business_name text,
  category text,
  industry text,
  country text,
  target_locations text[] not null default '{}',
  primary_language text not null default 'en',
  secondary_languages text[] not null default '{}',
  products_services text,
  target_customer text,
  target_keywords text[] not null default '{}',
  technology text,
  detected_technology text[] not null default '{}',
  hosting_provider text,
  cms text,
  contact_email text,
  contact_phone text,
  address text,
  is_local_business boolean not null default false,
  -- Owner-entered link to the Google Business Profile (API access needs Google's approval)
  gbp_profile_url text check (gbp_profile_url is null or gbp_profile_url ~ '^https://'),
  verification_token text not null default replace(gen_random_uuid()::text, '-', ''),
  verification_method text check (verification_method in ('meta_tag', 'dns_txt', 'search_console')),
  verified_at timestamptz,
  status text not null default 'active' check (status in ('active', 'paused')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, url)
);
create index if not exists seo_websites_org_idx on public.seo_websites(org_id);

-- Which members (other than owners) can work on which website.
create table if not exists public.seo_website_access (
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  member_id uuid not null references public.seo_members(id) on delete cascade,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (website_id, member_id)
);

create table if not exists public.seo_website_settings (
  website_id uuid primary key references public.seo_websites(id) on delete cascade,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  -- recommend = Mode A (everything waits for approval); controlled = Mode B
  mode text not null default 'recommend' check (mode in ('recommend', 'controlled')),
  -- Low-risk change types the owner allows to be auto-approved in controlled mode.
  allowed_auto_tasks text[] not null default '{}',
  -- Step 11 of onboarding: nothing runs on a schedule until the owner or manager approves monitoring.
  monitoring_approved_at timestamptz,
  monitoring_approved_by uuid references auth.users(id),
  daily_enabled boolean not null default true,
  weekly_enabled boolean not null default true,
  monthly_enabled boolean not null default true,
  -- Per-website schedule: weekday for weekly jobs (0 = Sunday, UTC), day of month for monthly jobs,
  -- and individual tasks the owner switched off.
  weekly_day smallint not null default 1 check (weekly_day between 0 and 6),
  monthly_day smallint not null default 1 check (monthly_day between 1 and 28),
  disabled_tasks text[] not null default '{}',
  traffic_drop_pct integer not null default 30 check (traffic_drop_pct between 5 and 90),
  notify_email text,
  notify_in_app boolean not null default true,
  crawl_max_pages integer not null default 50 check (crawl_max_pages between 1 and 500),
  crawl_delay_ms integer not null default 500 check (crawl_delay_ms between 200 and 10000),
  security_checklist jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

/* ------------------------------------------------------------------ */
/* Integrations and credentials                                       */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_integrations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  provider text not null check (provider in ('google', 'gsc', 'ga4', 'psi', 'gbp', 'bing', 'ahrefs', 'semrush', 'moz', 'screaming_frog', 'cms', 'github')),
  status text not null default 'not_connected' check (status in ('not_connected', 'connected', 'error', 'needs_property')),
  property_id text,
  property_label text,
  account_email text,
  last_sync_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  unique (website_id, provider)
);

-- Encrypted tokens. No RLS policies: only the service role can read or write.
create table if not exists public.seo_credentials (
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  provider text not null,
  ciphertext text not null,
  scopes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (website_id, provider)
);

/* ------------------------------------------------------------------ */
/* Audits, pages, issues                                              */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_audits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  trigger text not null default 'manual' check (trigger in ('manual', 'onboarding', 'weekly', 'monthly')),
  pages_crawled integer not null default 0,
  score integer check (score between 0 and 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  error text,
  triggered_by uuid references auth.users(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (id, website_id)
);
create index if not exists seo_audits_site_idx on public.seo_audits(website_id, started_at desc);

create table if not exists public.seo_pages (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  audit_id uuid not null,
  foreign key (audit_id, website_id) references public.seo_audits(id, website_id) on delete cascade,
  url text not null,
  status_code integer,
  title text,
  meta_description text,
  h1 text,
  canonical text,
  word_count integer,
  noindex boolean not null default false,
  depth integer,
  inlinks integer not null default 0,
  response_ms integer,
  data jsonb not null default '{}'::jsonb
);
create index if not exists seo_pages_audit_idx on public.seo_pages(audit_id);

create table if not exists public.seo_issues (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  audit_id uuid,
  foreign key (audit_id, website_id) references public.seo_audits(id, website_id) on delete cascade,
  agent text not null check (agent in ('technical', 'onpage', 'content', 'international', 'local', 'performance')),
  code text not null,
  title text not null,
  priority text not null check (priority in ('critical', 'high', 'medium', 'low')),
  affected_count integer not null default 1,
  affected_urls text[] not null default '{}',
  evidence text,
  recommendation text,
  status text not null default 'open' check (status in ('open', 'fixed', 'ignored')),
  created_at timestamptz not null default now()
);
create index if not exists seo_issues_site_idx on public.seo_issues(website_id, audit_id);

create table if not exists public.seo_performance_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  url text not null,
  strategy text not null check (strategy in ('mobile', 'desktop')),
  scores jsonb not null default '{}'::jsonb,
  lab_metrics jsonb not null default '{}'::jsonb,
  field_metrics jsonb,
  -- Failed Lighthouse audits per category and the largest performance opportunities
  audits jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now()
);
create index if not exists seo_perf_site_idx on public.seo_performance_snapshots(website_id, fetched_at desc);

/* ------------------------------------------------------------------ */
/* Keywords, competitors, content, backlinks                          */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_keywords (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  keyword text not null check (char_length(keyword) between 1 and 200),
  intent text check (intent in ('informational', 'commercial', 'navigational', 'transactional')),
  -- Volume and difficulty stay NULL unless a real data provider supplied them.
  search_volume integer check (search_volume >= 0),
  difficulty integer check (difficulty between 0 and 100),
  metrics_source text,
  country text,
  language text,
  position numeric(6,2),
  clicks integer,
  impressions integer,
  position_source text,
  target_url text,
  priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  cluster text,
  source text not null default 'manual' check (source in ('manual', 'search_console', 'ai_suggestion', 'import')),
  is_estimate boolean not null default false,
  last_updated timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (website_id, keyword, country, language)
);
create index if not exists seo_keywords_site_idx on public.seo_keywords(website_id);

create table if not exists public.seo_keyword_rankings (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  keyword text not null,
  date date not null,
  position numeric(6,2),
  clicks integer,
  impressions integer,
  ctr numeric(6,4),
  source text not null default 'search_console',
  unique (website_id, keyword, date, source)
);

create table if not exists public.seo_competitors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  name text not null,
  url text not null check (url ~ '^https?://'),
  notes text,
  analysis jsonb,
  analyzed_at timestamptz,
  -- Third-party estimates (authority, referring domains, organic keywords...) entered by the team, with their source
  metrics jsonb,
  metrics_source text,
  metrics_updated_at timestamptz,
  -- Referring domains of the competitor, pasted from a provider export (for link intersect)
  referring_domains text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (website_id, url),
  unique (id, website_id)
);

-- Keywords a competitor targets: gaps found by the competitor analysis (evidence from its public
-- pages) and, when a provider supplies them, positions labeled as third-party estimates.
create table if not exists public.seo_competitor_keywords (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  competitor_id uuid not null,
  keyword text not null check (char_length(keyword) between 1 and 300),
  intent text check (intent in ('informational', 'commercial', 'navigational', 'transactional')),
  priority text check (priority in ('critical', 'high', 'medium', 'low')),
  evidence text,
  position numeric,
  source text not null default 'competitor_analysis',
  is_estimate boolean not null default false,
  in_our_keywords boolean not null default false,
  found_at timestamptz not null default now(),
  foreign key (competitor_id, website_id) references public.seo_competitors(id, website_id) on delete cascade,
  unique (competitor_id, keyword)
);

-- SEO tasks (spec §18 "Manage SEO tasks"): the team's work list per website,
-- created by hand or from audit issues and the 90-day strategy.
create table if not exists public.seo_tasks (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  detail text check (char_length(detail) <= 4000),
  priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  source text not null default 'manual' check (source in ('manual', 'issue', 'strategy', 'ai')),
  issue_id bigint,
  assignee_id uuid references auth.users(id) on delete set null,
  due_date date,
  created_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (website_id, issue_id)
);
create index if not exists seo_tasks_site_idx on public.seo_tasks(website_id, status);
create index if not exists seo_tasks_assignee_idx on public.seo_tasks(assignee_id) where assignee_id is not null;
create index if not exists seo_competitor_keywords_site_idx on public.seo_competitor_keywords(website_id, competitor_id);

create table if not exists public.seo_content (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  content_type text not null check (content_type in ('service_page', 'product_description', 'blog_article', 'industry_guide', 'landing_page', 'location_page', 'faq', 'comparison', 'educational', 'other')),
  title text not null,
  target_keyword text,
  language text not null default 'en',
  status text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'published')),
  brief jsonb not null default '{}'::jsonb,
  body text,
  ai_generated boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.seo_backlinks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  source_url text not null,
  target_url text not null,
  anchor text,
  rel text,
  status text not null default 'active' check (status in ('active', 'lost')),
  suspicious boolean not null default false,
  suspicious_reason text,
  source text not null default 'manual' check (source in ('manual', 'import', 'provider')),
  first_seen date not null default current_date,
  last_checked timestamptz,
  -- Result of the last live check of the linking page (polite, respects robots.txt)
  check_status text check (check_status in ('found', 'missing', 'page_error', 'blocked_by_robots')),
  check_detail text,
  lost_at timestamptz,
  created_at timestamptz not null default now(),
  unique (website_id, source_url, target_url)
);

-- Link-building opportunities proposed by the Off-Page specialist or the team. Outreach always needs approval.
create table if not exists public.seo_link_opportunities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  kind text not null check (kind in ('industry_site', 'broken_link', 'digital_pr', 'directory', 'unlinked_mention', 'resource_page', 'link_reclaim', 'competitor_intersect', 'other')),
  title text not null check (char_length(title) between 1 and 300),
  target text,
  why text,
  approach text,
  priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  source text not null default 'ai' check (source in ('ai', 'data', 'manual')),
  status text not null default 'new' check (status in ('new', 'outreach_requested', 'won', 'dismissed')),
  approval_id uuid, -- the seo_approvals row created for outreach
  created_at timestamptz not null default now()
);
create index if not exists seo_link_opps_site_idx on public.seo_link_opportunities(website_id);

-- Business locations per website (multiple countries, cities and service areas).
create table if not exists public.seo_locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  address text,
  city text,
  region text,
  country text,
  phone text,
  service_areas text[] not null default '{}',
  landing_page_url text,
  gbp_url text check (gbp_url is null or gbp_url ~ '^https://'),
  created_at timestamptz not null default now(),
  unique (id, website_id)
);
create index if not exists seo_locations_site_idx on public.seo_locations(website_id);

-- Directory listings (citations) as entered by the team, checked against the location's NAP.
create table if not exists public.seo_citations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  location_id uuid,
  foreign key (location_id, website_id) references public.seo_locations(id, website_id) on delete cascade,
  directory text not null check (char_length(directory) between 1 and 200),
  listing_url text,
  listed_name text,
  listed_address text,
  listed_phone text,
  status text not null default 'listed' check (status in ('listed', 'not_listed', 'planned')),
  checked_at date,
  created_at timestamptz not null default now()
);
create index if not exists seo_citations_site_idx on public.seo_citations(website_id);

/* ------------------------------------------------------------------ */
/* Google data snapshots                                              */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_gsc_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  totals jsonb not null default '{}'::jsonb,
  by_query jsonb not null default '[]'::jsonb,
  by_page jsonb not null default '[]'::jsonb,
  by_country jsonb not null default '[]'::jsonb,
  by_device jsonb not null default '[]'::jsonb,
  by_date jsonb not null default '[]'::jsonb,
  by_appearance jsonb not null default '[]'::jsonb,
  by_query_page jsonb not null default '[]'::jsonb,
  -- Google's index status for selected URLs (URL Inspection API)
  index_status jsonb not null default '[]'::jsonb,
  -- Sitemaps submitted in Search Console (submitted / indexed counts, errors, warnings)
  sitemaps jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now()
);
create index if not exists seo_gsc_site_idx on public.seo_gsc_snapshots(website_id, fetched_at desc);

create table if not exists public.seo_ga_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  totals jsonb not null default '{}'::jsonb,
  by_landing_page jsonb not null default '[]'::jsonb,
  by_channel jsonb not null default '[]'::jsonb,
  by_date jsonb not null default '[]'::jsonb,
  totals_all jsonb not null default '{}'::jsonb, -- all channels (total and new users)
  by_source jsonb not null default '[]'::jsonb, -- source / medium
  fetched_at timestamptz not null default now()
);
create index if not exists seo_ga_site_idx on public.seo_ga_snapshots(website_id, fetched_at desc);

-- Data from optional sources: Business Profile, Bing Webmaster Tools, Ahrefs, SEMrush, Moz
-- (official APIs with the website's own key) and Screaming Frog CSV imports. Third-party
-- metrics are estimates; each row records its provider and fetch time.
create table if not exists public.seo_provider_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  provider text not null check (provider in ('gbp', 'bing', 'ahrefs', 'semrush', 'moz', 'screaming_frog', 'github')),
  kind text not null check (kind in ('business_profile', 'webmaster', 'domain_metrics', 'crawl_import', 'repo_security')),
  target text,
  data jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now()
);
create index if not exists seo_provider_snap_idx on public.seo_provider_snapshots(website_id, provider, fetched_at desc);

/* ------------------------------------------------------------------ */
/* Security                                                           */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_security_audits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  trigger text not null default 'manual',
  score integer check (score between 0 and 100),
  summary jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (id, website_id)
);

create table if not exists public.seo_security_alerts (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  audit_id uuid,
  foreign key (audit_id, website_id) references public.seo_security_audits(id, website_id) on delete cascade,
  code text not null,
  title text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  component text,
  evidence text,
  remediation text,
  status text not null default 'open' check (status in ('open', 'resolved', 'accepted')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists seo_sec_alerts_site_idx on public.seo_security_alerts(website_id, created_at desc);

/* ------------------------------------------------------------------ */
/* Automation, approvals, strategies, reports, notifications, chat    */
/* ------------------------------------------------------------------ */

create table if not exists public.seo_automation_runs (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  schedule text not null check (schedule in ('daily', 'weekly', 'monthly', 'manual')),
  task text not null,
  status text not null check (status in ('ok', 'warning', 'failed', 'skipped')),
  detail text,
  data jsonb, -- structured results (ranking movers, content performance, technical checks)
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists seo_runs_site_idx on public.seo_automation_runs(website_id, started_at desc);

create or replace function public.seo_is_high_risk(change_type text)
returns boolean language sql immutable as $$
  select change_type in ('url_structure', 'delete_page', 'robots_txt', 'canonical', 'publish_content',
                         'redirect', 'security_config', 'auth_settings', 'outreach');
$$;

create table if not exists public.seo_approvals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  title text not null,
  change_type text not null check (change_type in (
    'meta_title', 'meta_description', 'heading', 'image_alt', 'internal_links', 'structured_data',
    'content_draft', 'sitemap', 'url_structure', 'delete_page', 'robots_txt', 'canonical',
    'publish_content', 'redirect', 'security_config', 'auth_settings', 'outreach', 'other')),
  risk text not null default 'low' check (risk in ('low', 'high')),
  agent text,
  target_url text,
  before_value text,
  after_value text,
  reason text,
  evidence text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'applied', 'rolled_back')),
  auto_approved boolean not null default false,
  requested_by uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text,
  applied_by uuid references auth.users(id),
  applied_at timestamptz,
  applied_via text, -- 'manual' (a person changed the website) or 'search_console' (sitemap submitted by the platform)
  rolled_back_by uuid references auth.users(id),
  rolled_back_at timestamptz,
  rollback_note text,
  created_at timestamptz not null default now(),
  -- High-impact changes always need a named person's decision.
  constraint seo_high_risk_needs_person check (
    not (public.seo_is_high_risk(change_type) and status in ('approved', 'applied') and decided_by is null)
  )
);
create index if not exists seo_approvals_site_idx on public.seo_approvals(website_id, status);

create table if not exists public.seo_strategies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  plan jsonb not null,
  model text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.seo_reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  kind text not null check (kind in ('seo', 'security')),
  period text not null check (period in ('daily', 'weekly', 'monthly', 'custom')),
  period_start date not null,
  period_end date not null,
  data jsonb not null,
  shared_with_client boolean not null default false,
  generated_by uuid references auth.users(id),
  generated_at timestamptz not null default now()
);
create index if not exists seo_reports_site_idx on public.seo_reports(website_id, generated_at desc);

create table if not exists public.seo_notifications (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid references public.seo_websites(id) on delete cascade,
  severity text not null default 'info' check (severity in ('critical', 'warning', 'info')),
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists seo_notifications_org_idx on public.seo_notifications(org_id, created_at desc);

create table if not exists public.seo_chat_messages (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.seo_organizations(id) on delete cascade,
  website_id uuid not null references public.seo_websites(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists seo_chat_idx on public.seo_chat_messages(website_id, user_id, created_at desc);

create table if not exists public.seo_activity_log (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  website_id uuid,
  actor_id uuid,
  action text not null,
  record_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists seo_activity_org_idx on public.seo_activity_log(org_id, created_at desc);

/* ------------------------------------------------------------------ */
/* Access helpers                                                     */
/* ------------------------------------------------------------------ */

-- Membership without the MFA gate: only used to show a member which organizations
-- they belong to (and that they must finish signing in with their second factor).
create or replace function public.seo_org_role_raw(org uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.seo_members
  where org_id = org and user_id = auth.uid() and status = 'active';
$$;

-- MFA gate (database-enforced): a user who has a verified second factor, or whose
-- organization requires MFA, gets no data access until the session is aal2.
create or replace function public.seo_mfa_ok(org uuid)
returns boolean language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or (not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
          and not coalesce((select o.require_mfa from public.seo_organizations o where o.id = org), false));
$$;

create or replace function public.seo_org_active(org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select o.status = 'active' from public.seo_organizations o where o.id = org), false);
$$;

create or replace function public.seo_org_role(org uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.seo_members
  where org_id = org and user_id = auth.uid() and status = 'active' and public.seo_mfa_ok(org) and public.seo_org_active(org);
$$;

-- The caller's role on one website: owners see every website of their
-- organization; other roles only websites they are assigned to.
create or replace function public.seo_site_role(site uuid)
returns text language sql stable security definer set search_path = public as $$
  select m.role
  from public.seo_websites w
  join public.seo_members m on m.org_id = w.org_id and m.user_id = auth.uid() and m.status = 'active'
  where w.id = site and public.seo_mfa_ok(w.org_id) and public.seo_org_active(w.org_id)
    and (m.role = 'owner'
         or exists (select 1 from public.seo_website_access a where a.website_id = w.id and a.member_id = m.id));
$$;

-- Capabilities: view (data), analyst, content, manage, report.
create or replace function public.seo_can(site uuid, cap text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    case cap
      when 'view'    then r in ('owner', 'seo_manager', 'seo_executive', 'content_editor')
      when 'analyst' then r in ('owner', 'seo_manager', 'seo_executive')
      when 'content' then r in ('owner', 'seo_manager', 'seo_executive', 'content_editor')
      when 'manage'  then r in ('owner', 'seo_manager')
      when 'report'  then r is not null
      else false
    end, false)
  from (select public.seo_site_role(site) as r) x;
$$;

revoke all on function public.seo_org_role(uuid) from public;
revoke all on function public.seo_org_role_raw(uuid) from public;
revoke all on function public.seo_mfa_ok(uuid) from public;
revoke all on function public.seo_org_active(uuid) from public;
grant execute on function public.seo_org_active(uuid) to authenticated, service_role;
grant execute on function public.seo_org_role_raw(uuid) to authenticated, service_role;
grant execute on function public.seo_mfa_ok(uuid) to authenticated, service_role;
revoke all on function public.seo_site_role(uuid) from public;
revoke all on function public.seo_can(uuid, text) from public;
grant execute on function public.seo_org_role(uuid) to authenticated, service_role;
grant execute on function public.seo_site_role(uuid) to authenticated, service_role;
grant execute on function public.seo_can(uuid, text) to authenticated, service_role;

/* ------------------------------------------------------------------ */
/* Triggers                                                           */
/* ------------------------------------------------------------------ */

-- Activity log for every user-editable table. Records who changed what
-- (field names only, never values, so nothing sensitive is copied).
create or replace function public.seo_log_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prev jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  changed text[];
  site uuid;
begin
  if tg_table_name = 'seo_websites' then site := (rec->>'id')::uuid; else site := (rec->>'website_id')::uuid; end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into changed from jsonb_object_keys(rec) k
    where k not in ('updated_at', 'last_updated') and rec->k is distinct from prev->k;
    if changed is null then return new; end if;
  end if;
  insert into public.seo_activity_log (org_id, website_id, actor_id, action, record_id, detail)
  values (
    (rec->>'org_id')::uuid,
    case when tg_op = 'DELETE' and tg_table_name = 'seo_websites' then null else site end,
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    coalesce(rec->>'id', rec->>'website_id'),
    jsonb_strip_nulls(jsonb_build_object(
      'fields', to_jsonb(changed),
      'status', rec->>'status',
      'title', left(coalesce(rec->>'title', rec->>'name', rec->>'keyword'), 200)))
  );
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['seo_websites', 'seo_website_settings', 'seo_website_access', 'seo_members', 'seo_keywords',
                           'seo_competitors', 'seo_content', 'seo_backlinks', 'seo_link_opportunities', 'seo_locations', 'seo_citations', 'seo_approvals', 'seo_integrations',
                           'seo_reports', 'seo_security_alerts', 'seo_tasks']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_log', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.seo_log_change()', t || '_log', t);
  end loop;
end $$;

do $$
declare t text;
begin
  foreach t in array array['seo_organizations', 'seo_websites', 'seo_website_settings', 'seo_content', 'seo_integrations']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated', t);
  end loop;
end $$;

-- Users cannot mark a website verified or move it to another organization.
-- Verification is written only by the server (service role) after a check.
create or replace function public.seo_websites_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.verified_at := null;
    new.verification_method := null;
    new.verification_token := replace(gen_random_uuid()::text, '-', '');
    new.created_by := auth.uid();
  else
    new.verified_at := old.verified_at;
    new.verification_method := old.verification_method;
    new.verification_token := old.verification_token;
    new.org_id := old.org_id;
    new.created_by := old.created_by;
    -- Changing the URL needs a new ownership check.
    if new.url is distinct from old.url then
      new.verified_at := null;
      new.verification_method := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists seo_websites_guard on public.seo_websites;
create trigger seo_websites_guard before insert or update on public.seo_websites
  for each row execute function public.seo_websites_guard();

-- Every website gets its settings row; a manager who adds a website gets access to it.
create or replace function public.seo_websites_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare mem uuid;
begin
  insert into public.seo_website_settings (website_id, org_id) values (new.id, new.org_id) on conflict do nothing;
  select id into mem from public.seo_members
   where org_id = new.org_id and user_id = auth.uid() and status = 'active' and role <> 'owner';
  if mem is not null then
    insert into public.seo_website_access (website_id, member_id, org_id) values (new.id, mem, new.org_id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists seo_websites_after_insert on public.seo_websites;
create trigger seo_websites_after_insert after insert on public.seo_websites
  for each row execute function public.seo_websites_after_insert();

-- org_id on child rows always comes from the website, never from the client.
create or replace function public.seo_child_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select org_id into new.org_id from public.seo_websites where id = new.website_id;
  if new.org_id is null then raise exception 'invalid_website'; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['seo_website_settings', 'seo_website_access', 'seo_integrations', 'seo_credentials', 'seo_audits', 'seo_pages',
                           'seo_issues', 'seo_performance_snapshots', 'seo_keywords', 'seo_keyword_rankings', 'seo_competitors', 'seo_competitor_keywords', 'seo_tasks',
                           'seo_content', 'seo_backlinks', 'seo_link_opportunities', 'seo_locations', 'seo_citations', 'seo_gsc_snapshots', 'seo_ga_snapshots', 'seo_provider_snapshots', 'seo_security_audits',
                           'seo_security_alerts', 'seo_automation_runs', 'seo_approvals', 'seo_strategies', 'seo_reports',
                           'seo_chat_messages']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_org', t);
    execute format('create trigger %I before insert or update of website_id, org_id on public.%I for each row execute function public.seo_child_org()', t || '_org', t);
  end loop;
end $$;

-- Organization status belongs to the Super Admin: owners cannot change it.
create or replace function public.seo_org_status_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(public.is_admin(), false) then
    new.status := old.status;
    new.status_reason := old.status_reason;
  end if;
  return new;
end $$;
drop trigger if exists seo_org_status on public.seo_organizations;
create trigger seo_org_status before update on public.seo_organizations
  for each row execute function public.seo_org_status_guard();

-- Super Admin: suspend or reactivate an organization (recorded in the activity log).
create or replace function public.seo_admin_set_org_status(p_org uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'forbidden'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'invalid_status'; end if;
  update public.seo_organizations set status = p_status, status_reason = nullif(trim(coalesce(p_reason, '')), '') where id = p_org;
  if not found then raise exception 'not_found'; end if;
  insert into public.seo_activity_log (org_id, actor_id, action, record_id, detail)
  values (p_org, auth.uid(), 'seo_organizations.' || p_status, p_org::text, jsonb_build_object('reason', p_reason, 'by', 'super_admin'));
end $$;
revoke all on function public.seo_admin_set_org_status(uuid, text, text) from public;
grant execute on function public.seo_admin_set_org_status(uuid, text, text) to authenticated;

-- Tasks: assignees must belong to the organization; an assignee who is not an
-- analyst may only move their own task's status; completion time is recorded.
create or replace function public.seo_tasks_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and not exists (
    select 1 from public.seo_members m where m.org_id = new.org_id and m.user_id = new.assignee_id and m.status = 'active'
  ) then raise exception 'invalid_assignee'; end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  else
    if auth.uid() is not null and not coalesce(public.seo_can(old.website_id, 'analyst'), false) then
      if (to_jsonb(new) - 'status' - 'updated_at' - 'completed_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'completed_at') then
        raise exception 'forbidden';
      end if;
    end if;
    new.updated_at := now();
  end if;
  new.completed_at := case when new.status = 'done' then coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now()) else null end;
  return new;
end $$;
drop trigger if exists seo_tasks_validate on public.seo_tasks;
create trigger seo_tasks_validate before insert or update on public.seo_tasks
  for each row execute function public.seo_tasks_guard();

-- Monitoring approval is always recorded with the person who gave it.
create or replace function public.seo_settings_monitoring_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.monitoring_approved_at is distinct from old.monitoring_approved_at then
    new.monitoring_approved_at := case when new.monitoring_approved_at is null then null else now() end;
    new.monitoring_approved_by := case when new.monitoring_approved_at is null then null else auth.uid() end;
  elsif auth.uid() is not null then
    new.monitoring_approved_by := old.monitoring_approved_by;
  end if;
  return new;
end $$;
drop trigger if exists seo_settings_monitoring on public.seo_website_settings;
create trigger seo_settings_monitoring before update on public.seo_website_settings
  for each row execute function public.seo_settings_monitoring_guard();

-- Org-level rows (notifications) may have no website; when they do, the org comes from it.
create or replace function public.seo_child_org_optional()
returns trigger language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  if new.website_id is null then return new; end if;
  select org_id into o from public.seo_websites where id = new.website_id;
  if o is null then raise exception 'invalid_website'; end if;
  new.org_id := o;
  return new;
end $$;
drop trigger if exists seo_notifications_org on public.seo_notifications;
create trigger seo_notifications_org before insert or update of website_id, org_id on public.seo_notifications
  for each row execute function public.seo_child_org_optional();

-- Approval requests created by people (or the AI acting for them) always start
-- as pending. In controlled automation mode, low-risk change types the owner
-- allowed are approved automatically; high-risk types never are.
create or replace function public.seo_approvals_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.seo_website_settings;
begin
  if public.seo_is_high_risk(new.change_type) then new.risk := 'high'; end if;
  if auth.uid() is not null then
    new.requested_by := auth.uid();
  end if;
  new.status := 'pending';
  new.decided_by := null;
  new.decided_at := null;
  new.applied_by := null;
  new.applied_at := null;
  new.applied_via := null;
  new.rolled_back_by := null;
  new.rolled_back_at := null;
  new.rollback_note := null;
  new.auto_approved := false;
  select * into s from public.seo_website_settings where website_id = new.website_id;
  if s.mode = 'controlled' and new.risk = 'low' and not public.seo_is_high_risk(new.change_type)
     and new.change_type = any (s.allowed_auto_tasks) then
    new.status := 'approved';
    new.auto_approved := true;
    new.decided_at := now();
    new.decision_note := 'Auto-approved: low-risk change allowed in controlled automation mode.';
  end if;
  return new;
end $$;
drop trigger if exists seo_approvals_before_insert on public.seo_approvals;
create trigger seo_approvals_before_insert before insert on public.seo_approvals
  for each row execute function public.seo_approvals_before_insert();

/* ------------------------------------------------------------------ */
/* RPCs                                                               */
/* ------------------------------------------------------------------ */

create or replace function public.seo_create_organization(p_name text, p_full_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid; uemail text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select email into uemail from auth.users where id = auth.uid();
  insert into public.seo_organizations (name, created_by) values (trim(p_name), auth.uid()) returning id into org;
  insert into public.seo_members (org_id, user_id, role, email, full_name)
  values (org, auth.uid(), 'owner', uemail, nullif(trim(coalesce(p_full_name, '')), ''));
  return org;
end $$;

-- Owner adds an existing SmartNexera account to the organization.
create or replace function public.seo_add_member(p_org uuid, p_email text, p_role text, p_full_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid; mid uuid;
begin
  if public.seo_org_role(p_org) is distinct from 'owner' then raise exception 'forbidden'; end if;
  if p_role not in ('owner', 'seo_manager', 'seo_executive', 'content_editor', 'client') then raise exception 'invalid_role'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'no_account'; end if;
  if exists (select 1 from public.seo_members where org_id = p_org and user_id = uid) then raise exception 'already_member'; end if;
  insert into public.seo_members (org_id, user_id, role, email, full_name)
  values (p_org, uid, p_role, lower(trim(p_email)), nullif(trim(coalesce(p_full_name, '')), ''))
  returning id into mid;
  return mid;
end $$;

create or replace function public.seo_update_member(p_member uuid, p_role text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare m public.seo_members;
begin
  select * into m from public.seo_members where id = p_member;
  if m.id is null or public.seo_org_role(m.org_id) is distinct from 'owner' then raise exception 'forbidden'; end if;
  if m.user_id = auth.uid() then raise exception 'cannot_change_self'; end if;
  if p_role not in ('owner', 'seo_manager', 'seo_executive', 'content_editor', 'client') then raise exception 'invalid_role'; end if;
  if p_status not in ('active', 'deactivated') then raise exception 'invalid_status'; end if;
  update public.seo_members set role = p_role, status = p_status where id = p_member;
end $$;

create or replace function public.seo_set_website_access(p_website uuid, p_member uuid, p_grant boolean)
returns void language plpgsql security definer set search_path = public as $$
declare w public.seo_websites; m public.seo_members;
begin
  select * into w from public.seo_websites where id = p_website;
  select * into m from public.seo_members where id = p_member;
  if w.id is null or m.id is null or w.org_id <> m.org_id then raise exception 'invalid'; end if;
  if public.seo_org_role(w.org_id) is distinct from 'owner' then raise exception 'forbidden'; end if;
  if p_grant then
    insert into public.seo_website_access (website_id, member_id, org_id) values (p_website, p_member, w.org_id) on conflict do nothing;
  else
    delete from public.seo_website_access where website_id = p_website and member_id = p_member;
  end if;
end $$;

create or replace function public.seo_decide_approval(p_id uuid, p_decision text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.seo_approvals;
begin
  select * into a from public.seo_approvals where id = p_id for update;
  if a.id is null or not public.seo_can(a.website_id, 'manage') then raise exception 'forbidden'; end if;
  if a.status <> 'pending' then raise exception 'not_pending'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'invalid_decision'; end if;
  update public.seo_approvals
     set status = p_decision, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id;
end $$;

-- Records that an approved change was applied on the website (by a person, or by the
-- platform for Search Console sitemap submissions), or rolled back to the "before" value.
-- Who applied it and who rolled it back are both kept, with timestamps.
create or replace function public.seo_mark_approval(p_id uuid, p_state text, p_note text default null, p_via text default 'manual')
returns void language plpgsql security definer set search_path = public as $$
declare a public.seo_approvals;
begin
  select * into a from public.seo_approvals where id = p_id for update;
  if a.id is null or not public.seo_can(a.website_id, 'manage') then raise exception 'forbidden'; end if;
  if p_state = 'applied' and a.status <> 'approved' then raise exception 'not_approved'; end if;
  if p_state = 'rolled_back' and a.status <> 'applied' then raise exception 'not_applied'; end if;
  if p_state not in ('applied', 'rolled_back') then raise exception 'invalid_state'; end if;
  if p_via not in ('manual', 'search_console') then raise exception 'invalid_state'; end if;
  if p_state = 'applied' and public.seo_is_high_risk(a.change_type) and a.decided_by is null then raise exception 'needs_person'; end if;
  if p_state = 'applied' then
    update public.seo_approvals
       set status = 'applied', applied_by = auth.uid(), applied_at = now(), applied_via = p_via,
           decision_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), decision_note)
     where id = p_id;
  else
    update public.seo_approvals
       set status = 'rolled_back', rolled_back_by = auth.uid(), rolled_back_at = now(),
           rollback_note = nullif(trim(coalesce(p_note, '')), '')
     where id = p_id;
  end if;
end $$;

revoke all on function public.seo_create_organization(text, text) from public;
revoke all on function public.seo_add_member(uuid, text, text, text) from public;
revoke all on function public.seo_update_member(uuid, text, text) from public;
revoke all on function public.seo_set_website_access(uuid, uuid, boolean) from public;
revoke all on function public.seo_decide_approval(uuid, text, text) from public;
revoke all on function public.seo_mark_approval(uuid, text, text, text) from public;
grant execute on function public.seo_create_organization(text, text) to authenticated;
grant execute on function public.seo_add_member(uuid, text, text, text) to authenticated;
grant execute on function public.seo_update_member(uuid, text, text) to authenticated;
grant execute on function public.seo_set_website_access(uuid, uuid, boolean) to authenticated;
grant execute on function public.seo_decide_approval(uuid, text, text) to authenticated;
grant execute on function public.seo_mark_approval(uuid, text, text, text) to authenticated;

/* ------------------------------------------------------------------ */
/* Row Level Security                                                 */
/* ------------------------------------------------------------------ */

do $$
declare t text;
begin
  foreach t in array array['seo_organizations', 'seo_members', 'seo_websites', 'seo_website_access', 'seo_website_settings',
                           'seo_integrations', 'seo_credentials', 'seo_audits', 'seo_pages', 'seo_issues',
                           'seo_performance_snapshots', 'seo_keywords', 'seo_keyword_rankings', 'seo_competitors', 'seo_competitor_keywords', 'seo_tasks',
                           'seo_content', 'seo_backlinks', 'seo_link_opportunities', 'seo_locations', 'seo_citations', 'seo_gsc_snapshots', 'seo_ga_snapshots', 'seo_provider_snapshots', 'seo_security_audits',
                           'seo_security_alerts', 'seo_automation_runs', 'seo_approvals', 'seo_strategies', 'seo_reports',
                           'seo_notifications', 'seo_chat_messages', 'seo_activity_log']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Credentials: no policies; also no table privileges for browser roles.
revoke all on public.seo_credentials from anon, authenticated;
revoke all on public.seo_activity_log from anon;
revoke insert, update, delete on public.seo_activity_log from authenticated;

-- Organizations and members
create policy "members read org" on public.seo_organizations for select to authenticated
  using (public.seo_org_role_raw(id) is not null or public.is_admin());
create policy "owner renames org" on public.seo_organizations for update to authenticated
  using (public.seo_org_role(id) = 'owner') with check (public.seo_org_role(id) = 'owner');
create policy "members read members" on public.seo_members for select to authenticated
  using (public.seo_org_role(org_id) is not null or user_id = auth.uid() or public.is_admin());
create policy "members read access" on public.seo_website_access for select to authenticated
  using (public.seo_org_role(org_id) is not null);

-- Websites
create policy "read websites" on public.seo_websites for select to authenticated
  using (public.seo_site_role(id) is not null
         or public.seo_org_role(org_id) = 'owner'
         or (created_by = auth.uid() and public.seo_org_role(org_id) is not null)
         or public.is_admin());
create policy "owner or manager adds website" on public.seo_websites for insert to authenticated
  with check (public.seo_org_role(org_id) in ('owner', 'seo_manager'));
create policy "manager edits website" on public.seo_websites for update to authenticated
  using (public.seo_can(id, 'manage')) with check (public.seo_can(id, 'manage'));
create policy "owner deletes website" on public.seo_websites for delete to authenticated
  using (public.seo_org_role(org_id) = 'owner');

create policy "read settings" on public.seo_website_settings for select to authenticated
  using (public.seo_can(website_id, 'view'));
create policy "manager edits settings" on public.seo_website_settings for update to authenticated
  using (public.seo_can(website_id, 'manage')) with check (public.seo_can(website_id, 'manage'));

-- Read-only data written by the server (audits, Google snapshots, automation).
do $$
declare t text;
begin
  foreach t in array array['seo_integrations', 'seo_audits', 'seo_pages', 'seo_issues', 'seo_performance_snapshots',
                           'seo_keyword_rankings', 'seo_gsc_snapshots', 'seo_ga_snapshots', 'seo_provider_snapshots', 'seo_automation_runs',
                           'seo_strategies', 'seo_approvals', 'seo_content', 'seo_keywords', 'seo_competitors', 'seo_competitor_keywords', 'seo_tasks', 'seo_backlinks', 'seo_link_opportunities', 'seo_locations', 'seo_citations']
  loop
    execute format('create policy "view %s" on public.%I for select to authenticated using (public.seo_can(website_id, ''view''))', t, t);
  end loop;
end $$;

create policy "assignee updates own task" on public.seo_tasks for update to authenticated
  using (assignee_id = auth.uid() and public.seo_can(website_id, 'view'))
  with check (assignee_id = auth.uid() and public.seo_can(website_id, 'view'));

create policy "analyst updates issue status" on public.seo_issues for update to authenticated
  using (public.seo_can(website_id, 'analyst')) with check (public.seo_can(website_id, 'analyst'));

-- Keywords, competitors, backlinks: analysts write
do $$
declare t text;
begin
  foreach t in array array['seo_keywords', 'seo_competitors', 'seo_competitor_keywords', 'seo_tasks', 'seo_backlinks', 'seo_link_opportunities', 'seo_locations', 'seo_citations']
  loop
    execute format('create policy "analyst insert %s" on public.%I for insert to authenticated with check (public.seo_can(website_id, ''analyst''))', t, t);
    execute format('create policy "analyst update %s" on public.%I for update to authenticated using (public.seo_can(website_id, ''analyst'')) with check (public.seo_can(website_id, ''analyst''))', t, t);
    execute format('create policy "analyst delete %s" on public.%I for delete to authenticated using (public.seo_can(website_id, ''analyst''))', t, t);
  end loop;
end $$;

-- Content drafts: content editors and up
create policy "content insert" on public.seo_content for insert to authenticated
  with check (public.seo_can(website_id, 'content'));
create policy "content update" on public.seo_content for update to authenticated
  using (public.seo_can(website_id, 'content')) with check (public.seo_can(website_id, 'content') and (status <> 'published' or public.seo_can(website_id, 'manage')));
create policy "content delete" on public.seo_content for delete to authenticated
  using (public.seo_can(website_id, 'manage'));

-- Approval requests: content roles can request; decisions only via RPC.
create policy "request approval" on public.seo_approvals for insert to authenticated
  with check (public.seo_can(website_id, 'content'));

-- Security: analysts read; managers change alert status. Content editors and clients see nothing.
create policy "analyst reads security audits" on public.seo_security_audits for select to authenticated
  using (public.seo_can(website_id, 'analyst'));
create policy "analyst reads security alerts" on public.seo_security_alerts for select to authenticated
  using (public.seo_can(website_id, 'analyst'));
create policy "manager updates security alerts" on public.seo_security_alerts for update to authenticated
  using (public.seo_can(website_id, 'manage')) with check (public.seo_can(website_id, 'manage'));

-- Reports: data roles read all; clients read only reports shared with clients.
create policy "read reports" on public.seo_reports for select to authenticated
  using (public.seo_can(website_id, 'view') or (public.seo_site_role(website_id) = 'client' and shared_with_client));
create policy "manager shares reports" on public.seo_reports for update to authenticated
  using (public.seo_can(website_id, 'manage')) with check (public.seo_can(website_id, 'manage'));

-- Notifications: org-level ones for owners; website ones for data roles.
create policy "read notifications" on public.seo_notifications for select to authenticated
  using (case when website_id is null then public.seo_org_role(org_id) = 'owner' else public.seo_can(website_id, 'view') end);
revoke update on public.seo_notifications from authenticated;
grant update (read_at) on public.seo_notifications to authenticated;
create policy "mark notifications read" on public.seo_notifications for update to authenticated
  using (case when website_id is null then public.seo_org_role(org_id) = 'owner' else public.seo_can(website_id, 'view') end)
  with check (case when website_id is null then public.seo_org_role(org_id) = 'owner' else public.seo_can(website_id, 'view') end);

-- Chat: private to each user, per website.
create policy "own chat read" on public.seo_chat_messages for select to authenticated
  using (user_id = auth.uid() and public.seo_can(website_id, 'view'));
create policy "own chat insert" on public.seo_chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.seo_can(website_id, 'view'));

-- Activity log: owners read the whole organization, managers their websites.
create policy "read activity" on public.seo_activity_log for select to authenticated
  using (public.seo_org_role(org_id) = 'owner' or (website_id is not null and public.seo_can(website_id, 'manage')));
