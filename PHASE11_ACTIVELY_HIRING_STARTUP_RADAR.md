# Phase 11: Actively Hiring Startup Radar

Goal: make NextOffer better at finding fresh India-eligible startup jobs without becoming another job scraper.

## Product Rule

Startup sources are leads first, not sendable jobs.

```
YC / Wellfound / X / NextDoor notes / user submission
  -> startup lead
  -> careers page + ATS verification
  -> fresh India-eligible role proof
  -> ProductCompanyRadar promotion
  -> preview / Telegram
```

No job should be sent only because it appeared on a social post or startup directory.

## What Was Added

- `data/company-seeds/startup-leads.txt`
  - untrusted startup/company leads from YC-style jobs, Wellfound-style discovery, X hiring threads, and NextDoor notes
  - includes sources, hiring/location/role signals, and notes

- `scripts/audit-startup-lead-radar.js`
  - scores startup leads
  - compares them against the existing registry/watchlist
  - outputs a verification queue to `reports/startup-lead-radar.json`

## First Run

Command:

```powershell
node scripts\audit-startup-lead-radar.js
```

Result:

```text
Leads: 37
find_ats_now: 9
verify_jobs_now: 3
already_live_radar: 4
review_careers_page: 19
hold_low_signal: 2
```

Top next queue:

```text
Raven
Sprinto
Coulomb AI
Noora Health
Multiplier
Observe.AI
Yellow.ai
Clueso
Chargebee
Yugabyte
Vercel
ClickUp
```

## Next Engineering Move

1. Run ATS verifier manually on the `find_ats_now` companies.
2. For companies with ATS found, add correct `atsType` + `atsSlug` to the candidate registry or product radar watchlist as `watch`, not `keep_watch`.
3. Run `audit-registry-promotion.js`.
4. Promote only companies with:
   - active jobs
   - fresh/recent jobs
   - India / Remote India / global India eligible proof
   - relevant Engineering / AI / Sales / Marketing roles
5. Only then include them in live cache.

## Executed Next Step

Commands:

```powershell
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="12"; $env:COMPANY_OFFSET="0"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="12"; $env:COMPANY_OFFSET="12"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="20"; $env:COMPANY_OFFSET="24"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
node scripts\summarize-startup-ats-verification.js
```

Results:

```text
37 startup leads checked
7 verified ATS sources
2 Darwinbox signals still unsupported
2 Greenhouse signals need manual slug fix
```

Verified ATS sources:

```text
Notion       ashby:notion
Sarvam AI    ashby:sarvam
Vercel       greenhouse:vercel
Yugabyte     greenhouse:yugabyte
BrowserStack workday:browserstack.wd3.myworkdayjobs.com|browserstack|External
Attentive.ai keka:attentiveos.keka.com
Regrello     lever:regrello
```

New capability added:

```text
Keka public careers support
```

Attentive.ai proof:

```text
22 raw Keka jobs
17 role-relevant jobs
17 India/no-restriction eligible jobs
0 source-posted fresh jobs because Keka page does not expose posted date
```

Decision:

```text
Attentive.ai -> watch, not keep_watch
Regrello -> do not promote yet; 0 India-eligible proof in focused audit
Yugabyte -> watch only; one recent India Remote role, but senior DevOps
Darwinbox -> next missing fetcher candidate for Rapido and Moneyview
```

## 2026-07-06 Expansion + Darwinbox Check

The startup lead pool was expanded, but still as untrusted leads only.

```text
Startup leads before: 37
Startup leads after: 106
```

Updated radar result:

```text
find_ats_now: 12
verify_jobs_now: 20
already_live_radar: 6
review_careers_page: 56
hold_low_signal: 12
```

The expansion includes two useful lanes:

```text
Global remote/devtools/AI companies that may hire India-eligible talent
India startup/product companies across SaaS, devtools, fintech, AI, healthtech, and consumer
```

This is intentionally not live supply yet. It is a source-development queue.

Second verifier slice:

```powershell
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="20"; $env:COMPANY_OFFSET="30"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
```

Useful verified ATS results:

```text
Grafana Labs  greenhouse:grafanalabs        107 jobs
Temporal      greenhouse:temporaltechnologies 54 jobs
Sentry        ashby:sentry                   47 jobs
Sourcegraph   greenhouse:sourcegraph91        6 jobs
```

Decision:

```text
Keep these as watch candidates until focused India-fit audits prove fresh India-eligible roles.
Do not promote them directly to keep_watch only because their ATS works.
```

Darwinbox probe:

```powershell
node scripts\probe-darwinbox-careers.js rapido.darwinbox.in moneyview.darwinbox.in
```

Result:

```text
Rapido Darwinbox likely public job endpoints: 0
Moneyview Darwinbox likely public job endpoints: 0
```

Finding:

```text
Darwinbox presence is a useful company signal, but these public pages do not expose a clean job payload.
The larger HTML pages include Cloudflare Turnstile references, so Darwinbox should not be added as a live fetcher yet.
```

Decision:

```text
Darwinbox -> discovery/lead signal only for now
Keka -> real fetcher support exists and is usable for companies like Attentive.ai
Greenhouse/Ashby/Lever/Workday -> still the best public ATS channels when company-specific slugs are verified
```

## 2026-07-07 Full Startup Verification + India-Fit Audit

The remaining startup leads were verified from offset 50 through 106.

Commands:

```powershell
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="20"; $env:COMPANY_OFFSET="50"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="20"; $env:COMPANY_OFFSET="70"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
$env:REGISTRY_SOURCE="startup_leads"; $env:COMPANY_LIMIT="20"; $env:COMPANY_OFFSET="90"; $env:INCLUDE_REPO_ATS="0"; node scripts\verify-company-ats.js
node scripts\summarize-startup-ats-verification.js
node scripts\audit-startup-india-fit.js
```

Full verifier result:

```text
Startup leads checked: 106
Verified ATS sources: 24
Missing/unsupported signals:
  greenhouse: 5
  keka: 5
  darwinbox: 3
  ashby: 3
  successfactors: 1
  lever: 1
```

Verified ATS companies now include:

```text
Notion, Grafana Labs, LangChain, Baseten, Sarvam AI, Vercel, 1Password,
Temporal, Supabase, Sentry, Docker, Hevo Data, Yugabyte, Render,
Attentive.ai, BrowserStack, Regrello, Oyster, SigNoz, Apna, Sourcegraph,
Twingate, Pinecone, Netlify
```

India-fit audit across those 24 companies:

```text
Raw public jobs fetched: 997
Role-relevant jobs: 370
Strict India/Bengaluru/India-remote eligible jobs: 149
No-restriction remote jobs: 49
Fresh active strict jobs: 11
Strong profile matches at score 70: 2
```

Strict India supply came mainly from:

```text
Sarvam AI       64 strict, 6 fresh
Hevo Data       30 strict, 1 fresh
BrowserStack    16 strict
Attentive.ai    13 strict
SigNoz          12 strict, 2 fresh
Yugabyte        10 strict, 1 fresh
Notion           2 strict
Temporal         1 strict, 1 fresh
Apna             1 strict
```

Decision:

```text
The 106-company list is not just a list anymore.
It produced 24 fetchable ATS companies and 149 strict India-fit jobs.
But only 11 strict jobs were fresh-active, so launch copy still cannot promise daily fresh startup jobs yet.
```

Radar update:

```text
Yugabyte, Regrello, and Apna were added to ProductCompanyRadar as watch only.
They are auditable but not trusted live cache sources until promotion proof improves.
```

Next quality issue:

```text
The source layer is improving.
The remaining issue is ranking/profile scoring: several strict India jobs are valid supply but not strong matches yet.
Do not loosen location gates. Tune ranking and profile families carefully.
```

## Why This Matters

This makes NextOffer an actively hiring startup intelligence layer:

> Fresh India-eligible startup jobs, verified at the source before users waste time.

The moat is not job volume. The moat is:

- startup lead discovery
- source verification
- freshness filtering
- India eligibility
- profile-fit delivery
