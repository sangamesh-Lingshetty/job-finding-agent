# Delivery Gate Audit

Generated: 2026-08-25T18:13:45.441Z

## Rule

No-send fast audit of the core Telegram delivery gate: active user, India profile, fresh active cache, verified location, role, experience, score, per-company cap, and already-sent exclusion. It is for root-cause diagnosis and does not send Telegram.

## Summary

- Cache rows loaded: 1444
- Cache active for Telegram freshness: 226
- Strict India cache rows: 1444
- Software 0-4 qualified before per-user sent history: 134
- Active Telegram users: 26
- India Telegram users: 26
- Users with candidates before sent-history gate: 26
- Users with sendable jobs now: 26
- Total candidates before sent-history gate: 260
- Total sendable jobs now: 162
- Users blocked only by sent history: 0
- Already-sent rejects: 706

## Root Causes

- sendable: 26

## Rejection Breakdown

- role: 6192
- indiaOnsite: 6110
- indiaHybrid: 2028
- level: 1701
- indiaVerified: 1092
- alreadySent: 706
- blocked: 234
- noRestrictionRemote: 182
- lowScore: 81
- freshness: 0
- globalIndiaEligible: 0
- location: 0
- stack: 0
- stale: 0

## Cache Mix

- Roles: sales 250, software 210, unknown 168, marketing 143, devops 91, backend 80, management 66, mobile 64, product 64, fullstack 61
- Sources: ProductCompanyRadar 1416, TheMuseIndia 22, RemotiveIndia 6
- Freshness: archive 733, recent 346, older 209, hot 72, fresh 43, unknown_old 39, newly_discovered 2
- Locations: india_onsite_verified 1013, india_hybrid_verified 203, india_remote_verified 189, no_restriction_remote 39

## Users With Zero Now


## Sendable Samples

- sangameshlingshetty@gmail.com: 10 now - Point72 - Cloud Engineer; Airbnb - Senior Software Engineer(AI/ML), Trust; Tazapay - Senior Engineer - 2 (Backend); TransUnion - Associate Developer - PHP; Salesforce - Principal Software Engineer / PMTS - Bangalore
- pallav.kalal.007@gmail.com: 10 now - Airbnb - Senior Software Engineer(AI/ML), Trust; Tazapay - Senior Engineer - 2 (Backend); Salesforce - Principal Software Engineer / PMTS - Bangalore; Nike - Lead Software Engineer, ITC; Finastra Technology - Senior Front-end Engineer - LoanIQ
- riturathinsharma@gmail.com: 10 now - Airbnb - Senior Software Engineer(AI/ML), Trust; Tazapay - Senior Engineer - 2 (Backend); Salesforce - Principal Software Engineer / PMTS - Bangalore; Nike - Senior Machine Learning Engineer, ITC; Finastra Technology - Senior Front-end Engineer - LoanIQ
- bhalanimaulikkumar2018@gmail.com: 10 now - NielsenIQ - Software Engineer; JPMorgan Chase - Software Engineer II; GitLab - Intermediate Backend Engineer - Database Change Management; American Express - Software Engineer II; Salesforce - MTS/SMTS/LMTS - Software Engineer
- chinmayykumarr@gmail.com: 10 now - TransUnion - Associate Developer - PHP; Maersk - Associate Software Engineer; JPMorgan Chase - Software Engineer II; American Express - Software Engineer II; LSEG - Software Engineer
- aayushkr799@gmail.com: 10 now - NielsenIQ - Software Engineer; JPMorgan Chase - Software Engineer II; GitLab - Intermediate Backend Engineer - Database Change Management; American Express - Software Engineer II; Salesforce - MTS/SMTS/LMTS - Software Engineer
- yusufhameed911@gmail.com: 7 now - TransUnion - Associate Developer - PHP; Maersk - Associate Software Engineer; NielsenIQ - Associate Software Engineer (Devops, Terraform, AWS); Okta - DevOps Engineer, Professional Services R&D; JPMorgan Chase - Software Engineer II
- satyam.gupta12313@gmail.com: 7 now - Maersk - SAP Basis DevOps Engineer; NielsenIQ - Software Engineer; Okta - DevOps Engineer, Professional Services R&D; JPMorgan Chase - Software Engineer II; GitLab - Intermediate Software Engineer
- manjunathgowda3534@gmail.com: 6 now - Maersk - Associate Software Engineer; NielsenIQ - Associate Software Engineer (Devops, Terraform, AWS); Okta - DevOps Engineer, Professional Services R&D; JPMorgan Chase - Software Engineer II; Salesforce - Member of Technical Staff, Software Engineering
- rhythmsingh06@gmail.com: 5 now - TransUnion - Associate Developer - PHP; Maersk - Associate Software Engineer; JPMorgan Chase - Software Engineer II; Salesforce - Member of Technical Staff, Software Engineering; Kaseya - Software Engineer I

## Next Move

- If candidatesBeforeSent is high but sendableNow is zero, the blocker is sent history, not supply.
- If role/level rejects dominate, the cache is broad/noisy and must be narrowed before writing to job_cache.
- If freshness dominates, the crawler is not finding newly changed official surfaces fast enough.
