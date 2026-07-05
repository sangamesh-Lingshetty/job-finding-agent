# Phase 3: Verified India-Hiring Company Registry

Goal: make NextOffer a Remote India developer job intelligence agent, not another scraper.

## What Phase 3 Proves

For each company, the registry audit checks:

- ATS slug works
- engineering/product jobs exist
- strict India-verified jobs exist
- junior/open-level jobs exist
- any 0-2 profile reaches the strong match threshold

## Commands

```powershell
# Audit priority-1 companies only
$env:RADAR_PRIORITY_LIMIT='1'; node scripts\audit-company-registry.js

# Audit the whole initial 50-company registry
$env:RADAR_PRIORITY_LIMIT='3'; node scripts\audit-company-registry.js

# Audit live Product Company Radar supply by profile
$env:AUDIT_INPUT='radar-live'; $env:RADAR_PRIORITY_LIMIT='3'; node scripts\audit-remote-india-supply.js
```

## Current Signal

Initial 50-company audit:

- keep: 0
- keep_watch: 11
- fix_ats: 33
- remove_mvp: 3

`keep_watch` companies with meaningful India signal:

- Okta
- Zscaler
- Five9
- Stripe
- MongoDB
- GitLab
- Postman
- Rubrik
- Twilio
- Elastic
- Airbnb

This means the radar lane works, but the registry is not strong enough yet for 0-2 Remote India profiles.

## Next Move

Do not polish UI yet.

Fix ATS slugs and add India-first product companies:

- BrowserStack
- Freshworks
- Hasura
- Atlan
- Chargebee
- Clevertap
- Whatfix
- Yellow.ai
- Observe.ai
- Razorpay
- Groww
- Smallcase
- Zerodha
- PhonePe
- Meesho
- Zomato
- Zoho, if fetchable

Pass condition: at least 5 strong jobs per core profile.
