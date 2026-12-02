# NextOffer

**An autonomous job-search agent for remote and India roles.** It reads ~33,000 company career pages and six
remote-job feeds every morning, ranks every open role against your resume with explainable rules, fills
applications in a real browser, and tells you what it did. Multi-user, private per person, and it runs on free
infrastructure end to end.

**Live:** https://nextjoboffer.vercel.app · [How it's built](https://nextjoboffer.vercel.app/#/built) · [Design decisions](docs/adr) · [Measurements](docs/measurements) · [Case study](docs/portfolio.md)

*Designed and built end to end by **Sangamesh Lingshetty** · [LinkedIn](https://www.linkedin.com/in/sangamesh-lingshetty-5a6647279/) · [Portfolio](https://sangamesh.vercel.app/)*

| ~33,000 | ~127,000 | 15 + 7 | 200+ | ₹0 |
|---|---|---|---|---|
| company boards crawled | open India / remote jobs indexed | ATS platforms + remote feeds | automated tests | monthly infra cost |

---

## Architecture

```mermaid
flowchart LR
  subgraph Sources
    ATS["~33,000 ATS boards<br/>Greenhouse · Lever · Ashby · Workday<br/>Zoho Recruit · Freshteam · +9"]
    FEEDS["7 remote feeds<br/>Himalayas · HN Who's hiring · WWR · ..."]
  end
  subgraph Batch["Work plane · GitHub Actions"]
    CRAWL["Crawler<br/>per-platform lanes, adaptive backoff"]
    RANK["Matcher<br/>rules + strict gates"]
    WORKER["Apply worker<br/>Playwright, Postgres queue"]
  end
  subgraph Serve["Read plane · Vercel serverless"]
    API["/api/owner · /api/guest"]
    CRON["/api/cron (06:30 IST)"]
  end
  PG[("Supabase Postgres<br/>users, queue, lists")]
  ATS --> CRAWL
  FEEDS --> CRAWL
  CRAWL --> RANK --> PG
  PG <--> WORKER
  API <--> PG
  CRON -->|dispatch| Batch
  API -->|"Apply now"| WORKER
```

**Two planes, one database.** Reading (match a resume, open your list) must be instant, so it runs as stateless
serverless functions holding the job pool in memory. Working (crawl 33K sites, drive a browser) is slow and
bursty, so it runs as scheduled batch jobs on free CI runners. Postgres is the only thing they share: no server to
keep alive, nothing paid.

## Design

**Crawler: throughput without getting blocked.** Each ATS platform crawls in its own lane with its own concurrency,
so a rate-limited platform never stalls the fast ones. A refusal (429/403) slows that platform to one request at
a time with a doubling gap and retries the board; a run of refusals triggers short cool-downs, then 10-minute
breaks while the time budget allows, and only then a circuit breaker that leaves its boards due for tomorrow
instead of failed. Boards that couldn't be read go first next time, and on sites that often refuse, jobs stay
open for a week instead of 3 days. No new board starts after a 120-minute budget, so the rest of the pipeline
always runs. Boards are re-checked on a schedule by yield (8 h if they post India roles, up to 6 months if gone),
which keeps a 33K-board registry affordable.

**One job, one identity.** A canonical key (normalized company + title + mode) merges the same role across
sources. The employer's listing always wins: it's the source of truth and the form auto-apply can fill. Feeds
re-date evergreen roles, so a feed copy is checked against the employer's copy with the age rule lifted; if
location and mode agree, the employer's listing is shown, and if they disagree the feed copy is dropped.

**Discovery that compounds.** Board links found in feed posts become registry rows. For companies seen only on
feeds, the agent tries the likely board on six ATS platforms and keeps it only if it lists the *same job*, which
proves it's that company and not a namesake.

**Matching: explainable and strict.** Every score is built from named components (title, skills, experience,
location, freshness), so each job says *why*. Hard gates reject wrong seniority, foreign-only remote roles,
stale postings, gig and contract work, non-engineering titles, and postings that share none of your skills. A
pooled, blind labelling harness measures precision@10 of two rankers (rules vs rules + BM25) on real ratings.

**Multi-tenant by construction.** The user id comes only from the verified session cookie. Every query is
scoped by `user_key` through one store interface with three interchangeable backends (Postgres, SQLite, libSQL),
and Row Level Security is on with no public policies. A two-user test proves A can never read B. Writes are
upserts on natural keys; status changes go through an allowed-transitions table.

**Apply engine: a queue, not a loop.** Applications are jobs in Postgres claimed with `FOR UPDATE SKIP LOCKED`,
held by a lease with fencing, retried with jittered backoff, and dead-lettered after the last attempt. A per-user
kill switch and per-host advisory locks keep it polite. The filler only ever types facts the person gave: it
maps ranges ("1.8 years" → "1-2 years", "16 LPA" → the right rupee band), verifies the resume upload, picks the
real Submit button, and never sends a form with a guessed answer.

**Finishing without the person, honestly.** In the first week every complete form stopped after Submit or on
an open question; screenshots showed why, and each cause has a fix that needs no paid service:

- *Emailed security code (Greenhouse):* read from the person's own Gmail over IMAP, only mail that arrived
  after this Submit and names this company, typed into the code boxes, form resubmitted.
- *Open questions ("Tell us about working remotely"):* written from the person's resume by a free model
  (Gemini, Groq or OpenRouter). Personal facts (pay, dates, visa, grades) never reach the model, a reply that
  isn't grounded comes back as "needs you", and a form that asks for answers without AI gets none.
- *CAPTCHA on cloud IPs (Lever's hCaptcha):* a scheduled run on the person's laptop with a persistent browser
  profile; a form that still shows one waits for a `--watch` run, where the person ticks it. The agent never
  solves a CAPTCHA, logs in, or automates LinkedIn.

Each of these is opt-in per person, and every AI answer is in the application's history.

**Operable.** The pipeline is idempotent and degrades instead of dying. An on-time trigger starts it at 06:30 IST,
and GitHub's late schedule skips itself. Every run ends with a per-site crawl line, and every account gets a
"Your agent" status card: search, alerts and auto-apply, each green or explaining what's wrong.

## Daily pipeline

```mermaid
sequenceDiagram
  participant C as Vercel cron 06:30
  participant G as GitHub Actions
  participant D as Postgres
  participant P as People
  C->>G: dispatch (at most once per 12 h)
  G->>D: check-db, fail loudly if unreachable
  G->>G: weekly: refresh board lists + Common Crawl discovery
  G->>G: crawl due boards (lanes, 120-min budget), sync feeds, link feed companies
  G->>D: re-match every account from its saved answers
  G->>P: morning alerts, new jobs only, never twice
  G->>D: auto-apply each queue, then "applied for you" note
  G->>G: build + deploy the site with today's job pool
```

## Data model

| Table | Key | Holds |
|---|---|---|
| `owner_digest` | `user_key` | Today's ranked list per person |
| `applications` · `application_events` | `id` | Apply queue state machine + full audit trail |
| `apply_jobs` | unique `idempotency_key` | Work queue: leases, attempts, backoff, dead letters |
| `answer_bank` · `user_settings` | `(user_key, key)` | Answers typed once and reused; profile, settings, run state |
| `marks` · `relevance_labels` | `(user_key, job_id)` | Saved / applied / hidden; "fits" ratings for evaluation |
| `owner_files` | `(user_key, kind)` | Resume, proof screenshots |

The crawl store (boards, ~160K jobs) is a SQLite file cached between CI runs: rebuilt from public data, so it
stays out of the database quota.

## Measured

| Change | Before | After |
|---|---|---|
| Remote feeds + canonical dedupe (one profile) | 168 matches, 21 remote-open-to-India | 252 matches, 105 remote |
| Employer listing for evergreen feed roles | 3 remote matches auto-apply could fill | 11 |
| Strict matching (a week of jobs) | 200 matches | 68, all 21 matches scoring 70+ kept |
| Per-site crawl diagnostics | "41% of boards failed" | traced to one platform throttling CI IPs; fixed with lanes + backoff |
| On-time trigger | runs started 13:00-15:30 IST | 06:44 IST |
| Job-seeker posts in HN "hiring" threads | top match was a person, not a job | 1 of 495 posts flagged, the right one |

## Engineering practice

200+ tests run on every push: feed adapters against recorded real responses, the store contract on three
backends, the queue under contention on real Postgres, multi-user isolation, and the browser filler against
local copies of real Greenhouse, Lever and Ashby forms, one test per failure seen in production. Decisions are
written as ADRs (queue, sources and dedupe, ranking evaluation), and every number above comes from a real run.

**Trade-offs I'd revisit at scale:** shard the crawl and apply worker across a runner matrix (separate IPs, more
throughput), move rate limiting from per-instance memory to a shared counter, and replace the rules resume
parser with a model once there's labelled data to justify it.

## Run it

```
npm install
cp agent/profile.example.json agent/profile.json
node agent/run.js daily                                   # crawl, rank, digest
node agent/run.js serve                                   # http://localhost:4321
node agent/run.js apply --user=<id> --watch               # fill + submit; you clear any CAPTCHA
node agent/run.js schedule-apply --user=<id>              # apply from this laptop at 10:00 and 19:00 (Windows)
node agent/run.js sources-report --user=<id>              # what each source adds, measured
node agent/run.js eval-ranking --user=<id>                # precision@10 of both rankers
```

Node 22.5+, no paid services. Hosted setup (Supabase, Vercel, GitHub secrets, Google sign-in) is in
[agent/README.md](agent/README.md).

| Variable | Where | For |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel | Sign-in, account deletion |
| `SUPABASE_DB_URL` | Vercel, GitHub, `.env` | All user data (transaction pooler) |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY` | Vercel | "Apply now" and the 06:30 trigger |
| `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD` | GitHub, `.env` | Morning emails; reading the owner's security codes |
| `GEMINI_API_KEY` (or `GROQ_API_KEY`, `OPENROUTER_API_KEY`) | GitHub, `.env` | AI-written answers (free tiers) |
| `TELEGRAM_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Vercel, GitHub | Telegram alerts |
| `ADMIN_EMAILS`, `CRON_SECRET` (optional) | Vercel | Admin page; locking the trigger |

```
agent/run.js         CLI: daily | crawl | refresh-users | notify-users | apply | serve | ...
agent/lib/           crawler + adapters, matcher, store (3 backends), queue, filler, alerts
agent/web/           the app (vanilla JS, no build step)
agent/test/          200+ tests, recorded fixtures
deploy/vercel/       serverless functions + routing
.github/workflows/   daily, apply, deploy, test
docs/                ADRs and measurements
```
