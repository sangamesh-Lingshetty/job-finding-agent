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
- Oracle Cloud Candidate Experience
- Official company `JobPosting` JSON-LD, when the company-owned careers page
  exposes a real posted timestamp and direct official job URL

## 2026-07-17 Supply Expansion Rule

The ProductCompanyRadar was expanded with exact ATS boards from evidence-backed
India/global-India hiring leads, not generic job-board feeds.

Promoted live `keep_watch` sources from this sprint:

- Kobie
- Comprinno
- Skyflow
- LiveKit
- Zeta
- Karat
- Precision Medicine Group
- MariaDB
- AlphaSense

Kept as watch-only, not live delivery, because they were either noisy, empty,
or not yet strong enough today:

- Veeva Systems
- CertifID
- Veza
- Bugcrowd
- CertifyOS
- Harvey
- NETGEAR
- d-Matrix
- Reo.Dev
- FUTO
- Juniper Square

Read-only validation result for the promoted batch:

- 151 direct ATS jobs returned
- 139 radar-candidate jobs returned
- 89 strict India-valid jobs returned
- 1 clear Software Engineer 0-4 match returned today

This is useful for broader India-valid/senior/general supply, but it does not
solve the junior 0-4 bottleneck by itself. Future source expansion must keep
targeting companies that repeatedly produce fresh associate, SDE I/II, junior,
implementation, support, SDR/BDR, and growth roles.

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

- `Apply Today` means a direct ATS/company role with an explicit posted date no
  older than 48 hours. It must also pass India eligibility, experience, role,
  and score checks.
- `Good Backup` in the preview can show the same trusted job types through 7
  days old. It never includes unclear-location or stale archive jobs.
- Telegram has a stricter 4-day ceiling. It sends `Apply Today` roles first,
  then only direct, India-valid backup roles that still clear the profile gate.
- Cache writes keep only `hot`, `fresh`, `recent` (2-7 days), and newly
  discovered jobs. Jobs older than 7 days are marked stale even if the source
  still returns them.
- Preview and Telegram should rank true 0-4 evidence above generic open-level
  roles for 0-4 users.
- Senior ladder signals such as `L4`, `P4`, `IC4`, `L5`, `P5`, `IC5`, staff,
  principal, lead, architect, and explicit 5+ YOE remain hidden from 0-4 users.
- Level-two/early-mid titles such as Software Engineer II, SDE II, L2/L3, P2/P3,
  IC2/IC3, and Applied Scientist II can remain eligible for 0-4 when no senior
  requirement is present.

Source monitoring and live-job eligibility are separate on purpose. A company
with an official, exact ATS board and documented India 0-4 hiring history may
enter `keep_watch` so the next opening is detected. It does not count as fresh
junior proof, and its older roles still cannot enter cache, preview, or Telegram.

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

## 2026-07-17 Junior Monitoring Batch

Two exact company boards were added to `keep_watch` after source verification:

- Netomi: public Lever board `netomi`; active Remote India SDE I/backend/full-
  stack history, including documented 1-3 and 2-3 YOE requirements.
- Ontic: official India careers page and public Ashby board `Ontic`; documented
  0-2 engineering hiring in Pune/Noida.
- Redwood Software: official careers page links directly to Greenhouse
  `redwoodsoftware`; documented Associate Software Engineer hiring in Hyderabad.

Neither company had a current 0-4 role inside the fresh window on this audit.
They are monitors for the next fresh opening only. The cache freshness, India
eligibility, and seniority gates remain unchanged.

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

## 2026-07-15 Hirebase Discovery Proof: Rejected As A Live Source

Hirebase was tested only through its documented free first-page search API. It
was never added to the live cache or Telegram pipeline.

The report queried Remote India engineering, AI/ML, and sales/marketing lanes:

- 30 raw results returned.
- 22 were stale or had no usable timestamp under the 48-hour product rule.
- 2 were known aggregators (Jobgether).
- 5 were not direct supported ATS evidence.
- 1 apparent fresh Ashby lead was a staffing/recruiting intermediary (Hire
  Hangar), not the direct hiring company, and was rejected.
- Final official-careers verification queue: 0.

The report-only script `scripts/audit-hirebase-discovery.js` now rejects stale
rows, aggregators, recruiting agencies, non-direct ATS links, non-India remote
rows, and Workday tenant/company identity mismatches. Its output is
`reports/hirebase-remote-india-discovery-audit.json`.

Decision: do not integrate Hirebase into the live product and do not request an
API key or paid plan. It can remain an optional future company-lead discovery
tool, but direct official ATS verification remains the only supply path that
earns user trust.

## 2026-07-15 Radar Supply Gate: Baseline Before Company Growth

The claim that NextOffer has "only 26 companies" is not accurate enough to
drive an engineering decision. The repository currently contains a 110-company
watchlist, while 38 companies have earned `keep_watch` live-radar status. The
gap is proof, not a missing list of names.

New report-only tools:

- `scripts/audit-remote-india-radar-candidates.js` checks an existing candidate
  against all source gates: official careers-page ownership, exact public ATS,
  strict `india_remote_verified` or `global_india_eligible` location, and the
  48-hour freshness rule. It never writes cache rows, changes registry status,
  or sends Telegram messages.
- `scripts/discover-public-ats-from-careers.js` scans an existing unknown-ATS
  candidate's official careers page for a public ATS link. A discovery is only
  a lead. It still needs the promotion audit before a source can enter live
  delivery. Generic Greenhouse embed scripts are explicitly ignored.

Live 48-hour baseline (`reports/remote-india-radar-live-baseline.json`):

- 38 approved boards were checked.
- 25 fresh strict-Remote-India roles were present across seven companies.
- Four were early-career or open-level according to the existing experience
  classifier: three at Twilio and one at BrowserStack.
- Fresh roles came from Twilio (14), Zscaler (3), BrowserStack (2), GitLab (2),
  Airbnb (2), Canonical (1), and ClickHouse (1).

Candidate verification result:

- The first 20 existing `candidate` / `watch` boards yielded zero promotion
  candidates. Fifteen had broken or unproven Greenhouse board details; Jupiter,
  Locus, Ninjacart, and Open Financial Technologies had public boards but no
  current strict Remote India roles.
- A focused second batch of 20 India/startup/global candidates also yielded
  zero promotion candidates. Some had live direct boards, but none had a fresh
  strict Remote India role in this audit window.
- The 14 India-product companies with no configured ATS were checked through
  their official careers pages. No supported public ATS board was exposed.
  CleverTap exposes Darwinbox only; Darwinbox remains discovery-only until a
  stable public job payload is proven.

Decision:

- No company was promoted and no live source was added from these batches.
  That is correct behavior, not a failed cache or filtering problem.
- Do not grow the live list to 260 by adding names. A source counts only after
  it demonstrably increases fresh strict-Remote-India output, with priority on
  0-4/open-level roles.
- The next company lead must arrive with an official career URL and an exact
  public ATS board, then pass this same report-only gate. Generic remote APIs,
  unsupported ATS pages, stale jobs, and country-restricted remote roles stay
  out of live delivery.

## 2026-07-15 Junior Supply Unlock: SmartRecruiters And NielsenIQ

SmartRecruiters is now a verified direct-ATS lane, not a generic job board.
Its public Posting API provides a board listing and a public posting-detail
endpoint. NextOffer now fetches the detail only for India-relevant postings,
so experience, stack, direct-apply URL, and freshness are read from the actual
ATS job description rather than inferred from a title.

NielsenIQ promotion proof (`reports/junior-public-ats-nielseniq-verification.json`):

- NielsenIQ's official India careers page exposes the company SmartRecruiters
  board. Official ownership check: passed.
- The live board returned 100 current ATS postings, with 11 India-valid roles.
- Eight India roles were fresh under the 48-hour rule. Three fresh engineering
  roles are 0-4/open-level matches for the existing profile rules.
- The fresh engineering roles are Pune onsite and are labeled
  `india_onsite_verified`. They are never presented as Remote India.
- For a 0-4 Full Stack profile with Node.js, TypeScript, React, APIs, and
  JavaScript, the three fresh software roles scored 100, 100, and 88. Senior
  and non-engineering roles were rejected by the same matching rules.

Live registry decision:

- NielsenIQ is now `keep_watch` with `indiaHiring: verified` and an
  `india_only_until_verified` remote policy. It is a Product Company Radar
  source, not a Startup Radar source and not a remote-only claim.
- The source supplies direct SmartRecruiters job URLs. It does not deliver
  copied job-board rows or API search results.

Related checks:

- Altisource has official SmartRecruiters ownership and a 2-3 year Bengaluru
  full-stack role, but its source timestamp is May 2026. It remains out because
  freshness failed.
- Zeta has a fresh Bangalore internship on a public Lever board, but its
  official careers page does not expose that exact board and the title is too
  generic to call it an engineering match. It remains a non-live lead.

Next source work stays focused: find official SmartRecruiters, Keka, Freshteam,
Workday, Greenhouse, Ashby, or Lever boards that produce fresh India roles,
then promote one verified source at a time. The success metric is additional
fresh matched jobs, never a larger unverified company list.

## 2026-07-15 Exact Junior Lead Recheck

The complete report-only recheck (`reports/junior-public-ats-exact-leads-latest.json`)
covered all 13 evidence-backed junior leads after the SmartRecruiters work:

- One promotion candidate: NielsenIQ. It is already promoted through the proof
  above.
- Five sources remain watch-only because they have junior history but no fresh
  junior India role in this audit window: Comprinno, Kobie, Ontic, Skyflow, and
  Netomi.
- Two have India jobs that are not junior-fit, two have no India result, and
  three have a current board or ownership failure.

Decision: no second source was promoted merely to increase a count. Future
work must discover new official boards that can add fresh 0-4 India jobs, while
the watch-only sources continue to be rechecked by the normal radar.

## 2026-07-16 Product Radar Evidence Scorecard

Company count is no longer treated as proof of supply. The new read-only
`scripts/audit-product-radar-performance.js` checks the previous 14 days of
`ProductCompanyRadar` cache history and groups evidence by company.

For each company it records:

- Direct ATS jobs first observed in the window.
- Jobs first seen in the past 48 hours and seven days.
- Jobs that were fresh when NextOffer first found them.
- 0-4/open-level matches by Software, Backend, Full Stack, Frontend, and
  Sales/Growth profile.
- Remote, hybrid, and onsite supply separately, so onsite volume cannot be
  passed off as Remote India supply.

It returns a review recommendation only:

- `keep_producing`: at least two fresh 0-4 matches in the evidence window.
- `watch_producing`: one fresh 0-4 match.
- `watch_no_fresh_0_4_in_window`: no junior output after a full observation
  window.
- `insufficient_history`: not enough time has elapsed to judge the source.

The scorecard never modifies cache rows, live registry status, ranking, or
Telegram. GitHub Actions now runs it after each agent run and preserves the
result as a 30-day workflow artifact. Analytics failure is non-blocking: job
delivery continues, while the workflow makes the missing evidence visible.

## 2026-07-16 Official Careers JSON-LD Radar

Some companies publish individual job pages on their own careers domain instead
of using a public ATS board. NextOffer now has a narrow direct-source adapter
for those pages. This is not a generic web scraper and it is not a new live
job board.

The adapter accepts a job only when all of these are true:

1. It is parsed from Schema.org `JobPosting` JSON-LD on the approved official
   company domain.
2. It has a direct official application/job URL on that company domain. External
   job-board URLs are rejected.
3. It has a real `datePosted`, is within the same 48-hour freshness rule, and
   is not expired according to `validThrough` when that field is present.
4. It then passes the existing deterministic India location, role, and
   freshness cache gates before it can reach preview or Telegram.

