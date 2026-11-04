# NextOffer personal job agent (v2)

One command that checks ~33,000 company career boards directly and gives you a ranked
list of jobs that fit your profile: remote roles open to India, plus hybrid and onsite
roles in the cities you choose. Every job links to the company's own application page.

```
npm run agent              # import boards (first run), crawl due boards, rank, write the digest
```

Then run `npm run agent:serve` and open http://localhost:4321. Applied / Save / Hide are
saved to the agent's database, so jobs you hid or applied to never come back. (Opening
`agent/out/digest.html` directly also works, but then those buttons only remember in that browser.)

## What this is

A job-search product for remote and India roles, built end to end and running daily for free:
it **finds** jobs straight from ~33,000 company career pages, **ranks** them against a resume,
**applies** for you in a real browser when every required answer is yours, **tracks** outcomes,
and **alerts** you each morning. Anyone can sign up on the live site; each person's data is
private to them. Live totals are on the site's Numbers page.

```
                 06:30 IST: Vercel cron -> GitHub Actions "daily"
                                   |
   ~33K ATS boards --crawl--> job database (cached between runs)
        (Greenhouse, Lever, Ashby, Workday, ...)        |
                                   | rank per person (score, India-eligibility)
                                   v
   Supabase Auth + Postgres  <--- every account's list, queue, marks, outcomes
        ^          |           |          |    +--> email / Telegram alerts (only new jobs, each sent once)
        |          +-------> Playwright apply worker (GitHub Actions): fills forms
        |                    from the person's facts, submits only if nothing is guessed,
        |                    keeps a confirmation screenshot
   Vercel site + API (nextjoboffer.vercel.app): upload a resume, matches, Tracker, Auto-apply
```

Safety rules, enforced in code and tests: never invents an answer, never solves a CAPTCHA,
never creates accounts or logs in to job sites, never touches LinkedIn, at most 12 applications
a day and one per company every 90 days. Tests run on every push (`.github/workflows/test.yml`).

## Find jobs from any resume (no login)

`npm start`, open http://localhost:4321 and drop a resume (PDF, DOCX or TXT):

1. **Parse** (`lib/resume.js`, rules only, no network): role from job titles, years of
   experience from work-history date ranges (education/projects ignored, overlaps merged,
   internships counted separately), skills from a dictionary with aliases (`lib/skills.js`), city.
   Name, email and phone are never extracted; the file is discarded after parsing.
2. **Confirm + questions**: fix role, years and skills; choose remote / hybrid / onsite and
   cities; optional notice period and minimum salary (LPA).
3. **Match** (`lib/match.js`): builds a profile from the answers and ranks the shared job pool
   with the same engine (`lib/rank.js`), in about 3 seconds. Notice period and salary only add
   reasons or cautions; they never hide jobs.
4. **Verify**: the top 30 apply links are re-opened in the background; closed ones disappear.

The guest's answers, results and Save/Hide stay in their browser (localStorage). Endpoints:
`POST /api/resume`, `POST /api/match`, `POST /api/verify`, `GET /api/options` (`lib/api.js`).

## Auto-apply

Open **Auto-apply** (`#/apply`) on the live site (signed in) or on your laptop (`npm start`).

1. **Upload your resume.** It is attached to every application, and your name, email, phone,
   LinkedIn/GitHub, city, years and current title are read from it into the apply profile as
   suggestions (marked "from resume"). Check them, add CTC / notice period / standard answers,
   press **Save profile**.
