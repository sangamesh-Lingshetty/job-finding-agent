# NextOffer: Complete Project Handoff

Generated 2026-10-28. This document is written for the next Claude session that takes over this
project. It covers everything: the owner's goal, the old system and its audit, the research, the new
agent (architecture, data, scoring rules, every bug fixed and why), current numbers, constraints,
open decisions and the recommended roadmap. Every number here was measured on 2026-10-28 and can be
re-checked with the commands in section 15.

---

## 1. TL;DR

- **Owner**: Sangamesh (git user "Sangamesh"), a backend engineer in Bengaluru with ~1.5 years of
  experience (Node.js, TypeScript, AWS, PostgreSQL), currently job hunting.
- **Goal**: one place that finds good, correct jobs for him (remote roles open to India, plus hybrid and
  onsite in Bengaluru) so he never has to check LinkedIn, Naukri, Cutshort or Wellfound. First for
  himself; later possibly open source or a paid product.
- **History**: the original product ("NextOffer", v1: Telegram job alerts + Next.js site + Supabase)
  stopped producing good results. It was audited, the market was researched, and a new personal agent
  (v2, folder `agent/`) was built from scratch alongside it.
- **State now**: v2 works end to end on Windows. It crawls 32,835 company job boards plus Amazon,
  Microsoft and Google, stores 129,229 open India/remote jobs, and the latest digest shows 110 matches
  for the owner (29 remote, 27 hybrid, 54 onsite) out of 333 that passed his filters. 37 agent tests pass.
- **Nothing is committed or pushed.** The owner explicitly said: edit freely, never commit or push.
- **No paid APIs.** The owner does not want to spend money now. The optional AI check uses OpenRouter
  free models; no key has been added yet, so it is currently off.

---

## 2. Owner, goal and constraints

### 2.1 Owner context (for profile decisions, not to be hard-coded)
Backend Software Engineer at AqueraLabs, Bengaluru (Feb 2025 to present). Skills: TypeScript,
JavaScript, Node.js, Express, NestJS, REST, microservices, event-driven systems, AWS (Lambda, SQS, SNS,
S3, DynamoDB, API Gateway), PostgreSQL, MySQL, MongoDB, Redis, React, Next.js, React Native, LLM APIs.
B.Sc. Computer Science, 2025. Has shipped side products (GetQuest, DeepLock, My Habit, NextOffer).
The owner said explicitly: **do not hard-code anything from his resume**. His preferences live only in
`agent/profile.json` (git-ignored data file).

### 2.2 Hard constraints (respect these)
1. **Never commit or push.** Edits are fine; git operations that change history or remotes are not.
2. **No spending.** No paid APIs or services unless the owner changes this. Free tiers only.
3. **No scraping of LinkedIn or Naukri** directly (terms of service, bot protection, commercial risk).
   Paid aggregator APIs were researched as a later option only.
