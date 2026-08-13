# Source Health Report

Generated: 2026-08-13T11:32:51.526Z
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
- Raw jobs: 803
- Unique jobs: 680
- Passed India: 461
- Passed freshness: 283
- Passed India + freshness: 231
- Passed 0-4/profile: 70
- Passed work modes: remote=9, hybrid=5, onsite=56

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | healthy | 544 | 443 | 266 | 94 | 59 | 8 | 0 | 1 | 7 | freshness=207, india=177, role=35, level=16 | 37287ms |
| RemotiveIndia | healthy | 18 | 18 | 6 | 8 | 5 | 1 | 1 | 0 | 0 | india=12, role=3, blocked=1, freshness=1 | 3203ms |
| TheMuseIndia | healthy | 43 | 42 | 16 | 12 | 3 | 0 | 0 | 0 | 0 | india=26, freshness=13, role=3 | 7554ms |
| AdzunaIndia | healthy | 190 | 171 | 165 | 161 | 156 | 53 | 0 | 4 | 49 | level=81, role=22, freshness=9, india=6 | 8428ms |
| AdzunaVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 5611ms |
| WellfoundVerifiedResearch | healthy | 8 | 8 | 8 | 8 | 8 | 8 | 8 | 0 | 0 | - | 566ms |
| CutshortVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 5294ms |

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
- Parsed rejected candidates: 1
- Diagnostic errors: 0
- Top candidate rejects: company_name=1

- Rejected: AI/ML Engineer – Fresher - httpswwwicloudemscomvlog (Remote India, 2026-08-05) -> company_name

## Brutal Read

- Fix sources that are enabled but always return zero.
- Treat platform sources as discovery/verified source lanes, not Direct ATS.
- Promote only official-source conversions that already passed India, freshness, role, and experience gates.
