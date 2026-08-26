# Supply Verification Batch

Generated: 2026-08-25T18:00:23.885Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 35
- Candidate pool already remembered: 35
- Candidate pool missing from memory: 0
- Selected this batch: 20
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 20
- Newly remembered: 0
- Diff jobs fetched: 202
- Diff strong matches: 0
- Diff remote strong matches: 0
- Diff cache saved: 0

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| Termgrid Inc. | lever | supplyMemory | verified | existing |
| Weekday AI | official_jsonld | supplyMemory | verified | existing |
| Weekday AI | official_jsonld | supplyMemory | verified | existing |
| Carelon Global Solutions | workday | supplyMemory | verified | existing |
| Tempo | ashby | supplyMemory | verified | existing |
| ShipBob, Inc. | greenhouse | supplyMemory | verified | existing |
| Altera | workday | supplyMemory | verified | existing |
| Bild AI | ashby | supplyMemory | verified | existing |
| Wisdom AI | ashby | supplyMemory | verified | existing |
| Composio | ashby | supplyMemory | verified | existing |
| AfterQuery | ashby | supplyMemory | verified | existing |
| IMC | greenhouse | supplyMemory | verified | existing |
| APAS.AI | ashby | supplyMemory | verified | existing |
| Careway | ashby | supplyMemory | verified | existing |
| Imagineart | ashby | supplyMemory | verified | existing |
| Teamified | official_jsonld | supplyMemory | verified | existing |
| Lua Global Inc | ashby | supplyMemory | verified | existing |
| Soulside AI | ashby | supplyMemory | verified | existing |
| Complir | ashby | supplyMemory | verified | existing |
| Interfere | ashby | supplyMemory | verified | existing |

## Mission Selection

- Mission-first selection: yes
- Selected mission score avg/max: 96/165

| Company | Score | Reasons |
| --- | --- | --- |
| Termgrid Inc. | 165 | medium_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Weekday AI | 115 | medium_remote_india_confidence, explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats |
| Weekday AI | 115 | medium_remote_india_confidence, explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats |
| Carelon Global Solutions | 111 | medium_remote_india_confidence, india_location_text, early_career_title_text, software_role_text, india_enterprise_ats, senior_risk_text |
| Tempo | 106 | medium_remote_india_confidence, explicit_remote_india_text, india_location_text, software_role_text, strong_supported_ats, senior_risk_text |
| ShipBob, Inc. | 103 | medium_remote_india_confidence, explicit_remote_india_text, india_location_text, strong_supported_ats |
| Altera | 100 | medium_remote_india_confidence, india_location_text, early_career_title_text, india_enterprise_ats, senior_risk_text |
| Bild AI | 100 | medium_remote_india_confidence, early_career_title_text, software_role_text, strong_supported_ats |
| Wisdom AI | 98 | medium_remote_india_confidence, india_location_text, software_role_text, strong_supported_ats |
| Composio | 94 | medium_remote_india_confidence, india_location_text, early_career_title_text, strong_supported_ats, senior_risk_text |
| AfterQuery | 89 | medium_remote_india_confidence, early_career_title_text, software_role_text, strong_supported_ats, senior_risk_text |
| IMC | 89 | medium_remote_india_confidence, india_location_text, software_role_text, strong_supported_ats |
| APAS.AI | 86 | medium_remote_india_confidence, india_location_text, software_role_text, strong_supported_ats |
| Careway | 86 | medium_remote_india_confidence, india_location_text, software_role_text, strong_supported_ats |
| Imagineart | 82 | medium_remote_india_confidence, software_role_text, strong_supported_ats |
| Teamified | 80 | medium_remote_india_confidence, india_location_text, software_role_text, strong_supported_ats |
| Lua Global Inc | 79 | medium_remote_india_confidence, early_career_title_text, strong_supported_ats |
| Soulside AI | 74 | medium_remote_india_confidence, software_role_text, strong_supported_ats |
| Complir | 74 | medium_remote_india_confidence, software_role_text, strong_supported_ats |
| Interfere | 68 | medium_remote_india_confidence, software_role_text, strong_supported_ats |

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\supply-verification-batch-mission-memory-diff-latest.json
- Markdown: reports\supply-verification-batch-mission-memory-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
