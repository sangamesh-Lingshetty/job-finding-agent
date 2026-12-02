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

// These sites often refuse the shared servers the crawl runs on (429 / 403), so
// a board can't always be re-read for days. That says nothing about its jobs:
// they stay a week instead of 3 days. (28 Nov - 1 Dec 2026: Workday refused
// every run, its jobs aged out, and the jobs passing one account's filters fell
// from 904 to 478.) Apply links are still re-opened before a job is shown.
const OFTEN_REFUSED = ["workday", "workable", "darwinbox"];
const REFUSED_LISTED_DAYS = 7;

const listedDays = (ats) => (OFTEN_REFUSED.includes(ats) ? REFUSED_LISTED_DAYS : LISTED_RECENTLY_DAYS);
const daysAgo = (now, days) => new Date(now - days * 86400000).toISOString();

// Was this job on its board recently enough to still count as open?
const seenRecently = (row, now = Date.now()) => String(row.last_seen) >= daysAgo(now, listedDays(row.ats));

// The same rule for a query: { sql, params } for a WHERE clause on the jobs table.
function seenRecentlySql(now = Date.now()) {
  return {
    sql: `last_seen >= ? AND (last_seen >= ? OR ats IN (${OFTEN_REFUSED.map(() => "?").join(",")}))`,
    params: [daysAgo(now, REFUSED_LISTED_DAYS), daysAgo(now, LISTED_RECENTLY_DAYS), ...OFTEN_REFUSED],
  };
}

// job: a jobs row (posted_at, first_seen, last_seen, ats) or a light pool entry
// (postedAt, firstSeen, lastSeen, ats). rules: profile.freshness.
function freshnessOf(job, rules, now = Date.now()) {
  const postedAge = ageDays(job.posted_at ?? job.postedAt, now);
  const seenAge = ageDays(job.first_seen ?? job.firstSeen, now);
  if (postedAge !== null) {
    if (postedAge <= rules.maxAgeDays) return { ok: true, ageDays: postedAge, basis: "posted", stillOpen: false };
    const listedAge = ageDays(job.last_seen ?? job.lastSeen, now);
    const stillOpen = postedAge <= (rules.stillOpenMaxAgeDays ?? rules.maxAgeDays) && !FEEDS.has(job.ats) && listedAge !== null && listedAge <= listedDays(job.ats);
    return { ok: stillOpen, ageDays: postedAge, basis: stillOpen ? "posted, still on the company's board" : "posted", stillOpen };
  }
  return { ok: seenAge !== null && seenAge <= rules.undatedMaxSeenDays, ageDays: seenAge, basis: "first seen", stillOpen: false };
}

module.exports = { freshnessOf, seenRecently, seenRecentlySql };
