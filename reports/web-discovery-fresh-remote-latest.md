# Web Discovery Fresh Remote
Generated: 2026-08-14T20:20:28.405Z
Provider: tavily
## Rule
Report-only. Tavily results are raw discovery leads only. They are not shown to users, not sent to Telegram, and not auto-promoted.
## Summary
- Skipped: no
- Queries run: 3
- Raw results: 13
- Unique URLs: 13
- Official ATS leads: 2
- Company career leads: 1
- Verified platform leads: 0
- Rejected leads: 10
- Promote candidates: 0
- Errors: 0
## Queries
- "MoEngage" careers "Software Engineer" "India" "Remote" greenhouse OR lever OR ashby OR workday
- "Advantage Club" careers "Software Engineer" "India" "Remote" greenhouse OR lever OR ashby OR workday
- "Avataar" careers "Software Engineer" "India" "Remote" greenhouse OR lever OR ashby OR workday

## Promote Candidates

- None yet.

## Verified Platform Leads

- None yet.

## Reject Reasons

- ats_vendor_marketing_or_own_careers_page: 3
- senior_or_noisy_role: 4
- broad_aggregator_or_noisy_board: 2
- not_job_or_careers_url: 1

## Next Move

- Review `promote_candidate` rows manually.
- For official ATS leads, run the existing official source resolver/scout.
- For Wellfound/Cutshort/YC leads, ingest/backtrace through the existing verified platform lane.
- Do not connect this report directly to preview or Telegram.
