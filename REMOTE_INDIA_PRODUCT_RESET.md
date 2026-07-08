# Remote India Product Reset

NextOffer is now intentionally scoped to one public lane today: India-eligible
jobs from trusted sources.

Current live lane:

- India eligible
- Any experience
- Remote India first, then explicit India hybrid/onsite when useful
- Engineering, AI/ML, sales, business development, marketing, and growth
- Direct/company/ATS-first sources
- Backup India APIs only after deterministic India eligibility filtering

## Removed From Active Product Path

- Global remote user support
- US / Canada, Europe, APAC, Anywhere, and Remote Worldwide signup choices
- Broad global source fetching in active cache/agent flows
- Generic RemoteOK, Arbeitnow, Himalayas, Jobicy, We Work Remotely, JobsCollider, generic Remotive, and generic The Muse in active fetch paths
- Public signup for non-India profiles

Those source functions may remain in the repo as dormant audit utilities, but they are not part of the active product lane.

## Active Fetch Path

The active source path now uses:

- ProductCompanyRadar
- RemotiveIndia
- TheMuseIndia
- AdzunaIndia

Greenhouse, Ashby, Lever, and Workable are no longer called as broad live
board firehoses. Live cache/preview/Telegram delivery can only get ATS jobs
through ProductCompanyRadar, which reads approved company registry entries.

Broad ATS crawlers may still exist in the repo for discovery/audit work, but
they must not write directly to user cache.

The ProductCompanyRadar can fetch these company ATS types when a verified company slug exists:

- Greenhouse
- Ashby
- Lever
- Workable
- Workday
- Recruitee
- SmartRecruiters

The cache gate still decides what survives:

- remote confirmed
- India explicit, or remote with no country/citizenship restriction
- country-scoped remote locations such as `Remote, Italy`, `Remote - Japan`,
  `Remote - Singapore`, or `Remote - Australia` are rejected before cache
  unless the scoped suffix is India or an open global/APAC region
- fresh/active
- not noisy/staffing/training
- profile-relevant before Telegram delivery

## Location Trust Tiers

- `india_remote_verified`: Remote India / India remote / India eligible remote. Highest trust.
- `global_india_eligible`: global or foreign-company remote job that explicitly says India candidates can apply.
- `no_restriction_remote`: remote role with no US/EU/UK/citizenship/country restriction found. Sendable, but ranked below explicit India.
- `india_hybrid_verified`: hybrid job with explicit India city. Sendable, ranked below remote.
- `india_onsite_verified`: onsite job with explicit India city. Sendable, ranked below hybrid.
- `india_possible`: APAC/Asia/vague remote signal. Not sent to users.
- `india_rejected`: restricted, foreign-only, or no usable India eligibility signal.

Important: `Remote UK`, `Remote US`, `Remote Europe`, or similar country-scoped
remote jobs stay rejected unless the job text clearly says India is eligible.

Company registry promotion still requires explicit India hiring signal. `no_restriction_remote` can increase user supply, but it must not promote weak companies into the moat by itself.

## Rule

Do not add global sources back into the active path just to increase raw volume. Add a source only if it improves trusted Remote India supply.

`HimalayasIndia` remains audit-only. It uses Himalayas' location restriction signal, but the latest report-only audit returned `raw=0`, so it is not in the active preview/alert path.

`Jooble` remains audit/discovery-only. Use it to discover companies and supply
patterns, not as a direct-send source, until jobs pass the same deterministic
Remote India cache gate and company/source trust review.

## Current Cleanup Decision

The previous live agent run pulled a large random ATS haystack:

- Greenhouse: 9,838 raw jobs
- Lever: 414 raw jobs from broad candidate boards
- Total raw: 12,408
- Cache saved: 1,324

That volume was not the product. The product is trusted Remote India supply.
The live path is now intentionally smaller and stricter:

1. ProductCompanyRadar for approved registry companies only.
2. India-specific backup sources for incremental supply.
3. Broad ATS board lists only inside audit/discovery tooling.
4. Clean cache rebuild after the stricter source and location gates.

## 2026-07-05 Cleanup Result

Source diagnostics after removing broad ATS live firehoses:

- ProductCompanyRadar: 1,189 raw jobs
- RemotiveIndia: 32 raw jobs
- TheMuseIndia: 74 raw jobs
- AdzunaIndia: 232 raw jobs
- Total live raw jobs: 1,527
- Unique jobs: 1,369
- Broad Greenhouse/Ashby/Lever/Workable live calls: 0

