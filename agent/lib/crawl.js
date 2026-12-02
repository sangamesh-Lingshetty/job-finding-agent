"use strict";

const { ADAPTERS } = require("./ats");
const { upsertBoards } = require("./boards");
const { canonicalKey } = require("./canonical");
const { FEED_BOARDS } = require("./feeds");
const { isPotentiallyRelevant, analyzeLocation } = require("./location");
const { transaction } = require("./db");
const { checkLiveness, liveStatusFromPage } = require("./live");
const { pool, sleep, withDeadline } = require("./util");

const HOUR = 3600000;

// Some ATS APIs rate-limit aggressively (Workable answers 429 above a few
// requests at a time), so each platform gets its own concurrency and spacing.
const ATS_LIMITS = {
  microsoft: { concurrency: 1, gapMs: 1500 },
  google: { concurrency: 1, gapMs: 0 },
  amazon: { concurrency: 1, gapMs: 0 },
  // Workable refused two at a time too (29 Nov - 1 Dec 2026: ~120 of 4,600
  // boards read per run): one at a time still covers them all in the time budget.
  workable: { concurrency: 1, gapMs: 1200 },
  darwinbox: { concurrency: 1, gapMs: 1500 },
  recruitee: { concurrency: 4, gapMs: 200 },
  smartrecruiters: { concurrency: 6, gapMs: 100 },
  oracle: { concurrency: 4, gapMs: 0 },
  // Workday throttles shared servers (22 Nov 2026: 429s from GitHub after a few
  // seconds at 24 parallel requests; three at a time was still refused on every
  // run, 28 Nov - 1 Dec): one at a time, a second apart.
  workday: { concurrency: 1, gapMs: 1000 },
  keka: { concurrency: 4, gapMs: 0 },
  // Zoho Recruit careers pages are ~360 KB each (the job list is embedded): three at a time.
  zoho: { concurrency: 3, gapMs: 300 },
  freshteam: { concurrency: 3, gapMs: 200 },
  // Remote-job feeds: one request at a time each (they page internally, politely).
  himalayas: { concurrency: 1, gapMs: 0 },
  jobicy: { concurrency: 1, gapMs: 0 },
  remoteok: { concurrency: 1, gapMs: 0 },
  remotive: { concurrency: 1, gapMs: 0 },
  weworkremotely: { concurrency: 1, gapMs: 0 },
  realworkfromanywhere: { concurrency: 1, gapMs: 0 },
  hn: { concurrency: 1, gapMs: 0 },
};
// How long one board may take. Himalayas pages ~350 times, 1.5 s apart, waiting out
// rate limits; it stops itself at 30 minutes, inside this.
const DEADLINES = { himalayas: 2400000, microsoft: 300000, google: 300000, amazon: 300000, workday: 300000, smartrecruiters: 300000, oracle: 300000 };

// A site that refuses us (429 "too many requests", 403 "forbidden") is slowed down:
// one request at a time, with a gap that doubles on each refusal, and the refused
// board is tried once more. After BACKOFF.restAfter refusals in a row it cools
// down (1 min, then 2). A site still saying "too many requests" then gets a long
// break (10 min, up to longRests times, while the time budget allows) before it
// rests until the next run: its remaining boards stay due instead of being marked
// failed. After easeAfter good answers in a row the gap shrinks again.
// GitHub's shared servers meet this far more than a home connection (18 Nov 2026:
// 41% of boards failed there, 4% on a laptop). Without the long break, Workday
// and Workable were given up for the day after three minutes (28 Nov - 1 Dec).
const BACKOFF = { startGapMs: 1000, maxGapMs: 8000, restAfter: 8, coolDowns: 2, coolDownMs: 60000, longRests: 6, longRestMs: 10 * 60000, easeAfter: 25 };
// Parallel requests per platform when ATS_LIMITS says nothing (Greenhouse, Lever, Ashby...).
const LANE_LIMIT = 8;
const isRefusal = (error) => error?.status === 429 || error?.status === 403;

