"use strict";

// Auto-apply data layer: the apply profile (facts forms ask for), the queue of
// applications built from your matches, their status history, and the answer
// bank. Nothing here opens a browser or submits anything (see lib/filler.js).

const fs = require("node:fs");
const path = require("node:path");
const { transaction } = require("./db");

const DATA_DIR = path.join(__dirname, "..", "data");

// Systems where a public application form can be filled without an account.
const AUTO_APPLY_ATS = ["greenhouse", "ashby", "lever", "smartrecruiters", "workable"];
// Everything else (Workday, Oracle, Amazon, Microsoft, Keka...) needs an
// account or login, which the agent must never create or use.
const ACCOUNT_ATS_LABEL = {
  workday: "Workday needs a candidate account",
  oracle: "Oracle Cloud needs a candidate account",
  amazon: "Amazon Jobs needs a candidate account",
  microsoft: "Microsoft Careers needs a sign-in",
  google: "Google Careers needs a sign-in",
  keka: "Keka form not supported yet",
  darwinbox: "Darwinbox needs a candidate account",
  recruitee: "Recruitee form not supported yet",
};

const DEFAULT_SETTINGS = { minScore: 70, dailyCap: 12, companyCooldownDays: 90 };

// Facts a form may ask for. Only these (and approved answer-bank entries) are
// ever typed into a form.
const PROFILE_FIELDS = [
  { key: "fullName", label: "Full name", group: "contact", required: true },
  { key: "email", label: "Email", group: "contact", required: true, type: "email" },
  { key: "phone", label: "Phone (with country code)", group: "contact", required: true, placeholder: "+91 98765 43210" },
  { key: "city", label: "Current city", group: "contact", required: true, placeholder: "Bengaluru" },
  { key: "postalCode", label: "Postal / PIN code", group: "contact", placeholder: "560001" },
  { key: "country", label: "Country you live in", group: "contact", placeholder: "India" },
  { key: "nationality", label: "Nationality (passport country)", group: "contact", placeholder: "India" },
  { key: "linkedin", label: "LinkedIn URL", group: "links", placeholder: "https://linkedin.com/in/..." },
  { key: "github", label: "GitHub URL", group: "links" },
  { key: "portfolio", label: "Portfolio / website", group: "links" },
  { key: "currentCompany", label: "Current company", group: "work" },
  { key: "currentTitle", label: "Current job title", group: "work" },
  { key: "pastEmployers", label: "Companies you've worked at before", group: "work", placeholder: "Comma separated; write none if this is your first job" },
  { key: "totalYears", label: "Total experience (years)", group: "work", type: "number" },
  { key: "currentCtcLpa", label: "Current CTC (LPA)", group: "work", type: "number" },
  { key: "expectedCtcLpa", label: "Expected CTC (LPA)", group: "work", type: "number" },
  { key: "noticeDays", label: "Notice period (days)", group: "work", type: "select", options: ["0", "15", "30", "60", "90"] },
  { key: "willingToRelocate", label: "Willing to relocate?", group: "answers", type: "select", options: ["yes", "no"] },
  { key: "authorizedIndia", label: "Authorized to work in India?", group: "answers", type: "select", options: ["yes", "no"] },
  { key: "needsSponsorship", label: "Need visa sponsorship?", group: "answers", type: "select", options: ["no", "yes"] },
  { key: "over18", label: "Are you 18 or older?", group: "answers", type: "select", options: ["yes", "no"] },
  { key: "gender", label: "Gender (diversity forms)", group: "answers", type: "select", options: ["prefer not to say", "male", "female", "non-binary"] },
];

const now = () => new Date().toISOString();
const companyKey = (name = "") => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "");

// ---------- settings + apply profile ----------

function getSetting(db, userKey, key, fallback) {
  const row = db.prepare("SELECT value_json FROM user_settings WHERE user_key = ? AND key = ?").get(userKey, key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json);
  } catch (_) {
    return fallback;
  }
}

function setSetting(db, userKey, key, value) {
  db.prepare(
    `INSERT INTO user_settings (user_key, key, value_json, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_key, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
  ).run(userKey, key, JSON.stringify(value), now());
}

function getApplySettings(db, userKey) {
  return { ...DEFAULT_SETTINGS, ...getSetting(db, userKey, "applySettings", {}) };
}

function getApplyProfile(db, userKey) {
  return getSetting(db, userKey, "applyProfile", {});
}

function cleanProfile(input = {}) {
  const out = {};
  for (const field of PROFILE_FIELDS) {
    let value = input[field.key];
    if (value === undefined || value === null) continue;
    value = String(value).trim().slice(0, 300);
    if (!value) continue;
    if (field.type === "number" && !Number.isFinite(Number(value))) throw Object.assign(new Error(`${field.label} must be a number`), { status: 400 });
    if (field.type === "select" && !field.options.includes(value)) throw Object.assign(new Error(`${field.label}: choose one of ${field.options.join(", ")}`), { status: 400 });
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw Object.assign(new Error("Email doesn't look right"), { status: 400 });
    if (field.key === "phone" && !/^\+?[\d\s()-]{8,20}$/.test(value)) throw Object.assign(new Error("Phone should look like +91 98765 43210"), { status: 400 });
    if (/url|linkedin|github|portfolio/i.test(field.key) && !/^https?:\/\//i.test(value)) value = `https://${value}`;
    out[field.key] = value;
  }
  return out;
}

