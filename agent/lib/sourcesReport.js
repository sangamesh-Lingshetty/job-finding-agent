"use strict";

// What each job source adds, measured on the real crawl database:
//
//   per source   open jobs stored, and how many duplicate a job we already have
//                from an employer's own ATS (same canonical company + title)
//   for a person their matched list with the employer ATS crawl alone, then
//                with the remote-job feeds added: how many matches are new and
//                unique, and how many feed copies were merged into a listing
//                they already had
//
// Used by `node agent/run.js sources-report` (docs/measurements/).

const { exportPoolRows, JobPool } = require("./match");
const { FEED_LABELS, FEED_SOURCES } = require("./feeds");
const { registryHealth } = require("./discover");
const { canonicalCompany } = require("./canonical");

// Registry boards of companies that also appear on a feed and weren't crawled in
// the last day: refreshing them first makes the duplicate count fair (a stale
// board can't show the job the feed is listing).
function overlapBoards(db, { now = Date.now(), maxAgeHours = 24 } = {}) {
  const feeds = [...FEED_SOURCES];
  const companies = new Set(
    db.prepare(`SELECT DISTINCT company FROM jobs WHERE status = 'open' AND ats IN (${feeds.map(() => "?").join(",")})`).all(...feeds).map((row) => canonicalCompany(row.company)).filter(Boolean),
  );
  const cutoff = new Date(now - maxAgeHours * 3600000).toISOString();
  return db
    .prepare(`SELECT id, ats, slug, name, last_checked_at FROM boards WHERE ats NOT IN (${feeds.map(() => "?").join(",")})`)
    .all(...feeds)
    .filter((board) => companies.has(canonicalCompany(board.name || "")) || companies.has(canonicalCompany(board.slug)))
    .filter((board) => !board.last_checked_at || board.last_checked_at < cutoff)
    .map((board) => board.id);
}

function sourceStats(db, { now = Date.now(), freshDays = 3 } = {}) {
  const cutoff = new Date(now - freshDays * 86400000).toISOString();
  const open = db.prepare("SELECT ats, COUNT(*) AS n FROM jobs WHERE status = 'open' AND last_seen >= ? GROUP BY ats").all(cutoff);
  const directKeys = new Set(
    db
      .prepare(`SELECT DISTINCT canonical_key FROM jobs WHERE status = 'open' AND last_seen >= ? AND ats NOT IN (${[...FEED_SOURCES].map(() => "?").join(",")})`)
      .all(cutoff, ...FEED_SOURCES)
      .map((row) => row.canonical_key),
  );
  const feeds = {};
  for (const source of FEED_SOURCES) {
    const rows = db.prepare("SELECT canonical_key, first_seen FROM jobs WHERE ats = ? AND status = 'open' AND last_seen >= ?").all(source, cutoff);
    const duplicates = rows.filter((row) => directKeys.has(row.canonical_key)).length;
    const board = db.prepare("SELECT last_ok_at, last_error, total_jobs FROM boards WHERE ats = ?").get(source);
    feeds[source] = {
      label: FEED_LABELS[source],
      open: rows.length,
      duplicateOfDirect: duplicates,
      duplicateRate: rows.length ? duplicates / rows.length : 0,
      lastSync: board?.last_ok_at || null,
      listed: board?.total_jobs ?? null,
      error: board?.last_error || null,
    };
  }
  const direct = open.filter((row) => !FEED_SOURCES.has(row.ats)).reduce((sum, row) => sum + row.n, 0);
  return { direct, feeds, registry: registryHealth(db).filter((row) => !FEED_SOURCES.has(row.ats)) };
}

