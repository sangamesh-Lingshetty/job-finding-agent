"use strict";

// Auto-apply data layer: the apply profile (facts forms ask for), the queue of
// applications built from your matches, their status history, and the answer
// bank. Nothing here opens a browser or submits anything (see lib/filler.js).
// Every function takes the owner store (lib/store.js): your local database, or
// Turso when configured, so the laptop and the live site share one record.

const fs = require("node:fs");
const path = require("node:path");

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
  zoho: "Zoho Recruit form not supported yet",
  freshteam: "Freshteam form not supported yet",
};
// Jobs found on a remote-job site link to that site, not to a form the agent can fill.
const FEED_ATS_NAMES = { himalayas: "Himalayas", jobicy: "Jobicy", remoteok: "Remote OK", remotive: "Remotive", weworkremotely: "We Work Remotely", hn: "Hacker News", realworkfromanywhere: "Real Work From Anywhere" };
for (const [ats, name] of Object.entries(FEED_ATS_NAMES)) ACCOUNT_ATS_LABEL[ats] = `Found on ${name}: apply through their link`;

// autoSubmit: the apply worker sends an application on its own only when this
// is on (you switch it on in Auto-apply) and every required answer is yours.
// minScore: matches scoring this or more join the auto-apply queue. 60, not 70:
// measured on one real profile (2026-11-18), 70+ left 5 jobs on systems the agent
// can fill and 60+ left 15; every form still needs all answers to be yours.
const DEFAULT_SETTINGS = { minScore: 60, dailyCap: 12, companyCooldownDays: 90, autoSubmit: false };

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
  { key: "knowsEmployees", label: "Do you know anyone working at the companies you apply to?", group: "answers", type: "select", options: ["no", "yes"] },
  { key: "veteran", label: "Have you served in the military (veteran)?", group: "answers", type: "select", options: ["no", "yes"] },
  // Education: asked on many forms (university, year, CGPA).
  { key: "university", label: "University / college", group: "education", placeholder: "Visvesvaraya Technological University" },
  { key: "degree", label: "Degree and field", group: "education", placeholder: "B.E. Computer Science" },
  { key: "graduationYear", label: "Graduation year", group: "education", type: "number", placeholder: "2023" },
  { key: "cgpa", label: "CGPA (10-point scale)", group: "education", type: "number", placeholder: "8.2" },
  // One-time permissions that let the agent finish forms without you.
  { key: "acceptConsents", label: "Agree to standard privacy notices and acknowledgements on application forms (and type your name where a form asks you to sign)", group: "agent", type: "select", options: ["no", "yes"] },
  { key: "readCodes", label: "Read the security codes job sites email you (Greenhouse) from your Gmail and type them in", group: "agent", type: "select", options: ["no", "yes"] },
  { key: "aiAnswers", label: "Let the agent write answers to open questions (\"Why us?\", \"Your experience with...\") from your resume, using a free AI model", group: "agent", type: "select", options: ["no", "yes"] },
];

const now = () => new Date().toISOString();
const companyKey = (name = "") => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "");

// ---------- settings + apply profile ----------

async function getSetting(store, userKey, key, fallback) {
  const row = await store.get("SELECT value_json FROM user_settings WHERE user_key = ? AND key = ?", [userKey, key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json);
  } catch (_) {
    return fallback;
  }
}

