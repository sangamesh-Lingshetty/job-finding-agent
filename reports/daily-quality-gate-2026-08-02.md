# Daily Quality Gate Report - 2026-08-02

Target: Software Engineer, 0-4 years, India / Remote
Batch: offset 0, limit 24, concurrency 8, timeout 12000ms, slow ATS timeout 22000ms
Preview cap: 10, delivery floor: 3
Child fetch timeout: 8000ms, Greenhouse details: 10, SmartRecruiters details: 8

## Gate Counts

- Companies scanned: 24
- Fetch errors/timeouts: 5
- Direct jobs scanned: 637
- Radar candidate jobs: 257
- India passed: 293
- Freshness passed: 257
- India + freshness passed: 99
- 0-4 profile passed: 29
- Rejected senior/noisy: 70
- Low score rejected: 0
- Final visible preview jobs: 9
- Preview work modes: remote=6, hybrid=0, onsite=3, other=0
- Primary fresh visible jobs: 2
- Older/source visible jobs: 7
- Apply Today lane: 0
- Strong Match lane: 2
- Explore Older lane: 1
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
- Returned strict verified source jobs: 20
- Source mix: AdzunaVerifiedIndia: 14, WellfoundVerifiedResearch: 6
- Note: Verified source jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.

## Final Visible Jobs

1. Associate Software Engineer - Maersk (Strong Match, 100/100, onsite, india_onsite_verified, 0-4 fit)
2. Software Engineer II- Python - JPMorgan Chase (Strong Match, 100/100, onsite, india_onsite_verified, 0-4 fit)
3. Software Engineer-II (Backend) - Attentive.ai (Explore Older, 100/100, onsite, india_onsite_verified, 0-4 fit)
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

1. JPMorgan Chase (oracle_cloud) - profile=2, india=17, fresh=52, direct=105
2. Maersk (workday) - profile=2, india=14, fresh=23, direct=43
3. Attentive.ai (keka) - profile=2, india=17, fresh=3, direct=18
4. Signzy (keka) - profile=1, india=46, fresh=10, direct=46
5. Vertiv Group (oracle_cloud) - profile=1, india=17, fresh=30, direct=74
6. Ecolab (workday) - profile=1, india=12, fresh=45, direct=73

## Rejection Breakdown

- role: 55
- level: 14
- blocked: 1

## Repair Queue

- Fetch failures/timeouts to verify: 5
- Failure ATS mix: keka: 1, workday: 1, greenhouse: 1, smartrecruiters: 1, kula: 1

Top source repairs:
1. Comprinno (keka) - fetch_timeout
2. CrowdStrike (workday) - fetch_timeout
3. HackerRank (greenhouse) - fetch_timeout
4. NielsenIQ (smartrecruiters) - fetch_timeout
5. SaaS Labs (kula) - fetch_error, This operation was aborted

Working sources with India/fresh supply but no 0-4 profile pass:
1. GoKwik (keka) - direct=13, india+fresh=10, rejected=10
2. BrowserStack (workday) - direct=14, india+fresh=8, rejected=8
3. Teachmint (keka) - direct=26, india+fresh=4, rejected=4
4. WebEngage (keka) - direct=16, india+fresh=4, rejected=4
5. Light & Wonder (workday) - direct=42, india+fresh=3, rejected=3
6. LSEG (workday) - direct=75, india+fresh=2, rejected=2
7. Loop Health (keka) - direct=22, india+fresh=2, rejected=2
8. GitLab (greenhouse) - direct=10, india+fresh=2, rejected=2
9. Scrut Automation (keka) - direct=8, india+fresh=2, rejected=2
10. Cloudflare (greenhouse) - direct=7, india+fresh=1, rejected=1

## Registry Gap

- Total registry companies: 162
- Approved fetchable companies: 68
- Gap to 500 approved fetchable companies: 432

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.

