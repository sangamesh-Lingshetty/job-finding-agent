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
- **On time.** GitHub's own schedule fires hours late. Vercel's cron triggers the workflow (`/api/cron`,
  bearer-secret protected); GitHub's schedule stays as a backup.

### 3. Many users at once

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

### 4. Data model

| Table | Key | Holds |
|---|---|---|
| `marks` | `(user_key, job_id)` | Saved / Applied / Hidden per job, with a snapshot of the job |
| `applications` | `id`, `user_key` | The auto-apply queue: status, lane (auto / manual), outcome, form questions and answers |
| `application_events` | `application_id` | Audit trail of every step (cascade-deleted with the application) |
| `answer_bank` | `(user_key, question_key)` | Short answers typed once, reused on later forms |
| `user_settings` | `(user_key, key)` | Apply profile, Auto-submit, alert choices, run state (JSON values) |
| `owner_digest` | `user_key` | Today's matched list for that person |
| `owner_files` | `(user_key, kind)` | Resume and proof screenshots (BYTEA) |

The 390 MB crawl database (boards, 130k jobs) is **not** in Postgres: it is a SQLite file cached between CI runs,
because it is rebuilt from public data and would waste the free database quota.

### 5. Apply flow ("Apply now")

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

### 6. Security

- Tokens live in **HttpOnly, Secure, SameSite=Lax** cookies; scripts can't read them. Every state-changing request
  must be JSON, which a cross-site form can't send (CSRF).
- Secrets exist only in Vercel/GitHub settings. Webhook and cron endpoints compare secrets in constant time.
- The "Apply now" dispatch input is validated (`^[A-Za-z0-9-]{1,64}$`) before it reaches a shell.
- The admin view is gated by `ADMIN_EMAILS` and returns **counts and timestamps only**, never anyone's email,
  company or answers (tested).
- Account deletion removes the Supabase user and every row, in one step.
- Third-party content is escaped on render; job links are restricted to `http(s)`.

### 7. Failure handling

| What breaks | What happens |
|---|---|
| Database link wrong or empty | `check-db` names the cause; crawl + deploy continue; run turns red |
| An ATS board is down | That board is skipped and retried next cycle; others unaffected |
| The apply worker dies | Run state ends with "stopped early: reason"; a silent worker is treated as not running after 10 min |
| GitHub never starts the run | The page says so after 4 minutes and points at the Actions tab |
| A site shows a bot check | Job moves to "Apply yourself"; never bypassed |
| Email/Telegram fails for one person | Their jobs stay unsent for the next run; others continue |

### 8. Known limits (and what I'd change)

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

### 9. Testing and delivery

~130 tests (`npm test`): resume parsing, location rules, scoring, the Postgres/SQLite/libSQL store contract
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
```

Requires Node.js 22.5+. No paid services. For the hosted, multi-user setup (Supabase, Vercel, GitHub secrets,
Google sign-in, Telegram, email) follow the setup section of [agent/README.md](agent/README.md).

### Environment

| Variable | Where | For |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel | Accounts (sign-in, delete) |
| `SUPABASE_DB_URL` | Vercel, GitHub, `.env` | Everyone's data (Transaction pooler link) |
| `ADMIN_EMAILS` | Vercel | Who sees the Admin page |
| `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY` | Vercel | "Apply now" and the 06:30 trigger |
| `CRON_SECRET` | Vercel | Protects `/api/cron` |
| `TELEGRAM_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Vercel, GitHub | Bot, Connect Telegram |
| `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD` | Vercel, GitHub | Sending email (Gmail app password) |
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
  test/           ~130 tests
deploy/vercel/    serverless functions (guest, owner, cron, telegram) + routing
.github/workflows/  daily, apply, deploy-site, test
```

See [agent/README.md](agent/README.md) for the full guide and [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for decisions
and roadmap.
