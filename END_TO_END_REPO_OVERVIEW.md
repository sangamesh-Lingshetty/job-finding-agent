# Next Offer - End-to-End Repository Overview

## Current Architecture

This project is a multi-user job alert system.

It uses:

- Next.js in `frontend/`, deployed on Vercel.
- Supabase for `users` and `sent_jobs`.
- Telegram bot deep links and webhook activation.
- GitHub Actions cron to run `agent.js` daily.

The production agent entry point is:

```bash
node agent.js
```

## Repository Structure

```text
.
|-- .github/workflows/jobs.yml
|-- agent.js
|-- agent2.js
|-- frontend/
|   |-- package.json
|   `-- pages/
|       |-- index.js
|       `-- api/
|           |-- signup.js
|           `-- webhook.js
|-- package-lock.json
|-- package.json
`-- sent-jobs.json
```

`agent2.js` is still present as an older standalone version, but the workflow now runs `agent.js`.

## Environment Variables

Required locally for `agent.js`:

```bash
TELEGRAM_TOKEN=
SUPABASE_URL=
SUPABASE_KEY=
```

Optional locally for source-only diagnostics:

```bash
FINDWORK_API_KEY=
SOURCE_DIAGNOSTICS=true
```

Required in Vercel for `frontend/`:

```bash
TELEGRAM_TOKEN=
TELEGRAM_BOT_USERNAME=
SUPABASE_URL=
SUPABASE_KEY=
ADMIN_TOKEN=
```

Required in GitHub Actions secrets:

```bash
TELEGRAM_TOKEN
SUPABASE_URL
SUPABASE_KEY
FINDWORK_API_KEY
```

## Supabase Tables

Existing tables expected by the code:

```text
users (
  id,
  name,
  email,
  telegram_chat_id,
  keywords[],
  job_role,
  experience_level,
  location,
  signup_token,
  active,
  created_at
)

sent_jobs (
  id,
  user_id,
  job_id,
  status,
  sent_at
)
```

## Signup Flow

`frontend/pages/index.js` renders a landing page with fields:

- `name`
- `email`
- `job_role`
- `experience_level`
- `keywords`
- `location`

On submit, the page sends:

```http
POST /api/signup
```

`frontend/pages/api/signup.js`:

1. Validates the form body.
2. Splits comma-separated keywords into an array.
3. Generates a UUID `signup_token`.
4. Inserts an inactive user into Supabase.
5. Returns:

```json
{
  "telegramUrl": "https://t.me/BOT_USERNAME?start=TOKEN"
}
```

The frontend then shows an **Open Telegram** button.

## Telegram Activation Flow

Telegram opens the bot with:

```text
/start TOKEN
```

`frontend/pages/api/webhook.js`:

1. Reads the Telegram message.
2. Extracts the token from `/start TOKEN`.
3. Finds the matching Supabase user by `signup_token`.
4. Saves the Telegram `chat.id` to `telegram_chat_id`.
5. Sets `active = true`.
6. Sends a welcome message to the user.

## Daily Agent Flow

GitHub Actions runs `agent.js` daily.
The workflow cron is UTC: `02:30 UTC` equals `08:00 IST`.

`.github/workflows/jobs.yml`:

```yaml
- name: Run Agent
  run: node agent.js
  env:
    TELEGRAM_TOKEN: ${{ secrets.TELEGRAM_TOKEN }}
    SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
    SUPABASE_KEY: ${{ secrets.SUPABASE_KEY }}
    FINDWORK_API_KEY: ${{ secrets.FINDWORK_API_KEY }}
    ADZUNA_APP_ID: ${{ secrets.ADZUNA_APP_ID }}
    ADZUNA_APP_KEY: ${{ secrets.ADZUNA_APP_KEY }}
```

`agent.js`:

1. Reads active users from Supabase:

```text
active = true
telegram_chat_id is not null
```

2. Fetches jobs from:

- Remotive
- RemoteOK
- Arbeitnow
- Himalayas
- Jobicy
- Greenhouse
- Ashby
- Lever
- Workable
- FindWork
- We Work Remotely
- The Muse

3. Normalizes each job into:

```js
{
  id,
  title,
  company,
  location,
  salary,
  url,
  source,
  description,
  posted
}
```

4. For each active user:

- Applies hard location eligibility rules before scoring.
  India-based users are not sent jobs marked US-only, Europe-only, UK-only, Canada-only, Australia-only, or requiring US work authorization.
- Applies experience-level eligibility before scoring.
  For `0-2 years`, obvious senior, staff, principal, manager, director, SDE 2+, Software Engineer 3, and 4+ year roles are hidden. `2+ years` roles are allowed, and `3+ years` roles are allowed only when the stack match is strong.
- Filters by that user's `keywords[]` and `job_role`.
- Boosts matches near that user's `location`.
- Scores jobs by technology fit, remote fit, salary, freshness, and product/startup signals.
- Checks `sent_jobs` for that specific `user_id`.
- Sends only fresh jobs to that user's `telegram_chat_id`.
- Formats each job message with freshness, salary, experience, match reason, direct apply link, and Applied / Skip buttons.
- Saves Applied / Skip button taps to `sent_jobs.status`.
- Inserts sent job IDs into `sent_jobs`.
- Logs per-source health with source name, job count, duration, and errors.
- Logs Lever board productivity as `Lever {company}: {count}` and summarizes how many Lever companies returned at least one job.

In GitHub Actions, `agent.js` runs once and exits because GitHub sets `GITHUB_ACTIONS=true`. When run locally, it runs once and then keeps the local `node-cron` schedule alive.

To test source health without sending Telegram messages:

```bash
SOURCE_DIAGNOSTICS=true node agent.js
```

## De-Duplication

The new production path no longer uses `sent-jobs.json`.

It uses:

```text
sent_jobs.user_id
sent_jobs.job_id
```

That means each user has separate sent-job memory.

Within a single run, jobs are also de-duplicated by:

- URL.
- A title/company fingerprint.

## Frontend Deployment

`frontend/package.json` defines the Vercel app:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  }
}
```

If deploying on Vercel, set the Vercel project root to:

```text
frontend
```

## Telegram Webhook Setup

After deploying the frontend, point Telegram to:

```text
https://YOUR_VERCEL_DOMAIN/api/webhook
```

Using:

```text
https://api.telegram.org/botTELEGRAM_TOKEN/setWebhook?url=https://YOUR_VERCEL_DOMAIN/api/webhook
```

## Important Notes

- `agent.js` is now the production multi-user agent.
- `agent2.js` remains in the repo but is not used by the GitHub Actions workflow.
- `sent-jobs.json` is legacy local state and is not used by the new production path.
- `SUPABASE_KEY` must have permission to insert, select, and update `users`, and select/insert `sent_jobs`.
- If Row Level Security is enabled, use policies that allow these operations or use a service-role key in server-side environments only.
