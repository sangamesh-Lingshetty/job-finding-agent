# Source Health Report

Generated: 2026-08-12T18:06:56.600Z
Target: Software Engineer, 0-4 years, India / Remote

## Rule

This is report-only. No cache writes, no Telegram sends, no gate relaxation.

## Summary

- Sources configured: 7
- Sources enabled: 7
- Sources with jobs: 6
- Sources with 0 jobs: 1
- Sources failed/timed out: 0
- Raw jobs: 2064
- Unique jobs: 1795
- Passed India: 1249
- Passed freshness: 466
- Passed India + freshness: 355
- Passed 0-4/profile: 75
- Passed work modes: remote=22, hybrid=5, onsite=48

## Sources

| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| ProductCompanyRadar | healthy | 1885 | 1633 | 1126 | 349 | 253 | 33 | 11 | 4 | 18 | freshness=873, india=507, role=157, level=61, blocked=2 | 47381ms |
| RemotiveIndia | healthy | 17 | 17 | 5 | 6 | 4 | 1 | 1 | 0 | 0 | india=12, role=3, freshness=1 | 2834ms |
| TheMuseIndia | healthy | 42 | 41 | 15 | 12 | 2 | 1 | 1 | 0 | 0 | india=26, freshness=13, role=1 | 7640ms |
| AdzunaIndia | healthy | 108 | 95 | 92 | 88 | 85 | 29 | 0 | 1 | 28 | level=49, freshness=7, role=7, india=3 | 18165ms |
| AdzunaVerifiedIndia | healthy | 2 | 2 | 2 | 2 | 2 | 2 | 0 | 0 | 2 | - | 19044ms |
| WellfoundVerifiedResearch | healthy | 10 | 9 | 9 | 9 | 9 | 9 | 9 | 0 | 0 | - | 486ms |
| CutshortVerifiedIndia | zero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | - | 4589ms |

## Passed Samples

### ProductCompanyRadar

- Engineer - Datacenter Operations - BrowserStack (onsite, india_onsite_verified, open level, score=74)
- Software Engineer - Backend (1+ YoE) - ByteSimplified (remote, india_remote_verified, 0-4 fit, score=100)
- Frontend Developer (1+ YoE) - ByteSimplified (remote, india_remote_verified, 0-4 fit, score=100)
- Backend Engineer, Geo Team - GitLab (onsite, india_onsite_verified, open level, score=92)
- Full Stack Developer - Gravity AI (remote, india_remote_verified, 0-4 fit, score=100)

### RemotiveIndia

- Tier III Service Desk Engineer - Unio Digital (remote, no_restriction_remote, open level, score=54)

### TheMuseIndia

- Forward Deployed Engineer - Atlassian (remote, india_remote_verified, open level, score=58)

### AdzunaIndia

- Full stack Developer - Fractal (onsite, india_onsite_verified, open level, score=88)
- Full Stack Engineer - I - MyAdvice (onsite, india_onsite_verified, 0-4 fit, score=100)
- Full Stack Engineer - EXL (onsite, india_onsite_verified, open level, score=80)
- Junior Software Engineer Full stack Intern Cloud Counselage - OpenTalent (onsite, india_onsite_verified, 0-4 fit, score=100)
- Junior Engineer - Ford Motor (onsite, india_onsite_verified, 0-4 fit, score=84)

### AdzunaVerifiedIndia

- Software Engineer I ( Java UI ) full stack developer - Chicago Mercantile Exchange (onsite, india_onsite_verified, 0-4 fit, score=100)
- Associate Software Engineer - Gartner (onsite, india_onsite_verified, 0-4 fit, score=100)

### WellfoundVerifiedResearch

- Backend Engineer (Python/Django) - DafoTalk (remote, india_remote_verified, open level, score=93)
- Software Engineer Intern (Next.js, Supabase & AI) - Vitraga (remote, india_remote_verified, 0-4 fit, score=100)
- Full Stack SDE Intern - Founding Team - TaskLabs (remote, india_remote_verified, 0-4 fit, score=100)
- SDE Intern - Decentro (remote, india_remote_verified, 0-4 fit, score=100)
- Software Engineer - StepSecurity (remote, india_remote_verified, open level, score=84)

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
