# Role-First Production Scoreboard

Generated: 2026-08-04T18:50:24.003Z

## Brutal Status

- Preview jobs: 10
- Daily delivery: 5/5
- Delivery floor met: yes
- Direct delivery jobs: 2
- Verified source delivery jobs: 3
- Delivery status: mixed_direct_plus_verified_source
- Preview work modes: remote=5, hybrid=1, onsite=4, other=0
- Approved fetchable companies: 75
- Supported candidates awaiting verification: 592
- Official backtrace queue companies: 10
- Base role-first queue companies: 0
- Visible-winner queue companies: 10
- Visible verified source winners needing direct backtrace: 3
- Visible winners already in official queue: 3

## Decision

Delivery works with direct plus verified sources. Keep converting visible verified winners into direct sources.

## Delivery Jobs

- Netomi - SDE I (FullStack) - Strong Match - remote - Posted 5d ago
- Matrix Requirements - Full Stack Engineer - Spring Boot + React - Verified Source - remote - Posted 5d ago
- Gravity AI - Full Stack Engineer - Verified Source - remote - Posted 5d ago
- UiPath - Software Engineer - Strong Match - remote - Posted 6d ago
- TrickCV - Software Engineer - Verified Source - remote - Posted 6d ago

## Direct Source Health

- Direct jobs scanned: 2085
- India + freshness passed: 248
- 0-4 profile passed: 31
- Rejected senior/noisy: 216
- Fetch failures: 0

Top direct profile suppliers:
- Nike (workday) - profile=4, india+fresh=21, direct=53
- Finastra Technology (workday) - profile=3, india+fresh=12, direct=53
- Attentive.ai (keka) - profile=3, india+fresh=6, direct=19
- CrowdStrike (workday) - profile=2, india+fresh=14, direct=83
- Ecolab (workday) - profile=2, india+fresh=6, direct=73
- Maersk (workday) - profile=2, india+fresh=7, direct=39
- Netomi (lever) - profile=2, india+fresh=3, direct=28
- JPMorgan Chase (oracle_cloud) - profile=1, india+fresh=12, direct=99

## Visible Verified Source Backtrace Targets

- Matrix Requirements - Full Stack Engineer - Spring Boot + React - 2026-07-30 - find_official_careers_url_or_supported_ats
- Gravity AI - Full Stack Engineer - 2026-07-30 - repair_or_recheck_existing_radar_company
- TrickCV - Software Engineer - 2026-07-29 - find_official_careers_url_or_supported_ats

## Official Queue Top

- Matrix Requirements - Full Stack Engineer - Spring Boot + React - score=210 - find_official_careers_url_or_supported_ats
- Gravity AI - Full Stack Engineer - score=210 - repair_or_recheck_existing_radar_company
- TrickCV - Software Engineer - score=210 - find_official_careers_url_or_supported_ats
- SWARA AI - Software Developer - score=210 - find_official_careers_url_or_supported_ats
- PNEUMA - Full Stack Engineer Intern - score=210 - find_official_careers_url_or_supported_ats
- Aadyatech - Software Engineer - score=180 - find_official_careers_url_or_supported_ats
- Venwiz - Software Engineer Intern - score=180 - find_official_careers_url_or_supported_ats
- Fluexy - Full Stack Software Engineer Intern - score=180 - find_official_careers_url_or_supported_ats

## Next Commands

- `npm run junior:board-role-discover`
- `npm run junior:direct-source-first`
- `npm run production:visible-backtrace-leads`
- `npm run junior:visible-backtrace`
- `npm run junior:role-first`
- `RADAR_SCOUT_ATS_TYPES=greenhouse,lever,ashby RADAR_SCOUT_VERIFY_OFFSET=60 RADAR_SCOUT_VERIFY_LIMIT=20 RADAR_SCOUT_APPROVED_LIMIT=0 npm run radar:scout`
- `DAILY_QUALITY_CONCURRENCY=4 DAILY_QUALITY_COMPANY_TIMEOUT_MS=30000 DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS=45000 DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS=16000 npm run quality:daily`
- `npm run production:scoreboard`

