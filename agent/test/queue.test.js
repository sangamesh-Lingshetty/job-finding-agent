const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { openStore, localStore, ensureOwnerSchema, postgresStore, deleteUserData } = require("../lib/store");
const apps = require("../lib/applications");
const queue = require("../lib/queue");

// The queue runs against the local database and a libSQL file always, and against
// real Postgres (a throwaway schema in your Supabase) when SUPABASE_TEST=1: the
// SKIP LOCKED / advisory-lock paths only exist there.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-queue-"));
let fileCount = 0;
const opened = [];
const pgSchemas = [];
const pgSessionUrl = () => {
  const u = new URL(process.env.SUPABASE_DB_URL);
  u.port = "5432";
  return u.toString();
};
const POSTGRES = process.env.SUPABASE_TEST === "1" && Boolean(process.env.SUPABASE_DB_URL);
const BACKENDS = {
  local: async () => {
    const store = localStore(openDb(":memory:"));
    await ensureOwnerSchema(store);
    return store;
  },
  turso: async () => {
    const store = await openStore({ url: `file:${path.join(tmp, `q${(fileCount += 1)}.db`).split(path.sep).join("/")}` });
    opened.push(store);
    return store;
  },
  ...(POSTGRES
    ? {
        supabase: async () => {
          const schema = `nextoffer_test_${process.pid}_q${pgSchemas.length + 1}`;
          pgSchemas.push(schema);
          const store = await openStore({ pgUrl: process.env.SUPABASE_DB_URL, pgSchema: schema });
          opened.push(store);
          return store;
        },
      }
    : {}),
};
test.after(async () => {
  for (const store of opened) await store.close();
  if (pgSchemas.length) {
    const postgres = require("postgres");
    const sql = postgres(pgSessionUrl(), { prepare: false, ssl: "require", max: 1, onnotice: () => {} });
    for (const schema of pgSchemas) await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await sql.end({ timeout: 2 });
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (_) {
    // Windows can hold the files a moment longer.
  }
});

const T0 = Date.parse("2026-11-10T01:00:00Z");
let appNumber = 0;
async function addApp(store, user, { url = "https://boards.greenhouse.io/acme/jobs/1", score = 80 } = {}) {
  const n = (appNumber += 1);
  const stamp = new Date(T0).toISOString();
  await store.run(
    `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at)
     VALUES (?, ?, 'Acme', 'acme', 'Engineer', ?, 'greenhouse', 'remote', ?, 'auto', 'queued', '', ?, ?)`,
    [user, `job${n}`, url, score, stamp, stamp],
  );
  return store.get("SELECT * FROM applications WHERE user_key = ? AND job_id = ?", [user, `job${n}`]);
}
// For load tests over a remote database: all applications and their jobs in two statements.
async function seedMany(store, specs) {
  const stamp = new Date(T0).toISOString();
  const first = appNumber + 1;
  const appRows = specs.map((spec, i) => [spec.user, `job${first + i}`, spec.url, spec.score ?? 80]);
  appNumber += specs.length;
  await store.run(
    `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at) VALUES ${appRows.map(() => "(?, ?, 'Acme', 'acme', 'Engineer', ?, 'greenhouse', 'remote', ?, 'auto', 'queued', '', ?, ?)").join(", ")}`,
    appRows.flatMap((row) => [...row, stamp, stamp]),
  );
  const apps = await store.all("SELECT id, user_key, url, score FROM applications WHERE job_id IN (" + appRows.map(() => "?").join(", ") + ")", appRows.map((row) => row[1]));
  await store.run(
    `INSERT INTO apply_jobs (user_key, application_id, idempotency_key, host, status, priority, max_attempts, run_at, created_at, updated_at) VALUES ${apps.map(() => "(?, ?, ?, ?, 'pending', ?, 3, ?, ?, ?)").join(", ")}`,
    apps.flatMap((app) => [app.user_key, app.id, `apply:${app.id}:g1`, queue.hostOf(app.url), app.score, stamp, stamp, stamp]),
  );
}
const jobRow = (store, id) => store.get("SELECT * FROM apply_jobs WHERE id = ?", [id]);

for (const [name, open] of Object.entries(BACKENDS)) {
  test(`queue (${name}): enqueue is idempotent while a job is active, and a finished job can be queued again`, async () => {
    const store = await open();
    const app = await addApp(store, "u1");
    const first = await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    const again = await queue.enqueue(store, { application: app, user: "u1", now: T0 + 1000 });
    assert.equal(first.created, true);
    assert.equal(again.created, false);
    assert.equal(again.job.id, first.job.id);
    assert.equal(first.job.idempotency_key, `apply:${app.id}:g1`);
    assert.equal(first.job.host, "boards.greenhouse.io");

    const claimed = await queue.claim(store, { workerId: "w1", now: T0 });
    assert.equal((await queue.enqueue(store, { application: app, user: "u1", now: T0 })).created, false, "a running job counts as active");
    assert.ok(await queue.complete(store, claimed, { outcome: "needs_you" }, { now: T0 }));
    const next = await queue.enqueue(store, { application: app, user: "u1", now: T0 + 5000 });
    assert.equal(next.created, true, "after it finished, the next attempt is a new job");
    assert.equal(next.job.idempotency_key, `apply:${app.id}:g2`);
  });

  test(`queue (${name}): claim takes due jobs best-score first, one worker per job, leases expire`, async () => {
    const store = await open();
    const low = await addApp(store, "u1", { score: 70, url: "https://a.example/1" });
    const high = await addApp(store, "u1", { score: 95, url: "https://b.example/1" });
    await queue.enqueue(store, { application: low, user: "u1", now: T0 });
    await queue.enqueue(store, { application: high, user: "u1", now: T0 });

    const first = await queue.claim(store, { workerId: "w1", now: T0 });
    assert.equal(first.application_id, high.id, "highest score first");
    assert.equal(first.attempts, 1);
    const second = await queue.claim(store, { workerId: "w2", now: T0 });
    assert.equal(second.application_id, low.id);
    assert.equal(await queue.claim(store, { workerId: "w3", now: T0 }), null, "nothing left while both are leased");

    // w1 dies. After the lease it is claimable again, by someone else.
    const later = T0 + queue.LEASE_MS + 1000;
    const rescued = await queue.claim(store, { workerId: "w3", now: later });
    assert.equal(rescued.id, first.id);
    assert.equal(rescued.locked_by, "w3");
    assert.equal(rescued.attempts, 2);
    // The dead worker waking up cannot overwrite the new owner's job (fencing).
    assert.equal(await queue.complete(store, first, { outcome: "submitted" }, { now: later }), false);
    assert.equal((await queue.fail(store, first, "late", { now: later })).ok, false);
    assert.equal((await jobRow(store, first.id)).status, "running");
    assert.equal(await queue.complete(store, rescued, { outcome: "needs_you" }, { now: later }), true);
  });

  test(`queue (${name}): transient failures back off exponentially, then dead-letter; a person can requeue`, async () => {
    const store = await open();
    const app = await addApp(store, "u1");
    await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    const noJitter = () => 1; // top of the jitter range
    let now = T0;
    const delays = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const job = await queue.claim(store, { workerId: "w1", now });
      assert.equal(job.attempts, attempt);
      const verdict = await queue.fail(store, job, "page timed out", { now, random: noJitter });
      if (attempt < 3) {
        assert.equal(verdict.state, "retry");
        delays.push(Date.parse(verdict.runAt) - now);
        assert.equal(await queue.claim(store, { workerId: "w1", now: now + 1000 }), null, "not before its time");
        now = Date.parse(verdict.runAt);
      } else {
        assert.equal(verdict.state, "dead", "out of attempts");
      }
    }
    assert.deepEqual(delays, [60000, 120000], "1 min, then 2 min (equal-jitter ceiling)");
    assert.ok(queue.backoffMs(1, () => 0) >= 30000 && queue.backoffMs(1, () => 0) < 60000, "jitter keeps half the delay fixed");
    assert.equal(queue.backoffMs(20, () => 1), 60 * 60000, "capped at an hour");

    const dead = (await queue.queueStats(store, { now })).deadLetters;
    assert.equal(dead.length, 1);
    assert.equal(dead[0].error, "page timed out");
    assert.equal(await queue.claim(store, { workerId: "w1", now: now + 99999999 }), null, "dead jobs are never claimed");

    const job = await store.get("SELECT * FROM apply_jobs WHERE status = 'dead'");
    await store.run("UPDATE applications SET status = 'failed' WHERE id = ?", [app.id]);
    assert.equal(await queue.requeueDead(store, "someone-else", job.id, { now }), false, "only the owner can requeue");
    assert.equal(await queue.requeueDead(store, "u1", job.id, { now }), true);
    assert.equal((await store.get("SELECT status FROM applications WHERE id = ?", [app.id])).status, "queued");
    const again = await queue.claim(store, { workerId: "w1", now });
    assert.equal(again.attempts, 1, "a requeued job starts its attempts over");
  });

  test(`queue (${name}): a non-retryable failure goes straight to the dead-letter queue`, async () => {
    const store = await open();
    const app = await addApp(store, "u1");
    await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    const job = await queue.claim(store, { workerId: "w1", now: T0 });
    assert.equal((await queue.fail(store, job, "form is gone", { retryable: false, now: T0 })).state, "dead");
  });

  test(`queue (${name}): a job whose worker keeps dying is dead-lettered, not retried forever`, async () => {
    const store = await open();
    const app = await addApp(store, "u1");
    await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    let now = T0;
    for (let i = 0; i < 3; i += 1) {
      assert.ok(await queue.claim(store, { workerId: `w${i}`, now }), `attempt ${i + 1} is claimed`);
      now += queue.LEASE_MS + 1000; // the worker never reports back
    }
    assert.equal(await queue.claim(store, { workerId: "w9", now }), null);
    const row = await store.get("SELECT status, last_error FROM apply_jobs");
    assert.equal(row.status, "dead");
    assert.match(row.last_error, /worker stopped/);
  });

  test(`queue (${name}): the kill switch stops one person's jobs and nobody else's`, async () => {
    const store = await open();
    const mine = await addApp(store, "u1", { url: "https://a.example/1" });
    const theirs = await addApp(store, "u2", { url: "https://b.example/1" });
    await queue.enqueue(store, { application: mine, user: "u1", now: T0 });
    await queue.enqueue(store, { application: theirs, user: "u2", now: T0 });
    await queue.setPaused(store, "u1", true);
    assert.equal(await queue.isPaused(store, "u1"), true);
    const job = await queue.claim(store, { workerId: "w1", now: T0 });
    assert.equal(job.user_key, "u2");
    assert.equal(await queue.claim(store, { workerId: "w1", now: T0 }), null, "u1 is paused");
    await queue.setPaused(store, "u1", false);
    assert.equal((await queue.claim(store, { workerId: "w1", now: T0 })).user_key, "u1", "and resumes when switched back on");
  });

  test(`queue (${name}): at most N jobs run at once on one host, other hosts are unaffected`, async () => {
    const store = await open();
    const same = [];
    for (let i = 0; i < 4; i += 1) same.push(await addApp(store, "u1", { url: `https://jobs.lever.co/acme/${i}`, score: 90 - i }));
    const other = await addApp(store, "u1", { url: "https://boards.greenhouse.io/x/1", score: 10 });
    for (const app of [...same, other]) await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    const limit = (host) => (host === "jobs.lever.co" ? 2 : 5);
    const claimed = [];
    for (let i = 0; i < 6; i += 1) {
      const job = await queue.claim(store, { workerId: `w${i}`, now: T0, hostLimit: limit });
      if (job) claimed.push(job);
    }
    assert.equal(claimed.filter((job) => job.host === "jobs.lever.co").length, 2, "capped at 2 on the busy host");
    assert.equal(claimed.filter((job) => job.host === "boards.greenhouse.io").length, 1, "the other host still gets served although it ranks last");
    assert.equal(queue.defaultHostLimit("acme.myworkdayjobs.com"), 1, "Workday is treated gently");
    // A finished job frees its slot.
    const lever = claimed.find((job) => job.host === "jobs.lever.co");
    await queue.complete(store, lever, {}, { now: T0 });
    assert.equal((await queue.claim(store, { workerId: "w9", now: T0, hostLimit: limit })).host, "jobs.lever.co");
  });

  test(`queue (${name}): stats show depth and waiting time; account deletion removes the person's jobs`, async () => {
    const store = await open();
    const app = await addApp(store, "u1");
    await queue.enqueue(store, { application: app, user: "u1", now: T0 });
    const stats = await queue.queueStats(store, { now: T0 + 90000 });
    assert.equal(stats.pending, 1);
    assert.equal(stats.oldestDueWaitMs, 90000);
    const summary = await queue.userQueue(store, "u1", { now: T0 });
    assert.deepEqual([summary.waiting, summary.retrying, summary.paused], [1, 0, false]);
    await deleteUserData(store, "u1");
    assert.equal(Number((await store.get("SELECT COUNT(*) AS n FROM apply_jobs")).n), 0);
  });
}

