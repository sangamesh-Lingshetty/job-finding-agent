# Daily Supply Pipeline

Generated: 2026-08-05T18:42:25.999Z
Status: ok

## Flow

1. Warm verified startup/remote sources.
2. Warm India web sources already supported by the repo.
3. Warm direct ProductCompanyRadar/StartupRadar sources.
4. Build lane health for 0-4 and 4+ software-family roles.
5. Build daily quality report with the 5-direct-ATS target.
6. Build visible-winner backtrace leads.
7. Convert only the top 5 verified-platform winners into official ATS resolver targets.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| warm_verified_growth | ok | 33s | yes |
| warm_india_web | ok | 159s | yes |
| warm_direct_radar | ok | 203s | yes |
| role_supply_health | ok | 130s | yes |
| daily_quality_gate | ok | 109s | no |
| role_family_supply_health | ok | 0s | no |
| visible_winner_backtrace_leads | ok | 0s | no |
| fresh_direct_ats_resolver | ok | 24s | no |

## Reports

- `reports/role-release-readiness-latest.md`
- `reports/daily-quality-gate-latest.md`
- `reports/role-family-supply-health-latest.md`
- `reports/visible-winner-backtrace-leads-latest.md`
- `reports/fresh-direct-ats-resolver-latest.md`
- `reports/gold-source-resolver-latest.md`
- `reports/warm-strict-india-cache-radar-latest.json`

## Notes

- This command does not clear cache.
- Normal production warm upserts fresh jobs and lets cache freshness gates hide stale rows.
- The core launch KPI is 5 fresh strong direct-company ATS jobs/day.
- Verified startup sources can help preview, but they must not hide a direct ATS supply gap.
- Supply expansion target is approved direct sources 76 -> 120 before chasing broader 500-company volume.
- Promotion rule: India Remote/Worldwide-India role proof + software-family/AI role + 0-4 or 4+ fit + official ATS/company page evidence.
- If a non-required report stage fails, delivery cache warm can still be considered usable.