async function setSetting(store, userKey, key, value) {
  await store.run(
    `INSERT INTO user_settings (user_key, key, value_json, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_key, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [userKey, key, JSON.stringify(value), now()],
  );
}

async function getApplySettings(store, userKey) {
  return { ...DEFAULT_SETTINGS, ...(await getSetting(store, userKey, "applySettings", {})) };
}

async function saveApplySettings(store, userKey, input = {}) {
  const current = await getApplySettings(store, userKey);
  const next = { ...current };
  if (input.autoSubmit !== undefined) next.autoSubmit = input.autoSubmit === true || input.autoSubmit === "true";
  if (input.dailyCap !== undefined) {
    const cap = Number(input.dailyCap);
    if (!Number.isInteger(cap) || cap < 1 || cap > 30) throw Object.assign(new Error("Daily limit must be between 1 and 30"), { status: 400 });
    next.dailyCap = cap;
  }
  // Which matches go to the auto-apply queue: a lower bar means more applications.
  if (input.minScore !== undefined) {
    const score = Number(input.minScore);
    if (!Number.isInteger(score) || score < 50 || score > 95) throw Object.assign(new Error("Minimum match score must be between 50 and 95"), { status: 400 });
    next.minScore = score;
  }
  // The score is stored only once you choose one; until then the default applies,
  // so a better default reaches everyone who never changed it.
  // Where applications are sent from: "cloud" (GitHub, the default) or "laptop"
  // (your own connection, set by `run.js schedule-apply`).
  if (input.runner !== undefined) {
    if (!["cloud", "laptop"].includes(input.runner)) throw Object.assign(new Error("Runner must be cloud or laptop"), { status: 400 });
    next.runner = input.runner;
  }
  const stored = await getSetting(store, userKey, "applySettings", {});
  const saved = { autoSubmit: next.autoSubmit, dailyCap: next.dailyCap };
  if (input.minScore !== undefined || stored.minScore !== undefined) saved.minScore = next.minScore;
  if (next.runner) saved.runner = next.runner;
  await setSetting(store, userKey, "applySettings", saved);
  return next;
}

// ---------- proof: the confirmation page, saved for each application ----------

async function saveProof(store, userKey, id, buffer) {
  await store.run(
    `INSERT INTO owner_files (user_key, kind, name, mime, bytes, data, updated_at) VALUES (?, ?, ?, 'image/jpeg', ?, ?, ?)
     ON CONFLICT(user_key, kind) DO UPDATE SET data = excluded.data, bytes = excluded.bytes, updated_at = excluded.updated_at`,
    [userKey, `proof:${id}`, `application-${id}.jpg`, buffer.length, buffer, now()],
  );
}

async function proofData(store, userKey, id) {
  const row = await store.get("SELECT mime, data FROM owner_files WHERE user_key = ? AND kind = ?", [userKey, `proof:${Number(id)}`]);
  return row ? { mime: row.mime, data: Buffer.from(row.data) } : null;
}

async function proofIds(store, userKey) {
  const rows = await store.all("SELECT kind FROM owner_files WHERE user_key = ? AND kind LIKE 'proof:%'", [userKey]);
  return new Set(rows.map((row) => Number(row.kind.slice(6))));
}

async function getApplyProfile(store, userKey) {
  return getSetting(store, userKey, "applyProfile", {});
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

async function saveApplyProfile(store, userKey, input) {
  const profile = { ...(await getApplyProfile(store, userKey)), ...cleanProfile(input) };
  // Empty strings in the input clear a field.
  for (const [key, value] of Object.entries(input || {})) if (value === "" || value === null) delete profile[key];
  await setSetting(store, userKey, "applyProfile", profile);
  return profile;
}

// ---------- your resume (stored in the database, so any computer can attach it) ----------

const RESUME_MIME = { ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

async function saveResumeFile(store, userKey, filename, buffer) {
  const ext = path.extname(String(filename)).toLowerCase();
  if (!RESUME_MIME[ext]) throw Object.assign(new Error("Upload your resume as PDF or DOCX"), { status: 400 });
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw Object.assign(new Error("Resume must be under 5 MB"), { status: 400 });
  const name = path.basename(String(filename)).slice(0, 120);
  const at = now();
  await store.run(
    `INSERT INTO owner_files (user_key, kind, name, mime, bytes, data, updated_at) VALUES (?, 'resume', ?, ?, ?, ?, ?)
     ON CONFLICT(user_key, kind) DO UPDATE SET name = excluded.name, mime = excluded.mime, bytes = excluded.bytes, data = excluded.data, updated_at = excluded.updated_at`,
    [userKey, name, RESUME_MIME[ext], buffer.length, buffer, at],
  );
  return { name, bytes: buffer.length, at, mime: RESUME_MIME[ext] };
}

// A resume uploaded before it was stored in the database lived only on disk.
async function importLegacyResume(store, userKey) {
  const legacy = await getSetting(store, userKey, "resumeFile", null);
  if (!legacy?.file || !fs.existsSync(legacy.file)) return null;
  const info = await saveResumeFile(store, userKey, legacy.name || path.basename(legacy.file), fs.readFileSync(legacy.file));
  await store.run("DELETE FROM user_settings WHERE user_key = ? AND key = 'resumeFile'", [userKey]);
  return info;
}

async function resumeInfo(store, userKey) {
  const row = await store.get("SELECT name, mime, bytes, updated_at FROM owner_files WHERE user_key = ? AND kind = 'resume'", [userKey]);
  if (row) return { name: row.name, mime: row.mime, bytes: Number(row.bytes), at: row.updated_at };
  return importLegacyResume(store, userKey);
}

async function resumeData(store, userKey) {
  if (!(await resumeInfo(store, userKey))) return null;
  const row = await store.get("SELECT name, mime, data FROM owner_files WHERE user_key = ? AND kind = 'resume'", [userKey]);
  return row ? { name: row.name, mime: row.mime, data: Buffer.from(row.data) } : null;
}

// The browser filler attaches a file from disk: write the stored resume to a
// local copy (laptop only) and return its path.
async function resumeFilePath(store, userKey) {
  const resume = await resumeData(store, userKey);
  if (!resume) return null;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const dir = path.join(DATA_DIR, "resume-cache");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, resume.name.replace(/[^\w.\- ]+/g, "_"));
  fs.writeFileSync(file, resume.data);
  return { file, name: resume.name };
}

async function profileCompleteness(store, userKey) {
  const profile = await getApplyProfile(store, userKey);
  const resume = await resumeInfo(store, userKey);
  const missing = PROFILE_FIELDS.filter((field) => field.required && !profile[field.key]).map((field) => field.label);
  if (!resume) missing.push("Resume file");
  return { ready: missing.length === 0, missing };
}

// ---------- applications ----------

async function logEvent(store, applicationId, type, detail = "") {
  await store.run("INSERT INTO application_events (application_id, at, type, detail) VALUES (?, ?, ?, ?)", [applicationId, now(), type, String(detail).slice(0, 500)]);
}

// Turns today's matches into the application queue. Existing rows keep their
// status. closedJobIds (from the crawl database, when available) marks queued
// jobs whose posting was taken down.
async function planApplications(store, userKey, cards, { now: nowMs = Date.now(), closedJobIds = null } = {}) {
  // First, so a job you already applied to by hand is never queued again.
  await syncAppliedFromFeedback(store, userKey);
  const settings = await getApplySettings(store, userKey);
  const cooldownCutoff = new Date(nowMs - settings.companyCooldownDays * 86400000).toISOString();
  const counts = { added: 0, auto: 0, manual: 0, skippedCompany: 0, belowCutoff: 0, alreadyPlanned: 0, closed: 0 };
  const stamp = now();

  await store.transaction(async (tx) => {
    // Within one plan, apply to at most one job per company.
    const plannedCompanies = new Set(
      (await tx.all("SELECT company_key FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ('queued', 'ready', 'needs_you')", [userKey])).map((r) => r.company_key),
    );
    const known = new Set((await tx.all("SELECT job_id FROM applications WHERE user_key = ?", [userKey])).map((r) => r.job_id));
    for (const card of cards) {
      if (card.score < settings.minScore) {
        counts.belowCutoff += 1;
        continue;
      }
      if (known.has(card.id)) {
        counts.alreadyPlanned += 1;
        continue;
      }
      const key = companyKey(card.company);
      const auto = AUTO_APPLY_ATS.includes(card.ats);
      let status = auto ? "queued" : "todo";
      let reason = auto ? "Waiting for the form check" : ACCOUNT_ATS_LABEL[card.ats] || "This job system isn't supported for auto-apply";
      const recent = await tx.get(
        "SELECT company, applied_at FROM applications WHERE user_key = ? AND company_key = ? AND status = 'applied' AND applied_at >= ? ORDER BY applied_at DESC LIMIT 1",
        [userKey, key, cooldownCutoff],
      );
      if (recent) {
        status = "skipped";
        reason = `You applied to ${recent.company} on ${recent.applied_at.slice(0, 10)} (one application per company every ${settings.companyCooldownDays} days)`;
        counts.skippedCompany += 1;
      } else if (auto && plannedCompanies.has(key)) {
        status = "skipped";
        reason = `Another ${card.company} job is already in your queue`;
        counts.skippedCompany += 1;
      }
      const result = await tx.run(
        `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at, job_location)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userKey, card.id, card.company, key, card.title, card.url, card.ats, card.mode, card.score, auto ? "auto" : "manual", status, reason, stamp, stamp, card.location || null],
      );
      known.add(card.id);
      await logEvent(tx, result.lastInsertRowid, "planned", `${status}: ${reason}`);
      if (status !== "skipped") {
        counts[auto ? "auto" : "manual"] += 1;
        if (auto) plannedCompanies.add(key);
      }
      counts.added += 1;
    }
    // Postings that closed since they were queued.
    if (closedJobIds?.size) {
      const open = await tx.all("SELECT id, job_id FROM applications WHERE user_key = ? AND status IN ('queued', 'ready', 'needs_you', 'todo')", [userKey]);
      for (const row of open) {
        if (!closedJobIds.has(row.job_id)) continue;
        await tx.run("UPDATE applications SET status = 'closed', reason = 'The posting was taken down', updated_at = ? WHERE id = ?", [stamp, row.id]);
        await logEvent(tx, row.id, "closed", "Posting no longer open");
        counts.closed += 1;
      }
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
  // "Pressed Submit but no confirmation": once you've checked, it's applied.
  failed: ["skipped", "queued", "applied"],
};

