# Remote-First Daily Process

Generated: 2026-08-10T18:53:15.354Z
Status: ok

## Rule

This process is for trusted shortlist supply, not a job board. Verified platforms and future search APIs are discovery only. A source becomes trusted supply only after official careers/ATS proof and existing gates pass.

## Flow

1. Measure current quality first.
2. Resolve verified winners into official-source candidates.
3. Warm direct ProductCompanyRadar cache with slow-safe chunk size 5.
4. Measure role release readiness from cache.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| quality_daily_first | ok | 389s | yes |
| source_fresh_direct_resolver | ok | 228s | no |
| cache_warm_direct_radar | ok | 427s | yes |
| release_roles_exact | ok | 275s | no |

## Daily Quality

- Companies scanned: 81
- Fetch errors/timeouts: 0
- Direct jobs scanned: 2732
- India + freshness passed: 312
- 0-4 profile passed: 29
- Final visible preview jobs: 5
- Newly found preview jobs: 0
- Direct ATS target jobs: 5
- Daily sendable jobs: 5
- Preview work modes: remote=0, hybrid=0, onsite=5
- Delivery work modes: remote=0, hybrid=0, onsite=5

## Resolver

- Verified web company leads: 1
- Verify-now company leads: 1
- Platform company leads: 40
- Platform resolve official next: 1
- Remote fresh strong platform leads: 2
- Scout-now rows: 0

## Radar Warm

- Planned companies: 81/81
- Chunk size: 5
- Chunks completed/failed: 17/0
- Raw jobs: 1555
- Unique jobs: 1360
- Strict unique jobs: 1085
- Saved jobs: 1085

## Next Move

- If remote is low, do not loosen gates.
- Work the resolver/backtrace queue for real Remote India/global-India official source conversions.
- Promote only sources that answer: which exact fresh official job did this source produce?
