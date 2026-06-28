-- NextOffer landing-page feedback schema.
-- Run this once in Supabase SQL editor before enabling the feedback widget.

create table if not exists landing_feedback (
  id uuid primary key default gen_random_uuid(),
  rating integer check (rating between 1 and 4),
  message text not null default '',
  page text not null default 'landing',
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists landing_feedback_created_at_idx
  on landing_feedback (created_at desc);

create index if not exists landing_feedback_rating_idx
  on landing_feedback (rating);
