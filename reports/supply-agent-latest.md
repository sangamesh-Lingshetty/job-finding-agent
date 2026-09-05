# Supply Agent

Generated: 2026-09-01T17:46:18.556Z
Status: ok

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
| freshQualifiedJobs | 11 | 10 | met |
| newlyFoundJobs | 0 | 5 | gap 5 |
| applyTodayJobs | 0 | 5 | gap 5 |
| directAtsJobs | 11 | 5 | met |
| visibleJobs | 12 | 25 | gap 13 |

## Current Quality

- Latest quality report: 2026-09-01T17:45:33.547Z
- Companies scanned: 120
- Fetch errors/timeouts: 0
- Jobs scanned: 2673
- India + freshness passed: 242
- 0-4 profile passed: 25
- Visible gated jobs: 12
- Fresh qualified jobs: 11
- Newly found jobs: 0
- Apply Today jobs: 0
- Direct ATS target jobs: 11
- Direct ATS new arrivals: 0
- Daily sendable jobs: 5
- Work modes: remote=2, hybrid=3, onsite=7

## Discovery Inputs

- JobsPipe smoke mode/skipped: live/no
- JobsPipe smoke credits/raw/profile-fit/trusted/official: 1/0/0/0/0
- JobsPipe probe credits/raw/profile-fit/trusted/official: 6/1/0/0/1
- JobsPipe supply credits/raw/profile-fit/trusted/official: 2/1/0/0/1
- Tavily enabled this run: yes
- Tavily queries run: 20
- Tavily official ATS leads: 0
- Tavily company career leads: 0
- Tavily verified platform leads: 0
- Handoff manual resolver rows: 0
- Handoff appended/updated manual rows: 0/0
- Platform job leads: 0
- Tavily platform accepted role leads: 0
- Wellfound accepted/appended: 0/0
- Wellfound startup companies/backtrace-now/check-next: 71/20/15
- Wellfound startup source leads/careers resolutions: 35/35
- Naukri product companies/backtrace-now/check-next: 44/0/22
- Cutshort accepted/appended: 0/0
- Manual official ATS candidates: 44
- Manual careers pages to resolve: 0

## API Value Extraction

- Mixed source gate network run: yes
- Mixed source selected APIs: adzuna_verified_india, adzuna_india, findwork, jooble
- Mixed source raw/India/profile/verified-source candidates: 420/368/48/34

| API | Raw | India | Profile | Verified Candidates | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| AdzunaVerifiedIndia | 1 | 1 | 1 | 0 | live_verified_source_no_visible_rows_in_this_run |
| AdzunaIndia | 126 | 123 | 39 | 32 | candidate_for_verified_source_promotion |
| FindWork | 293 | 244 | 8 | 2 | keep_discovery_measure_again |
| Jooble | 0 | 0 | 0 | 0 | skipped:unsupported_fetch_mode |

- Junior API channels: adzunaIndia, jooble
- Junior raw/scored/company leads/verification queue: 139/63/41/22
- Top company leads: Mastercard(AdzunaIndia+Jooble, score=753), ANSR(AdzunaIndia, score=194), The Hartford(AdzunaIndia, score=194), Amgen(AdzunaIndia, score=194), Weekday(Jooble, score=113), ReliaQuest(AdzunaIndia, score=97), UnitedHealth Group(AdzunaIndia, score=97), Wolters Kluwer(AdzunaIndia, score=97)
- Role-first leads inspected/direct ATS/gold producers/backtrace queue: 20/5/1/7
- Role-first top producers: Vertiv Group(oracle_cloud, score=240)

## Official Proof Queue

- Scout checked: 15
- Scout passed: 1
- Scout failed: 14
- Promotion candidates file rows: 1
- Scout failure mix: fail_no_0_4_profile_match=8, fail_stale_or_outside_preview_window=4, fail_empty_or_dead_ats=2

## Source Health

- Sources configured/enabled: 10/7
- Raw/unique jobs: 435/361
- Profile-passed jobs: 10
- Remote/hybrid/onsite: 3/2/5

## Agent Decision

- increase_new_daily_supply: Only 0 newly found jobs; target is 5. Next: Work Tavily/Wellfound/Cutshort leads through official-source resolver and scout before building more UI.
- review_promotion_candidates: 1 scout candidates passed strict preview gates. Next: Manually review reports/radar-scout/promotion-candidates.json before ProductCompanyRadar edits.
- use_adzuna_for_company_discovery: Adzuna India produced 39 profile-fit rows and 32 verified-source candidates. Next: Use Adzuna to backtrace companies to official ATS pages; do not deliver Adzuna board URLs directly.
- verify_api_company_leads: Adzuna/Jooble junior discovery produced 41 company leads and 22 verification queue rows. Next: Work the top queue through official careers/ATS backtrace, then scout before promotion.
- continue_role_first_backtrace: Role-first found 1 gold producers and 7 companies needing official backtrace. Next: Prioritize official-source resolution for the backtrace queue before broadening more queries.
- resolve_wellfound_remote_company_sources: Wellfound remote-company paste produced 35 source leads and 35 company careers resolutions. Next: Use Tavily/search only on the highest ranked companies to find official careers/ATS, then scout before promotion.
- verify_official_ats_candidates: 44 official ATS candidates are waiting in manual discovery. Next: Run focused scout batches by ATS family and promote only proven producers.
- pause_jobspipe_spend: JobsPipe probe spent 6 credits for 1 raw jobs and 0 promote candidates. Next: Use JobsPipe only for targeted company/source verification until a new query shape proves better yield.
- tighten_adzuna_verified_remote_gate: Adzuna verified India returned 1 raw rows but 0 visible verified-source rows. Next: Keep the remote/hybrid label strict; use the company names as official-source leads.
- use_jooble_for_company_discovery_only: Jooble yielded 71 discovery rows and is not trusted for direct delivery. Next: Treat Jooble as a company-name signal; require official ATS proof before any promotion.
- resolve_naukri_product_company_sources: Naukri product-company paste produced 0 backtrace-now and 22 check-next company seeds. Next: Use it as India product-company radar only; search official careers/ATS for fresh remote/hybrid/India software roles before promotion.
- increase_apply_today_lane: Only 0 Apply Today jobs; target is 5. Next: Prioritize fresh direct ATS sources that published roles in the last 48 hours.
- keep_findwork_low_priority: FindWork returned 293 raw rows but only 8 profile-fit rows. Next: Use FindWork as occasional discovery fuel, not as a primary daily source.
- increase_visible_quality_pool: Only 12 visible gated jobs; target is 25. Next: Expand proven producers, not raw job boards.

## Stages

| Stage | Status | Duration | Required |
| --- | --- | ---: | --- |
| tavily_fresh_remote_discovery | ok | 0s | no |
| jobspipe_smoke | ok | 8s | no |
| mixed_source_api_gate | ok | 43s | no |
| junior_api_company_discovery | ok | 8s | no |
| tavily_discovery_handoff | ok | 0s | no |
| tavily_platform_leads_ingest | ok | 0s | no |
| wellfound_export_ingest | ok | 0s | no |
| wellfound_startup_source_discovery | ok | 0s | no |
| naukri_product_company_radar | ok | 0s | no |
| cutshort_export_ingest | ok | 0s | no |
| manual_remote_source_discovery | ok | 0s | no |
| role_first_gold_pipeline | ok | 50s | no |
| fresh_direct_ats_resolver | ok | 192s | no |
| radar_candidate_scout | ok | 36s | no |
| daily_quality_gate | ok | 193s | yes |
| source_health | ok | 45s | no |
