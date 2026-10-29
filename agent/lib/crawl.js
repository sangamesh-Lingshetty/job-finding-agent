"use strict";

const { ADAPTERS } = require("./ats");
const { isPotentiallyRelevant, analyzeLocation } = require("./location");
const { transaction } = require("./db");
const { htmlToText, pool, request, sleep, withDeadline } = require("./util");

const HOUR = 3600000;

// Some ATS APIs rate-limit aggressively (Workable answers 429 above a few
// requests at a time), so each platform gets its own concurrency and spacing.
const ATS_LIMITS = {
  microsoft: { concurrency: 1, gapMs: 1500 },
  google: { concurrency: 1, gapMs: 0 },
  amazon: { concurrency: 1, gapMs: 0 },
  workable: { concurrency: 2, gapMs: 700 },
  darwinbox: { concurrency: 1, gapMs: 1500 },
  recruitee: { concurrency: 4, gapMs: 200 },
  smartrecruiters: { concurrency: 6, gapMs: 100 },
  oracle: { concurrency: 4, gapMs: 0 },
  keka: { concurrency: 4, gapMs: 0 },
};

function createLimiter(limits) {
  const state = new Map();
  return async function limited(key, task) {
    const limit = limits[key];
    if (!limit) return task();
    const slot = state.get(key) || { active: 0, queue: [], last: 0 };
    state.set(key, slot);
    if (slot.active >= limit.concurrency) await new Promise((resolve) => slot.queue.push(resolve));
    slot.active += 1;
    const wait = slot.last + limit.gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    slot.last = Date.now();
    try {
      return await task();
    } finally {
      slot.active -= 1;
      slot.queue.shift()?.();
    }
  };
}

// Productive boards are rechecked often; boards with nothing for India are
// rechecked rarely so the whole registry stays affordable to crawl.
function nextCheckDelay({ ok, status, indiaJobs, relevantJobs, totalJobs, failCount }) {
  if (!ok) {
    if (status === 404 || status === 410) return 30 * 24 * HOUR;
    return Math.min(7 * 24, 6 * 2 ** Math.min(failCount, 5)) * HOUR;
  }
  if (indiaJobs > 0) return 8 * HOUR;
  if (relevantJobs > 0) return 24 * HOUR;
  // Active boards can open an India role any day; empty boards rarely wake up.
  return (totalJobs > 0 ? 3 : 14) * 24 * HOUR;
}

