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

## Auto-apply (in progress: phases 1–2 done, nothing is submitted yet)

Open **Auto-apply** in the app (`#/apply`).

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

## Deploying the resume finder (public mode)

```
node agent/run.js serve --public --trust-proxy   # or AGENT_PUBLIC=1 AGENT_TRUST_PROXY=1
```

Public mode serves only the guest flow (`/`, `/api/options|resume|match|verify`, `/healthz`).
Your digest, tracker, feedback, apply profile and answer bank are never sent, and their
endpoints return 404. Without `--public` the server refuses to listen on anything but
localhost. Settings: `PORT` (default 4321), `AGENT_HOST` (default 0.0.0.0 in public mode),
`--trust-proxy` only when a hosting proxy sets `X-Forwarded-For` (rate limits are per client).
The host needs its own `agent/data/agent.db` (run `daily` there, or mount a volume).
Auto-apply stays private: it needs your local Edge/Chrome.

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
```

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