function saveApplyProfile(db, userKey, input) {
  const profile = { ...getApplyProfile(db, userKey), ...cleanProfile(input) };
  // Empty strings in the input clear a field.
  for (const [key, value] of Object.entries(input || {})) if (value === "" || value === null) delete profile[key];
  setSetting(db, userKey, "applyProfile", profile);
  return profile;
}

function resumeInfo(db, userKey) {
  return getSetting(db, userKey, "resumeFile", null);
}

function saveResumeFile(db, userKey, filename, buffer) {
  const ext = path.extname(String(filename)).toLowerCase();
  if (![".pdf", ".docx"].includes(ext)) throw Object.assign(new Error("Upload your resume as PDF or DOCX"), { status: 400 });
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw Object.assign(new Error("Resume must be under 5 MB"), { status: 400 });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, `resume-${companyKey(userKey) || "me"}${ext}`);
  fs.writeFileSync(file, buffer);
  const info = { file, name: path.basename(String(filename)).slice(0, 120), bytes: buffer.length, at: now() };
  setSetting(db, userKey, "resumeFile", info);
  return info;
}

function profileCompleteness(db, userKey) {
  const profile = getApplyProfile(db, userKey);
  const resume = resumeInfo(db, userKey);
  const missing = PROFILE_FIELDS.filter((field) => field.required && !profile[field.key]).map((field) => field.label);
  if (!resume || !fs.existsSync(resume.file)) missing.push("Resume file");
  return { ready: missing.length === 0, missing };
}

// ---------- applications ----------

function logEvent(db, applicationId, type, detail = "") {
  db.prepare("INSERT INTO application_events (application_id, at, type, detail) VALUES (?, ?, ?, ?)").run(applicationId, now(), type, String(detail).slice(0, 500));
}