Experience is not decided by this adapter. The existing profile filters still
apply after ingestion: 0-4 users reject verified senior requirements, while
4+ and senior users can receive valid senior roles. This keeps one trusted
source pipeline for both audiences without weakening either gate.

Report-only command:

```powershell
npm run jsonld:audit
```

It reads `data/company-seeds/official-jsonld-candidates.json` and writes
`reports/official-jsonld-radar-audit.json`. It never writes the cache, changes
registry status, or sends Telegram messages.

First batch result on 2026-07-16:

- Audited 10 existing India/product/global-remote company leads: CleverTap,
  PhonePe, CRED, Zepto, Sprinto, Multiplier, Yellow.ai, Observe.AI, MoEngage,
  and Cashfree Payments.
- Fresh official JSON-LD jobs found: `0`.
- Junior 0-4 matches: `0`.
- Senior 4+ matches: `0`.
- Live promotions: `0`.

Decision: retain the adapter and use it only for future official-careers leads
that prove the complete chain. Do not promote these ten companies from a
company name or a static careers page. The next source batch must still find
exact official job pages or public ATS boards with fresh India-valid evidence.

## 2026-07-16 Global India Exact-ATS Batch

Global remote boards remain discovery-only. The batch used their role/location
signals to find exact public company boards, then audited those boards directly.
No role from a remote board was sent or cached by that discovery step.

Freshness correction for Greenhouse:

- Greenhouse board-list `updated_at` can change when an employer edits an old
  opening. It is not treated as a posted date.
- ProductCompanyRadar now requests the individual Greenhouse job record for
  India and genuinely open-remote candidates and uses `first_published` only.
- If the individual record cannot be fetched, the job is omitted rather than
  being falsely marked fresh from `updated_at`.
- This applies to both 0-4 and senior users. Experience matching happens only
  after real freshness is established.

Report-only audit input:

```powershell
$env:JUNIOR_ATS_HUNT_EXACT_FILE='data/company-seeds/global-india-exact-ats-candidates.json'
node scripts\hunt-junior-public-ats.js
```

Audit decision:

- Promoted: `66degrees`.
  - Official careers page references its Greenhouse board.
  - 18 direct India engineering/AI jobs were verified.
  - Fresh proof: `QA Engineer (Databricks)`, Bengaluru, published 2026-07-15.
  - It is correctly labelled `India onsite`, not remote.
  - It is a `keep_watch` source with `india_only_until_verified`, so an
    unproven global-remote claim can never be inferred from the company.
- Not promoted: Karat, Precision Medicine Group, MariaDB, CertifID, Confluent,
  Bugcrowd, Veza, AlphaSense, and SupplyHouse.com. They were stale, lacked
  official-ATS ownership proof, had no matching role lane, or had no current
  direct jobs. They remain audit evidence, not user supply.

This is the promotion rule for global companies: exact official careers proof,
direct ATS proof, real first-published freshness, and an India-valid job. All
four are required before cache or Telegram delivery.

## 2026-07-16 India Exact-ATS Batch 3

This report-only batch checked six public Ashby boards discovered from official
company career pages. Generic search results were not used as user jobs.

- Promoted: `Skylo`.
  - Skylo's official careers page exposes its exact public Ashby board.
  - The board has 12 India-valid jobs and four real fresh roles dated July 15-16.
  - The fresh examples are senior QA and network reliability work in Bengaluru.
    They are suitable only for matching senior profiles, never used as proof of
    0-4 supply.
  - Ashby source normalization now preserves `workplaceType`. Skylo's job data
    says `Hybrid`, so the product labels these as `Hybrid India`, never Remote
    India or Onsite India.
  - Skylo is `keep_watch`, `indiaHiring: verified`, and
    `india_only_until_verified`. It has not proven a Remote India policy.

- Not promoted: CertifyOS, Harvey, NETGEAR, d-Matrix, and Reo.Dev.
  - They were stale, lacked a confirmed official-careers-to-board connection,
    or did not produce a matching fresh lane. Reo.Dev's fresh DevOps role was
    not promoted because its official careers page does not expose the exact
    Ashby board.

The report remains at `reports/india-exact-ats-batch-3-audit.json`. This batch
adds one real senior/hybrid source without weakening freshness, location truth,
or the junior gate.

## 2026-07-16 Decision Queue Alignment

Preview and Telegram now use one shared, deterministic decision queue. This is
not a new source or a cache-rule change: the live cache remains limited to
fresh jobs (at most 48 hours old or newly discovered in the same window).

The user-facing lanes are deliberately small:

- **Apply Today:** maximum five direct-company jobs, score at least 80, exact
  role family, verified India/global-open remote eligibility, eligible or
  open-level experience, and a strong Apply Window. A company can contribute
  at most two jobs.
- **Good Backup:** maximum five still-fresh, direct-company jobs that are
  valid but adjacent in role or India hybrid/onsite. They are visibly labelled
  as backup and are never sent as perfect matches.
- **Agent Report:** when fewer than three jobs clear Apply Today, the preview
  shows the real rejection counts for freshness, location, role, experience,
  and low signal. A short queue is therefore evidence of a strict decision,
  not a silent empty result.

Telegram now sends Apply Today only, using the same queue and the same
two-jobs-per-company cap. It does not send a recurring "no jobs" alert every
scheduled scan; no-message is better than alert spam. The website preview is
where the explanatory report lives.

This change deliberately does **not** add 3-7 day-old roles as backup filler
and does **not** lower any India location gate. Freshness and direct-source
truth remain more important than making the list look large.

## 2026-07-17 Delivery Proof Sprint

The next bottleneck is not another public job feed. The evidence scorecard had
only 27 fresh 0-4 matches across all tracked profiles in its 14-day window, so
NextOffer must not claim a guaranteed 5-10 perfect jobs per user per day.

The product promise remains: send a small number of new direct-company jobs
when they genuinely clear the user's gates. It is worth paying for only after
we can prove that promise for a narrow cohort, starting with India-based 0-4
Backend and Full Stack engineers.

Two correctness changes support this proof sprint:

1. The new-user Telegram first-run path now uses the same shared **Apply
   Today** queue as scheduled delivery. It is capped at five, direct ATS only,
   exact role only, remote India/global-open only, and two jobs per company.
   A signup can no longer receive a broader legacy batch that disagrees with
   preview or normal Telegram delivery.
2. The existing agent now writes a run-local delivery report after each
   scheduled scan. It reuses the queue and sent-job checks already performed
   for real delivery, so it does not add another database crawl. The report
   records fresh direct supply, source yield, source-posted-to-first-seen
   latency, new Apply Today/Good Backup counts per active user, and jobs
   blocked because that user already received them. It writes
   `reports/delivery-quality-latest.json` without changing cache rows, users,
   sent jobs, registry status, or Telegram.

The GitHub workflow preserves the report for 30 days after every agent run.
For seven consecutive days, review the report and actual Applied/Skip feedback
before adding another company batch. The source-expansion decision must be
based on additional **new Apply Today** jobs for target users, not raw board
volume. Wellfound and other generic job boards remain discovery-only unless a
supported partnership/feed and direct ATS verification are available.

## 2026-07-17 Free Daily Digest and Future Pro Alerts

Free is a single daily decision run at **08:30 IST**. It refreshes the strict
direct-company cache, removes stale or duplicate jobs, and sends each active
user up to five new **Apply Today** matches. It is a daily shortlist, not a
promise that every user will receive a message every day.

The two-hour scanner is not active for Free users. It is reserved for a future
Pro mode: poll approved direct ATS boards every two hours, deduplicate against
the cache and sent-job history, then alert a user only when a new job clears
the same strict Apply Today gate. Pro will sell speed, never extra noisy jobs.

## 2026-07-19 Codex Product Build: Radar Scout Command

The product now has one master report-only command for the source growth loop:

```powershell
npm run radar:scout
```

This command implements the product architecture:

```text
Scout -> Verify -> Promote -> Measure
```

What it does:

1. Measures the current approved ProductCompanyRadar supply for the target
   profile: `Software Engineer`, `0-4 years`, `India / Remote`.
2. Verifies a bounded batch of non-approved but exact/direct ATS candidates
   from the existing ProductCompanyRadar watch/candidate entries and exact ATS
   seed files.
3. Fetches direct ATS jobs only. It does not treat Wellfound, YC, Adzuna,
   Internshala, or any external search/API row as trusted delivery.
4. Runs the same preview decision queue used by the product, including senior
   rejection, India eligibility, 20-day preview lanes, and early-career fit.
5. Writes durable reports:

```text
reports/radar-scout/latest.json
reports/radar-scout/latest.md
reports/radar-scout/passed.json
reports/radar-scout/failed.json
reports/radar-scout/promotion-candidates.json
```

Promotion rule:

- `passed.json` means the company produced at least one live preview-qualified
  0-4 Software Engineer match from a supported direct ATS.
- `promotion-candidates.json` is a review queue, not an automatic registry
  edit.
- A company still enters `ProductCompanyRadar` only through an intentional code
  change after reviewing the direct ATS proof.
- `failed.json` must not be deleted. It is the repair backlog: dead ATS, stale
  boards, no India roles, no 0-4 matches, or wrong-role supply.

Useful bounded runs:

```powershell
# Default bounded scout
npm run radar:scout

# Check only specific companies or boards
$env:RADAR_SCOUT_TARGETS="Light & Wonder,Confluent,Drivetrain"; npm run radar:scout

# Increase/decrease verification batch size
$env:RADAR_SCOUT_VERIFY_LIMIT="50"; npm run radar:scout
```

Decision metric:

The source-growth decision is no longer "how many companies are in the file".
It is:

```text
How many additional preview-qualified 0-4 India Software Engineer jobs did a
verified direct source add?
```

This is the clean path to improve main job listings without polluting the
premium radar. Discovery APIs and startup lists can create leads, but only this
proof loop can promote supply.

## 2026-07-19 Codex Product Build: Best Jobs Shortlist

The agent now has a separate command for the actual best jobs list:

```powershell
npm run radar:shortlist
```

This is different from `radar:scout`:

- `radar:scout` answers which companies should be promoted or repaired.
- `radar:shortlist` answers what the user should see right now.

What `radar:shortlist` does:

1. Fetches live jobs from approved ProductCompanyRadar companies only.
2. Applies the same strict 0-4, senior-rejection, India eligibility, freshness,
   and role-fit gates used by preview.
3. Builds user-facing lanes:
   - `Apply Today`
   - `Good Backup`
   - `Explore Older`
   - `Verified India Web Backup`
4. Keeps direct product-company jobs as the premium list.
5. Keeps verified web/API-discovered jobs in a separate backup lane until the
   company earns direct ATS promotion.
6. Writes:

```text
reports/product-jobs-shortlist-latest.json
reports/product-jobs-shortlist-latest.md
```

This is the command to use when asking:

```text
What are the strongest correct jobs my agent can show for a 0-4 India Software
Engineer right now?
```

The brutal product rule remains unchanged: if the direct list is short, the
answer is not to hide it with bad jobs. The answer is to show the direct list,
show verified backup separately, and use `radar:scout` plus `failed.json` to
grow the verified company supply.

## 2026-07-19 Codex Product Build: Company Diversity And Source Bridge

Two product-quality fixes now protect the 0-4 Software Engineer preview from
looking large but repetitive.

Decision queue diversity:

- The shared preview/Telegram decision queue now hides repeated same-company
  role variants before filling the list.
- Generic early-career families such as Associate Software Engineer, Software
  Engineer I, and SDE I collapse to one visible role per company.
- Truly different specialized roles remain eligible. For example, Backend
  Engineer - Payments and Backend Engineer - Platform can both show when they
  clear the normal company cap.
- The preview API and shortlist report expose `hiddenByCompany`, so the agent
  can explain when supply exists but is hidden to avoid one-company overload.

Verified web to radar bridge:

