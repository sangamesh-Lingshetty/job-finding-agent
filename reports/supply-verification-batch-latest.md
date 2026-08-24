# Supply Verification Batch

Generated: 2026-08-24T19:31:13.232Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 24
- Candidate pool already remembered: 24
- Candidate pool missing from memory: 0
- Selected this batch: 10
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 10
- Newly remembered: 0
- Diff jobs fetched: 488
- Diff strong matches: 1
- Diff remote strong matches: 1
- Diff cache saved: 0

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

## Mission Selection

- Mission-first selection: yes
- Selected mission score avg/max: 132/170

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

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\supply-verification-batch-diff-latest.json
- Markdown: reports\supply-verification-batch-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