async function setApplicationStatus(store, userKey, id, status) {
  const row = await store.get("SELECT * FROM applications WHERE id = ? AND user_key = ?", [id, userKey]);
  if (!row) throw Object.assign(new Error("Application not found"), { status: 404 });
  const allowed = MANUAL_TRANSITIONS[row.status] || [];
  let next = status;
  // Un-skipping returns a job to the lane it belongs to.
  if (status === "restore") next = row.lane === "auto" ? "queued" : "todo";
  if (!allowed.includes(next)) throw Object.assign(new Error(`Can't change ${row.status} to ${status}`), { status: 400 });
  const stamp = now();
  const undoingApplied = row.status === "applied";
  await store.run("UPDATE applications SET status = ?, reason = ?, updated_at = ?, applied_at = ?, outcome = ?, outcome_at = ? WHERE id = ?", [
    next,
    next === "applied" ? "You marked this as applied" : next === "skipped" ? "You skipped this job" : undoingApplied ? "You undid applied" : row.reason,
    stamp,
    next === "applied" ? stamp : null,
    // An outcome only means something for an application that was sent.
    undoingApplied ? null : row.outcome,
    undoingApplied ? null : row.outcome_at,
    id,
  ]);
  await logEvent(store, id, `marked_${next}`, "by you");
  if (next === "applied") await markJobApplied(store, row, true);
  if (undoingApplied) await markJobApplied(store, row, false);
  return store.get("SELECT * FROM applications WHERE id = ?", [id]);
}

