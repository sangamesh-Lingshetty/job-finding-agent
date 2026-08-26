# Daily Supply Pipeline

Generated: 2026-08-25T18:18:15.318Z
Status: ok

## Flow

1. Run Fresh Signal Engine: wide web radar, supply memory ingest, mission-first verification batches, official-source diff crawl, and cache upsert.
2. Warm verified startup/remote sources.
3. Warm India web sources already supported by the repo.
4. Warm direct ProductCompanyRadar/StartupRadar sources.
5. Build lane health for 0-4 and 4+ software-family roles.
6. Build daily quality report with the 5-direct-ATS target.
7. Build visible-winner backtrace leads.
8. Convert only the top 5 verified-platform winners into official ATS resolver targets.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| fresh_signal_engine | ok | 52s | no |
| warm_verified_growth | ok | 22s | yes |
| warm_india_web | ok | 11s | yes |
| warm_direct_radar | ok | 340s | yes |
| role_supply_health | ok | 103s | yes |
| daily_quality_gate | ok | 138s | no |
| source_health | ok | 52s | no |
| delivery_gate_audit | ok | 151s | no |
| mission_proof | ok | 0s | no |
| role_family_supply_health | ok | 0s | no |
| visible_winner_backtrace_leads | ok | 0s | no |
| fresh_direct_ats_resolver | ok | 216s | no |

## Closed Loop Health

- Fresh signal status: ok
- Web queries run: 12
- Web official ATS leads: 0
- Web promote candidates: 0
- Mission queue verified/new/remote/cache: 14/0/1/1
- Mission memory verified/remote/cache: 20/0/0
- Memory companies/surfaces: 507/382
- Memory checked/never-checked surfaces: 322/60
- Memory tiers A/B/C: 219/31/132
- Memory producing surfaces: 194
- Diff surfaces checked: 60
- Diff selected tiers A/B/C: 0/0/60
- Diff selected never checked: 60
- Diff selected known producers: 0
- Diff new fingerprints: 64
- Diff strong matches: 0
- Diff cache jobs saved: 0
- Diff cache skipped: no
- Diff cache skip reason: none
- Daily quality generated: 2026-08-25T18:11:15.212Z
- Quality companies/direct jobs scanned: 120/2755
- Quality profile-passed jobs: 33
- Preview visible/new arrivals: 13/0
- Telegram daily sendable/new arrivals/still fresh: 5/0/5
- Delivery gate users sendable now: 26/26
- Delivery gate sendable/candidates before sent: 162/260
- Delivery gate blocked by sent history: 0 users, 706 rejects
- Delivery gate active preview/fresh rows: 362/226
- Mission proof status: blocked
- Mission new today/fresh window: 0/0
- Mission remote-first/explicit-remote strong: 0/0
- Mission backup open-level/risk: 0/0
- Mission pass streak: 0/7
- Mission bottlenecks: crawl_throughput, remote_source_mix, new_remote_mission_supply, already_sent_replacement_gap

## Reports

- `reports/fresh-job-signal-engine-latest.md`
- `reports/fresh-diff-latest.md`
- `reports/supply-memory-latest.md`
- `reports/web-discovery-fresh-remote-latest.md`
- `reports/role-release-readiness-latest.md`
- `reports/daily-quality-gate-latest.md`
- `reports/delivery-gate-audit-latest.md`
- `reports/mission-proof-latest.md`
- `reports/source-health-latest.md`
- `reports/role-family-supply-health-latest.md`
- `reports/visible-winner-backtrace-leads-latest.md`
- `reports/fresh-direct-ats-resolver-latest.md`
- `reports/gold-source-resolver-latest.md`
- `reports/warm-strict-india-cache-radar-latest.json`

## Notes

- This command does not clear cache.
- Fresh Signal Engine writes only cache-eligible official-source jobs into `job_cache`; raw web/API leads remain discovery-only.
- Normal production warm upserts fresh jobs and lets cache freshness gates hide stale rows.
- The core launch KPI is 5 fresh strong direct-company ATS jobs/day.
- The mission KPI is 4-5 fresh remote-first explicit 0-4/2-4 jobs/day for 7 consecutive days.
- Verified startup sources can help preview, but they must not hide a direct ATS supply gap.
- Supply expansion target is approved direct sources 76 -> 120 before chasing broader 500-company volume.
- Promotion rule: India Remote/Worldwide-India role proof + software-family/AI role + 0-4 or 4+ fit + official ATS/company page evidence.
- If a non-required report stage fails, delivery cache warm can still be considered usable.