Cache rebuild:

- Old `job_cache` cleared: 12,936 -> 0
- Warm fetch raw: 1,432
- Warm fetch unique: 1,280
- Strict Remote India sendable saved: 255

Warm funnel:

| Source | Raw | Explicit India | No Restriction | Sendable | Strong |
| --- | ---: | ---: | ---: | ---: | ---: |
| ProductCompanyRadar | 1,049 | 79 | 81 | 160 | 30 |
| AdzunaIndia | 130 | 60 | 0 | 60 | 8 |
| TheMuseIndia | 70 | 7 | 25 | 32 | 1 |
| RemotiveIndia | 31 | 0 | 3 | 3 | 0 |

Jooble audit result:

- Raw: 117
- Deduped: 72
- Sendable Remote India: 18
- A-grade: 2
- Engineering: 4
- AI/ML: 1
- Sales/marketing: 0

Decision: Jooble is useful for discovery leads, but not strong enough to become
a live delivery source yet.

## Preview Supply Process

Preview quality is measured from the rebuilt strict cache with:

```powershell
node scripts\audit-preview-supply.js
```

The preview flow now works like this:

1. Exact role/profile matches are scored first.
2. If exact matches are low, preview can fill from related strict Remote India
   roles in the same family.
3. Location trust is never loosened for preview fill.
4. Business roles require title intent, so sales/marketing previews do not get
   padded with random software engineering jobs.

Final preview audit after strict cache rebuild:

- Cache rows: 204
- Full Stack: 41 exact, preview 10
- Backend: 38 exact, preview 10
- Frontend: 28 exact, preview 10
- Software Engineer: 62 exact, preview 10
- AI / ML: 32 exact, preview 10
- Sales / BD: 30 exact, preview 10
- Marketing / Growth: 4 exact, preview 4

Decision: engineering, AI/ML, and sales previews have enough current supply for
a 10-job preview. Marketing is not proven yet and should not be promoted as a
strong lane until more clean Remote India marketing sources are found.

## 2026-07-05 India-Eligible Expansion Result

Remote-only was too supply-starved. The product lane is now widened without
turning into a generic job board:

1. Remote India remains highest priority.
2. Global remote jobs are accepted only when India eligibility is explicit.
3. Hybrid/onsite India jobs are accepted only with explicit India city/location.
4. Location badges now include:
   - `Remote India`
   - `Global Remote, India Eligible`
   - `Hybrid India`
   - `Onsite India`
5. Broad Greenhouse/Lever/Ashby/Workable firehoses are still blocked from live cache.

Clean cache rebuild/audit:

- Cache rows: 718
- India verified tiers: 662
- No-restriction remote: 56
- Sendable: 718
- First seen in last 24h: 718
- Direct ATS/ProductCompanyRadar rows: 537

Preview audit after India-eligible rebuild:

- Full Stack: 146 exact, preview 10
- Backend: 143 exact, preview 10
- Frontend: 114 exact, preview 10
- Software Engineer: 217 exact, preview 10
- AI / ML: 110 exact, preview 10
- Sales / BD: 93 exact, preview 10
- Marketing / Growth: 32 exact, preview 10

Supply audit at score 70:

- Full Stack 0-4: 13 matched, pass
- Backend 0-4: 10 matched, pass
- Frontend 0-4: 9 matched, pass
- Java Spring 0-4: 9 matched, pass
- Node React 0-4: 7 matched, pass
- Full Stack 0-2: 13 matched, pass
- Backend 0-2: 10 matched, pass
- Frontend 0-2: 9 matched, pass

Decision: India-eligible supply is now strong enough for preview proof. The
next quality problem is not raw volume; it is ranking seniority and apply
window so the first 10 jobs feel worth applying to.

## 2026-07-06 Verified Registry Expansion

The registry was expanded by live ATS proof, not by adding random company names.
Candidate/watch companies were promoted only when the company had a working
public ATS board and produced India-eligible jobs.

Approved live registry:

- Previous approved companies: 17
- Current approved companies: 26
- Total radar companies tracked in code: 91
- Approved ATS mix:
  - Greenhouse: 16
  - Lever: 4
  - Ashby: 4
  - Workday: 2

Newly promoted / fixed companies:

