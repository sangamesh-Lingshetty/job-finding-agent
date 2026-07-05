# Phase 9 Supply Funnel Proof

Goal: increase usable Remote India supply without becoming another noisy scraper.

## What Changed

- Added `no_restriction_remote` as a sendable location tier.
- Kept `india_verified` as the highest-trust tier.
- Kept `india_possible` out of user delivery.
- Kept company registry promotion strict: explicit India hiring proof is still required.
- Updated preview and cache reports to show no-restriction remote separately.

## Trust Model

- `india_verified`: explicit India or Remote India eligibility.
- `no_restriction_remote`: plain remote or worldwide remote with no country/citizenship restriction found.
- `india_possible`: APAC/Asia/vague remote, not enough for delivery.
- `india_rejected`: restricted or not usable for Indian remote users.

## Report Command

```powershell
$env:WARM_REPORT_ONLY="1"
$env:WARM_INPUT="india-first"
node scripts\warm-strict-india-cache.js
```

Read the funnel by source:

- `explicit`: true Remote India supply
- `no_restrict`: sendable unrestricted remote supply
- `possible`: not sent
- `sendable`: explicit + no-restriction
- `strong`: sendable and profile-fit

## Decision Rule

Deploy only when preview/cache reports show enough fresh `sendable` and `strong` jobs for the core lanes:

- Remote India Engineering
- Software Engineer
- AI / ML
- Sales / Business Development
- Marketing / Growth

Do not add broad global sources for raw volume. Add only sources that improve the sendable/strong funnel.

## Latest Slice Result

Report-only radar slice:

```text
ProductCompanyRadar raw=534 explicit=42 no_restrict=93 possible=11 sendable=135 strong=26 rejected=388
```

Interpretation:

- The new tier increases usable supply without mixing it into explicit India.
- Explicit India remains the highest-trust bucket.
- `no_restrict` is useful, but must continue to show separately in preview/reporting.
- Rejected volume is still high, so source quality work is still needed.

ATS verifier slice:

```text
Notion: suggested ashby:notion jobs=146
```

Action taken: corrected Notion from stale Greenhouse metadata to Ashby, but did not promote it to trusted supply.
