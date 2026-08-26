# Source Health Report

Generated: 2026-08-25T18:12:07.641Z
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
- Raw jobs: 461
- Unique jobs: 397
- Passed India: 229
- Passed freshness: 86
- Passed India + freshness: 64
- Passed 0-4/profile: 8
- Passed work modes: remote=1, hybrid=3, onsite=4

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | healthy | 461 | 397 | 229 | 86 | 64 | 8 | 1 | 3 | 4 | india=168, freshness=165, role=39, level=17 | 36925ms |
| RemotiveIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| TheMuseIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaIndia | disabled:discovery_only_opt_in | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 0ms |
| AdzunaVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 4417ms |
| WellfoundVerifiedResearch | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 9ms |
| HimalayasVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 865ms |
| JobicyVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 8744ms |
| RemotiveVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 2063ms |
| CutshortVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 6743ms |

## Passed Samples

### ProductCompanyRadar

- Advanced Software Engr - Honeywell Aerospace (hybrid, india_hybrid_verified, open level, score=86)
- Software Engineer I - Kaseya (hybrid, india_hybrid_verified, 0-4 fit, score=100)
- Software Engineer II - Kaseya (onsite, india_onsite_verified, 0-4 fit, score=100)
- Associate Software Engineer - Maersk (onsite, india_onsite_verified, 0-4 fit, score=100)
- Software Engineer - Java and Spring Boot - Maersk (onsite, india_onsite_verified, 0-4 fit, score=100)

## Source Diagnostics

### CutshortVerifiedIndia

- Parsed pass candidates: 0
- Parsed rejected candidates: 200
- Diagnostic errors: 0
- Top candidate rejects: raw_not_remote_only=70, raw_title_or_experience=53, raw_company_pattern=34, raw_hiring_for_client=32, raw_company_name=11

- Rejected: PowerBI Architect - Wehyb Online Services LLP (Remote India, 2026-08-17) -> raw_title_or_experience
- Rejected: Software Developer - Automate Accounts (Remote India, 2026-08-17) -> raw_title_or_experience
- Rejected: Database Administrator - Improving (Remote India, 2026-08-17) -> raw_title_or_experience
- Rejected: Business Analytics Developer - Improving (Remote India, 2026-08-17) -> raw_title_or_experience
- Rejected: AI Platform Engineer ,OpenShift / NVIDIA (Freelance) - Ampera Technologies (Remote India, 2026-08-17) -> raw_title_or_experience

## Brutal Read

- Fix sources that are enabled but always return zero.
- Treat platform sources as discovery/verified source lanes, not Direct ATS.
- Promote only official-source conversions that already passed India, freshness, role, and experience gates.