// You pressed Submit after the agent filled the form and the site confirmed it.
// Short answers you typed into fields the agent couldn't fill go to the answer
// bank, so the same question is filled next time.
async function recordSubmitted(store, userKey, id, { screenshot = null, learned = [] } = {}) {
  const stamp = now();
  await store.transaction(async (tx) => {
    await tx.run(
      "UPDATE applications SET status = 'applied', reason = ?, applied_at = ?, updated_at = ?, screenshot_path = COALESCE(?, screenshot_path), error = NULL WHERE id = ? AND user_key = ?",
      ["You submitted it after the agent filled the form; the site confirmed it", stamp, stamp, screenshot, id, userKey],
    );
    await logEvent(tx, id, "applied", "Submitted by you after the agent filled the form");
    // A learned answer that can't be kept (no question text) never undoes the record of the application.
    for (const { question, answer } of learned) await saveAnswer(tx, userKey, question, answer).catch(() => {});
    if (learned.length) await logEvent(tx, id, "answers_learned", learned.map((item) => item.question).join(" | "));
  });
  const row = await store.get("SELECT * FROM applications WHERE id = ?", [id]);
  if (row) await markJobApplied(store, row, true);
}

// Other ends of a fill: the form said the job is closed, or a bot check never
// cleared (the job moves to "Apply yourself").
async function recordFillOutcome(store, id, outcome, reason) {
  const stamp = now();
  if (outcome === "closed") await store.run("UPDATE applications SET status = 'closed', reason = ?, updated_at = ? WHERE id = ?", [reason, stamp, id]);
  else await store.run("UPDATE applications SET lane = 'manual', status = 'todo', reason = ?, updated_at = ? WHERE id = ?", [reason, stamp, id]);
  await logEvent(store, id, outcome === "closed" ? "closed" : "bot_check", reason);
}

