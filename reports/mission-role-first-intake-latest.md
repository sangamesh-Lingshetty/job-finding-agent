# Mission Role-First Intake

Generated: 2026-09-05T08:03:20.252Z

## Rule

Role-first intake creates only backtrace/producer candidates. It does not write job_cache and does not send Telegram.

## Current Supply Snapshot

- Daily quality companies scanned: 120
- Approved fetchable companies: 133
- Latest incident official surfaces checked: 80
- Latest incident jobs fetched: 3329
- Latest incident remote strong matches: 5
- Latest incident fresh mission jobs: 0
- Supabase staged hiring surfaces: 403

## Intake Summary

- Raw role leads: 26
- Unique role leads: 26
- Unique companies: 25
- Fresh ready for official backtrace: 0
- Date-repair official backtrace: 6
- Total official backtrace candidates: 6
- Needs posted date: 6
- Needs remote proof: 2
- Stale beyond 7d: 15
- Rejected: 3

## Input Files

- data\company-seeds\role-first-junior-role-leads.json: exists, rows=2, normalized=2
- data\company-seeds\wellfound-remote-export-leads.json: exists, rows=10, normalized=10
- data\company-seeds\cutshort-verified-role-leads.json: exists, rows=0, normalized=0
- data\company-seeds\tavily-platform-role-leads.json: exists, rows=11, normalized=11
- data\company-seeds\visible-winner-role-first-leads.json: exists, rows=3, normalized=3

## Ready For Backtrace

_None._

## Date-Repair Backtrace

- FurtherAI | Y Combinator - Software Engineer - Backend/Fullstack [India] - Remote India - YCPlatformDiscovery - https://www.ycombinator.com/companies/furtherai/jobs/YZZvimn-software-engineer-backend-fullstack-india
- ParallelDots - Backend Developer - Remote India - CutshortPlatformDiscovery - https://cutshort.io/job/Backend-Developer-Paralleldots-BMBjneUr
- Scionecx Private Limited - Backend Developer - Remote India - CutshortPlatformDiscovery - https://cutshort.io/job/Backend-Developer-Scionecx-Private-Limited-RiedktOp
- unmatched - Remote Backend engineer (full stack able) for a US startup - Remote India - CutshortPlatformDiscovery - https://cutshort.io/job/Remote-Backend-engineer-full-stack-able-for-a-US-startup-Chennai-remote-Bengaluru-Bangalore-Hyderabad-unmatched-Em7PL7eX
- UnQue Cloudbook - Software Engineer Intern | Part-time | 3.5k pm INR - Remote India - WellfoundPlatformDiscovery - https://wellfound.com/jobs/4523651-software-engineer-intern-part-time-clone
- Vested Finance - Software Engineer - Remote India - WellfoundPlatformDiscovery - https://wellfound.com/jobs/4417465-software-engineer

## Stage Results

- wellfound_export_ingest: ok (134ms)
- cutshort_export_ingest: ok (195ms)
- role_first_official_backtrace: ok (7260ms)

## Paste Format

Use `data/company-seeds/role-first-junior-role-leads.json` for manual rows:

```json
[
  {
    "title": "Software Engineer Intern",
    "company": "Example AI",
    "location": "Remote India",
    "posted": "2026-09-03",
    "url": "https://wellfound.com/jobs/...",
    "source": "wellfound_manual",
    "description": "0-1 years, Node.js, React, backend APIs"
  }
]
```

## Next Move

Feed this command fresh role rows daily. Promote a company only after official ATS/company backtrace proves fresh Remote India 0-4 output.

