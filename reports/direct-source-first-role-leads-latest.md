# Direct-Source-First Role Lead Discovery

Generated: 2026-08-03T16:04:13.780Z

## Rule

Report-only. Do not promote or deliver anything from this lane until the existing role-first, radar, and daily quality gates pass.

## Summary

- Active product path changed: no
- Complete run: yes
- Timed out: no
- Scope: queue
- Remote focus: remote_first
- Remote lead statuses: india_remote_verified, global_india_eligible, no_restriction_remote
- Companies selected: 12
- Direct jobs read: 7
- Radar jobs read: 7
- Useful official-source leads: 1
- Fresh junior role-first leads written: 0
- Fetch errors: 0
- Role lead output: data\company-seeds\direct-source-first-role-leads.json
- Decisions: {"stale_junior_watch":1}

## ATS Mix

- greenhouse: 12

## Fresh Junior Role-First Leads

_No fresh junior official-source leads found in this run._

## Watch Leads

- stale_junior_watch: Coinbase - Software Engineer, EAA Integrations - Remote - India - Posted 189d ago

## Selected Sources

- Atlassian - greenhouse - network_verification_queue - priority=1
- Automattic - greenhouse - network_verification_queue - priority=1
- Coinbase - greenhouse - network_verification_queue - priority=1
- Couchbase - greenhouse - network_verification_queue - priority=1
- Freshworks - greenhouse - network_verification_queue - priority=1
- HashiCorp - greenhouse - network_verification_queue - priority=1
- ServiceNow - greenhouse - network_verification_queue - priority=1
- Veza - greenhouse - network_verification_queue - priority=1
- Zapier - greenhouse - network_verification_queue - priority=1
- Akamai - greenhouse - network_verification_queue - priority=2
- Avalara - greenhouse - network_verification_queue - priority=2
- Bugcrowd - greenhouse - network_verification_queue - priority=2

## Next Commands

- `npm run junior:direct-source-first`
- `ROLE_FIRST_JUNIOR_ROLE_LEADS=data\company-seeds\direct-source-first-role-leads.json ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS=0 npm run junior:role-first`
- `npm run radar:scout`
- `DAILY_QUALITY_CONCURRENCY=4 DAILY_QUALITY_COMPANY_TIMEOUT_MS=30000 DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS=45000 DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS=16000 npm run quality:daily`
- `npm run production:scoreboard`

