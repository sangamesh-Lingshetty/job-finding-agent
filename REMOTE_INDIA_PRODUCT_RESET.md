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
- Freshteam
- Personio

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

YC / startup job pages are also discovery-only unless the job is verified
through a direct company or ATS source. They can reveal companies actively
hiring in India, but they include old, senior, and mixed-location jobs, so they
must not bypass the same freshness, India eligibility, and experience gates.

## Freshness And 0-4 Quality Rule

The live cache is a fresh-job cache, not an archive.

- Cache writes now keep only `hot`, `fresh`, `recent`, and newly discovered jobs.
- `older` jobs are not stored as cache-eligible rows.
- Posted dates older than the fresh window are marked stale, even if the source
  still returns the job.
- Preview and Telegram should rank true 0-4 evidence above generic open-level
  roles for 0-4 users.
- Senior ladder signals such as `L4`, `P4`, `IC4`, `L5`, `P5`, `IC5`, staff,
  principal, lead, architect, and explicit 5+ YOE remain hidden from 0-4 users.
- Level-two/early-mid titles such as Software Engineer II, SDE II, L2/L3, P2/P3,
  IC2/IC3, and Applied Scientist II can remain eligible for 0-4 when no senior
  requirement is present.

## 2026-07-12 Junior Supply Sprint

Junior supply must grow through verified direct sources, not by sending API jobs
directly.

Discovery refresh:

- `scripts/discover-junior-source-leads.js` now supports `ycIndia` and
  `hnWhoIsHiring` as discovery-only channels.
- `workAtStartupJson` is probed as a discovery-only channel. If the
  `workatastartup.com/jobs.json` endpoint returns valid JSON, it can create
  company leads. If it returns HTML, 404, or non-JSON, it is marked skipped and
  nothing enters trusted delivery.
- YC India is parsed from the official YC jobs page and remains discovery-only
  because it includes senior, visa-restricted, and older jobs.
- Hacker News Who Is Hiring is parsed as discovery-only. If a comment has a
  careers/ATS link, that link is used as verification evidence; otherwise the
  company is not promoted automatically.
- Adzuna and Jooble remain lead discovery only.
- Personio is now supported as a direct ATS type for verified companies using
  public `*.jobs.personio.de/xml` feeds, but it is not a broad source. A
  company must still prove official careers ownership, India eligibility,
  freshness, and 0-4/open-level fit before promotion.

Verification results from the current sprint:

- API discovery refreshed: `777` raw jobs, `249` company leads.
- HN/YC startup discovery: `97` raw jobs, `47` company leads.
- HN/YC direct verification checked `4` startup leads and promoted `0`.
- API/direct verification checked current lead slices and promoted `0`.
- Current radar audit found one clean promotion: Canonical.

Canonical promotion proof:

- Official source: Greenhouse `canonical`
- Raw direct ATS jobs: `300`
- Strict India/global-eligible jobs: `76`
- Fresh strict jobs: `1`
- Fresh 0-4 match: `Graduate Software Engineer, Open Source and Linux,
  Canonical Ubuntu`
- Location: `Home based - Worldwide`
- Posted: `2026-07-10`
- Decision: promote from `remove_mvp` to `keep_watch`

Do not promote companies from the junior lead queue unless direct careers/ATS
verification proves fresh India-valid 0-4/open-level jobs.

## Junior Supply Factory

The junior lane now has a repeatable evidence workflow.

Commands:

```powershell
npm run junior:discover
npm run junior:verify
npm run junior:audit-companies
npm run junior:gold
npm run junior:proof
npm run junior:pipeline
```

What each step means:

1. `junior:discover` finds company leads from Adzuna, Jooble, YC India, and HN
   Who Is Hiring. These are not sendable jobs.
2. `junior:verify` checks whether those leads have official careers/ATS proof.
3. `junior:audit-companies` checks known radar companies for fresh 0-4 supply.
4. `junior:gold` builds the Junior Gold Registry from all evidence reports.
5. `junior:proof` builds the daily supply proof that answers whether the 0-4
   lane is strong enough today.
6. `junior:pipeline` summarizes the full supply factory: discovery channels,
   verification decisions, Gold/Silver progress, and remaining gap to the first
   30 proven junior-producing companies.

Current proof after the first factory run:

- Gold companies: `1`
- Silver companies: `8`
- Watch companies: `51`
- Trusted fresh junior samples: `15`
- Engineering 0-4 samples: `8`
- Sales/Growth 0-4 samples: `7`

Gold means repeat evidence. Silver means at least one trusted fresh junior sample.
Watch means there is useful India/direct-source signal, but not enough fresh 0-4
proof yet.

This is the new supply target:

- First target: `30` Gold/Silver junior-producing companies.
- Strong target: `50-100` repeat junior producers.
- Do not chase `1000` companies until the first `30` are proven.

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

## 2026-07-09 Fresher / 0-4 Supply Lane

Problem:

- After stricter senior filtering, Telegram quality improves but fresher/0-4
  volume can drop because senior jobs no longer slip through.
- The old source query mix was mostly generic engineering terms. It did not
  actively ask sources for fresher labels.

Changes:

- Added `Fresher / Associate Engineer` as a first-class role.
- Added matching support for:
  - Associate Software Engineer
  - Junior Software Engineer
  - Software Engineer I / SDE I
  - Graduate Engineer Trainee
  - Trainee Software Engineer
  - Entry-level Software Engineer
  - Implementation Engineer
- Updated live India source queries to interleave core engineering terms with
  fresher terms, instead of relying only on downstream filtering.
- Kept senior rejection strict for 0-4:
  - 5+ / 6+ years
  - Senior / Staff / Principal
  - Tech Lead / Lead
  - SDE III / Software Engineer III

Product rule:

- Fresher supply must come from real source access and junior-friendly titles,
  not by letting senior jobs pass.
- Measure this lane separately before tightening into 0-2, 2-4, and 2-6
  experience buckets.

## 2026-07-09 Radar Supply Expansion: Fresher-Friendly Direct ATS

Targeted public ATS checks were run before promotion.

Promoted to live ProductCompanyRadar:

- CloudSEK
  - ATS: Greenhouse
  - Slug: `cloudsek`
  - Proof: 31 raw jobs, 15 radar candidates, 11 strict India candidates
  - Fresher/0-4 proof today:
    - SDE 2 - Fullstack, Bengaluru
    - SDE - Backend - Intern, Bengaluru
    - SDE Intern - Frontend, Bengaluru
- ClickHouse
  - ATS: Greenhouse
  - Slug: `clickhouse`
  - Proof: 166 raw jobs, 124 radar candidates, 13 strict India candidates
  - Fresher/open-level proof today:
    - Core Software Engineer (C++) - Remote, India
    - QA Engineer - Core Database - Remote, India

Rejected for live promotion:

- Mattermost: public ATS works, but strict India/fresher proof was 0.
- Remote: public ATS works, but strict India/fresher proof was 0.

Product rule:

- Promote only sources that prove direct ATS access and strict India-valid jobs.
- For the fresher lane, prefer companies producing Associate/SDE I/Intern/
  Software Engineer I/II/Open-Level roles.
- Do not add a company only because it has many global jobs.

## 2026-07-09 Junior Company Supply Audit

Added a report-only audit:

```powershell
node scripts\audit-junior-company-supply.js
```

Purpose:

- Find which verified/company-radar sources actually produce 0-4/fresher jobs.
- Count unique jobs by URL, not one job repeated across multiple profile matches.
- Separate raw volume from usable junior supply.
- Keep partial reports while long public ATS checks are running.

High-signal slices checked:

- First 24 global/product companies:
  - Fresh unique junior jobs: 0
  - Signal: many India jobs exist, but this batch is too senior-heavy or stale
    for solving the fresher problem.
- India startup/Keka/product slice:
  - Razorpay: 1 fresh unique junior/open-level job, 2 unique junior matches.
  - CloudSEK: 3 unique junior matches, but currently stale/archive.
  - Attentive.ai: 2 unique junior matches, but currently stale/archive.
  - Signzy: 2 unique junior matches, currently stale/archive despite fresh
    India jobs.
  - Loop Health: 2 unique junior matches, mostly older/archive.
  - Glance, GoKwik, Teachmint, Druva: India jobs exist, but current openings are
    senior-heavy for the 0-4 lane.
- Startup/global-India slice:
  - Sarvam AI: 1 fresh unique junior/open-level job, 7 unique junior matches.
  - ClickHouse: 2 unique junior/open-level India remote matches, currently
    stale/archive.
  - Paytm and Uniphore: senior-heavy for 0-4 right now.

Decision:

- The fresher/0-4 bottleneck is source composition, not only filtering.
- Keep the 0-4 senior rejection strict.
- Expand supply by hunting companies with repeat junior signals:
  - SDE Intern
  - Associate Software Engineer
  - Software Engineer I / II
  - QA Engineer I
  - Forward Deployed Engineer
  - Implementation Engineer
  - Product Support Engineer
  - Sales / Growth Associate
- Do not promote broad global companies just because they produce hundreds of
  jobs. They must produce fresh, India-valid, junior/open-level direct ATS jobs.

Useful reports:

- `reports/junior-company-supply-0-12.json`
- `reports/junior-company-supply-12-24.json`
- `reports/junior-company-supply-46-60.json`
- `reports/junior-company-supply-74-84.json`

## 2026-07-10 Junior Source Radar: Freshteam + GTM 0-4

Problem:

- The 0-4/fresher lane was still thin after strict senior filtering.
- The first junior audit measured engineering/QA well, but missed junior GTM
  roles such as SDR, BDR, inside sales, growth associate, and marketing
  associate.
- Some Indian companies use Freshteam, which was previously visible only as an
  unsupported ATS signal.

Changes:

