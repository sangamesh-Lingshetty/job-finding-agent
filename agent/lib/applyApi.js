"use strict";

// Your own API: today's list, Applied/Saved/Hidden, the Tracker, and
// Auto-apply (queue, apply profile, answer bank, outcomes). The same handler
// runs on your laptop (`run.js serve`) and on the live site behind your login
// (deploy/vercel/api/owner.js); both read and write the owner store
// (lib/store.js), so they always agree.
//
// What differs by machine:
//   crawlDb   the crawl database, on the laptop only: richer job lookups and
//             "posting was taken down" checks.
//   canFill   a real browser to fill forms in (Playwright + your Edge/Chrome),
//             on the laptop only. The live site fills through the Chrome
//             extension instead.

const fs = require("node:fs");
const path = require("node:path");
const alerts = require("./alerts");
const apps = require("./applications");
const queue = require("./queue");
const rankEval = require("./rankEval");
const { readJson } = require("./api");
const { cardJob, loadDigest, saveDigest } = require("./digest");
const { readFeedback, setFeedback, trackerRows } = require("./feedback");
const { reclassify, readQueuedForms } = require("./formReader");
const { OUT_DIR, profileSummary, stateFromDigest, toCard } = require("./report");
const { buildProfile } = require("./match");
const { contactFromResume, extractResumeText } = require("./resume");

// Your laptop's own user. On the live site every request carries the signed-in
// person's account id instead (deploy/vercel/api/owner.js).
const LAPTOP_USER = process.env.AGENT_USER_KEY || "me";

// The laptop writes digest.json on every rank; before the first save to the
// owner store, fall back to it.
function digestFile() {
  const file = path.join(OUT_DIR, "digest.json");
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  } catch (_) {
    return null;
  }
}

async function currentDigest(store, user = LAPTOP_USER) {
  return (await loadDigest(store, user)) || (user === LAPTOP_USER ? digestFile() : null);
}

// Queued jobs whose posting the crawler has since seen taken down.
async function closedJobIds(store, crawlDb, user) {
  if (!crawlDb) return null;
  const rows = await store.all("SELECT job_id FROM applications WHERE user_key = ? AND status IN ('queued', 'ready', 'needs_you', 'todo')", [user]);
  const get = crawlDb.prepare("SELECT status FROM jobs WHERE id = ?");
  return new Set(rows.filter((row) => get.get(row.job_id)?.status === "closed").map((row) => row.job_id));
}

async function planFromDigest(store, { crawlDb = null, digest = null, user = LAPTOP_USER } = {}) {
  const today = digest || (await currentDigest(store, user));
  if (!today) return { added: 0, note: "No list yet. The daily run makes one each morning." };
  return apps.planApplications(store, user, today.jobs || [], { closedJobIds: await closedJobIds(store, crawlDb, user) });
}

// What a Jobs-page mark needs to know about the job.
// pool: the job pool, or a function that loads it (only called if needed).
async function jobDetails(store, crawlDb, pool, jobId, user) {
  const row = crawlDb?.prepare("SELECT company, title, url, ats, workplace_type, location FROM jobs WHERE id = ?").get(jobId);
  if (row) return { company: row.company, title: row.title, url: row.url, ats: row.ats, mode: row.workplace_type, location: row.location };
  const fromList = cardJob(await currentDigest(store, user), jobId);
  if (fromList) return fromList;
  const loaded = typeof pool === "function" ? pool() : pool;
  const pooled = loaded?.getRow(jobId);
  return pooled ? { company: pooled.company, title: pooled.title, url: pooled.url, ats: pooled.ats, mode: pooled.workplace_type, location: pooled.location } : null;
}

// A person's own matched jobs, from their resume answers: the same engine as
// Find jobs. Saved as their daily list (refreshed every morning by
// `run.js refresh-users`), and their auto-apply queue is planned from it.
async function refreshUserMatches(store, user, pool, answers, { now = Date.now() } = {}) {
  const profile = buildProfile(answers || {});
  const { matches, summary } = pool.match(profile, { now });
  const marks = await readFeedback(store, user);
  // Jobs you hid or applied to never come back.
  const shown = matches.filter((item) => !["hidden", "applied"].includes(marks[item.job.id]));
  const digest = { generatedAt: new Date(now).toISOString(), summary, stats: null, profile: profileSummary(profile), jobs: shown.map((item) => toCard(item, now)) };
  await saveDigest(store, user, digest);
  await apps.setSetting(store, user, "searchAnswers", answers);
  const plan = await planFromDigest(store, { digest, user });
  return { jobs: digest.jobs.length, plan };
}