```powershell
npm run radar:web-candidates
```

This command reads `reports/verified-web-direct-ats-verification.json` and
writes:

```text
data/company-seeds/verified-web-direct-ats-candidates.json
```

It only carries companies with working direct ATS proof into the scout candidate
pool. It does not promote them, write cache rows, or send user jobs.

`radar:scout` now reads this candidate file together with the existing exact
ATS seed files. The source-income loop is therefore:

```text
Verified India Web backup -> direct ATS verification -> radar candidate file
-> radar:scout -> manual ProductCompanyRadar promotion only after fresh 0-4
India proof.
```

Current bridge result:

- Discovered direct ATS repair candidates from latest verification report: `1`
- Added scout candidate: Blueberry Digital Labs on SmartRecruiters
- Promotion decision today: not promoted. Its direct board works, but the
  direct jobs are stale; it remains a repair/watch candidate, not premium
  supply.

This is the correct growth shape: external/web sources increase candidate
income, but ProductCompanyRadar stays clean and premium.

## 2026-07-19 Codex Product Build: Safer 0-4 Unlock

The live preview/scout review showed that count alone is not the product
quality target. Some suggested "0-4 fixes" would have increased volume by
letting sales, manager, staff, or US-remote roles leak into the Software
Engineer lane. That is rejected.

What changed:

- Preview freshness is now `20` days, but only the `Explore Older` lane expands.
  Apply Today remains 0-2 days and Good Backup remains 0-7 days.
- The 0-4 Software Engineer matcher now recognizes additional India-common
  junior/open engineering titles: Member of Technical Staff, Engineer 1,
  Technology Analyst, and Programmer Analyst.
- Plain Member of Technical Staff is no longer misclassified as senior only
  because it contains the word "staff". Staff Engineer, Principal, Lead,
  Architect, Manager, MTS 3, and 5+ YOE signals remain rejected for 0-4 users.
- Location quality was tightened: `US-Remote`/`NYC ... US-Remote` location
  labels are rejected for India users instead of being treated as
  no-restriction remote.
- Preview copy now says 8-20 days for Explore Older so the product explains the
  lane honestly.

This is the intended rule: increase qualified count only through safe
open-level engineering recognition and a clearly separated older lane, never by
weakening senior rejection or foreign-remote rejection.

Live measurement after the patch:

- `npm test`: `75/75` passing.
- `npm run radar:scout`: approved measured `54`, candidate promotions `0`,
  current strict scout preview `5`.
- `npm run radar:shortlist`: direct product jobs `1242`, strict India direct
  jobs `960`, direct preview-qualified jobs `9`, verified web backup jobs `85`,
  total visible shortlist jobs `14`.
- Newly useful direct older lane example: CrowdStrike Software Developer -
  Network Automation, India - Bangalore, 16 days old.
- Removed quality leak: Stripe/Privy `NYC ... US-Remote` is rejected as a
  restricted location for India users.

Interpretation: this patch improved user-facing quality and count, but it did
not prove that the large zero-match companies are secretly full of safe junior
software roles. Many still fail because their current India openings are sales,
manager, staff, stale, or wrong-role supply. The next growth step must repair
sources and find fresh junior-producing companies, not relax gates.

## 2026-07-20 Codex Product Build: Radar Source Priority

The next 7-day sprint is source quality, not raw source count.

New command:

```powershell
npm run radar:source-priority
```

This command reads the latest shortlist, radar scout, and verified-web promotion
reports, then writes:

```text
reports/radar-source-priority-latest.json
reports/radar-source-priority-latest.md
```

What it answers:

1. Why raw direct jobs collapse into a small visible list.
2. How many ProductCompanyRadar entries are actually approved active ATS
   companies.
3. Which approved companies already produce correct 0-4 India Software
   Engineer jobs.
4. Which approved companies have India jobs but are mostly stale, senior,
   sales, ops, or wrong-role supply.
5. Which verified-web backup companies should be converted into direct ATS
   proof before any ProductCompanyRadar promotion.
6. Which failed scout candidates are wasting verification capacity because the
   ATS is dead, empty, stale, or not matching the target profile.

Current registry reality in this checkout:

- `PRODUCT_COMPANY_WATCHLIST` entries: `137`
- Approved active ATS companies measured by the live shortlist/scout: `54`

So the product growth target is not "make the file bigger." The target is:

```text
54 approved producers -> 80-100 approved producers that repeatedly create
fresh 0-4 India Software Engineer matches.
```

Daily operating order:

1. Run `npm run radar:shortlist`.
2. Run `npm run radar:scout`.
3. Run `npm run radar:source-priority`.
4. Repair dead/high-value candidates first.
5. Verify direct ATS proof for the top verified-web companies.
6. Promote only companies that add at least one fresh preview-qualified direct
   ATS 0-4 India Software Engineer job.

This keeps the premium radar clean while still increasing source income every
week.

## 2026-07-20 Codex Product Build: Early Career Producer Radar

The fresher product issue is now explicit: a generic product-company radar is
not enough. Many famous companies produce large India job volume, but the 0-4
Software Engineer preview still feels bad when most cards are senior,
intermediate, finance-domain, sales, or vague open-level roles.

New command:

```powershell
npm run radar:early-career-producers
```

It writes:

```text
reports/early-career-producer-radar-latest.json
reports/early-career-producer-radar-latest.md
```

This report ranks companies by fresher-producing proof, not raw volume.

Promotion rule for the 0-4 Software Engineer lane:

- Do not promote from job count alone.
- Promote only after direct ATS proof has a live India/Remote role with a
  junior, graduate, associate, SDE I, Software Engineer I, Engineer I, or 0-4
  YOE signal.
- Keep open-level jobs out of Good Backup for Software Engineer 0-4 unless the
  title/JD proves early-career fit.
- A company with many India jobs but mostly senior/sales/finance roles is not
  fresher supply.

The 7-day source sprint target is:

```text
54 approved active ATS companies -> 80-100 verified early-career producers
```

The daily workflow becomes:

1. Run `npm run radar:shortlist` when live fetch is healthy.
2. Run `npm run radar:scout` for full source measurement.
3. Run `npm run radar:source-priority`.
4. Run `npm run radar:early-career-producers`.
5. Verify the top direct ATS candidates from the producer queue.
6. Promote only companies that add real fresher supply.

## 2026-07-20 Codex Product Build: Junior Producer Verify

New command:

```powershell
npm run radar:junior-verify
```

This command turns the early-career producer queue into direct ATS proof.

Pipeline:

```text
early-career-producer-radar-latest.json
-> junior-producer-verification-input.json
-> junior-producer-direct-ats-verification.json
-> junior-producer-direct-ats-candidates.json
-> radar:scout
```

Default behavior:

- Verifies the top `8` junior-producer leads.
- Uses the existing deep direct-ATS verifier.
- Allows ATS slug guesses, but does not promote from guesses automatically.
- Writes a junior-specific candidate seed file:

```text
data/company-seeds/junior-producer-direct-ats-candidates.json
```

`radar:scout` now reads this junior candidate seed file. This means a company
must still pass the same direct ATS, India eligibility, freshness, and 0-4
preview gates before it becomes a promotion candidate.

Useful bounded runs:

```powershell
$env:JUNIOR_PRODUCER_VERIFY_LIMIT="5"; npm run radar:junior-verify
$env:JUNIOR_PRODUCER_VERIFY_OFFSET="8"; $env:JUNIOR_PRODUCER_VERIFY_LIMIT="8"; npm run radar:junior-verify
```

This is the main junior-supply growth loop. The product should not add more
generic companies until this queue is worked through.

## 2026-07-20 Codex Product Build: Oracle Cloud CE Adapter

The junior supply bottleneck exposed another source gap: some high-volume
company careers sites use Oracle Cloud Candidate Experience, not Greenhouse,
Ashby, Lever, Workday, Keka, or Freshteam. Those companies were being rejected
as `reject_no_verified_direct_source` even when a public Oracle Cloud careers
API was available.

What changed:

- `ProductCompanyRadar` now supports `atsType: "oracle_cloud"` with slugs in
  this format:

```text
oracle-host.oraclecloud.com|SITE_NUMBER
```

- The fetcher reads Oracle's public Candidate Experience requisition search
  with `expand=requisitionList`, preserving direct title, location, posted date,
  public apply URL, and description fields.
- `radar:scout`, `radar:junior-verify`, and the older company ATS verifier can
  now detect and verify Oracle Cloud CE careers links.
- Exact Oracle Cloud proof candidates live in:

```text
data/company-seeds/oracle-cloud-exact-ats-candidates.json
```

- This does not promote any Oracle company automatically. It only lets the
  existing Scout -> Verify -> Promote -> Measure loop see real jobs that were
  previously invisible.

Concrete proof from this build:

- Vertiv's Oracle Cloud CE endpoint returned public requisitions, including a
  fresh India role titled `Associate Engineer Software` in Pune with a posted
  date of `2026-07-20`.
- This is exactly the type of source adapter that can increase fresher supply
  without relaxing the seniority/location gates.
- Vertiv Group was promoted to `keep_watch` after the adapter and role cleanup
  proved a fresh direct 0-4 Software Engineer match. It uses
  `india_only_until_verified`, so the product may show explicit India office
  roles but must not label Vertiv as Remote India until the role itself proves
  that.

Rule:

- Add Oracle Cloud companies only through verified direct careers proof.
- Promote only when `radar:scout` proves India eligibility, freshness, and
  0-4 Software Engineer fit.

## 2026-07-21 Codex Product Build: Junior Global Startup Supply Pass

Goal:

- Increase the 0-4 India/Remote Software Engineer supply chain without adding
  fake volume.
- Prefer direct company ATS proof over job-board snippets.
- Reject open-level titles when the JD secretly describes a senior role.

Live discovery/verification run:

```powershell
$env:JUNIOR_ATS_HUNT_EXACT_FILE="scripts\junior-public-ats-exact-leads.json"; node scripts\hunt-junior-public-ats.js
npm run global:discover
$env:JUNIOR_LEADS_INPUT="reports\global-remote-india-leads.json"; node scripts\verify-junior-source-leads.js
```

What the data showed:

- Netomi still has strong historical `Remote - India` SDE I roles, but no fresh
  junior match cleared the current freshness window.
- NielsenIQ had one true fresh 0-4 Software Engineer role after the stricter
  senior-JD rejection removed a false positive.
- Generic global job-board discovery found one QA lead, but it failed direct
  source verification and was not promoted.
- Emergence has real India-remote junior roles, but the current SDE I and intern
  software roles are outside the preview freshness window, so it remains watch
  material rather than immediate production supply.
- Headout has a direct Greenhouse board with a fresh Bengaluru role:
  `Software Engineer, Apps`, posted `2026-07-13`, with `6+ months of experience`
  in the JD. This is valid 0-4 onsite India product supply.

Code changes:

- `jobEngine` now treats months-based requirements like `6+ months of
  experience` as early-career proof.
- `jobEngine` now rejects plain/open-level titles for 0-4 users when the JD says
  the role is a senior/staff/principal/lead individual contributor role.
- `Headout` was promoted into `ProductCompanyRadar` as `keep_watch` with
  `india_only_until_verified`, so only explicit India/Remote India role
  locations can pass.

Rule:

- Do not count a company as junior supply because it has many India jobs.
- Count it only when a direct role has fresh source timestamp, India/Remote India
  eligibility, and junior proof from title, explicit YOE, or months-based
  experience text.

## 2026-07-21 Codex Product Build: Role-First Junior Gold Pipeline

Problem:

- Company-first scouting finds a lot of India jobs, but junior software supply is
  rare and easy to pollute with senior/open-level roles.
- For the 0-4 Software Engineer lane, raw company volume is not enough. The
  product needs exact junior role proof first.

New command:

```powershell
npm run junior:role-first
```

Full measurement loop:

```powershell
npm run junior:role-first-full
```

Pipeline:

```text
exact junior/open-level role URLs from reports/manual leads
-> detect direct ATS/company board
-> fetch direct company jobs
-> apply existing radar filters
-> require preview-active India/Remote India 0-4 match
-> require hard junior proof
-> write role-first seed producers
-> radar:scout measures them
```

Generated files:

```text
reports/role-first-junior-gold-pipeline-latest.json
reports/role-first-junior-gold-pipeline-latest.md
data/company-seeds/role-first-junior-direct-ats-candidates.json
```

`radar:scout` now reads:

```text
data/company-seeds/role-first-junior-direct-ats-candidates.json
```

Gold rule:

- Start from an exact role URL, not a generic company name.
- Resolve a direct ATS source such as Ashby, Greenhouse, Lever, SmartRecruiters,
  Workable, Workday, Oracle Cloud CE, Freshteam, Keka, Personio, or Recruitee.
- Fetch the company's direct job feed.
- Promote only when the direct feed contains a preview-active India/Remote India
  Software Engineer 0-4 match with hard junior proof.

Hard junior proof means at least one of:

- Title proof: `Software Engineer I`, `SDE I`, `Associate Software Engineer`,
  `Junior Software Engineer`, `Graduate Engineer`, `Trainee`, `Apprentice`,
  or software/developer internship.
- JD proof: `0-2 years`, `1-3 years`, `2-4 years`, `3+ years`, or months-based
  proof such as `6+ months of experience`.
- Existing `jobEngine` early-career classifier agrees.

Strict rejection:

- Do not promote `Senior`, `Staff`, `Principal`, `Lead`, `Architect`, `Manager`,
  `Intermediate`, `Mid-Level`, `SDE II`, `SDE III`, or `5+ years` roles into the
  junior gold seed.
- Do not promote sales, marketing, customer ops, product manager, data analyst,
  finance, or plain QA tester roles for the Software Engineer 0-4 lane.
- Do not use RemoteOK/Remotive/Wellfound rows directly for users. They are only
  role leads. Direct ATS proof is mandatory before promotion.

Why this matters:

- The old source-growth loop asked, "Which companies might hire juniors?"
- The new role-first loop asks, "Which exact junior roles exist right now, and
  which direct company boards produced them?"
- That is the correct path to a trusted 10-job 0-4 Software Engineer preview:
  find live junior roles first, then promote only repeat producers.

Live result from the first role-first run:

```text
Role leads found: 13
Role leads inspected: 8
Direct ATS resolved: 8
Gold role producers: 1
New seed candidates added: 0
```

Gold proof:

- `Headout` (`greenhouse:headoutlinkedin`) produced `Software Engineer, Apps`,
  Bengaluru, posted `2026-07-13`, with hard junior proof from `6+ months of
  experience`.
- It did not create a new seed row because Headout is already approved in
  `ProductCompanyRadar`. That is correct: the role-first pipeline must not
  duplicate known producers.

Watch/reject proof:

- `Twilio` had `Associate Application Engineer`, Remote India, and hard junior
  proof, but it did not clear the Software Engineer profile gate.
- `Notion`, `NielsenIQ`, and `Ontic` had current open-level Software Engineer
  matches, but no hard junior proof in the direct feed.
- `Comprinno` and `Netomi` remain stale junior-producer watch items.
- `Point72` finance-domain Software Engineer roles are blocked from the
  role-first junior gold lane.

## 2026-07-21 Codex Product Build: Live Product Radar Junior Lead Discovery

Problem:

- Role-first verification was correct, but it was mostly reading stale reports.
- The product needed a live source-income step that mines the existing
  `ProductCompanyRadar` direct ATS companies for exact junior role URLs.
- This must feed the existing role-first verifier, not create a separate
  disconnected source.

New command:

```powershell
npm run junior:role-discover
```

Updated full loop:

```powershell
npm run junior:role-first-full
```

The full loop now means:

```text
ProductCompanyRadar live direct ATS
-> role-first-junior-role-leads.json
-> junior:role-first
-> radar:scout
```

Generated files:

```text
reports/role-first-junior-lead-discovery-latest.json
reports/role-first-junior-lead-discovery-latest.md
data/company-seeds/role-first-junior-role-leads.json
```

Live targeted discovery result:

```text
Companies inspected: 8
Direct jobs read: 293
Radar jobs read: 72
Useful role leads: 8
Fresh junior gold leads written: 1
```

Then a slower Vertiv-only retry found another gold lead.

Current role-first input now includes:

- `Headout` - `Software Engineer, Apps`, Bengaluru, posted `2026-07-13`,
  Greenhouse, hard proof from `6+ months of experience`.
- `Vertiv Group` - `Associate Engineer Software`, Pune, posted `2026-07-11`,
  Oracle Cloud CE, hard junior/software proof.

Role-first verification result after this build:

```text
Role leads found: 14
Role leads inspected: 8
Direct ATS resolved: 8
Gold role producers: 2
```

Gold producers:

- `Vertiv Group` (`oracle_cloud:egup.fa.us2.oraclecloud.com|CX`)
  - `Associate Engineer Software`, Pune, posted `2026-07-20`
  - `Associate Engineer Software`, Pune, posted `2026-07-11`
  - `Engineer I Software Engineering IX`, Pune, posted `2026-07-08`
- `Headout` (`greenhouse:headoutlinkedin`)
  - `Software Engineer, Apps`, Bengaluru, posted `2026-07-13`

Full radar scout after this supply pass:

```text
Approved companies measured: 56
Current approved preview qualified: 6
```

Important product reading:

- This is progress, but still below the 10-job trust target.
- The correct next action is to keep discovering fresh exact junior role URLs
  from live direct ProductCompanyRadar companies and targeted startup sources.
- Do not relax senior/open-level gates to fake the count.

## 2026-07-21 Codex Product Build: Honest Junior Visible Supply Gate

Problem found during live scouting:

- The scout was counting `totalQualified` open-level roles as promotion-ready
  even when those roles were not actually visible in Apply Today, Good Backup,
  Explore Older, or Verified Web.
- This made candidates like Supabase and Reo.Dev look like promotion passes even
  though their current roles lacked hard early-career proof.
- CertifyOS also exposed a senior leak: `Staff Application Engineer` was not
  covered by the staff-plus rejection list.
- `AMER, Remote` was being treated too generously for India users.

Changes made:

- `junior:role-discover` can now run against approved, watch, or all radar
  companies through `ROLE_FIRST_DISCOVERY_SCOPE`, while still writing only exact
  fresh junior gold leads.
- Software internships are now recognized only when the title is clearly
  software, for example `Software Engineering Intern`, `Software Engineer
  Intern`, `Software Developer Intern`, or `SDE Intern`.
- Non-software internships like visual design internships remain rejected.
- Staff-plus rejection now covers `Staff Application Engineer`, staff network
  engineer variants, staff systems, cloud, security, mobile, and infrastructure
  engineer variants.
- `AMER`, `AMER Remote`, and related remote-region labels are rejected for India
  users unless the job has a real India/global eligibility signal.
- `radar:scout` promotion now uses visible preview-lane supply, not inflated
  open-level qualified count.

Promotion made:

- `Scrut Automation` moved from `watch` to `keep_watch` after direct Keka proof:
  - `Software Engineering Intern`
  - India location
  - posted `2026-07-17`
  - direct URL: `https://scrut.keka.com/careers/jobdetails/151702`

Candidates intentionally not promoted after stricter gates:

- `CertifyOS`: blocked because `Staff Application Engineer` is staff-level.
- `Supabase`: remains watch because current visible match is open-level without
  hard early-career proof.
- `Reo.Dev`: remains watch because current Backend Engineer match is open-level
  without hard early-career proof.

Latest honest full scout:

```text
Approved companies measured: 57
Current visible junior preview jobs: 3
```

Visible direct junior-lane jobs:

- `Associate Engineer Software` - Vertiv Group - Pune, India - posted
  `2026-07-20`
- `Software Engineering Intern` - Scrut Automation - India - posted
  `2026-07-17`
- `Software Engineer, Apps` - Headout - Bengaluru - posted `2026-07-13`

Product reading:

- The old higher counts were partly inflated by open-level roles that would not
  actually appear in the junior lanes.
- The product is now more honest and safer, but supply is still not enough.
- Next move: discover more exact junior role URLs from India startup-heavy
  sources, then promote only companies that produce visible junior-lane jobs.

## 2026-07-21 Codex Product Build: Workday Junior Hunt And False-Positive Cleanup

Problem found:

- External junior discovery surfaced real direct Workday evidence for `Maersk`
  Associate Software Engineer roles in India, but Maersk was not in
  `ProductCompanyRadar`.
- Workday search results were thin because the adapter only carried list-card
  text. When detail JSON was available, the engine was not using the actual JD
  to prove or reject 0-4 fit.
- A newly surfaced BrowserStack role looked like an SDE role, but the title was
  `Customer Engineering`, `Automation Testing`, and `Pre-sales & Post-sales`.
  That is not a clean Software Engineer 0-4 match for a normal SWE user.

Changes made:

- Added `Maersk` as a verified `keep_watch` Workday producer:
  - ATS: `maersk.wd3.myworkdayjobs.com|maersk|Maersk_Manual`
  - Policy: `india_only_until_verified`
  - Proof role: `Associate Software Engineer`, Bengaluru, direct Workday,
    posted `Posted 6 Days Ago`.
- Workday ingestion now enriches selected software/India/open-remote jobs with
  Workday detail JSON when available.
- Workday search and detail fetches are bounded, parallel, and best-effort, so
  a slow Workday detail page cannot fail the whole company fetch.
- The 0-4 Software Engineer gate now rejects customer-engineering,
  pre-sales/post-sales, and automation-testing/QA delivery titles unless the
  user explicitly asked for QA/SDET or that customer-engineering lane.

Latest approved-only full scout after this cleanup:

```text
Approved companies measured: 58
Current visible junior preview jobs: 5
```

Visible direct junior-lane jobs:

- `Associate Engineer Software` - Vertiv Group - Pune, India - posted
  `2026-07-20`
- `Associate Software Engineer` - Maersk - Bengaluru, India - posted
  `Posted 6 Days Ago`
- `Software Engineering Intern` - Scrut Automation - India - posted
  `2026-07-17`
- `Software Engineer - Hypervisor` - Rubrik - Bangalore - posted `2026-07-14`
- `Software Engineer, Apps` - Headout - Bengaluru - posted `2026-07-13`

Product reading:

- This was a quality-first supply gain: Maersk added one trusted role, while
  BrowserStack was removed from the visible count because it was a false SWE
  positive.
- The junior lane is still below the 10-job trust target. The next supply sprint
  should continue exact-role hunting and only promote companies that produce
  visible junior-lane jobs after direct ATS verification.

## 2026-07-23 Release Move: 14-Day Verified Junior Backup

Competitor/product learning:

- Public remote-job platforms that publish many listings are not relying only on
  direct ATS feeds. They combine research, active-job verification, fake-listing
  removal, and recruiter submissions.
- NextOffer should not fake direct-company proof to match that volume. The right
  release shape is two trust lanes in one 10-job preview.

Release rule implemented:

- `Direct Verified` remains first: approved ProductCompanyRadar company ATS
  jobs, strict India/Remote India/onsite/hybrid eligibility, and 0-4 fit.
- `Verified Junior Backup` fills only the remaining slots up to 10 jobs.
- Backup jobs must be exact junior software titles from external research:
  `Associate Software Engineer`, `Software Engineer I`, `SDE I`, `Junior`,
  `Graduate Software Engineer`, `Software Engineering Intern`, or equivalent.
