# Phase 5: Junior-Friendly Supply Proof

Goal: prove whether NextOffer can consistently find defensible Remote India developer jobs for junior-friendly users.

## New Target

Do not judge supply only by pure `0-2 YOE`.

Use:

- `0-4 YOE`
- Associate Engineer
- Software Engineer I / II
- explicit 1-4 year roles
- open-level roles with no hard senior requirement

Still reject:

- Staff
- Principal
- Lead
- Architect
- Manager / Director
- Senior title
- 5+ years and above for junior-friendly users

## Near-Match Queue

Near matches are not sent to users.

They are jobs that are close enough to inspect:

- India verified
- direct ATS/company source
- fresh
- junior-friendly or open-level
- score 55-69, or rejected only by role/stack while still showing stack signal

Command:

```powershell
$env:AUDIT_INPUT='radar-live'; node scripts\audit-near-matches.js
```

For broader discovery, include unproven company candidates:

```powershell
$env:RADAR_INCLUDE_UNPROVEN='1'; $env:AUDIT_INPUT='radar-live'; node scripts\audit-near-matches.js
```

## Company Registry Growth

The registry should grow toward 500 companies, but only as candidates first.

Allowed seed categories:

- India SaaS/product companies
- global remote-first companies with India hiring signal
- developer tools / data / infrastructure companies
- fintech SaaS with India engineering
- YC/Wellfound-style startups only when we can find the official careers page

Seed file:

```powershell
data\company-seeds\india-product-companies.txt
```

Seeder:

```powershell
node scripts\seed-company-registry.js
```

ATS verifier:

```powershell
$env:REGISTRY_SOURCE='candidates'; $env:COMPANY_LIMIT='25'; node scripts\verify-company-ats.js
```

## Promotion Rule

A company moves:

`candidate -> watch` only when the ATS works.

`watch -> keep_watch` only when it produces India-verified engineering jobs.

`keep_watch -> keep` only when it repeatedly produces strong junior-friendly matches.

No UI, payment, or landing-page polish until this supply proof is real.
