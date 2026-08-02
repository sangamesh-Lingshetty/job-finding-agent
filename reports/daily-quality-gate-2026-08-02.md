# Daily Quality Gate Report - 2026-08-02

Target: Software Engineer, 0-4 years, India / Remote
Batch: offset 0, limit 24, concurrency 8, timeout 12000ms, slow ATS timeout 30000ms
Preview cap: 10, delivery floor: 3
Child fetch timeout: 8000ms, Greenhouse details: 10, SmartRecruiters details: 8

## Gate Counts

- Companies scanned: 24
- Fetch errors/timeouts: 4
- Direct jobs scanned: 735
- Radar candidate jobs: 255
- India passed: 263
- Freshness passed: 403
- India + freshness passed: 111
- 0-4 profile passed: 29
- Rejected senior/noisy: 81
- Low score rejected: 1
- Final visible preview jobs: 9
- Preview work modes: remote=6, hybrid=1, onsite=2, other=0
- Primary fresh visible jobs: 3
- Older/source visible jobs: 6
- Apply Today lane: 0
- Strong Match lane: 3
- Explore Older lane: 0
- Verified Source lane: 6
- Daily sendable jobs: 3
- Meets 3-job delivery floor: yes
- Direct delivery jobs: 0
- Verified source jobs used for delivery floor: 3
- Delivery work modes: remote=3, hybrid=0, onsite=0, other=0

## Verified Source Top-Up

- Enabled: yes
- Fast trusted research mode: no
- Timed out: no
- Returned strict verified source jobs: 22
- Source mix: AdzunaVerifiedIndia: 16, WellfoundVerifiedResearch: 6
- Note: Verified source jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.

## Final Visible Jobs

1. Associate Software Engineer - Finastra Technology (Strong Match, 100/100, hybrid, india_hybrid_verified, 0-4 fit)
2. Associate Software Engineer - Maersk (Strong Match, 100/100, onsite, india_onsite_verified, 0-4 fit)
3. Software Engineer II- Python - JPMorgan Chase (Strong Match, 100/100, onsite, india_onsite_verified, 0-4 fit)
4. Full Stack Engineer - Spring Boot + React - Matrix Requirements (Verified Source, 100/100, remote, india_remote_verified, 0-4 fit)
5. Full Stack Engineer - Gravity AI (Verified Source, 100/100, remote, india_remote_verified, 0-4 fit)
6. Software Engineer - TrickCV (Verified Source, 100/100, remote, india_remote_verified, open level)
7. Software Developer - SWARA AI (Verified Source, 100/100, remote, india_remote_verified, open level)
8. Full Stack Engineer Intern - PNEUMA (Verified Source, 100/100, remote, india_remote_verified, 0-4 fit)
9. Software Engineer - Aadyatech (Verified Source, 100/100, remote, india_remote_verified, open level)

## Daily Sendable Jobs

1. Full Stack Engineer - Spring Boot + React - Matrix Requirements (Verified Source, 100/100, remote, india_remote_verified, 0-4 fit)
2. Full Stack Engineer - Gravity AI (Verified Source, 100/100, remote, india_remote_verified, 0-4 fit)
3. Software Engineer - TrickCV (Verified Source, 100/100, remote, india_remote_verified, open level)

## Top Supplying Companies

1. Finastra Technology (workday) - profile=2, india=19, fresh=28, direct=54
2. JPMorgan Chase (oracle_cloud) - profile=2, india=17, fresh=52, direct=105
3. Maersk (workday) - profile=2, india=14, fresh=23, direct=43
4. CrowdStrike (workday) - profile=1, india=13, fresh=77, direct=78
5. Ecolab (workday) - profile=1, india=12, fresh=46, direct=74
6. Gravity AI (official_jsonld) - profile=1, india=1, fresh=1, direct=1

## Rejection Breakdown

- role: 55
- level: 25
- blocked: 1
- lowScore: 1

## Repair Queue

- Fetch failures/timeouts to verify: 4
- Failure ATS mix: greenhouse: 4

Top source repairs:
1. HackerRank (greenhouse) - fetch_timeout
2. Headout (greenhouse) - fetch_timeout
3. MongoDB (greenhouse) - fetch_timeout
4. Okta (greenhouse) - fetch_timeout

Working sources with India/fresh supply but no 0-4 profile pass:
1. NielsenIQ (smartrecruiters) - direct=91, india+fresh=18, rejected=18
2. BrowserStack (workday) - direct=14, india+fresh=8, rejected=8
3. Skylo (ashby) - direct=37, india+fresh=4, rejected=4
4. Light & Wonder (workday) - direct=42, india+fresh=3, rejected=3
5. LSEG (workday) - direct=75, india+fresh=2, rejected=2
6. GitLab (greenhouse) - direct=10, india+fresh=2, rejected=2
7. Postman (greenhouse) - direct=10, india+fresh=2, rejected=2
8. Drivetrain (lever) - direct=26, india+fresh=1, rejected=1
9. Mindtickle (lever) - direct=21, india+fresh=1, rejected=1
10. Cloudflare (greenhouse) - direct=7, india+fresh=1, rejected=1

## Registry Gap

- Total registry companies: 164
- Approved fetchable companies: 70
- Gap to 500 approved fetchable companies: 430

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.