- Backup jobs must be posted inside 14 days.
- Backup jobs remain separated and labelled. They are not treated as premium
  direct ATS supply until direct company proof promotes the producer.

Quality cleanup:

- Generic `Graduate Engineer Trainee` roles no longer pass the 0-4 Software
  Engineer lane unless the title is explicitly software.
- Purchase, procurement, supply-chain, manufacturing, mechanical, electrical,
  QA/SDET, customer-engineering, and pre-sales/post-sales title leaks are
  rejected for normal Software Engineer users.

Fast release check:

```text
Command: PRODUCT_SHORTLIST_COMPANY_LIMIT=0 npm run radar:shortlist
Verified junior backup candidates fetched: 30
Visible backup jobs: 10
```

Sample visible backup roles from the check:

- `Software Engineering Intern` - AutoStore System - Bangalore - posted
  `2026-07-23`
- `Software Engineer I` - American Express - Chennai - posted `2026-07-23`
- `Software Engineer I/II (AI Platform)` - Liberty Wireless Technologies -
  India - posted `2026-07-20`
- `Product Software Engineer I` - The Walt Disney Company - India - posted
  `2026-07-19`
- `Associate Software Engineer` - KLA - India - posted `2026-07-15`
- `Graduate Software Engineer` - Hewlett Packard Enterprise - Bangalore -
  posted `2026-07-15`
- `Software Development Engineer I` - Expedia - Gurgaon - posted `2026-07-19`
- `Software Engineer I - DaWinci` - Quorum Software - Pune - posted
  `2026-07-18`
- `Associate Software Engineer` - Ecolab - India - posted `2026-07-21`
- `Associate Software Engineer` - Light & Wonder - India - posted
  `2026-07-21`

Brutal product reading:

- This is the fastest safe release path: users see useful volume now, while
  trust is protected by lane labels.
- The next operational loop is to convert the highest-performing backup
  companies into direct radar producers one by one.

## 2026-07-24 Source Income Move: Wellfound Research + Cutshort Gate

Problem:

- Direct ATS supply is still the premium moat, but it is not enough by itself
  for a release-quality 0-4 Software Engineer preview every day.
- Wellfound has strong current startup/fresher rows, but direct Node fetch hits
  a bot challenge today, so it cannot be a normal live scraper yet.
- Cutshort is fetchable, but the public remote page is mostly senior/service
  noise unless filtered very aggressively.

Decision:

- Add a small `WellfoundVerifiedResearch` seed file for manually verified,
  current junior/startup roles from Wellfound.
- Keep it in `Verified Junior Backup`; never label these rows as direct ATS.
- Add `CutshortVerifiedIndia` as a live parser, but only allow:
  - product or product-and-services companies
  - `remote_only`
  - no hiring-for-client/agency/staffing/recruiting rows
  - no senior, staff, principal, lead, architect, QA/SDET, sales engineering,
    or services noise
  - 0-4 structured experience
  - strict 14-day freshness
- Allow adjacent software-family backup roles, such as junior backend or full
  stack, for a Software Engineer 0-4 user only inside the verified backup lane.
  The role still needs early-career proof, India/remote eligibility, and a high
  score.

Files:

```text
data/verified-junior-backup-research.json
frontend/lib/jobSources.js
frontend/lib/jobEngine.js
frontend/pages/api/preview-jobs.js
test/jobSources.test.js
test/jobEngine.test.js
```

Fast live result:

```text
Verified junior research rows passing product gates: 10
Cutshort strict live contribution today: 0
Combined verified backup candidates: 40
Visible shortlist jobs: 10
```

Current visible backup examples:

- `Software Developer Engineer` - Perfx - Remote India
- `Software Engineering Intern` - AutoStore System - Bengaluru
- `Software Engineer I` - American Express - Chennai
- `AI Software Developer` - Bitkraft Technologies - Mumbai
- `Software Developer - Intern` - LedgersCFO - Remote India / Bengaluru
- `Software Engineer I/II (AI Platform)` - Liberty Wireless Technologies -
  India
- `Product Software Engineer I` - The Walt Disney Company - India
- `Junior Software Developer (MES Support)` - Noviga Automations - Remote India
- `Associate Software Engineer` - KLA - India
- `Graduate Software Engineer` - Hewlett Packard Enterprise - Bengaluru

Product reading:

- This is the correct competitor-style research layer: verified research first,
  deterministic filters second, direct-ATS promotion later.
- Cutshort should not be trusted for volume. It is a strict opportunistic source.
- Wellfound is valuable, but until direct fetch is reliable it should be refreshed
  as a small research seed every day during the release sprint.
- The next direct-source move is to convert the best Wellfound/Adzuna backup
  producers into ProductCompanyRadar sources where possible.

## 2026-07-24 Product Radar Startup/Product Producer Expansion

Goal:

- Increase junior 0-4 supply through the existing ProductCompanyRadar, not a
  separate feed.
- Promote only direct company ATS sources with India/Remote India proof.
- Keep weaker direct leads as watch-only until they produce fresh visible
  junior-lane roles.

Promoted live `keep_watch` producers:

- Drivetrain - Lever board from exact ATS candidate batch, India/Remote India
  proof.
- Inflection.io - Ashby board from exact ATS candidate batch, India remote
  engineering proof.
- Kantiv - Ashby board from exact ATS candidate batch, Remote India proof.

Watch-only direct leads:

- Veeva Systems - Lever board has exact India associate software engineering
  proof, but the board is very large and the visible associate software rows are
  stale today. Keep watch-only until fresh roles appear.
- Lucidworks - Lever board was discovered from exact India evidence, but the
  live board returned zero jobs today. Keep watch-only until the board is active
  again.
- Socure - Ashby board has India remote proof, but current visible roles skew
  senior.
- SupplyHouse.com - Greenhouse board has India remote proof, but current visible
  roles skew senior/non-junior.
- Blueberry Digital Labs - SmartRecruiters board has direct ATS proof and at
  least one 0-4 signal, but no fresh strict India proof today.

Live probe on 2026-07-24:

- Drivetrain: 34 direct jobs, 27 India-like rows, 0 quick junior-signal rows.
- Inflection.io: 2 direct jobs, 1 India-like row, 0 quick junior-signal rows.
- Kantiv: 4 direct jobs, 4 India-like rows, 0 quick junior-signal rows.
- Veeva Systems: 823 direct rows; exact India associate software engineering
  rows exist, but they are stale for the 14-20 day preview window.
- Lucidworks: 0 direct rows from the current Lever board.
- Socure: 96 direct rows, 10 India-like rows, current roles skew senior.
- SupplyHouse.com: 6 direct rows, 6 India-like rows, current roles skew senior
  or non-junior.
- Blueberry Digital Labs: 10 direct rows, 8 India-like rows, junior-looking rows
  are old or non-software.

Not promoted:

- Toddle - useful startup signal, but no supported direct ATS proof yet.
- Jobgether rows - job platform/research layer only, not ProductCompanyRadar.
- Custom-only careers pages without supported parser proof - keep in research
  backlog until a direct ATS or official JSON-LD source is verified.

Quality rule:

- More companies is not the win by itself. A company becomes premium only after
  direct ATS proof plus India/Remote India proof. Companies with stale, senior,
  or weak junior evidence stay `watch` so they do not pollute user delivery.

## 2026-07-24 Junior List Trust Gate: Remote-First, No Repeats

Problem:

- A 0-4 Software Engineer user should not see one company repeated multiple
  times in the visible list.
- External researched backup rows should not show onsite-only or vague WFH jobs
  as if they are strong Remote India jobs.
- When two jobs are both valid, Remote India should win before onsite/hybrid
  backup rows.

Implemented rule:

- Preview, product shortlist, Telegram delivery, and first-run Telegram now use
  `maxPerCompany: 1`.
- The decision queue now ranks location strength before freshness inside the
  valid freshness window, after exact role and junior proof.
- `Verified Junior Backup` is stricter than direct ATS backup:
  - must be 14-day fresh
  - must have hard 0-4/junior proof
  - must be India eligible
  - must have `Remote`, `Remote India`, `Worldwide`, `Global`, `Anywhere`,
    `WFH`, or equivalent in the displayed location label
  - onsite-only and vague description-only WFH rows are blocked from this lane
- Direct ProductCompanyRadar jobs can still show India onsite/hybrid in
  `Good Backup` or `Explore Older`, because they are direct company proof.

Validation:

```text
npm.cmd test
103/103 passing

npm.cmd run radar:shortlist
Product companies checked: 61
Direct product jobs fetched: 0 (sandbox fetch failures)
Verified junior backup jobs fetched: 10
Visible shortlist jobs: 7
```

Visible verified backup after the stricter gate:

- `Software Developer Engineer` - Perfx - Remote India
- `Software Developer - Intern` - LedgersCFO - Remote India / Bengaluru
- `Junior Software Developer (MES Support)` - Noviga Automations - Remote India
- `Associate Software Engineer, Frontend` - Toddle - Remote India
- `Full Stack Developer Intern` - StructAI - Remote India / Worldwide
- `Full Stack Developer Intern` - Grovyn - Remote India / Worldwide
- `Full-Stack Software Engineer (AI-Native)` - Celeix Digital - Remote India /
  Worldwide

Removed from visible backup by this rule:

- `AI Software Developer` - Bitkraft Technologies - Mumbai onsite
- `Full Stack Developer Intern` - Efficient Capital Labs - Bengaluru with WFH
  flexibility in description but no remote signal in displayed location

Product reading:

- This deliberately lowers visible count from 9 to 7 in the sandbox run, but
  the list is more trustworthy: no repeated company rows and no weak external
  onsite backup pretending to be Remote India.
- The next growth move is not relaxing this gate. It is adding more exact,
  fresh, Remote India junior role URLs into verified research and promoting
  only producers with direct ATS proof.

## 2026-07-25 Radar Fetch Repair And Full Stack 0-2 Measurement

Problem:

- The timeout list was being treated like dead supply, but the real issue was
  fetch reliability and oversized ATS reads.
- Greenhouse boards were using the heavy list endpoint with content, then
  fetching detail pages. This made large boards such as Stripe, GitLab,
  Canonical, MongoDB, Okta, Zscaler, and similar companies expensive to scan.
- Full Stack 0-2 also exposed two trust leaks:
  - `SDE - Customer Engineering | Automation Testing | Pre-sales & Post-sales`
    was not a normal full-stack software role.
  - `Engineer I - Field Service` was not software/product engineering.

Changes:

- `ProductCompanyRadar` now uses the lightweight Greenhouse job list by default
  and fetches detail pages only for selected India/open-remote engineering
  candidates.
- Unknown or `N/A` Greenhouse locations at verified India-hiring companies can
  still be inspected by detail fetch, so roles like Stripe's open-location
  engineering postings are not missed.
- Product radar company fetching now has bounded company concurrency and a
  per-company timeout instead of one sequential full-radar crawl.
- Added `npm run radar:fetch-health` for a read-only health report that shows:
  ATS URL, probe status, raw jobs, product-radar jobs, strict India jobs,
  Full Stack 0-2 qualified jobs, and Software 0-4 qualified jobs.
- Core early-career software searches now reject customer-engineering,
  pre-sales/post-sales, QA automation, and field-service engineer titles unless
  the user explicitly asked for those lanes.
- Cache warm defaults were made lighter for radar mode, but the full 61-company
  report-only warm still exceeded the current execution window. Cache warming
  should be run in chunks or moved to a dedicated longer ops job before relying
  on Telegram cache counts.

Live fetch-health result for the previous timeout list:

```text
Companies checked: 22
Probe reachable: 21
Fetcher reachable: 22
Raw ATS probe jobs: 4,454
Product radar jobs returned: 874
Strict India jobs: 564
Preview-active jobs: 146
Full Stack 0-2 qualified: 3
Software 0-4 qualified: 4
```

