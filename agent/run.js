#!/usr/bin/env node
"use strict";

require("dotenv").config({ path: require("node:path").join(__dirname, "..", ".env"), quiet: true });

const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const zlib = require("node:zlib");
const { finishRun, openDb, readFeedback, setFeedback, startRun } = require("./lib/db");
const { importBoards } = require("./lib/boards");
const { boardsInFlight, checkLiveness, crawlBoards, hydrateJobs } = require("./lib/crawl");
const { loadProfile } = require("./lib/profile");
const { dedupeEvaluations, evaluateJob, hiddenByCompany } = require("./lib/rank");
const { verifyJobs } = require("./lib/llm");
const { findCompanyBoards } = require("./lib/finder");
const { createGuestApi } = require("./lib/api");
const { createApplyApi, planFromDigest } = require("./lib/applyApi");
const { readQueuedForms } = require("./lib/formReader");
const { OUT_DIR, buildAppState, renderHtml, renderPublicPage, sendTelegram, writeDigest } = require("./lib/report");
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

Options:
  --limit=N        Boards per crawl (default 3000)
  --concurrency=N  Parallel board fetches (default 24)
  --ats=a,b        Only crawl these ATS types (greenhouse,lever,ashby,...)
  --profile=PATH   Use a different profile JSON
  --no-ai          Skip the AI check this run
  --no-telegram    Skip Telegram this run
  --no-live-check  Skip re-opening apply links before showing jobs