function failureKind(error) {
  if (error?.status === 404 || error?.status === 410) return "gone";
  if (isRefusal(error)) return "refused";
  if (error?.deadline) return "slow";
  return "other";
}

function createLimiter(limits, backoff = BACKOFF) {
  const state = new Map();
  const slotFor = (key) => {
    if (!state.has(key)) state.set(key, { active: 0, queue: [], last: 0, throttled: false, extraGapMs: 0, pausedUntil: 0 });
    return state.get(key);
  };
  async function limited(key, task) {
    const limit = limits[key];
    const slot = slotFor(key);
    const concurrency = () => (slot.throttled ? 1 : limit?.concurrency ?? Infinity);
    while (slot.active >= concurrency()) await new Promise((resolve) => slot.queue.push(resolve));
    if (slot.pausedUntil > Date.now()) await sleep(slot.pausedUntil - Date.now());
    slot.active += 1;
    const gapMs = Math.max(limit?.gapMs || 0, slot.extraGapMs);
    const wait = slot.last + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    slot.last = Date.now();
    try {
      return await task();
    } finally {
      slot.active -= 1;
      slot.queue.shift()?.();
    }
  }
  // One request at a time from now on, and twice the gap (1 s, 2 s, 4 s, 8 s).
  limited.slowDown = (key) => {
    const slot = slotFor(key);
    slot.throttled = true;
    slot.extraGapMs = Math.min(backoff.maxGapMs, Math.max(backoff.startGapMs, slot.extraGapMs * 2));
    return slot.extraGapMs;
  };
  // The site is answering again: half the extra gap, until there is none.
  limited.ease = (key) => {
    const slot = slotFor(key);
    slot.extraGapMs = Math.floor(slot.extraGapMs / 2);
    if (slot.extraGapMs < backoff.startGapMs) {
      slot.extraGapMs = 0;
      slot.throttled = false;
    }
  };
  // Nothing new starts on this platform for ms.
  limited.pause = (key, ms) => {
    slotFor(key).pausedUntil = Date.now() + ms;
  };
  return limited;
}

// Productive boards are rechecked often; boards with nothing for India are
// rechecked rarely so the whole registry stays affordable to crawl.
function nextCheckDelay({ ok, status, indiaJobs, relevantJobs, totalJobs, failCount }) {
  if (!ok) {
    // Gone boards: a month, then half a year once they've been gone three times running.
    if (status === 404 || status === 410) return (failCount >= 3 ? 180 : 30) * 24 * HOUR;
    return Math.min(7 * 24, 6 * 2 ** Math.min(failCount, 5)) * HOUR;
  }
  if (indiaJobs > 0) return 8 * HOUR;
  if (relevantJobs > 0) return 24 * HOUR;
  // Active boards can open an India role any day; empty boards rarely wake up.
  return (totalJobs > 0 ? 3 : 14) * 24 * HOUR;
}

// ids: exactly these boards, due or not (used to refresh a chosen set).
function selectDueBoards(db, { limit = 3000, ats = null, ids = null, now = new Date() } = {}) {
  if (ids) return ids.length ? db.prepare(`SELECT * FROM boards WHERE id IN (${ids.map(() => "?").join(",")}) LIMIT ?`).all(...ids, limit) : [];
  const atsList = ats ? String(ats).split(",").map((value) => value.trim()).filter(Boolean) : null;
  const filter = atsList ? `AND ats IN (${atsList.map(() => "?").join(",")})` : "";
  // Known India producers first, then never-checked boards, then the rest by due
  // time. Producers go in the order they were last read (by day), so on a site that
  // refuses part-way through, yesterday's unread boards come first, not the same
  // biggest ones every time.
  return db
    .prepare(
      `SELECT * FROM boards
       WHERE (next_check_at IS NULL OR next_check_at <= ?) ${filter}
       ORDER BY CASE WHEN india_jobs > 0 THEN 0 WHEN last_checked_at IS NULL THEN 1 ELSE 2 END,
                CASE WHEN india_jobs > 0 THEN substr(COALESCE(last_ok_at, ''), 1, 10) END ASC,
                india_jobs DESC, next_check_at ASC
       LIMIT ?`,
    )
    .all(now.toISOString(), ...(atsList || []), limit);
}

