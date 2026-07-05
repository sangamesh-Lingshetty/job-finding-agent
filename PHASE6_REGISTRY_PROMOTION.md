# Phase 6: Registry Promotion Audit

Goal: improve source quality before UI, payment, or dashboard work.

## What Changed

- Curated seed queue expanded to India SaaS/product/devtool/fintech/global remote candidates.
- Existing repo ATS-board candidates are now available as an untrusted candidate queue.
- ATS verifier now reads both curated seed companies and repo ATS candidates.
- ATS verifier writes JSON reports to `reports/`.
- Promotion audit classifies companies as:
  - `keep_watch`
  - `watch`
  - `watch_senior_heavy`
  - `needs_ats`
  - `fix_ats`
  - `remove_mvp`
- Verified ATS hits are added as `watch` first, then promoted only after India/engineering/junior-friendly audit.

## Candidate Queue

Current candidate pool:

- curated seed rows: 107
- total candidate rows including repo ATS candidates: 643

This is not the production company list.

Production delivery still uses only `keep` / `keep_watch`.

## Verified ATS Hits From Curated Seeds

Promoted to `keep_watch` after audit:

- Razorpay: Greenhouse `razorpaysoftwareprivatelimited`
- Mindtickle: Lever `mindtickle`
- Sophos: Lever `sophos`
- Druva: Greenhouse `druva`
- Paytm: Lever `paytm`

Kept out or left for future review:

- Supabase, Docker, Grafana Labs, Mercury, Oyster, Vercel, 1Password, Netlify, Recharge, Sentry, Ramp, Render: clean ATS but no India-verified engineering signal in this audit.
- Many India seed companies still need ATS discovery because their public career pages did not expose Greenhouse/Ashby/Lever/Workable directly.

## Promotion Audit Result

First bounded promotion audit checked 120 companies:

- `keep_watch`: 5
- `watch`: 3
- `watch_senior_heavy`: 1
- `needs_ats`: 67
- `fix_ats`: 31
- `remove_mvp`: 13

Report:

```text
reports\phase6-registry-promotion.json
```

## Supply Audit After Promotion

Approved Product Company Radar after promotion:

- jobs fetched: 879
- deduped audit rows: 788
- active companies: 16
- India verified: 412
- first seen in 24h: 85

Strong matches:

- Frontend 0-4: 1
- Frontend 0-2: 1
- Backend 0-4: 0
- Backend 0-2: 0
- Full Stack 0-4: 0
- Full Stack 0-2: 0

Decision:

Supply improved, but is still not proven.

## Next Action

Do not build UI/payment/dashboard.

Continue with:

1. Run ATS verifier on repo ATS candidates in batches.
2. Apply only clean ATS fixes.
3. Run promotion audit.
4. Promote only `keep_watch`.
5. Rerun supply audit until each core profile has at least 5 defensible jobs.