- Added `freshteam` support to ProductCompanyRadar for public
  `company.freshteam.com/jobs` boards.
- Added watch-only Freshteam candidates:
  - Locus
  - Ninjacart
- Expanded the junior supply audit to include:
  - Sales / Business Development 0-4
  - Marketing / Growth 0-4
  - SDR / BDR / inside sales / growth associate / marketing associate signals

Proof:

- Locus Freshteam fetch works: 13 raw jobs, 8 radar candidates, but current
  roles are senior-heavy (`SDE-3`, `Senior Security Engineer`, `Staff Engineer`,
  `Staff SDET`, `SVP Engineering`).
- Ninjacart Freshteam currently returns 0 parseable jobs.
- Apna has one junior GTM match: `Inside Sales Associate`, but freshness is
  unknown, so it stays out of live promotion.
- Signzy now shows a fresh junior GTM match:
  `Business Development Specialist - US`, Gurugram.
- Razorpay still shows a fresh junior/open engineering match:
  `Full Stack Builder`, Bengaluru.

Decision:

- Freshteam is useful as a source capability, but Locus/Ninjacart are not live
  junior supply today.
- Do not promote Freshteam companies unless they prove fresh, India-valid,
  junior/open-level roles.
- Keep the 0-4 senior gate strict. More supply must come from better companies,
  not from letting `SDE-3`, Staff, Principal, or Lead roles slip into the
  fresher lane.

Useful report:

- `reports/junior-company-supply-80-88.json`

## 2026-07-10 Verified ATS Candidate Audit

Problem:

- Verified ATS access is not the same as useful junior supply.
- Some jobs looked acceptable when only the first 500 characters of the ATS
  description were stored, but hidden requirements or location/time-zone notes
  can appear later in the posting.

Changes:

- ProductCompanyRadar now keeps deeper ATS job text for source gating:
  - Greenhouse
  - Ashby
  - Lever
  - Workable
  - Recruitee
  - SmartRecruiters
  - Keka fallback HTML
  - Workday lightweight text
- `verify-company-ats.js` now extracts and validates Freshteam boards such as
  `locus.freshteam.com/jobs`.
- `audit-junior-company-supply.js` can now audit verified ATS reports directly:

```powershell
$env:JUNIOR_SUPPLY_SOURCE="ats_reports"
node scripts\audit-junior-company-supply.js
```

Stricter result:

- Sarvam AI is a true junior/open-level winner today:
  - `Forward Deployed Engineer`, Bengaluru, fresh
  - `Business Development Representative`, Bengaluru, recent
- Signzy has a fresh junior GTM signal:
  - `Business Development Specialist - US`, Gurugram, fresh
- BrowserStack has multiple junior GTM matches:
  - `Sales Development Representative`, Mumbai Remote
  - Freshness is unknown from Workday, so this is useful but should not be
    treated as "fresh today" proof.
- Sourcegraph looked promising before deeper text scanning, but after checking
  the full posting text it is not a 0-4 junior winner today. It stays watch-only.
- Locus Freshteam is parseable, but current roles are senior-heavy.
- Ninjacart Freshteam currently has no parseable jobs.

Decision:

- Promote companies only when fresh/open-level proof survives deeper text
  scanning.
- Verified ATS access alone is not enough.
- Unknown freshness can be backup supply, not the top "Apply Today" lane.

Useful reports:

- `reports/junior-source-ats-startup-0-50.json`
- `reports/junior-source-ats-startup-50-50.json`
- `reports/junior-source-ats-startup-100-50.json`
- `reports/junior-source-supply-ats-reports-0-45.json`
- `reports/junior-source-supply-ats-reports-22-47.json`
- `reports/junior-company-supply-sourcegraph.json`

## 2026-07-10 API-Led Junior Source Discovery

Added a discovery-only source lab:

```powershell
node scripts\discover-junior-source-leads.js
```

Purpose:

- Use Jooble/Adzuna only to discover companies currently posting junior/0-4
  India jobs.
- Block staffing/training/recruiter noise.
- Produce a direct-ATS verification queue.
- Never send these API jobs directly to users.

Latest run:

- Raw API jobs: 579
- Scored junior/India jobs: 330
- Company leads: 229
- Report: `reports/junior-source-discovery-leads.json`
- Verification queue: `reports/junior-source-discovery-leads-verification-queue.txt`

Top company leads to verify for direct ATS/careers proof:

- Mastercard
- GE HealthCare
- Rocketwell Automation
- Honeywell
- Amgen
- Danaher
- Mondelez International
- Cigna Group
- Emerson
- Reliance Industries
- Maxwell Energy Systems
- American Express

Decision:

- These are not sendable sources yet.
- Each lead must pass:
  - official company careers page found
  - direct ATS or stable public career page found
  - fresh India-valid job found
  - 0-4/open-level fit survives strict senior filtering
- Only then can it move into ProductCompanyRadar/watchlist.

## 2026-07-10 Junior Lead Direct-Source Verification