- HackerRank
- Cloudflare
- Datadog
- CrowdStrike
- Notion
- Hevo Data
- Almabase
- SigNoz
- Sarvam AI

CrowdStrike was fixed from a broken Greenhouse slug to a working Workday board:

- `crowdstrike.wd5.myworkdayjobs.com|crowdstrike|crowdstrikecareers`

Uniphore was discovered with a working Workday board, but it is kept as `watch`
instead of live because the current India-eligible yield is too small:

- `uniphore.wd503.myworkdayjobs.com|uniphore|Uniphore`

Corrected cache rebuild after expansion:

- Cache rows: 658
- India verified tiers: 624
- No-restriction remote: 34
- Sendable: 658
- First seen in last 24h: 658
- Direct ATS/ProductCompanyRadar rows: 658
- API backup rows in this rebuild: 0

Preview audit after the expanded direct-ATS rebuild:

- Full Stack: 135 exact, preview 10
- Backend: 130 exact, preview 10
- Frontend: 103 exact, preview 10
- Software Engineer: 189 exact, preview 10
- AI / ML: 85 exact, preview 10
- Sales / BD: 98 exact, preview 10
- Marketing / Growth: 37 exact, preview 10

Supply audit at score 70:

- Full Stack 0-4: 13 matched, pass
- Backend 0-4: 10 matched, pass
- Frontend 0-4: 6 matched, pass
- Java Spring 0-4: 9 matched, pass
- Node React 0-4: 6 matched, pass
- Full Stack 0-2: 13 matched, pass
- Backend 0-2: 10 matched, pass
- Frontend 0-2: 6 matched, pass

Location leak fixed:

- A foreign-only `Malaysia` location slipped through because company-level India
  proof was too strong.
- Foreign APAC-only locations such as Malaysia, Philippines, Thailand, Vietnam,
  Indonesia, South Korea, Hong Kong, China, and New Zealand are now hard-rejected
  unless the job explicitly says India candidates are eligible.
- Test coverage added for foreign-only location plus company India proof.

Honest launch statement:

- We can now say NextOffer monitors 26 verified live company sources.
- We should not yet promise "fresh jobs every day" publicly until the same
  rebuild/audit is run for 5 consecutive days and daily fresh supply is stable.

Do not loosen these rules:

- No US/UK/EU-only jobs.
- No country-scoped remote jobs unless India eligibility is explicit.
- No staffing/training/course disguised as jobs.
- No broad Greenhouse/Lever/Ashby/Workable firehose in live cache.

Zoho Recruit next step:

- The repo already detects Zoho Recruit career pages in the ATS verifier.
- Zoho's authenticated API is not a broad public source.
- Add Zoho only through company-specific public `recruit.zohopublic.com` career
  links discovered from approved India-hiring companies.
- Build a Zoho fetcher only after the verifier finds real public Zoho links in
  the existing `needs_ats` companies.

## 2026-07-06 Actively Hiring Startup Radar Update

The next source-quality move is now source development, not product polish.

What changed:

- Startup lead queue expanded from 37 to 106 companies.
- Leads are split into:
  - India startup/product companies
  - global remote/devtools/AI companies that may hire India-eligible talent
- These leads are not live sources.
- A company still must prove ATS access + India eligibility + fresh/recent roles
  before it can become trusted supply.

Latest startup lead radar:

- `find_ats_now`: 12
- `verify_jobs_now`: 20
- `already_live_radar`: 6
- `review_careers_page`: 56
- `hold_low_signal`: 12

Verified watch candidates from the expanded slice:

- Grafana Labs: `greenhouse:grafanalabs`, 107 public jobs
- Temporal: `greenhouse:temporaltechnologies`, 54 public jobs
- Sentry: `ashby:sentry`, 47 public jobs
- Sourcegraph: `greenhouse:sourcegraph91`, 6 public jobs

These are not promoted to live yet. They stay as `watch` until focused audits
prove fresh India-eligible jobs.

Darwinbox result:

- Rapido and Moneyview both show Darwinbox signal.
- Public Darwinbox paths returned HTML shells, not clean job payloads.
- The larger pages reference Cloudflare Turnstile.
- Therefore Darwinbox is currently a lead signal only, not a live fetcher.

Current source rule:

- Build fetchers only for sources that expose clean public job payloads.
- Use Darwinbox/Keka/Zoho sightings to identify companies, but do not deliver
  jobs from them unless the tenant-specific public page is verifiably parseable.

