# Fresh Diff Crawler

Generated: 2026-08-23T11:35:46.095Z
Memory: data\supply-memory\state.json

## Rule

Closed-loop diff crawler. It fetches official surfaces, updates supply memory fingerprints, and upserts only cache-eligible official-source jobs into job_cache; it does not edit registry code or send Telegram.

## Summary

- Surfaces selected: 15
- Surfaces checked: 15
- Surfaces ok/failed: 15/0
- Jobs fetched: 344
- New fingerprints: 344
- India-valid jobs: 152
- Posted-fresh jobs: 115
- First-seen fresh jobs: 0
- 0-4 profile-fit jobs: 15
- Strong matches: 4
- Remote strong matches: 0
- Cache-write eligible jobs: 25
- Cache jobs saved: 22

## Strong Matches

- CertifyOS - Software Engineer - Apps - Bengaluru, India, Hybrid - score=86 - posted - https://jobs.ashbyhq.com/certifyos/619a3b78-ece1-464f-b335-8d1c2e7fb163
- CrowdStrike - Backend Engineer II - Cloud - India - Pune - score=82 - posted - https://crowdstrike.wd5.myworkdayjobs.com/crowdstrikecareers/job/India---Pune/Backend-Engineer-III---Cloud_R29135
- Druva - Associate Engineer, IT Helpdesk - Pune, Maharashtra, India - score=82 - posted - https://www.druva.com/why-druva/explore/careers/jobs/8695494002/?gh_jid=8695494002
- Ecolab.Wd1.Myworkdayjobs.Com - Acquisition Engineer - IND - Maharashtra - Pune - score=70 - posted - https://ecolab.wd1.myworkdayjobs.com/job/IND---Maharashtra---Pune/Acquisition-Engineer_R00296980

## New Jobs Seen

- CertifyOS - Head of Marketing - Remote US, Remote - https://jobs.ashbyhq.com/certifyos/6f84d2a6-f7b1-42f9-82a4-ff92cf330a3e
- CertifyOS - Operations Analyst, India - Pune, India, Hyderabad, Hyderabad, India, Bengaluru, India, Bengaluru, Karnataka, India, Mumbai, Mumbai, New Delhi, Delhi, India, OnSite - https://jobs.ashbyhq.com/certifyos/759dbd75-07dd-4e64-adf0-7ed47104c605
- CertifyOS - Software Engineer - Bengaluru, India, Pune, India, Pune, Maharashtra, India, Remote - https://jobs.ashbyhq.com/certifyos/4be4bd2f-0ebf-41a4-937b-21290aae4878
- CertifyOS - Senior Site Reliability Engineer - Remote US, Remote - https://jobs.ashbyhq.com/certifyos/405a5c5c-5ceb-4f13-93a5-dc176ffd4e1f
- CertifyOS - Staff Application Engineer - Bengaluru, India, Remote - https://jobs.ashbyhq.com/certifyos/9482275b-ac03-450d-90dc-be8440bf48f5
- CertifyOS - Software Engineer - Apps - Bengaluru, India, Hybrid - https://jobs.ashbyhq.com/certifyos/619a3b78-ece1-464f-b335-8d1c2e7fb163
- ClickHouse - Core Software Engineer (C++) - Remote - India (remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5767816004
- ClickHouse - Enterprise Account Executive - Mumbai - India - https://job-boards.greenhouse.io/clickhouse/jobs/5802802004
- ClickHouse - Partner Sales Director-India - India (Remote) - https://job-boards.greenhouse.io/clickhouse/jobs/6001185004
- ClickHouse - Principal Software Engineer - Postgres - India (remote) - https://job-boards.greenhouse.io/clickhouse/jobs/6001255004
- ClickHouse - QA Engineer - Core Database (remote) - India (remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5670526004
- ClickHouse - Senior Consulting Engineer - India - India (Remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5848328004
- ClickHouse - Senior Infrastructure Engineer - Postgres - India (remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5717944004
- ClickHouse - Senior Software Engineer - Postgres - India (remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5989606004
- ClickHouse - Senior Technical Customer Support Engineer - India - India (Remote) - https://job-boards.greenhouse.io/clickhouse/jobs/5983191004
- ClickHouse - Technical Account Manager Architect - India - India (Remote) - https://job-boards.greenhouse.io/clickhouse/jobs/6139783004
- Cloudflare - Business Development Representative, Bengaluru - Hybrid - https://boards.greenhouse.io/cloudflare/jobs/8143314?gh_jid=8143314
- Cloudflare - Customer Engineer, India (Based in Mumbai) - Remote India - https://boards.greenhouse.io/cloudflare/jobs/7955378?gh_jid=7955378
- Cloudflare - Principal Partner Solutions Engineer, SAARC (Based in Bangalore) - Hybrid or Remote - https://boards.greenhouse.io/cloudflare/jobs/8024889?gh_jid=8024889
- Cloudflare - Senior Manager, Customer Engineering, India - Remote India - https://boards.greenhouse.io/cloudflare/jobs/8020043?gh_jid=8020043
- Cloudflare - Senior Named Account Executive, Bengaluru - Hybrid - https://boards.greenhouse.io/cloudflare/jobs/7405115?gh_jid=7405115
- CloudSEK - Business Development Representative Intern - Canada - Bengaluru, Karnataka, India - https://job-boards.greenhouse.io/cloudsek/jobs/6005469004
- CloudSEK - Cybersecurity Product Marketing Manager - Bengaluru, Karnataka, India - https://job-boards.greenhouse.io/cloudsek/jobs/6015156004
- CloudSEK - Growth Marketing and ABM Lead - Bengaluru, Karnataka, India - https://job-boards.greenhouse.io/cloudsek/jobs/5804783004
- CloudSEK - Marketing Operations and Performance Analyst - Bengaluru, Karnataka, India - https://job-boards.greenhouse.io/cloudsek/jobs/5812576004

## Reject Reasons

- not_engineering_radar_candidate: 164
- role: 82
- level: 38
- not_fresh_by_posted_or_first_seen: 11
- blocked: 6
- not_india_valid: 38
- low_score: 1

## Cache Write

- Enabled: yes
- Report-only: no
- Skipped: no
- Skip reason: none
- Raw candidates: 25
- Unique candidates: 22
- Strict India jobs: 22
- Freshness eligible jobs: 22
- Saved jobs: 22

## Next Move

- Strong matches here are official-source candidates proven by current gates plus posted-date freshness, or first-seen freshness only when the source has no explicit posted date.
- Cache writes contain only official-source, India-valid, fresh/diff-fresh radar candidates. Raw discovery leads still never bypass the gates.
- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.
- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.
