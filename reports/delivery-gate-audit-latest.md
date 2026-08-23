# Delivery Gate Audit

Generated: 2026-08-23T16:49:17.398Z

## Rule

No-send fast audit of the core Telegram delivery gate: active user, India profile, fresh active cache, verified location, role, experience, score, per-company cap, and already-sent exclusion. It is for root-cause diagnosis and does not send Telegram.

## Summary

- Cache rows loaded: 1446
- Cache active for Telegram freshness: 203
- Strict India cache rows: 1446
- Software 0-4 qualified before per-user sent history: 145
- Active Telegram users: 26
- India Telegram users: 26
- Users with candidates before sent-history gate: 26
- Users with sendable jobs now: 26
- Total candidates before sent-history gate: 260
- Total sendable jobs now: 153
- Users blocked only by sent history: 0
- Already-sent rejects: 906

## Root Causes

- sendable: 26

## Rejection Breakdown

- role: 5669
- indiaOnsite: 5252
- indiaHybrid: 1924
- indiaVerified: 1248
- level: 1163
- alreadySent: 906
- blocked: 390
- noRestrictionRemote: 286
- lowScore: 76
- freshness: 0
- globalIndiaEligible: 0
- location: 0
- stack: 0
- stale: 0

## Cache Mix

- Roles: sales 260, software 208, unknown 165, marketing 143, devops 82, backend 81, management 70, mobile 67, fullstack 63, product 61
- Sources: ProductCompanyRadar 1413, TheMuseIndia 26, RemotiveIndia 6, WellfoundVerifiedResearch 1
- Freshness: archive 789, recent 425, older 183, unknown_old 22, hot 13, fresh 12, newly_discovered 2
- Locations: india_onsite_verified 998, india_hybrid_verified 211, india_remote_verified 196, no_restriction_remote 41

## Users With Zero Now


## Sendable Samples

- sangameshlingshetty@gmail.com: 10 now - Salesforce - Member of Technical Staff, Software Engineering; Meraki-Labs - AI Engineer; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer
- bhalanimaulikkumar2018@gmail.com: 10 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- chinmayykumarr@gmail.com: 10 now - Salesforce - Member of Technical Staff, Software Engineering; Meraki-Labs - AI Engineer; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer
- aayushkr799@gmail.com: 10 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- pallav.kalal.007@gmail.com: 7 now - GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer; NielsenIQ - Senior Software Engineer
- satyam.gupta12313@gmail.com: 6 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- bhargava.rajshekharb@gmail.com: 6 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- dibyajyoti.jobhunt@gmail.com: 6 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- mdarif1843@gmail.com: 6 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer
- donkamahendra@gmail.com: 6 now - Salesforce - Member of Technical Staff, Software Engineering; GoGuardian - Software Engineer II; Tazapay - SDE- 2 (Frontend Engineer); Mem0 - Backend Engineer; Supabase - Developer Relations Engineer

## Next Move

- If candidatesBeforeSent is high but sendableNow is zero, the blocker is sent history, not supply.
- If role/level rejects dominate, the cache is broad/noisy and must be narrowed before writing to job_cache.
- If freshness dominates, the crawler is not finding newly changed official surfaces fast enough.
