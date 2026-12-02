#!/usr/bin/env node
"use strict";

require("dotenv").config({ path: require("node:path").join(__dirname, "..", ".env"), quiet: true });

const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const zlib = require("node:zlib");
const { finishRun, openDb, startRun } = require("./lib/db");
const { copyOwnerData, localStore, openStore } = require("./lib/store");
const { backfillFeedbackDetails, readFeedback, trackerRows } = require("./lib/feedback");
const { saveDigest } = require("./lib/digest");
const { importBoards } = require("./lib/boards");
const { boardsInFlight, checkLiveness, crawlBoards, hydrateJobs } = require("./lib/crawl");
const { loadProfile } = require("./lib/profile");
const { dedupeEvaluations, evaluateJob, employerVetoes, hiddenByCompany } = require("./lib/rank");
const { verifyJobs } = require("./lib/llm");
const { findCompanyBoards } = require("./lib/finder");
const { createGuestApi } = require("./lib/api");
const { LAPTOP_USER, createOwnerApi, ownerState, planFromDigest, refreshUserMatches } = require("./lib/applyApi");
const { JobPool } = require("./lib/match");
const { readQueuedForms } = require("./lib/formReader");
const { runApplyWorker } = require("./lib/applyWorker");
const { OUT_DIR, renderHtml, renderPublicPage, sendTelegram, writeDigest } = require("./lib/report");
const { notifyAll } = require("./lib/alerts");
const { recordRun } = require("./lib/admin");
const { discoverBoards } = require("./lib/discover");
const { linkFeedCompanies, listedFeedCompanies } = require("./lib/feedLink");
const { FEED_SOURCES } = require("./lib/feeds");
const { seenRecentlySql } = require("./lib/freshness");
const { publicStats } = require("./lib/publicStats");
const { sendEmail } = require("./lib/email");
const { exportPoolRows } = require("./lib/match");
const { parseArgs } = require("./lib/util");

const HELP = `NextOffer personal job agent

Usage: node agent/run.js <command> [options]

Commands:
  daily            Import boards if needed, crawl due boards, rank, write digest (default)
  boards           Import/refresh the company board registry from open lists + repo seeds
  crawl            Fetch due boards and store India/remote listings
  rank             Score stored jobs against your profile and write agent/out/digest.html
  serve            Open the digest at http://localhost:4321 with Applied/Save/Hide saved
  find --company=X Find a company's job board on common ATS platforms and add it
  why --q=TEXT     Explain why jobs matching TEXT (title or company) were shown or filtered
  status           Show registry and job counts
  export-site      Build the hosted site (Vercel) with today's jobs into --out (default: site)
  migrate-owner    Copy your own data (applications, marks, profile, resume) to Supabase, once
  refresh-users    Re-match every account from its saved resume answers (daily)
  notify-users     Send every account its morning alerts (email / Telegram), new matches only
  sources-report   What the remote-job feeds add: per-source counts, duplicates, your matches before/after
                   (--sync: fetch the feeds first; --refresh-overlap: re-crawl boards of companies also on a feed;
                    --user=ID or your profile.json; --out=FILE)
  eval-ranking     Precision@10 of the rules ranker vs rules + BM25, on an account's labels (--user=ID, --out=FILE)
  check-db         Check the database link works (first step of the daily run)
  telegram-webhook Point the Telegram bot at the live site (once; needs TELEGRAM_TOKEN, TELEGRAM_WEBHOOK_SECRET, AGENT_SITE_URL)
  apply            Work through the auto-apply queue in a headless browser
                   (--dry-run: never submit; --user=ID one person; --all-users everyone with Auto-submit on)

Options:
  --limit=N        Boards per crawl (default 3000)
  --concurrency=N  Parallel board fetches (default 24)
  --ats=a,b        Only crawl these ATS types (greenhouse,lever,ashby,...)
  --profile=PATH   Use a different profile JSON
  --no-ai          Skip the AI check this run
  --no-telegram    Skip Telegram this run
  --no-live-check  Skip re-opening apply links before showing jobs
`;

// Jobs whose board has not been seen recently may have closed; don't show them
// (lib/freshness.js: 3 days, a week for sites that often refuse the crawl).
function loadOpenJobs(db) {
  const seen = seenRecentlySql();
  return db.prepare(`SELECT * FROM jobs WHERE status = 'open' AND ${seen.sql}`).all(...seen.params);
}

// Gates that a fetched description cannot change; everything else is worth re-checking.
const FINAL_STAGES = new Set(["title", "company", "role", "seniority", "language", "platform", "freshness"]);

// db: the crawl database. store: your own data (lib/store.js), local or Turso.
// Everyone who turned on Auto-submit: the daily run applies for them.
async function autoSubmitUsers(store) {
  const rows = await store.all("SELECT user_key, value_json FROM user_settings WHERE key = 'applySettings'");
  return rows.filter((row) => {
    try {
      return JSON.parse(row.value_json).autoSubmit === true;
    } catch (_) {
      return false;
    }
  }).map((row) => row.user_key);
}

