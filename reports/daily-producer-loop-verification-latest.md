# Supply Verification Batch

Generated: 2026-09-05T08:03:35.866Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows and manual/API official ATS leads into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 60
- Candidate pool already remembered: 60
- Candidate pool missing from memory: 0
- Selected this batch: 20
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 20
- Newly remembered: 0
- Diff jobs fetched: 4346
- Diff strong matches: 1
- Diff remote strong matches: 1
- Diff cache saved: 0

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| Outmarket | ashby | manual-remote-source-discovery | verified | existing |
| Edatabae | pyjamahr | manual-remote-source-discovery | watch | existing |
| JumpCloud | lever | remote-india-product-ats-candidates.json | verified | existing |
| Clario | workday | manual-remote-source-discovery | verified | existing |
| Altera | workday | manual-remote-source-discovery | verified | existing |
| Smartsheet | greenhouse | remote-india-product-ats-candidates.json | verified | existing |
| YipitData | greenhouse | manual-remote-source-discovery | verified | existing |
| PeopleGrove | lever | manual-remote-source-discovery | verified | existing |
| PeopleGrove | lever | manual-remote-source-discovery | verified | existing |
| Jobs | ashby | manual-remote-source-discovery | verified | existing |
| ElevenLabs | ashby | manual-remote-source-discovery | verified | existing |
| Netomi | lever | manual-remote-source-discovery | verified | existing |
| Veeva Systems | lever | manual-remote-source-discovery | verified | existing |
| Emergence | ashby | manual-remote-source-discovery | verified | existing |
| Netomi | lever | manual-remote-source-discovery | verified | existing |
| BJAK | ashby | manual-remote-source-discovery | verified | existing |
| Veeva Systems | lever | manual-remote-source-discovery | verified | existing |
| Benchmark Construction Technology | rippling | manual-remote-source-discovery | verified | existing |
| Born West Private Limited | pyjamahr | manual-remote-source-discovery | watch | existing |
| Scoutinc | pyjamahr | manual-remote-source-discovery | watch | existing |

## Mission Selection

- Mission-first selection: yes
- Selected mission score avg/max: 159/203

| Company | Score | Reasons |
| --- | --- | --- |
| Outmarket | 203 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, explicit_0_4_years_text, early_career_title_text, software_role_text |
| Edatabae | 171 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, india_startup_ats |
| JumpCloud | 170 | explicit_remote_india_text, india_location_text, explicit_0_4_years_text, software_role_text, strong_supported_ats, mission_seed_source |
| Clario | 161 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, india_enterprise_ats |
| Altera | 161 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, india_enterprise_ats |
| Smartsheet | 160 | explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats, mission_seed_source |
| YipitData | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| PeopleGrove | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| PeopleGrove | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Jobs | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| ElevenLabs | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Netomi | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Veeva Systems | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Emergence | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Netomi | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| BJAK | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Veeva Systems | 158 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text, strong_supported_ats |
| Benchmark Construction Technology | 146 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, early_career_title_text, software_role_text |
| Born West Private Limited | 136 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, software_role_text, india_startup_ats |
| Scoutinc | 136 | high_remote_india_confidence, explicit_remote_india_text, india_location_text, software_role_text, india_startup_ats |

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\daily-producer-loop-verification-diff-latest.json
- Markdown: reports\daily-producer-loop-verification-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
