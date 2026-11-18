# NextOffer

**A job-search product for remote and India roles, built end to end.** It finds jobs straight from
~33,000 company career pages, ranks them against your resume, applies for you in a real browser when
every required answer is yours, tracks what happens, and alerts you each morning. Anyone can sign
up; each person's data is private to them.

**Live:** https://nextjoboffer.vercel.app &nbsp;·&nbsp; live totals on the [Numbers page](https://nextjoboffer.vercel.app/#/numbers)

| For the person | Under the hood |
|---|---|
| Upload a resume, get matched jobs in seconds (no account needed) | Rule-based resume parser + scoring engine, 130k jobs held in memory per serverless instance |
| Remote jobs say if they're open to India | Location classifier reads the posting text for restrictions and "open to India" signals |
| Remote roles from six remote-job feeds too, each shown once | Feed adapters + canonical job identity; the employer's own listing wins over a feed copy |
| New companies get found on their own | Links to company career boards in feed posts are added to the crawl registry |
| Older postings still open on the company's page aren't hidden | One shared freshness rule: fresh (21 days), still open (up to 45 if still listed), reposts flagged |
| "Rate your matches" shows whether the ranking is any good | Pooled blind labels, precision@10 of two rankers (rules vs rules + BM25) |
| Each job shows skills you have and skills it asks for that you don't | Keyword match against a skill dictionary (no AI, no paid API) |
| Auto-apply, with a confirmation screenshot as proof | Playwright worker on GitHub Actions; submits only if nothing is guessed |
| Email / Telegram alerts, only new jobs, never twice | Per-user delivery ledger; 48-hour freshness window |
| Follow-up reminder a week after applying | Daily sweep over unanswered applications |
| Light / Dark / System theme, loading states on every action | CSS tokens, system preference by default |
| Google or email sign-in; delete everything with one click | Supabase Auth; cascade delete of every row |

---

## System design

### 1. Architecture

```mermaid
flowchart LR
  subgraph Sources
    ATS["~33,000 ATS boards<br/>Greenhouse, Lever, Ashby,<br/>Workday, SmartRecruiters, ..."]
    FEEDS["6 remote-job feeds<br/>Himalayas, HN Who's hiring,<br/>We Work Remotely, Remote OK, ..."]
  end

  subgraph GH["GitHub Actions (free runners)"]
    DAILY["daily.yml<br/>crawl, rank, refresh every account,<br/>alerts, auto-apply, build site"]
    APPLY["apply.yml<br/>Playwright apply worker"]
    CI["test.yml<br/>tests on every push"]
  end

  subgraph Vercel["Vercel (serverless, Tokyo region)"]
    STATIC["Static app<br/>vanilla JS, no framework"]
    GUEST["/api/guest<br/>resume match, no login"]
    OWNER["/api/owner<br/>accounts + per-user API"]
    CRON["/api/cron<br/>06:30 IST trigger"]
    HOOK["/api/telegram<br/>bot webhook"]
  end

  subgraph Supabase
    AUTH["Auth<br/>email + Google"]
    PG[("Postgres<br/>all user data")]
  end

  ATS -->|crawl| DAILY
  FEEDS -->|"sync + discover new boards"| DAILY
  DAILY -->|"job pool (gz file)"| Vercel
  DAILY <-->|"lists, queue, alerts"| PG
  APPLY <--> PG
  CRON -->|dispatch| DAILY
  OWNER -->|dispatch "Apply now"| APPLY
  OWNER <--> AUTH
  OWNER <-->|"pooled connection"| PG
  GUEST --- STATIC
  OWNER --- STATIC
  HOOK <--> PG
  DAILY -->|email, Telegram| Users((People))
```

**Why this shape.** The product has two very different workloads. *Reading* (anyone matching a
resume, viewing their list) must be instant and cheap, so it runs as stateless serverless functions
next to the database. *Working* (crawling 33K sites, driving a real browser to submit applications)
is slow, bursty and needs a browser, so it runs as scheduled batch jobs on free CI runners. The
database is the only thing they share. There is no server to keep alive and no paid service.

### 2. The daily pipeline