`;

// Jobs whose board has not been seen recently may have closed; don't show them.
const OPEN_JOB_MAX_UNSEEN_DAYS = 3;

function loadOpenJobs(db) {
  const cutoff = new Date(Date.now() - OPEN_JOB_MAX_UNSEEN_DAYS * 86400000).toISOString();
  return db.prepare("SELECT * FROM jobs WHERE status = 'open' AND last_seen >= ?").all(cutoff);
}

// Gates that a fetched description cannot change; everything else is worth re-checking.
const FINAL_STAGES = new Set(["title", "company", "role", "seniority", "language", "platform", "freshness"]);

async function rank(db, profile, args, log) {
  const now = Date.now();
  const context = { hiddenByCompany: hiddenByCompany(db) };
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

  let shortlisted = evaluations.filter((item) => item.ok).sort((a, b) => b.score - a.score);
  if (!args["no-ai"]) {
    const ai = await verifyJobs(db, shortlisted, profile, { log });
    if (ai.skipped) log(`AI check skipped: ${ai.skipped}`);
    else if (ai.checked) {
      rows = loadOpenJobs(db);
      evaluations = rows.map((row) => evaluateJob(row, profile, now, context));
      shortlisted = evaluations.filter((item) => item.ok).sort((a, b) => b.score - a.score);
    }
  }

  const rejectedByStage = {};
  for (const item of evaluations) {
    if (!item.ok) rejectedByStage[item.stage] = (rejectedByStage[item.stage] || 0) + 1;
  }
  // Jobs you hid or applied to never come back; saved ones stay regardless of score.
  const feedback = readFeedback(db);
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
  const { htmlPath } = writeDigest({ evaluations: matches, summary, profile, feedback, db, now });

  log(`\n${matches.length} matches (of ${rows.length} open India/remote jobs; ${shortlisted.length} passed your filters).`);
  for (const item of matches.slice(0, 15)) {
    log(`  ${String(item.score).padStart(3)}  ${item.mode.padEnd(6)}  ${item.job.title} · ${item.job.company}`);
  }
  log(`\nDigest: ${htmlPath}`);
  // Refresh the auto-apply queue from today's matches (database only; nothing is submitted).
  const plan = planFromDigest(db);
  if (plan.added || plan.closed) {
    log(`Auto-apply queue: +${plan.auto || 0} to auto-apply, +${plan.manual || 0} to apply yourself, ${plan.skippedCompany || 0} skipped (same company), ${plan.closed || 0} closed`);
  }

  if (!args["no-telegram"]) {
    const telegram = await sendTelegram(db, matches, profile, { log }).catch((error) => ({ skipped: error.message }));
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
function serve(db, profile, options, log) {
  const { port, host, publicMode, trustProxy } = options;
  if (!isLoopback(host) && !publicMode) {
    throw new Error(`Refusing to serve your private data on ${host}. Use --public (or AGENT_PUBLIC=1) for a public deployment.`);
  }
  const digestPath = path.join(OUT_DIR, "digest.json");
  const guestApi = createGuestApi(db, { log, trustProxy });
  const applyApi = publicMode ? null : createApplyApi(db, { log });
  const readDigest = () => {
    try {
      return fs.existsSync(digestPath) ? JSON.parse(fs.readFileSync(digestPath, "utf8")) : null;
    } catch (_) {
      return null;
    }
  };
  const server = http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const pathname = new URL(req.url, "http://local").pathname;
    if (await guestApi(req, res)) return undefined;
    if (applyApi && (await applyApi(req, res))) return undefined;
    const send = (status, type, body) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(body);
    };
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const digest = readDigest();
      if (publicMode) {
        return send(200, "text/html; charset=utf-8", renderPublicPage({ db, openJobs: digest?.summary?.openJobs || 0, generatedAt: digest?.generatedAt || null }));
      }
      const state = buildAppState({
        cards: digest?.jobs || [],
        summary: digest?.summary || {},
        profile,
        generatedAt: digest?.generatedAt || null,
        feedback: readFeedback(db),
        db,
      });
      state.mode = "private";
      return send(200, "text/html; charset=utf-8", renderHtml(state));
    }
    if (req.method === "GET" && pathname === "/healthz") return send(200, "application/json", '{"ok":true}');
    if (publicMode) return send(404, "text/plain", "Not found");
    // Lets the Tracker page refresh after Save/Applied without a full reload.
    if (req.method === "GET" && pathname === "/api/tracker") {
      const state = buildAppState({ cards: [], summary: {}, profile, generatedAt: null, feedback: readFeedback(db), db });
      return send(200, "application/json", JSON.stringify({ feedback: state.feedback, tracker: state.tracker }));
    }
    if (req.method === "POST" && pathname === "/api/feedback") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 10000) req.destroy();
      });
      req.on("end", () => {
        try {
          const { id, action } = JSON.parse(body || "{}");
          setFeedback(db, String(id || ""), String(action || ""));
          send(200, "application/json", '{"ok":true}');
        } catch (error) {
          send(400, "application/json", JSON.stringify({ error: error.message }));
        }
      });
      return undefined;
    }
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

function exportSite(db, outDir, log) {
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
  try {
    const profile = ["boards", "crawl", "status", "find", "read-forms", "export-site"].includes(command) ? null : loadProfile(args.profile && path.resolve(args.profile));
    if (profile) log(`Profile: ${profile.sourcePath}`);

    if (command === "boards" || (command === "daily" && !db.prepare("SELECT 1 FROM boards LIMIT 1").get())) {
      log("Importing company boards...");
      summary.boards = await importBoards(db, { log });
      log(`Registry: ${summary.boards.totalBoards} boards ${JSON.stringify(summary.boards.byAts)}`);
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
        log,
      });
    }
    if (command === "rank" || command === "daily") summary.rank = await rank(db, profile, args, log);
    if (command === "why") {
      if (!args.q) throw new Error('Pass --q="company or title"');
      why(db, profile, String(args.q), log);
    }
    if (command === "status") status(db, log);
    if (command === "read-forms") {
      log("Reading application forms (read-only, nothing is submitted)...");
      summary.forms = await readQueuedForms(db, "me", { limit: Number(args.limit || 12), includeRead: Boolean(args.reread), log });
      log(`Forms read: ${summary.forms.read}, failed: ${summary.forms.failed}, closed: ${summary.forms.closed}; ready: ${summary.forms.ready}/${summary.forms.checked}`);
    }
    if (command === "serve") {
      const publicMode = Boolean(args.public) || process.env.AGENT_PUBLIC === "1";
      await serve(db, profile, {
        port: Number(args.port || process.env.PORT || 4321),
        host: String(args.host || process.env.AGENT_HOST || (publicMode ? "0.0.0.0" : "127.0.0.1")),
        publicMode,
        trustProxy: Boolean(args["trust-proxy"]) || process.env.AGENT_TRUST_PROXY === "1",
      }, log);
    }
    if (command === "export-site") summary.site = exportSite(db, String(args.out || "site"), log);
    if (command === "find") {
      if (!args.company) throw new Error('Pass --company="Name" (comma-separate several)');
      for (const name of String(args.company).split(",").map((value) => value.trim()).filter(Boolean)) {
        log(`${name}:`);
        await findCompanyBoards(db, name, { log });
      }
    }
    if (!["daily", "boards", "crawl", "rank", "why", "status", "serve", "find", "read-forms", "export-site"].includes(command)) {
      log(HELP);
      process.exitCode = 1;
    }
  } finally {
    finishRun(db, runId, summary);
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
