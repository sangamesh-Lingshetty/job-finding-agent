# Quality Producer Safe Growth Run

Generated: 2026-09-04T17:54:53.133Z
Status: ok
Decision: near_target_need_freshness_or_experience_proof

## Rule

Local-only growth run for stronger Remote India supply. It forces cache writes off, does not send Telegram, and does not promote random companies.

## Targets

- Crawl targets selected: 180
- Verification targets selected: 40
- Crawl limit: 180
- Verification limit: 40
- Discovery refresh: no

## Results

- Producer diff surfaces requested/checked/succeeded/timed out: 180/180/162/4
- Producer diff jobs fetched: 5704
- Producer diff strong/remote strong: 31/5
- Producer diff cache saved: 0
- Verification selected/new remembered: 40/0
- Verification diff jobs fetched: 3498
- Verification diff strong/remote strong: 3/3
- Verification diff cache saved: 0
- Mission proof status: blocked
- Mission new today/fresh window: 0/0
- Mission remote-first/explicit remote strong: 5/2
- Mission pass streak: 0
- Mission bottlenecks: new_remote_mission_supply, experience_proof_risk, already_sent_replacement_gap
- Mission miss reasons: INDIA_NOT_VERIFIED:3, OPEN_LEVEL_ONLY:2

## Blunt Mission Funnel

- Fresh <=7d: 1422
- Fresh <=48h: 402
- India eligible: 1722
- Remote India/global-India: 271
- Software-family: 2614
- Verified early-career: 0
- Open-level backup: 5
- 4+ rejected: 12
- Senior rejected: 317
- Internship rejected: 117
- Strict mission jobs: 0
- New mission-producer candidates: 0
- Mission yield per 100 surfaces: 0
- Remote yield per 100 surfaces: 150.56
- Early-career yield per 100 surfaces: 0

## Stage Status

| Stage | Status | Duration |
| --- | --- | ---: |
| mission_producer_watchlist_refresh | ok | 12s |
| quality_producer_plan | ok | 1s |
| quality_producer_diff | ok | 495s |
| quality_producer_proof | ok | 1s |
| quality_producer_verification | ok | 153s |

## Reports

- Plan: reports\quality-producer-expansion-plan-latest.json
- Producer diff: reports\quality-producer-diff-latest.md
- Verification: reports\quality-producer-verification-batch-latest.md
- Verification diff: reports\quality-producer-verification-diff-latest.md
- Mission proof: reports\quality-producer-proof-latest.md

## Next Move

- If remote strong is 5-10 and cache saved is 0, manually review promotion candidates before enabling any cache writes.
- If remote strong is low, spend APIs on role-first Remote India queries and backtrace official ATS sources.
- Do not loosen freshness, India, or 0-4 gates to make the number look better.