Added a report-only verification sprint:

```powershell
node scripts\verify-junior-source-leads.js
```

Purpose:

- Turn API-discovered company leads into evidence-backed source decisions.
- Follow lead sample links and outbound apply links when available.
- Detect direct ATS/career systems:
  - Greenhouse
  - Ashby
  - Lever
  - Workable
  - Recruitee
  - SmartRecruiters
  - Workday
  - Keka
  - Freshteam
- Validate the direct ATS payload before counting jobs.
- Score the direct jobs by strict India eligibility, freshness, 0-4/open-level
  fit, 2-6/core fit, Sales/Growth 0-4 fit, and senior lane fit.

Output:

- `reports/junior-source-lead-verification-report.json`
- sliced runs can write paths such as:
  `reports/junior-source-lead-verification-report-10-20.json`

Important safety rule:

- API jobs remain non-sendable.
- A validated ATS slug from a company-name guess is not enough for automatic
  promotion.
- Such rows are marked `manual_confirm_*` until the official company careers
  page confirms the same ATS source.

First proof runs:

- Slice 0-10:
  - 10 leads checked
  - 10 rejected because no verified direct source was found
  - Signal: top API leads like Mastercard, GE HealthCare, Honeywell, and
    similar enterprise rows are not automatically useful for the moat.
- Slice 10-30:
  - 20 leads checked
  - 1 `manual_confirm_keep_watch_candidate_junior`
  - 1 `manual_confirm_watch_candidate`
  - 3 `watch_stale_or_unknown_freshness`
  - 15 rejected for no verified direct source

Best candidate from the slice:

- Point72
  - Direct source: Greenhouse `point72`
  - Direct jobs: 238
  - Strict India jobs: 40
  - Fresh strict India jobs: 3
  - 0-4/open-level matches: 2
  - Fresh 0-4/open-level matches: 1
  - Decision: `manual_confirm_keep_watch_candidate_junior`
  - Manual confirmation required before live promotion because the ATS source
    was found by validated slug probing, not from an official careers page link.

Watch-only candidates from the slice:

- Flatgigs
  - Workable `flatgigs`
  - 10 direct jobs
  - 2 strict India jobs
  - 1 0-4 match
  - Decision: `manual_confirm_watch_candidate`
- Maxwell Energy Systems
  - Workable `maxwellenergy`
  - 1 strict India job
  - freshness/junior proof not strong enough
- E2logy
  - SmartRecruiters `e2logy`
  - 1 strict India job
  - freshness/junior proof not strong enough
- Backblaze
  - Greenhouse `backblaze`
  - 1 strict India job
  - no junior proof in this slice

Decision:

- API-led discovery is useful, but inefficient.
- It should be treated as a company-lead miner, not a source of trusted jobs.
- The next highest-value step is manual official-careers confirmation for
  `manual_confirm_*` candidates, then promotion only if the official careers
  page points to the same working ATS and the direct jobs survive the strict
  India + experience-lane audit.

## 2026-07-10 Manual Careers Confirmation: Point72 / Flatgigs

Point72 was manually confirmed and promoted.

Official proof:

- Official careers site: `https://careers.point72.com/`
- The official careers page includes:
  - `Browse Open Roles`
  - `Internships`
  - `Early Career`
  - `Bengaluru, India`
  - `Technology & Engineering`
- The Greenhouse board `boards.greenhouse.io/point72` redirects into the
  official Point72 careers experience.

Repo-code proof before promotion:

- ATS: Greenhouse `point72`
- Raw direct jobs: 237
- Radar candidates: 104
- Strict India jobs: 40
- Fresh strict India jobs: 3
- 0-4/open-level matches: 2
- Fresh 0-4/open-level matches: 1
- Fresh junior/open sample:
  - `SDLC engineer`, India, posted 2026-07-09

Promotion:

- Point72 added to ProductCompanyRadar as `keep_watch`
- India hiring marked `verified`
- Remote policy set to `india_or_global_ok`

Flatgigs was not promoted.

Reason:

- Workable `flatgigs` exists and returns jobs.
- The audit found 10 direct jobs, 2 strict India jobs, and 1 0-4 match.
- But no clean official company careers page was confirmed.
- Decision: keep out of live radar until official careers ownership is proven.

Product rule:

- A working ATS slug alone is not enough.
- Official company careers proof is required before promotion, even when direct
  jobs look useful.
## 2026-07-13 Fresh Junior Supply Engine Update

Goal stayed strict: do not add job-board/API jobs directly. Use discovery only to
find companies, then promote only direct ATS/company sources that prove fresh
India-valid roles.

Changes:

- Added startup priority verification flow:
  - `npm run startup:radar`
  - `REGISTRY_SOURCE=startup_priority npm run startup:verify-priority`
- `verify-company-ats.js` can now verify the scored startup priority queue from
  `reports/startup-lead-radar.json` instead of following seed-file order.