async function rank(db, store, profile, args, log) {
  const now = Date.now();
  // Marks saved before they carried the job's link get it once, from the crawl database.
  await backfillFeedbackDetails(store, db);
  const marks = await trackerRows(store, LAPTOP_USER);
  const context = { hiddenByCompany: hiddenByCompany(marks) };
  let rows = loadOpenJobs(db);
  let evaluations = rows.map((row) => evaluateJob(row, profile, now, context));

  const needDetail = evaluations
    .filter((item) => !item.job.description && item.job.detail_ref && (item.ok || !FINAL_STAGES.has(item.stage)))
    .sort((a, b) => (b.ok ? b.score : 0) - (a.ok ? a.score : 0))
    .slice(0, Number(args["hydrate-limit"] || 2500))
    .map((item) => item.job);
  if (needDetail.length) {
    log(`Fetching full descriptions for ${needDetail.length} candidate jobs...`);
    await hydrateJobs(db, needDetail, { log });
    rows = loadOpenJobs(db);
    evaluations = rows.map((row) => evaluateJob(row, profile, now, context));
  }

  // Feed copies the employer's own listing contradicts are dropped (lib/rank.js).
  let vetoed = employerVetoes(evaluations);
  let shortlisted = evaluations.filter((item) => item.ok && !vetoed.has(item.job.id)).sort((a, b) => b.score - a.score);
  if (!args["no-ai"]) {
    const ai = await verifyJobs(db, shortlisted, profile, { log });
    if (ai.skipped) log(`AI check skipped: ${ai.skipped}`);
    else if (ai.checked) {
      rows = loadOpenJobs(db);
      evaluations = rows.map((row) => evaluateJob(row, profile, now, context));
      vetoed = employerVetoes(evaluations);
      shortlisted = evaluations.filter((item) => item.ok && !vetoed.has(item.job.id)).sort((a, b) => b.score - a.score);
    }
  }

  const rejectedByStage = {};
  for (const item of evaluations) {
    if (!item.ok) rejectedByStage[item.stage] = (rejectedByStage[item.stage] || 0) + 1;
  }
  // Jobs you hid or applied to never come back; saved ones stay regardless of score.
  const feedback = await readFeedback(store, LAPTOP_USER);
  const done = (item) => ["hidden", "applied"].includes(feedback[item.job.id]);
  rejectedByStage["you hid/applied"] = shortlisted.filter(done).length;
  const ranked = dedupeEvaluations(shortlisted.filter((item) => !done(item)))
    .filter((item) => item.score >= profile.digest.minScore || feedback[item.job.id] === "saved")
    .sort((a, b) => b.score - a.score || (a.freshness.ageDays ?? 99) - (b.freshness.ageDays ?? 99));

  // Re-open apply links for the jobs about to be shown (plus a margin to refill
  // from), and drop postings that have closed since the last crawl.
  if (!args["no-live-check"]) {
    const candidates = ranked.slice(0, profile.digest.maxJobs + 40).map((item) => item.job);
    await checkLiveness(db, candidates, { log });
  }
  const liveRanked = ranked.filter((item) => item.job.live_status !== "closed");
  rejectedByStage["closed (apply link)"] = ranked.length - liveRanked.length;
  const matches = liveRanked.slice(0, profile.digest.maxJobs);

  const summary = {
    openJobs: rows.length,
    passedGates: shortlisted.length,
    shown: matches.length,
    rejectedByStage,
    boardsOk: db.prepare("SELECT COUNT(*) AS n FROM boards WHERE last_ok_at IS NOT NULL").get().n,
    boardsWithIndiaJobs: db.prepare("SELECT COUNT(*) AS n FROM boards WHERE india_jobs > 0").get().n,
  };
  const { htmlPath, digest } = writeDigest({ evaluations: matches, summary, profile, feedback, tracker: marks, db, now });
  // On the shared database the owner is an account. Without AGENT_USER_KEY this
  // would file a list and an apply queue under a made-up "me" account nobody can
  // sign in to; every real account gets its own list from `refresh-users`.
  const ownerless = Boolean(process.env.SUPABASE_DB_URL) && LAPTOP_USER === "me";
  // The live site shows exactly this list.
  if (!ownerless) await saveDigest(store, LAPTOP_USER, digest);

  log(`\n${matches.length} matches (of ${rows.length} open India/remote jobs; ${shortlisted.length} passed your filters).`);
  for (const item of matches.slice(0, 15)) {
    log(`  ${String(item.score).padStart(3)}  ${item.mode.padEnd(6)}  ${item.job.title} · ${item.job.company}`);
  }
  log(`\nDigest: ${htmlPath}`);
  // Refresh the auto-apply queue from today's matches (database only; nothing is submitted).
  if (ownerless) {
    log("Owner list not saved: AGENT_USER_KEY isn't set, so each account's list comes from the 'refresh every account' step.");
  } else {
    const plan = await planFromDigest(store, { crawlDb: db, digest });
    if (plan.added || plan.closed) {
      log(`Auto-apply queue: +${plan.auto || 0} to auto-apply, +${plan.manual || 0} to apply yourself, ${plan.skippedCompany || 0} skipped (same company), ${plan.closed || 0} closed`);
    }
  }

  if (!args["no-telegram"]) {
    const telegram = await sendTelegram(db, matches, profile, { log, now }).catch((error) => ({ skipped: error.message }));
    if (telegram.skipped && profile.telegram.enabled) log(`Telegram skipped: ${telegram.skipped}`);
  }
  if (!args["no-email"]) {
    const email = await sendEmail(db, matches, profile, { log, now }).catch((error) => ({ skipped: error.message }));
    if (email.skipped && process.env.AGENT_EMAIL_USER) log(`Email skipped: ${email.skipped}`);
  }
  return summary;
}

