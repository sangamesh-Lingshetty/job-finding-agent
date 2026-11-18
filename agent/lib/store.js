"use strict";

// Where your own data lives: applications, Applied/Saved/Hidden marks, answer
// bank, apply profile, resume, and today's ranked list. Separate from the
// crawl database (boards + jobs), which is big and only ever needed by the
// crawler.
//
//   TURSO_DATABASE_URL set  -> a Turso (libSQL) database in the cloud, so your
//                              laptop, GitHub Actions and the live site all see
//                              the same data.
//   not set                 -> the tables inside your local agent/data/agent.db,
//                              exactly as before.
//
// Both behave the same: every call is async and returns plain objects.

const OWNER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS feedback (
    job_id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    company TEXT,
    title TEXT,
    at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_key TEXT NOT NULL,
    job_id TEXT NOT NULL,
    company TEXT,
    company_key TEXT,
    title TEXT,
    url TEXT,
    ats TEXT,
    mode TEXT,
    score INTEGER,
    lane TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT,
    questions_json TEXT,
    answers_json TEXT,
    screenshot_path TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    applied_at TEXT,
    UNIQUE (user_key, job_id)
  )`,
  "CREATE INDEX IF NOT EXISTS applications_status_idx ON applications (user_key, status)",
  "CREATE INDEX IF NOT EXISTS applications_company_idx ON applications (user_key, company_key, applied_at)",
  `CREATE TABLE IF NOT EXISTS application_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id INTEGER NOT NULL,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    detail TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS application_events_app_idx ON application_events (application_id, at)",
  `CREATE TABLE IF NOT EXISTS answer_bank (
    user_key TEXT NOT NULL,
    question_key TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, question_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_key TEXT NOT NULL,
    key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, key)
  )`,
  // Today's ranked list for you, written by the daily run, read by every page.
  `CREATE TABLE IF NOT EXISTS owner_digest (
    user_key TEXT PRIMARY KEY,
    generated_at TEXT NOT NULL,
    json TEXT NOT NULL
  )`,
  // Applied / Saved / Hidden on the Jobs page, per user (feedback was one set
  // of marks for the single owner; lib/store.js copies it in as user "me").
  `CREATE TABLE IF NOT EXISTS marks (
    user_key TEXT NOT NULL,
    job_id TEXT NOT NULL,
    action TEXT NOT NULL,
    company TEXT,
    title TEXT,
    url TEXT,
    ats TEXT,
    mode TEXT,
    location TEXT,
    at TEXT NOT NULL,
    PRIMARY KEY (user_key, job_id)
  )`,
  // Your resume file itself, so any computer (or the live site) can attach it.
  `CREATE TABLE IF NOT EXISTS owner_files (
    user_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, kind)
  )`,
  // The apply queue (lib/queue.js): one row per application attempt, claimed by workers.
  `CREATE TABLE IF NOT EXISTS apply_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_key TEXT NOT NULL,
    application_id INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    host TEXT NOT NULL,
    status TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    run_at TEXT NOT NULL,
    locked_by TEXT,
    locked_until TEXT,
    last_error TEXT,
    result TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS apply_jobs_due_idx ON apply_jobs (status, run_at)",
  "CREATE INDEX IF NOT EXISTS apply_jobs_user_idx ON apply_jobs (user_key, status)",
  // "Fits" / "not for me" from the Rate page, for measuring the ranking (lib/rankEval.js).
  `CREATE TABLE IF NOT EXISTS relevance_labels (
    user_key TEXT NOT NULL,
    job_id TEXT NOT NULL,
    label INTEGER NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (user_key, job_id)
  )`,
];

// Columns added after a table first shipped; ALTER only when missing.
const OWNER_COLUMNS = {
  applications: { outcome: "TEXT", outcome_at: "TEXT", job_location: "TEXT", detail_ref: "TEXT" },
  // The job's details travel with the mark, so pages never need the crawl database.
  feedback: { url: "TEXT", ats: "TEXT", mode: "TEXT", location: "TEXT" },
};

async function ensureOwnerSchema(store) {
  if (store.dialect === "postgres") return ensurePostgresSchema(store);
  for (const sql of OWNER_SCHEMA) await store.run(sql);
  for (const [table, columns] of Object.entries(OWNER_COLUMNS)) {
    const have = new Set((await store.all(`PRAGMA table_info(${table})`)).map((column) => column.name));
    for (const [name, type] of Object.entries(columns)) {
      if (!have.has(name)) await store.run(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  }
  // The single owner's marks become user "me"'s, once.
  const marks = await store.get("SELECT COUNT(*) AS n FROM marks");
  if (!Number(marks.n)) {
    await store.run(
      `INSERT INTO marks (user_key, job_id, action, company, title, url, ats, mode, location, at)
       SELECT 'me', job_id, action, company, title, url, ats, mode, location, at FROM feedback`,
    );
  }
}

// ---------- Supabase (Postgres): the same tables for many users ----------

const PG_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS applications (
    id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_key TEXT NOT NULL,
    job_id TEXT NOT NULL,
    company TEXT, company_key TEXT, title TEXT, url TEXT, ats TEXT, mode TEXT,
    score INTEGER,
    lane TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT, questions_json TEXT, answers_json TEXT, screenshot_path TEXT, error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    applied_at TEXT,
    outcome TEXT, outcome_at TEXT, job_location TEXT, detail_ref TEXT,
    UNIQUE (user_key, job_id)
  )`,
  "CREATE INDEX IF NOT EXISTS applications_status_idx ON applications (user_key, status)",
  "CREATE INDEX IF NOT EXISTS applications_company_idx ON applications (user_key, company_key, applied_at)",
  `CREATE TABLE IF NOT EXISTS application_events (
    id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    detail TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS application_events_app_idx ON application_events (application_id, at)",
  `CREATE TABLE IF NOT EXISTS answer_bank (
    user_key TEXT NOT NULL, question_key TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, question_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_key TEXT NOT NULL, key TEXT NOT NULL, value_json TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, key)
  )`,
  `CREATE TABLE IF NOT EXISTS owner_digest (user_key TEXT PRIMARY KEY, generated_at TEXT NOT NULL, json TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS marks (
    user_key TEXT NOT NULL, job_id TEXT NOT NULL, action TEXT NOT NULL,
    company TEXT, title TEXT, url TEXT, ats TEXT, mode TEXT, location TEXT, at TEXT NOT NULL,
    PRIMARY KEY (user_key, job_id)
  )`,
  `CREATE TABLE IF NOT EXISTS owner_files (
    user_key TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL,
    data BYTEA NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS apply_jobs (
    id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_key TEXT NOT NULL,
    application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL UNIQUE,
    host TEXT NOT NULL,
    status TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    run_at TEXT NOT NULL,
    locked_by TEXT, locked_until TEXT, last_error TEXT, result TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS apply_jobs_due_idx ON apply_jobs (status, run_at)",
  "CREATE INDEX IF NOT EXISTS apply_jobs_user_idx ON apply_jobs (user_key, status)",
  `CREATE TABLE IF NOT EXISTS relevance_labels (
    user_key TEXT NOT NULL, job_id TEXT NOT NULL, label INTEGER NOT NULL, at TEXT NOT NULL,
    PRIMARY KEY (user_key, job_id)
  )`,
  // Nobody reaches these tables through Supabase's public API: only this
  // app's server, with its own connection, reads or writes them.
  ...["applications", "application_events", "answer_bank", "user_settings", "owner_digest", "marks", "owner_files", "apply_jobs", "relevance_labels"].map(
    (table) => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  ),
];

async function ensurePostgresSchema(store) {
  for (const sql of PG_SCHEMA) await store.run(sql);
}

// The SQL in lib/ is written once, SQLite-style; these are the differences.
function toPostgres(sql) {
  let index = 0;
  let out = sql.replace(/\?/g, () => `$${(index += 1)}`);
  // Postgres hands back new ids only when asked.
  if (/^\s*INSERT\s+INTO\s+(applications|application_events)\b/i.test(out) && !/\bRETURNING\b/i.test(out)) out += " RETURNING id";
  return out;
}

// schema (tests only): every statement runs in a transaction that first
// switches to that schema and checks it took, so a test can never write to
// your real tables, whatever the pooler does with session settings.
function postgresStore(sql, { schema = null } = {}) {
  const enter = async (tx) => {
    await tx.unsafe(`SET LOCAL search_path TO ${schema}`);
    const [{ current }] = await tx.unsafe("SELECT current_schema() AS current");
    if (current !== schema) throw new Error(`Refusing to run outside the test schema (got ${current})`);
  };
  const exec = (target, query, args) => target.unsafe(toPostgres(query), cleanArgs(args));
  // Outside a transaction, a schema-bound store wraps each statement in one.
  const runOne = (query, args) => (schema ? sql.begin(async (tx) => { await enter(tx); return exec(tx, query, args); }) : exec(sql, query, args));
  const wrap = (run) => ({
    async get(query, args) {
      return (await run(query, args))[0];
    },
    async all(query, args) {
      return [...(await run(query, args))];
    },
    async run(query, args) {
      const result = await run(query, args);
      return { changes: Number(result.count || 0), lastInsertRowid: result[0]?.id !== undefined ? Number(result[0].id) : null };
    },
  });
  return {
    remote: true,
    dialect: "postgres",
    ...wrap(runOne),
    transaction(fn) {
      return sql.begin(async (tx) => {
        if (schema) await enter(tx);
        return fn(wrap((query, args) => exec(tx, query, args)));
      });
    },
    close() {
      return sql.end({ timeout: 5 });
    },
  };
}

// libSQL rejects undefined and booleans as arguments.
const cleanArgs = (args = []) => args.map((value) => (value === undefined ? null : typeof value === "boolean" ? Number(value) : value));

// ---------- local: the existing node:sqlite database ----------

function localStore(db) {
  // One transaction at a time; calls from other requests wait for it to end.
  let chain = Promise.resolve();
  const exec = {
    async get(sql, args) {
      return db.prepare(sql).get(...cleanArgs(args)) || undefined;
    },
    async all(sql, args) {
      return db.prepare(sql).all(...cleanArgs(args));
    },
    async run(sql, args) {
      const result = db.prepare(sql).run(...cleanArgs(args));
      return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
    },
  };
  return {
    remote: false,
    ...exec,
    transaction(fn) {
      const next = chain.then(async () => {
        db.exec("BEGIN");
        try {
          const result = await fn(exec);
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      });
      chain = next.catch(() => {});
      return next;
    },
    close() {},
  };
}

// ---------- remote: Turso (libSQL over HTTPS) ----------

function plainRows(result) {
  return result.rows.map((row) => Object.fromEntries(result.columns.map((name, index) => [name, row[index]])));
}

function remoteStore(client) {
  const wrap = (target) => ({
    async get(sql, args) {
      return plainRows(await target.execute({ sql, args: cleanArgs(args) }))[0];
    },
    async all(sql, args) {
      return plainRows(await target.execute({ sql, args: cleanArgs(args) }));
    },
    async run(sql, args) {
      const result = await target.execute({ sql, args: cleanArgs(args) });
      return { changes: Number(result.rowsAffected), lastInsertRowid: result.lastInsertRowid === undefined ? null : Number(result.lastInsertRowid) };
    },
  });
  return {
    remote: true,
    ...wrap(client),
    async transaction(fn) {
      const tx = await client.transaction("write");
      try {
        const result = await fn(wrap(tx));
        await tx.commit();
        return result;
      } catch (error) {
        await tx.rollback().catch(() => {});
        throw error;
      } finally {
        tx.close();
      }
    },
    close() {
      client.close();
    },
  };
}

// Where your data lives, in order: Supabase (SUPABASE_DB_URL), Turso
// (TURSO_DATABASE_URL), else the local database (db, opened if omitted).
// pgSchema (tests): a separate Postgres schema, so test rows never touch your
// real tables (see postgresStore).
// Which backend: a link named in options wins over the environment (a test
// opening a file: database must never fall through to the real Supabase link);
// `db` is only the local fallback and says nothing about the choice.
function chooseBackend(options = {}, env = process.env) {
  const explicit = "pgUrl" in options || "url" in options;
  const pgUrl = explicit ? options.pgUrl : env.SUPABASE_DB_URL;
  const url = explicit ? options.url : env.TURSO_DATABASE_URL;
  return { backend: pgUrl ? "postgres" : url ? "turso" : "local", pgUrl, url };
}

async function openStore(options = {}) {
  const { pgSchema = null, authToken = process.env.TURSO_AUTH_TOKEN, db = null } = options;
  const { pgUrl, url } = chooseBackend(options);
  let store;
  if (pgUrl) {
    const postgres = require("postgres");
    if (pgSchema && !/^[a-z_][a-z0-9_]*$/.test(pgSchema)) throw new Error("Bad schema name");
    // prepare: false works with Supabase's transaction pooler (port 6543).
    const options = { prepare: false, ssl: "require", max: 3, idle_timeout: 20, connect_timeout: 15, onnotice: () => {} };
    const sql = postgres(pgUrl, options);
    if (pgSchema) await sql.unsafe(`CREATE SCHEMA IF NOT EXISTS ${pgSchema}`);
    store = postgresStore(sql, { schema: pgSchema });
  } else if (url) {
    // The web client is pure HTTPS (no native code), so it also runs on Vercel.
    const { createClient } = require(String(url).startsWith("file:") ? "@libsql/client" : "@libsql/client/web");
    store = remoteStore(createClient({ url, authToken }));
  } else {
    store = localStore(db || require("./db").openDb());
  }
  await ensureOwnerSchema(store);
  return store;
}

// Copies your data from one store to another (laptop -> Supabase or Turso).
// Keeps ids, so application history stays attached; re-running replaces rows.
// userKey { from, to } re-labels whose data it is: your laptop's "me" becomes
// your account id on the live site.
const OWNER_TABLES = ["marks", "applications", "application_events", "answer_bank", "user_settings", "owner_digest", "owner_files"];
const PRIMARY_KEYS = {
  marks: ["user_key", "job_id"],
  applications: ["id"],
  application_events: ["id"],
  answer_bank: ["user_key", "question_key"],
  user_settings: ["user_key", "key"],
  owner_digest: ["user_key"],
  owner_files: ["user_key", "kind"],
};

// "Delete my account": every row of yours, in every table.
async function deleteUserData(store, userKey) {
  await store.transaction(async (tx) => {
    await tx.run("DELETE FROM application_events WHERE application_id IN (SELECT id FROM applications WHERE user_key = ?)", [userKey]);
    for (const table of ["apply_jobs", "applications", "marks", "answer_bank", "user_settings", "owner_digest", "owner_files", "relevance_labels"]) {
      await tx.run(`DELETE FROM ${table} WHERE user_key = ?`, [userKey]);
    }
  });
}

async function tableColumns(store, table) {
  const rows = store.dialect === "postgres"
    ? await store.all("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ?", [table])
    : await store.all(`PRAGMA table_info(${table})`);
  return new Set(rows.map((column) => column.name));
}

async function copyOwnerData(source, target, { userKey = null } = {}) {
  await ensureOwnerSchema(source);
  await ensureOwnerSchema(target);
  const counts = {};
  const relabel = (row) => (userKey && row.user_key === userKey.from ? { ...row, user_key: userKey.to } : row);
  for (const table of OWNER_TABLES) {
    let rows = (await source.all(`SELECT * FROM ${table}`)).map(relabel);
    // Application history follows its applications, whoever they belong to.
    if (userKey && table !== "application_events") rows = rows.filter((row) => row.user_key === userKey.to);
    const targetColumns = await tableColumns(target, table);
    const keys = PRIMARY_KEYS[table];
    await target.transaction(async (tx) => {
      for (const row of rows) {
        const columns = Object.keys(row).filter((name) => targetColumns.has(name));
        const values = columns.map((name) => (row[name] instanceof Uint8Array ? Buffer.from(row[name]) : row[name]));
        const placeholders = columns.map(() => "?").join(", ");
        const updates = columns.filter((name) => !keys.includes(name)).map((name) => `${name} = excluded.${name}`).join(", ");
        await tx.run(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})
           ON CONFLICT (${keys.join(", ")}) DO ${updates ? `UPDATE SET ${updates}` : "NOTHING"}`,
          values,
        );
      }
    });
    counts[table] = rows.length;
  }
  // Ids were copied as they were; new ones must continue after them.
  if (target.dialect === "postgres") {
    for (const table of ["applications", "application_events"]) {
      await target.run(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1))`);
    }
  }
  return counts;
}

module.exports = { chooseBackend, OWNER_SCHEMA, OWNER_TABLES, copyOwnerData, deleteUserData, ensureOwnerSchema, localStore, openStore, postgresStore, remoteStore, toPostgres };