function storeBoardResult(db, board, result, startedAt) {
  const now = new Date().toISOString();
  const relevant = result.jobs.filter((job) => job.title && job.url && isPotentiallyRelevant(job));
  const indiaJobs = relevant.filter((job) => analyzeLocation(job).inIndia).length;

  const upsert = db.prepare(
    `INSERT INTO jobs (id, board_id, ats, company, title, location, locations_json, country_codes, workplace_type,
                       remote_flag, url, description, detail_ref, posted_at, first_seen, last_seen, status, exp_min, exp_max, canonical_key, reposted_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       company = excluded.company,
       title = excluded.title,
       location = excluded.location,
       locations_json = excluded.locations_json,
       country_codes = CASE WHEN excluded.country_codes != '' THEN excluded.country_codes ELSE jobs.country_codes END,
       workplace_type = COALESCE(excluded.workplace_type, jobs.workplace_type),
       remote_flag = COALESCE(excluded.remote_flag, jobs.remote_flag),
       url = excluded.url,
       description = CASE WHEN excluded.description != '' THEN excluded.description ELSE jobs.description END,
       detail_ref = excluded.detail_ref,
       posted_at = COALESCE(jobs.posted_at, excluded.posted_at),
       last_seen = excluded.last_seen,
       status = 'open',
       exp_min = COALESCE(excluded.exp_min, jobs.exp_min),
       exp_max = COALESCE(excluded.exp_max, jobs.exp_max),
       canonical_key = excluded.canonical_key,
       reposted_from = COALESCE(jobs.reposted_from, excluded.reposted_from)`,
  );

  // A job id we've never seen, for a job (same company + title) this board listed
  // over a week ago, is a repost: it isn't "new" for badges and alerts.
  const known = db.prepare("SELECT 1 FROM jobs WHERE id = ?");
  const earlier = db.prepare("SELECT MIN(first_seen) AS t FROM jobs WHERE board_id = ? AND canonical_key = ? AND id != ?");
  const repostCutoff = new Date(Date.now() - 7 * 86400000).toISOString();
  transaction(db, () => {
    for (const job of relevant) {
      const id = `${board.id}:${job.externalId}`;
      const key = canonicalKey({ company: job.company || board.name || board.slug, title: job.title });
      const before = known.get(id) ? null : earlier.get(board.id, key, id)?.t;
      upsert.run(
        id,
        board.id,
        board.ats,
        job.company || board.name || board.slug,
        job.title,
        job.location || "",
        JSON.stringify(job.locations || []),
        (job.countryCodes || []).join(","),
        job.workplaceType,
        job.remote === null || job.remote === undefined ? null : job.remote ? 1 : 0,
        job.url,
        job.description || "",
        job.detailRef,
        job.postedAt,
        now,
        now,
        Number.isFinite(job.expMin) ? job.expMin : null,
        Number.isFinite(job.expMax) ? job.expMax : null,
        key,
        before && before < repostCutoff ? before : null,
      );
    }
    if (result.complete) {
      db.prepare("UPDATE jobs SET status = 'closed' WHERE board_id = ? AND status = 'open' AND last_seen < ?").run(
        board.id,
        startedAt,
      );
    }
    db.prepare(
      `UPDATE boards SET last_checked_at = ?, last_ok_at = ?, fail_count = 0, last_error = NULL,
         total_jobs = ?, india_jobs = ?, next_check_at = ? WHERE id = ?`,
    ).run(
      now,
      now,
      result.totalJobs,
      indiaJobs,
      new Date(Date.now() + nextCheckDelay({ ok: true, indiaJobs, relevantJobs: relevant.length, totalJobs: result.totalJobs })).toISOString(),
      board.id,
    );
  });

  // Feeds can hand over company boards their postings link to (lib/discover.js).
  const discovered = result.boards?.length ? upsertBoards(db, result.boards, "discovered") : 0;
  return { relevant: relevant.length, indiaJobs, discovered };
}