## 2026-07-07 Startup Lead Verification Completed

The full 106-company startup/global startup lead queue was verified.

Result:

- Startup leads checked: 106
- Verified public ATS companies: 24
- Raw public jobs from verified startup ATS companies: 997
- Role-relevant jobs: 370
- Strict India/Bengaluru/India-remote eligible jobs: 149
- No-restriction remote jobs: 49
- Fresh active strict jobs: 11
- Strong score-70 profile matches: 2

Best strict India supply from this batch:

- Sarvam AI: 64 strict, 6 fresh
- Hevo Data: 30 strict, 1 fresh
- BrowserStack: 16 strict
- Attentive.ai: 13 strict
- SigNoz: 12 strict, 2 fresh
- Yugabyte: 10 strict, 1 fresh
- Notion: 2 strict
- Temporal: 1 strict, 1 fresh
- Apna: 1 strict

Radar system update:

- Yugabyte added as `watch`
- Regrello added as `watch`
- Apna added as `watch`

Important interpretation:

- The 106-company list now produces real fetchable company data, not just names.
- It does not yet prove daily fresh startup supply.
- The source layer is improving, but ranking/profile scoring must be tuned so
  valid India jobs do not disappear just because they are not exact stack/title
  matches.

Do not promote global remote companies just because their ATS works.
Companies like Grafana Labs, LangChain, Baseten, Vercel, 1Password, Sentry,
Docker, Render, Regrello, Oyster, Sourcegraph, Twingate, Pinecone, and Netlify
currently produce jobs, but not enough strict India-fit proof for live trust.

## 2026-07-07 Cache Quality Proof Layer

The live agent now prints and writes a post-cache quality report after every run.

Report file:

```text
reports/latest-cache-quality.json
```

The report answers:

- raw jobs pulled
- jobs saved to cache
- preview-ready saved jobs
- fresh-active saved jobs
- ProductCompanyRadar saved jobs
- Startup Radar saved jobs
- rejection counts for missing data, duplicates, location, and freshness
- saved location tiers
- saved sources
- top startup companies that survived cache gates

Important:

- Raw `ProductCompanyRadar` can still contain foreign jobs like Italy,
  Singapore, EMEA, or North America.
- Those are acceptable only when the cache gate rejects them.
- Trust should be judged by `Job cache saved`, `Preview-ready saved`, and
  `Startup radar saved`, not by raw source count.

The admin dashboard now also shows:

- Startup radar jobs in cache
- Top startup radar companies in cache

Startup jobs are therefore visible in two places:

1. Live cache/admin when they pass strict cache gates.
2. Startup audit reports when they are still being verified and not safe enough
   for users.

## 2026-07-08 Telegram Delivery Hardening

GitHub Actions failure risk:

- Individual job sends were already caught per user.
- The final per-user summary Telegram message was not caught.
- If one user blocked the bot, deleted Telegram, or Telegram rejected the
  summary message, the whole scheduled GitHub Actions run could exit `1`.

Fix:

- Added `sendTelegramSafe`.
- Per-user summary sends now log failures but do not crash the whole run.

This keeps one bad Telegram chat from blocking delivery/cache refresh for all
other users. Real job send failures are still logged as:

```text
Send failed for <user>: <Telegram/Supabase reason>
Summary send failed for <user>: <Telegram reason>
```

The GitHub Actions Node 20 warning is not the product failure. The workflow is
already pinned to Node 24; the warning is emitted by GitHub while forcing older
JavaScript actions onto Node 24.

## 2026-07-08 Telegram Personal Shortlist Gate

Preview and Telegram now have different jobs:

- Preview can stay broad so users can inspect the available India-eligible
  supply.
- Telegram is the daily personal shortlist, not a job feed.

Telegram delivery now sends only unsent jobs that clear both gates:

- profile/opportunity score >= `TELEGRAM_MIN_SCORE` (`76` default)
- Apply Window score >= `TELEGRAM_MIN_APPLY_WINDOW_SCORE` (`65` default)

Then it ranks by:

1. Apply Window score
2. freshness
3. location quality
4. profile score
5. first seen date

Delivery remains capped by `MAX_JOBS_PER_USER` (`10` default). The target is
6-10 high-quality jobs per user, but the agent does not pad weak jobs just to
hit 6. If only 3 jobs clear the trust bar, only those 3 are sent.