2. **Turn on Auto-submit, press Apply now** (or let the 8:00 IST daily run do it). The apply
   worker (`lib/applyWorker.js`) opens each queued job's form in a headless Chrome, on GitHub's
   server for the live site (`.github/workflows/apply.yml`) or on your laptop, and fills it from
   your profile, resume and answer bank:
   - every required question answered from your facts: it presses **Submit**, waits for the
     site's confirmation, marks the job **Applied**, and saves the confirmation page as
     **Proof** (a screenshot you can open from the row);
   - a question it can't answer: the job goes to **Needs you** with the exact question; answer it
     once (it's saved to the answer bank) and the next run sends it;
   - job closed, bot check, or a CAPTCHA appearing after Submit: closed / **Apply yourself**;
   - Submit pressed but no confirmation seen: marked to check (**It was sent** once you've seen
     the email); never retried on its own, so nothing is sent twice.
3. With Auto-submit off, forms are filled and checked but nothing is sent ("ready to send").

It never invents an answer, never solves a CAPTCHA, never logs in or creates accounts, and never
touches LinkedIn. At most `dailyCap` (12) applications a day, one per company every 90 days,
and it stops after 3 failures in a row. On the laptop you can also open each form in a visible
Edge window and press Submit yourself ("Or review each form yourself", `lib/filler.js`).

**Apply now on the live site** starts `apply.yml` through GitHub's API. In Vercel, set
`GITHUB_REPOSITORY` (`owner/repo`) and `GITHUB_DISPATCH_TOKEN`: a fine-grained personal access
token for this repository only, with **Actions: Read and write**. The workflow needs the
`SUPABASE_DB_URL` secret, and uses the Chrome already installed on
GitHub's Ubuntu machines. Some sites show bot checks to cloud servers (SmartRecruiters does);
those jobs move to Apply yourself.

How it got here:

- **Phase 1, queue:** after each `rank`, matches scoring 70+ on Greenhouse, Ashby, Lever,
  SmartRecruiters or Workable are queued for auto-apply (one per company; a company you applied
  to in the last 90 days is skipped). Jobs on account-based systems (Workday, Oracle, Amazon,
  Microsoft...) go to **Apply yourself** with one-click open and "I applied" tracking.
- **Apply profile + answer bank:** the only facts ever typed into a form (`lib/applications.js`).
- **Phase 2, form check:** `node agent/run.js read-forms` (or **Read forms** in the app) reads each
  queued form, read-only: Greenhouse through its public API, others in your installed Edge/Chrome
  via `playwright-core` (no browser download). Each question is sorted by `lib/questions.js` into
  answered-from-your-facts, missing-fact, needs-you (exact question shown, answer once and it's
  reused) or optional-left-blank. It never guesses, and a fact that doesn't fit a question's
  options is never forced. Sites that show a bot check (SmartRecruiters today) move to
  **Apply yourself**; CAPTCHAs are never bypassed.

## Deploying the resume finder

Two ways to put the guest flow (upload resume -> matched jobs) on a public link. Neither
one ever exposes your digest, tracker, feedback, apply profile, answer bank or auto-apply —
those stay on your own machine.

### A. Free hosting: GitHub Actions + Vercel (recommended)

Two workflows, both deploying through the Vercel CLI with a token — **not** Vercel's own
Git integration, which has to be disconnected (see "One-time Vercel setup" below) so it
stops trying to auto-build from this repo on its own and failing.

- **`daily.yml`**, once a day: crawls boards that are due, ranks them against
  `agent/profile.json`, sends Telegram/email of new matches, then builds and deploys the
  site with today's jobs.
- **`deploy-site.yml`**, on every push to `main`: rebuilds and redeploys the site in about a
  minute, using whatever jobs were crawled most recently (no crawl, no notifications) — so a
  code change you push goes live right away instead of waiting for tomorrow's crawl.

No database service and no artifact uploads are used — the job list the hosted site reads is
a plain file built fresh each run (`node agent/run.js export-site`, `lib/match.js`'s
`exportPoolRows`) and deployed with the site, so there's nothing to fill up or pay for.

```
node agent/run.js export-site --out=site   # build it locally to try
cd site && npx vercel@64.1.0 --prod        # one-time: links + deploys the project
```

#### One-time Vercel setup

If you already have a Vercel project connected to this repo's Git (auto-building and
failing with "Root Directory frontend does not exist" is the sign), disconnect it:
project -> **Settings -> Git -> Disconnect**. This only removes the auto-build-on-push; the
project, its domain and its settings stay. From now on, only the two workflows above deploy
to it.

Then get 3 values **from that same project** so the workflows can deploy to it: **Settings
-> General** for the Project ID and Team/Org ID, and **Account Settings -> Tokens -> Create
Token** for a token. Set these as GitHub secrets (Settings -> Secrets and variables ->
Actions):

