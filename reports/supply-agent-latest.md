# Supply Agent

Generated: 2026-08-16T16:06:04.431Z
Status: report_only

## Mission

Increase fresh qualified job supply for Indian engineers without turning NextOffer into a noisy job board.

## No-Noise Rules

- Raw Tavily, Wellfound, Cutshort, Naukri, YC, or manual leads are never user-visible.
- Discovery rows must resolve to official careers/ATS proof before ProductCompanyRadar promotion.
- Existing freshness, India eligibility, role, 0-4/senior, source trust, duplicate, and company quality gates stay in charge.
- This command does not send Telegram jobs and does not edit ProductCompanyRadar.
- Cache warming is opt-in via `SUPPLY_AGENT_WARM_CACHE=1` and still uses strict cache gates.

## Targets

| KPI | Current | Target | Status |
| --- | ---: | ---: | --- |
| freshQualifiedJobs | 3 | 10 | gap 7 |
| newlyFoundJobs | 0 | 5 | gap 5 |
| applyTodayJobs | 0 | 5 | gap 5 |
| directAtsJobs | 3 | 5 | gap 2 |
| visibleJobs | 6 | 25 | gap 19 |

## Current Quality

- Latest quality report: 2026-08-16T16:05:48.828Z
- Companies scanned: 4
- Fetch errors/timeouts: 0
- Jobs scanned: 46
- India + freshness passed: 9
- 0-4 profile passed: 8
- Visible gated jobs: 6
- Fresh qualified jobs: 3
- Newly found jobs: 0
- Apply Today jobs: 0
- Direct ATS target jobs: 3
- Direct ATS new arrivals: 0
- Daily sendable jobs: 5
- Work modes: remote=6, hybrid=0, onsite=0

## Discovery Inputs

- JobsPipe smoke mode/skipped: live/no
- JobsPipe smoke credits/raw/profile-fit/trusted/official: 1/1/1/0/0
- JobsPipe probe credits/raw/profile-fit/trusted/official: 6/1/0/0/1
- JobsPipe supply credits/raw/profile-fit/trusted/official: 2/1/0/0/1
- Tavily enabled this run: yes
- Tavily queries run: 12
- Tavily official ATS leads: 22
- Tavily company career leads: 0
- Tavily verified platform leads: 0
- Handoff manual resolver rows: 9
- Handoff appended/updated manual rows: 9/0
- Platform job leads: 0
- Tavily platform accepted role leads: 8
- Wellfound accepted/appended: 0/0
- Wellfound startup companies/backtrace-now/check-next: 71/20/15
- Wellfound startup source leads/careers resolutions: 35/35
- Naukri product companies/backtrace-now/check-next: 44/0/22
- Cutshort accepted/appended: 0/0
- Manual official ATS candidates: 19
- Manual careers pages to resolve: 2

## API Value Extraction

- Mixed source gate network run: yes
- Mixed source selected APIs: adzuna_verified_india, adzuna_india, jooble, findwork
- Mixed source raw/India/profile/verified-source candidates: 447/396/53/31

| API | Raw | India | Profile | Verified Candidates | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| AdzunaVerifiedIndia | 1 | 1 | 1 | 0 | live_verified_source_no_visible_rows_in_this_run |
| AdzunaIndia | 133 | 132 | 39 | 29 | candidate_for_verified_source_promotion |
| FindWork | 313 | 263 | 13 | 2 | keep_discovery_measure_again |
| Jooble | 0 | 0 | 0 | 0 | skipped:unsupported_fetch_mode |

- Junior API channels: adzunaIndia, jooble
- Junior raw/scored/company leads/verification queue: 139/71/43/25
- Top company leads: Mastercard(Jooble, score=620), Amazon(AdzunaIndia, score=417), Eaton Corporation(AdzunaIndia, score=194), Cigna Group(AdzunaIndia, score=194), CleanHarbors(AdzunaIndia, score=194), Mrsool(Jooble, score=148), Lyra Health(Jooble, score=148), Cxg(Jooble, score=142)
- Role-first leads inspected/direct ATS/gold producers/backtrace queue: 20/5/2/4
- Role-first top producers: Maersk(workday, score=292), Teachmint(keka, score=223)

## Official Proof Queue

- Scout checked: 6
- Scout passed: 1
- Scout failed: 5
- Promotion candidates file rows: 1
- Scout failure mix: fail_no_0_4_profile_match=2, fail_stale_or_outside_preview_window=3

## Source Health

- Sources configured/enabled: 10/7
- Raw/unique jobs: 8/8
- Profile-passed jobs: 8
- Remote/hybrid/onsite: 8/0/0

## Agent Decision

- increase_new_daily_supply: Only 0 newly found jobs; target is 5. Next: Work Tavily/Wellfound/Cutshort leads through official-source resolver and scout before building more UI.
- review_promotion_candidates: 1 scout candidates passed strict preview gates. Next: Manually review reports/radar-scout/promotion-candidates.json before ProductCompanyRadar edits.
- use_adzuna_for_company_discovery: Adzuna India produced 39 profile-fit rows and 29 verified-source candidates. Next: Use Adzuna to backtrace companies to official ATS pages; do not deliver Adzuna board URLs directly.
- verify_api_company_leads: Adzuna/Jooble junior discovery produced 43 company leads and 25 verification queue rows. Next: Work the top queue through official careers/ATS backtrace, then scout before promotion.
- continue_role_first_backtrace: Role-first found 2 gold producers and 4 companies needing official backtrace. Next: Prioritize official-source resolution for the backtrace queue before broadening more queries.
- resolve_wellfound_remote_company_sources: Wellfound remote-company paste produced 35 source leads and 35 company careers resolutions. Next: Use Tavily/search only on the highest ranked companies to find official careers/ATS, then scout before promotion.
- increase_direct_ats_supply: Only 3 direct ATS target jobs; target is 5. Next: Promote only candidates with official careers/ATS proof and passing India/freshness/0-4 gates.
- verify_official_ats_candidates: 19 official ATS candidates are waiting in manual discovery. Next: Run focused scout batches by ATS family and promote only proven producers.
- tighten_jobspipe_query: JobsPipe smoke returned 1 raw jobs but no trusted fit or official-source candidates. Next: Do not spend the full 10-credit run until the query shape improves.
- pause_jobspipe_spend: JobsPipe probe spent 6 credits for 1 raw jobs and 0 promote candidates. Next: Use JobsPipe only for targeted company/source verification until a new query shape proves better yield.
- tighten_adzuna_verified_remote_gate: Adzuna verified India returned 1 raw rows but 0 visible verified-source rows. Next: Keep the remote/hybrid label strict; use the company names as official-source leads.
- use_jooble_for_company_discovery_only: Jooble yielded 66 discovery rows and is not trusted for direct delivery. Next: Treat Jooble as a company-name signal; require official ATS proof before any promotion.
- resolve_naukri_product_company_sources: Naukri product-company paste produced 0 backtrace-now and 22 check-next company seeds. Next: Use it as India product-company radar only; search official careers/ATS for fresh remote/hybrid/India software roles before promotion.
- increase_apply_today_lane: Only 0 Apply Today jobs; target is 5. Next: Prioritize fresh direct ATS sources that published roles in the last 48 hours.
- keep_findwork_low_priority: FindWork returned 313 raw rows but only 13 profile-fit rows. Next: Use FindWork as occasional discovery fuel, not as a primary daily source.
- increase_visible_quality_pool: Only 6 visible gated jobs; target is 25. Next: Expand proven producers, not raw job boards.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
