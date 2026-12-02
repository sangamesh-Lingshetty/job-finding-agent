"use strict";

// Starts the daily run on time. GitHub's own schedule fires hours late (in
// November 2026 every scheduled run started between 13:00 and 23:40 IST instead
// of 07:17), so Vercel's cron calls this at 06:30 IST and it asks GitHub to run
// daily.yml right away. The late scheduled run then sees today's run and skips.
//
// Who may call it:
//   CRON_SECRET set in Vercel  -> only a request carrying it (Vercel sends it).
//   not set                    -> Vercel's scheduler (user agent "vercel-cron").
// Either way it starts at most one run a day (it asks GitHub first), so the
// worst a stranger can do is start today's run a little early.
//
// A "day" starts at 05:00 IST, the same rule as the gate in daily.yml. A plain
// "not within 12 hours" cost a whole day: on 1 Dec 2026 GitHub's backup fired at
// 23:38 IST, and the next morning's 06:30 start saw it and did nothing.
//
//   GITHUB_DISPATCH_TOKEN, GITHUB_REPOSITORY   same ones Apply now uses

const crypto = require("node:crypto");

const DAY_MS = 24 * 3600000;
// 05:00 IST is 23:30 UTC the evening before.
const DAY_SHIFT_MS = 30 * 60000;
// A run still going after this long is stuck (the job itself stops at 200 minutes).
const STILL_GOING_MS = 6 * 3600000;

const dayStart = (now) => Math.floor((now + DAY_SHIFT_MS) / DAY_MS) * DAY_MS - DAY_SHIFT_MS;

function sameSecret(header) {
  const want = `Bearer ${process.env.CRON_SECRET || ""}`;
  const a = Buffer.from(String(header || ""));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function authorised(req) {
  if (process.env.CRON_SECRET) return sameSecret(req.headers.authorization);
  return /^vercel-cron\//i.test(String(req.headers["user-agent"] || ""));
}

// A daily run that is going right now, or that succeeded since today began.
async function recentRun(repo, headers, fetchImpl, now) {
  const result = await fetchImpl(`https://api.github.com/repos/${repo}/actions/workflows/daily.yml/runs?per_page=10`, { headers });
  if (!result.ok) throw Object.assign(new Error(`GitHub answered ${result.status} listing runs`), { status: result.status });
  const { workflow_runs: runs = [] } = await result.json();
  return runs.find((run) => {
    const started = Date.parse(run.created_at);
    if (run.status !== "completed") return now - started < STILL_GOING_MS;
    return run.conclusion === "success" && started >= dayStart(now);
  }) || null;
}

function createCron({ fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function cron(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const reply = (status, text) => {
      res.statusCode = status;
      res.end(text);
    };
    if (!authorised(req)) return reply(403, "Forbidden");
    const token = process.env.GITHUB_DISPATCH_TOKEN;
    const repo = process.env.GITHUB_REPOSITORY;
    if (!token || !repo) return reply(503, "GITHUB_DISPATCH_TOKEN and GITHUB_REPOSITORY are not set");
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", "User-Agent": "nextoffer-cron" };
    try {
      const earlier = await recentRun(repo, headers, fetchImpl, now());
      if (earlier) return reply(200, `Today's run already started at ${earlier.created_at}`);
      const result = await fetchImpl(`https://api.github.com/repos/${repo}/actions/workflows/daily.yml/dispatches`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || "main", inputs: { notify: "true", deploy: "true" } }),
      });
      if (result.status !== 204) return reply(502, `GitHub refused (${result.status}). Check the token's Actions permission.`);
      return reply(200, "Daily run started");
    } catch (error) {
      console.error(error);
      return reply(502, "Could not reach GitHub");
    }
  };
}

module.exports = createCron();
module.exports.createCron = createCron;
