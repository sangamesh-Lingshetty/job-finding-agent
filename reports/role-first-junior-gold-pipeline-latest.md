# Role-First Junior Gold Pipeline

Generated: 2026-09-01T17:38:33.034Z

## Rule

Start from exact junior/open-level software role URLs, resolve direct ATS, then promote only companies whose direct feed proves preview-active India-valid 0-4 jobs with hard junior evidence.

## Summary

- Role leads found: 36
- Role leads inspected: 20
- Direct ATS resolved: 5
- Gold role producers: 1
- New seed candidates added: 0
- Seed candidates total: 1
- Active junior producer companies: 1
- Stale junior producer companies: 1
- Classifier repair companies: 2
- Fetch/ATS repair companies: 7
- Official backtrace queue: 7
- Decisions: {"reject_no_0_4_profile_match":2,"reject_no_direct_ats_from_role_url":15,"watch_stale_junior_producer":1,"gold_role_producer":1,"reject_stale_or_outside_preview_window":1}

## Gold Producers

- Vertiv Group (oracle_cloud:egup.fa.us2.oraclecloud.com|CX) from Associate Engineer Software
  - Engineer I Fluid Dynamics Engineering IX | Pune, India | Posted 1d ago | https://egup.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/20279793

## Junior Producer Scorecard

- Vertiv Group: score=240, visibleJunior=1, staleJunior=1, profile=1, strictIndia=41, action=keep_high_priority_junior_producer
- Maersk: score=160, visibleJunior=0, staleJunior=2, profile=0, strictIndia=15, action=watch_daily_for_fresh_junior_reopen
- Canonical: score=45, visibleJunior=0, staleJunior=0, profile=0, strictIndia=30, action=not_fresh_today_keep_slow_watch
- Teachmint: score=21, visibleJunior=0, staleJunior=0, profile=0, strictIndia=6, action=repair_role_or_0_4_classifier_for_this_company
- Scrut Automation: score=13, visibleJunior=0, staleJunior=0, profile=0, strictIndia=6, action=repair_role_or_0_4_classifier_for_this_company
- Amgen: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- CT Nova: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Gravity AI: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Matrix Requirements: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- PNEUMA: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- The Hartford: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Venwiz: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug

## Official Backtrace Queue

- The Hartford: Quality Engineer | 2026-08-31 | action=find_official_careers_url_or_supported_ats
- Amgen: Software Development Engineer I(Full Stack) | 2026-08-30 | action=find_official_careers_url_or_supported_ats
- Matrix Requirements: Full Stack Engineer - Spring Boot + React | 2026-07-30 | action=find_official_careers_url_or_supported_ats
- Gravity AI: Full Stack Engineer | 2026-07-30 | action=repair_or_recheck_existing_radar_company
- PNEUMA: Full Stack Engineer Intern | 2026-07-28 | action=find_official_careers_url_or_supported_ats
- Venwiz: Software Engineer Intern | 2026-07-24 | action=find_official_careers_url_or_supported_ats
- CT Nova: Full Stack SDE | 2026-07-24 | action=find_official_careers_url_or_supported_ats

Full queue: reports\role-first-official-backtrace-queue-latest.md

## Repair Queue

- repair_role_or_0_4_classifier_for_this_company: Teachmint (keka:teachmint.keka.com|a2d014c9-834b-4fa1-a3e5-d2a66769d64d|default) from SDE 1-Android Developer
- repair_role_or_0_4_classifier_for_this_company: Scrut Automation (keka:scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default) from Software Engineering Intern
- repair_fetch_or_exact_ats_slug: Amgen from Software Development Engineer I(Full Stack)
- repair_fetch_or_exact_ats_slug: CT Nova from Full Stack SDE
- repair_fetch_or_exact_ats_slug: Gravity AI from Full Stack Engineer
- repair_fetch_or_exact_ats_slug: Matrix Requirements from Full Stack Engineer - Spring Boot + React
- repair_fetch_or_exact_ats_slug: PNEUMA from Full Stack Engineer Intern
- repair_fetch_or_exact_ats_slug: The Hartford from Quality Engineer
- repair_fetch_or_exact_ats_slug: Venwiz from Software Engineer Intern

## Rejected/Watch Signals

- reject_no_0_4_profile_match: SDE 1-Android Developer at Teachmint (keka:teachmint.keka.com|a2d014c9-834b-4fa1-a3e5-d2a66769d64d|default)
- reject_no_direct_ats_from_role_url: Software Engineer I (Java, Springboot) at AdzunaIndia
- reject_no_direct_ats_from_role_url: Quality Engineer at The Hartford
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Quality Engineer at The Hartford
- reject_no_direct_ats_from_role_url: Software Development Engineer I(Full Stack) at Amgen
- reject_no_direct_ats_from_role_url: Software Development Engineer I(Full Stack) at Amgen
- watch_stale_junior_producer: Associate Software Engineer at Maersk (workday:maersk.wd3.myworkdayjobs.com|maersk|Maersk_Manual)
- reject_no_direct_ats_from_role_url: Software Engineer I (C#.Net, Rest API)_2-4 Yrs_Bangalore/Pune at AdzunaIndia
- reject_no_direct_ats_from_role_url: Associate Software Engineer – Business Intelligence at AdzunaIndia
- reject_no_direct_ats_from_role_url: Full Stack Engineer - Spring Boot + React at Matrix Requirements

## Next Command

Run `npm run radar:scout` after this command. The scout now reads `data/company-seeds/role-first-junior-direct-ats-candidates.json` and applies the normal direct ATS, India, freshness, and 0-4 gates.