| Secret | For | Used by |
| --- | --- | --- |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | deploying the hosted site | both workflows |
| `AGENT_PROFILE_JSON` | your real `agent/profile.json` (gitignored, so paste its contents whole) | `daily.yml` |
| `TELEGRAM_TOKEN`, `AGENT_TELEGRAM_CHAT_ID` | Telegram alerts (optional) | `daily.yml` |
| `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD` | email alerts (optional, a Gmail app password) | `daily.yml` |

Without `AGENT_PROFILE_JSON`, `daily.yml` still runs, but matches jobs against the generic
`agent/profile.example.json` instead of your real preferences — it warns about this in the
log rather than failing silently.

The hosted site (`deploy/vercel/`) is the same guest flow (`lib/api.js`) and the same
ranking engine (`lib/rank.js`, `lib/match.js`) as your own server, matching jobs in memory
from the exported file, not a database — so results are identical to running it yourself.
It takes resumes up to 3 MB (Vercel's function body limit is 4.5 MB).

### Accounts on the live site (anyone can sign up)

Anyone can create an account on the live site. Each person gets their own pages: matches from
their resume, Jobs (Applied/Saved/Hidden), Tracker, Auto-apply (profile, answer bank, queue,
outcomes). Nobody sees anyone else's data. Visitors without an account still get the free
resume matcher.

```
visitor ─ sign up / log in ──> Supabase Auth (email + password)
live site (Vercel functions) ─┐
GitHub Actions (daily, Apply now) ─┼──> Supabase Postgres (every person's data, keyed by user id)
laptop (optional, your own) ─┘
```

Flow for a person: sign up (tick the privacy consent) -> **Find jobs**: upload a resume, it
is matched and saved to the account -> **Auto-apply**: fill the profile once, press **Apply
now** (or switch **Auto-submit** on for the 08:00 IST daily run) -> follow results in
**Tracker**, set outcomes (interview, offer...). **Profile** -> *Delete my account* removes the
account and every row of their data.

Auto-apply never runs in the visitor's browser. `apply.yml` (GitHub Actions) opens each form
with Playwright on the cloud runner and submits only when every required field is answered from
the person's own facts and no CAPTCHA shows; a proof screenshot is stored for each submit.

**Setup (once)**

1. Supabase -> Authentication -> URL Configuration: Site URL and Redirect URLs =
   `https://nextjoboffer.vercel.app`. (Optional: turn *Confirm email* off for instant sign-up.)
2. Supabase -> Connect -> **Transaction pooler** link goes in `.env` as `SUPABASE_DB_URL`. The
   tables are created automatically on first use (Row Level Security is on; only the server
   connection reads them).
3. Vercel -> Settings -> Environment Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (server only), `SUPABASE_DB_URL`, `ADMIN_EMAILS` (your email),
   `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY`.
4. GitHub -> Settings -> Secrets: `SUPABASE_DB_URL` (the daily run and `apply.yml` need it),
   `AGENT_USER_KEY` (your own Supabase user id, for the laptop/daily alerts), plus the existing
   `VERCEL_*`, `AGENT_PROFILE_JSON` and optional Telegram/email secrets.
5. After you sign up, to bring your laptop history into your account: put your user id in `.env`
   as `AGENT_USER_KEY` and run `node agent/run.js migrate-owner` (safe to re-run).

**Morning alerts (email / Telegram)**

The daily run (`daily.yml`, 06:30 IST so alerts land around 8:00) sends every account its own
new matches (`run.js notify-users`, `lib/alerts.js`): email to the signup address and/or
Telegram, only jobs first seen in the last 2 days, each sent once per channel, nothing on a quiet
day. Each person switches them on or off and picks a minimum score in Profile -> Morning alerts,
where "Send a test" proves the channels work. Remote jobs carry a badge: *Remote in India*,
*Open to India* (the posting says so), *Likely open to India* (worldwide) or *Check location*.
If the daily run fails you get a Telegram message with the run's link.

- Email: `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD` (a Gmail app password), `AGENT_SITE_URL`.
- Telegram: create a bot with @BotFather; `TELEGRAM_TOKEN`. For "Connect Telegram" to work, also set
  `TELEGRAM_WEBHOOK_SECRET` (any long random string) and `AGENT_SITE_URL`, then run
  `node agent/run.js telegram-webhook` once.
- Set these as GitHub secrets (the daily run) and in Vercel (the Profile test button and the bot
  webhook: `TELEGRAM_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `AGENT_EMAIL_USER`, `AGENT_EMAIL_APP_PASSWORD`).
- `AGENT_TELEGRAM_CHAT_ID` + `TELEGRAM_TOKEN` also keep your own personal alert (from your
  `profile.json`) working; your account isn't sent the same channel twice.

**Also on the live site**

- **Google sign-in:** Supabase -> Authentication -> Providers -> Google (client id and secret from a Google Cloud OAuth
  client whose redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`). Add the site URL under URL Configuration.
  The "Continue with Google" button works as soon as Supabase reports Google as enabled; until then it says so.
- **Follow-up reminders:** once, a week after an application with no recorded outcome, on the person's alert channels.
- **Skills in this posting:** under "Why this job": skills the posting names that the resume has, and ones it lacks.
- **Admin** (`ADMIN_EMAILS`): product health only (counts, list freshness, last daily run, failures); never anyone's data.
- **Numbers page:** anonymous totals built into the site each morning.
- **Theme:** System / Light / Dark button in the header; every button shows a spinner while its request runs.
- **06:30 IST trigger:** set `CRON_SECRET` in Vercel; `vercel.json` calls `/api/cron`, which starts `daily.yml`.

Accounts (`lib/accounts.js`, `deploy/vercel/api/owner.js`): Supabase tokens live in HttpOnly,
Secure, SameSite=Lax cookies the page can't read; 20 sign-up/log-in tries per hour per address;
every change must be JSON. Without `SUPABASE_DB_URL` everything keeps working from
`agent/data/agent.db` on the laptop.

### B. Public mode on your own server

```
node agent/run.js serve --public --trust-proxy   # or AGENT_PUBLIC=1 AGENT_TRUST_PROXY=1
```

Public mode serves only the guest flow (`/`, `/api/options|resume|match|verify`, `/healthz`).
Without `--public` the server refuses to listen on anything but localhost. Settings:
`PORT` (default 4321), `AGENT_HOST` (default 0.0.0.0 in public mode), `--trust-proxy` only
when a hosting proxy sets `X-Forwarded-For` (rate limits are per client). The host needs its
own `agent/data/agent.db` (run `daily` there, or mount a volume).

Either way, auto-apply stays private: it needs your local Edge/Chrome.

## How it works

1. **Board registry** (`npm run agent:boards`). Imports open, MIT-licensed lists of
   company job boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee,
   Workday, Keka, Darwinbox, Oracle Cloud), the Amazon, Microsoft and Google career sites,
   boards you add in `agent/boards.extra.json`, and every company already in this repo's
   radar and seed files. Stored in `agent/data/agent.db` (SQLite, git-ignored).