- `audit-junior-company-supply.js` now reads
  `phase6-ats-startup-priority-*.json` reports so newly verified startup ATS
  sources can be audited for junior supply before promotion.
- Added relative ATS posted-date parsing for labels such as `Posted 3 Days Ago`.
  This fixed Workday-style freshness where BrowserStack jobs were previously
  treated as unknown freshness.
- Promoted only `Nanonets` to live `keep_watch` after direct Greenhouse proof:
  - raw jobs: `17`
  - strict India jobs: `6`
  - fresh strict jobs: `2`
  - sample fresh role: `AI Sales Engineer`, Bengaluru, direct ATS, fresh

Rejected/held:

- Top `find_ats_now` startup slice did not produce supported public ATS access
  yet, so no blind promotion.
- Attentive.ai, Supabase, Locus, Scrut, and others remain watch/report-only until
  they show fresh 0-4/open-level value strong enough for delivery.

Product rule:

> More supply is useful only when it increases fresh, direct-company,
> India-valid jobs worth applying to today.

## 2026-07-14 Global Remote India Eligible Radar

Existing live source wiring was checked end to end.

- `agent.js` still contains old generic RemoteOK, Himalayas, and Remotive
  fetchers, but they are not in the live `fetchAllJobs` cache path.
- The live cache path currently runs ProductCompanyRadar, RemotiveIndia,
  TheMuseIndia, and AdzunaIndia.
- Keep it that way. Do not re-add generic global remote boards directly to
  cache or Telegram.

Added report-only global discovery by reusing the junior discovery pipeline:

- Command: `npm run global:discover`
- Channels: `RemoteOKGlobal`, `HimalayasGlobal`, `RemotiveGlobal`
- Output: `reports/global-remote-india-leads.json`

Product rule:

- Global remote boards are company/job lead discovery only.
- Reject country-scoped roles: US-only, UK-only, Europe-only, Canada-only,
  Australia-only, LATAM-only, work-auth/visa-restricted roles.
- Reject false India matches like `Indiana`.
- Keep only product lanes: engineering, AI/data, QA, implementation/product
  support, sales, growth, and marketing.
- Only promote a company if later ATS verification proves direct source +
  India/open remote + fresh 0-4/open-level value.

First clean run:

- Raw leads: `11`
- Scored leads: `3`
- Companies ready for ATS verification: `0`

Decision:

- RemoteOK/Himalayas/Remotive global feeds are useful as a periodic discovery
  check, but the current signal is too weak to become a live source.
- If these boards reveal a strong company later, verify the official careers/ATS
  page and promote the company into ProductCompanyRadar instead of sending the
  job-board result.

## 2026-07-14 Junior / Global Supply Sprint

Goal:

- Increase fresh 0-4/open-level supply without turning NextOffer into a generic
  job board.
- Use APIs and remote boards only for discovery.
- Promote nothing unless direct ATS/company proof shows fresh India-valid jobs.

Discovery results:

- Global remote discovery:
  - raw leads: `7`
  - scored leads: `3`
  - companies ready for ATS verification: `0`
  - decision: keep RemoteOK/Himalayas/Remotive global as periodic discovery
    only; not live cache sources.
- Junior discovery:
  - raw jobs: `668`
  - scored jobs: `327`
  - company leads surfaced: `243`
  - verification queue: `78`
  - channel proof:
    - AdzunaIndia: `432`
    - Jooble: `136`
    - YC India: `15`
    - HN Who Is Hiring: `85`
    - WorkAtAStartup JSON: skipped with `HTTP 406`

Verification results:

- Junior verification slice `0-25`:
  - checked/written: `20`
  - manual keep-watch junior candidates: `2`
  - rejected no strict India jobs: `2`
  - rejected no verified direct source: `16`
  - useful companies found: Point72 and Stripe, both already known/promoted.
- Junior verification slice `25-50`:
  - checked: `21`
  - manual keep-watch candidate: `1`
  - manual watch candidate: `1`
  - rejected no strict India jobs: `2`
  - rejected no verified direct source: `17`
  - Granica had fresh strict India proof but no 0-4 proof; Veeva had junior
    history but no fresh junior proof. Do not promote for the junior lane yet.
- Startup priority verifier:
  - checked: `25`
  - working ATS patterns found: Keka, Ashby, Greenhouse, Freshteam, Lever,
    Workable
  - many top unknown startup leads still have no supported public ATS detected.

Junior company supply audit:

- ATS report audit slice `12-37`:
  - junior gold: `1`
  - junior watch: `9`
  - senior heavy: `7`
  - jobs exist but not junior fit: `7`
  - no jobs: `1`
- Best fresh junior/open signal:
  - BrowserStack: `2` fresh junior/open samples
  - WebEngage: `1` fresh junior/open sample
  - Nanonets: `1` fresh junior/open sample
  - GoKwik: `1` fresh junior/open sample
  - Signzy: `1` fresh junior/open sample

Pipeline result:

- Junior Gold/Silver companies: `13`
- First target: `30`
- Remaining to first target: `17`

Product decision:

- No new global-remote company was promoted in this sprint.
- The strongest supply still comes from verified direct ATS companies, not
  generic remote boards.
- Next sprint should focus on official careers/ATS verification for new
  startup/product companies, especially Keka/Freshteam/Workday/Greenhouse/Ashby
  companies with fresh 0-4/open-level India roles.

## 2026-07-14 Startup Careers Verification Sprint: First 50

Goal:

- Verify the next 50 startup/product company careers pages before adding any
  company to live ProductCompanyRadar.
- Count only a working public ATS board as source proof. A company name,
  funding signal, or job-board listing is not enough.

Results:

- Official careers pages checked: `50`
- Working public ATS boards found: `11`
- Confirmed ATS mix: Greenhouse, Ashby, Lever, Keka, and Workday.
- Examples with direct source proof: Attentive.ai, Regrello, Yugabyte,
  BrowserStack, Notion, Vercel, Sarvam AI, Sourcegraph, Grafana Labs, Sentry,
  and Temporal.
- Rapido and Moneyview show Darwinbox signals, but no clean public job payload
  is available yet. They remain discovery leads, not live sources.

Fresh 0-4 quality check:

- The first completed direct-board checks found no fresh 0-4 match to promote:
  Attentive.ai and Yugabyte remain watch candidates; Regrello is currently not
  junior-fit.
- No company was auto-promoted. This protects the product from turning a broad
  startup list into noisy delivery.

Reporting improvement:

- `audit-junior-company-supply.js` now accepts
  `JUNIOR_SUPPLY_ATS_REPORT_FILES`, so a sprint can audit only its own ATS
  evidence instead of mixing historical reports.
- Sprint evidence: `phase6-ats-startup-leads-sprint-0-25.json` and
  `phase6-ats-startup-leads-sprint-25-25.json`.
- Focused quality report: `junior-company-supply-startup-sprint-50-fast.json`.

Next step:

- Continue with the next official-careers batch, prioritizing Keka, Freshteam,
  Workday, Greenhouse, and Ashby companies with an India office or an explicit
  India/global-remote hiring signal.

## 2026-07-15 Startup Careers Verification Sprint: Next 50

Goal:

- Continue source expansion for fresh India-valid 0-4/open-level supply.
- Keep a company out of live delivery unless it proves repeated direct ATS
  value, not simply an active careers page.

Direct ATS proof:

- Second 50 careers pages checked: `50`
- Working direct boards found: `16`
- Global/product boards: Docker, 1Password, Oyster, Supabase, Netlify, Render,
  Twingate, Pinecone, Baseten, LangChain, and SigNoz.
- India-product boards: Hevo Data (Lever), Scrut Automation (Keka), Open
  Financial Technologies (Keka), Signzy (Keka), and Loop Health (Keka).

Fresh junior audit of the confirmed India-product boards:

- Signzy: 45 direct jobs, 36 strict India-valid, 4 junior/open matches, and
  `1` fresh junior/open match. Keep as `junior_watch`; it does not yet show
  enough repeated fresh junior supply for a stronger promotion.
- Scrut Automation: 6 direct jobs, 4 strict India-valid, 2 junior/open matches,
  `0` fresh junior matches. Keep as watch.
- Loop Health: 32 direct jobs, 15 strict India-valid, 4 junior/open matches,
  `0` fresh junior matches. Keep as watch.
- Hevo Data: 40 direct jobs, 33 strict India-valid, but only 1 junior/open
  match and `0` fresh junior matches. Keep as watch.
- Open Financial Technologies: 1 direct India-valid job, senior-heavy. Do not
  promote.

Decision:

- No new company was promoted from this batch.
- The batch increased verified source coverage, but it did not create enough
  fresh 0-4 supply to justify weaker quality rules.
- Continue the company-verification sprint; target the remaining India-office
  and explicitly India/global-remote companies, then promote only a company
  that repeatedly shows fresh direct junior/open roles.

## 2026-07-15 India Product Company Verification: 25-Company Slice

High-signal India product companies checked:

- Murf AI, Zepto, Porter, Apna, ShareChat, Pocket FM, CRED, Acko, Cashfree,
  InMobi, Glance, MoEngage, WebEngage, Capillary, LeadSquared, Exotel, Gupshup,
  Locus, FarEye, Shipsy, Netradyne, Fyle, Nanonets, Wysa, and Pixis.

Direct ATS proof:

- Glance: Greenhouse, 38 jobs
- WebEngage: Keka, 18 jobs
- Locus: Freshteam, 12 jobs
- Nanonets: Greenhouse, 17 jobs
- Porter, LeadSquared, and FarEye expose Darwinbox signals only; no clean
  public job payload is available yet.

Junior/freshness result:

- Glance has 23 strict India-valid roles but is senior-heavy with `0` fresh
  junior/open matches. It must not influence 0-4 delivery volume.
