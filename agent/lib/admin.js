"use strict";

// What the operator (ADMIN_EMAILS) sees: is the product healthy? Totals and
// timestamps only. It never returns another person's email, resume, answers or
// the jobs they applied to; failure reasons come without company or account.

const apps = require("./applications");
const queue = require("./queue");

const SYSTEM = "_system"; // not a person: where the daily run leaves its notes
const STALE_HOURS = 36;

// Each step of the daily run notes when it ran and what it did.
async function recordRun(store, step, result) {
  await apps.setSetting(store, SYSTEM, `run:${step}`, { at: new Date().toISOString(), ...result });
}

async function adminOverview(store, { now = Date.now() } = {}) {
  const n = async (sql, args = []) => Number((await store.get(sql, args))?.n || 0);
  const people = "user_key <> '" + SYSTEM + "'";
  const lists = await store.all(`SELECT generated_at FROM owner_digest WHERE ${people}`);
  const newest = lists.map((row) => row.generated_at).sort().pop() || null;
  const stale = lists.filter((row) => now - Date.parse(row.generated_at) > STALE_HOURS * 3600000).length;
  const day = new Date(now - 86400000).toISOString();

  const byStatus = {};
  for (const row of await store.all(`SELECT status, COUNT(*) AS n FROM applications WHERE ${people} GROUP BY status`)) byStatus[row.status] = Number(row.n);

  // Each person's last apply run, summed (what the worker recorded, no details).
  let runs = 0;
  let applied = 0;
  let failed = 0;
  let neverRan = 0;
  const settings = await store.all("SELECT user_key, value_json FROM user_settings WHERE key = 'lastApplyRun'");
  for (const row of settings) {
    try {
      const run = JSON.parse(row.value_json);
      if (run.finishedAt && now - Date.parse(run.finishedAt) < 86400000) {
        runs += 1;
        applied += run.applied || 0;
        failed += run.failed || 0;
      }
    } catch (_) {
      neverRan += 1;
    }
  }

  const steps = {};
  for (const row of await store.all("SELECT key, value_json FROM user_settings WHERE user_key = ? AND key LIKE 'run:%'", [SYSTEM])) {
    try {
      steps[row.key.slice(4)] = JSON.parse(row.value_json);
    } catch (_) {
      // Skipped.
    }
  }

  const failures = (await store.all(
    `SELECT ats, reason, updated_at FROM applications WHERE ${people} AND status = 'failed' ORDER BY updated_at DESC LIMIT 8`,
  )).map((row) => ({ ats: row.ats, reason: String(row.reason || "").slice(0, 140), at: row.updated_at }));

  return {
    generatedAt: new Date(now).toISOString(),
    accounts: await n(`SELECT COUNT(DISTINCT user_key) AS n FROM user_settings WHERE ${people}`),
    withResume: await n(`SELECT COUNT(DISTINCT user_key) AS n FROM owner_files WHERE ${people}`),
    lists: { count: lists.length, newest, stale },
    autoSubmitOn: (await store.all("SELECT value_json FROM user_settings WHERE key = 'applySettings'")).filter((row) => /"autoSubmit":true/.test(row.value_json)).length,
    applications: byStatus,
    appliedToday: await n(`SELECT COUNT(*) AS n FROM applications WHERE ${people} AND status = 'applied' AND applied_at >= ?`, [day]),
    applyRuns24h: { runs, applied, failed, neverRan },
    steps,
    failures,
    queue: await queue.queueStats(store, { now }),
  };
}

module.exports = { SYSTEM, adminOverview, recordRun };
