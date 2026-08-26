# Fresh Job Signal Engine

Generated: 2026-08-25T18:01:01.286Z
Status: ok

## Rule

Agent supply engine, not a job board. Discovery APIs/search are fuel only; official source verification, diff freshness, and existing NextOffer gates decide what can later become user-visible.

## Stages

| Stage | Status | Duration |
| --- | --- | ---: |
| wide_open_web_radar | ok | 0s |
| jobspipe_probe_optional | skipped: FRESH_SIGNAL_RUN_JOBSPIPE is not enabled | 0s |
| supply_memory_ingest | ok | 1s |
| mission_queue_verification_batch | ok | 13s |
| mission_memory_verification_batch | ok | 11s |
| mission_producer_watchlist | ok | 2s |
| supply_memory_diff_crawl | ok | 25s |

## Web Radar

- Queries run: 12
- Raw results: 0
- Official ATS leads: 0
- Company career leads: 0
- Promote candidates: 0

## Supply Memory

- Companies remembered: 507
- Hiring surfaces remembered: 382
- Verified surfaces: 240
- Candidate surfaces: 132
- Checked/never-checked surfaces: 322/60
- Surface tiers A/B/C: 219/31/132
- Producing surfaces: 194
- Raw job signals remembered: 257
- New signals this ingest: 0

## Mission Verification

- Queue batch selected/new surfaces: 14/0
- Queue mission score avg/max: 122/170
- Queue diff fetched/strong/remote/cache: 493/1/1/1
- Memory batch selected/already remembered: 20/20
- Memory mission score avg/max: 96/165
- Memory diff fetched/strong/remote/cache: 202/0/0/0

## Mission Producer Watchlist

- Official crawlable surfaces: 382
- Watchlist rows: 80
- Strict producer rows: 16
- Strict producer targets: 16
- Mission producers score>=50: 29
- Remote strong producers: 9
- Mission strong producers: 0

## Diff Freshness

- Surfaces checked: 60
- Selected tiers A/B/C: 0/0/60
- Selected never checked: 60
- Selected known producers: 0
- Selected mission producers: 0
- Jobs fetched: 64
- New fingerprints: 64
- India-valid jobs: 14
- 0-4 profile-fit jobs: 0
- Strong matches: 0
- Remote strong matches: 0
- Remote early-career jobs: 0
- Mission Remote India/global India jobs: 0
- Explicit experience-fit jobs: 4
- Fresh <=48h mission jobs: 0
- Cache-write eligible jobs: 0
- Cache jobs saved: 0
- Cache write skipped: no
- Cache skip reason: none

## Next Move

- If strong matches are low, widen Tavily query budget before adding random company lists.
- If raw signals are high but strong matches are low, work official-source resolution and reject memory instead of re-searching the same leads.
- If remote strong matches appear, promote only the producing surfaces after reviewing `reports/fresh-diff-latest.md`.
- Diff cache writes are intentionally strong-match-only for the configured target lane; broad fresh India rows stay as memory, not product cache.
