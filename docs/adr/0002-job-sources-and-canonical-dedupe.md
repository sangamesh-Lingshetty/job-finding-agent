# ADR 0002: Remote-job feeds as sources, and one canonical identity per job

Status: accepted

## Context

The crawler reads about 33,000 company boards directly from their applicant-tracking systems. Measured on
2026-10-31, the matches for one backend profile (1.8 years) were limited less by volume than by *where* we look:
remote roles open to India concentrate on remote-job sites and at companies whose board isn't in our registry, and
34% of Greenhouse and 48% of Lever boards in the registry no longer answered. Crawling the same boards harder
would not change that.

"Pull every job on the internet" is not a safe or legal goal: LinkedIn, Naukri and Indeed forbid scraping. Public
remote-job APIs and RSS feeds are offered for exactly this kind of reuse, on condition of attribution.

## Decision

1. **Feeds are boards.** Each feed (Himalayas, HN "Who is hiring?", We Work Remotely, Remote OK, Remotive,
   Jobicy) is one registry row with an adapter returning the same job shape as an ATS adapter
   (`agent/lib/feeds.js`). Storage, matching, alerts, the site and the queue need no special cases. A full sync
   each run lets a job that left a feed be closed; a partial sync (the feed pushed back) never closes anything.
2. **Filter at the source.** Jobs restricted to countries that exclude India are dropped by the adapter; the
   location rules judge the rest. Himalayas is queried with its India filter (~6,800 jobs instead of ~117,000).
3. **Attribution.** Every feed job keeps the feed's URL (the Apply button opens it) and the card says
   "via Himalayas", as each feed's terms require.
4. **Canonical identity.** `canonicalKey = normalized company | normalized title | mode`
   (`agent/lib/canonical.js`), stored on every job and indexed. Conservative: seniority, levels ("II") and team
   names are kept, so different jobs don't merge.
5. **Employer wins.** When a feed job and an employer-board job share a key, the employer's listing is shown (it is
   the source of truth and the one auto-apply can fill); the card lists the feeds that also had it.
6. **Discovery.** ATS links inside feed posts become new registry boards (`agent/lib/discover.js`), so a company
   seen once on a feed is then crawled directly, all of its roles.

## Alternatives considered

- **Scrape LinkedIn / Naukri / Indeed.** Biggest volume, but against their terms, brittle, and blocked; rejected.
- **Merge on URL.** Feeds link to their own pages, not the employer's, so URLs almost never match.
- **Fuzzy matching (edit distance, embeddings) for dedupe.** Catches more, but wrong merges hide real jobs. Start
  exact-after-normalization; measure the duplicate rate; revisit if duplicates are visible to people.

## Consequences

- Feed jobs can't be auto-applied (their link is the feed's page); they land in "Apply yourself".
- One more daily network cost: Himalayas is ~340 polite requests inside the crawl; the measured first sync took
  about 27 minutes including rate-limit waits (it stops itself at 30 minutes and keeps a partial list).
- Feed quality varies (HN posts are free text); adapters are tested on recorded real responses
  (`agent/test/fixtures/feeds`) so a format change fails in CI, not silently in the daily run.

## Measured

From [docs/measurements/sources.md](../measurements/sources.md), run on 2026-11-18 against the real crawl
database: 3,923 employer boards crawled the night before (every board that has ever had an India job comes first),
plus the 450 registry boards of companies that also appear on a feed, re-crawled so the duplicate count is fair.
Feeds synced the same night. Profile: one account's saved resume answers (backend / full-stack, 1.8 years).

| | Employer ATS crawl only | + remote feeds |
|---|---:|---:|
| Matched jobs for the profile | 168 | 252 (+50%) |
| Of which remote and open to India | 21 | 105 |

- 82 of the new matches exist only on a feed (Himalayas 77, We Work Remotely 2, HN 1, Remote OK 1, Remotive 1);
  2 feed copies were merged into the employer's own listing.
- A first run of this measurement counted 259; reviewing that list by hand found two wrong matches, both fixed
  before these numbers: the top "job" (score 91) was a person looking for work who had posted in the HN hiring
  thread (`isSeekerPost` in `agent/lib/feeds.js`; it flags 1 of 495 posts in the October and November threads),
  and a remote role located in Algiers with "North Africa" in its title passed because neither was in the list
  of foreign places (`agent/lib/location.js`).
- Himalayas returned 6,810 jobs open to India; 22% of its open jobs duplicate a job already on an employer's
  board (We Work Remotely 49%, HN 0%: HN posts are mostly companies not in the registry).
- Discovery: this month's HN thread linked 36 company boards, 9 of them new to the registry.
- Registry health in the same run: Greenhouse 64% and Lever 52% of boards answer (3,398 and 2,339 answered 404/410).
  A board gone three times running is now rechecked twice a year instead of monthly.

Two problems the measurement exposed and fixed before these numbers: (1) merging a feed copy into a lower-scored
employer listing could push the job under the cut-off and hide it, so a merged job is now scored with its
best-informed copy; (2) a feed copy saying "remote, anywhere" for a job whose employer page says "Mexico only" or
"Bangalore office" passed, so the employer's listing now vetoes a contradicting feed copy.

Caveat: the "employer ATS crawl only" column uses the boards crawled in the three days before the run, not a full
24,000-board production crawl, so it is a lower bound; the feed-only matches (84) are unaffected, because any
feed company with a board in the registry was re-crawled first.