function why(db, profile, query, log) {
  const like = `%${query}%`;
  const rows = db
    .prepare("SELECT * FROM jobs WHERE (title LIKE ? OR company LIKE ?) ORDER BY last_seen DESC LIMIT 40")
    .all(like, like);
  if (!rows.length) {
    log(`No stored jobs match "${query}". Either the company's board is not in the registry yet, or the job is not India/remote.`);
    return;
  }
  for (const row of rows) {
    const item = evaluateJob(row, profile);
    const verdict = row.status !== "open" ? `CLOSED` : item.ok ? `SHOWN (score ${item.score})` : `FILTERED at ${item.stage}: ${item.why}`;
    log(`- ${row.title} · ${row.company} · ${row.location || "?"}`);
    log(`    ${verdict}`);
    const age = item.freshness?.ageDays;
    log(
      `    family=${item.family} seniority=${item.seniority} mode=${item.location?.mode ?? "-"} india=${item.location?.indiaEligible ?? "-"} ` +
        `exp=${item.experience?.min ?? "?"} age=${age === null || age === undefined ? "?" : `${age.toFixed(1)}d`}`,
    );
  }
}

// Local-only server so the digest's Applied/Save/Hide buttons write to the
// agent database. Bound to 127.0.0.1: nothing outside this machine can reach it.
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function isLoopback(host) {
  return ["127.0.0.1", "localhost", "::1"].includes(String(host));
}

// Two modes:
//  private (default): your own agent on 127.0.0.1 with your digest, tracker,
//                     apply profile and auto-apply. Never reachable from outside.
//  public:            only the guest flow (upload resume -> matches). None of
//                     your data is embedded or reachable. Required for any
//                     non-loopback host.
function serve(db, store, options, log) {
  const { port, host, publicMode, trustProxy } = options;
  if (!isLoopback(host) && !publicMode) {
    throw new Error(`Refusing to serve your private data on ${host}. Use --public (or AGENT_PUBLIC=1) for a public deployment.`);
  }
  const guestApi = createGuestApi(db, { log, trustProxy });
  // Your own data and Auto-apply; this machine can open a browser to fill forms.
  const ownerApi = publicMode ? null : createOwnerApi(store, { log, crawlDb: db, canFill: true });
  const server = http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const pathname = new URL(req.url, "http://local").pathname;
    if (await guestApi(req, res)) return undefined;
    if (ownerApi && (await ownerApi(req, res))) return undefined;
    const send = (status, type, body) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(body);
    };
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      if (publicMode) {
        const digest = await ownerState(store).catch(() => null);
        return send(200, "text/html; charset=utf-8", renderPublicPage({ db, openJobs: digest?.summary?.openJobs || 0, generatedAt: digest?.generatedAt || null }));
      }
      const state = await ownerState(store);
      state.mode = "private";
      return send(200, "text/html; charset=utf-8", renderHtml(state));
    }
    if (req.method === "GET" && pathname === "/healthz") return send(200, "application/json", '{"ok":true}');
    return send(404, "text/plain", "Not found");
  });
  server.listen(port, host, () => {
    const shown = isLoopback(host) ? `http://localhost:${port}` : `http://${host}:${port}`;
    log(publicMode ? `Public mode (guest flow only): ${shown}` : `Your agent: ${shown}  (private, this machine only; Ctrl+C to stop)`);
  });
  return new Promise((resolve) => server.on("close", resolve));
}

// Builds the hosted site (Vercel) in one folder: the public page, the guest
// API (deploy/vercel), the library it uses, and today's open jobs. GitHub
// Actions runs this after the daily crawl and deploys the folder.
const SITE_TEMPLATE = path.join(__dirname, "..", "deploy", "vercel");
const SITE_MAX_UPLOAD_MB = 3; // Vercel rejects request bodies over 4.5 MB.

