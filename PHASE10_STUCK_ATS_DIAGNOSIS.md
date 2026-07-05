# Phase 10 - Stuck ATS Diagnosis

Date: 2026-07-05

## Goal

Stop adding random companies. Diagnose the stuck `needs_ats` / `fix_ats` queues and build only the most useful proven fetcher.

## What Was Found

The verifier queue selection was not strict enough before this phase. `REGISTRY_SOURCE=needs_ats` and `REGISTRY_SOURCE=fix_ats` now inspect the current registry state instead of relying only on stale promotion-report labels.

First 20 `needs_ats` companies:

- Darwinbox signals: 3
- Greenhouse signals: 2
- Ashby signals: 1
- Zoho/Freshteam/Keka: not proven in this slice

First 20 `fix_ats` companies:

- Several old Greenhouse slugs are dead or wrong.
- BrowserStack was wrongly configured as Greenhouse.
- CrowdStrike exposed a Workday board.
- Zuddl exposed Keka job pages, but Keka was not the dominant pattern.

Claude's Keka/Zoho guess was useful as a hypothesis, but it was not proven by this registry slice. The actual highest-confidence public unlock was Workday because BrowserStack returned clean JSON from the public CXS endpoint.

## Built

Added one new ATS fetcher:

- Workday public CXS job board support
- BrowserStack moved from dead Greenhouse slug to verified Workday board:
  - `https://browserstack.wd3.myworkdayjobs.com/External`
- BrowserStack promoted to `keep_watch` because it has:
  - Clean ATS access
  - India-remote jobs
  - Role-relevant jobs

## Quality Fix

The audit exposed a trust bug: country-scoped remote jobs such as `Remote - Spain` could survive as no-restriction remote.

Fixed by adding stricter country-scoped remote rejection for Europe-style locations such as Spain, France, Germany, Portugal, Netherlands, and Poland. Added a regression test for `Remote - Spain`.

## Latest Proof

ProductCompanyRadar live audit after Workday + stricter location gate:

- Raw jobs: 1,188
- Deduped jobs: 1,048
- India verified: 79
- No-restriction remote: 153
- Sendable: 232
- A+ jobs: 26
- A jobs: 60
- Engineering: 13
- Software Engineer: 4
- AI/ML: 2
- Sales: 13
- Marketing: 8

Decision:

- Engineering supply: proven
- Sales supply: proven
- Marketing supply: proven
- Software Engineer narrow lane: not proven yet
- AI/ML narrow lane: not proven yet

## Next Move

Do not add more random companies yet.

Next highest-leverage work:

1. Fix the remaining dead `fix_ats` companies with proven public ATS URLs.
2. Inspect Darwinbox pages next, but only build a fetcher if a stable public job endpoint is proven.
3. Add Workday boards only when a company exposes a real public Workday URL and passes India-remote proof.
4. Keep deployment blocked until the live preview reliably shows trusted Remote India jobs for the selected lane.