// Everything the app shows you: today's list, your marks, the Tracker.
async function ownerState(store, user = LAPTOP_USER) {
  const [digest, feedback, tracker] = await Promise.all([currentDigest(store, user), readFeedback(store, user), trackerRows(store, user)]);
  return stateFromDigest(digest, { feedback, tracker });
}

// Ask GitHub to run the apply worker (.github/workflows/apply.yml). Needs, in
// Vercel: GITHUB_DISPATCH_TOKEN (a fine-grained token for this repo with
// Actions: read and write) and GITHUB_REPOSITORY ("owner/repo").
async function dispatchApplyRun(user) {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) throw Object.assign(new Error("Apply now isn't connected yet: add GITHUB_DISPATCH_TOKEN and GITHUB_REPOSITORY in Vercel."), { status: 503 });
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/apply.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || "main", inputs: { user } }),
  });
  if (res.status !== 204) throw Object.assign(new Error(`GitHub didn't start the run (${res.status}). Check the token's Actions permission.`), { status: 502 });
}

async function applyState(store, filler, worker, user) {
  // Picks up anything marked Applied on the Jobs page since the last look.
  await apps.syncAppliedFromFeedback(store, user);
  // Independent reads go out together: one round trip's wait, not twelve.
  const [resume, requestedAt, lastRun, progress, proofs, profile, completeness, settings, applications, answers, jobQueue] = await Promise.all([
    apps.resumeInfo(store, user),
    apps.getSetting(store, user, "applyRunRequestedAt", null),
    apps.getSetting(store, user, "lastApplyRun", null),
    apps.getSetting(store, user, "applyProgress", null),
    apps.proofIds(store, user),
    apps.getApplyProfile(store, user),
    apps.profileCompleteness(store, user),
    apps.getApplySettings(store, user),
    apps.listApplications(store, user),
    apps.listAnswers(store, user),
    queue.userQueue(store, user),
  ]);
  const asked = requestedAt ? Date.parse(requestedAt) : 0;
  const pending = Boolean(asked && (!lastRun || lastRun.finishedAt < requestedAt) && Date.now() - asked < 30 * 60000);
  // The worker writes a heartbeat as it goes; if it stops for 10 minutes it has died.
  const alive = Boolean(progress && progress.startedAt >= requestedAt && Date.now() - Date.parse(progress.updatedAt) < 10 * 60000);
  const started = Boolean(progress && progress.startedAt >= (requestedAt || ""));
  const running = Boolean(worker?.running) || (pending && (!started || alive));
  return {
    // The apply worker: last result, and whether a run is on its way.
    applyRun: {
      last: lastRun,
      running,
      requestedAt,
      where: filler ? "laptop" : "github",
      // Live: which company, how many done. Only while the run is going.
      progress: running && started ? { total: progress.total, done: progress.done, current: progress.current } : null,
      // Asked 4+ minutes ago and GitHub still hasn't started it.
      stalled: running && !started && !worker?.running && Date.now() - asked > 4 * 60000,
    },
    proofs: [...proofs],
    fill: filler ? filler.status() : null,
    canFill: Boolean(filler),
    fields: apps.PROFILE_FIELDS,
    profile,
    resume: resume ? { name: resume.name, bytes: resume.bytes, at: resume.at } : null,
    completeness,
    settings,
    supportedAts: apps.AUTO_APPLY_ATS,
    applications,
    answers,
    queue: jobQueue,
  };
}

