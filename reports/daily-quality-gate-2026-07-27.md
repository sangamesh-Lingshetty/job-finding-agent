# Daily Quality Gate Report - 2026-07-27

Target: Software Engineer, 0-4 years, India / Remote

Snapshot note: this is the last valid network-backed snapshot captured before a later sandboxed rerun returned false `fetch failed` results across most ATS sources. Do not treat the all-zero sandbox rerun as product truth.

## Gate Counts

- Companies scanned: 62
- Fetch errors/timeouts: 42
- Direct jobs scanned: 347
- Radar candidate jobs: 204
- India passed: 201
- Freshness passed: 158
- India + freshness passed: 62
- 0-4 profile passed: 6
- Rejected senior/noisy: 56
- Low score rejected: 0
- Final visible preview jobs: 4
- Primary fresh visible jobs: 1
- Older backup visible jobs: 3
- Apply Today lane: 0
- Strong Match lane: 1
- Explore Older lane: 3
- Verified Backup lane: 0

## Final Visible Jobs

1. SDE II - Backend - Netomi (Strong Match, 100/100, india_remote_verified, 0-4 fit)
2. Associate Engineer Software - Vertiv Group (Explore Older, 100/100, india_onsite_verified, 0-4 fit)
3. Software Engineer, Apps - Headout (Explore Older, 100/100, india_onsite_verified, 0-4 fit)
4. Software Engineering Intern - Scrut Automation (Explore Older, 98/100, india_onsite_verified, 0-4 fit)

## Top Supplying Companies

1. Vertiv Group (oracle_cloud) - profile=2, india=21, fresh=29, direct=78
2. Netomi (lever) - profile=1, india=23, fresh=7, direct=28
3. Scrut Automation (keka) - profile=1, india=8, fresh=5, direct=8
4. Ontic (ashby) - profile=1, india=5, fresh=4, direct=10
5. Headout (greenhouse) - profile=1, india=7, fresh=1, direct=7

## Rejection Breakdown

- role: 51
- level: 4
- blocked: 1

## Repair Queue

- Last valid snapshot had 42 source timeouts/errors.
- A later sandbox-only rerun produced 56 `fetch failed` rows and 0 direct jobs, which is not a valid supply signal.
- Network-approved rerun was blocked by the environment usage limit.
- The report generator now includes an explicit Repair Queue section for the next real network-enabled run.

Next repair move:

1. Rerun `npm run quality:daily` with network access.
2. Use the generated Repair Queue to separate slow but healthy feeds from broken slugs.
3. Repair existing approved sources before adding more companies.

## Registry Gap

- Total registry companies: 148
- Approved fetchable companies: 62
- Gap to 500 approved fetchable companies: 438

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.
