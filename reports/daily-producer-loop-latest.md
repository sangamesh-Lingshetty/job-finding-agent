# Daily Producer Loop

Generated: 2026-09-05T08:24:35.407Z
Status: ok
Mode: summary_only
Decision: mission_below_target_run_role_first_discovery

## Rule

Production is protected. This command does not send Telegram and forces job-cache writes off. Supabase is dry-run unless DAILY_PRODUCER_LOOP_WRITE_DB=1 is set.

## Mission Target

- Strict mission target: 4/day
- Strict mission jobs: 0
- Remote strong jobs: 5
- Verified early-career jobs: 0
- Open-level backup jobs: 5
- Mission yield per 100 surfaces: 0
- Bottlenecks: new_remote_mission_supply, experience_proof_risk, already_sent_replacement_gap
- Mission miss reasons: INDIA_NOT_VERIFIED:3, OPEN_LEVEL_ONLY:2

## Daily Supply Actions

- Wide official safe-growth crawl: skip
- Role-first exact-title discovery: skip
- Manual official-source classification: skip
- Supply memory ingest: skip
- Verified expansion refresh: skip
- Official source backtrace resolver: skip
- Queue verification crawl: skip
- Supabase control-plane mirror: skip
- Producer growth report: skip

## Latest Results

- Safe-growth decision: near_target_need_freshness_or_experience_proof
- Safe-growth surfaces/jobs/remote strong: 180/5704/5
- Role-first backtrace candidates/companies: 6/25
- Platform resolved official rows: 0
- Verification added companies/surfaces: 0/0
- Verification remote strong/cache saved: 1/0
- Supply memory companies/surfaces/raw signals: 628/405/487
- Supabase dry-run surfaces/producer scores: 405/405
- Producer growth Tier A/B/C: 2/271/132
- Useful Remote/Hybrid fresh 7d jobs: 8

## Stage Status

| Stage | Status | Duration |
| --- | --- | ---: |
| none | planned only | 0s |

## Exact Role-First Queries

- site:jobs.ashbyhq.com "Remote India" "Software Engineer I"
- site:jobs.ashbyhq.com "Remote India" "Associate Software Engineer"
- site:jobs.ashbyhq.com "Remote India" "SDE I"
- site:job-boards.greenhouse.io "Remote India" "Software Engineer I"
- site:jobs.lever.co "Remote India" "Associate Software Engineer"
- site:jobs.lever.co "India" "SDE I" "Remote"
- site:wellfound.com/jobs "India" "Remote" "Software Engineer I"
- site:cutshort.io/job "Remote" "Backend" "1-3 years"
- site:ycombinator.com/companies/*/jobs "Remote" "India" "Software Engineer"
- site:jobs.ashbyhq.com "Hybrid India" "Software Engineer I"
- site:job-boards.greenhouse.io "Bangalore" "Hybrid" "Associate Software Engineer"
- site:jobs.lever.co "Hyderabad" "Hybrid" "SDE I"
- site:myworkdayjobs.com "India" "Hybrid" "Software Engineer I"
- site:jobs.smartrecruiters.com "Pune" "Hybrid" "Associate Software Engineer"

## Next Move

- Below target: keep discovery bounded, backtrace only official sources, and promote only producers that pass strict mission proof.
- Do not count open-level backup as strict early-career proof.
- Do not enable Supabase writes until the schema exists and dry-run payload counts look correct.

## Reports

- reports\daily-producer-loop-latest.md
- reports\quality-producer-safe-growth-latest.md
- reports\quality-producer-proof-latest.md
- reports\mission-role-first-intake-latest.md
- reports\platform-source-resolver-latest.md
- reports\supply-control-plane-sync-latest.md

