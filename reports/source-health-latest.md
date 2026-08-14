# Source Health Report

Generated: 2026-08-13T17:23:10.350Z
Target: Software Engineer, 0-4 years, India / Remote
Radar health sample: offset=rotating, limit=30, concurrency=2, company timeout=15000ms

## Rule

This is report-only. No cache writes, no Telegram sends, no gate relaxation.

## Summary

- Sources configured: 10
- Sources enabled: 7
- Sources with jobs: 1
- Sources with 0 jobs: 6
- Sources failed/timed out: 0
- Raw jobs: 8
- Unique jobs: 8
- Passed India: 8
- Passed freshness: 8
- Passed India + freshness: 8
- Passed 0-4/profile: 8
- Passed work modes: remote=8, hybrid=0, onsite=0

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 4855ms |
| RemotiveIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| TheMuseIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 1245ms |
| WellfoundVerifiedResearch | healthy | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 0 | 0 | - | 1143ms |
| HimalayasVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 108ms |
| JobicyVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 137ms |
| RemotiveVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 120ms |
| CutshortVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 166ms |

## Passed Samples

### WellfoundVerifiedResearch

- Backend Engineer (Python/Django) - DafoTalk (remote, india_remote_verified, open level, score=93)
- Full Stack SDE Intern - Founding Team - TaskLabs (remote, india_remote_verified, 0-4 fit, score=100)
- SDE Intern - Decentro (remote, india_remote_verified, 0-4 fit, score=100)
- Software Engineer - StepSecurity (remote, india_remote_verified, open level, score=84)
- Junior Software Developer - Sygnius Digital (remote, india_remote_verified, 0-4 fit, score=90)

## Source Diagnostics

### CutshortVerifiedIndia

- Parsed pass candidates: 0
- Parsed rejected candidates: 0
- Diagnostic errors: 6
- Top candidate rejects: -

## Brutal Read

- Fix sources that are enabled but always return zero.
- Treat platform sources as discovery/verified source lanes, not Direct ATS.
- Promote only official-source conversions that already passed India, freshness, role, and experience gates.
