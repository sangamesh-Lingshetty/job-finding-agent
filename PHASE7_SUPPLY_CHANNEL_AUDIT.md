# Phase 7: Supply Channel Audit

Goal: prove Remote India developer supply before building UI, payment, or dashboard polish.

This phase is intentionally audit-only. It does not change preview sending, Telegram alerts, cache writing, or production source behavior.

## What This Adds

- `scripts/audit-supply-channels.js`
- `reports/phase7-supply-channels.json`
- `reports/company-discovery-candidates.json`

The audit compares supply from:

- `productCompanyRadar` - direct ATS/company registry, high trust
- `adzunaIndia` - backup API lane, medium trust
- `jooble` - backup API lane, medium trust
- `findWork` - backup API lane, medium trust
- `combined` - deduped audit view across all lanes

## Hard Rule

External API jobs are not automatically sent to users.

They are used to answer two questions:

1. Is there enough Remote India developer supply?
2. Which companies should be checked for direct ATS monitoring?

Only companies with India hiring signal, engineering roles, and clean ATS access should later be promoted into the company registry.

API lanes also have an extra quality gate. Obvious staffing, services, training, faculty, freelance, and senior-only roles do not count as proven product supply.

## Required Keys

The script will still run without keys, but those channels will be skipped.

```powershell
$env:ADZUNA_APP_ID="..."
$env:ADZUNA_APP_KEY="..."
$env:JOOBLE_API_KEY="..."
$env:FINDWORK_API_KEY="..."
```

Run:

```powershell
node scripts\audit-supply-channels.js
```

Run only selected channels:

```powershell
$env:AUDIT_CHANNELS="adzunaIndia,jooble"
node scripts\audit-supply-channels.js
```

## Success Signal

Do not judge supply by pure `0-2` or `0-4` anymore. The current product lane is India-eligible remote jobs with no experience restriction:

- Remote India Engineering
- Software Engineer
- AI / ML
- Sales / Business Development
- Marketing / Growth

Phase 7 is useful only if it finds real A/A+ jobs or discovers companies that can be converted into direct ATS sources.

## What Not To Do

- Do not add these API jobs directly to Telegram alerts.
- Do not lower the Remote India gate to inflate numbers.
- Do not count LinkedIn-style noisy volume as success.
- Do not build payments until daily supply is proven.
