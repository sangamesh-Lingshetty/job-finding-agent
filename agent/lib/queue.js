"use strict";

// The apply queue: a Postgres-backed work queue (table apply_jobs), so any number
// of workers can share the work safely.
//
//   enqueue   put an application on the queue. Idempotent: an application has at
//             most one active job; asking again returns it. Keys are
//             "apply:<application id>:g<generation>", unique in the table, so two
//             enqueuers racing for the same application cannot both insert.
//   claim     take the next due job. On Postgres this is SELECT ... FOR UPDATE
//             SKIP LOCKED, so two workers never get the same row and never wait
//             for each other. The claim is a lease (locked_until): a worker that
//             dies loses the job after LEASE_MS and someone else re-claims it.
//   complete / fail
//             finish with the claim. They only act if you still hold the lease
//             (locked_by), so a slow worker whose job was re-claimed cannot
//             overwrite the newer result (fencing).
//   retry     a transient failure goes back to pending with exponential backoff
//             and jitter; after max_attempts it becomes "dead" (the dead-letter
//             queue) and stays there until a person requeues it.
//   limits    a per-user kill switch (applyPaused) and a cap on concurrent jobs
//             per site host. On Postgres the host cap is exact under concurrency:
//             each claim try-locks that host (pg_try_advisory_xact_lock), and a
//             worker that can't get the lock skips to the next job instead of waiting.
//
// SQLite/libSQL (the laptop and tests) take the same code path without the row
// locks: there, transactions already run one at a time.

const apps = require("./applications");

const LEASE_MS = 10 * 60000;
const BACKOFF_BASE_MS = 60000;
const BACKOFF_CAP_MS = 60 * 60000;
const MAX_ATTEMPTS = 3;
const DEFAULT_HOST_LIMIT = 2;
// Hosts that want a gentler touch than the default.
const HOST_LIMITS = { "myworkdayjobs.com": 1 };

const iso = (ms) => new Date(ms).toISOString();

function hostOf(url) {
  try {
    return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, "") || "unknown";
  } catch (_) {
    return "unknown";
  }
}

function defaultHostLimit(host) {
  const known = Object.keys(HOST_LIMITS).find((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  return known ? HOST_LIMITS[known] : DEFAULT_HOST_LIMIT;
}

// Equal jitter: half the delay is fixed, half random, so a burst of failures
// doesn't come back all at once. 1 min, 2 min, 4 min ... capped at an hour.
function backoffMs(attempts, random = Math.random) {
  const exp = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1));
  return Math.round(exp / 2 + random() * (exp / 2));
}

