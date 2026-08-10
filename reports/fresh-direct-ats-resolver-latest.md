# Fresh Direct ATS Resolver

Generated: 2026-08-10T18:41:33.197Z
Status: ok

## Purpose

Convert verified-platform winners into official company ATS sources without turning NextOffer into another job board.
Daily official-source conversion limit: 5

## Summary

- Direct ATS target jobs: 5
- Direct ATS new arrivals: 0
- Verified web raw jobs: 1
- Verified web company leads: 1
- Verify-now company leads: 1
- Verified platform company inbox leads: 40
- Platform leads to resolve official source: 1
- Platform leads with existing official source: 1
- Remote fresh strong platform company leads: 2
- Official backtrace rows: 3
- Gold targets: 3
- Scout-now rows: 0

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| verified_web_promotion_leads | ok | 20s | yes |
| verified_platform_company_inbox | ok | 204s | no |
| visible_winner_official_backtrace | ok | 4s | no |
| gold_source_resolver | ok | 0s | no |

## Reports

- `reports/verified-web-promotion-leads.json`
- `reports/verified-platform-company-inbox-latest.md`
- `reports/visible-winner-official-backtrace-queue-latest.md`
- `reports/gold-source-resolver-latest.md`

## Rule

Verified platforms are discovery. ProductCompanyRadar promotion still requires official careers/ATS proof and the existing gates.
Default daily resolver scope is top 5 winner backtraces; increase only when the top queue is clean.