// ---- Postgres only: real concurrency on real row locks ----
if (POSTGRES) {
  const postgres = require("postgres");
  const moreStores = (schema, count) =>
    Array.from({ length: count }, () => postgresStore(postgres(process.env.SUPABASE_DB_URL, { prepare: false, ssl: "require", max: 1, idle_timeout: 20, connect_timeout: 15, onnotice: () => {} }), { schema }));

  test("queue (supabase): 8 workers draining 120 jobs claim every job exactly once", { timeout: 300000 }, async () => {
    const first = await BACKENDS.supabase();
    const schema = pgSchemas[pgSchemas.length - 1];
    await seedMany(first, Array.from({ length: 120 }, (_, i) => ({ user: `u${i % 6}`, url: `https://host${i % 12}.example/job/${i}`, score: i })));
    const workers = moreStores(schema, 8);
    const seen = [];
    const started = Date.now();
    await Promise.all(
      workers.map(async (store, index) => {
        for (;;) {
          const job = await queue.claim(store, { workerId: `w${index}`, now: T0, hostLimit: () => 1000 });
          if (!job) break;
          seen.push(job.id);
        }
      }),
    );
    const seconds = (Date.now() - started) / 1000;
    for (const store of workers) await store.close();
    assert.equal(seen.length, 120, "every job was claimed");
    assert.equal(new Set(seen).size, 120, "and none twice");
    console.log(`MEASURED: 8 workers claimed 120 jobs in ${seconds.toFixed(1)}s (${(120 / seconds).toFixed(1)} claims/s) over a remote database, 0 duplicates`);
  });

  test("queue (supabase): the per-host limit holds exactly when 8 workers race for one host", { timeout: 300000 }, async () => {
    const first = await BACKENDS.supabase();
    const schema = pgSchemas[pgSchemas.length - 1];
    await seedMany(first, Array.from({ length: 40 }, (_, i) => ({ user: "u1", url: `https://jobs.lever.co/acme/${i}` })));
    const workers = moreStores(schema, 8);
    const claimed = [];
    // Everyone keeps asking, nobody finishes: the host must stop at its limit.
    await Promise.all(
      workers.map(async (store, index) => {
        for (let round = 0; round < 6; round += 1) {
          const job = await queue.claim(store, { workerId: `w${index}`, now: T0, hostLimit: () => 3 });
          if (job) claimed.push(job.id);
        }
      }),
    );
    for (const store of workers) await store.close();
    const running = Number((await first.get("SELECT COUNT(*) AS n FROM apply_jobs WHERE status = 'running'")).n);
    assert.equal(running, 3, "exactly the limit, never more, even under contention");
    assert.equal(claimed.length, 3);
    console.log(`MEASURED: 8 workers x 6 attempts racing on one host with limit 3 -> ${running} running (limit held)`);
  });
}
