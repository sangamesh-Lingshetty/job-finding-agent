# NextOffer: an autonomous job-search agent

*Case study · Solo project, designed, built and operated end to end*

**Live:** https://nextjoboffer.vercel.app · **Code:** https://github.com/sangamesh-Lingshetty/job-finding-agent · **How it's built:** https://nextjoboffer.vercel.app/#/built · **LinkedIn:** https://www.linkedin.com/in/sangamesh-lingshetty-5a6647279/

## In one line

I built a multi-user SaaS that crawls ~33,000 company career pages every morning, ranks ~127,000 open roles
against a person's resume with explainable rules, and fills job applications in a real browser, on
infrastructure that costs ₹0 a month.

## The problem

Job boards show you what's promoted, not what's open. The real openings live on thousands of company career
pages spread across a dozen applicant-tracking systems (Greenhouse, Lever, Workday...). Remote roles are worse:
"remote" often means "remote in the US". Applying is the same 15-field form over and over. I wanted a system that
finds every relevant opening at the source, tells you honestly whether you can take it, and does the repetitive
part of applying for you, without ever making up an answer.

## What I built

- **A crawler for 13 ATS platforms + 6 remote feeds**: ~33,000 boards and ~127,000 open India/remote jobs a day,
  scheduled by yield so the whole registry stays affordable on free CI runners.
- **A matching engine** that explains every score (title, skills, experience, location, freshness) and applies
  strict gates: wrong seniority, foreign-only remote, gig/contract work, non-engineering titles and postings with
  none of your skills are rejected outright.
- **A browser apply agent** (Playwright) fed by a Postgres work queue, filling only from facts the person gave,
  with a human-in-the-loop step for CAPTCHAs and emailed codes.
- **A multi-user product**: Google / email sign-in, private data per person, morning alerts, a tracker, a
  "Your agent" status card, and one-click account deletion.

**Stack:** Node.js · Playwright · PostgreSQL (Supabase) · SQLite · Vercel serverless · GitHub Actions · vanilla JS

## Architecture in brief

Two planes sharing one database. The **read plane** is stateless serverless functions on Vercel that keep the job
pool in memory, so matching a resume takes about a second. The **work plane** is scheduled batch jobs on GitHub
Actions: crawl, re-match every account, send alerts, run the apply queue, deploy. An on-time trigger starts the
pipeline at 06:30 IST, every step is idempotent, and the pipeline degrades instead of dying (if the database is
down, the crawl and deploy still run and the run turns red with the reason).

## Five engineering stories

**1. "41% of boards are failing." The fix was a scheduler, not a retry.**
Failures only happened on GitHub's servers, not my laptop. I added a per-site breakdown to the crawl log, and it
showed one platform (Workday) throttling CI IP addresses after a few seconds of 24 parallel requests. The deeper
issue was head-of-line blocking: one shared worker pool queued behind the slowest, rate-limited platforms, so a
15,500-board day overran the 150-minute job and was cancelled. I redesigned it as per-platform lanes with
adaptive backoff, cool-downs and a circuit breaker that defers boards instead of failing them, plus a time budget
so ranking, auto-apply and deploy always run.

**2. The best remote jobs were invisible to auto-apply.**
Measuring one profile, 84 of 259 matches (mostly remote) existed only on a remote feed, whose links auto-apply can't fill.
The employers did list the same jobs on their own boards, but their copies were being rejected as "too old":
feeds re-date evergreen roles while the employer keeps the original date. I made the employer's listing win
whenever it's still open and agrees on location and mode. Remote matches that auto-apply could fill went from
**3 to 11**, and they were the top-scored jobs.

**3. Proving a match is good, not just ranking it.**
I built a pooled, blind labelling harness (precision@10 of two rankers on real "fits / not for me" ratings) and
strict gates driven by real bad matches: a per-task gig, an "AI community" role, a sales job with "software" in
the title. On a week of jobs, strict mode cut the list from **200 to 68** while keeping all 21 matches scoring 70+.
A heuristic also caught the top-ranked "job" from Hacker News, which was actually a person looking for work:
1 of 495 posts flagged, and it was the right one.

**4. A work queue that can't send an application twice.**
Applications are jobs in Postgres claimed with `SELECT … FOR UPDATE SKIP LOCKED`, held by a lease with fencing,
retried with jittered backoff and dead-lettered after the last attempt. A submit the site didn't confirm is never
retried automatically, and one-application-per-company is re-checked at the moment of sending.

**5. Debugging real forms, and staying honest about the last step.**
Live forms broke the filler in ways no spec describes: invisible validation inputs in React dropdowns, resume
uploads that failed silently when attached too early, Lever questions written above their options, forms that
redraw themselves mid-fill. Each one became a fix plus a test against a local copy of that form. When
screenshots showed Lever presenting a CAPTCHA and Greenhouse emailing a code *after* Submit, I didn't try to
bypass them. I made the agent detect both, report "filled, finish it yourself", and added a watch mode where it
submits and waits for the person to clear the check.

## Results

| | |
|---|---|
| Coverage | ~33,000 company boards, 13 ATS platforms, 6 remote feeds, ~127,000 open jobs indexed daily |
| Match quality | +50% matches for one profile from new sources (168 → 252); remote-open-to-India 21 → 105 |
| Precision | strict mode 200 → 68 matches, every 70+ match kept |
| Reliability | runs on time at 06:44 IST (was 13:00-15:30); a heavy crawl day can no longer cancel the pipeline |
| Quality | 200+ automated tests, 3 ADRs, every metric from a real run |
| Cost | ₹0 a month (Vercel, Supabase and GitHub Actions free tiers) |

## Resume bullets

- Built **NextOffer**, a multi-user job-search SaaS (Node.js, PostgreSQL, Playwright, Vercel, GitHub Actions) that
  crawls **~33,000 company career pages across 13 ATS platforms** and indexes **~127K open roles daily** at ₹0
  infra cost.
- Designed a **per-platform crawl scheduler** with adaptive backoff, cool-downs and a circuit breaker after
  diagnosing CI-IP throttling behind a 41% failure rate; added a time budget so a heavy day can't cancel the
  pipeline.
- Built an **explainable matching engine** with canonical cross-source dedupe and strict gates; raised one
  profile's matches **+50%** while cutting noise **200 → 68** with no loss of top matches, measured with a blind
  precision@10 harness.
- Implemented a **Postgres work queue** (SKIP LOCKED, leases with fencing, jittered backoff, dead-letter queue)
  driving a Playwright apply agent with a human-in-the-loop step for CAPTCHAs, so it never guesses an answer or
  sends an application twice.
- Shipped multi-tenant isolation (session-derived identity, row-level security, a two-user isolation test),
  **200+ tests** on every push, and ADR-documented design decisions.

## What I'd do next

Shard the crawl and apply worker across a runner matrix (separate IPs, more throughput); move rate limiting to a
shared counter; read Greenhouse's emailed code from the user's inbox with their consent (Gmail OAuth) to finish
those applications automatically; use the collected ratings to tune the ranking weights.
