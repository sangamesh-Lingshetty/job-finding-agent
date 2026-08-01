# Direct-Source-First Role Lead Discovery

Generated: 2026-08-01T09:15:36.327Z

## Rule

Report-only. Do not promote or deliver anything from this lane until the existing role-first, radar, and daily quality gates pass.

## Summary

- Active product path changed: no
- Complete run: yes
- Timed out: no
- Scope: approved_plus_queue
- Remote focus: remote_first
- Remote lead statuses: india_remote_verified, global_india_eligible, no_restriction_remote
- Companies selected: 8
- Direct jobs read: 101
- Radar jobs read: 98
- Useful official-source leads: 4
- Fresh junior role-first leads written: 1
- Fetch errors: 2
- Role lead output: data\company-seeds\direct-source-first-role-leads.json
- Decisions: {"fresh_junior_gold_lead":1,"fresh_open_level_watch":1,"stale_junior_watch":2}

## ATS Mix

- greenhouse: 5
- keka: 1
- lever: 2

## Fresh Junior Role-First Leads

- Netomi - SDE I (FullStack) - Remote - India - 2026-07-30 - https://jobs.lever.co/netomi/bed4b390-8100-4bef-99c2-e9eb84ba9cd7

## Watch Leads

- fresh_open_level_watch: Netomi - SDE II - Backend - Remote - India - Posted 5d ago
- stale_junior_watch: Netomi - SDE I - Backend - Remote - India - Posted 96d ago
- stale_junior_watch: Canonical - Associate Linux Support Engineer - Home based - Worldwide - Posted 537d ago

## Selected Sources

- Automattic - greenhouse - network_verification_queue - priority=1
- Zuddl - keka - network_verification_queue - priority=1
- Canonical - greenhouse - approved_live_registry - priority=1
- GitLab - greenhouse - approved_live_registry - priority=1
- HackerRank - greenhouse - approved_live_registry - priority=1
- Postman - greenhouse - approved_live_registry - priority=1
- Drivetrain - lever - approved_live_registry - priority=1
- Netomi - lever - approved_live_registry - priority=2

## Next Commands

- `npm run junior:direct-source-first`
- `ROLE_FIRST_JUNIOR_ROLE_LEADS=data\company-seeds\direct-source-first-role-leads.json ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS=0 npm run junior:role-first`
- `npm run radar:scout`
- `DAILY_QUALITY_CONCURRENCY=4 DAILY_QUALITY_COMPANY_TIMEOUT_MS=30000 DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS=45000 DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS=16000 npm run quality:daily`
- `npm run production:scoreboard`

