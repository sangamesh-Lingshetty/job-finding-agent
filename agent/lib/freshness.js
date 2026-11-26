"use strict";

// Is a posting fresh enough to show? One rule, used by the ranker, the job
// pool's prefilter and the hosted site's export, so they never disagree.
//
//   fresh       posted within maxAgeDays (21)
//   still open  posted 22-45 days ago (stillOpenMaxAgeDays) but still listed on
//               the employer's own board in the last few days: the company is
//               still taking applications. Shown lower, with a note. Copies on
//               remote-job feeds don't qualify (a feed can lag the employer).
//   undated     first seen within undatedMaxSeenDays (3)
//
// A repost (a "new" listing whose job was on the same board over a week ago)
// keeps its real age for "New" badges and alerts; see lib/crawl.js.

const { ageDays } = require("./util");

const FEEDS = new Set(["himalayas", "jobicy", "remoteok", "remotive", "weworkremotely", "hn", "realworkfromanywhere"]);
const LISTED_RECENTLY_DAYS = 3;

// job: a jobs row (posted_at, first_seen, last_seen, ats) or a light pool entry
// (postedAt, firstSeen, lastSeen, ats). rules: profile.freshness.
function freshnessOf(job, rules, now = Date.now()) {
  const postedAge = ageDays(job.posted_at ?? job.postedAt, now);
  const seenAge = ageDays(job.first_seen ?? job.firstSeen, now);
  if (postedAge !== null) {
    if (postedAge <= rules.maxAgeDays) return { ok: true, ageDays: postedAge, basis: "posted", stillOpen: false };
    const listedAge = ageDays(job.last_seen ?? job.lastSeen, now);
    const stillOpen = postedAge <= (rules.stillOpenMaxAgeDays ?? rules.maxAgeDays) && !FEEDS.has(job.ats) && listedAge !== null && listedAge <= LISTED_RECENTLY_DAYS;
    return { ok: stillOpen, ageDays: postedAge, basis: stillOpen ? "posted, still on the company's board" : "posted", stillOpen };
  }
  return { ok: seenAge !== null && seenAge <= rules.undatedMaxSeenDays, ageDays: seenAge, basis: "first seen", stillOpen: false };
}

module.exports = { freshnessOf };
