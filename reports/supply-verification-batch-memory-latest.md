# Supply Verification Batch

Generated: 2026-08-23T16:35:18.461Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 48
- Candidate pool already remembered: 48
- Candidate pool missing from memory: 0
- Selected this batch: 30
- Surfaces added to memory: 0
- Companies added to memory: 0
- Already remembered: 30
- Newly remembered: 0
- Diff jobs fetched: 529
- Diff strong matches: 0
- Diff remote strong matches: 0
- Diff cache saved: 0

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| Altera | workday | supplyMemory | verified | existing |
| Carelon Global Solutions | workday | supplyMemory | verified | existing |
| TurnitinLLC | smartrecruiters | supplyMemory | verified | existing |
| Composio | ashby | supplyMemory | verified | existing |
| Vapi | ashby | supplyMemory | verified | existing |
| Kong | ashby | supplyMemory | verified | existing |
| AfterQuery | ashby | supplyMemory | verified | existing |
| Vultr | ashby | supplyMemory | verified | existing |
| Plotline | ashby | supplyMemory | verified | existing |
| Luminai | ashby | supplyMemory | verified | existing |
| Retell AI | ashby | supplyMemory | verified | existing |
| Imagineart | ashby | supplyMemory | verified | existing |
| Nox Metals | ashby | supplyMemory | verified | existing |
| F2 | ashby | supplyMemory | verified | existing |
| Wisdom AI | ashby | supplyMemory | verified | existing |
| Halluminate | ashby | supplyMemory | verified | existing |
| AgentMail | ashby | supplyMemory | verified | existing |
| Complir | ashby | supplyMemory | verified | existing |
| Tempo | ashby | supplyMemory | verified | existing |
| Polymath | ashby | supplyMemory | verified | existing |
| AthenaHQ | ashby | supplyMemory | verified | existing |
| Interfere | ashby | supplyMemory | verified | existing |
| Stilta | ashby | supplyMemory | verified | existing |
| Soulside AI | ashby | supplyMemory | verified | existing |
| Bild AI | ashby | supplyMemory | verified | existing |
| Cranston AI | ashby | supplyMemory | verified | existing |
| Ploy | ashby | supplyMemory | verified | existing |
| Solva | ashby | supplyMemory | verified | existing |
| Sunflower | ashby | supplyMemory | verified | existing |
| APAS.AI | ashby | supplyMemory | verified | existing |

## Diff

- Attempted: yes
- Exit code: 0
- Reason: none
- JSON: reports\supply-verification-batch-memory-diff-latest.json
- Markdown: reports\supply-verification-batch-memory-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