// ---------- one record of "applied", wherever you clicked it ----------
// "Applied" on the Jobs page (the feedback table) and "applied" here are the
// same fact. Mirror the Jobs page into this table so the numbers, the
// one-application-per-company rule and the auto-apply queue all see every
// application. Without it, a job you applied to by hand stays queued here and
// auto-apply could send a second application. Undoing it on the Jobs page
// undoes only what this mirror set.
const FROM_JOBS_PAGE = "You applied from the Jobs page";

async function syncAppliedFromFeedback(store, userKey) {
  const marked = await store.all("SELECT job_id, at, company, title, url, ats, mode, location FROM marks WHERE user_key = ? AND action = 'applied'", [userKey]);
  const markedIds = new Set(marked.map((item) => item.job_id));
  const stamp = now();
  let changed = 0;
  await store.transaction(async (tx) => {
    for (const item of marked) {
      const row = await tx.get("SELECT id, status FROM applications WHERE user_key = ? AND job_id = ?", [userKey, item.job_id]);
      if (row?.status === "applied") continue;
      let id = row?.id;
      if (id) {
        await tx.run("UPDATE applications SET status = 'applied', applied_at = ?, reason = ?, updated_at = ? WHERE id = ?", [item.at, FROM_JOBS_PAGE, stamp, id]);
      } else {
        id = (
          await tx.run(
            `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at, applied_at, job_location)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'manual', 'applied', ?, ?, ?, ?, ?)`,
            [userKey, item.job_id, item.company, companyKey(item.company), item.title, item.url, item.ats, item.mode, FROM_JOBS_PAGE, stamp, stamp, item.at, item.location],
          )
        ).lastInsertRowid;
      }
      await logEvent(tx, id, "applied", "Marked applied on the Jobs page");
      changed += 1;
    }
    const mirrored = await tx.all("SELECT id, job_id, lane FROM applications WHERE user_key = ? AND status = 'applied' AND reason = ?", [userKey, FROM_JOBS_PAGE]);
    for (const row of mirrored) {
      if (markedIds.has(row.job_id)) continue;
      await tx.run("UPDATE applications SET status = ?, applied_at = NULL, outcome = NULL, outcome_at = NULL, reason = ?, updated_at = ? WHERE id = ?", [
        row.lane === "auto" ? "queued" : "todo",
        "Applied mark removed on the Jobs page",
        stamp,
        row.id,
      ]);
      await logEvent(tx, row.id, "unapplied", "Applied mark removed on the Jobs page");
      changed += 1;
    }
  });
  return changed;
}

// The other direction: an application sent from here also marks the job
// Applied on the Jobs page, so it leaves your daily list and isn't suggested again.
async function markJobApplied(store, application, applied) {
  const userKey = application.user_key;
  const current = await store.get("SELECT action FROM marks WHERE user_key = ? AND job_id = ?", [userKey, application.job_id]);
  if (applied) {
    if (current?.action === "applied") return;
    await store.run(
      `INSERT INTO marks (user_key, job_id, action, company, title, at, url, ats, mode, location) VALUES (?, ?, 'applied', ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_key, job_id) DO UPDATE SET action = 'applied', at = excluded.at`,
      [userKey, application.job_id, application.company, application.title, now(), application.url, application.ats, application.mode, application.job_location || null],
    );
  } else if (current?.action === "applied") {
    await store.run("DELETE FROM marks WHERE user_key = ? AND job_id = ?", [userKey, application.job_id]);
  }
}

// ---------- outcomes: what happened after you applied ----------
// This is the real proof-of-work data: applications -> interviews -> offers.
// Separate from `status` (which tracks the apply pipeline itself) so marking
// an outcome never interferes with auto-apply's own state machine.
const OUTCOMES = ["interview", "offer", "rejected", "ghosted"];
const OUTCOME_LABEL = { interview: "Interview", offer: "Offer", rejected: "Rejected", ghosted: "No response" };

