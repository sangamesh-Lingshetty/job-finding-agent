"use strict";

const fs = require("node:fs");
const path = require("node:path");

// node:sqlite is still flagged experimental on Node 22; the warning is noise for a CLI.
const originalEmitWarning = process.emitWarning;
process.emitWarning = function emitWarning(warning, ...rest) {
  const text = typeof warning === "string" ? warning : warning?.message || "";
  if (/SQLite is an experimental feature/i.test(text)) return;
  return originalEmitWarning.call(process, warning, ...rest);
};
const { DatabaseSync } = require("node:sqlite");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "agent.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY,
  ats TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT,
  url TEXT,
  source TEXT,
  added_at TEXT NOT NULL,
  last_checked_at TEXT,
  last_ok_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  total_jobs INTEGER,
  india_jobs INTEGER,
  next_check_at TEXT
);
CREATE INDEX IF NOT EXISTS boards_due_idx ON boards (next_check_at);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  ats TEXT NOT NULL,
  company TEXT,
  title TEXT NOT NULL,
  location TEXT,
  locations_json TEXT,
  country_codes TEXT,
  workplace_type TEXT,
  remote_flag INTEGER,
  url TEXT NOT NULL,
  description TEXT,
  detail_ref TEXT,
  posted_at TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  exp_min REAL,
  exp_max REAL,
  llm_json TEXT,
  llm_model TEXT,
  llm_checked_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_status_idx ON jobs (status, last_seen);
CREATE INDEX IF NOT EXISTS jobs_board_idx ON jobs (board_id);

CREATE TABLE IF NOT EXISTS deliveries (
  job_id TEXT NOT NULL,
  profile_key TEXT NOT NULL,
  channel TEXT NOT NULL,
  delivered_at TEXT NOT NULL,
  PRIMARY KEY (job_id, profile_key, channel)
);

CREATE TABLE IF NOT EXISTS feedback (
  job_id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  company TEXT,
  title TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  command TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  summary_json TEXT
);

-- Auto-apply. Every row is scoped by user_key ("me" today) so the same tables
-- serve many users later.
CREATE TABLE IF NOT EXISTS applications (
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
);
CREATE INDEX IF NOT EXISTS applications_status_idx ON applications (user_key, status);
CREATE INDEX IF NOT EXISTS applications_company_idx ON applications (user_key, company_key, applied_at);

CREATE TABLE IF NOT EXISTS application_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  type TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS application_events_app_idx ON application_events (application_id, at);

-- Answers you approved once, reused when the same question comes back.
CREATE TABLE IF NOT EXISTS answer_bank (
  user_key TEXT NOT NULL,
  question_key TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_key, question_key)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_key TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_key, key)
);
`;

function openDb(dbPath = process.env.AGENT_DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// Columns added after the first release; ALTER only when missing.
function migrate(db) {
  const columns = new Set(db.prepare("PRAGMA table_info(jobs)").all().map((column) => column.name));
  if (!columns.has("live_status")) db.exec("ALTER TABLE jobs ADD COLUMN live_status TEXT");
  if (!columns.has("live_checked_at")) db.exec("ALTER TABLE jobs ADD COLUMN live_checked_at TEXT");

  // What happened after you applied: interview, offer, rejected, ghosted. This
  // is the real proof-of-work data (applications -> interviews -> offers).
  const appColumns = new Set(db.prepare("PRAGMA table_info(applications)").all().map((column) => column.name));
  if (!appColumns.has("outcome")) db.exec("ALTER TABLE applications ADD COLUMN outcome TEXT");
  if (!appColumns.has("outcome_at")) db.exec("ALTER TABLE applications ADD COLUMN outcome_at TEXT");
}

function transaction(db, fn) {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function startRun(db, command) {
  const result = db
    .prepare("INSERT INTO runs (command, started_at) VALUES (?, ?)")
    .run(command, new Date().toISOString());
  return Number(result.lastInsertRowid);
}

function finishRun(db, runId, summary) {
  db.prepare("UPDATE runs SET finished_at = ?, summary_json = ? WHERE id = ?").run(
    new Date().toISOString(),
    JSON.stringify(summary),
    runId,
  );
}

const FEEDBACK_ACTIONS = ["applied", "hidden", "saved"];

function readFeedback(db) {
  return Object.fromEntries(db.prepare("SELECT job_id, action FROM feedback").all().map((row) => [row.job_id, row.action]));
}

// action "" clears feedback for the job.
function setFeedback(db, jobId, action) {
  if (!action) {
    db.prepare("DELETE FROM feedback WHERE job_id = ?").run(jobId);
    return;
  }
  if (!FEEDBACK_ACTIONS.includes(action)) throw new Error(`Unknown feedback action "${action}"`);
  const job = db.prepare("SELECT company, title FROM jobs WHERE id = ?").get(jobId);
  if (!job) throw new Error("Unknown job");
  db.prepare(
    `INSERT INTO feedback (job_id, action, company, title, at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(job_id) DO UPDATE SET action = excluded.action, at = excluded.at`,
  ).run(jobId, action, job.company, job.title, new Date().toISOString());
}

module.exports = { DEFAULT_DB_PATH, FEEDBACK_ACTIONS, finishRun, openDb, readFeedback, setFeedback, startRun, transaction };