function exportSite(db, outDir, log, stats = null) {
  const out = path.resolve(outDir);
  const repo = path.resolve(__dirname, "..");
  if (out === repo || repo.startsWith(`${out}${path.sep}`)) throw new Error(`Refusing to build the site into ${out}`);
  // Only ever clears an empty folder or an earlier export.
  if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(path.join(out, "vercel.json"))) {
    throw new Error(`${out} is not empty and is not an earlier site export; choose another --out`);
  }
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(SITE_TEMPLATE, out, { recursive: true });
  fs.cpSync(path.join(__dirname, "lib"), path.join(out, "lib"), { recursive: true });

  const generatedAt = new Date().toISOString();
  const jobs = exportPoolRows(db);
  const pool = zlib.gzipSync(JSON.stringify({ generatedAt, maxUploadMb: SITE_MAX_UPLOAD_MB, jobs }));
  fs.mkdirSync(path.join(out, "data"), { recursive: true });
  fs.writeFileSync(path.join(out, "data", "pool.json.gz"), pool);
  fs.mkdirSync(path.join(out, "public"), { recursive: true });
  if (stats) fs.writeFileSync(path.join(out, "public", "stats.json"), JSON.stringify(stats));
  // The link-preview image (agent/tools/og-image.js), served at /og.png.
  const ogImage = path.join(__dirname, "web", "og.png");
  if (fs.existsSync(ogImage)) fs.copyFileSync(ogImage, path.join(out, "public", "og.png"));
  fs.writeFileSync(path.join(out, "public", "index.html"), renderPublicPage({ db, openJobs: jobs.length, generatedAt, maxUploadMb: SITE_MAX_UPLOAD_MB }));
  log(`Site built in ${out}: ${jobs.length.toLocaleString("en-IN")} open jobs (${(pool.length / 1e6).toFixed(1)} MB)`);
  return { jobs: jobs.length, poolBytes: pool.length, out };
}

function status(db, log) {
  const boards = db.prepare(
    `SELECT ats, COUNT(*) AS total, SUM(last_ok_at IS NOT NULL) AS ok, SUM(india_jobs > 0) AS india,
            SUM(last_checked_at IS NULL) AS unchecked FROM boards GROUP BY ats ORDER BY total DESC`,
  ).all();
  log("Boards by ATS (total / reachable / with India jobs / never checked):");
  for (const row of boards) log(`  ${row.ats.padEnd(16)} ${row.total} / ${row.ok} / ${row.india} / ${row.unchecked}`);
  const jobs = db.prepare("SELECT status, COUNT(*) AS n FROM jobs GROUP BY status").all();
  log(`Jobs: ${jobs.map((row) => `${row.status} ${row.n}`).join(", ") || "none"}`);
}

