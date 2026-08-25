# Fresh Diff Crawler

Generated: 2026-08-24T19:46:25.749Z
Memory: data\supply-memory\state.json

## Rule

Report-only diff crawler. It fetches official surfaces, updates supply memory fingerprints, and proves first-seen freshness; it does not write job_cache, edit registry code, or send Telegram.

## Summary

- Surfaces selected: 12
- Surfaces checked: 12
- Selected tiers A/B/C: 12/0/0
- Selected never checked: 0
- Selected known producers: 12
- Selected mission producers: 4
- Surfaces ok/failed: 12/0
- Jobs fetched: 158
- New fingerprints: 1
- India-valid jobs: 92
- Posted-fresh jobs: 21
- First-seen fresh jobs: 0
- 0-4 profile-fit jobs: 26
- Strong matches: 5
- Remote strong matches: 5
- Remote early-career jobs: 2
- Mission Remote India/global India jobs: 36
- Explicit experience-fit jobs: 20
- Fresh <=48h mission jobs: 0
- Cache-write eligible jobs: 5
- Cache jobs saved: 0

## Mission Strong Matches

- None this run.

## Strong Matches

- JumpCloud - Full Stack Software Engineer, Front-End Focus - India - Bangalore, India - Remote - score=100 - posted - https://jobs.lever.co/jumpcloud/4ebbdea9-39c2-465d-bbdf-bf379a8e4a06
- Everis - Full-Stack Software Engineer, Growth - Remote, Ukraine, Ukraine, Egypt, Egypt, India, India, Poland, Poland, Turkey, Turkey, Philippines, Philippines, Pakistan, Pakistan - score=100 - posted - https://jobs.ashbyhq.com/everis/11609271-e3db-4894-a003-2f3cbd067878
- Mem0 - Backend Engineer - India, Remote - score=100 - posted - https://jobs.ashbyhq.com/mem0/74a4c176-4bbe-4bf7-b471-06573dba05a1
- Crop.photo - Software Developer - Remote / India - score=100 - posted - https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo
- Supabase - Developer Relations Engineer - Remote, Anywhere, Remote - score=84 - posted - https://jobs.ashbyhq.com/supabase/26f7817d-ca92-4094-a2b5-f22e07a218c4

## New Jobs Seen

- Supabase - Field Marketing Manager, Startups - Remote, San Francisco, CA, Remote - https://jobs.ashbyhq.com/supabase/f8fc6aae-d2b4-456a-97db-012a1970c398

## Reject Reasons

- role: 39
- blocked: 7
- not_india_valid: 43
- not_engineering_radar_candidate: 34
- not_fresh_by_posted_or_first_seen: 22
- level: 8

## Surface Production

- Supabase (ashby, tier A/C, score 150/35): jobs=57, new=1, strong=1, mission=0, fresh48h=0, cache=1, ok
- JumpCloud (lever, tier A/B, score 258/384): jobs=16, new=0, strong=1, mission=0, fresh48h=0, cache=1, ok
- Mem0 (ashby, tier A/C, score 121/31): jobs=4, new=0, strong=1, mission=0, fresh48h=0, cache=1, ok
- Everis (ashby, tier A/C, score 174/32): jobs=2, new=0, strong=1, mission=0, fresh48h=0, cache=1, ok
- Crop.photo (official_jsonld, tier A/C, score 221/30): jobs=1, new=0, strong=1, mission=0, fresh48h=0, cache=1, ok
- SaaS Labs (kula, tier A/C, score 479/42): jobs=21, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- KLDiscovery (oracle_cloud, tier A/C, score 223/42): jobs=21, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- H1 (lever, tier A/B, score 93/152): jobs=18, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- Reacher (ashby, tier A/B, score 77/136): jobs=8, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- RevenueBase (ashby, tier A/B, score 71/76): jobs=6, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- Benchmark Construction Technology (rippling, tier A/C, score 123/29): jobs=3, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok
- GoGuardian (greenhouse, tier A/C, score 117/29): jobs=1, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok

## Cache Write

- Enabled: no
- Report-only: no
- Skipped: yes
- Skip reason: SUPPLY_DIFF_WRITE_CACHE is not enabled
- Raw candidates: 0
- Unique candidates: 0
- Strict India jobs: 0
- Freshness eligible jobs: 0
- Saved jobs: 0

## Next Move

- Strong matches here are official-source candidates proven by current gates plus posted-date freshness, or first-seen freshness only when the source has no explicit posted date.
- Mission strong matches are stricter: explicit Remote India/global-India, explicit 0-4/2-4 fit, score >= 80, and source posted <=48h or first-seen freshness only when no source date exists.
- Cache writes contain only strong profile-fit official-source matches for the configured target lane. Raw discovery leads still never bypass the gates.
- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.
- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.
