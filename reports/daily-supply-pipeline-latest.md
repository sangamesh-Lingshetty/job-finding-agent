# Daily Supply Pipeline

Generated: 2026-08-03T18:50:11.673Z
Status: ok

## Flow

1. Warm verified startup/remote sources.
2. Warm India web sources already supported by the repo.
3. Warm direct ProductCompanyRadar/StartupRadar sources.
4. Build lane health for 0-4 and 4+ software-family roles.
5. Build daily quality report.
6. Build visible-winner backtrace leads.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| warm_verified_growth | ok | 13s | yes |
| warm_india_web | ok | 37s | yes |
| warm_direct_radar | ok | 185s | yes |
| role_supply_health | ok | 83s | yes |
| daily_quality_gate | ok | 91s | no |
| visible_winner_backtrace_leads | ok | 0s | no |

## Reports

- `reports/role-release-readiness-latest.md`
- `reports/daily-quality-gate-latest.md`
- `reports/visible-winner-backtrace-leads-latest.md`
- `reports/warm-strict-india-cache-radar-latest.json`

## Notes

- This command does not clear cache.
- Normal production warm upserts fresh jobs and lets cache freshness gates hide stale rows.
- If a non-required report stage fails, delivery cache warm can still be considered usable.
