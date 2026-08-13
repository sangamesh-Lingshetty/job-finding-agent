# Source Health Report

Generated: 2026-08-13T11:56:52.221Z
Target: Software Engineer, 0-4 years, India / Remote
Radar health sample: offset=rotating, limit=30, concurrency=2, company timeout=15000ms

## Rule

This is report-only. No cache writes, no Telegram sends, no gate relaxation.

## Summary

- Sources configured: 7
- Sources enabled: 7
- Sources with jobs: 5
- Sources with 0 jobs: 2
- Sources failed/timed out: 0
- Raw jobs: 804
- Unique jobs: 681
- Passed India: 462
- Passed freshness: 285
- Passed India + freshness: 232
- Passed 0-4/profile: 70
- Passed work modes: remote=9, hybrid=5, onsite=56

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | healthy | 545 | 444 | 267 | 96 | 60 | 8 | 0 | 1 | 7 | freshness=207, india=177, role=35, level=17 | 35294ms |
| RemotiveIndia | healthy | 18 | 18 | 6 | 8 | 5 | 1 | 1 | 0 | 0 | india=12, role=3, blocked=1, freshness=1 | 3607ms |
| TheMuseIndia | healthy | 43 | 42 | 16 | 12 | 3 | 0 | 0 | 0 | 0 | india=26, freshness=13, role=3 | 8416ms |
| AdzunaIndia | healthy | 190 | 171 | 165 | 161 | 156 | 53 | 0 | 4 | 49 | level=81, role=22, freshness=9, india=6 | 7830ms |
| AdzunaVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 5615ms |
| WellfoundVerifiedResearch | healthy | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 0 | 0 | - | 448ms |
| CutshortVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 7682ms |

## Passed Samples

### ProductCompanyRadar

- Software Engineer - Java and Spring Boot - Maersk (onsite, india_onsite_verified, 0-4 fit, score=100)
- Associate Software Engineer - Maersk (onsite, india_onsite_verified, 0-4 fit, score=100)
- SDE II - Frontend - Netomi (onsite, india_onsite_verified, 0-4 fit, score=96)
- Software Engineer II, ITC - Nike (onsite, india_onsite_verified, 0-4 fit, score=100)
- Engineer, Java & Spark - TransUnion (hybrid, india_hybrid_verified, open level, score=88)

### RemotiveIndia

- Tier III Service Desk Engineer - Unio Digital (remote, no_restriction_remote, open level, score=54)

### AdzunaIndia

- Full stack Developer - Fractal (onsite, india_onsite_verified, open level, score=84)
- Full Stack Engineer - I - MyAdvice (onsite, india_onsite_verified, 0-4 fit, score=100)
- Full Stack Engineer - EXL (onsite, india_onsite_verified, open level, score=80)
- Junior Software Engineer Full stack Intern Cloud Counselage - OpenTalent (onsite, india_onsite_verified, 0-4 fit, score=100)
- Fullstack Engineer_Node.js & Typescript - Wissen Technology (onsite, india_onsite_verified, open level, score=97)

### WellfoundVerifiedResearch

- Backend Engineer (Python/Django) - DafoTalk (remote, india_remote_verified, open level, score=93)
- Full Stack SDE Intern - Founding Team - TaskLabs (remote, india_remote_verified, 0-4 fit, score=100)
- SDE Intern - Decentro (remote, india_remote_verified, 0-4 fit, score=100)
- Software Engineer - StepSecurity (remote, india_remote_verified, open level, score=84)
- Junior Software Developer - Sygnius Digital (remote, india_remote_verified, 0-4 fit, score=90)

## Source Diagnostics

### CutshortVerifiedIndia

- Parsed pass candidates: 0
- Parsed rejected candidates: 201
- Diagnostic errors: 0
- Top candidate rejects: raw_not_remote_only=76, raw_company_pattern=39, raw_hiring_for_client=38, raw_title_or_experience=36, raw_company_name=10

- Rejected: Graphics Designer - Iitil (Remote India, 2026-08-13) -> raw_title_or_experience
- Rejected: Node.js Developer - Gunpowder Innovations (Remote India, 2026-08-12) -> raw_title_or_experience
- Rejected: Customer Success Manager - Ridy Inc (Remote India, 2026-08-12) -> raw_title_or_experience
- Rejected: Talent Acquisition Intern - Incubyte (Remote India, 2026-08-12) -> raw_company_pattern
- Rejected: AI/ML Consultant | Part Time - WINIT (Remote India, 2026-07-10) -> raw_company_pattern

## Brutal Read

- Fix sources that are enabled but always return zero.
- Treat platform sources as discovery/verified source lanes, not Direct ATS.
- Promote only official-source conversions that already passed India, freshness, role, and experience gates.