This intentionally separates:

- admin/preview: "show me the pool"
- Telegram: "send me only what is worth applying to today"

## 2026-07-08 Startup Supply Expansion

The startup/company radar was re-verified instead of blindly adding more names.

Startup lead verifier:

- Startup leads checked: 106
- Verified public ATS companies: 23
- Current missing/blocked ATS signals:
  - Keka: 5
  - Greenhouse: 4
  - Darwinbox: 3
  - Ashby: 3
  - SuccessFactors: 1

Important finding:

- Keka is useful only when a tenant host is known and publicly parseable.
- The verifier now detects both Keka `jobdetails` links and Keka `/careers`
  tenant links.
- The verifier rejects non-company Keka hosts such as `cdn.keka.com`.
- Several Indian startups showed Keka/Darwinbox signals, but did not expose
  clean public jobs yet, so they stay out of live delivery.

Fresh India-fit startup audit after verification:

- Sarvam AI: 62 strict India jobs, 7 fresh
- Hevo Data: 32 strict India jobs, 2 fresh
- BrowserStack: 15 strict India jobs
- Attentive.ai: 13 strict India jobs, 0 fresh
- SigNoz: 12 strict India jobs
- Yugabyte: 10 strict India jobs, 1 fresh
- Notion: 2 strict India jobs
- Temporal: 1 strict India job, 1 fresh
- Apna: 1 strict India job

Promotion decision:

- Yugabyte moved from `watch` to `keep_watch`.
- Yugabyte is now in the live approved ProductCompanyRadar path.
- ProductCompanyRadar now fetches 27 approved companies.
- Latest radar-only check: 1,455 jobs from 27/27 approved companies.
- Yugabyte contributed 12 raw jobs; India gates keep India roles and reject
  foreign-only roles such as Remote USA.

Not promoted yet:

- Attentive.ai: enough India jobs, but no fresh signal in this audit.
- Temporal: only one India marketing role.
- Apna: only one India sales role.
- Global devtool boards such as Supabase, Sourcegraph, Docker, Netlify,
  Grafana, LangChain, Baseten, Vercel, and 1Password: jobs exist, but current
  strict India-fit proof is still too weak for live trust.

Next supply rule:

- Add companies only after ATS verification + India-fit audit.
- Promote only when strict India jobs exist.
- Prefer fresh India roles over large global boards with no India eligibility.

## 2026-07-08 Keka Startup Unlock

Keka is now a real supported startup source when the public embed API is
available.

What changed:

- ProductCompanyRadar can fetch Keka public embed jobs from:
  `https://<tenant>.keka.com/careers/api/embedjobs/<portal>/active/<identifier>`
- Keka slugs can now use:
  `<tenant>.keka.com|<identifier>|<portal>`
- The ATS verifier can detect Keka embed script URLs:
  `https://<tenant>.keka.com/careers/api/embedjobs/js/<identifier>`
- The verifier validates the active Keka JSON endpoint before recommending the
  company.
- Darwinbox remains blocked for now. Porter, Rapido, and Moneyview returned
  HTML shells, not clean public job payloads.

Current unlock result:

- Startup verified ATS companies increased from 23 to 25.
- Keka missing/blocked signals dropped from 5 to 3.
- Scrut Automation is now fetchable through Keka, but stays watch-only because
  the current roles are stale.
- Signzy is now fetchable through Keka and promoted to `keep_watch`.

Signzy proof:

- Raw Keka jobs: 45
- Role-relevant jobs: 36
- Strict India jobs: 36
- Fresh/hot jobs: 9
- Location examples: Gurugram, Bangalore, Mumbai, Bengaluru, India

Live radar result after Signzy promotion:

- Approved companies: 28
- Latest radar-only fetch: 1,487 jobs from 27/28 companies
- Signzy contribution: 36 jobs
- One source timed out in that run (`HackerRank`), so the active count reported
  27/28; this is a runtime timeout, not a registry removal.

Promotion decision:

- Signzy: `keep_watch`, India hiring verified, live ProductCompanyRadar source.
- Scrut Automation: `watch`, fetchable but not live until fresh roles appear.
- Keka fetcher is now valuable for Indian startup supply, but only when the
  public embed API returns jobs.

## 2026-07-08 Bengaluru/Product Company Discovery Expansion