function storeBoardFailure(db, board, error) {
  const failCount = error.retrySoon ? board.fail_count || 0 : (board.fail_count || 0) + 1;
  const delay = error.retrySoon ? HOUR : nextCheckDelay({ ok: false, status: error.status, failCount });
  db.prepare(
    "UPDATE boards SET last_checked_at = ?, fail_count = ?, last_error = ?, next_check_at = ? WHERE id = ?",
  ).run(new Date().toISOString(), failCount, String(error.message).slice(0, 300), new Date(Date.now() + delay).toISOString(), board.id);
}

// Boards currently being fetched, so a stuck crawl can say exactly where it is.
const inFlight = new Map();

// Each platform is its own lane with its own workers (LANE_LIMIT, or its
// ATS_LIMITS concurrency), so a slow, rate-limited platform never holds up the
// fast ones. Before: 24 shared workers queued behind Workable's 2-at-a-time limit,
// about 60 boards a minute, and a 15,500-board day ran past the 150-minute job
// limit (21 Nov 2026: cancelled, nothing after the crawl ran).
//
// budgetMinutes: no new board starts after this; the rest stay due for the next
// run, so ranking, alerts, auto-apply and the deploy always get their turn.
async function crawlBoards(db, { limit = 3000, concurrency = 24, ats = null, ids = null, log = console.log, backoff = BACKOFF, budgetMinutes = null } = {}) {
  // Remote-job feeds are part of every crawl, also on databases made before they existed.
  upsertBoards(db, FEED_BOARDS, "feeds");
  const boards = selectDueBoards(db, { limit, ats, ids });
  const startedAt = new Date().toISOString();
  const stopStartingAt = budgetMinutes ? Date.now() + budgetMinutes * 60000 : Infinity;
  const stats = { boards: boards.length, ok: 0, failed: 0, gone: 0, refused: 0, resting: 0, deferred: 0, relevantJobs: 0, indiaJobs: 0, discovered: 0, byAts: {} };
  const byAts = new Map();
  for (const board of boards) {
    if (!byAts.has(board.ats)) byAts.set(board.ats, []);
    byAts.get(board.ats).push(board);
  }
  const laneSize = (name) => Math.max(1, Math.min(ATS_LIMITS[name]?.concurrency ?? LANE_LIMIT, concurrency));
  log(`Crawling ${boards.length} due boards in ${byAts.size} lanes${budgetMinutes ? ` (no new board after ${budgetMinutes} min)` : ""}...`);
  let done = 0;
  let lastLogged = 0;
  const limited = createLimiter(ATS_LIMITS, backoff);
  const refusedInRow = new Map();
  const goodInRow = new Map();
  const coolDowns = new Map();
  const longRests = new Map();
  const resting = new Set();
  const progress = () => {
    done += 1;
    if (done - lastLogged >= 250 || done === boards.length) {
      lastLogged = done;
      const memoryMb = Math.round(process.memoryUsage().rss / 1048576);
      log(`  ${done}/${boards.length} boards, ${stats.indiaJobs} India jobs, ${stats.relevantJobs} India+remote stored, ${stats.failed} failed (${stats.gone} gone, ${stats.refused} refused)${stats.resting ? `, ${stats.resting} resting` : ""}${stats.deferred ? `, ${stats.deferred} left for the next run` : ""}, ${memoryMb} MB`);
    }
  };

  const crawlOne = async (board) => {
    const adapter = ADAPTERS[board.ats];
    const atsStats = (stats.byAts[board.ats] ||= { boards: 0, ok: 0, failed: 0, indiaJobs: 0 });
    atsStats.boards += 1;
    if (!adapter) {
      storeBoardFailure(db, board, new Error(`No adapter for ${board.ats}`));
      return;
    }
    // The site kept refusing us, or the time is up: leave the board due, untouched.
    if (resting.has(board.ats)) {
      stats.resting += 1;
      atsStats.resting = (atsStats.resting || 0) + 1;
      return;
    }
    if (Date.now() > stopStartingAt) {
      stats.deferred += 1;
      atsStats.deferred = (atsStats.deferred || 0) + 1;
      return;
    }
    inFlight.set(board.id, Date.now());
    try {
      // Big paged boards (Microsoft, Workday, SmartRecruiters) get longer.
      const deadlineMs = DEADLINES[board.ats] || 120000;
      const fetchBoard = () => limited(board.ats, () => withDeadline(adapter.list(board), deadlineMs, board.id));
      let result;
      try {
        result = await fetchBoard();
      } catch (error) {
        if (!isRefusal(error)) throw error;
        // Refused: slow this site down and try the board once more, politely.
        limited.slowDown(board.ats);
        result = await fetchBoard();
      }
      refusedInRow.set(board.ats, 0);
      goodInRow.set(board.ats, (goodInRow.get(board.ats) || 0) + 1);
      if (backoff.easeAfter && goodInRow.get(board.ats) >= backoff.easeAfter) {
        goodInRow.set(board.ats, 0);
        coolDowns.set(board.ats, 0);
        limited.ease(board.ats);
      }
      const stored = storeBoardResult(db, board, result, startedAt);
      stats.ok += 1;
      atsStats.ok += 1;
      stats.relevantJobs += stored.relevant;
      stats.indiaJobs += stored.indiaJobs;
      stats.discovered += stored.discovered;
      atsStats.indiaJobs += stored.indiaJobs;
      atsStats.relevant = (atsStats.relevant || 0) + stored.relevant;
    } catch (error) {
      stats.failed += 1;
      atsStats.failed += 1;
      const kind = failureKind(error);
      atsStats[kind] = (atsStats[kind] || 0) + 1;
      if (kind === "gone") stats.gone += 1;
      if (kind === "refused") {
        stats.refused += 1;
        goodInRow.set(board.ats, 0);
        const inRow = (refusedInRow.get(board.ats) || 0) + 1;
        refusedInRow.set(board.ats, inRow);
        limited.slowDown(board.ats);
        if (inRow >= backoff.restAfter && !resting.has(board.ats)) {
          // A run of refusals: cool down (1 min, then 2), then long breaks for
          // "too many requests"; only after that does the site rest.
          const round = (coolDowns.get(board.ats) || 0) + 1;
          coolDowns.set(board.ats, round);
          refusedInRow.set(board.ats, 0);
          const breaks = longRests.get(board.ats) || 0;
          if (round <= backoff.coolDowns) {
            const pauseMs = backoff.coolDownMs * round;
            log(`  ${board.ats}: refused ${inRow} times in a row (HTTP ${error.status}); pausing it ${Math.round(pauseMs / 1000)} s, then one request at a time`);
            limited.pause(board.ats, pauseMs);
          } else if (error.status === 429 && breaks < (backoff.longRests || 0) && Date.now() + backoff.longRestMs < stopStartingAt) {
            longRests.set(board.ats, breaks + 1);
            log(`  ${board.ats}: still refusing; a ${Math.round(backoff.longRestMs / 1000)} s break (${breaks + 1} of ${backoff.longRests}), then it carries on`);
            limited.pause(board.ats, backoff.longRestMs);
          } else {
            resting.add(board.ats);
            log(`  ${board.ats}: still refusing after ${backoff.coolDowns} cool-downs${breaks ? ` and ${breaks} long breaks` : ""} (HTTP ${error.status}); its other boards wait for the next run`);
          }
        }
      }
      // A 429 is about us (too fast), not the board: retried within the hour,
      // never counted against it. A 403 can be the board's own rule (some
      // Darwinbox boards always answer 403), so it backs off like other failures.
      storeBoardFailure(db, board, error.status === 429 ? Object.assign(error, { retrySoon: true }) : error);
    } finally {
      inFlight.delete(board.id);
    }
  };

  await Promise.all([...byAts.entries()].map(([name, list]) => pool(list, laneSize(name), async (board) => {
    await crawlOne(board);
    progress();
  })));
  stats.bySite = siteSummary(stats.byAts);
  log(`By site (ok of checked): ${stats.bySite}`);
  if (stats.deferred) log(`Time budget reached: ${stats.deferred} boards left for the next run`);
  return stats;
}

