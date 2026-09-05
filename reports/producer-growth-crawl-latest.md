# Producer Growth Crawl

Generated: 2026-09-05T10:21:37.700Z
Status: ok

## Rule

Report-only crawl of Tier A plus top Tier B acceleration targets. It does not send Telegram and forces job-cache writes off.

## Target Set

- Tier A + Tier B acceleration targets selected: 41
- Tier B limit: 30

## Diff Result

- Surfaces selected/checked/ok/failed/timed out: 41/41/39/2/1
- Jobs fetched: 4970
- New fingerprints: 0
- Fresh <=7d jobs: 2732
- Fresh <=48h jobs: 83
- India-valid jobs: 725
- Software-family jobs: 3098
- Strong matches: 18
- Remote strong matches: 4
- Verified early-career jobs: 0
- Open-level backup jobs: 4
- Strict mission jobs: 0
- Cache saved: 0

## Stage Status

- Build producer targets: ok
- Crawl acceleration targets: ok
- Refresh producer report: ok

## Next Move

- Run this once per day for 3 days, then compare useful producer count and Tier A count.
- Promote only surfaces that repeatedly produce useful Remote/Hybrid India engineering jobs.
- Keep cache writes disabled until the production promise is explicitly changed.