```mermaid
sequenceDiagram
  participant V as Vercel cron (06:30 IST)
  participant G as GitHub Actions: daily
  participant D as Supabase Postgres
  participant S as Site
  participant P as People
  V->>G: dispatch daily.yml
  G->>D: check-db (fail loudly if unreachable)
  G->>G: crawl due boards (cached crawl DB, 24 parallel)
  G->>D: refresh-users: re-match every account from its saved answers
  G->>P: notify-users: email / Telegram, new jobs only, then follow-up reminders
  G->>D: apply --all-users: work each Auto-submit queue
  G->>S: export-site: job pool + Numbers, deploy
```

- **Idempotent.** Every step can be re-run. Lists are overwritten, alerts are remembered per job, applications
  are keyed by job. A manual re-run after a failure doesn't duplicate anything.
- **Degrades instead of dying.** If the database is unreachable, the crawl and site deploy still run, the account
  steps are skipped, and the run ends **red** (GitHub emails the owner) with a clear reason. A failed run also
  sends a Telegram message.
- **On time.** GitHub's own schedule fires hours late (every run in November 2026 started between 13:00 and
  15:30 IST instead of 07:17). Vercel's cron triggers the workflow at 06:30 IST (`/api/cron`: the bearer secret
  when `CRON_SECRET` is set, else Vercel's scheduler; at most one run per 12 hours either way). GitHub's
  schedule stays as a backup and skips itself when the day's run already happened.

### 3. Where the jobs come from, and when two listings are one job

**Two kinds of source.** Employers' own applicant-tracking systems (Greenhouse, Lever, Ashby, Workday and nine
more; about 33,000 company boards) are the source of truth: a job on the board is open. Remote-job feeds
(Himalayas, Hacker News "Who is hiring?", We Work Remotely, Remote OK, Remotive, Jobicy) add remote roles at
companies whose board we don't know. Each feed is a board in the registry with an adapter that returns the same
job shape, so storage, matching, alerts and the site need no special cases. Feeds are synced politely (Himalayas
pages about one request every 1.5 s and waits out a refusal), and every feed job keeps the feed's own link and
name, as their terms ask. LinkedIn, Naukri and Indeed are not scraped: their terms forbid it.

**One job, many listings.** A canonical key (`agent/lib/canonical.js`) says two listings are the same job:
normalized company (no "Inc", "Pvt Ltd", ".io") + normalized title (no "(Remote)", "- Bengaluru", "(Node.js /
TypeScript)"; "Sr." = "senior", "Full-Stack" = "fullstack") + work mode. It is conservative on purpose: "Engineer
II" and "Senior Engineer" stay different, because a wrong merge hides a real job while a missed merge only shows a
duplicate. At ranking time the employer's own listing wins over any feed copy (it's the source of truth and the
one auto-apply can fill), and the card says "Also on Himalayas".

**Evergreen roles.** Feeds re-date always-open roles, so a feed copy looks new while the employer's own listing of
the same job fails the age check on its original date, though the employer still lists it. Measured on one
profile (18 Nov 2026): all 13 such employer copies were dropped this way, and they were the best remote matches
(scores 64-87). Now a feed copy that passes is checked against its employer copy with the age rule lifted: if the
location and mode fit, the employer's listing is shown ("posted on the company's site on …; still open there");
if not, the feed copy is dropped (`employerListings` in `agent/lib/match.js`). For that profile, remote matches
auto-apply can fill (score 60+) went from 3 to 11.