async function enqueue(store, { application, user, now = Date.now(), maxAttempts = MAX_ATTEMPTS }) {
  const latest = await store.get("SELECT * FROM apply_jobs WHERE application_id = ? ORDER BY id DESC LIMIT 1", [application.id]);
  if (latest && (latest.status === "pending" || latest.status === "running")) return { job: latest, created: false };
  const generation = Number((await store.get("SELECT COUNT(*) AS n FROM apply_jobs WHERE application_id = ?", [application.id])).n) + 1;
  const key = `apply:${application.id}:g${generation}`;
  const stamp = iso(now);
  const inserted = await store.run(
    `INSERT INTO apply_jobs (user_key, application_id, idempotency_key, host, status, priority, max_attempts, run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [user, application.id, key, hostOf(application.url), Number(application.score) || 0, maxAttempts, stamp, stamp, stamp],
  );
  const job = await store.get("SELECT * FROM apply_jobs WHERE idempotency_key = ?", [key]);
  return { job, created: inserted.changes > 0 };
}

async function claim(store, { workerId, now = Date.now(), leaseMs = LEASE_MS, userKey = null, hostLimit = defaultHostLimit } = {}) {
  const stamp = iso(now);
  const postgres = store.dialect === "postgres";
  return store.transaction(async (tx) => {
    const where = [
      "((status = 'pending' AND run_at <= ?) OR (status = 'running' AND locked_until < ?))",
      "user_key NOT IN (SELECT user_key FROM user_settings WHERE key = 'applyPaused' AND value_json = 'true')",
    ];
    const args = [stamp, stamp];
    if (userKey) {
      where.push("user_key = ?");
      args.push(userKey);
    }
    const candidates = await tx.all(
      `SELECT * FROM apply_jobs WHERE ${where.join(" AND ")} ORDER BY priority DESC, run_at, id LIMIT 25${postgres ? " FOR UPDATE SKIP LOCKED" : ""}`,
      args,
    );
    for (const job of candidates) {
      // The lease ran out with every attempt used: stop retrying a job that keeps killing its worker.
      if (job.status === "running" && job.attempts >= job.max_attempts) {
        await tx.run("UPDATE apply_jobs SET status = 'dead', last_error = ?, locked_by = NULL, locked_until = NULL, finished_at = ?, updated_at = ? WHERE id = ?", ["The worker stopped before finishing, every attempt", stamp, stamp, job.id]);
        continue;
      }
      // One decision per host at a time; a worker that loses the race moves on.
      if (postgres && !(await tx.get("SELECT pg_try_advisory_xact_lock(hashtext(?)) AS ok", [job.host])).ok) continue;
      const busy = Number((await tx.get("SELECT COUNT(*) AS n FROM apply_jobs WHERE host = ? AND status = 'running' AND locked_until >= ? AND id <> ?", [job.host, stamp, job.id])).n);
      if (busy >= hostLimit(job.host)) continue;
      const lockedUntil = iso(now + leaseMs);
      await tx.run("UPDATE apply_jobs SET status = 'running', attempts = attempts + 1, locked_by = ?, locked_until = ?, updated_at = ? WHERE id = ?", [workerId, lockedUntil, stamp, job.id]);
      return { ...job, status: "running", attempts: job.attempts + 1, locked_by: workerId, locked_until: lockedUntil };
    }
    return null;
  });
}

// Both finish calls only work while the caller still holds the lease.
async function complete(store, job, result = {}, { now = Date.now() } = {}) {
  const done = await store.run(
    "UPDATE apply_jobs SET status = 'done', result = ?, last_error = NULL, locked_until = NULL, finished_at = ?, updated_at = ? WHERE id = ? AND locked_by = ? AND status = 'running'",
    [JSON.stringify(result), iso(now), iso(now), job.id, job.locked_by],
  );
  return done.changes > 0;
}

// retryable: a transient problem (timeout, page didn't load). Not retryable, or out
// of attempts: dead-letter.
async function fail(store, job, error, { retryable = true, now = Date.now(), random = Math.random } = {}) {
  const message = String(error || "failed").split("\n")[0].slice(0, 300);
  const dead = !retryable || job.attempts >= job.max_attempts;
  const runAt = dead ? iso(now) : iso(now + backoffMs(job.attempts, random));
  const updated = await store.run(
    "UPDATE apply_jobs SET status = ?, run_at = ?, last_error = ?, locked_by = NULL, locked_until = NULL, finished_at = ?, updated_at = ? WHERE id = ? AND locked_by = ? AND status = 'running'",
    [dead ? "dead" : "pending", runAt, message, dead ? iso(now) : null, iso(now), job.id, job.locked_by],
  );
  return { ok: updated.changes > 0, state: dead ? "dead" : "retry", runAt };
}

// ---------- kill switch, dead letters, numbers ----------

const setPaused = (store, user, on) => apps.setSetting(store, user, "applyPaused", Boolean(on));
const isPaused = async (store, user) => (await apps.getSetting(store, user, "applyPaused", false)) === true;

// A person puts a dead job back (and its application back in the queue).
async function requeueDead(store, user, jobId, { now = Date.now() } = {}) {
  return store.transaction(async (tx) => {
    const job = await tx.get("SELECT * FROM apply_jobs WHERE id = ? AND user_key = ? AND status = 'dead'", [jobId, user]);
    if (!job) return false;
    await tx.run("UPDATE apply_jobs SET status = 'pending', attempts = 0, run_at = ?, last_error = NULL, finished_at = NULL, updated_at = ? WHERE id = ?", [iso(now), iso(now), job.id]);
    await tx.run("UPDATE applications SET status = 'queued', error = NULL, updated_at = ? WHERE id = ? AND user_key = ? AND status = 'failed'", [iso(now), job.application_id, user]);
    return true;
  });
}

// For the admin page and the public status page: no names, no companies.
async function queueStats(store, { now = Date.now() } = {}) {
  const stamp = iso(now);
  const byStatus = { pending: 0, running: 0, done: 0, dead: 0 };
  for (const row of await store.all("SELECT status, COUNT(*) AS n FROM apply_jobs GROUP BY status")) byStatus[row.status] = Number(row.n);
  const due = await store.get("SELECT MIN(run_at) AS at FROM apply_jobs WHERE status = 'pending' AND run_at <= ?", [stamp]);
  const hosts = {};
  for (const row of await store.all("SELECT host, COUNT(*) AS n FROM apply_jobs WHERE status = 'running' AND locked_until >= ? GROUP BY host", [stamp])) hosts[row.host] = Number(row.n);
  const dead = (await store.all("SELECT host, attempts, last_error, finished_at FROM apply_jobs WHERE status = 'dead' ORDER BY finished_at DESC LIMIT 8"))
    .map((row) => ({ host: row.host, attempts: row.attempts, error: row.last_error, at: row.finished_at }));
  const waitingMs = due?.at ? Math.max(0, now - Date.parse(due.at)) : 0;
  return { ...byStatus, oldestDueWaitMs: waitingMs, runningByHost: hosts, deadLetters: dead };
}

// What the Auto-apply page shows about one person's queue.
async function userQueue(store, user, { now = Date.now() } = {}) {
  const rows = await store.all("SELECT id, application_id, status, attempts, max_attempts, run_at, last_error FROM apply_jobs WHERE user_key = ? AND status IN ('pending', 'running', 'dead')", [user]);
  return {
    paused: await isPaused(store, user),
    waiting: rows.filter((row) => row.status === "pending" && row.run_at <= iso(now)).length,
    retrying: rows.filter((row) => row.status === "pending" && row.run_at > iso(now)).length,
    dead: rows.filter((row) => row.status === "dead").map((row) => ({ id: row.id, applicationId: row.application_id, error: row.last_error })),
  };
}

module.exports = { BACKOFF_BASE_MS, DEFAULT_HOST_LIMIT, LEASE_MS, MAX_ATTEMPTS, backoffMs, claim, complete, defaultHostLimit, enqueue, fail, hostOf, isPaused, queueStats, requeueDead, setPaused, userQueue };