// profile: a built match profile (lib/match.js buildProfile).
function matchComparison(db, profile, { now = Date.now() } = {}) {
  const rows = exportPoolRows(db, { now });
  const run = (subset) => new JobPool(null, { rows: subset, version: "report" }).match(profile, { now, limit: 100000 }).matches;
  const before = run(rows.filter((row) => !FEED_SOURCES.has(row.ats)));
  const after = run(rows);
  const remoteIndia = (list) => list.filter((item) => item.mode === "remote" && ["yes", "likely"].includes(item.location.indiaEligible)).length;
  const fromFeeds = after.filter((item) => FEED_SOURCES.has(item.job.ats));
  const merged = after.filter((item) => !FEED_SOURCES.has(item.job.ats) && (item.alsoOn || []).length).length;
  const bySource = {};
  for (const item of fromFeeds) bySource[item.job.ats] = (bySource[item.job.ats] || 0) + 1;
  const topNew = fromFeeds.slice(0, 10).map((item) => ({ score: item.score, title: item.job.title, company: item.job.company, source: FEED_LABELS[item.job.ats], where: item.location.reason }));
  return {
    poolRows: rows.length,
    before: { matches: before.length, remoteOpenToIndia: remoteIndia(before) },
    after: { matches: after.length, remoteOpenToIndia: remoteIndia(after) },
    newUniqueFromFeeds: fromFeeds.length,
    newUniqueBySource: bySource,
    feedCopiesMergedIntoDirect: merged,
    topNew,
  };
}

function renderReport({ at, stats, comparison, profileNote }) {
  const pct = (value) => `${(value * 100).toFixed(1)}%`;
  const lines = [
    `# Job sources: what the remote-job feeds add`,
    "",
    `Measured ${at} on the real crawl database (\`node agent/run.js sources-report\`). Open = seen in the last 3 days.`,
    "",
    `Direct from employers' ATS boards: **${stats.direct.toLocaleString("en-IN")} open jobs** (India-located or remote).`,
    "",
    "| Feed | Open jobs stored | Same job already on the employer's ATS | Duplicate rate | Last sync |",
    "|---|---:|---:|---:|---|",
    ...Object.values(stats.feeds).map((feed) => `| ${feed.label} | ${feed.open.toLocaleString("en-IN")} | ${feed.duplicateOfDirect.toLocaleString("en-IN")} | ${pct(feed.duplicateRate)} | ${feed.lastSync ? feed.lastSync.slice(0, 16).replace("T", " ") : feed.error ? `failed: ${feed.error.slice(0, 60)}` : "never"} |`),
  ];
  lines.push(
    "",
    "## Company registry",
    "",
    "| ATS | Boards | Answering | Gone (404/410) | Found from feed postings |",
    "|---|---:|---:|---:|---:|",
    ...stats.registry.map((row) => `| ${row.ats} | ${row.total.toLocaleString("en-IN")} | ${row.reachable.toLocaleString("en-IN")} (${row.total ? Math.round((row.reachable / row.total) * 100) : 0}%) | ${row.gone.toLocaleString("en-IN")} | ${row.discovered} |`),
  );
  if (comparison) {
    lines.push(
      "",
      `## For one person's profile`,
      "",
      profileNote,
      "",
      "| | ATS crawl only | + remote feeds |",
      "|---|---:|---:|",
      `| Matched jobs | ${comparison.before.matches} | ${comparison.after.matches} |`,
      `| Remote and open to India | ${comparison.before.remoteOpenToIndia} | ${comparison.after.remoteOpenToIndia} |`,
      "",
      `- New, unique matches that exist only on a feed: **${comparison.newUniqueFromFeeds}** (${Object.entries(comparison.newUniqueBySource).map(([source, n]) => `${FEED_LABELS[source]} ${n}`).join(", ") || "none"}).`,
      `- Feed copies merged into a listing the ATS crawl already had: **${comparison.feedCopiesMergedIntoDirect}** (shown once, on the employer's own page).`,
      "",
      "Top new matches from the feeds:",
      "",
      ...comparison.topNew.map((item) => `- ${item.score} · ${item.title} · ${item.company} (${item.source}; ${item.where})`),
    );
  }
  return `${lines.join("\n")}\n`;
}

module.exports = { matchComparison, overlapBoards, renderReport, sourceStats };