async function main() {
  const args = parseArgs();
  const command = args._[0] || "daily";
  const log = (...parts) => console.log(...parts);
  if (command === "help" || args.help) {
    log(HELP);
    return;
  }

  const db = openDb();
  const runId = startRun(db, command);
  let summary = {};
  let store = null;
  try {
    // Your own data: Turso when TURSO_DATABASE_URL is set, else this database.
    if (["daily", "rank", "serve", "read-forms", "apply", "refresh-users", "notify-users", "schedule-apply"].includes(command)) store = await openStore({ db });
    const profile = ["boards", "crawl", "status", "find", "read-forms", "export-site", "migrate-owner", "apply", "refresh-users", "notify-users", "telegram-webhook", "check-db", "sources-report", "eval-ranking", "link-feeds", "schedule-apply"].includes(command) ? null : loadProfile(args.profile && path.resolve(args.profile));
    if (profile) log(`Profile: ${profile.sourcePath}`);

    // Weekly (and on an empty registry): re-import the open company lists, which grow
    // and gained platforms (Zoho Recruit), and find careers pages they lack in Common
    // Crawl's URL index (Freshteam). Recorded in `runs` as "board-refresh".
    const lastRefresh = db.prepare("SELECT MAX(started_at) AS at FROM runs WHERE command = 'board-refresh'").get()?.at;
    const refreshDue = command === "daily" && !args.ats && (!lastRefresh || Date.now() - Date.parse(lastRefresh) > 7 * 86400000);
    if (command === "boards" || refreshDue || (command === "daily" && !db.prepare("SELECT 1 FROM boards LIMIT 1").get())) {
      const startedAt = new Date().toISOString();
      log("Importing company boards...");
      summary.boards = await importBoards(db, { log });
      const { discoverFromCommonCrawl } = require("./lib/ccDiscover");
      summary.boards.commonCrawl = await discoverFromCommonCrawl(db, { log }).catch((error) => ({ error: error.message }));
      if (summary.boards.commonCrawl.error) log(`Common Crawl: skipped (${summary.boards.commonCrawl.error})`);
      db.prepare("INSERT INTO runs (command, started_at, finished_at, summary_json) VALUES ('board-refresh', ?, ?, ?)").run(startedAt, new Date().toISOString(), JSON.stringify({ byAts: summary.boards.byAts, commonCrawl: summary.boards.commonCrawl }));
      log(`Registry: ${db.prepare("SELECT COUNT(*) AS n FROM boards").get().n} boards ${JSON.stringify(summary.boards.byAts)}`);
    }
    if (command === "crawl" || command === "daily") {
      // 3000 was too low to keep up with the board list's own refresh cadence:
      // ~2,400 India-producing boards need rechecking every 8h (~7,200/day) and
      // ~14,500 "active, no India job yet" boards every 24h, so steady state
      // needs roughly 20,000+ board-crawls/day. Boards that matter most are
      // prioritized first either way (selectDueBoards), so a lower --limit
      // never starves them; it only delays catching a new India role on a
      // board that hasn't posted one before. 3000 boards took 8 minutes in
      // practice, so 24000 (every board, worst case) comfortably fits a daily run.
      summary.crawl = await crawlBoards(db, {
        limit: Number(args.limit || 24000),
        concurrency: Number(args.concurrency || 24),
        ats: args.ats || null,
        // No new board after this, so ranking, alerts, auto-apply and the deploy always
        // run inside the 150-minute job; the rest stay due for tomorrow.
        budgetMinutes: Number(args["crawl-minutes"] || 75),
        log,
      });
      // Companies linked from feed postings become boards of their own.
      summary.discovery = discoverBoards(db, { since: new Date(Date.now() - 2 * 86400000).toISOString(), log });
      summary.discovery.fromCrawl = summary.crawl.discovered;
      // Companies seen only on remote-job feeds: find their own ATS board, so the
      // employer's listing (which auto-apply can fill) replaces the feed copy today.
      if (!args.ats) {
        // Companies in someone's current list go first.
        const priority = store ? await listedFeedCompanies(store).catch(() => new Set()) : new Set();
        summary.feedLinks = await linkFeedCompanies(db, { limit: Number(args["link-limit"] || 80), priority, log }).catch((error) => ({ error: error.message, boards: [] }));
        if (summary.feedLinks.boards?.length) {
          summary.feedLinks.crawl = await crawlBoards(db, { ids: summary.feedLinks.boards, limit: summary.feedLinks.boards.length, concurrency: 6, log });
        }
      }
      if (store) {
        const feeds = Object.fromEntries(Object.entries(summary.crawl.byAts).filter(([ats]) => FEED_SOURCES.has(ats)).map(([ats, s]) => [ats, s.ok ? s.relevant || 0 : "failed"]));
        // gone / refused / resting and the per-site line say which sites failed and why.
        const { boards, failed, gone, refused, resting, bySite } = summary.crawl;
        await recordRun(store, "crawl", { boards, failed, gone, refused, resting, bySite, newBoards: summary.crawl.discovered + summary.discovery.added, ...feeds }).catch(() => {});
      }
    }
    if (command === "rank" || command === "daily") summary.rank = await rank(db, store, profile, args, log);
    if (command === "why") {
      if (!args.q) throw new Error('Pass --q="company or title"');
      why(db, profile, String(args.q), log);
    }
    if (command === "status") status(db, log);
    if (command === "read-forms") {
      log("Reading application forms (read-only, nothing is submitted)...");
      summary.forms = await readQueuedForms(store, LAPTOP_USER, { limit: Number(args.limit || 12), includeRead: Boolean(args.reread), log });
      log(`Forms read: ${summary.forms.read}, failed: ${summary.forms.failed}, closed: ${summary.forms.closed}; ready: ${summary.forms.ready}/${summary.forms.checked}`);
    }
    if (command === "serve") {
      const publicMode = Boolean(args.public) || process.env.AGENT_PUBLIC === "1";
      await serve(db, store, {
        port: Number(args.port || process.env.PORT || 4321),
        host: String(args.host || process.env.AGENT_HOST || (publicMode ? "0.0.0.0" : "127.0.0.1")),
        publicMode,
        trustProxy: Boolean(args["trust-proxy"]) || process.env.AGENT_TRUST_PROXY === "1",
      }, log);
    }
    if (command === "export-site") {
      // The Numbers page: totals only. Product numbers come from Supabase when it's configured.
      const live = process.env.SUPABASE_DB_URL || process.env.TURSO_DATABASE_URL ? await openStore() : null;
      const numbers = await publicStats(db, live).catch((error) => { log(`Numbers page skipped: ${error.message}`); return null; });
      if (live) await live.close();
      summary.site = exportSite(db, String(args.out || "site"), log, numbers);
    }
    if (command === "refresh-users") {
      // Every account's daily list, from the resume answers they saved on Find
      // jobs, matched against this morning's jobs; their auto-apply queue too.
      const pool = new JobPool(db);
      const users = await store.all("SELECT user_key, value_json FROM user_settings WHERE key = 'searchAnswers'");
      summary.users = {};
      for (const { user_key: user, value_json: answers } of users) {
        summary.users[user] = await refreshUserMatches(store, user, pool, JSON.parse(answers)).catch((error) => ({ error: error.message }));
        log(`  ${user}: ${summary.users[user].jobs ?? "failed"} matches`);
      }
      log(`Refreshed ${users.length} account${users.length === 1 ? "" : "s"}`);
      await recordRun(store, "refresh", { accounts: users.length, failed: Object.values(summary.users).filter((item) => item.error).length });
    }
    if (command === "link-feeds") {
      // By hand: what `daily` does after its crawl (lib/feedLink.js), then crawls what it found.
      // --user=ID: that account's current feed matches first.
      let priority = new Set();
      if (args.user) {
        const { buildProfile } = require("./lib/match");
        const { canonicalCompany } = require("./lib/canonical");
        const live = await openStore();
        const answers = await require("./lib/applications").getSetting(live, String(args.user), "searchAnswers", null);
        await live.close();
        if (!answers) throw new Error("That account has no saved resume answers yet.");
        const items = new JobPool(db).match(buildProfile(answers), { limit: 5000 }).matches;
        priority = new Set(items.filter((item) => FEED_SOURCES.has(item.job.ats)).map((item) => canonicalCompany(item.job.company)));
        log(`${priority.size} companies in that account's matches are known only from feeds`);
      }
      summary.feedLinks = await linkFeedCompanies(db, { limit: Number(args.limit || 80), priority, log });
      if (summary.feedLinks.boards.length) summary.feedLinks.crawl = await crawlBoards(db, { ids: summary.feedLinks.boards, limit: summary.feedLinks.boards.length, concurrency: 6, log });
    }
    if (command === "sources-report") {
      const { buildProfile } = require("./lib/match");
      const { matchComparison, overlapBoards, renderReport, sourceStats } = require("./lib/sourcesReport");
      if (args.sync) {
        log("Fetching the remote-job feeds...");
        summary.crawl = await crawlBoards(db, { limit: 50, concurrency: 6, ats: [...FEED_SOURCES].join(","), log });
      }
      if (args["refresh-overlap"]) {
        const ids = overlapBoards(db);
        log(`Refreshing ${ids.length} company boards that also appear on a feed...`);
        summary.overlap = await crawlBoards(db, { ids, limit: ids.length, concurrency: Number(args.concurrency || 24), log });
      }
      // Whose matches: an account's saved answers (--user), else this laptop's profile.json.
      let profile;
      let profileNote;
      if (args.user) {
        const live = await openStore();
        const answers = await require("./lib/applications").getSetting(live, String(args.user), "searchAnswers", null);
        await live.close();
        if (!answers) throw new Error("That account has no saved resume answers yet.");
        profile = buildProfile(answers);
        profileNote = `Profile: one account's saved resume answers (${(answers.families || []).join(", ")}; ${answers.years} years; ${Object.entries(answers.modes || {}).filter(([, on]) => on).map(([mode]) => mode).join("/")}).`;
      } else {
        profile = loadProfile(args.profile && path.resolve(args.profile));
        profileNote = `Profile: ${path.basename(profile.sourcePath)}.`;
      }
      const report = renderReport({ at: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", stats: sourceStats(db), comparison: matchComparison(db, profile), profileNote });
      if (args.out) {
        fs.mkdirSync(path.dirname(path.resolve(String(args.out))), { recursive: true });
        fs.writeFileSync(path.resolve(String(args.out)), report);
        log(`Report written to ${args.out}`);
      }
      log(report);
    }
    if (command === "eval-ranking") {
      const { buildProfile } = require("./lib/match");
      const { evaluate, labelsFor, renderEval } = require("./lib/rankEval");
      if (!args.user) throw new Error("Pass --user=<account id> (whose labels to use)");
      const live = await openStore();
      const answers = await require("./lib/applications").getSetting(live, String(args.user), "searchAnswers", null);
      if (!answers) throw new Error("That account has no saved resume answers yet.");
      const labels = await labelsFor(live, String(args.user));
      await live.close();
      const profile = buildProfile(answers);
      const items = new JobPool(db).match(profile, { limit: 5000 }).matches;
      const report = renderEval(evaluate(items, profile, labels), {
        at: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
        profileNote: `${items.length} current matches for one account (${(answers.families || []).join(", ")}; ${answers.years} years).`,
      });
      if (args.out) {
        fs.mkdirSync(path.dirname(path.resolve(String(args.out))), { recursive: true });
        fs.writeFileSync(path.resolve(String(args.out)), report);
      }
      log(report);
    }
    if (command === "check-db") {
      // Run first in the daily workflow: says plainly why your data can't be reached.
      const url = process.env.SUPABASE_DB_URL;
      if (!url) throw new Error("SUPABASE_DB_URL is empty. In GitHub: Settings > Secrets and variables > Actions > Secrets (not Variables) > add SUPABASE_DB_URL.");
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch (_) {
        throw new Error("SUPABASE_DB_URL isn't a valid link. If the password has # or @ in it, they must be written as %23 and %40.");
      }
      if (/^db..+.supabase.co$/.test(host)) throw new Error("SUPABASE_DB_URL is the Direct link, which GitHub's servers can't reach. Use the Transaction pooler link (host ends with pooler.supabase.com, port 6543).");
      let live;
      try {
        live = await openStore();
      } catch (error) {
        throw new Error(`Can't connect to the database at ${host}: ${error.code || ""} ${String(error.message).split("\n")[0]}`.trim());
      }
      const lists = await live.all("SELECT user_key, generated_at FROM owner_digest");
      const queued = await live.get("SELECT COUNT(*) AS n FROM applications WHERE status IN ('queued', 'ready', 'needs_you')");
      const newest = lists.map((row) => row.generated_at).sort().pop();
      log(`Database OK (${host}): ${lists.length} account list${lists.length === 1 ? "" : "s"}, newest built ${newest || "never"}, ${queued.n} application${Number(queued.n) === 1 ? "" : "s"} waiting`);
      await live.close();
    }
    if (command === "notify-users") {
      // Each account's own morning alerts. The owner's own Telegram/email set up
      // in env (sent by `daily`) isn't sent twice.
      const owner = process.env.AGENT_USER_KEY;
      const legacy = [process.env.AGENT_TELEGRAM_CHAT_ID && "telegram", process.env.AGENT_EMAIL_USER && "email"].filter(Boolean);
      summary.alerts = await notifyAll(store, { log, skipOwner: owner && legacy.length ? { user: owner, channels: legacy } : null });
      // Whether this sender could send at all: the site shows it (lib/alerts.js alertsState).
      await recordRun(store, "alerts", { ...summary.alerts, emailReady: Boolean(process.env.AGENT_EMAIL_USER && process.env.AGENT_EMAIL_APP_PASSWORD), telegramReady: Boolean(process.env.TELEGRAM_TOKEN) });
      log(`Alerts: ${summary.alerts.emails} email, ${summary.alerts.telegrams} Telegram, ${summary.alerts.reminders} follow-up reminders, ${summary.alerts.failed} failed, ${summary.alerts.skipped} not sent (reasons above)`);
      // A yellow warning on the GitHub run, not a quiet "0 email".
      if (!process.env.AGENT_EMAIL_USER || !process.env.AGENT_EMAIL_APP_PASSWORD) {
        log("::warning::No morning email can be sent to anyone: add the AGENT_EMAIL_USER (a Gmail address) and AGENT_EMAIL_APP_PASSWORD (its 16-letter app password) secrets in GitHub.");
      }
    }
    if (command === "telegram-webhook") {
      const { telegramApi } = require("./lib/alerts");
      const site = String(process.env.AGENT_SITE_URL || "").replace(/\/$/, "");
      if (!process.env.TELEGRAM_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET || !site.startsWith("https://")) throw new Error("Set TELEGRAM_TOKEN, TELEGRAM_WEBHOOK_SECRET and AGENT_SITE_URL (https://...) in .env first");
      await telegramApi("setWebhook", { url: `${site}/api/telegram`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] });
      log(`Telegram bot now sends messages to ${site}/api/telegram`);
    }
    if (command === "apply") {
      // Your auto-apply queue, in a headless browser: submits only when Auto-submit
      // is on and every required answer is yours (--dry-run never submits).
      // --user=ID: one person (Apply now). --all-users: everyone who turned on
      // Auto-submit (the daily run). Default: this laptop's owner.
      // --watch (your laptop): a visible window; at a CAPTCHA or an emailed code after
      // Submit the agent waits for you to finish it, then records the application.
      // --local (your laptop): a browser profile kept between runs, on your own
      // connection, where job sites ask for far fewer CAPTCHAs (--show to watch it).
      const local = Boolean(args.local || args.watch);
      const options = { dryRun: Boolean(args["dry-run"]), limit: Number(args.limit || 30), watch: Boolean(args.watch), local, log };
      if (local) {
        const profileDir = path.join(__dirname, "data", "browser-profile");
        fs.mkdirSync(profileDir, { recursive: true });
        options.launch = () => require("./lib/forms").launchPersistentBrowser({ userDataDir: profileDir, headless: !(args.watch || args.show) });
      }
      // The posting text (crawl database), so answers the AI writes can speak to the job.
      options.describeJob = (jobId) => db.prepare("SELECT description FROM jobs WHERE id = ?").get(jobId)?.description || "";
      // Then tell the person: what was sent for them, what waits for their answers.
      const { notifyApplyRun } = require("./lib/alerts");
      const report = async (user, run) => {
        if (options.dryRun || !run || run.error) return;
        const told = await notifyApplyRun(store, user, run).catch((error) => ({ error: error.message }));
        const how = ["email", "telegram"].filter((channel) => told[channel]?.sent !== undefined && !told[channel].skipped);
        const why = ["email", "telegram"].map((channel) => told[channel]?.skipped).filter(Boolean);
        if (!told.skipped) log(`  told them: ${how.length ? how.join(" + ") : "nothing sent"}${why.length ? ` (${why.join("; ")})` : ""}${told.error ? ` (${told.error})` : ""}`);
      };
      if (args["all-users"]) {
        summary.apply = {};
        const people = await autoSubmitUsers(store);
        for (const user of people) {
          log(`User ${user}:`);
          summary.apply[user] = await runApplyWorker(store, user, options).catch((error) => ({ error: error.message }));
          await report(user, summary.apply[user]);
        }
        await recordRun(store, "apply", { accounts: people.length, applied: Object.values(summary.apply).reduce((sum, item) => sum + (item.applied || 0), 0), failed: Object.values(summary.apply).filter((item) => item.error).length });
      } else {
        const user = String(args.user || LAPTOP_USER);
        summary.apply = await runApplyWorker(store, user, options);
        await report(user, summary.apply);
      }
    }
    if (command === "schedule-apply") {
      // Your laptop applies on a schedule (Windows Task Scheduler) from your own
      // connection, and the cloud run leaves your queue to it. --times=10:00,19:00.
      // --remove: back to applying from the cloud.
      const user = String(args.user || LAPTOP_USER);
      if (!/^[A-Za-z0-9-]{1,64}$/.test(user)) throw new Error("Pass --user=<your account id>");
      if (process.platform !== "win32") throw new Error("schedule-apply sets up Windows Task Scheduler. On Mac or Linux add a cron line instead: 0 10,19 * * * cd <this folder> && node agent/run.js apply --local --user=<id>");
      const { batchFile, clockTime, runPowerShell, taskCommand, taskName } = require("./lib/laptopSchedule");
      const times = String(args.times || "10:00,19:00").split(",").map(clockTime);
      if (!times.length || times.includes(null)) throw new Error("Pass --times=HH:MM[,HH:MM] (24-hour clock)");
      const { execFileSync } = require("node:child_process");
      const { saveApplySettings } = require("./lib/applications");
      if (args.remove) {
        for (const time of times) {
          try {
            execFileSync("schtasks", ["/Delete", "/F", "/TN", taskName(time)], { stdio: "pipe" });
          } catch (_) {}
        }
        await saveApplySettings(store, user, { runner: "cloud" });
        log(`Removed the laptop schedule (${times.join(", ")}); the daily cloud run applies for you again.`);
      } else {
        const script = path.join(__dirname, "data", "apply-local.cmd");
        fs.mkdirSync(path.dirname(script), { recursive: true });
        fs.writeFileSync(script, batchFile({ repoDir: path.join(__dirname, ".."), nodePath: process.execPath, user }));
        for (const time of times) runPowerShell(taskCommand({ script, time }));
        await saveApplySettings(store, user, { runner: "laptop" });
        log(`Your laptop now applies every day at ${times.join(" and ")} (Task Scheduler: "${taskName(times[0])}"...). Log: agent/data/apply-local.log`);
        log("Runs on battery too, and catches up after sleep. You need to be signed in to Windows. The cloud run still finds and ranks jobs, and leaves applying to the laptop.");
      }
    }
    if (command === "migrate-owner") {
      // One time: copy your data on this laptop up to Turso.
      if (!process.env.SUPABASE_DB_URL && !process.env.TURSO_DATABASE_URL) throw new Error("Set SUPABASE_DB_URL in .env first.");
      const target = await openStore();
      // Your laptop's data was "me"; on the live site it's your account.
      summary.migrated = await copyOwnerData(localStore(db), target, LAPTOP_USER === "me" ? {} : { userKey: { from: "me", to: LAPTOP_USER } });
      target.close();
      log(`Copied to Turso: ${Object.entries(summary.migrated).map(([table, n]) => `${table} ${n}`).join(", ")}`);
    }
    if (command === "find") {
      if (!args.company) throw new Error('Pass --company="Name" (comma-separate several)');
      for (const name of String(args.company).split(",").map((value) => value.trim()).filter(Boolean)) {
        log(`${name}:`);
        await findCompanyBoards(db, name, { log });
      }
    }
    if (!["daily", "boards", "crawl", "rank", "why", "status", "serve", "find", "read-forms", "export-site", "migrate-owner", "apply", "refresh-users", "notify-users", "telegram-webhook", "check-db", "sources-report", "eval-ranking", "link-feeds", "schedule-apply"].includes(command)) {
      log(HELP);
      process.exitCode = 1;
    }
  } finally {
    finishRun(db, runId, summary);
    if (store?.remote) store.close();
    db.close();
  }
}

// A crawl touches thousands of third-party endpoints; make sure an unexpected
// async failure is logged with its stack instead of the process vanishing.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason?.stack || reason);
  process.exitCode = 1;
});
process.on("exit", (code) => {
  if (code) console.error(`Agent exited with code ${code}`);
});
// If the event loop empties while main() is still pending, some awaited promise
// can never settle. Say where instead of exiting silently with code 0.
let mainSettled = false;
process.on("beforeExit", () => {
  if (mainSettled) return;
  const stuck = boardsInFlight();
  console.error(`Agent stalled: work was still pending when Node ran out of events. Boards in flight: ${stuck.join(", ") || "none"}`);
  process.exitCode = 2;
});

main().finally(() => {
  mainSettled = true;
}).catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