// "greenhouse 560/600 (38 gone, 2 slow) | workday 0/450 (12 refused, 438 resting)"
function siteSummary(byAts) {
  return Object.entries(byAts)
    .sort((a, b) => b[1].boards - a[1].boards)
    .map(([ats, s]) => {
      const notes = ["gone", "refused", "slow", "other", "resting", "deferred"].filter((kind) => s[kind]).map((kind) => `${s[kind]} ${kind}`);
      return `${ats} ${s.ok}/${s.boards}${notes.length ? ` (${notes.join(", ")})` : ""}`;
    })
    .join(" | ");
}

// Fetch full descriptions only for jobs that already passed the cheap gates,
// so detail requests scale with candidates, not with the registry.
async function hydrateJobs(db, rows, { concurrency = 12, log = console.log } = {}) {
  const boards = new Map();
  const getBoard = (id) => {
    if (!boards.has(id)) boards.set(id, db.prepare("SELECT * FROM boards WHERE id = ?").get(id));
    return boards.get(id);
  };
  const update = db.prepare(
    `UPDATE jobs SET description = ?, locations_json = COALESCE(?, locations_json),
       country_codes = COALESCE(?, country_codes), workplace_type = COALESCE(?, workplace_type),
       posted_at = COALESCE(posted_at, ?) WHERE id = ?`,
  );
  let hydrated = 0;
  let failed = 0;
  const limited = createLimiter(ATS_LIMITS);
  await pool(rows, concurrency, async (row) => {
    const board = getBoard(row.board_id);
    const adapter = board && ADAPTERS[board.ats];
    if (!adapter?.hydrate || !row.detail_ref) return;
    try {
      const detail = await limited(board.ats, () => withDeadline(adapter.hydrate(board, {
        detailRef: row.detail_ref,
        locations: row.locations_json ? JSON.parse(row.locations_json) : [],
        workplaceType: row.workplace_type,
        postedAt: row.posted_at,
      }), 90000, `${row.id} detail`));
      update.run(
        detail.description || "",
        detail.locations?.length ? JSON.stringify(detail.locations) : null,
        detail.countryCodes?.length ? detail.countryCodes.join(",") : null,
        detail.workplaceType || null,
        detail.postedAt || null,
        row.id,
      );
      hydrated += 1;
    } catch (_) {
      failed += 1;
    }
  });
  if (rows.length) log(`Fetched descriptions: ${hydrated} ok, ${failed} failed`);
  return { hydrated, failed };
}

function boardsInFlight() {
  return [...inFlight.entries()].map(([id, startedAt]) => `${id} (${Math.round((Date.now() - startedAt) / 1000)}s)`);
}


module.exports = {
  BACKOFF,
  boardsInFlight,
  checkLiveness,
  createLimiter,
  crawlBoards,
  hydrateJobs,
  liveStatusFromPage,
  nextCheckDelay,
  selectDueBoards,
};