- WebEngage and Nanonets were already proven watch sources with small fresh
  junior signals; this verification did not create a new source.
- Locus is a working Freshteam source, but it has not proven fresh junior supply
  in the current audit window.

Decision:

- No new company promoted from this slice.
- The live 0-4 product remains strict. Direct jobs are not enough; each source
  must repeatedly produce fresh junior/open roles before it can improve user
  delivery.

## 2026-07-15 Source Access Diagnosis: Darwinbox and Custom Careers Pages

Why jobs appear to be missing:

- Many high-signal Indian companies do have careers pages, but a careers page
  is not automatically a public, machine-readable jobs source.
- The current trusted radar can read public Greenhouse, Ashby, Lever, Keka,
  Freshteam, Workday, and other supported boards. It intentionally does not
  invent job data from an inaccessible or ambiguous careers page.

Darwinbox decision: `NO-GO`

- The official Darwinbox recruitment APIs require authenticated customer access;
  there is no universal free public job-list endpoint.
- Official careers-page discovery found real Darwinbox tenants for Porter,
  Moneyview, LeadSquared, FarEye, and Rapido.
- The public endpoint probe found `0` usable job payloads across all five.
- FarEye initially looked positive because Darwinbox returned a large generic
  marketing page. The probe now rejects that false-positive shell.
- Do not build a Darwinbox fetcher or add its tenants to live delivery.

Official-careers structured-data experiment: report-only

- Added `scripts/probe-official-careers-structured-data.js`.
- It checks an official careers page for public `JobPosting` JSON-LD and direct
  job-page links. Google requires `JobPosting` markup to represent the real,
  single job page and include the original posted date, so it can be a
  high-trust direct-source signal when present.
- First 15 India-product careers pages produced `0` public JobPosting records.
  PhonePe and CleverTap expose official openings pages but not a public job data
  payload in their server-rendered HTML.

Product decision:

- Do not reintroduce generic job boards to make the count look larger.
- Do not build a Darwinbox fetcher.
- Continue to grow the radar only from public, company-owned job sources that
  provide real location, description, and freshness evidence.
- The next discovery sprint should prioritize companies already using a
  supported public ATS, and companies whose individual official job pages prove
  `JobPosting` data before any live integration is built.

## 2026-07-15 Exact Public ATS Junior Hunt: No Guesswork

The legacy board-slug list is not a source inventory. A first 50-board probe
returned zero jobs for 47 guessed slugs. Do not use guessed Greenhouse, Ashby,
Lever, or Workable slugs to grow the radar.

New rule for junior source discovery:

1. Find an exact public ATS board from an official company careers page or a
   current direct job URL.
2. Fetch the board live and apply India location and freshness rules.
3. Automatic promotion requires official-careers ownership proof plus a fresh
   role with explicit junior evidence (Associate, Intern, Software Engineer I,
   or a verified early-career experience requirement).
4. A fresh plain `Software Engineer` role with no stated experience is an
   `manual_open_level_review`, not an automatic source promotion.

Added report-only tooling:

- `scripts/hunt-junior-public-ats.js` accepts
  `JUNIOR_ATS_HUNT_EXACT_FILE` and writes only an audit report. It never writes
  to the live cache.
- `scripts/junior-public-ats-exact-leads.json` holds the small, evidence-backed
  lead batch. It is not a live watchlist.
- `reports/junior-public-ats-hunt-exact-batch-1.json` is the current evidence.

Batch 1 result:

- Ontic: official career page points to its Ashby board; 15 direct jobs, six
  India-valid, and one fresh Software Engineer role in Noida/Pune posted on
  2026-07-13. Its experience requirement is not stated, so it remains manual
  open-level review and is not promoted yet.
- Veeva: 794 direct Lever jobs and clear 1-2 year India engineering history,
  but zero fresh junior jobs today. Watch only.
- Comprinno: 27 direct Keka jobs and India junior hiring history, but zero
  fresh junior jobs today. Watch only.
- Kobie: 24 direct Lever jobs and Bengaluru hybrid 3+ year engineering
  history, but zero fresh 0-4 jobs today. Watch only.
- Juniper Square: no current India-valid direct roles. Ignore.

Freshness and work-mode correction:

- A generic use of the word `remote` in a job description can no longer turn an
  India office job into `Remote India`. Remote now requires the location field
  or an explicit `Remote India`, `India remote`, `work from home`, or `WFH`
  claim. This preserves India onsite/hybrid supply while keeping badges honest.
- Added a regression test for a Noida/Pune office role whose description merely
  mentions remote stakeholders. The test suite passes 55/55.

YC / Work at a Startup discovery check:

- YC India returned 15 roles in this run but no junior India company lead passed
  the discovery score.
- `https://www.workatastartup.com/jobs.json` returned HTTP 406 instead of JSON
  on 2026-07-15. Do not build a live source around that claimed endpoint.
- YC remains discovery-only. It can suggest companies, but direct company ATS
  verification remains the only path into NextOffer delivery.

