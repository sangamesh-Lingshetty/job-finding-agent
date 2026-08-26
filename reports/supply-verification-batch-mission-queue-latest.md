# Supply Verification Batch

Generated: 2026-08-25T18:00:10.414Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 14
- Candidate pool already remembered: 14
- Candidate pool missing from memory: 0
- Selected this batch: 14
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 14
- Newly remembered: 0
- Diff jobs fetched: 493
- Diff strong matches: 1
- Diff remote strong matches: 1
- Diff cache saved: 1

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| JumpCloud | lever | remote-india-product-ats-candidates.json | verified | existing |
| Smartsheet | greenhouse | remote-india-product-ats-candidates.json | verified | existing |
| ElevenLabs | ashby | remote-india-product-ats-candidates.json | verified | existing |
| FurtherAI | ashby | remote-india-product-ats-candidates.json | verified | existing |
| Hopper | ashby | remote-india-product-ats-candidates.json | verified | existing |
| Reacher | ashby | remote-india-product-ats-candidates.json | verified | existing |
| RevenueBase | ashby | remote-india-product-ats-candidates.json | verified | existing |
| Sardine | ashby | remote-india-product-ats-candidates.json | verified | existing |
| H1 | lever | remote-india-product-ats-candidates.json | verified | existing |
| Socure | ashby | india-exact-ats-candidates-batch-2.json | verified | existing |
| Lucidworks | lever | india-exact-ats-candidates-batch-2.json | watch | existing |
| SurveyMonkey | greenhouse | remote-india-product-ats-candidates.json | candidate | existing |
| CertifID | lever | global-india-exact-ats-candidates.json | watch | existing |
| dbt Labs | greenhouse | remote-india-product-ats-candidates.json | candidate | existing |

## Mission Selection

- Mission-first selection: yes
- Selected mission score avg/max: 122/170

| Company | Score | Reasons |
| --- | --- | --- |
| JumpCloud | 170 | explicit_remote_india_text, india_location_text, explicit_0_4_years_text, software_role_text, strong_supported_ats, mission_seed_source |
| Smartsheet | 160 | explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats, mission_seed_source |
| ElevenLabs | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| FurtherAI | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| Hopper | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| Reacher | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| RevenueBase | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| Sardine | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| H1 | 125 | explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| Socure | 110 | explicit_remote_india_text, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| Lucidworks | 110 | explicit_remote_india_text, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| SurveyMonkey | 110 | explicit_remote_india_text, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source |
| CertifID | 85 | explicit_remote_india_text, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source, senior_risk_text |
| dbt Labs | 85 | explicit_remote_india_text, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source, senior_risk_text |

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\supply-verification-batch-mission-queue-diff-latest.json
- Markdown: reports\supply-verification-batch-mission-queue-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
