# Daily Quality Gate Report - 2026-08-14

Target: Software Engineer, 0-4 years, India / Remote
Batch: offset 0, limit 120, concurrency 3, timeout 45000ms, slow ATS timeout 60000ms
Preview cap: unlimited, delivery floor: 5
Child fetch timeout: 30000ms, Greenhouse details: 10, SmartRecruiters details: 8

## Gate Counts

- Companies scanned: 120
- Fetch errors/timeouts: 103
- Direct jobs scanned: 6
- Radar candidate jobs: 6
- India passed: 6
- Freshness passed: 6
- India + freshness passed: 6
- 0-4 profile passed: 6
- Rejected senior/noisy: 0
- Low score rejected: 0
- Final visible preview jobs: 4
- New arrivals in preview: 0
- Still-fresh 7-day preview jobs: 4
- Preview work modes: remote=4, hybrid=0, onsite=0, other=0
- Primary fresh visible jobs: 0
- Older/source visible jobs: 4
- Apply Today lane: 0
- Strong Match lane: 0
- Explore Older lane: 0
- Verified Source lane: 4
- Daily sendable jobs: 4
- Daily new arrivals: 0
- Daily still-fresh backup jobs: 4
- Direct ATS target jobs: 0
- Meets 5-direct-ATS target: no
- Direct ATS new arrivals: 0
- Direct ATS work modes: remote=0, hybrid=0, onsite=0, other=0
- Meets 5-job delivery floor: no
- Direct delivery jobs: 0
- Verified source jobs used for delivery floor: 4
- Delivery work modes: remote=4, hybrid=0, onsite=0, other=0

## Verified Source Top-Up

- Enabled: yes
- Fast trusted research mode: no
- Timed out: no
- Returned strict verified source jobs: 6
- Source mix: WellfoundVerifiedResearch: 6
- Note: Verified source jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.

## Final Visible Jobs

1. Software Engineer - Yuktee AI (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit)
2. SDE Intern - Decentro (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit)
3. Web Developer Intern (Full Stack) - TantrShell (Verified Startup Source, 98/100, remote, india_remote_verified, 0-4 fit)
4. Software Engineering Intern - MCP Server Development - Kyron Data Tech (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit)

## Post-Profile Audit

- 0-4 profile-passed jobs: 6
- Selected for preview: 4
- Not selected after profile pass: 2
- Profile-passed work modes: remote=6, hybrid=0, onsite=0, other=0
- Direct remote profile-passed: 0
- Verified startup remote profile-passed: 6
- Post-profile statuses: selected_preview: 4, profile_passed_but_not_preview_lane: 2

Profile-passed jobs not selected:
1. Software Engineer - StepSecurity (verified_startup_source, 84/100, remote, india_remote_verified, open level) - profile_passed_but_not_preview_lane: passed basic profile gate, but missed stricter preview lane rules like direct/verified source, early-career proof, role-match, apply-window, or verified remote label
2. Backend Engineer (Python/Django) - DafoTalk (verified_startup_source, 93/100, remote, india_remote_verified, open level) - profile_passed_but_not_preview_lane: passed basic profile gate, but missed stricter preview lane rules like direct/verified source, early-career proof, role-match, apply-window, or verified remote label

## Direct ATS Target Jobs

- None cleared the direct ATS target queue.

## Daily Sendable Jobs

1. Software Engineer - Yuktee AI (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit, still fresh)
2. SDE Intern - Decentro (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit, still fresh)
3. Web Developer Intern (Full Stack) - TantrShell (Verified Startup Source, 98/100, remote, india_remote_verified, 0-4 fit, still fresh)
4. Software Engineering Intern - MCP Server Development - Kyron Data Tech (Verified Startup Source, 100/100, remote, india_remote_verified, 0-4 fit, still fresh)

## Top Supplying Companies

- No company produced a 0-4 profile-passed job in this run.

## Rejection Breakdown

- No India+fresh jobs were rejected after profile gates.

## Repair Queue

- Fetch failures/timeouts to verify: 103
- Failure ATS mix: greenhouse: 45, ashby: 22, official_jsonld: 14, lever: 12, keka: 8, smartrecruiters: 1, kula: 1

Top source repairs:
1. 66degrees (greenhouse) - fetch_error, fetch failed
2. AHEAD (lever) - fetch_error, fetch failed
3. Airbnb (greenhouse) - fetch_error, fetch failed
4. Almabase (ashby) - fetch_error, fetch failed
5. AlphaSense (greenhouse) - fetch_error, fetch failed
6. Apollo.io (greenhouse) - fetch_error, fetch failed
7. Attentive.ai (keka) - fetch_error, fetch failed
8. Binance (lever) - fetch_error, fetch failed
9. BJAK (ashby) - fetch_error, fetch failed
10. Bugcrowd (greenhouse) - fetch_error, fetch failed
11. ByteSimplified (official_jsonld) - fetch_error, fetch failed
12. Canonical (greenhouse) - fetch_error, fetch failed
13. CertifyOS (ashby) - fetch_error, fetch failed
14. ClickHouse (greenhouse) - fetch_error, fetch failed
15. Cloudflare (greenhouse) - fetch_error, fetch failed

- No working source produced India+fresh jobs while missing 0-4 profile fit.

## Registry Gap

- Total registry companies: 207
- Approved fetchable companies: 122
- Gap to 500 approved fetchable companies: 378

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.

