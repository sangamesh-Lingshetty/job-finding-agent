# NextOffer Million-Dollar Agent Roadmap

This is the operating plan for turning the current agent into a serious SaaS.

Brutal decision: NextOffer does not win by becoming a bigger job board. It wins
by becoming the most trusted Remote India job-intelligence layer for Indian tech
candidates.

The product promise is:

```text
Fresh official-source jobs
+ India/Remote eligibility proof
+ role/experience fit proof
+ no aggregator dump
+ daily delivery the user can trust
```

## Current Execution Target - 2026-09-03

Do not optimize for scanned company count. Optimize for mission-producing
companies and daily user-visible proof.

Primary 30-day target:

```text
5-10 fresh Remote India/global-India software-family jobs per day
for 0-4 YOE users, from official or transparently verified sources.
```

Operating targets:

1. Keep `5+` daily sendable jobs stable every day.
2. Grow direct Remote India official-source target jobs from current low single
   digits back to `10+`, then hold that for `7` consecutive daily runs.
3. Promote only `50` mission producers before chasing bigger company counts.
4. Maintain a visible source funnel every day:

```text
role-first lead
-> official source resolved
-> fresh <=7d
-> Remote India/global-India
-> 0-4 or open-level proof
-> score >=80
-> delivered or visible backup
```

5. Separate all jobs into clear lanes:
   - `Verified Early Career`
   - `Open-Level Early Career`
   - `Explore Older`
   - `Rejected`

Definition of a mission producer:

```text
company/source that repeatedly produces official-source or transparently
verified Remote India/global-India software-family roles for 0-4 users.
```

Current bottleneck to attack:

```text
not enough fresh role-first leads are being converted into official ATS/company
sources that produce Remote India 0-4 matches this week.
```

This means the next work is useful only if it improves one of these:

- role-first fresh lead intake
- official ATS/company-source resolution
- verified early-career classification
- producer promotion/demotion
- Supabase visibility for the above funnel

Do not spend engineering time on generic company expansion, cosmetic dashboards,
or looser gates until the daily mission producer funnel improves.

## 2026-09-01 Production List Read

Today production is not broken, but the label is too generous.

Observed production list for Software Engineer, 0-4, All India:

- `23` strong matches shown.
- `4` Remote India jobs.
- `6` Hybrid India jobs.
- `13` Onsite India jobs.
- `6` older valid jobs.

Brutal read:

- The current engine can find jobs.
- The weak point is not raw volume anymore.
- The weak point is fresh Remote India/global-India mission supply.
- "Strong match" currently mixes true remote-first software fits with broader
  India backup roles. That makes the product feel less sharp than the codebase
  actually is.

Decision:

1. Do not break today's delivery path.
2. Keep current jobs available as backup.
3. Add a stricter top lane above it:

```text
Remote Mission Strong
  = official source
  + fresh
  + Remote India/global-India
  + software-family role
  + 0-4/user-skill evidence
```

4. Treat hybrid/onsite/broad India jobs as backup, not the main proof of the
   million-dollar promise.
5. Use Tavily/job APIs as discovery fuel only. Raw API jobs can create company
   leads and backtrace tasks, but they do not go directly to users.

Next safe local command:

```powershell
npm.cmd run supply:quality-producers
npm.cmd run supply:quality-producers:safe-growth
npm.cmd run supply:quality-producers:discover-safe-growth
```

The first command produces the next quality crawl/verify targets. The second
command runs the selected producer crawl and verification batch with cache
writes forced off. Neither command sends Telegram, writes `job_cache`, or
promotes random companies.

Use `supply:quality-producers:discover-safe-growth` when you want the full safe
growth loop: web/API discovery, handoff, manual-source classification, memory
ingest, supply:500 refresh, then cache-off crawl/verify.

2026-09-01 local safe-growth proof:

- The planner now reads `manual-remote-source-discovery-latest.json`.
- The verification batch now also reads those manual/API official ATS leads.
- New sources such as Outmarket, Clario, YipitData, Benchmark, PeopleGrove,
  Pavago, and Writesonic entered the official verification crawl path.
- Result remained blocked for the mission: `2,093` producer jobs fetched,
  `17` strong, `4` remote strong, `0` fresh mission jobs, `0` cache saves.
- Brutal read: the next bottleneck is fresh exact Remote India 0-4 role supply,
  not source count and not looser filters.

## Phase 1 - Control The Supply Brain

Goal: move supply memory from file/report-land into Supabase without changing
production delivery behavior yet.

Build:

1. Apply `SUPABASE_SUPPLY_CONTROL_PLANE_SCHEMA.sql`.
2. Run `npm.cmd run supply:control-plane:sync` in dry-run mode.
3. Run `SUPPLY_CONTROL_PLANE_SYNC_WRITE=1 npm.cmd run supply:control-plane:sync`
   only after the schema exists.
4. Compare DB counts against:
   - `reports/supply-memory-latest.md`
   - `data/supply-memory/state.json`
   - `reports/mission-producer-watchlist-latest.md`
5. Keep Telegram, preview, and cache writes on the existing code path until DB
   mirror counts are consistent for repeated runs.

Tables:

- `supply_companies`
- `supply_hiring_surfaces`
- `supply_crawl_runs`
- `supply_job_fingerprints`
- `supply_discovered_jobs`
- `supply_job_verdicts`
- `supply_producer_scores`
- `supply_mission_proof_daily`
- `supply_source_resolution_queue`
- `supply_funnel_daily`
- existing `job_cache` linked later by `surface_key` and `fingerprint_key`

