# Role-First Junior Gold Pipeline

Generated: 2026-08-25T18:18:14.930Z

## Rule

Start from exact junior/open-level software role URLs, resolve direct ATS, then promote only companies whose direct feed proves preview-active India-valid 0-4 jobs with hard junior evidence.

## Summary

- Role leads found: 3
- Role leads inspected: 3
- Direct ATS resolved: 0
- Gold role producers: 0
- New seed candidates added: 0
- Seed candidates total: 1
- Active junior producer companies: 0
- Stale junior producer companies: 0
- Classifier repair companies: 0
- Fetch/ATS repair companies: 3
- Official backtrace queue: 3
- Decisions: {"reject_no_direct_ats_from_role_url":3}

## Gold Producers

_No new role-first gold producers in this run._

## Junior Producer Scorecard

- Gravity AI: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- Matrix Requirements: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug
- TrickCV: score=0, visibleJunior=0, staleJunior=0, profile=0, strictIndia=0, action=repair_fetch_or_exact_ats_slug

## Official Backtrace Queue

- Matrix Requirements: Full Stack Engineer - Spring Boot + React | 2026-07-30 | action=find_official_careers_url_or_supported_ats
- Gravity AI: Full Stack Engineer | 2026-07-30 | action=repair_or_recheck_existing_radar_company
- TrickCV: Software Engineer | 2026-07-29 | action=find_official_careers_url_or_supported_ats

Full queue: reports\visible-winner-official-backtrace-queue-latest.md

## Repair Queue

- repair_fetch_or_exact_ats_slug: Gravity AI from Full Stack Engineer
- repair_fetch_or_exact_ats_slug: Matrix Requirements from Full Stack Engineer - Spring Boot + React
- repair_fetch_or_exact_ats_slug: TrickCV from Software Engineer

## Rejected/Watch Signals

- reject_no_direct_ats_from_role_url: Full Stack Engineer - Spring Boot + React at Matrix Requirements
- reject_no_direct_ats_from_role_url: Full Stack Engineer at Gravity AI
- reject_no_direct_ats_from_role_url: Software Engineer at TrickCV

## Next Command

Run `npm run radar:scout` after this command. The scout now reads `data/company-seeds/role-first-junior-direct-ats-candidates.json` and applies the normal direct ATS, India, freshness, and 0-4 gates.

