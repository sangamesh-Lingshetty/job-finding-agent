# Next Offer 🚀

AI-powered job intelligence agent that finds, filters, scores, and delivers high-quality software engineering opportunities directly to developers.

## The Problem

Job searching is broken.

Developers spend hours every day:

* Searching across multiple job boards
* Filtering irrelevant opportunities
* Finding location-compatible roles
* Removing duplicate listings
* Tracking applications manually

Most job boards require users to constantly visit the platform and search repeatedly.

The result:

* Missed opportunities
* Time wasted on irrelevant jobs
* Poor job discovery experience

---

## The Solution

Next Offer is a personalized job intelligence agent.

Instead of searching for jobs manually, the agent continuously scans multiple sources, filters opportunities based on user preferences, scores job quality, removes duplicates, and delivers only the most relevant opportunities.

The goal is simple:

> Receive the best jobs daily instead of searching for jobs daily.

---

## Features

### Multi-Source Job Discovery

Aggregates opportunities from multiple sources:

* Remotive
* RemoteOK
* Arbeitnow
* Himalayas
* Jobicy
* Greenhouse ATS
* Ashby ATS
* Lever ATS
* Workable ATS
* FindWork
* We Work Remotely
* The Muse
* Additional ATS integrations

Direct ATS sources such as Greenhouse, Ashby, Lever, and Workable are used to
find jobs closer to the company career page before they spread across crowded
aggregators.

### Intelligent Filtering

Filters opportunities based on:

* Backend Engineering
* Full Stack Development
* Node.js
* TypeScript
* JavaScript
* AI Engineering
* Cloud & Infrastructure roles
* Career stage, including 0-2 years, 2-4 years, 4+ years, and senior/manager tracks

### Location-Aware Matching

Prioritizes:

* India Remote
* Bangalore
* Hyderabad
* Pune
* Chennai
* Remote Worldwide

Reduces visibility of:

* US-only positions
* Europe-only positions
* Visa-restricted opportunities
* Location-locked roles

For India-based users, location compatibility is a hard gate before scoring.
Jobs marked US-only, Europe-only, UK-only, Canada-only, Australia-only, or requiring
US work authorization are excluded before keyword and quality scoring runs.

Career-stage fit is also applied before scoring. For early-career users, obvious
senior, staff, principal, manager, director, SDE 2+, Software Engineer 3, and 4+
year roles are hidden so the shortlist stays realistic instead of just fresh.

### Duplicate Detection

Detects duplicate opportunities across multiple platforms using:

* Company
* Title
* URL
* Content similarity

This prevents repeated notifications.

### Quality Scoring

Each opportunity is scored using:

* Skill match
* Location match
* Remote compatibility
* Recency
* Experience requirements

Only high-quality opportunities are delivered.

### Telegram Delivery

Receive curated opportunities directly in Telegram.

No dashboards.
No searching.
No noise.

Each job message includes freshness context, match score, source, direct apply
link, and quick Applied / Skip buttons so the bot feels like a daily workflow
instead of a static alert feed.

Just relevant jobs.

### Automated Scheduling

Runs automatically using GitHub Actions.

No servers required.

---

## Environment Variables

Required for `agent.js`:

```bash
TELEGRAM_TOKEN=
SUPABASE_URL=
SUPABASE_KEY=
```

Optional for `agent.js`:

```bash
FINDWORK_API_KEY=
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
CRON_SCHEDULE=30 8 * * *
CRON_TIMEZONE=Asia/Kolkata
SOURCE_DIAGNOSTICS=true
```

`FINDWORK_API_KEY` is available from `findwork.dev/register`; no credit card is required.
GitHub Actions runs the Free daily digest at `03:00` UTC, which is `08:30`
IST. Faster two-hour polling is reserved for a future Pro instant-alert mode.

---

## System Architecture

Job Sources
↓
Fetch Jobs
↓
Normalize Data
↓
Deduplicate Jobs
↓
Location Filtering
↓
Keyword Filtering
↓
Quality Scoring
↓
Top Matches
↓
Telegram Delivery

---

## Technology Stack

### Backend

* Node.js
* JavaScript

### Automation

* GitHub Actions
* Cron Scheduling

### Data Sources

* REST APIs
* RSS Feeds
* ATS Integrations

### Notification Layer

* Telegram Bot API

### Data Processing

* XML Parsing
* Job Normalization
* Deduplication Engine
* Scoring Engine

---

## Current Results

Typical Daily Run:

* 700+ raw opportunities collected
* 50+ relevant engineering jobs
* 30+ high-quality matches
* Delivered directly to Telegram

---

## Future Roadmap

### Phase 1

* Better location intelligence
* Salary extraction
* Advanced scoring

### Phase 2

* User profiles
* Personalized matching
* Saved jobs
* Applied jobs tracking

### Phase 3

* Web dashboard
* Resume matching
* AI-powered ranking
* Application analytics

### Phase 4

* SaaS platform
* Multi-user support
* Email delivery
* Subscription plans

---

## Why Next Offer?

Most job boards make users search.

Next Offer searches for users.

The system continuously monitors opportunities, filters noise, ranks quality, and delivers only the jobs worth applying for.

Built by a developer, for developers.

