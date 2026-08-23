# Fresh Diff Crawler

Generated: 2026-08-23T16:35:46.227Z
Memory: data\supply-memory\state.json

## Rule

Closed-loop diff crawler. It fetches official surfaces, updates supply memory fingerprints, and upserts only strong profile-fit official-source jobs into job_cache; it does not edit registry code or send Telegram.

## Summary

- Surfaces selected: 30
- Surfaces checked: 30
- Selected tiers A/B/C: 30/0/0
- Selected never checked: 0
- Selected known producers: 30
- Surfaces ok/failed: 30/0
- Jobs fetched: 529
- New fingerprints: 0
- India-valid jobs: 79
- Posted-fresh jobs: 112
- First-seen fresh jobs: 0
- 0-4 profile-fit jobs: 8
- Strong matches: 0
- Remote strong matches: 0
- Cache-write eligible jobs: 0
- Cache jobs saved: 0

## Strong Matches

- None this run.

## New Jobs Seen

- None.

## Reject Reasons

- not_engineering_radar_candidate: 362
- not_india_valid: 110
- role: 36
- level: 10
- not_fresh_by_posted_or_first_seen: 10
- blocked: 1

## Surface Production

- Kong (ashby, tier A, score 96): jobs=79, new=0, strong=0, cache=0, ok
- Vultr (ashby, tier A, score 92): jobs=59, new=0, strong=0, cache=0, ok
- TurnitinLLC (smartrecruiters, tier A, score 98): jobs=44, new=0, strong=0, cache=0, ok
- Altera (workday, tier A, score 96): jobs=39, new=0, strong=0, cache=0, ok
- Retell AI (ashby, tier A, score 87): jobs=37, new=0, strong=0, cache=0, ok
- Composio (ashby, tier A, score 86): jobs=32, new=0, strong=0, cache=0, ok
- Imagineart (ashby, tier A, score 86): jobs=32, new=0, strong=0, cache=0, ok
- Vapi (ashby, tier A, score 86): jobs=31, new=0, strong=0, cache=0, ok
- AfterQuery (ashby, tier A, score 86): jobs=28, new=0, strong=0, cache=0, ok
- Wisdom AI (ashby, tier A, score 81): jobs=18, new=0, strong=0, cache=0, ok
- Carelon Global Solutions (workday, tier A, score 80): jobs=17, new=0, strong=0, cache=0, ok
- Plotline (ashby, tier A, score 77): jobs=13, new=0, strong=0, cache=0, ok
- Nox Metals (ashby, tier A, score 77): jobs=13, new=0, strong=0, cache=0, ok
- Luminai (ashby, tier A, score 75): jobs=10, new=0, strong=0, cache=0, ok
- F2 (ashby, tier A, score 75): jobs=10, new=0, strong=0, cache=0, ok
- Tempo (ashby, tier A, score 74): jobs=9, new=0, strong=0, cache=0, ok
- Halluminate (ashby, tier A, score 74): jobs=8, new=0, strong=0, cache=0, ok
- AgentMail (ashby, tier A, score 70): jobs=6, new=0, strong=0, cache=0, ok
- Complir (ashby, tier A, score 70): jobs=6, new=0, strong=0, cache=0, ok
- Polymath (ashby, tier A, score 67): jobs=5, new=0, strong=0, cache=0, ok
- Soulside AI (ashby, tier A, score 67): jobs=5, new=0, strong=0, cache=0, ok
- AthenaHQ (ashby, tier A, score 63): jobs=4, new=0, strong=0, cache=0, ok
- Interfere (ashby, tier A, score 63): jobs=4, new=0, strong=0, cache=0, ok
- Stilta (ashby, tier A, score 63): jobs=4, new=0, strong=0, cache=0, ok
- Bild AI (ashby, tier A, score 59): jobs=3, new=0, strong=0, cache=0, ok

## Cache Write

- Enabled: yes
- Report-only: no
- Skipped: no
- Skip reason: none
- Raw candidates: 0
- Unique candidates: 0
- Strict India jobs: 0
- Freshness eligible jobs: 0
- Saved jobs: 0

## Next Move

- Strong matches here are official-source candidates proven by current gates plus posted-date freshness, or first-seen freshness only when the source has no explicit posted date.
- Cache writes contain only strong profile-fit official-source matches for the configured target lane. Raw discovery leads still never bypass the gates.
- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.
- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.