Proof metric:

- DB surfaces count matches JSON surfaces count.
- DB producer scores match mission watchlist numbers.
- DB job-first funnel shows discovered -> official -> fresh -> India ->
  experience -> strong counts.
- Sync is repeatable and idempotent.
- Zero change to Telegram delivery quality.

Do not do:

- Do not promote raw Cutshort, Wellfound, Naukri, Adzuna, or Tavily rows.
- Do not replace the sender with DB reads yet.
- Do not expand to 500 companies until the DB mirror is stable.

## Phase 2 - Remove Noisy Architecture

Goal: one source registry, one matching engine, one delivery decision path.

Build:

1. Make `frontend/lib/jobEngine.js` the only matching authority.
2. Keep `agent.js` and `webhook.js` as orchestration only.
3. Treat `agent2.js` as legacy and remove it after confirming it is not used.
4. Move the ProductCompanyRadar registry toward DB/export-driven data instead of
   one giant JS object.
5. Add a generated source-registry export step:

```text
Supabase supply_hiring_surfaces
-> approved official sources
-> generated ProductCompanyRadar registry artifact
-> existing fetchers
```

6. Add a hard rule in reports and workers:

```text
raw discovery lead != job
platform role != official source
official source != producer
producer != mission producer
```

Proof metric:

- Every preview/Telegram job decision can be traced to:
  - source surface
  - crawl run
  - fingerprint
  - India eligibility verdict
  - experience verdict
  - freshness verdict
  - final lane

Do not do:

- Do not add another matching implementation.
- Do not create another report-only script unless it writes into the queue model.
- Do not count broad India onsite/hybrid volume as Remote India mission proof.

## Phase 3 - Build The Mission Producer Factory

Goal: create a repeatable machine that finds fresh Remote India/global-India
0-4 software jobs every day.

Build:

1. Make role-first discovery the default:
   - Associate Software Engineer
   - Software Engineer I
   - SDE I
   - Junior Backend Engineer
   - Junior Frontend Engineer
   - Junior Full Stack Engineer
   - Graduate Engineer
   - AI/ML Engineer 0-4
2. Every role-first hit goes into `supply_source_resolution_queue`.
3. Every discovered role also goes into `supply_discovered_jobs`, even when it
   later fails.
4. Backtrace only companies with current role evidence.
5. Crawl only resolved official sources.
6. Write a verdict for every meaningful gate:

```text
discovered
-> engineering candidate
-> official source resolved
-> fresh
-> India/global-India eligible
-> 0-4/user-experience fit
-> strong match
-> delivered
```

7. Promote source states by proof:

```text
candidate
-> verified official source
-> producer
-> mission producer
```

8. Demote or cool down sources that repeatedly produce:
   - senior-only jobs
   - onsite-only jobs
   - non-India jobs
   - zero fresh jobs
   - staffing/client-delivery noise

Proof metric:

- At least 4 fresh mission jobs/day.
- Streak: 7 consecutive days.
- Job-loss funnel explains the biggest daily loss point without manually reading
  five reports.
- Source posted date <= 48h, or first-seen freshness only when no source date
  exists.
- At least 30 active mission producers before heavy SaaS scaling.

Do not do:

- Do not chase company directories after low-yield batches.
- Do not treat "500 companies" as success by itself.
- Do not relax 0-4/senior filters to make reports look better.

## Phase 4 - Turn It Into A SaaS

Goal: monetize trust, not volume.

Build:

1. Paid user dashboard:
   - Apply Today
   - Good Backup
   - Explore Older
   - source proof
   - reason shown / reason hidden
   - applied/skipped tracker
2. Telegram remains the daily habit loop.
3. Admin dashboard becomes supply ops:
   - producer score
   - mission score
   - failing surfaces
   - queue conversion
   - daily proof streak
4. Paid promise:

```text
We send fewer jobs, but every job is verified against your profile.
```

5. Later expansion:
   - resume-aware matching
   - company watchlists
   - referral/company hiring signals
   - recruiter/contact intelligence
   - team/college/career-coach plans

Proof metric:

- Users open/click jobs repeatedly.
- Applied/skip feedback improves ranking.
- Paid users trust the job list enough to stay.
- Mission supply remains stable for 30 days.

Do not do:

- Do not build a generic job-board UI.
- Do not sell before the mission supply proof is honest.
- Do not hide weak supply behind fancy AI copy.

## Current Biggest Bottleneck

The bottleneck is not the number of scripts. It is not the landing page. It is
not that the matching engine is weak.

The bottleneck is:

```text
fresh Remote India/global-India 0-4 official-source software supply
```

The latest reports prove this:

- `2755` direct jobs scanned.
- `330` India + fresh jobs.
- `33` 0-4 profile-passed jobs.
- `13` preview-visible jobs.
- `5` Telegram daily jobs.
- `0` strict mission-new jobs.
- Cutshort company expansion produced `1` official seed and `0` strong jobs.

So the correct business move is not "more sources." The correct move is to
control the source lifecycle, then scale only the sources that repeatedly prove
fresh mission supply.

## The One Rule

Any source, script, UI, or feature that does not improve trusted fresh mission
supply or user trust is secondary.
