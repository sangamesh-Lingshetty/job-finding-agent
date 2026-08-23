# Fresh Job Signal Engine

Generated: 2026-08-23T10:24:10.345Z
Status: ok

## Rule

Agent supply engine, not a job board. Discovery APIs/search are fuel only; official source verification, diff freshness, and existing NextOffer gates decide what can later become user-visible.

## Stages

| Stage | Status | Duration |
| --- | --- | ---: |
| wide_open_web_radar | ok | 34s |
| jobspipe_probe_optional | skipped: FRESH_SIGNAL_RUN_JOBSPIPE is not enabled | 0s |
| supply_memory_ingest | ok | 0s |
| supply_memory_diff_crawl | ok | 32s |

## Web Radar

- Queries run: 12
- Raw results: 60
- Official ATS leads: 12
- Company career leads: 0
- Promote candidates: 4

## Supply Memory

- Companies remembered: 425
- Hiring surfaces remembered: 290
- Verified surfaces: 129
- Candidate surfaces: 121
- Raw job signals remembered: 257
- New signals this ingest: 36

## Diff Freshness

- Surfaces checked: 15
- Jobs fetched: 2310
- New fingerprints: 2310
- India-valid jobs: 200
- 0-4 profile-fit jobs: 12
- Strong matches: 2
- Remote strong matches: 0

## Next Move

- If strong matches are low, widen Tavily query budget before adding random company lists.
- If raw signals are high but strong matches are low, work official-source resolution and reject memory instead of re-searching the same leads.
- If remote strong matches appear, promote only the producing surfaces after reviewing `reports/fresh-diff-latest.md`.
