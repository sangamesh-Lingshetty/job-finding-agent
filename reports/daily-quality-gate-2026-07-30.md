# Daily Quality Gate Report - 2026-07-30

Target: Software Engineer, 0-4 years, India / Remote
Batch: offset 0, limit 24, concurrency 8, timeout 12000ms, slow ATS timeout 22000ms
Preview cap: 10, delivery floor: 3
Child fetch timeout: 8000ms, Greenhouse details: 10, SmartRecruiters details: 8

## Gate Counts

- Companies scanned: 24
- Fetch errors/timeouts: 4
- Direct jobs scanned: 806
- Radar candidate jobs: 310
- India passed: 327
- Freshness passed: 370
- India + freshness passed: 118
- 0-4 profile passed: 36
- Rejected senior/noisy: 82
- Low score rejected: 0
- Final visible preview jobs: 10
- Primary fresh visible jobs: 1
- Older backup visible jobs: 9
- Apply Today lane: 0
- Strong Match lane: 1
- Explore Older lane: 0
- Verified Backup lane: 9
- Daily sendable jobs: 3
- Meets 3-job delivery floor: yes
- Direct delivery jobs: 1
- Verified backup used for delivery floor: 2

## Verified Board Top-Up

- Enabled: yes
- Timed out: no
- Returned strict backup jobs: 30
- Source mix: AdzunaVerifiedIndia: 21, WellfoundVerifiedResearch: 8, CutshortVerifiedIndia: 1
- Note: Verified board jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.

## Final Visible Jobs

1. Software Engineer II - React - JPMorgan Chase (Strong Match, 100/100, india_onsite_verified, 0-4 fit)
2. Software Engineer Intern - Venwiz (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
3. Full Stack Software Engineer Intern - Fluexy (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
4. Software Engineer - TrickCV (Verified Backup, 100/100, india_remote_verified, open level)
5. Software Developer - SWARA AI (Verified Backup, 100/100, india_remote_verified, open level)
6. Software Engineer - Aadyatech (Verified Backup, 100/100, india_remote_verified, open level)
7. Full Stack Engineer - Spring Boot + React - Matrix Requirements (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
8. Full Stack Engineer - Gravity AI (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
9. Full Stack Engineer Intern - PNEUMA (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
10. Full Stack SDE - CT Nova (Verified Backup, 100/100, india_remote_verified, 0-4 fit)

## Daily Sendable Jobs

1. Software Engineer II - React - JPMorgan Chase (Strong Match, 100/100, india_onsite_verified, 0-4 fit)
2. Software Engineer Intern - Venwiz (Verified Backup, 100/100, india_remote_verified, 0-4 fit)
3. Full Stack Software Engineer Intern - Fluexy (Verified Backup, 100/100, india_remote_verified, 0-4 fit)

## Top Supplying Companies

1. JPMorgan Chase (oracle_cloud) - profile=2, india=16, fresh=48, direct=100
2. NielsenIQ (smartrecruiters) - profile=1, india=26, fresh=95, direct=95
3. Signzy (keka) - profile=1, india=46, fresh=10, direct=46
4. CrowdStrike (workday) - profile=1, india=14, fresh=44, direct=81
5. Vertiv Group (oracle_cloud) - profile=1, india=19, fresh=29, direct=77

## Rejection Breakdown

- role: 63
- level: 19

## Repair Queue

- Fetch failures/timeouts to verify: 4
- Failure ATS mix: keka: 4

Top source repairs:
1. Attentive.ai (keka) - fetch_timeout
2. GoKwik (keka) - fetch_timeout
3. Loop Health (keka) - fetch_timeout
4. Scrut Automation (keka) - fetch_timeout

Working sources with India/fresh supply but no 0-4 profile pass:
1. BrowserStack (workday) - direct=13, india+fresh=7, rejected=7
2. Ecolab (workday) - direct=75, india+fresh=4, rejected=4
3. Maersk (workday) - direct=41, india+fresh=4, rejected=4
4. Teachmint (keka) - direct=26, india+fresh=4, rejected=4
5. WebEngage (keka) - direct=16, india+fresh=4, rejected=4
6. Light & Wonder (workday) - direct=41, india+fresh=3, rejected=3
7. LSEG (workday) - direct=79, india+fresh=2, rejected=2
8. GitLab (greenhouse) - direct=10, india+fresh=2, rejected=2
9. Comprinno (keka) - direct=26, india+fresh=1, rejected=1
10. Cloudflare (greenhouse) - direct=7, india+fresh=1, rejected=1

## Registry Gap

- Total registry companies: 161
- Approved fetchable companies: 67
- Gap to 500 approved fetchable companies: 433

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.

