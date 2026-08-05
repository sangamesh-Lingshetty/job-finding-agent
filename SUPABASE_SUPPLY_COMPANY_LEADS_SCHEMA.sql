create table if not exists public.supply_company_leads (
  company_key text primary key,
  company text not null,
  decision text not null,
  priority_score integer not null default 0,
  sources jsonb not null default '[]'::jsonb,
  roles jsonb not null default '[]'::jsonb,
  remote_fresh_strong_jobs integer not null default 0,
  fresh_strong_jobs integer not null default 0,
  strong_jobs integer not null default 0,
  known_radar jsonb,
  sample_jobs jsonb not null default '[]'::jsonb,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists supply_company_leads_decision_idx
  on public.supply_company_leads (decision);

create index if not exists supply_company_leads_priority_idx
  on public.supply_company_leads (priority_score desc);

create index if not exists supply_company_leads_last_seen_idx
  on public.supply_company_leads (last_seen_at desc);