2. **Crawl** (`npm run agent:crawl`). Fetches each due board through its public job API
   and stores only listings located in India or marked remote. Boards with India jobs are
   rechecked every 8 hours, boards with nothing for India every 1–2 weeks, dead boards
   monthly, so the daily run stays fast. Jobs that disappear from a board are closed.
3. **Rank** (`npm run agent:rank`). Applies hard filters from your profile (role family,
   seniority, years required, work mode and city, freshness), fetches full descriptions
   for the survivors, scores them, and explains each score.
4. **AI check (optional, free).** With `OPENROUTER_API_KEY` in `.env` and `llm.enabled: true`,
   the top matches' full descriptions are checked by a free OpenRouter model for hidden
   location restrictions ("must be authorized to work in the US") and real experience
   requirements. It is paced under the free limits (20/minute, at most 45/day), picks a free
   model automatically, and caches each verdict, so a job is checked once. The AI cannot
   overrule an India office location or a year count stated in the posting. A paid Claude
   key (`ANTHROPIC_API_KEY`, `llm.provider: "anthropic"`) also works.
5. **Digest.** `agent/out/digest.html` with filters (remote / hybrid / onsite / new), and
   Applied/Hide buttons remembered in your browser. Optional Telegram push of new matches.

## Your profile

Edit `agent/profile.json` (git-ignored; created from `profile.example.json`). Everything
the agent decides comes from this file:

