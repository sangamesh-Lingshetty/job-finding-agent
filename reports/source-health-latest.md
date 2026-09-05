# Source Health Report

Generated: 2026-09-01T17:46:18.515Z
Target: Software Engineer, 0-4 years, India / Remote
Radar health sample: offset=rotating, limit=30, concurrency=2, company timeout=15000ms

## Rule

This is report-only. No cache writes, no Telegram sends, no gate relaxation.

## Summary

- Sources configured: 10
- Sources enabled: 7
- Sources with jobs: 4
- Sources with 0 jobs: 3
- Sources failed/timed out: 0
- Raw jobs: 435
- Unique jobs: 361
- Passed India: 262
- Passed freshness: 100
- Passed India + freshness: 61
- Passed 0-4/profile: 10
- Passed work modes: remote=3, hybrid=2, onsite=5

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | healthy | 430 | 357 | 258 | 96 | 57 | 6 | 0 | 2 | 4 | freshness=201, india=99, role=41, level=9, blocked=1 | 36469ms |
| RemotiveIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| TheMuseIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaVerifiedIndia | healthy | 2 | 1 | 1 | 1 | 1 | 1 | 0 | 0 | 1 | - | 8521ms |
| WellfoundVerifiedResearch | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 74ms |
| HimalayasVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 1726ms |
| JobicyVerifiedIndia | healthy | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 0 | - | 5840ms |
| RemotiveVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 3024ms |
| CutshortVerifiedIndia | healthy | 2 | 2 | 2 | 2 | 2 | 2 | 2 | 0 | 0 | - | 8511ms |

## Passed Samples

### ProductCompanyRadar

- Engineer, Storage and Data Protection - AHEAD (onsite, india_onsite_verified, open level, score=62)
- Software Engineer II - American Express (hybrid, india_hybrid_verified, 0-4 fit, score=100)
- Engineer II - Vulnerability Detection - CrowdStrike (onsite, india_onsite_verified, 0-4 fit, score=93)
- Backend Engineer II - Cloud - CrowdStrike (onsite, india_onsite_verified, 0-4 fit, score=97)
- Software Engineer - Finastra Technology (hybrid, india_hybrid_verified, 0-4 fit, score=100)

### AdzunaVerifiedIndia

- Software Development Engineer I(Full Stack) - Amgen (onsite, india_onsite_verified, 0-4 fit, score=100)

### JobicyVerifiedIndia

- Full Stack Product Engineer Intern, Agent Native - Mactores (remote, no_restriction_remote, 0-4 fit, score=100)

### CutshortVerifiedIndia

- Product Design Engineer - Alpha (remote, india_remote_verified, open level, score=80)
- Frontend Design Engineer - Alpha (remote, india_remote_verified, open level, score=84)

## Source Diagnostics

### CutshortVerifiedIndia

- Parsed pass candidates: 3
- Parsed rejected candidates: 198
- Diagnostic errors: 0
- Top candidate rejects: raw_not_remote_only=66, raw_title_or_experience=47, raw_company_pattern=36, raw_hiring_for_client=35, raw_company_name=13

- Rejected: Oracle Fusion Demand Planning SME - Rapinno Tech Solutions (Remote India, 2026-09-01) -> raw_title_or_experience
- Rejected: Azure DevOps Engineer - MNC (Remote India, 2026-09-01) -> raw_hiring_for_client
- Rejected: DevOps Lead - Hiring for DevOps lead (Remote India, 2026-08-31) -> raw_hiring_for_client
- Rejected: PIC BASIC Developer - Sourcebae (Remote India, 2026-08-31) -> raw_company_pattern
- Rejected: Senior Fullstack Developer - Ande.ai (Remote India, 2026-08-31) -> raw_company_name

## Brutal Read

- Fix sources that are enabled but always return zero.
- Treat platform sources as discovery/verified source lanes, not Direct ATS.
- Promote only official-source conversions that already passed India, freshness, role, and experience gates.
