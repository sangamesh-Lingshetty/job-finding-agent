# Preview Visibility Audit

Generated: 2026-09-05T11:07:48.570Z

## Rule

Read-only audit of scan-to-cache-to-preview-to-Telegram visibility. It does not crawl sources, write job_cache, or send Telegram.

## Latest Supply

- Official surfaces: 405
- Tier A/B/C: 11/262/132
- Useful producers: 17
- Useful fresh Remote/Hybrid: 36
- Remote/Hybrid split: 16/20
- Latest diff checked/fetched/strong/remote strong: 41/4970/18/4
- Latest diff cache eligible/saved: 18/0
- Report-only visibility gap: 18

## Cache Visibility

- Cache rows loaded: 1899
- Unique cache jobs: 1899
- Active preview-window jobs: 322
- Strict India cache jobs: 577
- Freshness mix: archive 901, recent 666, older 173, hot 70, unknown_old 46, fresh 43
- Location mix: india_onsite_verified 1322, india_hybrid_verified 290, india_remote_verified 239, no_restriction_remote 48

## Public Preview

| Request | Visible | Fresh | Recent Remote | Older | Apply Today | Good Backup | Verified Web | Hidden By Mode |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Remote India | 4 | 1 | 3 | 0 | 0 | 3 | 1 | 4 |
| Remote + Hybrid Backup | 8 | 4 | 3 | 1 | 0 | 3 | 1 | 0 |
| Hybrid India | 4 | 3 | 0 | 1 | 0 | 3 | 1 | 4 |

## Telegram Fresh-User Simulation

- Cache window days: 7
- Rows considered: 280
- Qualified: 9
- Apply Today: 0
- Good Backup: 3
- Verified Web: 0
- Sendable for a new Software 0-4 India user: 3
- Work modes: remote=0, hybrid=3, onsite=0, other=0

## Visible Samples

### Remote India Preview

- Mactores - Full Stack Product Engineer Intern, Agent Native - verified_web - remote - Posted 4d ago - https://jobicy.com/jobs/152300-full-stack-product-engineer-intern-agent-native
- Coinbase - Software Engineer, Security Platform - recent_strong_remote - remote - Posted 8d ago - https://www.coinbase.com/careers/positions/8165441?gh_jid=8165441
- Pavago - AI Engineer / AI Automation Specialist - recent_strong_remote - remote - Posted 9d ago - https://apply.workable.com/pavago/j/5E7DF17155/apply
- Soulside AI - Frontend Engineer (India/Remote) - recent_strong_remote - remote - Posted 9d ago - https://jobs.ashbyhq.com/Soulside%20AI/7cdf48ca-e4f7-40f2-9521-0368cf9d0cba

### Remote + Hybrid Backup Preview

- Honeywell - Advanced Software Engr - good_backup - hybrid - Posted 3d ago - https://ibqbjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Honeywell/job/155347
- Honeywell Aerospace - Advanced Software Engr - good_backup - hybrid - Posted 4d ago - https://icfcjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Aerospace/job/121795
- HackerRank - Software Development Engineer in Test II - good_backup - hybrid - Posted 4d ago - https://job-boards.greenhouse.io/hackerrank/jobs/8155938
- Mactores - Full Stack Product Engineer Intern, Agent Native - verified_web - remote - Posted 4d ago - https://jobicy.com/jobs/152300-full-stack-product-engineer-intern-agent-native
- Coinbase - Software Engineer, Security Platform - recent_strong_remote - remote - Posted 8d ago - https://www.coinbase.com/careers/positions/8165441?gh_jid=8165441
- Pavago - AI Engineer / AI Automation Specialist - recent_strong_remote - remote - Posted 9d ago - https://apply.workable.com/pavago/j/5E7DF17155/apply
- Soulside AI - Frontend Engineer (India/Remote) - recent_strong_remote - remote - Posted 9d ago - https://jobs.ashbyhq.com/Soulside%20AI/7cdf48ca-e4f7-40f2-9521-0368cf9d0cba
- American Express - Software Engineer II - explore_older - hybrid - Posted 8d ago - https://egug.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/26012677

## Diagnosis

- Status: attention_needed
- 18 latest crawl candidates were cache-eligible but not saved because that run was report-only or skipped cache writes.
- Remote-only preview is thin, but Remote + Hybrid backup has enough visible jobs.
- Telegram fresh-user sendable count is below the 5-job floor.

## Next Move

- Use write-cache only on the trusted scheduled official diff, not on exploratory report-only crawls.
- Keep Remote India primary, but show Hybrid India backup clearly when the remote lane has fewer than 5 jobs.
- Inspect cache freshness and already-sent history before changing matching gates.
