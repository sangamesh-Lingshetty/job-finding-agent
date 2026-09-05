-- NextOffer supply control plane schema.
-- Apply this in Supabase before enabling SUPPLY_CONTROL_PLANE_SYNC_WRITE=1.
-- These tables turn the current JSON/report supply memory into an auditable DB layer.

create extension if not exists pgcrypto;

create table if not exists supply_companies (
  id uuid primary key default gen_random_uuid(),
  company_key text not null unique,
  memory_company_id text unique,
  name text not null,
  canonical_domain text,
  aliases text[] not null default '{}',
  status text not null default 'candidate',
  source_types text[] not null default '{}',
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  last_checked_at timestamptz,
  last_new_job_at timestamptz,
  check_count integer not null default 0,
  fail_reason text,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists supply_hiring_surfaces (
  id uuid primary key default gen_random_uuid(),
  surface_key text not null unique,
  memory_surface_id text unique,
  company_id uuid references supply_companies(id) on delete set null,
  company_key text,
  company_name text not null,
  ats_type text not null,
  ats_slug text,
  url text not null,
  normalized_url text,
  status text not null default 'candidate',
  registry_status text,
  priority integer not null default 3,
  source_types text[] not null default '{}',
  remote_policy text,
  india_hiring text,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  last_checked_at timestamptz,
  last_new_job_at timestamptz,
  last_qualified_job_at timestamptz,
  last_mission_job_at timestamptz,
  check_count integer not null default 0,
  fail_reason text,
  last_job_count integer not null default 0,
  last_strong_match_count integer not null default 0,
  last_remote_strong_match_count integer not null default 0,
  last_cache_eligible_count integer not null default 0,
  last_remote_early_career_job_count integer not null default 0,
  last_mission_remote_india_job_count integer not null default 0,
  last_explicit_experience_fit_job_count integer not null default 0,
  last_fresh_48h_mission_job_count integer not null default 0,
  last_mission_strong_match_count integer not null default 0,
  jobs_seen_30d integer not null default 0,
  qualified_jobs_30d integer not null default 0,
  remote_india_jobs_30d integer not null default 0,
  new_jobs_30d integer not null default 0,
  remote_early_career_jobs_30d integer not null default 0,
  mission_remote_india_jobs_30d integer not null default 0,
  explicit_experience_fit_jobs_30d integer not null default 0,
  fresh_48h_mission_jobs_30d integer not null default 0,
  mission_strong_matches_30d integer not null default 0,
  producer_score integer not null default 0,
  mission_producer_score integer not null default 0,
  tier text not null default 'C',
  mission_tier text not null default 'C',
  consecutive_empty_checks integer not null default 0,
  consecutive_mission_empty_checks integer not null default 0,
  recent_crawls jsonb not null default '[]'::jsonb,
  proof jsonb not null default '{}'::jsonb,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists supply_crawl_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique,
  surface_id uuid references supply_hiring_surfaces(id) on delete set null,
  surface_key text,
  run_type text not null default 'diff_crawl',
  status text not null default 'ok',
  started_at timestamptz,
  finished_at timestamptz,
  selected_tier text,
  selected_mission_tier text,
  mission_first boolean not null default false,
  surfaces_checked integer not null default 0,
  jobs_fetched integer not null default 0,
  new_jobs integer not null default 0,
  strong_matches integer not null default 0,
  remote_strong_matches integer not null default 0,
  mission_strong_matches integer not null default 0,
  cache_jobs_saved integer not null default 0,
  error text,
  config jsonb not null default '{}'::jsonb,
  counts jsonb not null default '{}'::jsonb,
  report_paths jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists supply_job_fingerprints (
  id uuid primary key default gen_random_uuid(),
  fingerprint_key text not null unique,
  fingerprint_basis text,
  surface_id uuid references supply_hiring_surfaces(id) on delete set null,
  surface_key text,
  company text,
  title text,
  location text,
  url text not null,
  source text,
  posted_at timestamptz,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  last_run_key text,
  status text not null default 'active',
  times_seen integer not null default 1,
  last_verdict jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists supply_discovered_jobs (
  id uuid primary key default gen_random_uuid(),
  discovered_job_key text not null unique,
  fingerprint_key text,
  surface_key text,
  company text,
  title text,
  location text,
  url text not null,
  source text,
  source_url text,
  source_query text,
  platform text,
  ats_type text,
  ats_slug text,
  posted_at timestamptz,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  discovery_status text not null default 'discovered',
  resolution_status text not null default 'needs_resolution',
  india_status text,
  remote_scope text,
  role_type text,
  level text,
  experience_min numeric,
  experience_max numeric,
  score numeric,
  rejection_reason text,
  verdict jsonb not null default '{}'::jsonb,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists supply_job_verdicts (
  id uuid primary key default gen_random_uuid(),
  verdict_key text not null unique,
  discovered_job_key text,
  fingerprint_key text,
  surface_key text,
  stage text not null,
  passed boolean not null default false,
  status text not null default 'rejected',
  score numeric,
  lane text,
  rejection_reason text,
  evidence jsonb not null default '{}'::jsonb,
  evaluated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists supply_funnel_daily (
  id uuid primary key default gen_random_uuid(),
  funnel_date date not null,
  role text not null default 'all',
  experience_level text not null default 'all',
  source text not null default 'all',
  discovered_jobs integer not null default 0,
  engineering_jobs integer not null default 0,
  india_possible_jobs integer not null default 0,
  official_source_resolved_jobs integer not null default 0,
  fresh_jobs integer not null default 0,
  experience_fit_jobs integer not null default 0,
  strong_matches integer not null default 0,
  delivered_jobs integer not null default 0,
  rejected_location integer not null default 0,
  rejected_freshness integer not null default 0,
  rejected_role integer not null default 0,
  rejected_experience integer not null default 0,
  rejected_noise integer not null default 0,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(funnel_date, role, experience_level, source)
);

create table if not exists supply_producer_scores (
  id uuid primary key default gen_random_uuid(),
  surface_id uuid references supply_hiring_surfaces(id) on delete cascade,
  surface_key text not null,
  score_date date not null default current_date,
  producer_score integer not null default 0,
  mission_producer_score integer not null default 0,
  tier text not null default 'C',
  mission_tier text not null default 'C',
  jobs_seen_30d integer not null default 0,
  qualified_jobs_30d integer not null default 0,
  remote_india_jobs_30d integer not null default 0,
  new_jobs_30d integer not null default 0,
  mission_remote_india_jobs_30d integer not null default 0,
  explicit_experience_fit_jobs_30d integer not null default 0,
  fresh_48h_mission_jobs_30d integer not null default 0,
  mission_strong_matches_30d integer not null default 0,
  last_checked_at timestamptz,
  last_mission_job_at timestamptz,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(surface_key, score_date)
);

create table if not exists supply_mission_proof_daily (
  proof_date date primary key,
  status text not null default 'blocked',
  target_new_today integer not null default 4,
  mission_new_today integer not null default 0,
  mission_strong_matches integer not null default 0,
  remote_first_strong_matches integer not null default 0,
  explicit_experience_fit_jobs integer not null default 0,
  fresh_48h_mission_jobs integer not null default 0,
  source_surfaces_checked integer not null default 0,
  source_age_hours numeric,
  delivery_sendable_now integer not null default 0,
  already_sent_rejects integer not null default 0,
  pass_streak integer not null default 0,
  bottlenecks text[] not null default '{}',
  source_run_at timestamptz,
  report_path text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists supply_source_resolution_queue (
  id uuid primary key default gen_random_uuid(),
  queue_key text not null unique,
  lead_company text not null,
  lead_domain text,
  lead_url text,
  lead_source text,
  platform text,
  role_title text,
  location_hint text,
  status text not null default 'candidate',
  action text not null default 'resolve_official_source',
  priority_score integer not null default 0,
  mission_score integer not null default 0,
  resolved_surface_id uuid references supply_hiring_surfaces(id) on delete set null,
  resolved_surface_key text,
  reject_reason text,
  evidence jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  next_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists job_cache add column if not exists surface_key text;
alter table if exists job_cache add column if not exists fingerprint_key text;
alter table if exists job_cache add column if not exists supply_verdict jsonb not null default '{}'::jsonb;

create index if not exists idx_supply_companies_status on supply_companies(status);
create index if not exists idx_supply_companies_domain on supply_companies(canonical_domain);

create index if not exists idx_supply_surfaces_company_key on supply_hiring_surfaces(company_key);
create index if not exists idx_supply_surfaces_status on supply_hiring_surfaces(status);
create index if not exists idx_supply_surfaces_tier on supply_hiring_surfaces(tier, mission_tier);
create index if not exists idx_supply_surfaces_scores on supply_hiring_surfaces(producer_score desc, mission_producer_score desc);
create index if not exists idx_supply_surfaces_due on supply_hiring_surfaces(last_checked_at, tier, mission_tier);

create index if not exists idx_supply_crawl_runs_surface on supply_crawl_runs(surface_key, started_at desc);
create index if not exists idx_supply_crawl_runs_started on supply_crawl_runs(started_at desc);

create index if not exists idx_supply_fingerprints_surface on supply_job_fingerprints(surface_key, last_seen_at desc);
create index if not exists idx_supply_fingerprints_status on supply_job_fingerprints(status, last_seen_at desc);
create index if not exists idx_supply_fingerprints_url on supply_job_fingerprints(url);

create index if not exists idx_supply_discovered_jobs_seen on supply_discovered_jobs(first_seen_at desc, last_seen_at desc);
create index if not exists idx_supply_discovered_jobs_source on supply_discovered_jobs(source, first_seen_at desc);
create index if not exists idx_supply_discovered_jobs_resolution on supply_discovered_jobs(resolution_status, first_seen_at desc);
create index if not exists idx_supply_discovered_jobs_rejection on supply_discovered_jobs(rejection_reason);

create index if not exists idx_supply_job_verdicts_job on supply_job_verdicts(discovered_job_key, evaluated_at desc);
create index if not exists idx_supply_job_verdicts_stage on supply_job_verdicts(stage, status, evaluated_at desc);

create index if not exists idx_supply_funnel_daily_date on supply_funnel_daily(funnel_date desc);

create index if not exists idx_supply_scores_date on supply_producer_scores(score_date desc);
create index if not exists idx_supply_scores_mission on supply_producer_scores(mission_producer_score desc);

create index if not exists idx_supply_resolution_status on supply_source_resolution_queue(status, priority_score desc);
create index if not exists idx_supply_resolution_company on supply_source_resolution_queue(lead_company);

create index if not exists idx_job_cache_surface_key on job_cache(surface_key);
create index if not exists idx_job_cache_fingerprint_key on job_cache(fingerprint_key);

create or replace function set_supply_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_supply_companies_updated_at on supply_companies;
create trigger trg_supply_companies_updated_at
before update on supply_companies
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_hiring_surfaces_updated_at on supply_hiring_surfaces;
create trigger trg_supply_hiring_surfaces_updated_at
before update on supply_hiring_surfaces
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_job_fingerprints_updated_at on supply_job_fingerprints;
create trigger trg_supply_job_fingerprints_updated_at
before update on supply_job_fingerprints
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_discovered_jobs_updated_at on supply_discovered_jobs;
create trigger trg_supply_discovered_jobs_updated_at
before update on supply_discovered_jobs
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_funnel_daily_updated_at on supply_funnel_daily;
create trigger trg_supply_funnel_daily_updated_at
before update on supply_funnel_daily
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_mission_proof_daily_updated_at on supply_mission_proof_daily;
create trigger trg_supply_mission_proof_daily_updated_at
before update on supply_mission_proof_daily
for each row execute function set_supply_updated_at();

drop trigger if exists trg_supply_source_resolution_queue_updated_at on supply_source_resolution_queue;
create trigger trg_supply_source_resolution_queue_updated_at
before update on supply_source_resolution_queue
for each row execute function set_supply_updated_at();

create or replace view supply_live_surfaces as
select *
from supply_hiring_surfaces
where status in ('verified', 'approved')
  and ats_type not in ('unknown', 'platform')
  and coalesce(fail_reason, '') not in ('staffing_style_source', 'removed_for_mvp');

create or replace view supply_mission_producers as
select *
from supply_live_surfaces
where mission_producer_score >= 50
   or mission_remote_india_jobs_30d > 0
   or fresh_48h_mission_jobs_30d > 0
   or mission_strong_matches_30d > 0;

create or replace view supply_job_loss_funnel as
select
  coalesce(source, 'unknown') as source,
  count(*) as discovered_jobs,
  count(*) filter (where resolution_status in ('resolved_official_source', 'verified_official_source')) as official_resolved_jobs,
  count(*) filter (where coalesce((verdict->>'radarCandidate')::boolean, false)) as engineering_candidate_jobs,
  count(*) filter (where coalesce((verdict->>'indiaValid')::boolean, false)) as india_valid_jobs,
  count(*) filter (where coalesce((verdict->>'postedFresh')::boolean, false) or coalesce((verdict->>'firstSeenFresh')::boolean, false)) as fresh_jobs,
  count(*) filter (where coalesce((verdict->>'profileFit')::boolean, false)) as profile_fit_jobs,
  count(*) filter (where coalesce((verdict->>'strongMatch')::boolean, false)) as strong_matches,
  count(*) filter (where coalesce(rejection_reason, '') <> '') as rejected_jobs
from supply_discovered_jobs
group by coalesce(source, 'unknown');

comment on table supply_companies is
  'Canonical company entities migrated from data/supply-memory/state.json.';
comment on table supply_hiring_surfaces is
  'Official careers/ATS surfaces. This is the future source registry.';
comment on table supply_source_resolution_queue is
  'Platform/company leads that must be resolved to official sources before any delivery use.';
comment on table supply_discovered_jobs is
  'Job-first discovery funnel rows. Stores discovered/raw/fingerprinted jobs and their latest stage verdict.';
comment on table supply_job_verdicts is
  'Append-style gate decisions for discovered jobs so loss points are inspectable.';
comment on table supply_funnel_daily is
  'Daily funnel snapshots: discovered -> official -> fresh -> India -> experience -> strong -> delivered.';
comment on view supply_mission_producers is
  'Remote India/global-India early-career producer view. Use this before broad crawling.';
comment on view supply_job_loss_funnel is
  'Source-level funnel view showing where discovered jobs are lost.';