function selectDueBoards(db, { limit = 3000, ats = null, now = new Date() } = {}) {
  const atsList = ats ? String(ats).split(",").map((value) => value.trim()).filter(Boolean) : null;
  const filter = atsList ? `AND ats IN (${atsList.map(() => "?").join(",")})` : "";
  // Known India producers first, then never-checked boards, then the rest by due time.
  return db
    .prepare(
      `SELECT * FROM boards
       WHERE (next_check_at IS NULL OR next_check_at <= ?) ${filter}
       ORDER BY CASE WHEN india_jobs > 0 THEN 0 WHEN last_checked_at IS NULL THEN 1 ELSE 2 END,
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
                       remote_flag, url, description, detail_ref, posted_at, first_seen, last_seen, status, exp_min, exp_max)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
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
       exp_max = COALESCE(excluded.exp_max, jobs.exp_max)`,
  );

  transaction(db, () => {
    for (const job of relevant) {
      upsert.run(
        `${board.id}:${job.externalId}`,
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

  return { relevant: relevant.length, indiaJobs };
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

async function crawlBoards(db, { limit = 3000, concurrency = 24, ats = null, log = console.log } = {}) {
  const boards = selectDueBoards(db, { limit, ats });
  const startedAt = new Date().toISOString();
  const stats = { boards: boards.length, ok: 0, failed: 0, relevantJobs: 0, indiaJobs: 0, byAts: {} };
  log(`Crawling ${boards.length} due boards (concurrency ${concurrency})...`);
  let lastLogged = 0;
  const limited = createLimiter(ATS_LIMITS);
  // Interleave platforms so rate-limited ones don't stall every worker at once.
  const byAts = new Map();
  for (const board of boards) {
    if (!byAts.has(board.ats)) byAts.set(board.ats, []);
    byAts.get(board.ats).push(board);
  }
  const interleaved = [];
  for (let index = 0; interleaved.length < boards.length; index += 1) {
    for (const list of byAts.values()) if (list[index]) interleaved.push(list[index]);
  }

  await pool(
    interleaved,
    concurrency,
    async (board) => {
      const adapter = ADAPTERS[board.ats];
      const atsStats = (stats.byAts[board.ats] ||= { boards: 0, ok: 0, failed: 0, indiaJobs: 0 });
      atsStats.boards += 1;
      if (!adapter) {
        storeBoardFailure(db, board, new Error(`No adapter for ${board.ats}`));
        return;
      }
      inFlight.set(board.id, Date.now());
      try {
        // Big paged boards (Microsoft, Workday, SmartRecruiters) get longer.
        const deadlineMs = ["microsoft", "google", "amazon", "workday", "smartrecruiters", "oracle"].includes(board.ats) ? 300000 : 120000;
        const result = await limited(board.ats, () => withDeadline(adapter.list(board), deadlineMs, board.id));
        const stored = storeBoardResult(db, board, result, startedAt);
        stats.ok += 1;
        atsStats.ok += 1;
        stats.relevantJobs += stored.relevant;
        stats.indiaJobs += stored.indiaJobs;
        atsStats.indiaJobs += stored.indiaJobs;
      } catch (error) {
        stats.failed += 1;
        atsStats.failed += 1;
        // A 429 is our fault, not the board's: retry it on the next run.
        storeBoardFailure(db, board, error.status === 429 ? Object.assign(error, { retrySoon: true }) : error);
      } finally {
        inFlight.delete(board.id);
      }
    },
    (done, total) => {
      if (done - lastLogged >= 250 || done === total) {
        lastLogged = done;
        const memoryMb = Math.round(process.memoryUsage().rss / 1048576);
        log(`  ${done}/${total} boards, ${stats.indiaJobs} India jobs, ${stats.relevantJobs} India+remote stored, ${stats.failed} failed, ${memoryMb} MB`);
      }
    },
  );
  return stats;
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

// Before a job is shown, re-open its apply page (at most once a day). A board
// feed can lag behind the real posting, so this catches jobs closed since the
// last crawl. Only clear signals close a job: 404/410, or explicit closed text.
const CLOSED_PAGE_TEXT =
  /\b(no longer (?:accepting (?:applications|candidates)|available|open)|(?:job|position|posting|vacancy|requisition) (?:is |has been )?(?:closed|expired|filled|no longer (?:available|active))|this job (?:has )?expired|job not found|couldn['’]t find (?:that|this) job)\b/i;
const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
};

function liveStatusFromPage(status, html = "") {
  if (status === 404 || status === 410) return "closed";
  if (status >= 400) return "unknown";
  const text = htmlToText(html, 60000);
  return CLOSED_PAGE_TEXT.test(text) ? "closed" : "live";
}

async function checkLiveness(db, rows, { concurrency = 8, maxAgeHours = 24, log = console.log } = {}) {
  const cutoff = new Date(Date.now() - maxAgeHours * HOUR).toISOString();
  const due = rows.filter((row) => !row.live_checked_at || row.live_checked_at < cutoff);
  const save = db.prepare("UPDATE jobs SET live_status = ?, live_checked_at = ? WHERE id = ?");
  const close = db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?");
  const counts = { live: 0, closed: 0, unknown: 0 };
  await pool(due, concurrency, async (row) => {
    let status = "unknown";
    try {
      const html = await withDeadline(
        request(row.url, { headers: BROWSER_HEADERS, as: "text", timeoutMs: 20000 }),
        30000,
        `${row.id} liveness`,
      );
      status = liveStatusFromPage(200, html);
    } catch (error) {
      status = error.status ? liveStatusFromPage(error.status) : "unknown";
    }
    save.run(status, new Date().toISOString(), row.id);
    if (status === "closed") close.run(row.id);
    row.live_status = status;
    counts[status] += 1;
  });
  if (due.length) log(`Checked ${due.length} apply links: ${counts.live} live, ${counts.closed} closed, ${counts.unknown} unreachable (kept)`);
  return counts;
}

module.exports = {
  boardsInFlight,
  checkLiveness,
  crawlBoards,
  hydrateJobs,
  liveStatusFromPage,
  nextCheckDelay,
  selectDueBoards,
};
