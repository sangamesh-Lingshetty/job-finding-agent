-- NextOffer fresh recruiter shortlist schema upgrade.
-- Run this once in Supabase SQL editor before deploying the updated agent.

alter table if exists users
  add column if not exists experience_level text not null default '0-2 years';

alter table if exists job_cache
  add column if not exists first_seen timestamptz,
  add column if not exists last_seen timestamptz,
  add column if not exists status text not null default 'active',
  add column if not exists role text,
  add column if not exists level text,
  add column if not exists skills text[] not null default '{}',
  add column if not exists remote_scope text,
  add column if not exists confidence numeric,
  add column if not exists classification_version integer not null default 1;

update job_cache
set
  first_seen = coalesce(first_seen, cached_at, now()),
  last_seen = coalesce(last_seen, cached_at, now()),
  status = coalesce(status, 'active')
where first_seen is null
   or last_seen is null
   or status is null;

create index if not exists job_cache_active_last_seen_idx
  on job_cache (status, last_seen desc);

create index if not exists job_cache_first_seen_idx
  on job_cache (first_seen desc);

create index if not exists job_cache_role_idx
  on job_cache (role);

create index if not exists sent_jobs_user_job_idx
  on sent_jobs (user_id, job_id);

create index if not exists sent_jobs_user_sent_at_idx
  on sent_jobs (user_id, sent_at desc);