4. **Safety boundary already hit once**: reverse-engineering TurboHire's anonymous access-token flow
   (to reach Flipkart's jobs) was blocked by the Claude Code safety classifier. Do not work around it;
   ask the owner how to proceed.
5. **Windows machine quirks**:
   - `node` is at `C:\Program Files\nodejs\node.exe` and is **not on cmd.exe's PATH**. That is why
     `npm test` fails here. Use `node --test` directly from Git Bash, and `agent/run-daily.cmd` (which
     uses the full path) for Task Scheduler.
   - Node is v22.19.0 locally (GitHub Actions in v1 used Node 24). `node:sqlite` is experimental on 22
     and prints a warning; `agent/lib/db.js` suppresses only that warning.

---

## 3. Timeline of this engagement

1. **Full read-only audit** of the v1 repo (section 5). Found 3 security holes, several correctness
   bugs, and ~1,300 lines of dead code.
2. **Market and data-source research** (section 6). Conclusion: company ATS boards + open board lists +
   an AI classifier, not more scraping of job portals.
3. **Plan**: rebuild a small v2 "personal agent" around (a) a large board registry, (b) incremental
   crawling, (c) a better classifier, (d) a digest with feedback.
4. **Built v2** in `agent/`, crawled all boards, then iterated on real results ~6 times, fixing
   classification and ranking errors found by reading the actual output (section 10).
5. **Added** big-tech first-party adapters (Amazon, Microsoft, Google), a company-board finder, local
   feedback server, learning from Hide, OpenRouter free AI provider, Windows launcher, and a fix for a
   silent mid-crawl crash.

---

## 4. Repository map

**2026-10-29 cleanup: the repo is now agent-only.** The owner confirmed the v1 product (Vercel site,
GitHub Actions, Telegram bot for signed-up users) is no longer needed. All v1 code was deleted from the
working tree (still in git history at commit `35ea18f`); the four v1 files the agent uses were moved
unchanged into `agent/lib/legacy/`, and the seeds into `agent/seeds/`. The agent loads nothing outside
`agent/` and root `node_modules/` (verified via `require.cache`).

```
.
├── README.md                   Short project README
├── PROJECT_HANDOFF.md          This document
├── package.json                name nextoffer-agent; deps: dotenv, xml2js, @anthropic-ai/sdk; node >=22.5
├── .gitignore                  node_modules, .env, agent/data, agent/out, agent/profile.json, _archive
├── _archive/                   git-ignored; retired owner WIP + v1 secrets file (see section 16)
└── agent/
    ├── run.js                  CLI entry: daily | boards | crawl | rank | serve | find | why | status
    ├── run-daily.cmd           Windows Task Scheduler launcher (full node path, logs to agent/out/daily.log)
    ├── README.md               User guide for the agent
    ├── profile.json            Owner's preferences (git-ignored)
    ├── profile.example.json    Generic template (committable; used by tests)
    ├── boards.extra.json       Hand/`find`-added boards
    ├── lib/
    │   ├── util.js             HTTP with hard timeouts, retry, pool, deadlines, html→text, dates
    │   ├── db.js               SQLite schema (boards, jobs, feedback, deliveries, runs) + feedback API
    │   ├── boards.js           Registry import: open lists + first-party + extra + seeds
    │   ├── ats.js              10 ATS adapters (list + optional hydrate) + registry of adapters
    │   ├── firstparty.js       Amazon, Microsoft, Google career-site adapters
    │   ├── crawl.js            Due-board selection, per-platform rate limits, storage, closing, hydrate
    │   ├── location.js         India/remote/hybrid/onsite + India-eligibility analysis
    │   ├── classify.js         Role family, seniority, experience years, skill matching
    │   ├── profile.js          Profile defaults + validation
    │   ├── rank.js             Hard gates + scoring + reasons/cautions + dedupe + learning from Hide
    │   ├── llm.js              Optional AI verdicts: OpenRouter free models or Anthropic
    │   ├── report.js           HTML digest + JSON + Telegram push
    │   ├── finder.js           `find`: locate a company's board on common ATS platforms
    │   └── legacy/             Unchanged v1 files still in use (see legacy/README.md):
    │                           jobEngine.js, companyRegistry.js, sources/productCompanyRadar.js,
    │                           sources/officialCareersJsonLd.js
    ├── seeds/company-seeds/    v1 seed JSON (imported into the registry; 253 boards)
    ├── test/                   http.test.js, location.test.js, rank.test.js (41 tests)
    ├── data/agent.db           SQLite database (~390 MB, git-ignored)
    └── out/                    digest.html, digest.json, daily.log (git-ignored)
```

What the agent reuses from v1: `legacy/jobEngine.js#extractRequiredYears` (years parser), the Keka and
Oracle Cloud adapters in `legacy/sources/productCompanyRadar.js#fetchCompanyJobs`, and the companies in
v1's radar watchlist and `seeds/company-seeds/*.json`. Next refactor: port those into `agent/lib/` and
delete `legacy/` (most of `jobEngine.js`, ~5,000 lines, is no longer called).

Sections 5 and 5.5 below describe v1 **as it was before deletion**; they matter only if v1 is ever
restored from git history or still deployed somewhere (Vercel deployment and GitHub Actions run from
the remote repo until a push removes them).

---

## 5. v1 system and audit findings (all still unfixed in v1)

### 5.1 How v1 works
- GitHub Actions: `supply-cache.yml` (06:15 IST) and `supply-tier-a-diff.yml` (3x/day) crawl sources
  into Supabase `job_cache`. `jobs.yml` (08:00 IST) runs `agent.js`, which loads 7 days of cache,
  scores per user with `buildUserDecisionQueue` (jobEngine.js), and sends up to 10 jobs per user on
  Telegram, recording them in `sent_jobs`.
- Vercel site (`frontend/`): public preview (`/api/preview-jobs`), signup with a token, Telegram webhook
  (`/api/webhook`) that activates users and sends first jobs, admin page with a token.
- v1 watched only **133 approved companies**, and used ~1,000 hard-coded keyword rules to decide
  location and experience. That small universe plus brittle rules is the root cause of poor results.

### 5.2 Security (must fix before any public use)
1. `frontend/pages/api/webhook.js`: **no `X-Telegram-Bot-Api-Secret-Token` check**. Anyone can forge
   Telegram updates (mark others' jobs applied/skipped, spam feedback, trigger scans).
2. `frontend/pages/api/signup.js`: **anyone can overwrite any user's profile by email**; for users not
   yet activated, the attacker receives a fresh token and can bind their own Telegram to the account.
3. `frontend/pages/api/preview-jobs.js`: public endpoint can trigger live crawls of ~133 companies and
   write to `job_cache`; its rate limiter fails open and is racy.

### 5.3 Correctness and reliability
4. Webhook welcome sends `user.name` unescaped with `parse_mode: HTML`; names with `&` or `<` break
   onboarding and cause Telegram retry loops.
5. `agent.js` run loop has no per-user try/catch; one Supabase error stops delivery for all later users.
6. `agent.js` dedupes stale warm-cache rows before freshly refreshed rows, so re-seen jobs can be
   rejected as stale.
7. Webhook first-run and preview live scans likely exceed Vercel function duration (no `maxDuration`).
8. `jobSources.js` reads repo-root `data/verified-junior-backup-research.json`; likely absent on Vercel.
9. `scripts/lib/supplyMemory.js`: 24 MB `state.json` written non-atomically; a parse error returns `{}`
   and the next save wipes memory. Its UTM regex only strips a param literally named `utm_`.
10. `supply-cache.yml` caps the job at 35 minutes while stage timeouts sum to ~110 minutes; the
    SIGKILL fallback in `run-daily-supply-pipeline.js` never fires (`child.killed` is true after SIGTERM).
11. `sent_jobs (user_id, job_id)` has only a non-unique index; workflows lack `concurrency:` groups.
12. ~26 real user emails are committed in `reports/delivery-gate-audit-latest.*` and
    `reports/daily-supply-pipeline-latest.json` (repo is private; still should be removed).
13. No row-level security in Supabase SQL files; base tables (`users`, `sent_jobs`, `job_cache`,
    `preview_rate_limit`) have no `CREATE TABLE` in the repo.
14. `npm run cache:clear` deletes the entire production `job_cache` without confirmation.
15. **Uncommitted owner change** to `scripts/build-tavily-fresh-remote-discovery.js` pins 20 "recall
    repair" queries that consume the entire 20-query daily budget: 0 of 509 rotating queries run.

### 5.4 Dead code
~1,300 lines in `agent.js` (17 fetchers and local scoring), all of `agent2.js`, 7 helpers in
`preview-jobs.js`, duplicate fetchers in `webhook.js`; `TELEGRAM_MIN_*` env vars read but unused;
`CLASSIFICATION_VERSION` never checked.

### 5.5 v1 test status
`node --test` → 444 tests, 440 pass, **4 fail, all pre-existing** (none caused by v2):
2 from the owner's uncommitted Tavily change (non-`site:` queries; LinkedIn reclassified),
1 date time-bomb (`producerGrowthReport.test.js` hard-codes 2026-09-05),
1 undiagnosed (`dailyQualityGateReport.test.js:194`). Tests load the real `.env`.

---

## 6. Research findings

### 6.1 Where good jobs actually are
- Companies post first on their own **ATS boards**, most with free public JSON APIs: Greenhouse,
  Lever, Ashby, SmartRecruiters, Workable, Recruitee, Workday, Oracle Cloud; Indian ones: Keka,
  Darwinbox, Zoho Recruit, TurboHire.
- **Open, MIT-licensed board inventories exist**: `kalil0321/ats-scrapers` (~25k boards, 40+ ATS),
  `Feashliaa/job-board-aggregator` (Greenhouse/Lever/Ashby slugs), Open Jobs `slugs.json` (~10.7k),
  `edwarddgao/openapply` (Common Crawl-derived), `ConorsCode/open-jobs-data`.
- **Common Crawl** can discover more tenants (one project found 302 working Keka and 79 Darwinbox boards).
- Big tech has public career APIs: Amazon (`amazon.jobs/en/search.json`), Microsoft
  (`apply.careers.microsoft.com/api/pcsx/search`, rate-limited), Google (job list embedded as JSON in
  the results page).
- **Workday**: one `searchText: "India"` query returns the India subset of a global tenant.
  **SmartRecruiters**: `?country=in` filter. **Lever**: `country` field. **Greenhouse**: `first_published`.

### 6.2 Aggregator APIs (paid, for later gap-filling)
JSearch / OpenWeb Ninja (Google for Jobs incl. LinkedIn/Indeed; ~$25/mo for 10k requests),
JobsPipe (repo already has a key; ~$20/mo entry), TheirStack ($49+/mo), SerpApi Google Jobs ($25+/mo).

### 6.3 Legal and compliance
- LinkedIn guest-jobs scraping: contract/ToS risk (hiQ v. LinkedIn covers CFAA only); avoid for a product.
- Naukri: no public API, Akamai bot protection; avoid.
- India **DPDP Rules 2025**: most duties due ~May 2027 (consent, deletion, minimisation, 72-hour breach
  notice). Relevant if this becomes a public product.

### 6.4 Competitors (India)
Jobrix (Telegram, Pro ₹349–499/mo), Prefetch (email, ATS boards, from ₹99/mo), Jobspiq (free beta),
HiringCafe (free, global). Gap found: none reliably verifies that a "remote" role is open to India.
Scam job posts on Telegram/WhatsApp are common in India, so "official apply link, verified" is a trust
differentiator.

### 6.5 Free AI
OpenRouter `:free` models: 20 requests/minute, 50/day (1,000/day after a one-time $10 credit purchase).
Published evals: LLM extraction of remote policy ~77–97% accurate depending on prompt; numbers
(years) weaker than categorical fields.

---

## 7. v2 architecture

### 7.1 Pipeline
```
boards ──► crawl (due boards only) ──► store India/remote listings ──► rank:
 registry     per-platform limits         SQLite jobs table             gates → hydrate descriptions
                                                                         → optional AI → score → dedupe
                                                                                │
                      digest.html / serve (feedback) / Telegram ◄────────────────┘
```
`node agent/run.js daily` = import boards if the registry is empty → crawl up to 3,000 due boards →
rank → digest (+ Telegram if enabled).

### 7.2 Data model (`agent/data/agent.db`)
- `boards(id = "<ats>:<slug>", ats, slug, name, url, source, added_at, last_checked_at, last_ok_at,
  fail_count, last_error, total_jobs, india_jobs, next_check_at)`
- `jobs(id = "<board id>:<external id>", board_id, ats, company, title, location, locations_json,
  country_codes, workplace_type, remote_flag, url, description, detail_ref, posted_at, first_seen,
  last_seen, status open|closed, exp_min, exp_max, llm_json, llm_model, llm_checked_at)`
- `feedback(job_id PK, action applied|hidden|saved, company, title, at)`
- `deliveries(job_id, profile_key, channel, delivered_at)` for Telegram de-duplication
- `runs(id, command, started_at, finished_at, summary_json)`; a run with `finished_at` NULL means the
  process died (that is how the silent crash was found).

### 7.3 Board registry and coverage (2026-10-28)
| ATS | boards | reachable | with India jobs |
| --- | ---: | ---: | ---: |
| greenhouse | 9,889 | 6,505 | 544 |
| lever | 4,832 | 2,497 | 186 |
| workable | 4,753 | 4,703 | 232 |
| ashby | 4,284 | 3,403 | 194 |
| workday | 3,532 | 3,399 | 663 |
| smartrecruiters | 2,750 | 2,750 | 203 |
| oracle | 1,278 | 1,278 | 175 |
| recruitee | 1,165 | 1,103 | 37 |
| keka | 184 | 183 | 169 |
| darwinbox | 165 | 48 | 33 |
| amazon / microsoft / google | 1 each | 1 each | 1 each |
| **total** | **32,835** | **25,872** | **2,439 companies, 42,585 India jobs** |

Sources: kalil0321 CSVs (10 ATS), Feashliaa JSON (3 ATS), first-party (3), `agent/boards.extra.json`
(Udaan, Whatfix, Capillary, Swiggy, CRED, Spinny), legacy radar watchlist + `agent/seeds/company-seeds/*.json`.

### 7.4 Crawl policy (`crawl.js`)
- Store a listing only if it is India-located or marked remote (`location.js#isPotentiallyRelevant`).
- Recheck: boards with India jobs every 8 h; with only remote jobs 24 h; active boards with neither every
  3 days; empty boards 14 days; dead (404/410) 30 days; other failures back off; HTTP 429 retries in 1 h.
- Order: known India producers first, then never-checked, then by due time; platforms interleaved.
- Per-platform limits: workable 2 concurrent + 700 ms gap; darwinbox 1 + 1.5 s; recruitee 4;
  smartrecruiters 6; oracle/keka 4; microsoft 1 + 1.5 s; google/amazon 1.
- Hard deadlines: every HTTP request races a timeout (fetch **and** body read); every board has a
  deadline (120 s; 300 s for big paged sources); every description fetch 90 s.
- Jobs not seen on a **complete** board fetch are closed. Jobs not seen for 3 days are excluded from ranking.
- Descriptions are fetched (hydrated) only for jobs that survive the cheap gates (≤2,500 per run).

### 7.5 Adapters (`ats.js`, `firstparty.js`)
| ATS | list endpoint | notes |
| --- | --- | --- |
| greenhouse | boards-api `/v1/boards/{slug}/jobs` | hydrate `/jobs/{id}` (entity-encoded HTML); `first_published` |
| lever | api.lever.co `/v0/postings/{slug}?mode=json` | includes description, `country`, `workplaceType` |
| ashby | posting-api `/job-board/{slug}` | `isRemote`, `workplaceType`, secondary locations |
| smartrecruiters | `/v1/companies/{slug}/postings?country=in` | up to 1,500; hydrate posting detail |
| workable | `/api/v1/widget/accounts/{slug}` | widget > v3 (more jobs); hydrate `/api/v2/.../jobs/{code}`; aggressive 429s |
| recruitee | `{slug}.recruitee.com/api/offers/` | remote/hybrid/on_site flags |
| workday | `POST /wday/cxs/{tenant}/{site}/jobs` searchText "India" | up to 200; hydrate detail; relative "Posted N days ago" |
| darwinbox | `{host}/ms/candidateapi/job?page=N` | structured experience years; most tenants behind Cloudflare (403) |
| keka, oracle | delegated to v1 radar `fetchCompanyJobs` | marked incomplete (never auto-closed) |
| amazon | `amazon.jobs/en/search.json` India + software-development | uses basic qualifications only (not preferred) |
| microsoft | PCSX search, 10/page, newest 400, 2.5 s gap | keeps partial results when throttled |
| google | results page `AF_initDataCallback ds:1` JSON | fields 0 id, 1 title, 4 min quals, 9 locations, 12 posted |

### 7.6 Location analysis (`location.js`)
- India detection from structured country codes, 19 canonical Indian cities with aliases
  (e.g. `bengaluru` = bangalore/blr; `delhi-ncr` = gurgaon/gurugram/noida/...), and state names.
  "Indiana/Indianapolis, IN" is not India.
- Work mode: ATS field first; else location text (remote/hybrid); else description hints for India jobs.
- Remote roles without an India location: scoped by foreign terms in the location (countries, cities,
  regions, US state codes) → `restricted`; description restrictions (US work authorization, residency,
  clearance, US time zone required) → `restricted`; "worldwide/global" → `global` (likely);
  APAC/Asia → `apac`; explicit "open to India / remote India" → yes; plain "Remote" → `unspecified`.
- "Anywhere in France, Spain" counts as restricted (only explicit worldwide/global overrides countries).

### 7.7 Classification (`classify.js`)
- Role families in priority order: management, customer_eng (support/solutions/sales/forward-deployed),
  embedded_hw, data_science, data_eng, devops, security, qa, mobile, fullstack, backend (incl. "Python/Java/
  .NET Engineer"), frontend, software, **then** non_engineering (catch-all for business words), then
  other_engineer (bare "Engineer"). Teaching titles are decided by the main title before any bracket.
- Seniority: intern, manager, staff, lead, senior words win; then numeric level after the role noun
  ("Developer 4" → senior, "Engineer II" → mid, "SDE 1" → junior); then junior/mid words; else unspecified.
- Experience: structured ATS numbers first (Darwinbox); else v1's `extractRequiredYears` on the
  description after removing company-history lines ("For over 20 years, Acme...") and
  preferred/nice-to-have lines; values above 15 are ignored.
- Skills: alias-aware matching ("NodeJS" = node.js); avoids false hits like "rest of the team".

### 7.8 Ranking (`rank.js`)
**Gates, cheapest first** (≈90% of jobs fail on the title, so description parsing runs only for survivors):
excluded title keyword → excluded company → role family (business/management/hardware/customer roles
can never pass by keyword) → seniority → language-gated title (e.g. "German Speaking") → freshness
(posted ≤ `maxAgeDays`, or first seen ≤ `undatedMaxSeenDays` if undated) → location gate (remote needs
an accepted scope and not restricted; hybrid/onsite needs an accepted city; India with no named city
passes with a warning) → experience (`min > maxRequiredYears`) → AI verdict (see below).

**Score (0–100)**, every component explained on the card:
- title keyword hit +22 (else first family +18, other +14)
- skills: primary ×6 (max 24) + secondary ×2 (max 6); −10 if a stack-specific role mentions none of the
  core skills (generic "software" roles exempt)
- title names a stack not in the profile (e.g. .NET, Python, Java) −18
- description requires a non-English language −15; title asks US time-zone hours −10; description
  asks US/EU overlap −5
- experience: fits (min ≤ years+0.5) +15; stretch +8; unstated +9 (junior titles +13)
- location: remote India/yes +15, remote likely +10; hybrid +12; onsite +9; unknown city −4
- freshness: ≤1 d +15, ≤3 d +12, ≤7 d +9, ≤14 d +5, else +2
- learning: ≥2 jobs hidden at the same company → −8 per extra hide (max −20)
- AI: fit strong +5, weak −15
Digest = deduped (company + title + mode), score ≥ `digest.minScore` (or saved), hidden/applied removed,
top `digest.maxJobs`.

### 7.9 AI layer (`llm.js`), optional
- Provider `openrouter` (free models, auto-picks a free model with structured-output support, tries up
  to 4) or `anthropic` (official SDK `@anthropic-ai/sdk` 1.3.0, model `claude-opus-5-5`, effort low,
  server-side fallbacks). Chosen by `llm.provider` or by which key is in `.env`.
- Checks only the top `maxJobsPerRun` (25) with descriptions, ≤ `maxPerDay` (45), paced `minIntervalMs`
  (3.5 s). Verdict JSON: india_eligible, work_mode, min_years, seniority, fit, reason. Parsed leniently.
- **Safeguards**: the AI cannot reject a job with an India office location, and its years only apply
  when the posting states none.

### 7.10 Output and feedback
- `agent/out/digest.html` (self-contained; filters remote/hybrid/onsite/new; search; light/dark) and
  `digest.json`.
- `node agent/run.js serve` → http://localhost:4321 (bound to 127.0.0.1). Applied/Save/Hide are written
  to the `feedback` table; hidden and applied jobs never return; saved jobs always show.
- Telegram: `telegram.enabled` + `TELEGRAM_TOKEN` + `AGENT_TELEGRAM_CHAT_ID` → one message with up to
  10 new matches; deliveries recorded so nothing repeats. Not enabled yet (no chat id).

### 7.11 Tools
- `find --company="A,B"`: probes Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Keka,
  Darwinbox with 8 slug spellings in parallel; saves only boards that list India jobs (same-name
  companies abroad are rejected) to `agent/boards.extra.json`.
- `why --q="Company or title"`: shows SHOWN/FILTERED + the stage and reason for each stored job.
- `status`: registry and job counts.

---

## 8. Current results (2026-10-28)

- Open India/remote jobs: **129,229** (1,059 closed).
- Passed the owner's filters: **333**. Shown in digest: **110** (29 remote, 27 hybrid, 54 onsite).
- Funnel: role 111,692 · seniority 8,195 · freshness 4,519 · title exclusions 3,112 · location 1,005 ·
  experience 365 · language 8.
- Top results include: Integration Developer (Node.js, TypeScript on AWS); Software Engineer roles at
  Cisco, UiPath, Smartsheet, Eurofins, Smiths Group; SDE 1 at WEX; Supabase (remote); Lenskart backend;
  Amazon SDE roles (≈57–58, they ask 3+ years); Nike SWE II.
- Daily run time when most boards are fresh: a few minutes; first full crawl of all boards: ~1 hour.
- AI check: 0 jobs checked (no key). Feedback rows: 0 (owner has not used `serve` yet).

---

## 9. Owner profile (current `agent/profile.json`)
Families backend, fullstack, software; 15 title keywords (backend, node, typescript, software engineer,
software developer, software development engineer, sde, full stack, api, integration engineer, product
engineer, ...); primary skills node.js, typescript, javascript, aws, postgresql, rest api,
microservices; secondary nestjs, express.js, redis, mongodb, mysql, dynamodb, lambda, sqs, event-driven,
react, next.js, llm; experience 1.5 years, max required 3, accepts junior/mid/unspecified; remote scopes
india/global/apac/unspecified; hybrid and onsite **Bengaluru only**; freshness 21 days; excluded titles
intern, internship, trainee, php, wordpress, salesforce, sap, mainframe, cobol, campus, graduate program,
new grad, new graduate; digest minScore 50, maxJobs 150; AI enabled with provider openrouter (inactive
until a key exists); Telegram off.

---

## 10. Quality iterations and bugs fixed (keep these fixed)

Found by reading real output, not by guessing. Each has a test where noted.

| # | Problem seen | Root cause | Fix |
| --- | --- | --- | --- |
| 1 | Ranking took >5 min | description regexes ran on all 90k jobs before title gates | lazy gates, cheapest first (22 s) |
| 2 | "Anywhere in France, Belgium, Spain" shown as worldwide | "anywhere" overrode named countries | only explicit worldwide/global override (test) |
| 3 | "Mandarin-speaking" roles shown | no language gate | language-gated title filter (test) |
| 4 | .NET/Python roles scored like Node roles | title words outweighed stack | stack-conflict −18; skills reweighted (test) |
| 5 | Support/solutions/field "Engineer" roles shown | bare "engineer" mapped to software | customer_eng and other_engineer families (test) |
| 6 | Smartsheet rejected "needs 20+ years" | "For over 20 years, Smartsheet has..." | requirement-text cleaning, >15 ignored (test) |
| 7 | "Backend Engineer (Retail)" rejected | business words checked before engineering | engineering families first (test) |
| 8 | "Web Developer (Back-End)" as frontend, "Python Engineer" as other | rule order/coverage | backend before frontend; language+engineer rule (test) |
| 9 | Campus graduate programs (IIT-specific) shown | profile-specific | excluded via profile data, not code |
| 10 | Workable 4,354 HTTP 429s | no per-platform limits | limiter + 429 retry in 1 h |
| 11 | SmartRecruiters cut at 400 | page cap | raised to 1,500 |
| 12 | Daily run died silently at ~board 500 (exit 0) | aborted stalled body read left `response.text()` pending forever; event loop drained | race fetch and body against timeout; per-board deadline; `beforeExit` stall report (regression test with a stalling server) |
| 13 | Amazon SDE roles scored ~36 (hidden) | "Software Development Engineer" ≠ "software engineer"; generic SWE penalized for no stack words | keyword added (profile); penalty only for stack-specific roles (test) |
| 14 | Microsoft "India, Multiple Locations" rejected | city required | unknown India city passes with warning (test) |
| 15 | Instructor role with tech list shown; "Developer 4" accepted as non-senior | bracket tech list matched API; numeric levels unhandled | main-title teaching check; numeric level rule (tests) |
| 16 | `find` saved wrong "Navi", "Slice" | same-name foreign companies | save only boards with India jobs |
| 17 | Microsoft list failed entirely on 429 | throttling | slower pacing, keep partial results |

---

## 11. Tests
- `node --test agent/test/*.test.js` (same as `npm test`) → **41 pass, 0 fail**. Tests use
  `agent/profile.example.json`, never the owner's profile, and an in-memory SQLite for feedback.
- The 407 v1 tests (and their 4 pre-existing failures) were removed with v1 on 2026-10-29.

---

## 12. Operations

### Commands
```
node agent/run.js daily                    # full run (what the scheduler runs)
node agent/run.js serve                    # http://localhost:4321 digest with saved feedback
node agent/run.js why --q="Razorpay"       # why jobs were shown/filtered
node agent/run.js find --company="Acme,Foo"
node agent/run.js crawl --ats=workday --limit=500 --concurrency=16
node agent/run.js rank --no-ai --no-telegram
node agent/run.js status
npm run agent | agent:boards | agent:crawl | agent:rank | agent:serve | agent:why | agent:status
```
(`npm run` fails on this machine because node is not on cmd's PATH; use `node` from Git Bash.)

### Scheduling (not yet installed)
```
schtasks /Create /SC DAILY /ST 08:00 /TN "NextOffer agent" /TR "\"D:\job hunting agent\agent\run-daily.cmd\""
```

### Environment variables (root `.env`)
Used by v2: `OPENROUTER_API_KEY` (free AI, not set), `ANTHROPIC_API_KEY` (paid, not wanted),
`TELEGRAM_TOKEN` (exists, from v1 bot), `AGENT_TELEGRAM_CHAT_ID` (not set), `AGENT_DB_PATH` (optional).
The `.env` also holds v1 secrets (Supabase, Telegram, Tavily, JobsPipe, Adzuna, FindWork, Jooble); never
print values.

### Storage
`agent/data/agent.db` is ~390 MB (descriptions). Not in git. If size matters: drop descriptions of
closed jobs or jobs that failed the title gate.

---

## 13. Known gaps and limitations
1. **Flipkart and Pine Labs/Setu** use TurboHire (needs an anonymous token; reverse-engineering was
   blocked by the safety classifier). **Zoho** uses Zoho Recruit (no adapter). **PhonePe, Atlassian,
   Postman, Rippling, Zepto, Zerodha, Juspay, Myntra, Nutanix, ShareChat, Chargebee, Acko, Practo,
   Nykaa, Hasura** load jobs from their own sites (static HTML shows no ATS) and need individual work.
2. **Darwinbox**: most tenants block with Cloudflare 403 (48 of 165 reachable).
3. **Microsoft**: only the newest ~90–400 jobs per run because of throttling; most of its India software
   roles are in Hyderabad (filtered by the current Bengaluru-only profile).
4. **Remote India supply is genuinely small** (29 remote matches today); hybrid/onsite carry volume.
5. Some Oracle-hosted listings show internal tenant names as company (e.g. "Fa Etvl Saasfaprod1").
6. Keka/Oracle boards are marked incomplete, so their removed jobs are not auto-closed (they drop after
   3 days unseen instead).
7. No hand-labeled precision set yet; quality was judged by reading results.
8. Not yet covered ATS with many Indian offices of global firms: SAP SuccessFactors, iCIMS, Taleo,
   Phenom, Eightfold (the kalil0321 lists include ~3,000 SuccessFactors/iCIMS boards).
9. The v1 security issues (section 5.2) remain if the v1 site is still deployed.

---

## 14. Decisions pending (owner's call)
1. Add **Hyderabad** (and/or Pune, Chennai, NCR) to hybrid/onsite cities? (Large Microsoft/Amazon supply.)
2. **Flipkart**: accept the gap, ask permission for another approach, or use a paid aggregator later.
3. Add a free **OpenRouter key** to enable the AI check?
4. Install the **daily scheduled task**? Enable **Telegram** (needs his chat id)?
5. What to do with **v1**: take the public site down or fix the security issues first; archive or delete
   v1 scripts/reports; remove committed user emails.
6. Product direction: stay personal, open-source the agent (open core), or build a paid hosted version.
7. Whether to commit the v2 work (owner has said not to so far).

---

## 15. Recommended roadmap
**Next (quality and coverage)**
1. Owner uses `serve` for a few days and hides bad results; review hidden reasons and tune rules.
2. Build a ~300-job hand-labeled set from his feedback; measure precision (target ≥90% correct on
   location, role and experience) before any further rule changes.
3. Adapters for SuccessFactors and iCIMS (largest remaining India supply), then Zoho Recruit.
4. Fix company display names (Oracle/Workday tenant names → real names via board name or JSON-LD).
5. Common Crawl discovery of more Keka/Darwinbox/Workday/Greenhouse tenants with India jobs.
6. Enable free AI check; compare AI verdicts against owner feedback before trusting it more.

**Then (product)**
7. Telegram/email daily push to his own chat; later multi-user.
8. If going public: fix v1 security (section 5.2), DPDP-ready data handling, and decide open core
   (open-source crawler/classifier; hosted alerts ₹99–199/month) vs personal-only.
9. Optional paid gap-fill (JSearch/JobsPipe) for LinkedIn-only postings, deduped to official URLs.

---

## 16. Uncommitted changes inventory (nothing is committed)
**Created**: `agent/` (all files), `PROJECT_HANDOFF.md`, rewritten `README.md`.
**Modified**: `.gitignore`, `package.json` (agent-only scripts; deps dotenv, xml2js,
@anthropic-ai/sdk; node-cron and node-fetch removed), `package-lock.json`.
**Deleted from the working tree** (restorable with `git restore <path>` or `git checkout 35ea18f -- <path>`):
`frontend/`, `scripts/`, `reports/`, `test/` (v1), `data/`, `.github/workflows/`, `agent.js`, `agent2.js`,
`END_TO_END_REPO_OVERVIEW.md`, `MILLION_DOLLAR_AGENT_ROADMAP.md`, `PHASE*.md`,
`REMOTE_INDIA_PRODUCT_RESET.md`, `SUPABASE_*.sql`.
**Archived, not deleted** (`_archive/wip-2026-10-uncommitted/`, git-ignored): the owner's untracked
Tavily/recall work (3 scripts, 2 tests, 10 reports, `data/staging/`), a patch of his uncommitted
edits to tracked v1 files (`uncommitted-diffs/v1-uncommitted-changes.patch`, since git history only
has the committed versions), `frontend.env.local` (v1 Vercel secrets) and `sent-jobs.json`.
If the owner commits this cleanup and pushes, the v1 GitHub Actions and the Vercel build stop.

---

## 17. How to verify this document quickly
```
node agent/run.js status                         # section 7.3 table
node -e "console.log(require('./agent/out/digest.json').summary)"   # section 8
node --test agent/test/*.test.js                 # 41 pass
node agent/run.js why --q="Amazon"               # example of gate reasons
```