| Field | Meaning |
| --- | --- |
| `roles.families` | `backend`, `fullstack`, `frontend`, `software`, `mobile`, `devops`, `data_eng`, `data_science`, `qa`, `security` |
| `roles.titleKeywords` | Extra title words that count as a match and boost the score |
| `skills.primary` / `secondary` | Scored against the job description |
| `experience.years` / `maxRequiredYears` | Jobs asking for more than `maxRequiredYears` are filtered out |
| `experience.acceptSeniority` | Title levels to allow: `intern`, `junior`, `mid`, `unspecified`, `senior`, ... |
| `location.remote.scopes` | `india`, `global`, `apac`, `unspecified` (remote with no stated country) |
| `location.hybrid.cities` / `onsite.cities` | e.g. `bengaluru`, `hyderabad`, `pune`, `mumbai`, `chennai`, `delhi-ncr`, or `any` |
| `freshness.maxAgeDays` | Hide jobs posted longer ago than this |
| `exclude.titleKeywords` / `companies` | Never show these |

## Commands

```
node agent/run.js daily                 # everything (default)
node agent/run.js crawl --ats=workday   # crawl one ATS type
node agent/run.js rank --no-ai          # re-rank without the AI check
node agent/run.js why --q="Razorpay"    # why a company's jobs were shown or filtered
node agent/run.js find --company="Acme" # find and add a company's job board
node agent/run.js serve                 # digest with saved Applied/Save/Hide
node agent/run.js status                # registry and job counts
```

## Optional settings (`.env` in the repo root)

```
OPENROUTER_API_KEY=...         # free AI check (create a key at openrouter.ai, no credit needed)
TELEGRAM_TOKEN=...             # your bot token
AGENT_TELEGRAM_CHAT_ID=...     # your own chat id; also set telegram.enabled in the profile
AGENT_EMAIL_USER=...           # your Gmail address (sends the morning email)
AGENT_EMAIL_APP_PASSWORD=...   # a Gmail app password, not your normal password (myaccount.google.com/apppasswords)
AGENT_EMAIL_TO=...             # optional, defaults to AGENT_EMAIL_USER
AGENT_SITE_URL=...             # optional, your hosted site's link for the email footer
```

Email is on by default (`profile.json`'s `email.enabled`); it's simply skipped with a note
in the log when the two required variables above aren't set. The same variables work as
GitHub secrets for the scheduled workflow (see "Deploying the resume finder" above).

## Run it every morning (Windows)

```
schtasks /Create /SC DAILY /ST 08:00 /TN "NextOffer agent" /TR "\"D:\job hunting agent\agent\run-daily.cmd\""
```

The log goes to `agent/out/daily.log`. The first run crawls every board (~1 hour); daily runs
only fetch boards that are due, which is much faster.

## Adding companies

If a company you care about is missing, first check with `why --q="Company"`, then:

```
node agent/run.js find --company="Swiggy,Capillary"
```

`find` tries the usual board names on Greenhouse, Lever, Ashby, SmartRecruiters, Workable,
Recruitee, Keka and Darwinbox, and saves a board only if it lists India jobs (a board with
none is usually a different company with the same name). Saved boards go in
`agent/boards.extra.json`; you can also add rows there by hand, e.g.
`{"name": "Acme", "ats": "workday", "url": "https://acme.wd5.myworkdayjobs.com/External"}`.

Known gaps: Flipkart and Pine Labs use TurboHire, which needs an access token, so they are
not covered. Zoho uses Zoho Recruit (no adapter yet). Some companies (PhonePe, Atlassian,
Postman, Rippling, Zepto) load jobs from their own sites and need a dedicated adapter.

## Learning from you

Applied and Hide (in `npm run agent:serve`) are stored. Those jobs never return, and once
you hide two or more jobs from the same company, its other jobs are ranked lower, with the
reason shown on the card.