async function setOutcome(store, userKey, id, outcome) {
  const value = outcome === "" || outcome === null ? null : String(outcome);
  if (value !== null && !OUTCOMES.includes(value)) throw Object.assign(new Error(`Outcome must be one of ${OUTCOMES.join(", ")}`), { status: 400 });
  const row = await store.get("SELECT id, status FROM applications WHERE id = ? AND user_key = ?", [id, userKey]);
  if (!row) throw Object.assign(new Error("Application not found"), { status: 404 });
  if (value !== null && row.status !== "applied") throw Object.assign(new Error("Only applications you've actually sent can have an outcome"), { status: 400 });
  const stamp = now();
  await store.run("UPDATE applications SET outcome = ?, outcome_at = ?, updated_at = ? WHERE id = ?", [value, value ? stamp : null, stamp, id]);
  await logEvent(store, id, "outcome", value ? OUTCOME_LABEL[value] : "cleared");
  return store.get("SELECT * FROM applications WHERE id = ?", [id]);
}

// The numbers that make this tool's results real: how many applications went
// out, how many turned into a response, and how fast. Used on the Auto-apply
// page and is exactly the data behind a resume line like "N applications, M
// interviews" — it's only true once this reflects real usage.
async function applicationStats(store, userKey) {
  const applied = await store.all("SELECT applied_at, outcome FROM applications WHERE user_key = ? AND status = 'applied'", [userKey]);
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

async function listApplications(store, userKey) {
  const rows = await store.all("SELECT * FROM applications WHERE user_key = ? ORDER BY COALESCE(score, -1) DESC, created_at DESC", [userKey]);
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
    stats: await applicationStats(store, userKey),
  };
}

async function applicationEvents(store, userKey, id) {
  const row = await store.get("SELECT id FROM applications WHERE id = ? AND user_key = ?", [id, userKey]);
  if (!row) return [];
  return store.all("SELECT at, type, detail FROM application_events WHERE application_id = ? ORDER BY at", [id]);
}

// ---------- answer bank ----------

function questionKey(question = "") {
  return String(question).toLowerCase().replace(/\*/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 200);
}

async function saveAnswer(store, userKey, question, answer) {
  const key = questionKey(question);
  if (!key || !String(answer || "").trim()) throw Object.assign(new Error("Question and answer are required"), { status: 400 });
  // A dropdown's placeholder ("Select...") isn't a question: an answer saved under
  // it would be typed into every unlabeled dropdown on every form.
  if (/^(?:select|choose|pick|please (?:select|choose)|select an? (?:option|answer)|-+)$/.test(key)) {
    throw Object.assign(new Error("That field has no question text, so its answer can't be reused. Answer it on the company's form."), { status: 400 });
  }
  await store.run(
    `INSERT INTO answer_bank (user_key, question_key, question, answer, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_key, question_key) DO UPDATE SET answer = excluded.answer, question = excluded.question, updated_at = excluded.updated_at`,
    [userKey, key, String(question).slice(0, 500), String(answer).slice(0, 4000), now()],
  );
}

async function listAnswers(store, userKey) {
  return store.all("SELECT question, answer, updated_at FROM answer_bank WHERE user_key = ? ORDER BY updated_at DESC", [userKey]);
}

async function answerBankMap(store, userKey) {
  return new Map((await store.all("SELECT question_key, answer FROM answer_bank WHERE user_key = ?", [userKey])).map((row) => [row.question_key, row.answer]));
}

async function deleteAnswer(store, userKey, question) {
  await store.run("DELETE FROM answer_bank WHERE user_key = ? AND question_key = ?", [userKey, questionKey(question)]);
}

module.exports = {
  ACCOUNT_ATS_LABEL,
  AUTO_APPLY_ATS,
  DEFAULT_SETTINGS,
  OUTCOMES,
  OUTCOME_LABEL,
  PROFILE_FIELDS,
  answerBankMap,
  applicationEvents,
  applicationStats,
  deleteAnswer,
  getApplyProfile,
  getApplySettings,
  getSetting,
  listAnswers,
  listApplications,
  logApplicationEvent: logEvent,
  planApplications,
  profileCompleteness,
  proofData,
  proofIds,
  questionKey,
  saveApplySettings,
  saveProof,
  recordFillOutcome,
  recordSubmitted,
  resumeData,
  resumeFilePath,
  resumeInfo,
  saveAnswer,
  saveApplyProfile,
  saveResumeFile,
  setApplicationStatus,
  setOutcome,
  setSetting,
  syncAppliedFromFeedback,
};