// Turns today's matches into the application queue. Existing rows keep their
// status; jobs that closed since are marked closed.
function planApplications(db, userKey, cards, { now: nowMs = Date.now() } = {}) {
  const settings = getApplySettings(db, userKey);
  const cooldownCutoff = new Date(nowMs - settings.companyCooldownDays * 86400000).toISOString();
  const existing = db.prepare("SELECT id FROM applications WHERE user_key = ? AND job_id = ?");
  const recentAtCompany = db.prepare(
    "SELECT company, applied_at FROM applications WHERE user_key = ? AND company_key = ? AND status = 'applied' AND applied_at >= ? ORDER BY applied_at DESC LIMIT 1",
  );
  const insert = db.prepare(
    `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const counts = { added: 0, auto: 0, manual: 0, skippedCompany: 0, belowCutoff: 0, alreadyPlanned: 0, closed: 0 };
  const stamp = now();
  // Within one plan, apply to at most one job per company.
  const plannedCompanies = new Set(
    db.prepare("SELECT company_key FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ('queued', 'ready', 'needs_you')").all(userKey).map((r) => r.company_key),
  );

  transaction(db, () => {
    for (const card of cards) {
      if (card.score < settings.minScore) {
        counts.belowCutoff += 1;
        continue;
      }
      if (existing.get(userKey, card.id)) {
        counts.alreadyPlanned += 1;
        continue;
      }
      const key = companyKey(card.company);
      const auto = AUTO_APPLY_ATS.includes(card.ats);
      let status = auto ? "queued" : "todo";
      let reason = auto ? "Waiting for the form check" : ACCOUNT_ATS_LABEL[card.ats] || "This job system isn't supported for auto-apply";
      const recent = recentAtCompany.get(userKey, key, cooldownCutoff);
      if (recent) {
        status = "skipped";
        reason = `You applied to ${recent.company} on ${recent.applied_at.slice(0, 10)} (one application per company every ${settings.companyCooldownDays} days)`;
        counts.skippedCompany += 1;
      } else if (auto && plannedCompanies.has(key)) {
        status = "skipped";
        reason = `Another ${card.company} job is already in your queue`;
        counts.skippedCompany += 1;
      }
      const result = insert.run(userKey, card.id, card.company, key, card.title, card.url, card.ats, card.mode, card.score, auto ? "auto" : "manual", status, reason, stamp, stamp);
      logEvent(db, Number(result.lastInsertRowid), "planned", `${status}: ${reason}`);
      if (status !== "skipped") {
        counts[auto ? "auto" : "manual"] += 1;
        if (auto) plannedCompanies.add(key);
      }
      counts.added += 1;
    }
    // Postings that closed since they were queued.
    const closed = db
      .prepare(
        `SELECT a.id FROM applications a JOIN jobs j ON j.id = a.job_id
         WHERE a.user_key = ? AND a.status IN ('queued', 'ready', 'needs_you', 'todo') AND j.status = 'closed'`,
      )
      .all(userKey);
    for (const row of closed) {
      db.prepare("UPDATE applications SET status = 'closed', reason = 'The posting was taken down', updated_at = ? WHERE id = ?").run(stamp, row.id);
      logEvent(db, row.id, "closed", "Posting no longer open");
      counts.closed += 1;
    }
  });
  return counts;
}

// Status changes a person can make from the UI. The agent's own transitions
// (ready, needs_you, applied after a confirmed submit) live in formReader.js
// and recordSubmitted.
const MANUAL_TRANSITIONS = {
  todo: ["applied", "skipped"],
  queued: ["skipped"],
  ready: ["skipped"],
  needs_you: ["skipped", "applied"],
  skipped: ["todo", "queued"],
  applied: ["todo"],
  failed: ["skipped", "queued"],
};

function setApplicationStatus(db, userKey, id, status) {
  const row = db.prepare("SELECT * FROM applications WHERE id = ? AND user_key = ?").get(id, userKey);
  if (!row) throw Object.assign(new Error("Application not found"), { status: 404 });
  const allowed = MANUAL_TRANSITIONS[row.status] || [];
  let next = status;
  // Un-skipping returns a job to the lane it belongs to.
  if (status === "restore") next = row.lane === "auto" ? "queued" : "todo";
  if (!allowed.includes(next)) throw Object.assign(new Error(`Can't change ${row.status} to ${status}`), { status: 400 });
  const stamp = now();
  db.prepare("UPDATE applications SET status = ?, reason = ?, updated_at = ?, applied_at = ? WHERE id = ?").run(
    next,
    next === "applied" ? "You marked this as applied" : next === "skipped" ? "You skipped this job" : row.reason,
    stamp,
    next === "applied" ? stamp : null,
    id,
  );
  logEvent(db, id, `marked_${next}`, "by you");
  return db.prepare("SELECT * FROM applications WHERE id = ?").get(id);
}

// Phase 3: you pressed Submit in the agent's window and the site confirmed it.
// Short answers you typed into fields the agent couldn't fill go to the answer
// bank, so the same question is filled next time.
function recordSubmitted(db, userKey, id, { screenshot = null, learned = [] } = {}) {
  const stamp = now();
  transaction(db, () => {
    db.prepare("UPDATE applications SET status = 'applied', reason = ?, applied_at = ?, updated_at = ?, screenshot_path = COALESCE(?, screenshot_path), error = NULL WHERE id = ? AND user_key = ?").run(
      "You submitted it in the agent's window; the site confirmed it",
      stamp,
      stamp,
      screenshot,
      id,
      userKey,
    );
    logEvent(db, id, "applied", "Submitted by you after the agent filled the form");
    for (const { question, answer } of learned) saveAnswer(db, userKey, question, answer);
    if (learned.length) logEvent(db, id, "answers_learned", learned.map((item) => item.question).join(" | "));
  });
}

// Other ends of a fill: the form said the job is closed, or a bot check never
// cleared (the job moves to "Apply yourself").
function recordFillOutcome(db, id, outcome, reason) {
  const stamp = now();
  if (outcome === "closed") db.prepare("UPDATE applications SET status = 'closed', reason = ?, updated_at = ? WHERE id = ?").run(reason, stamp, id);
  else db.prepare("UPDATE applications SET lane = 'manual', status = 'todo', reason = ?, updated_at = ? WHERE id = ?").run(reason, stamp, id);
  logEvent(db, id, outcome === "closed" ? "closed" : "bot_check", reason);
}

// ---------- outcomes: what happened after you applied ----------
// This is the real proof-of-work data: applications -> interviews -> offers.
// Separate from `status` (which tracks the apply pipeline itself) so marking
// an outcome never interferes with auto-apply's own state machine.
const OUTCOMES = ["interview", "offer", "rejected", "ghosted"];
const OUTCOME_LABEL = { interview: "Interview", offer: "Offer", rejected: "Rejected", ghosted: "No response" };

function setOutcome(db, userKey, id, outcome) {
  const value = outcome === "" || outcome === null ? null : String(outcome);
  if (value !== null && !OUTCOMES.includes(value)) throw Object.assign(new Error(`Outcome must be one of ${OUTCOMES.join(", ")}`), { status: 400 });
  const row = db.prepare("SELECT id, status FROM applications WHERE id = ? AND user_key = ?").get(id, userKey);
  if (!row) throw Object.assign(new Error("Application not found"), { status: 404 });
  if (value !== null && row.status !== "applied") throw Object.assign(new Error("Only applications you've actually sent can have an outcome"), { status: 400 });
  const stamp = now();
  db.prepare("UPDATE applications SET outcome = ?, outcome_at = ?, updated_at = ? WHERE id = ?").run(value, value ? stamp : null, stamp, id);
  logEvent(db, id, "outcome", value ? OUTCOME_LABEL[value] : "cleared");
  return db.prepare("SELECT * FROM applications WHERE id = ?").get(id);
}

// The numbers that make this tool's results real: how many applications went
// out, how many turned into a response, and how fast. Used on the Auto-apply
// page and is exactly the data behind a resume line like "N applications, M
// interviews" — it's only true once this reflects real usage.
function applicationStats(db, userKey) {
  const applied = db.prepare("SELECT applied_at, outcome FROM applications WHERE user_key = ? AND status = 'applied'").all(userKey);
  const byOutcome = { interview: 0, offer: 0, rejected: 0, ghosted: 0, pending: 0 };
  for (const row of applied) byOutcome[row.outcome && OUTCOMES.includes(row.outcome) ? row.outcome : "pending"] += 1;
  const dates = applied.map((row) => row.applied_at).filter(Boolean).sort();
  const respondedTo = byOutcome.interview + byOutcome.offer + byOutcome.rejected;
  return {
    applied: applied.length,
    byOutcome,
    responseRate: applied.length ? Math.round((respondedTo / applied.length) * 100) : 0,
    interviewRate: applied.length ? Math.round(((byOutcome.interview + byOutcome.offer) / applied.length) * 100) : 0,
    firstAppliedAt: dates[0] || null,
    daysActive: dates.length ? Math.max(1, Math.ceil((Date.now() - new Date(dates[0]).getTime()) / 86400000)) : 0,
  };
}

function listApplications(db, userKey) {
  const rows = db.prepare("SELECT * FROM applications WHERE user_key = ? ORDER BY score DESC, created_at DESC").all(userKey);
  const counts = {};
  for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;
  const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  return {
    rows: rows.map(({ questions_json, answers_json, ...row }) => ({
      ...row,
      questions: questions_json ? JSON.parse(questions_json) : null,
      answers: answers_json ? JSON.parse(answers_json) : null,
    })),
    counts,
    appliedToday: rows.filter((row) => row.status === "applied" && row.applied_at >= today).length,
    stats: applicationStats(db, userKey),
  };
}

function applicationEvents(db, userKey, id) {
  const row = db.prepare("SELECT id FROM applications WHERE id = ? AND user_key = ?").get(id, userKey);
  if (!row) return [];
  return db.prepare("SELECT at, type, detail FROM application_events WHERE application_id = ? ORDER BY at").all(id);
}

// ---------- answer bank ----------

function questionKey(question = "") {
  return String(question).toLowerCase().replace(/\*/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 200);
}

function saveAnswer(db, userKey, question, answer) {
  const key = questionKey(question);
  if (!key || !String(answer || "").trim()) throw Object.assign(new Error("Question and answer are required"), { status: 400 });
  db.prepare(
    `INSERT INTO answer_bank (user_key, question_key, question, answer, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_key, question_key) DO UPDATE SET answer = excluded.answer, question = excluded.question, updated_at = excluded.updated_at`,
  ).run(userKey, key, String(question).slice(0, 500), String(answer).slice(0, 4000), now());
}

function listAnswers(db, userKey) {
  return db.prepare("SELECT question, answer, updated_at FROM answer_bank WHERE user_key = ? ORDER BY updated_at DESC").all(userKey);
}

function deleteAnswer(db, userKey, question) {
  db.prepare("DELETE FROM answer_bank WHERE user_key = ? AND question_key = ?").run(userKey, questionKey(question));
}

module.exports = {
  ACCOUNT_ATS_LABEL,
  AUTO_APPLY_ATS,
  DEFAULT_SETTINGS,
  OUTCOMES,
  OUTCOME_LABEL,
  PROFILE_FIELDS,
  applicationEvents,
  applicationStats,
  deleteAnswer,
  getApplyProfile,
  getApplySettings,
  listAnswers,
  listApplications,
  logApplicationEvent: logEvent,
  planApplications,
  profileCompleteness,
  questionKey,
  recordFillOutcome,
  recordSubmitted,
  resumeInfo,
  saveAnswer,
  saveApplyProfile,
  saveResumeFile,
  setApplicationStatus,
  setOutcome,
};
