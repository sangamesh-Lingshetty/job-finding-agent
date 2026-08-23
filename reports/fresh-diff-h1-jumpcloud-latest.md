# Fresh Diff Crawler

Generated: 2026-08-23T15:20:24.816Z
Memory: data\supply-memory\state.json

## Rule

Closed-loop diff crawler. It fetches official surfaces, updates supply memory fingerprints, and upserts only strong profile-fit official-source jobs into job_cache; it does not edit registry code or send Telegram.

## Summary

- Surfaces selected: 2
- Surfaces checked: 2
- Selected tiers A/B/C: 0/2/0
- Selected never checked: 2
- Selected known producers: 0
- Surfaces ok/failed: 2/0
- Jobs fetched: 37
- New fingerprints: 37
- India-valid jobs: 10
- Posted-fresh jobs: 4
- First-seen fresh jobs: 0
- 0-4 profile-fit jobs: 3
- Strong matches: 1
- Remote strong matches: 1
- Cache-write eligible jobs: 1
- Cache jobs saved: 1

## Strong Matches

- JumpCloud - Full Stack Software Engineer, Front-End Focus - India - Bangalore, India - Remote - score=100 - posted - https://jobs.lever.co/jumpcloud/4ebbdea9-39c2-465d-bbdf-bf379a8e4a06

## New Jobs Seen

- H1 - Director, Clinical Product Management - Copenhagen - https://jobs.lever.co/h1/c8040ea6-04f7-465a-a68d-b539f7e90104
- H1 - Enterprise Account Executive, Digital Health - US Remote - https://jobs.lever.co/h1/067185e8-fbc0-42aa-9276-3965f1ae54d9
- H1 - Group Product Manager, Clinical - New York - https://jobs.lever.co/h1/2a055812-774a-4fc0-bd6c-880cdac87ae6
- H1 - Lead Product Designer, Enterprise Data Products - New York - https://jobs.lever.co/h1/50624aae-2e68-411d-9cd1-60b7a6a7be0a
- H1 - Principal Analyst, Data Integration - US Remote - https://jobs.lever.co/h1/a7dbd5a1-2a32-4d82-9dbc-a1a7398e3a4b
- H1 - Principal Customer Success Manager - Pharma - US Remote - https://jobs.lever.co/h1/65c2c95e-dd39-4ec7-bd0b-ab6cb269644f
- H1 - Product Marketing Manager - Pharma - New York - https://jobs.lever.co/h1/45bdc0dc-ac3f-4749-bc1a-8e7a4d9d5a50
- H1 - RVP, Enterprise Sales - Life Sciences - US Remote - https://jobs.lever.co/h1/e3e3093d-0f70-4829-8553-c40cc5dbe8d3
- H1 - Senior Strategic Account Manager- Pharma - US Remote - https://jobs.lever.co/h1/078b2c83-709e-4679-a2c4-5e9bbe8912a2
- H1 - Software Engineer - II - India Remote - https://jobs.lever.co/h1/5549c779-8eaf-4469-8a64-31d637dd994b
- H1 - Sr. Customer Success Manager - Pharma (Bilingual - Spanish & English Required) - UK Remote - https://jobs.lever.co/h1/be35012f-e519-4071-95e0-cbe75bc02a69
- H1 - Sr. Customer Success Manager, Enterprise - Copenhagen - https://jobs.lever.co/h1/2497e480-27ee-471d-afd4-c14d0f303bab
- H1 - Sr. Product Manager, Clinical - Copenhagen - https://jobs.lever.co/h1/20860096-194a-49d3-a477-90463572d83c
- H1 - Sr. Product Manager, Doctor & Research Site Profiles - New York - https://jobs.lever.co/h1/0f676b1f-6344-4cfc-be63-bec2ab35fafc
- H1 - Sr. Product Manager, Medical Affairs & HCP Intelligence - New York - https://jobs.lever.co/h1/0755f030-3736-4f74-854b-9e12b7a82e50
- H1 - Sr. Software Engineer - Search & Insights - India Remote - https://jobs.lever.co/h1/a9aa1ec8-489f-4c67-aeb9-d3b9957a8698
- H1 - Staff Backend Engineer (RWE) - Distributed Systems & Data Platform - New York - https://jobs.lever.co/h1/f269e49f-14aa-4f92-8e82-8e9c860e33a3
- H1 - Staff Data Engineer - Emerald - New York - https://jobs.lever.co/h1/812a0b29-ce83-405d-9438-3073f969936f
- H1 - Staff Data Engineer- Data Lake - New York - https://jobs.lever.co/h1/4dd86c61-7c25-4ce1-806c-efd12a601cdd
- H1 - Staff Data Engineer- RWE - New York - https://jobs.lever.co/h1/92413fc3-0cd1-40fd-b835-d589b6ea6ead
- H1 - Strategic Account Manager - Clinical (On-site in Copenhagen) - Copenhagen - https://jobs.lever.co/h1/66000bbe-fee8-4f7e-9657-e1c78152e8d0
- JumpCloud - Account Manager, North America - India - Bangalore, India - Remote - https://jobs.lever.co/jumpcloud/e8210fef-1f93-4ce7-8af8-99c8c0f462d2
- JumpCloud - Commerical Account Executive - Mexico - Mexico City, Mexico - Remote - https://jobs.lever.co/jumpcloud/7848ce85-02f2-493f-b7f4-8fdc6c258c34
- JumpCloud - Enterprise Implementation Project Manager - India - Bangalore, India - Remote - https://jobs.lever.co/jumpcloud/fa2f504b-eb73-4371-9438-eaef0889357f
- JumpCloud - Financial Data Analyst - India - Bangalore, India - Remote - https://jobs.lever.co/jumpcloud/3cde05a3-b7e2-4aea-a5f0-e85f6974789c

## Reject Reasons

- not_india_valid: 13
- not_engineering_radar_candidate: 16
- not_fresh_by_posted_or_first_seen: 2
- level: 1
- role: 4

## Surface Production

- JumpCloud (lever, tier B, score 34): jobs=16, new=16, strong=1, cache=1, ok
- H1 (lever, tier B, score 34): jobs=21, new=21, strong=0, cache=0, ok

## Cache Write

- Enabled: yes
- Report-only: no
- Skipped: no
- Skip reason: none
- Raw candidates: 1
- Unique candidates: 1
- Strict India jobs: 1
- Freshness eligible jobs: 1
- Saved jobs: 1

## Next Move

- Strong matches here are official-source candidates proven by current gates plus posted-date freshness, or first-seen freshness only when the source has no explicit posted date.
- Cache writes contain only strong profile-fit official-source matches for the configured target lane. Raw discovery leads still never bypass the gates.
- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.
- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.