Next batch:

- Continue exact ATS discovery for companies with an India office or explicitly
  India/global-remote policy, targeting Keka, Freshteam, Workday, Greenhouse,
  Ashby, and Lever.
- Add no generic board as a live delivery source and do not revisit Darwinbox.

## 2026-07-15 Junior Source Growth: Exact Batch 2 and Watchlist Refresh

The source-growth target remains 13 proven junior producers, then 30, then 50.
That count is evidence-based; it is not the number of company names in a file.

Exact public ATS batch 2:

- AHEAD was tested through `lever:thinkahead`. The board returned 114 direct
  roles, including 40 India-valid roles and junior hiring history. Its official
  careers page did not expose that exact Lever board, so the source was removed
  from the candidate list. It is not eligible for live delivery.
- Ontic remains manual open-level review: official Ashby ownership and a fresh
  India role are proven, but the role does not state junior experience evidence.
- Veeva, Comprinno, and Kobie remain watch-only. Each has direct board and
  historic junior evidence, but no fresh junior role in this audit window.

Existing public-ATS watchlist refresh:

- Audited all 24 `watch` sources with `scripts/audit-junior-company-supply.js`
  using the new report-only `JUNIOR_SUPPLY_REGISTRY_STATUSES` selector.
- Results: 3 `junior_watch`, 13 `jobs_exist_not_junior_fit`, 5 `senior_heavy`,
  and 3 `no_jobs`. No company produced a fresh 0-4 India-valid role today.
- Attentive.ai, Supabase, and Scrut Automation have junior history but their
  current junior/open roles are not fresh. They stay watch-only.

Decision:

- No source was promoted to live delivery from this work. That is correct: a
  source earns promotion only through fresh, direct, India-valid junior output.
- Keep the live cache and Telegram rules unchanged.
- Repeat exact official-ATS discovery in small batches, then run this same
  report-only audit. Do not turn custom careers pages, generic boards, or
  unconfirmed slugs into data sources.

## 2026-07-15 Global Remote India Sprint: Direct ATS Only

Goal: expand beyond Indian companies only when a global company explicitly hires
in India or has a real India-eligible remote policy. Generic remote-board rows
remain discovery leads; they are never delivered to users.

Verified global-company findings:

- Skyflow: its official careers page confirms the public Ashby board. The board
  has three India-valid roles, including Remote - India engineering, but no
  fresh 0-4 role in the current window. Watch only.
- CertifID: its official careers page confirms the public Lever board and
  previously exposed Remote - India engineering roles. The live Lever API now
  returns zero active jobs, so it is dormant and not a source.
- Netomi: its official careers page confirms `lever:netomi`. The live board
  has 30 direct roles, 19 India-valid, and five junior-style engineering roles
  including Remote - India SDE I Backend, SDE I Full Stack, and SDET I.
  Their ATS timestamps are March-May 2026, so all are archived. Do not send or
  promote them despite their strong titles.
- PlayPower Labs has live India-only remote roles visible on Ashby, including a
  fresher Software Engineer role, but no official careers-page link to that
  exact board has been confirmed. Keep it as a discovery lead, not a source.

Decision:

- No global company is added to the live radar from this sprint yet.
- Search-engine crawl time is never freshness. The ATS posted timestamp is the
  source of truth.
- A global company earns promotion only when its official careers page proves
  the exact public board and the live board produces a fresh explicit
  India-remote or India-eligible job.

## 2026-07-15 Remote India Exact ATS Batch: Freshness First

The exact-company candidate list is report-only. It is not a live radar list.
Each candidate must prove all of the following before a deliberate registry
promotion: official careers ownership, exact public ATS board, explicit
India-remote eligibility, and a current ATS timestamp.

Audit improvements:

- The verifier now records fresh India-valid roles separately from junior
  matches, so a useful experienced-hire source is not incorrectly labelled as
  useless just because it has no 0-4 role today.
- A targeted verifier mode (`JUNIOR_ATS_HUNT_TARGETS`) lets one exact board be
  checked without a slow unrelated ATS board blocking the report.
- These are evidence labels only. They cannot add a company to live cache or
  Telegram delivery.

Current findings:

- Ontic's official Ashby connection is confirmed. It has a fresh Software
  Engineer role posted 2026-07-13, but it is India onsite (Noida/Pune), not
  Remote India. It remains out of the Remote India live lane.
- Confluent was added to the exact evidence queue as `ashby:confluent`. Its
  live board currently has 32 direct roles and two India-remote roles, but
  neither is fresh. Its careers page returned HTTP 429 during this verification,
  so ownership must be rechecked later. Do not promote it.
- Netomi retains historical Remote India SDE I evidence, but its jobs are
  stale. It remains watch-only.

Decision: no company was promoted from this batch. This is correct. The next
batch targets only official public ATS boards that can prove a newly posted
Remote India role; stale, onsite, restricted-country, or ownership-unverified
jobs never enter live delivery.
