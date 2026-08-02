# Daily Quality Gate Report - 2026-08-02

Target: Software Engineer, Senior / Manager, India / Remote
Batch: offset 0, limit 24, concurrency 8, timeout 12000ms, slow ATS timeout 30000ms
Preview cap: 10, delivery floor: 3
Child fetch timeout: 8000ms, Greenhouse details: 10, SmartRecruiters details: 8

## Gate Counts

- Companies scanned: 24
- Fetch errors/timeouts: 13
- Direct jobs scanned: 416
- Radar candidate jobs: 168
- India passed: 163
- Freshness passed: 271
- India + freshness passed: 63
- 0-4 profile passed: 10
- Rejected senior/noisy: 52
- Low score rejected: 1
- Final visible preview jobs: 3
- Preview work modes: remote=0, hybrid=2, onsite=1, other=0
- Primary fresh visible jobs: 3
- Older/source visible jobs: 0
- Apply Today lane: 0
- Strong Match lane: 3
- Explore Older lane: 0
- Verified Source lane: 0
- Daily sendable jobs: 3
- Meets 3-job delivery floor: yes
- Direct delivery jobs: 3
- Verified source jobs used for delivery floor: 0
- Delivery work modes: remote=0, hybrid=2, onsite=1, other=0

## Verified Source Top-Up

- Enabled: yes
- Fast trusted research mode: no
- Timed out: yes
- Returned strict verified source jobs: 0
- Source mix: none
- Note: Verified source jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.

## Final Visible Jobs

1. Software Engineer III - American Express (Strong Match, 87/100, hybrid, india_hybrid_verified, senior fit)
2. Backend Engineer III (Hybrid) - CrowdStrike (Strong Match, 100/100, hybrid, india_hybrid_verified, senior fit)
3. Senior Python GenAI Engineer - NielsenIQ (Strong Match, 98/100, onsite, india_onsite_verified, senior fit)

## Daily Sendable Jobs

1. Software Engineer III - American Express (Strong Match, 87/100, hybrid, india_hybrid_verified, senior fit)
2. Backend Engineer III (Hybrid) - CrowdStrike (Strong Match, 100/100, hybrid, india_hybrid_verified, senior fit)
3. Senior Python GenAI Engineer - NielsenIQ (Strong Match, 98/100, onsite, india_onsite_verified, senior fit)

## Top Supplying Companies

1. CrowdStrike (workday) - profile=4, india=13, fresh=77, direct=78
2. NielsenIQ (smartrecruiters) - profile=3, india=18, fresh=91, direct=91
3. American Express (oracle_cloud) - profile=3, india=12, fresh=56, direct=70

## Rejection Breakdown

- role: 44
- level: 7
- lowScore: 1
- blocked: 1

## Repair Queue

- Fetch failures/timeouts to verify: 13
- Failure ATS mix: workday: 6, keka: 3, greenhouse: 2, oracle_cloud: 1, kula: 1

Top source repairs:
1. BrowserStack (workday) - fetch_timeout
2. Datadog (greenhouse) - fetch_timeout
3. Ecolab (workday) - fetch_timeout
4. Elastic (greenhouse) - fetch_timeout
5. Finastra Technology (workday) - fetch_timeout
6. JPMorgan Chase (oracle_cloud) - fetch_timeout
7. Light & Wonder (workday) - fetch_timeout
8. LSEG (workday) - fetch_timeout
9. Maersk (workday) - fetch_timeout
10. SaaS Labs (kula) - fetch_error, This operation was aborted
11. Signzy (keka) - fetch_timeout
12. Teachmint (keka) - fetch_timeout
13. WebEngage (keka) - fetch_timeout

Working sources with India/fresh supply but no 0-4 profile pass:
1. GoKwik (keka) - direct=13, india+fresh=10, rejected=10
2. Vertiv Group (oracle_cloud) - direct=73, india+fresh=5, rejected=5
3. Attentive.ai (keka) - direct=18, india+fresh=3, rejected=3
4. Loop Health (keka) - direct=22, india+fresh=2, rejected=2
5. Scrut Automation (keka) - direct=8, india+fresh=2, rejected=2
6. Cloudflare (greenhouse) - direct=7, india+fresh=1, rejected=1
7. Comprinno (keka) - direct=26, india+fresh=0, rejected=0
8. Canonical (greenhouse) - direct=10, india+fresh=0, rejected=0

## Registry Gap

- Total registry companies: 164
- Approved fetchable companies: 70
- Gap to 500 approved fetchable companies: 430

Decision: show fewer jobs when the final visible count is low. Do not pad with filler.