Full Stack Engineer, 0-2 years, India/Remote live preview after quality fix:

```text
Product companies checked: 61
Direct product jobs fetched: 1,081
Strict India direct jobs: 905
Direct preview-qualified jobs: 16
Verified web jobs fetched: 44
Visible preview jobs: 10
Apply Today: 0
Good Backup: 5
Explore Older: 5
Verified Junior Backup visible: 0
```

Visible direct roles after the quality fix:

- `Software Development Engineer - I` - GoKwik - Bengaluru/Gurugram - posted 1d
  ago
- `Associate Engineer Software` - Vertiv Group - Pune - posted 5d ago
- `Software Engineer (Java and AWS)` - Sophos - India - posted 2d ago
- `Software Engineer, Infrastructure` - Notion - Hyderabad hybrid - posted 5d
  ago
- `Software Engineer` - NielsenIQ - Chennai - posted 1d ago
- `Forward Deployed Engineer` - Sarvam AI - Bengaluru onsite - posted 18d ago
- `Software Engineer, Apps` - Headout - Bengaluru - posted 12d ago
- `Software Engineer, Intern` - Stripe - Bengaluru - posted 15d ago
- `Software Engineer - Hypervisor` - Rubrik - Bangalore - posted 11d ago
- `Software Engineering Intern` - Scrut Automation - India - posted 8d ago

Telegram cache reality:

```text
Current Supabase cache diagnosis for Full Stack 0-2 still returns 2 jobs:
- Application Engineer - Backend - GoKwik
- Full Stack Engineer, Billing - Stripe
```

Product reading:

- Preview is now release-shaped for this profile, but it is not yet a perfect
  Remote India full-stack list. Several roles are adjacent/open-level and some
  are onsite or hybrid.
- Telegram remains behind the repaired live radar until the cache is rebuilt
  from the new fetch path.
- The next source move is still junior/full-stack producer expansion, but the
  immediate ops move is chunked cache warming so Telegram reflects the repaired
  radar without sending stale or noisy roles.

## 2026-07-26 Chunked Cache Warm And Telegram Delivery Catch-Up

Problem:

- Preview had enough live supply, but Telegram delivery was reading from a
  cache that was not fully rebuilt from the repaired ProductCompanyRadar path.
- `warm-strict-india-cache.js` fetched the whole radar first and wrote to
  `job_cache` only at the end. If the full crawl exceeded the execution
  window, Telegram got none of the later producer results.
- The diagnosis script also undercounted Telegram because it used the older
  `matchesJobForUser` gate instead of the production `buildUserDecisionQueue`
  path.
- Daily Telegram reserved five slots for Apply Today and capped Good Backup at
  five, so unused Apply Today slots could not be filled by strong backup roles.

Changes:

- Radar cache warming now runs in chunks, defaulting to 10 companies at a time.
- Each chunk writes strict India jobs to Supabase immediately, then writes a
  partial JSON report. A timeout no longer loses already fetched jobs.
- Chunked radar warm supports:
  - `WARM_RADAR_CHUNK_SIZE`
  - `WARM_RADAR_START_OFFSET`
  - `WARM_RADAR_MAX_COMPANIES`
  - `WARM_RADAR_REPORT_JSON`
- The warmer forces CLI exit after completion so long-lived network handles do
  not make successful runs look timed out.
- Daily Telegram can now fill unused Apply Today slots with Good Backup up to
  the daily cap.
- Telegram delivery backup freshness is now 14 days by default, while Apply
  Today remains the strict 0-2 day lane.
- `diagnose-single-profile-shortlist.js` now reports the same delivery queue
  logic used by the production agent.

Live cache warm result:

```text
Chunks 1-5 saved before the outer timeout:
- Raw jobs: 933
- Unique jobs: 846
- Strict India unique jobs: 732
- Saved jobs: 732
- Completed chunks: 5/7

Tail chunks 6-7 completed separately:
- Raw jobs: 111
- Unique jobs: 89
- Strict India jobs: 67
- Saved jobs: 67

Total strict jobs saved from the chunked radar warm: 799
```

Full Stack Engineer, 0-2 years, India/Remote Telegram diagnosis after cache
warm and 14-day backup window:

```text
Raw cache jobs scanned: 1,016
Fresh active jobs: 382
Verified-location jobs: 988
Delivery qualified: 17
Apply Today: 0
Good Backup: 10
Telegram shortlist: 10
```

Current Telegram shortlist for this profile:

- `Full Stack Engineer, Billing` - Stripe - posted 3d ago
- `Software Engineer, Apps` - Headout - posted 12d ago
- `Software Development Engineer - I` - GoKwik - posted 1d ago
- `Associate Software Engineer` - Maersk - posted 9d ago
- `Associate Engineer Software` - Vertiv Group - posted 5d ago
- `Software Engineering Intern` - Scrut Automation - posted 8d ago
- `Software Engineer (Java and AWS)` - Sophos - posted 2d ago
- `Software Engineer, Infrastructure` - Notion - posted 5d ago
- `Software Engineer` - NielsenIQ - posted 1d ago
- `Software Engineer - Hypervisor` - Rubrik - posted 5d ago

Product reading:

- The cache/delivery gap is fixed for this profile: Telegram now has 10
  delivery candidates from the existing radar.
- Brutal truth: this is still not 10 perfect fresh Remote India full-stack
  roles. It is 10 direct, India-valid, early-career/open-level software roles
  inside a 14-day delivery window, with some onsite/hybrid and adjacent matches.
- The next growth move should return to producer expansion, but only after
  preserving this daily measurement as the baseline.

## 2026-07-26 Verified Remote Backup Source Audit

Decision:

- Do not disturb the working direct ATS/ProductCompanyRadar delivery path.
- Himalayas and Remotive are not promoted into active Telegram delivery yet.
- They must first pass a report-only audit as `Verified Remote Backup`
  candidates.

Himalayas repair:

- `fetchHimalayasIndia` now uses the current Himalayas Search API:
  `https://himalayas.app/jobs/api/search`.
- The audit fetch is restricted to:
  - Full Time jobs
  - Entry-level or Mid-level seniority
  - India-restricted or worldwide remote jobs
  - engineering/software signals
- Empty location is not used as a generic trust signal. Himalayas `[]`
  `locationRestrictions` is accepted only because the official API defines it
  as worldwide.

Audit commands:

```powershell
npm run backup:himalayas
npm run backup:remotive
npm run backup:audit
```

Reports:

```text
reports/verified-remote-backup-source-audit.json
reports/verified-remote-backup-source-audit.md
```

Promotion rule:

- If a source produces at least 5 safe `Full Stack Engineer / Software
  Engineer, 0-4 years, India / Remote` backup candidates after the existing
  location, freshness, role, seniority, and score gates, it can be considered
  for a separate `Verified Remote Backup` lane.
- Direct ATS remains the premium lane. External remote boards must stay clearly
  labelled and must not be mixed into `Apply Today`.

## 2026-07-26 Junior Supply MVP Step 1

Decision:

- Current good direct ATS/ProductCompanyRadar delivery must not be disturbed.
- The next 0-4 improvement is additive: strengthen the existing role-first
  junior pipeline, then use its scorecard to decide the next company/radar
  repair.
- Do not add broad job-board volume into Telegram just because 0-4 supply is
  low.

Implementation:

- `scripts/build-role-first-junior-gold-pipeline.js` now resolves short role
  ATS URLs back to known ProductCompanyRadar companies before fetching.
- This matters for sources such as Keka, where an exact role URL may expose
  only `scrut.keka.com`, while the working radar fetch needs the full registry
  slug:
  `scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default`.
- The role-first report now includes a `juniorProducerScorecard` with:
  - active junior producer companies
  - stale junior producers to watch daily
  - classifier/role repair companies
  - fetch or exact ATS slug repair companies
- Ecolab was promoted as a single `keep_watch` ProductCompanyRadar row after
  targeted scout proof:
  - ATS: `workday`
  - Slug: `ecolab.wd1.myworkdayjobs.com|ecolab|ecolab_external`
  - Direct jobs: `84`
  - Strict India jobs: `17`
  - Preview-qualified 0-4 job: `1`
  - Proof role: `Associate Software Engineer`, Bangalore, direct Workday
  - Policy: `india_only_until_verified`

Correct operating loop:

```powershell
npm run junior:role-discover
npm run junior:role-first
npm run radar:scout
```

Read the role-first scorecard first. Promote or repair only companies that
show direct ATS proof of real India/Remote 0-4 software roles. If a company has
India jobs but no hard junior proof, it is not counted as fresher supply until
the JD proves 0-4 eligibility.

## 2026-07-26 Role Supply Release Check

Decision:

- Do not market every dropdown role as strong yet.
- The public launch should focus on the roles that have enough visible 0-4
  supply now:
  - `Remote India Engineering`
  - `Software Engineer`
- The broader exact full-stack persona is usable for the current Telegram
  delivery path, but it should be positioned as a software/general engineering
  shortlist until the per-role exact audit is stable.

Latest role inventory:

- Report: `reports/role-supply-inventory-latest.md`
- Cache rows scanned: `500`
- Preview window: `20 days`
- Telegram window: `14 days`
- Visible cap: `10 jobs`, one per company

0-4 launch-ready inventory:

- `Remote India Engineering`: `37` eligible, `10` preview, `10` Telegram
- `Software Engineer`: `13` eligible, `10` preview, `10` Telegram

0-4 thin or hide for now:

- `Fresher / Associate Engineer`: `11` eligible, `3` preview, `3` Telegram
- `Backend Engineer`: `1` preview / Telegram
- `Full Stack Engineer`: `0` preview / Telegram in strict inventory
- `Frontend Engineer`: `0`
- `AI / ML Engineer`: `2` preview, `1` Telegram
- `Data Engineer`: `0`
- `DevOps / SRE`: `2`
- `Platform Engineer`: `0`
- `Cloud Engineer`: `0`
- `QA / SDET`: `3` preview, `2` Telegram
- `Security Engineer`: `0`
- `Mobile Developer`: `1`
- `Marketing / Growth`: `1`

Senior / 4+ inventory:

- Strongest lanes: `Remote India Engineering`, `Software Engineer`
- Usable but not yet 10: `Sales / Business Development`
- Thin: `Backend`, `Fresher / Associate`, `Data`, `DevOps`, `QA`, `Mobile`
- Very thin: `Full Stack`, `Frontend`, `AI / ML`, `Cloud`, `Security`,
  `Marketing`

Exact full-stack persona proof:

- Report: `reports/fullstack-0-2-telegram-after-14day-delivery.json`
- Target: `Full Stack Engineer`, `0-2 years`, `India / Remote`
- Raw cache jobs: `1016`
- Matched jobs: `17`
- Qualified jobs: `17`
- Telegram selected: `10`
- Apply Today: `0`
- Good Backup: `10`

Brutal product call:

- It is okay to publish a controlled launch for `Software Engineer / Remote
  India Engineering`.
- Do not publish broad claims like "10 fresh jobs for every role" yet.
- Hide or collapse weak dropdown roles behind one broader engineering search
  until the exact per-role decision-queue audit completes reliably.

## 2026-07-26 Role Release Readiness Audit

Decision:

- Do not market every dropdown role yet.
- Current strongest public 0-4 lane is `Software Engineer`.
- `Remote India Engineering` has enough volume, but the sample mix is broad
  and should be positioned as a broad engineering lane, not a perfect
  software-only promise.
- Exact 0-4 `Backend Engineer`, `Full Stack Engineer`, `Frontend Engineer`,
  `AI / ML Engineer`, `Data Engineer`, `DevOps / SRE`, `Platform Engineer`,
  `Cloud Engineer`, `Security Engineer`, and `Mobile Developer` are still too
  thin to claim 10 strong daily matches.

Audit command:

```powershell
npm run release:roles
```

Reports:

```text
reports/role-supply-inventory-latest.json
reports/role-supply-inventory-latest.md
```

Latest 500-row strict title/role inventory:

| Role | 0-4 preview | 0-4 Telegram | 4+ preview | 4+ Telegram | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Remote India Engineering | 10 | 10 | 10 | 10 | launch_for_0_4_broad_only |
| Software Engineer | 10 | 10 | 10 | 10 | launch_for_0_4 |
| Fresher / Associate Engineer | 3 | 3 | 5 | 5 | thin_hide_10_claim |
| Backend Engineer | 1 | 1 | 5 | 5 | hide_for_now |
| Full Stack Engineer | 0 | 0 | 2 | 2 | hide_for_now |
| Frontend Engineer | 0 | 0 | 1 | 1 | hide_for_now |
| AI / ML Engineer | 2 | 1 | 2 | 2 | hide_for_now |
| Data Engineer | 0 | 0 | 4 | 4 | hide_for_now |
| DevOps / SRE | 2 | 2 | 5 | 5 | hide_for_now |
| Platform Engineer | 0 | 0 | 0 | 0 | hide_for_now |
| Cloud Engineer | 0 | 0 | 1 | 1 | hide_for_now |
| QA / SDET | 3 | 2 | 4 | 4 | thin_hide_10_claim |
| Security Engineer | 0 | 0 | 1 | 1 | hide_for_now |
| Mobile Developer | 1 | 1 | 3 | 3 | hide_for_now |
| Sales / Business Development | 6 | 5 | 9 | 9 | not_core_engineering |
| Marketing / Growth | 1 | 1 | 2 | 1 | not_core_engineering |

Launch call:

- Safe to publish around: `Fresh India tech/software jobs` and `Software
  Engineer 0-4`.
- Not safe to publish around: `Full Stack 0-4`, `Frontend 0-4`, `Backend 0-4`,
  or `10 jobs for every role`.
- Next supply work must target exact role producers, especially full-stack,
  frontend, and backend junior roles. Broad engineering volume alone is not the
  moat.

## 2026-07-26 Controlled Launch Dropdown

Implementation:

- `frontend/lib/roleOptions.js` keeps the full internal `ROLE_OPTIONS` list for
  admin tools, audits, and future role expansion.
- Public landing/signup now uses `PUBLIC_LAUNCH_ROLE_OPTIONS` only:
  - `Remote India Engineering`
  - `Software Engineer`
- `frontend/pages/index.js` now defaults preview to `Software Engineer` instead
  of `Full Stack Engineer`.
- Public preview and signup role dropdowns show the helper line:
  `More roles coming soon`.

Reason:

- Launch with the proven lanes only.
- Do not let weak junior lanes create a trust problem before the product has
  enough exact-role supply.

## 2026-07-26 Preview Search Flow Fix

Implementation:

- Public preview no longer shows a prefilled sample job list before the user
  searches.
- Preview now starts empty with an instruction to select role and experience,
  then click `Search jobs`.
- Keywords are hidden from the public preview form. The app still sends
  role-derived internal keywords to `/api/preview-jobs`.
- Loading now explains the scan stages:
  - fetching direct company jobs
  - checking India/remote eligibility
  - removing stale, senior, and bad-fit roles
  - ranking top matched jobs
- The sample Telegram card now uses a launch-safe `Software Development
  Engineer - I` example instead of a hidden `Full Stack Engineer` promise.

Reason:

- The preview must feel like a real live search, not a fake preloaded list.
- Public controls should match the actual launch scope: role + experience only.

## 2026-07-26 End-to-End Repo Re-Read And Current Risk Status

Purpose:

- Treat the repo as high-blast-radius for the Remote India product reset.
- This pass did not intentionally change product behavior. It updates this
  tracker with the current repo state, launch boundary, and danger points.

Read scope:

- Reviewed the first-party repo map with `rg --files`: application runtime,
  frontend pages, API routes, source fetchers, matching engine, scripts, tests,
  SQL migrations, GitHub workflow, reports, seed data, and product reset docs.
- Ignored generated/dependency/local-secret surfaces by policy and repo intent:
  `node_modules`, `frontend/.next`, `.env`, `.env.local`, and local
  `sent-jobs.json`.
- Existing dirty files before this pass:
  - `reports/role-release-readiness-latest.json`
  - `reports/role-release-readiness-latest.md`
- Those report files were not touched by this tracker update.

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.

Active runtime:

- GitHub Actions runs `node agent.js` on the daily schedule.
- `agent.js` filters active users to India/Remote users, fetches through the
  India-first job source path, saves only strict India cache rows, then sends
  Telegram shortlists through `buildUserDecisionQueue`.
- Public preview is cache-first. It only falls back to a live scan if the cache
  cannot serve the request, then optionally uses the verified backup growth lane.
- Signup hard-gates users to `India / Remote`.
- Telegram `/start TOKEN` activation also hard-gates India/Remote users.
- First-run Telegram delivery uses cached jobs plus the production decision
  queue, not a broad live crawl.

Active source path:

- Current active fetch path is `fetchIndiaFirstJobs`.
- Active source lanes:
  - Product company radar
  - Remotive India
  - The Muse India
  - Adzuna India
  - Adzuna verified India
  - Wellfound verified research
  - Cutshort verified India
- Broad/global fetchers still exist in code, but they are dormant for the
  current launch path.
- `agent2.js` is legacy and dangerous for this reset because it can reintroduce
  the old broad/global multi-source bot behavior. Do not run it for launch.

Product company radar state:

- Registry rows: 148 total.
- Approved `keep_watch`: 62.
- Other registry states: 38 `watch`, 46 `candidate`, 2 `remove_mvp`.
- ATS mix in the registry:
  - Greenhouse: 69
  - Ashby: 29
  - Lever: 14
  - Unknown/manual: 14
  - Keka: 10
  - Workday: 6
  - SmartRecruiters: 2
  - Freshteam: 2
  - Oracle Cloud: 1
  - Workable: 1
- Startup radar company set size: 54.
- Default radar behavior uses approved companies only.
- `RADAR_INCLUDE_UNPROVEN=1` is audit-only danger. Do not use it for production
  cache warm, preview, or Telegram delivery.

Current public product call:

- Code currently exposes only these public launch roles:
  - `Remote India Engineering`
  - `Software Engineer`
- Do not expand the public dropdown from a single optimistic report.
- There is a report conflict that must be resolved before any broader launch:
  - `role-release-readiness-latest` uses the production decision queue over a
    short cache window and reports many exact roles as launchable, but also says
    junior `Software Engineer` only has 4/4 near-current candidates and should
    be hidden for junior or positioned as senior-stronger.
  - `role-supply-inventory-latest` uses a broader 20-day/custom inventory view
    and says `Remote India Engineering` plus `Software Engineer` can reach 10,
    while most exact junior roles remain thin or hidden.
  - Some inventory samples look noisy, so it should not be treated as the only
    source of truth.
- Safe launch framing remains broad Remote India engineering plus careful
  Software Engineer wording.
- Unsafe claims right now:
  - `10 jobs for every role`
  - `Full Stack 0-4 is ready`
  - `Backend 0-4 is ready`
  - `Frontend 0-4 is ready`
  - Any exact-role guarantee not rechecked through the production queue.

Junior supply state:

- Latest role-first junior gold pipeline found:
  - 48 role leads
  - 20 inspected leads
  - 10 direct ATS resolved leads
  - 4 gold junior producer companies
  - 1 new seed candidate added
- Current junior producer proof:
  - Scrut Automation
  - Vertiv Group
  - Ecolab
  - Maersk
- Keep watching or repairing:
  - Disney
  - LSEG
  - unknown ATS slug cases
  - Comprinno stale proof
  - Canonical slow-watch proof
- Latest radar scout report is targeted/partial, not a full promotion baseline:
  approved companies measured 1, verification candidates checked 0, promoted 0.

Backup and cache lanes:

- Verified backup sources remain separate from the core product-company radar
  lane.
- Do not promote Himalayas, Remotive, Cutshort, Adzuna, or any verified-web
  backup source into active Telegram delivery without passing the explicit
  backup lane rules and source labels.
- `scripts/warm-strict-india-cache.js` writes Supabase cache unless
  `WARM_REPORT_ONLY=1` is set. Treat it as an operational write script, not a
  harmless audit.
- Cache writes must continue to pass `isStrictIndiaCacheJob` and the freshness
  gates before being trusted.

Danger points found:

- Landing copy still needs claim verification before launch. Current visible
  claims such as `287 companies monitored` and `9,500+ jobs scanned daily`
  should be checked against the active approved scan path, not the old broad
  source universe.
- `agent.js` and `frontend/pages/api/webhook.js` still contain legacy/broad
  fetching code around the active reset path. It is not the current launch path,
  but it is high-risk if reused casually.
- Several user-facing strings and docs contain mojibake/encoding artifacts.
  This is mostly cosmetic, but it matters anywhere rendered publicly or sent in
  Telegram.
- Role audit reports currently disagree. Do not make launch/product decisions
  from only one report.
- Report-generating scripts can overwrite latest report files. Run them
  deliberately and note the timestamp in this tracker when they become the new
  source of truth.

Operating rule from here:

- Keep future product changes small and verified.
- Start from the current public role options and the production decision queue.
- Before changing launch roles, reconcile `npm run release:roles` and
  `npm run release:roles:exact` against the same cache/window, then update this
  tracker again.
- Before changing sources, prove the lane with report-only mode first, then
  cache, then preview, then Telegram.

## 2026-07-26 Preview Client Crash Hotfix

Incident:

- User-reported mobile preview search crash on `nextjoboffer.vercel.app`.
- Screenshot showed the Next/Vercel client-side exception screen after running
  preview search.
- The product did not stay in the loading/result state, so the user saw a full
  application error instead of jobs or a recoverable preview message.

Root cause found:

- Preview API jobs included `badges` from `getTrustBadges`.
- `getTrustBadges` returns badge objects with fields such as `label` and
  `detail`.
- The landing preview UI rendered `job.badges` directly inside JSX tags.
- Once real preview results arrived, React attempted to render an object as a
  child and the browser crashed the page.

Fix:

- `frontend/pages/api/preview-jobs.js`
  - Added `getPreviewBadgeLabels`.
  - Both preview job builders now return `badges` as plain label strings.
- `frontend/pages/index.js`
  - Added preview response normalization for lanes, jobs, badge labels, text
    fields, numeric scores, and URLs.
  - Added defensive lane rendering so missing or malformed lanes cannot call
    `.length` on a bad value.
  - Added invalid JSON response handling so API/server errors become a preview
    error message instead of a client crash.
  - Kept the loading panel active until the request resolves and added a short
    minimum loading display so cached responses do not flash past the user.
  - Added fallback support for an older flat `jobs` response shape.

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.
- `npm.cmd --prefix frontend run build` passed.
- Next build compiled and generated all pages successfully.

## 2026-07-27 Brutal Honest 0-4 Supply Diagnosis

User signal:

- Public preview can now fill 10 jobs for `Remote India Engineering`, `0-4
  years`, `India / Remote`.
- But the 10-card list still contains weak/noisy jobs for the promise:
  - `Engineer I - Field Service`
  - `AI Applications Engineer`
  - `SIEM & SecOps Engineer II`
  - senior/open-level product-company roles without hard 0-4 proof
- This is not good enough for a product that claims strong 0-4 engineering jobs.

Brutal diagnosis:

- The problem is no longer just loading UI or preview speed.
- The product has a junior-quality supply problem.
- `Remote India Engineering` is too broad for a 0-4 public promise.
- The system can produce 10 visible cards by allowing adjacent/broad engineering
  roles, but that is not the same as 10 strong 0-4 software opportunities.
