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
* We Work Remotely
* Additional ATS integrations

### Intelligent Filtering

Filters opportunities based on:

* Backend Engineering
* Full Stack Development
* Node.js
* TypeScript
* JavaScript
* AI Engineering
* Cloud & Infrastructure roles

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

Just relevant jobs.

### Automated Scheduling

Runs automatically using GitHub Actions.

No servers required.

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