**A feed company's own board.** For companies seen only on feeds, `agent/lib/feedLink.js` tries the likely board
names on Greenhouse, Lever, Ashby, Workable, SmartRecruiters and Recruitee, and keeps a board only if it lists the
same job (proof it's that company, not a namesake). 80 companies per run, each at most once a month; people's
current matches first. First run: 6 boards for 80 companies (most such companies use Workday or their own site).

**Finding new companies.** Feed posts often link the company's own board (`jobs.ashbyhq.com/acme`). Those links
become registry boards (`agent/lib/discover.js`), so the next crawl reads every role that company has, not just
the one that was posted. Boards that answer 404 three times running are rechecked twice a year, not monthly.

**Freshness, one rule** (`agent/lib/freshness.js`, used by the ranker, the pool and the site export): posted
within 21 days; or posted up to 45 days ago and still listed on the employer's board (shown lower, with a note);
undated jobs within 3 days of first being seen. A "new" listing of a job the same board had over a week ago is a
repost: no "New" badge, no alert.

**Is the ranking good?** Measured, not assumed (ADR 0003): people rate a blind, pooled sample of two rankers'
top 20 on the Rate page; `eval-ranking` reports precision@10 for the production rules and for rules + BM25.

### 4. Many users at once

This is the part that makes it a product and not a script. Concretely:

**Isolation: nobody can see anyone else's data**
- The user id comes **only from the verified session** (Supabase token in an HttpOnly cookie), never from the
  request body or URL. Every route receives it as a parameter.
- Every table has a `user_key` column and every query filters on it (`WHERE user_key = ?`). All SQL goes through one
  small store interface (`get` / `all` / `run` / `transaction`) with three interchangeable backends.
- Row Level Security is **on** with no policies, so the public Supabase API can read nothing; only the server's
  own connection can.
- A two-user end-to-end test proves it: user B can't read, change or see the proof screenshot of user A's
  application, and deleting A leaves B untouched and removes every A row (no orphans).

**Concurrency: many requests, one database**
- Serverless functions are **stateless**. Anything that must survive between requests lives in Postgres: the
  apply run's state is derived from rows (a request time plus a heartbeat the worker writes), not from memory,
  so any instance can answer "is my run going?".
- Connections go through Supabase's **transaction pooler** (PgBouncer, port 6543), with at most 3 per function
  instance and prepared statements off. Hundreds of function instances share a small, fixed set of real
  database connections.
- Writes are **upserts on natural keys** (`ON CONFLICT`): marking a job Applied twice, or two tabs saving at once,
  converges to the same row. `marks` is keyed `(user_key, job_id)`, settings `(user_key, key)`.
- Status changes go through an **allowed-transitions table**; an application can't jump from `skipped` straight to `applied`
  (or `queued` to `applied`) by accident, and `submit_unconfirmed` is **never retried**, so the same application is not sent twice.
- Batch work is **serialized by design**: `concurrency:` groups in the workflows mean one apply run and one
  daily run at a time, so two workers never fill the same form. Inside a run, each person's queue is worked
  sequentially, with a daily cap (12), a per-company cooldown (90 days) and a stop after 3 failures in a row.
- Alerts are **at-most-once per job and channel**: a delivery ledger per person is written after sending.
  (If the process dies between send and write, someone may get a duplicate. That was chosen over the
  alternative, missing a job.)
- Per-address **rate limits** guard sign-up/login (20/hour) and the public matcher.

**Consistency model.** Reads are read-your-writes (one primary database). The only eventual piece is the
daily list, by design: it is rebuilt each morning from that day's crawl.

### 5. Data model

| Table | Key | Holds |
|---|---|---|
| `marks` | `(user_key, job_id)` | Saved / Applied / Hidden per job, with a snapshot of the job |
| `applications` | `id`, `user_key` | The auto-apply queue: status, lane (auto / manual), outcome, form questions and answers |
| `application_events` | `application_id` | Audit trail of every step (cascade-deleted with the application) |
| `answer_bank` | `(user_key, question_key)` | Short answers typed once, reused on later forms |
| `user_settings` | `(user_key, key)` | Apply profile, Auto-submit, alert choices, run state (JSON values) |
| `owner_digest` | `user_key` | Today's matched list for that person |
| `owner_files` | `(user_key, kind)` | Resume and proof screenshots (BYTEA) |
| `apply_jobs` | `id`, unique `idempotency_key` | The apply queue: leases, attempts, backoff, dead letters (ADR 0001) |
| `relevance_labels` | `(user_key, job_id)` | "Fits" / "Not for me" ratings for measuring the ranking (ADR 0003) |

The crawl database (boards, ~160k jobs with canonical keys) is **not** in Postgres: it is a SQLite file cached between CI runs,
because it is rebuilt from public data and would waste the free database quota.

### 6. Apply flow ("Apply now")

```mermaid
sequenceDiagram
  participant B as Browser
  participant O as /api/owner
  participant G as GitHub: apply.yml
  participant D as Postgres
  participant W as Playwright worker
  participant J as Job site
  B->>O: POST /api/apply/run (cookie)
  O->>D: save "requested at"
  O->>G: workflow_dispatch (user id, validated)
  O-->>B: running
  G->>W: start (check-db first)
  loop each queued job
    W->>D: heartbeat: "3 of 9: Company"
    W->>J: open form, fill from the person's facts
    alt every required answer is theirs, no CAPTCHA
      W->>J: Submit, wait for the confirmation
      W->>D: applied + confirmation screenshot
    else anything is missing
      W->>D: "needs you" + the exact questions
    end
  end
  B->>O: poll /api/apply every few seconds
  O->>D: read run state
  O-->>B: progress, then results
```

Safety rules are enforced in code and covered by tests: never invent an answer, never solve a CAPTCHA, never
create accounts or log in to a job site, never touch LinkedIn. Unknown questions go to the person (and into
their answer bank once answered).

What the filler checks before it presses Submit (`agent/lib/filler.js`; each rule came from a real form that
went wrong and is tested on a local copy of it in `agent/test/fillerForms.test.js`):

- **Searchable dropdowns** (Greenhouse's react-select, location pickers) are typed key by key and the choice is
  read from that dropdown's own list: "India" picks "India +91", never "British Indian Ocean Territory". A city
  the picker doesn't know by one spelling is tried by its others ("bengalore" → "Bengaluru").
- **The resume upload is verified**, not assumed: the page must show the file with no upload error. A form that
  takes a resume is never sent without it, even when the field is optional.
- **The right button**: the visible "Submit application", never a hidden one (Lever's hCaptcha stand-in) or the
  job page's "Apply" link.
- **A closed job is closed**: a link that lands on the company's job list or a "no longer open" page is marked
  closed, not "failed".
- **The browser's verdict sticks**: a field the form wouldn't take (a number-only box, a dropdown without your
  answer) keeps the job in "needs you" with the reason, and a form that needs you is reopened only when your
  facts, answers or resume change.
- **One application per company** is checked again at the moment of sending, not only when the queue is built.
- **Questions are read as written**: a Lever question sits above its options ("Notice Period ✱"), a Greenhouse
  checkbox option is named by its `<label for>`, never by its internal id.
- **Ranges follow from your facts, never rounded**: 1.8 years → "1-2 years", a 30-day notice → "Within 1 month",
  16 LPA → "16,00,000 to 20,00,000 per year". Pay in another currency is left to you.
- **A yes/no question never gets a stored fact** ("Have you resigned from your current employer?" once matched
  the current-company rule). An Indian passport answers "Are you an OCI cardholder?" with no.
- **A form that redraws itself** (Ashby, after reading the resume) is read again, each field found by its
  question, and answers typed before the redraw are checked once more.

### 7. Security

- Tokens live in **HttpOnly, Secure, SameSite=Lax** cookies; scripts can't read them. Every state-changing request
  must be JSON, which a cross-site form can't send (CSRF).
- Secrets exist only in Vercel/GitHub settings. Webhook and cron endpoints compare secrets in constant time.
- The "Apply now" dispatch input is validated (`^[A-Za-z0-9-]{1,64}$`) before it reaches a shell.
- The admin view is gated by `ADMIN_EMAILS` and returns **counts and timestamps only**, never anyone's email,
  company or answers (tested).
- Account deletion removes the Supabase user and every row, in one step.
- Third-party content is escaped on render; job links are restricted to `http(s)`.

### 8. Failure handling

| What breaks | What happens |
|---|---|
| Database link wrong or empty | `check-db` names the cause; crawl + deploy continue; run turns red |
| An ATS board is down | That board is skipped and retried next cycle; others unaffected |
| A job site throttles GitHub's servers (429/403) | That site drops to one request at a time with a doubling gap and the board is retried; after 8 refusals in a row the site rests until the next run, its boards left due, not failed. The log ends with a per-site line (`greenhouse 560/600 (38 gone, 2 slow)`) |
| Email can't be sent (no sender set up) | A yellow warning on the GitHub run, and the Today page's "Your agent" card says so instead of a quiet "0 email" |
| The apply worker dies | Run state ends with "stopped early: reason"; a silent worker is treated as not running after 10 min |
| GitHub never starts the run | The page says so after 4 minutes and points at the Actions tab |
| A site shows a bot check | Job moves to "Apply yourself"; never bypassed |
| Email/Telegram fails for one person | Their jobs stay unsent for the next run; others continue |

### 9. Known limits (and what I'd change)

- **Apply throughput.** One browser, ~1 minute per form. That serves dozens to low hundreds of active
  auto-appliers. Beyond that: shard users across a GitHub Actions matrix or move the worker to a queue + small
  VM pool.
- **CI minutes.** A private repo on GitHub's free plan gets 2,000 minutes a month; the cached daily crawl is
  built to stay well under that. At scale: a self-hosted runner or a small VPS.
- **Rate limiting is per function instance** (in memory): good against casual abuse, not a distributed limiter.
  Next step: a counter table or Upstash.
- **Resume parsing is rules, not ML:** fast, free and explainable, but misses unusual layouts. The parser's
  output is shown to the person to confirm before matching.
- **Some job sites block cloud IPs**, so those applications fall back to the person.

### 10. Testing and delivery

~180 tests (`npm test`): resume parsing, location rules, scoring, feed adapters on recorded real responses, canonical
dedupe, company discovery, the apply queue (also on real Postgres under contention), ranking evaluation, the Postgres/SQLite/libSQL store contract
(same suite against three backends), accounts with a fake auth server, multi-user isolation, alerts, reminders,
the apply worker in a real browser, and UI behaviour. GitHub Actions runs them on every push
(`.github/workflows/test.yml`). Pushing to `main` redeploys the site in about a minute.

---

## Run it

```
npm install
cp agent/profile.example.json agent/profile.json   # your cities, skills, years
node agent/run.js daily                            # crawl, rank, write the digest
node agent/run.js serve                            # http://localhost:4321
node agent/run.js sources-report --sync --refresh-overlap   # what the feeds add, measured
node agent/run.js eval-ranking --user=<account id>         # precision@10 of both rankers on your ratings
```

Design decisions are written up in [docs/adr](docs/adr) (queue, sources and dedupe, ranking evaluation); measured results
are in [docs/measurements](docs/measurements).

Requires Node.js 22.5+. No paid services. For the hosted, multi-user setup (Supabase, Vercel, GitHub secrets,
Google sign-in, Telegram, email) follow the setup section of [agent/README.md](agent/README.md).

### Environment

| Variable | Where | For |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel | Accounts (sign-in, delete) |
| `SUPABASE_DB_URL` | Vercel, GitHub, `.env` | Everyone's data (Transaction pooler link) |
| `ADMIN_EMAILS` | Vercel | Who sees the Admin page |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY` | Vercel | "Apply now" and the 06:30 trigger |
| `CRON_SECRET` | Vercel | Optional: when set, only a request carrying it may start the daily run |
| `TELEGRAM_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Vercel, GitHub | Bot, Connect Telegram |
| `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD` | GitHub (sends every morning email and every "applied for you" note), Vercel (the test email) | A Gmail address and its app password |
| `AGENT_SITE_URL`, `AGENT_USER_KEY` | GitHub, `.env` | Links in messages; the owner's account id |

**Google sign-in:** Google Cloud Console → create an OAuth client (Web) with redirect URI
`https://<project-ref>.supabase.co/auth/v1/callback`; in Supabase → Authentication → Providers → Google, paste the
client id and secret; in URL Configuration add `https://nextjoboffer.vercel.app` as the Site URL and a
redirect URL. The button turns on by itself once Supabase reports Google as enabled.

## Layout

```
agent/
  run.js          CLI: daily | crawl | rank | refresh-users | notify-users | apply | check-db | export-site | serve ...
  lib/            crawler + adapters, classifiers, ranking, accounts, store (3 backends), alerts, apply worker
  web/            the app (index.html, app.js, styles.css; vanilla, no build step)
  test/           ~180 tests (fixtures/: recorded feed responses)
deploy/vercel/    serverless functions (guest, owner, cron, telegram) + routing
.github/workflows/  daily, apply, deploy-site, test
```

See [agent/README.md](agent/README.md) for the full guide and [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for decisions
and roadmap.
