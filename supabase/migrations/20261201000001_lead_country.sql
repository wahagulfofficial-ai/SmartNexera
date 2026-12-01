-- Country of the lead (GCC coverage)
alter table public.leads add column if not exists country text check (char_length(country) <= 60);
create index if not exists leads_country_idx on public.leads (country);