The source expansion moved from "add more jobs" to a verified company discovery
pipeline.

New discovery queue:

- Startup/product leads increased from 106 to 150.
- Added 44 Bengaluru/India product-company leads across fintech, SaaS, AI,
  devtools, edtech, logistics, consumer, and healthtech.
- These leads are not live by default. They must pass ATS verification and
  India-fit audit before promotion.

New verifier result:

- Verified public ATS companies increased from 27 to 33.
- Newly verified companies from the Bengaluru/India expansion:
  - Glance: Greenhouse, 36 jobs
  - WebEngage: Keka embed API, 15 jobs
  - Nanonets: Greenhouse, 14 jobs
  - Jupiter: Keka embed API, 12 jobs
  - Teachmint: Keka embed API, 30 jobs
  - GoKwik: Keka embed API, 13 jobs
- Newly unlocked Keka careerportal companies:
  - Open Financial Technologies: 1 job
  - Loop Health: 29 jobs

Keka unlock improvement:

- Keka host-only pages can now be upgraded by following the Keka
  `/ats/documents/.../careerportal/*.html` shell.
- This unlocked hidden embed API configs for Open Financial Technologies and
  Loop Health.

India-fit audit result for new candidates:

- WebEngage: 15 strict India jobs, 1 fresh, 1 strong match
- Glance: 21 strict India jobs, 6 fresh
- GoKwik: 10 strict India jobs, 4 fresh
- Teachmint: 7 strict India jobs, 1 fresh
- Loop Health: 15 strict India jobs, 1 fresh
- Nanonets: 3 strict India jobs, 0 fresh
- Jupiter: 3 strict India jobs, 0 fresh
- Open Financial Technologies: 1 strict India job, 0 fresh

Promotion decision:

- Promoted to live `keep_watch`:
  - Glance
  - WebEngage
  - GoKwik
  - Teachmint
  - Loop Health
- Kept as watch-only:
  - Nanonets
  - Jupiter
  - Open Financial Technologies
  - Scrut Automation

Live ProductCompanyRadar after promotion:

- Approved companies: 33
- Latest radar-only fetch: 1,562 jobs from 33/33 companies
- New source contributions:
  - Signzy: 36
  - Glance: 21
  - Loop Health: 15
  - WebEngage: 15
  - GoKwik: 10
  - Teachmint: 10
  - Yugabyte: 12
  - Sarvam AI: 62

Blocked but important:

- Darwinbox signals increased, but Darwinbox still returns HTML shells instead
  of clean public job payloads for the tested tenants.
- Freshteam signals exist, but no supported fetcher is live yet.
- These remain discovery/audit signals, not delivery sources.

Product rule:

- ProductCompanyRadar is the product moat.
- External/job-board APIs can suggest company names, but direct company/ATS
  sources decide what reaches users.
- More companies are useful only when they increase fresh, direct, India-valid
  jobs.

## 2026-07-09 Telegram Shortlist Quality Proof

The live product should not be changed blindly while users are already receiving
jobs. The next layer is a report-only Telegram shortlist audit:

```powershell
node scripts\audit-telegram-shortlist-quality.js
```

Local/exported cache mode:

```powershell
$env:TELEGRAM_AUDIT_INPUT="file"
$env:TELEGRAM_AUDIT_FILE="reports\cache-export.json"
node scripts\audit-telegram-shortlist-quality.js
```

What it proves:

- For each role and experience lane, can NextOffer send 6-10 high-quality jobs?
- Does the shortlist pass the same core expectations as Telegram delivery:
  fresh/active, India-valid, profile matched, opportunity score, and Apply Window?
- Which lanes are actually strong today versus thin or failing?

Covered lanes:

- Full Stack
- Backend
- Frontend
- Software Engineer
- AI / ML
- Sales / BD
- Marketing / Growth

Experience checks:

- 0-2 years
- 0-4 years
- 4+ years
- Any experience

Default high-quality gates:

- Opportunity score >= 76
- Apply Window score >= 65
- Target sendable jobs per user: 6-10

Output:

- `reports/telegram-shortlist-quality.json`

Product rule:

- Do not tighten Telegram, experience, or ranking rules unless this report shows
  the lane still has enough supply.
- If a lane is thin, improve verified direct company supply first.
- If a lane has volume but weak Apply Window, improve freshness/ranking before
  sending more jobs.
