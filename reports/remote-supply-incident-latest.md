# Remote Supply Incident

Generated: 2026-09-03T16:50:37.572Z
Status: ok

## Rule

Non-live incident command. It refreshes reports and supply memory only. It does not send Telegram and forces quality-producer cache writes off.

## Decision

- Safe-growth decision: near_target_need_freshness_or_experience_proof
- Diagnosis: remote_strong_supply_low, fresh_remote_0_4_proof_missing, verification_queue_large_but_low_yield, already_sent_replacement_gap

## Proof

- Official surfaces checked: 80
- Jobs fetched: 3329
- New fingerprints: 42
- India-valid jobs: 1191
- 0-4 profile-fit jobs: 105
- Strong matches: 31
- Remote strong matches: 5
- Mission fresh <=168h jobs: 0
- Cache jobs saved: 0

## Manual/API Queue

- Active raw leads: 55
- Official ATS candidates: 45
- Remote India evidence: 46
- Global India possible: 4
- Rejected: 6

## Expansion Queue

- Approved fetchable companies: 133/500
- Supported candidates awaiting verification: 650
- Needs ATS resolution: 33

## Supabase Control Plane

- DB write enabled: no
- Supabase configured: yes
- Companies staged: 587
- Hiring surfaces staged: 403
- Job fingerprints staged: 13792
- Producer scores staged: 403
- Discovered jobs staged: 14185

## Stage Status

_Summary-only refresh from existing reports._



## Next Move

- Keep wide official crawling on; grow only sources with proven Remote India/global India output.
- Spend discovery/API credits role-first, then backtrace each winner to official ATS or verified startup source.
- Rank candidates by current role evidence and demote boards after repeated zero strong remote output.
- Track replacement supply separately: new arrivals for already-sent users must be generated before promising daily freshness.

## Reports

- reports\quality-producer-safe-growth-latest.md
- reports\quality-producer-diff-latest.md
- reports\quality-producer-proof-latest.md
- reports\verified-company-expansion-latest.md
- reports\supply-control-plane-sync-latest.md

