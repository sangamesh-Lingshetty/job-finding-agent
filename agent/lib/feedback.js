"use strict";

// Applied / Saved / Hidden on the Jobs page, per user, kept in the owner store
// (lib/store.js, table "marks") with the job's details, so the Tracker and the
// live site never need the crawl database to show them.

const FEEDBACK_ACTIONS = ["applied", "hidden", "saved"];

async function readFeedback(store, userKey) {
  return Object.fromEntries((await store.all("SELECT job_id, action FROM marks WHERE user_key = ?", [userKey])).map((row) => [row.job_id, row.action]));
}

// job: { company, title, url, ats, mode, location } looked up by the caller
// (crawl database on the laptop, today's list on the live site). action ""
// clears the mark.
async function setFeedback(store, userKey, jobId, action, job = null) {
  if (!action) {
    await store.run("DELETE FROM marks WHERE user_key = ? AND job_id = ?", [userKey, jobId]);
    return;
  }
  if (!FEEDBACK_ACTIONS.includes(action)) throw Object.assign(new Error(`Unknown feedback action "${action}"`), { status: 400 });
  const at = new Date().toISOString();
  if (!job) {
    // Changing an existing mark (Saved -> Applied) needs no lookup.
    const updated = await store.run("UPDATE marks SET action = ?, at = ? WHERE user_key = ? AND job_id = ?", [action, at, userKey, jobId]);
    if (!updated.changes) throw Object.assign(new Error("Unknown job"), { status: 404 });
    return;
  }
  await store.run(
    `INSERT INTO marks (user_key, job_id, action, company, title, at, url, ats, mode, location) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_key, job_id) DO UPDATE SET action = excluded.action, at = excluded.at,
       url = COALESCE(excluded.url, marks.url), ats = COALESCE(excluded.ats, marks.ats),
       mode = COALESCE(excluded.mode, marks.mode), location = COALESCE(excluded.location, marks.location)`,
    [userKey, jobId, action, job.company, job.title, at, job.url, job.ats, job.mode, job.location],
  );
}

// Everything you marked, newest first: the Tracker page.
async function trackerRows(store, userKey) {
  const rows = await store.all("SELECT job_id AS id, action, company, title, at, url, location FROM marks WHERE user_key = ? ORDER BY at DESC", [userKey]);
  return rows.map((row) => ({ ...row, url: /^https?:\/\//i.test(String(row.url || "")) ? row.url : "" }));
}

// Old marks were saved with only company + title; copy the rest from the crawl
// database once, while it's at hand (laptop / GitHub Actions).
async function backfillFeedbackDetails(store, crawlDb) {
  const missing = await store.all("SELECT user_key, job_id FROM marks WHERE url IS NULL");
  const get = crawlDb.prepare("SELECT url, ats, workplace_type, location FROM jobs WHERE id = ?");
  let filled = 0;
  for (const { user_key: userKey, job_id: jobId } of missing) {
    const job = get.get(jobId);
    if (!job) continue;
    await store.run("UPDATE marks SET url = ?, ats = ?, mode = ?, location = ? WHERE user_key = ? AND job_id = ?", [job.url, job.ats, job.workplace_type, job.location, userKey, jobId]);
    filled += 1;
  }
  return filled;
}

module.exports = { FEEDBACK_ACTIONS, backfillFeedbackDetails, readFeedback, setFeedback, trackerRows };