- Showing 10 weak cards is worse than honestly showing 4 strong cards because it
  breaks trust.

Code reason:

- `PUBLIC_LAUNCH_ROLE_OPTIONS` still exposes:
  - `Remote India Engineering`
  - `Software Engineer`
- The stricter early-career decision proof currently targets exact
  `Software Engineer` searches.
- Broad `Remote India Engineering` can bypass some of the exact early-career
  software-quality pressure and let generic engineering/security/field-service
  roles rank too high.

Next brutal move:

- Stop treating `Remote India Engineering 0-4` as a launch-safe promise.
- Either hide it from public preview or change it into a strict
  `Remote India Software Engineering` lane.
- For all public 0-4 engineering preview and Telegram paths, require hard
  junior/software proof before a job can be shown as a strong match.
- Reject broad/noisy domains unless the user explicitly picked that domain:
  - field service
  - service projects
  - SecOps/SIEM/security operations
  - generic AI applications/support roles
  - customer/solutions/sales engineering
  - QA/testing unless QA/SDET is selected
- Keep strong examples:
  - Software Engineer Intern
  - Associate Software Engineer
  - Software Engineer I
  - SDE 1
  - Junior Software Engineer
  - Android/iOS Developer 0-4 when mobile is allowed
  - Backend/Frontend/Full Stack only when exact-role supply is proven

Supply move:

- Build more real 0-4 software supply instead of relaxing filters.
- Run a role-first junior producer sprint:
  - Find fresh India roles with `intern`, `new grad`, `graduate`, `associate`,
    `junior`, `SDE 1`, `Software Engineer I`, `0-2`, `1-3`, `2-4`.
  - Resolve each role to direct ATS/company feed.
  - Promote only companies with repeat junior software proof.
  - Add those companies to the approved radar set.
- The target is not `more scanned rows`; the target is more approved companies
  that repeatedly produce fresh 0-4 software jobs.

Marketing/product boundary:

- Do not claim `10 strong matches delivered` for 0-4 software until the strict
  lane can produce 10 without noisy roles.
- Safer public copy is `up to 10 strong matches` or `the strongest fresh matches
  we can verify today`.
- If the strict lane has only 4 strong jobs today, show 4 strong jobs and say the
  rest are still being watched. Do not pad with weak jobs.

Recommended next implementation:

- Make `Software Engineer` the only public 0-4 launch role.
- Hide or rename `Remote India Engineering` until it has strict junior gates.
- Add tests that reject the exact noisy day-2 examples from the broad 0-4 lane:
  - `Engineer I - Field Service`
  - `AI Applications Engineer`
  - `SIEM & SecOps Engineer II`
- Then run the junior producer discovery/supply sprint before widening the
  public dropdown again.

## 2026-07-27 Exact Domain Dropdown Supply Decision

Question:

- Should `Backend Engineer`, `Full Stack Engineer`, or `Frontend Engineer` be
  exposed in the public dropdown for 0-4 users if each can show at least 5-10
  strong jobs?

Evidence checked:

- Latest strict supply inventory:
  - `Software Engineer`: 10 preview / 10 Telegram, but mixed examples include
    mobile and older software roles.
  - `Backend Engineer`: 1 preview / 1 Telegram for 0-4.
  - `Full Stack Engineer`: 0 preview / 0 Telegram for 0-4.
  - `Frontend Engineer`: 0 preview / 0 Telegram for 0-4.
  - `Remote India Engineering`: 10 preview / 10 Telegram, but samples include
    noisy broad-engineering roles such as field service and AI/support-like
    roles.
- Latest release-readiness audit reports 10 for Backend, Full Stack, and
  Frontend, but samples show the count is heavily padded by adjacent generic
  `Software Engineer` roles rather than exact domain-specific 0-4 supply.
- Read-only live Supabase cache check was attempted, but timed out before a
  clean current result returned. No cache/report/source writes were made.

Decision:

- Do not expose Backend, Full Stack, or Frontend in the public 0-4 dropdown yet.
- Do not use the optimistic `10 visible` number when the visible list is filled
  mostly by adjacent Software Engineer roles.
- A public exact-domain role should require:
  - at least 5 exact-domain 0-4 visible jobs,
  - at least 3 distinct companies,
  - hard junior/open-level proof,
  - no obvious domain noise,
  - repeat proof across more than one audit day.

Current public dropdown implication:

- `Software Engineer` remains the safest public role.
- `Remote India Engineering` is too broad for a junior promise unless stricter
  quality gates are added.
- Backend/Full Stack/Frontend should stay internal until supply improves.

Supply-chain next move:

- Do not add broad job boards to fake volume.
- Run a role-first junior producer sprint for exact domains:
  - Backend: `backend engineer`, `backend developer`, `api engineer`,
    `server-side`, `java backend`, `node backend`, `python backend`.
  - Full Stack: `full stack engineer`, `fullstack developer`, `mern`,
    `react node`, `typescript full stack`.
  - Frontend: `frontend engineer`, `frontend developer`, `react developer`,
    `ui engineer`, `web engineer`.
- For each lead:
  - start from exact fresh 0-4 role URLs,
  - resolve to direct ATS/company feed,
  - verify India/remote eligibility,
  - require junior proof,
  - promote only repeat producer companies into the radar.

Correct next implementation when ready:

- Add a report-only exact-domain audit that counts exact role matches separately
  from adjacent software matches.
- Use that audit as the dropdown gate.
- Only after the exact-domain audit shows 5+ strong jobs should the public
  dropdown add Backend, Full Stack, or Frontend.

## 2026-07-27 Day-2 Preview Low Visible Count Correction

Incident:

- Day-2 public preview showed only 4 visible jobs for `Software Engineer`,
  `0-4 years`, `India / Remote`.
- Public stats shown by the user:
  - 4 jobs shown
  - 23 qualified pool jobs
  - 1640 scanned rows
- The prior speed change returned the fast cache result as soon as there was at
  least one visible job. That made the preview feel faster, but it could stop
  before the verified backup fill had a chance to push the visible list closer
  to 10.

Clarification:

- `scanned` means recent strict cache rows inspected by preview search.
- `qualified pool` means jobs that passed the broader role/location/experience
  gates before final preview display caps and lane rules.
- `jobs shown` is the final visible result count after freshness lanes,
  score/ranking, company caps, and source lane rules.
- Preview can show repeated jobs across days because it is public and not tied
  to a signed-in user history.
- Telegram delivery should still avoid already-sent jobs per user through
  `sent_jobs` and the decision queue exclusion path.
- Fresh jobs should rank first; repeated 2-7 day jobs are acceptable backup
  supply below fresher lanes.

Implementation:

- `frontend/pages/api/preview-jobs.js`
  - Added a `fast_only` preview mode for quick cache-first results.
  - Normal fill mode again runs verified growth top-up whenever visible results
    are below the 10-job target.
  - Increased preview rate limit from 5 to 10 requests/hour because one user
    search can now use a fast request plus a fill request.
  - API now returns `targetVisible`, `needsMore`, and `resultMode` metadata.
- `frontend/pages/index.js`
  - Preview search now runs in two stages:
    1. Fast cache-first request to show initial jobs quickly.
    2. Background fill request when visible jobs are below target.
  - If the fast pass returns zero visible jobs, the main loader stays active
    until the fill attempt finishes.
  - If the fast pass returns some visible jobs, those jobs are shown immediately
    while a single-line `Finding more...` status continues in the background.
  - Changed public stat labels from `visible jobs` and `matched` to
    `jobs shown` and `qualified pool`.

Product boundary:

- This restores the effort to fill the public preview toward 10 without making
  users stare at a frozen full-page loader.
- First visible results should appear from cache faster.
- More results can arrive after the first render if backup sources add safe
  matches.
- Matching, scoring, source eligibility, cache writes, signup, and Telegram
  delivery logic were not intentionally changed.

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.
- `npm.cmd --prefix frontend run build` passed.
- Next build compiled and generated all pages successfully.

Behavior boundary:

- No matching/scoring/source logic was intentionally changed.
- This is a preview UI/API-shape hardening fix only.
- Existing dirty report files were still left untouched:
  - `reports/role-release-readiness-latest.json`
  - `reports/role-release-readiness-latest.md`

## 2026-07-26 Preview Loading UX Correction

User correction:

- The preview loading UI should not show four separate step boxes.
- It should show one single loading message that changes dynamically until the
  preview API returns data.

Implementation:

- `frontend/pages/index.js`
  - Removed the separate visual loading-step grid.
  - Kept one dynamic loading text bound to the current scan stage.
  - Gated preview errors, notices, stats, empty state, and result lanes behind
    `!previewLoading`.
  - Result: while the request is active, the preview panel shows only the single
    changing loading text. After the request completes, it switches to jobs,
    empty state, or error.

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.
- `npm.cmd --prefix frontend run build` passed.
- Next build compiled and generated all pages successfully.

Behavior boundary:

- No API, source, matching, scoring, cache, signup, or Telegram behavior was
  intentionally changed.

## 2026-07-27 Preview Loading And Speed Follow-Up

User correction:

- The loading text must not stop on `Ranking the top matched jobs`.
- While the preview API is still pending, the UI must keep changing one single
  loading message so users can tell the search is still alive.
- Preview results are taking too long to appear.

Implementation:

- `frontend/pages/index.js`
  - Replaced the capped loading step index with a continuously incrementing
    index.
  - Loading now cycles through one single dynamic text line for as long as the
    request is pending.
  - Added changing dots to the loading text so even repeated stages visibly
    update.
- `frontend/pages/api/preview-jobs.js`
  - Removed the extra Supabase `count=exact` request from preview search.
  - Reduced preview cache scan cap from 8000 rows to 3000 recent strict cache
    rows.
  - Changed verified growth top-up behavior: if cached/direct scoring already
    produces at least one visible preview job, return it immediately instead of
    waiting for the slower backup fill to reach 10.
  - Verified growth top-up still runs when the cache/direct path produces zero
    visible preview jobs.

Speed boundary:

- This improves time-to-first-visible-preview-result.
- It may show fewer than 10 jobs faster instead of waiting to fill all backup
  slots.
- Matching, scoring, source eligibility, cache writes, signup, and Telegram
  delivery logic were not intentionally changed.

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.
- `npm.cmd --prefix frontend run build` passed.
- Next build compiled and generated all pages successfully.

## 2026-07-27 Landing Pricing Section And Vote Capture

Implementation:

- `frontend/pages/index.js`
  - Added a simple two-column pricing section between `How it works` and the
    sample Telegram card.
  - Left card: Free plan.
  - Right card: Pro plan with a `Coming soon` badge.
  - Free copy covers:
    - fresh daily jobs with top 3 matched first,
    - top 10 preview,
    - Telegram delivery,
    - one useful shortlist every 24 hours.
  - Pro copy covers:
    - fresh arrivals every 2 hours,
    - Telegram and email delivery,
    - unlimited strong-match preview,
    - top-ranked jobs first,
    - top 3 stack-matched auto-apply recommendations.
  - Added a Yes/No usefulness question below pricing.
  - Yes/No buttons post to the existing `/api/feedback` endpoint.

Feedback storage:

- No database migration added.
- Pricing votes reuse the existing `landing_feedback` table through
  `/api/feedback`.
- Vote payload:
  - `rating`: 4 for Yes, 1 for No
  - `message`: `pricing_useful_yes` or `pricing_useful_no`
  - `context.type`: `pricing_usefulness_vote`
  - `context.section`: `pricing`

Verification:

- `npm.cmd test` passed.
- Result: 112 tests passing, 0 failing.
- `npm.cmd --prefix frontend run build` passed.
- Next build compiled and generated all pages successfully.

Behavior boundary:

- No preview, matching, scoring, source, cache, signup, or Telegram delivery
  behavior was intentionally changed.
