# Supply Verification Batch

Generated: 2026-08-23T16:31:33.971Z

## Rule

Controlled verification batch. It converts supported supply:500 queue rows into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.

## Summary

- Candidate pool: 587
- Candidate pool already remembered: 86
- Candidate pool missing from memory: 501
- Selected this batch: 30
- Surfaces added to memory: 30
- Companies added to memory: 24
- Already remembered: 0
- Newly remembered: 30
- Diff jobs fetched: 0
- Diff strong matches: 0
- Diff remote strong matches: 0
- Diff cache saved: 0

## Selected

| Company | ATS | Source | Status | Remembered |
| --- | --- | --- | --- | --- |
| Cashfree Payments | official_jsonld | official-jsonld-candidates.json | candidate | new |
| CleverTap | official_jsonld | official-jsonld-candidates.json | candidate | new |
| CRED | official_jsonld | official-jsonld-candidates.json | candidate | new |
| MoEngage | official_jsonld | official-jsonld-candidates.json | candidate | new |
| Multiplier | official_jsonld | official-jsonld-candidates.json | candidate | new |
| Observe.AI | official_jsonld | official-jsonld-candidates.json | candidate | new |
| PhonePe | official_jsonld | official-jsonld-candidates.json | candidate | new |
| Yellow.ai | official_jsonld | official-jsonld-candidates.json | candidate | new |
| Zepto | official_jsonld | official-jsonld-candidates.json | candidate | new |
| Airbyte | ashby | companyRegistry | candidate | new |
| Astral | ashby | companyRegistry | candidate | new |
| Cal.Com | ashby | companyRegistry | candidate | new |
| Clerk | ashby | companyRegistry | candidate | new |
| Cursor | ashby | companyRegistry | candidate | new |
| Deel | ashby | companyRegistry | candidate | new |
| Dub | ashby | companyRegistry | candidate | new |
| Leapsome | ashby | companyRegistry | candidate | new |
| Linear | ashby | companyRegistry | candidate | new |
| Mercury | ashby | companyRegistry | candidate | new |
| Mintlify | ashby | companyRegistry | candidate | new |
| Modal | ashby | companyRegistry | candidate | new |
| Neon | ashby | companyRegistry | candidate | new |
| Perplexity | ashby | companyRegistry | candidate | new |
| Personio | ashby | companyRegistry | candidate | new |
| Posthog | ashby | companyRegistry | candidate | new |
| Qdrant | ashby | companyRegistry | candidate | new |
| Remote | ashby | companyRegistry | candidate | new |
| Replicate | ashby | companyRegistry | candidate | new |
| Resend | ashby | companyRegistry | candidate | new |
| Trigger.Dev | ashby | companyRegistry | candidate | new |

## Diff

- Attempted: no
- Exit code: 0
- Reason: SUPPLY_VERIFY_BATCH_CRAWL is not enabled
- JSON: reports\supply-verification-batch-diff-latest.json
- Markdown: reports\supply-verification-batch-diff-latest.md

## Next Move

- Run with crawl enabled for the selected batch when you want live verification.
- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.
- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.
