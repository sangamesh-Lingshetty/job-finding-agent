# Role-First Junior Gold Pipeline

Generated: 2026-08-14T19:30:39.378Z

## Rule

Start from exact junior/open-level software role URLs, resolve direct ATS, then promote only companies whose direct feed proves preview-active India-valid 0-4 jobs with hard junior evidence.

## Summary

- Role leads found: 39
- Role leads inspected: 20
- Direct ATS resolved: 5
- Gold role producers: 2
- New seed candidates added: 0
- Seed candidates total: 1
- Active junior producer companies: 2
- Stale junior producer companies: 1
- Classifier repair companies: 1
- Fetch/ATS repair companies: 4
- Official backtrace queue: 4
- Decisions: {"gold_role_producer":2,"reject_no_0_4_profile_match":1,"watch_open_level_profile_match":1,"reject_no_direct_ats_from_role_url":15,"reject_stale_or_outside_preview_window":1}

## Gold Producers

- Teachmint (keka:teachmint.keka.com|a2d014c9-834b-4fa1-a3e5-d2a66769d64d|default) from SDE 1-Android Developer
  - SDE 1-Android Developer | Bangalore, KA, India | Posted 2d ago | https://teachmint.keka.com/careers/jobdetails/135709
- Maersk (workday:maersk.wd3.myworkdayjobs.com|maersk|Maersk_Manual) from Associate Software Engineer
  - Associate Software Engineer | India, Pune, 411014 | Posted 3d ago | https://maersk.wd3.myworkdayjobs.com/Maersk_Manual/job/India-Pune-411014/Associate-Software-Engineer_R190317

## Junior Producer Scorecard

- Maersk: score=292, visibleJunior=1, staleJunior=1, profile=2, strictIndia=12, action=keep_high_priority_junior_producer
- Teachmint: score=223, visibleJunior=1, staleJunior=0, profile=2, strictIndia=8, action=keep_high_priority_junior_producer
- Vertiv Group: score=140, visibleJunior=0, staleJunior=1, profile=1, strictIndia=31, action=watch_daily_for_fresh_junior_reopen
- Canonical: score=45, visibleJunior=0, staleJunior=0, profile=0, strictIndia=30, action=not_fresh_today_keep_slow_watch
- Scrut Automation: score=13, visibleJunior=0, staleJunior=0, profile=0, strictIndia=5, action=repair_role_or_0_4_classifier_for_this_company
- Eaton Corporation: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Gravity AI: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Matrix Requirements: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- PNEUMA: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug

## Official Backtrace Queue

- Eaton Corporation: Associate Engineer -Software | 2026-08-14 | action=find_official_careers_url_or_supported_ats
- Matrix Requirements: Full Stack Engineer - Spring Boot + React | 2026-07-30 | action=find_official_careers_url_or_supported_ats
- Gravity AI: Full Stack Engineer | 2026-07-30 | action=repair_or_recheck_existing_radar_company
- PNEUMA: Full Stack Engineer Intern | 2026-07-28 | action=find_official_careers_url_or_supported_ats

Full queue: reports\role-first-official-backtrace-queue-latest.md

## Repair Queue

- repair_role_or_0_4_classifier_for_this_company: Scrut Automation (keka:scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default) from Software Engineering Intern
- repair_fetch_or_exact_ats_slug: Eaton Corporation from Associate Engineer -Software
- repair_fetch_or_exact_ats_slug: Gravity AI from Full Stack Engineer
- repair_fetch_or_exact_ats_slug: Matrix Requirements from Full Stack Engineer - Spring Boot + React
- repair_fetch_or_exact_ats_slug: PNEUMA from Full Stack Engineer Intern

## Rejected/Watch Signals

- reject_no_0_4_profile_match: Software Engineering Intern at Scrut Automation (keka:scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default)
- watch_open_level_profile_match: Associate Engineer Software at Vertiv Group (oracle_cloud:egup.fa.us2.oraclecloud.com|CX)
- reject_no_direct_ats_from_role_url: Associate Software Engineer at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Associate Engineer -Software at Eaton Corporation
- reject_no_direct_ats_from_role_url: Junior Software Engineer at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Software Engineer I at AdzunaIndia
- reject_no_direct_ats_from_role_url: Junior Software Engineer at AdzunaIndia
- reject_no_direct_ats_from_role_url: Associate Software Engineer at AdzunaIndia

## Next Command

Run `npm run radar:scout` after this command. The scout now reads `data/company-seeds/role-first-junior-direct-ats-candidates.json` and applies the normal direct ATS, India, freshness, and 0-4 gates.

