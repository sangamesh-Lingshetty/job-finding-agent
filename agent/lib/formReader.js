"use strict";

// Phase 2: read each queued job's form, then sort every question into
// "answered from your facts" or "needs you". Still never submits anything.

const apps = require("./applications");
const { classifyForm } = require("./questions");
const { launchBrowser, readGreenhouse, readInBrowser } = require("./forms");

const now = () => new Date().toISOString();

function logEvent(db, id, type, detail) {
  db.prepare("INSERT INTO application_events (application_id, at, type, detail) VALUES (?, ?, ?, ?)").run(id, now(), type, String(detail || "").slice(0, 500));
}

function answerBankMap(db, userKey) {
  return new Map(
    db.prepare("SELECT question_key, answer FROM answer_bank WHERE user_key = ?").all(userKey).map((row) => [row.question_key, row.answer]),
  );
}

// Re-sorts every read form against the current profile and answer bank.
function reclassify(db, userKey) {
  const profile = apps.getApplyProfile(db, userKey);
  const resume = apps.resumeInfo(db, userKey);
  const answerBank = answerBankMap(db, userKey);
  const rows = db
    .prepare(
      `SELECT a.*, j.location AS job_location FROM applications a LEFT JOIN jobs j ON j.id = a.job_id
       WHERE a.user_key = ? AND a.lane = 'auto' AND a.status IN ('ready', 'needs_you') AND a.questions_json IS NOT NULL`,
    )
    .all(userKey);
  const update = db.prepare("UPDATE applications SET status = ?, reason = ?, answers_json = ?, updated_at = ? WHERE id = ?");
  let ready = 0;
  for (const row of rows) {
    const form = JSON.parse(row.questions_json);
    const result = classifyForm(form.questions, { profile, resume, answerBank, job: { company: row.company, location: row.job_location || "", mode: row.mode } });
    const status = result.ready ? "ready" : "needs_you";
    const parts = [];
    if (result.missingFacts.length) parts.push(`Add to your apply profile: ${result.missingFacts.join(", ")}`);
    if (result.needsYou.length) parts.push(`${result.needsYou.length} question${result.needsYou.length === 1 ? "" : "s"} only you can answer`);
    if (form.captcha) parts.push("Form has a CAPTCHA, so you may need to finish it yourself");
    const reason = result.ready
      ? `All ${result.answered} questions answered from your facts${form.captcha ? " (form has a CAPTCHA)" : ""}`
      : parts.join(". ");
    if (status !== row.status) logEvent(db, row.id, status === "ready" ? "ready" : "needs_you", reason);
    update.run(status, reason, JSON.stringify(result), now(), row.id);
    if (status === "ready") ready += 1;
  }
  return { checked: rows.length, ready };
}

async function readQueuedForms(db, userKey, { limit = 12, includeRead = false, log = console.log } = {}) {
  const statuses = includeRead ? "('queued', 'ready', 'needs_you')" : "('queued')";
  const targets = db
    .prepare(`SELECT * FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ${statuses} ORDER BY score DESC LIMIT ?`)
    .all(userKey, limit);
  const stats = { read: 0, failed: 0, closed: 0 };
  if (!targets.length) return { ...stats, ...reclassify(db, userKey) };
  let browser = null;
  try {
    for (const app of targets) {
      const job = db.prepare("SELECT detail_ref, location FROM jobs WHERE id = ?").get(app.job_id);
      try {
        let form;
        if (app.ats === "greenhouse") form = await readGreenhouse(app, job);
        else {
          browser = browser || (await launchBrowser());
          form = await readInBrowser(browser, app);
        }
        if (form.closed) {
          db.prepare("UPDATE applications SET status = 'closed', reason = 'The form says this job is closed', updated_at = ? WHERE id = ?").run(now(), app.id);
          logEvent(db, app.id, "closed", "Form page says the job is closed");
          stats.closed += 1;
          continue;
        }
        if (form.blocked) {
          // Bot checks are never bypassed: hand the job to you.
          db.prepare("UPDATE applications SET lane = 'manual', status = 'todo', reason = ?, updated_at = ? WHERE id = ?").run(
            `${app.ats === "smartrecruiters" ? "SmartRecruiters" : "This site"} shows a bot check before the form, so apply yourself`,
            now(),
            app.id,
          );
          logEvent(db, app.id, "bot_check", "Bot check instead of the form; moved to apply yourself");
          stats.blocked = (stats.blocked || 0) + 1;
          log(`  ${app.company}: bot check, moved to apply yourself`);
          continue;
        }
        if (!form.questions.length) throw new Error("No form fields found on the apply page");
        db.prepare("UPDATE applications SET questions_json = ?, status = 'needs_you', updated_at = ? WHERE id = ?").run(
          JSON.stringify({ questions: form.questions, method: form.method, captcha: form.captcha, formUrl: form.formUrl, readAt: now() }),
          now(),
          app.id,
        );
        logEvent(db, app.id, "form_read", `${form.questions.length} questions via ${form.method}${form.captcha ? ", CAPTCHA present" : ""}`);
        stats.read += 1;
        log(`  read ${app.company}: ${form.questions.length} questions (${form.method})`);
      } catch (error) {
        stats.failed += 1;
        db.prepare("UPDATE applications SET status = 'failed', reason = ?, error = ?, updated_at = ? WHERE id = ?").run(
          "Couldn't read the application form",
          String(error.message).slice(0, 300),
          now(),
          app.id,
        );
        logEvent(db, app.id, "form_read_failed", error.message);
        log(`  failed ${app.company}: ${error.message.split("\n")[0]}`);
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return { ...stats, ...reclassify(db, userKey) };
}

module.exports = { readQueuedForms, reclassify };
