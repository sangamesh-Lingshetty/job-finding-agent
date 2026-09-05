# Fresh Diff Crawler

Generated: 2026-08-26T16:44:10.604Z
Memory: data\supply-memory\state.json

## Rule

Closed-loop diff crawler. It fetches official surfaces, updates supply memory fingerprints, and upserts only strong profile-fit official-source jobs into job_cache; it does not edit registry code or send Telegram.

## Summary

- Surfaces selected: 1
- Surfaces checked: 1
- Selected tiers A/B/C: 1/0/0
- Selected never checked: 0
- Selected known producers: 1
- Selected mission producers: 0
- Surfaces ok/failed: 1/0
- Jobs fetched: 7
- New fingerprints: 0
- India-valid jobs: 3
- Posted-fresh jobs: 2
- First-seen fresh jobs: 0
- 0-4 profile-fit jobs: 0
- Strong matches: 0
- Remote strong matches: 0
- Remote early-career jobs: 0
- Mission Remote India/global India jobs: 0
- Explicit experience-fit jobs: 0
- Fresh <=48h mission jobs: 0
- Cache-write eligible jobs: 0
- Cache jobs saved: 0

## Mission Strong Matches

- None this run.

## Strong Matches

- None this run.

## New Jobs Seen

- None.

## Reject Reasons

- not_india_valid: 2
- role: 3
- not_engineering_radar_candidate: 2

## Surface Production

- Novo (ashby, tier A/C, score 67/24): jobs=7, new=0, strong=0, mission=0, fresh48h=0, cache=0, ok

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
- Mission strong matches are stricter: explicit Remote India/global-India, explicit 0-4/2-4 fit, score >= 80, and source posted <=48h or first-seen freshness only when no source date exists.
- Cache writes contain only strong profile-fit official-source matches for the configured target lane. Raw discovery leads still never bypass the gates.
- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.
- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.