function createOwnerApi(store, { log = console.log, crawlDb = null, pool: givenPool = null, poolLoader = null, canFill = false } = {}) {
  // Matching for "save as my daily list": the live site's exported jobs, or the
  // laptop's crawl database.
  let pool = givenPool;
  const matchPool = () => {
    if (!pool && poolLoader) pool = poolLoader();
    if (!pool && crawlDb) pool = new (require("./match").JobPool)(crawlDb);
    if (!pool) throw Object.assign(new Error("Matching isn't available here."), { status: 503 });
    return pool;
  };
  // Playwright only loads where a browser can actually open.
  const filler = canFill ? require("./filler").createFillManager(store, LAPTOP_USER, { log }) : null;
  // On the laptop, Apply now runs the worker right here.
  const worker = { running: false };
  const st = (user) => applyState(store, filler, worker, user);
  const needFiller = () => {
    if (!filler) throw Object.assign(new Error("Opening forms in a visible window works on your laptop. Here, press Apply now."), { status: 400 });
    return filler;
  };

  const routes = {
    "GET /api/owner/state": async (req, user) => ownerState(store, user),
    "GET /api/tracker": async (req, user) => ({ feedback: await readFeedback(store, user), tracker: await trackerRows(store, user) }),
    "POST /api/feedback": async (req, user) => {
      const body = await readJson(req, 10 * 1024);
      const id = String(body.id || "");
      const action = String(body.action || "");
      if (!id) throw Object.assign(new Error("Missing job id"), { status: 400 });
      await setFeedback(store, user, id, action, action ? await jobDetails(store, crawlDb, () => { try { return matchPool(); } catch (_) { return null; } }, id, user) : null);
      // Applied here counts in Auto-apply too (and leaves its queue).
      await apps.syncAppliedFromFeedback(store, user);
      return { ok: true };
    },

    // Your resume answers from Find jobs become your daily list and auto-apply queue.
    "POST /api/me/search": async (req, user) => {
      const body = await readJson(req, 64 * 1024);
      const result = await refreshUserMatches(store, user, matchPool(), body.answers || {});
      return { ...result, state: await ownerState(store, user) };
    },

    // Rate your matches: "fits" or "not for me", to measure which ranking is
    // better (lib/rankEval.js). Jobs come from both rankers' top 20, shuffled.
    "GET /api/rate": async (req, user) => {
      const answers = await apps.getSetting(store, user, "searchAnswers", null);
      if (!answers) throw Object.assign(new Error("Find jobs with your resume first; then you can rate your matches."), { status: 400 });
      const profile = buildProfile(answers);
      const items = matchPool().match(profile, { limit: 400 }).matches;
      const labels = await rankEval.labelsFor(store, user);
      const pool = rankEval.ratingPool(items, profile, labels, { user });
      return { jobs: pool.items.map((item) => toCard(item, Date.now())), pooled: pool.pooled, judged: pool.judged, labels: labels.size };
    },
    "POST /api/rate": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      const label = body.label === null ? null : body.label === 1 || body.label === true ? 1 : 0;
      await rankEval.saveLabel(store, user, String(body.id || ""), label);
      return { ok: true };
    },

    "GET /api/apply": async (req, user) => st(user),
    "POST /api/apply/plan": async (req, user) => ({ plan: await planFromDigest(store, { crawlDb, user }), ...(await st(user)) }),
    "POST /api/apply/profile": async (req, user) => {
      const body = await readJson(req, 32 * 1024);
      await apps.saveApplyProfile(store, user, body.profile || {});
      await reclassify(store, user);
      return st(user);
    },
    // Saves the file to attach, and suggests profile facts read from it for
    // the fields you haven't filled yet. Suggestions are not saved.
    "POST /api/apply/resume": async (req, user) => {
      const body = await readJson(req, 8 * 1024 * 1024);
      const filename = String(body.filename || "resume.pdf");
      const buffer = Buffer.from(String(body.data || "").replace(/^data:[^,]*,/, ""), "base64");
      await apps.saveResumeFile(store, user, filename, buffer);
      await reclassify(store, user);
      let suggestions = {};
      try {
        const current = await apps.getApplyProfile(store, user);
        const found = contactFromResume(await extractResumeText(buffer, filename));
        suggestions = Object.fromEntries(Object.entries(found).filter(([key]) => !current[key]));
      } catch (_) {
        // The file is still saved for attaching; suggestions are a bonus.
      }
      return { ...(await st(user)), suggestions };
    },
    // Fill a form in a visible browser window and wait for your Submit (laptop).
    "GET /api/apply/fill": async (req, user) => ({ fill: filler ? filler.status() : null }),
    "POST /api/apply/fill": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      await needFiller().start(Number(body.id));
      return st(user);
    },
    "POST /api/apply/fill/start": async (req, user) => {
      await needFiller().startContinuous();
      return st(user);
    },
    "POST /api/apply/fill/stop": async (req, user) => {
      needFiller().stop();
      return st(user);
    },
    // Read queued forms (read-only, never submits). Greenhouse forms are read
    // through their public API anywhere; the rest need a browser.
    "POST /api/apply/read": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      const result = await readQueuedForms(store, user, { limit: Math.min(12, Number(body.limit) || 12), includeRead: Boolean(body.reread), log: () => {}, browser: Boolean(filler) });
      return { read: result, ...(await st(user)) };
    },
    // The kill switch: pause everything for this person (the morning run too).
    "POST /api/apply/pause": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      await queue.setPaused(store, user, Boolean(body.paused));
      return st(user);
    },
    // A job that gave up after its last attempt, put back by the person.
    "POST /api/apply/retry": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      if (!(await queue.requeueDead(store, user, Number(body.id)))) throw Object.assign(new Error("That one can't be retried."), { status: 404 });
      return st(user);
    },
    // Auto-submit on/off, the daily limit, and the minimum match score.
    "POST /api/apply/settings": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      const before = await apps.getApplySettings(store, user);
      const after = await apps.saveApplySettings(store, user, body);
      // A lower bar takes effect now: today's matches that newly qualify join the queue.
      if (after.minScore < before.minScore) await planFromDigest(store, { crawlDb, user }).catch(() => {});
      return st(user);
    },
    // Morning alerts (email / Telegram): see lib/alerts.js.
    "GET /api/alerts": async (req, user) => alerts.alertsState(store, user),
    "POST /api/alerts/settings": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      await alerts.saveAlerts(store, user, body);
      return alerts.alertsState(store, user);
    },
    // A one-time code in a link that opens the bot; the bot's webhook finishes it.
    "POST /api/alerts/link": async (req, user) => {
      const name = await alerts.botUsername().catch(() => null);
      if (!name) throw Object.assign(new Error("Telegram isn't set up on the server yet."), { status: 503 });
      const code = await alerts.startTelegramLink(store, user);
      return { url: `https://t.me/${name}?start=${code}`, minutes: 15 };
    },
    "POST /api/alerts/unlink": async (req, user) => {
      await alerts.saveAlerts(store, user, { unlinkTelegram: true });
      return alerts.alertsState(store, user);
    },
    "POST /api/alerts/test": async (req, user) => {
      const result = await alerts.sendTest(store, user);
      if (!Object.keys(result).length) throw Object.assign(new Error("Turn on email or Telegram first."), { status: 400 });
      return { result, state: await alerts.alertsState(store, user) };
    },

    // Apply now: work through the queue. Laptop: here, in a headless browser.
    // Live site: GitHub Actions runs it (about 1-5 minutes).
    "POST /api/apply/run": async (req, user) => {
      if (filler) {
        if (worker.running) throw Object.assign(new Error("A run is already going."), { status: 409 });
        worker.running = true;
        await apps.setSetting(store, user, "applyRunRequestedAt", new Date().toISOString());
        require("./applyWorker")
          .runApplyWorker(store, user, { log })
          .catch((error) => log(`Apply run failed: ${error.message}`))
          .finally(() => {
            worker.running = false;
          });
      } else {
        await dispatchApplyRun(user);
        await apps.setSetting(store, user, "applyRunRequestedAt", new Date().toISOString());
      }
      return st(user);
    },
    // The confirmation page each application landed on.
    "GET /api/apply/proof": async (req, user) => {
      const id = Number(new URL(req.url, "http://local").searchParams.get("id"));
      const proof = id ? await apps.proofData(store, user, id) : null;
      if (!proof) throw Object.assign(new Error("No screenshot for this application"), { status: 404 });
      return { binary: proof };
    },
    "POST /api/apply/status": async (req, user) => {
      const body = await readJson(req, 8 * 1024);
      await apps.setApplicationStatus(store, user, Number(body.id), String(body.status || ""));
      return st(user);
    },
    // What happened after you applied: interview, offer, rejected, no response.
    "POST /api/apply/outcome": async (req, user) => {
      const body = await readJson(req, 4 * 1024);
      await apps.setOutcome(store, user, Number(body.id), body.outcome === undefined ? null : String(body.outcome));
      return st(user);
    },
    "POST /api/apply/events": async (req, user) => {
      const body = await readJson(req, 8 * 1024);
      return { events: await apps.applicationEvents(store, user, Number(body.id)) };
    },
    "POST /api/apply/answer": async (req, user) => {
      const body = await readJson(req, 16 * 1024);
      if (body.delete) await apps.deleteAnswer(store, user, String(body.question || ""));
      else await apps.saveAnswer(store, user, String(body.question || ""), String(body.answer || ""));
      await reclassify(store, user);
      return st(user);
    },
  };

  // user: whose data this request reads and writes (the laptop's owner by default).
  return async function handle(req, res, user = LAPTOP_USER) {
    const route = routes[`${req.method} ${req.url.split("?")[0]}`];
    if (!route) return false;
    const send = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    };
    try {
      const result = await route(req, user);
      if (result?.binary) {
        res.writeHead(200, { "Content-Type": result.binary.mime, "Cache-Control": "private, max-age=86400" });
        res.end(result.binary.data);
        return true;
      }
      send(200, result);
    } catch (error) {
      // Errors raised on purpose carry a status and a message meant for you
      // (even 503 "not connected yet"); anything else is a bug: logged, hidden.
      const status = error.status || 500;
      if (!error.status) log(`Owner API failed: ${error.stack || error.message}`);
      send(status, { error: error.status ? error.message : "Something went wrong. Please try again." });
    }
    return true;
  };
}

module.exports = { LAPTOP_USER, createOwnerApi, currentDigest, ownerState, planFromDigest, refreshUserMatches, saveDigest };
