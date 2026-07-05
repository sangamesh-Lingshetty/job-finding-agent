# Phase 4: Company Seeder + ATS Verifier

Goal: use Wellfound/LinkedIn/manual research for company discovery, but never trust those sources for job delivery.

## Remote Global Rule

Remote global jobs are not automatically trusted.

- `Remote India`, `India`, Bengaluru, Hyderabad, Pune, Chennai, Mumbai, Delhi: verified
- `Worldwide`, `Global`, `Anywhere`: possible by default
- `Worldwide`, `Global`, `Anywhere` from an India-verified registry company: verified
- US/EU/UK/Canada/Americas/EMEA/timezone-restricted jobs: rejected

This means remote global jobs can exist in the system, but they only become sendable when the registry has India hiring proof or the job explicitly mentions India.

## Registry States

- `candidate`: discovered company, not trusted
- `watch`: some signal, not ready for production
- `keep_watch`: allowed into Product Company Radar, but still monitored
- `keep`: proven source with repeat strong Remote India matches
- `fix_ats`: company may be good, but ATS config is broken
- `remove_mvp`: not useful for the current Remote India MVP

Production radar fetches only `keep` and `keep_watch` companies by default.

## Commands

```powershell
# Print new candidate rows from the seed list
node scripts\seed-company-registry.js

# Verify ATS links for candidate/watch companies
$env:REGISTRY_SOURCE='needs_ats'; $env:COMPANY_LIMIT='25'; node scripts\verify-company-ats.js

# Audit approved production radar supply only
$env:AUDIT_INPUT='radar-live'; $env:RADAR_PRIORITY_LIMIT='3'; node scripts\audit-remote-india-supply.js

# Audit all discovered companies without shipping them to users
$env:RADAR_INCLUDE_UNPROVEN='1'; $env:AUDIT_INPUT='radar-live'; $env:RADAR_PRIORITY_LIMIT='3'; node scripts\audit-remote-india-supply.js
```

## Operating Rule

Add company names freely.

Trust jobs slowly.

No job enters cache or Telegram just because the company appears on Wellfound, LinkedIn, or a random remote board.
