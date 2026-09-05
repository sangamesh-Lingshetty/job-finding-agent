# Supply Verification Batch

Generated: 2026-08-26T16:43:59.104Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 1
- Candidate pool already remembered: 1
- Candidate pool missing from memory: 0
- Selected this batch: 1
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 1
- Newly remembered: 0
- Diff jobs fetched: 7
- Diff strong matches: 0
- Diff remote strong matches: 0
- Diff cache saved: 0

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| Novo | ashby | platform-official-source-candidates.json | verified | existing |

## Mission Selection

- Mission-first selection: yes
- Selected mission score avg/max: 90/90

| Company | Score | Reasons |
| --- | --- | --- |
| Novo | 90 | high_remote_india_confidence, india_location_text, strong_supported_ats, mission_seed_source, exact_seed_source, senior_risk_text |

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\cutshort-company-verification-diff-latest.json
- Markdown: reports\cutshort-company-verification-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
