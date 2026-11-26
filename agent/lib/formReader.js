"use strict";

// Phase 2: read each queued job's form, then sort every question into
// "answered from your facts" or "needs you". Still never submits anything.

const apps = require("./applications");
const { classifyForm } = require("./questions");
const { launchBrowser, readGreenhouse, readInBrowser } = require("./forms");

const now = () => new Date().toISOString();

// Re-sorts every read form against the current profile and answer bank.
async function reclassify(store, userKey) {
  const profile = await apps.getApplyProfile(store, userKey);
  const resume = await apps.resumeInfo(store, userKey);
  const answerBank = await apps.answerBankMap(store, userKey);
  const saved = await apps.getSetting(store, userKey, "searchAnswers", {}).catch(() => ({}));
  const skills = [...(saved?.skillsPrimary || []), ...(saved?.skillsSecondary || [])];
  const rows = await store.all(
    "SELECT * FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ('ready', 'needs_you') AND questions_json IS NOT NULL",
    [userKey],
  );
  let ready = 0;
  for (const row of rows) {
    const form = JSON.parse(row.questions_json);
    if (!form.questions?.length) continue;
    const result = classifyForm(form.questions, { profile, resume, answerBank, skills, job: { company: row.company, location: row.job_location || "", mode: row.mode } });
    // Sorting the questions can't see what only the browser found: your answer
    // exists but the form wouldn't take it (a dropdown without that choice, a
    // number-only field). Those stay "needs you" until the next browser attempt.
    const stuck = new Set(form.fill?.unfilled || []);
    const whyOf = new Map((form.fill?.needs || []).map((item) => [item.label, item.why]));
    const stuckItems = [];
    for (const item of result.items) {
      // (The filler lists only fields that block sending, so an optional resume
      // field whose upload failed counts too: nothing goes without your resume.)
      if (item.status !== "answered" || !stuck.has(item.label)) continue;
      item.status = "needs_you";
      item.need = whyOf.get(item.label) || "The form wouldn't take your saved answer";
      stuckItems.push(item);
    }
    if (stuckItems.length) {
      result.needsYou = result.items.filter((i) => i.status === "needs_you").map((i) => i.label);
      result.answered = result.items.filter((i) => i.status === "answered").length;
      result.ready = false;
    }
    const status = result.ready ? "ready" : "needs_you";
    const parts = [];
    if (result.missingFacts.length) parts.push(`Add to your apply profile: ${result.missingFacts.join(", ")}`);
    if (stuckItems.length) parts.push(`The form wouldn't take your answer for ${stuckItems.slice(0, 2).map((i) => i.label).join(", ")}${stuckItems.length > 2 ? "…" : ""}: ${stuckItems[0].need}`);
    const onlyYou = result.needsYou.length - stuckItems.length;
    if (onlyYou > 0) parts.push(`${onlyYou} question${onlyYou === 1 ? "" : "s"} only you can answer`);
    if (form.captcha) parts.push("Form has a CAPTCHA, so you may need to finish it yourself");
    const reason = result.ready
      ? `All ${result.answered} questions answered from your facts${form.captcha ? " (form has a CAPTCHA)" : ""}`
      : parts.join(". ");
    if (status !== row.status) await apps.logApplicationEvent(store, row.id, status === "ready" ? "ready" : "needs_you", reason);
    await store.run("UPDATE applications SET status = ?, reason = ?, answers_json = ?, updated_at = ? WHERE id = ?", [status, reason, JSON.stringify(result), now(), row.id]);
    if (status === "ready") ready += 1;
  }
  return { checked: rows.length, ready };
}

// browser: false (the live site) reads only what needs no browser: Greenhouse
// forms through its public API. The rest wait for the laptop or the extension.
async function readQueuedForms(store, userKey, { limit = 12, includeRead = false, log = console.log, browser: canBrowse = true } = {}) {
  const statuses = includeRead ? "('queued', 'ready', 'needs_you')" : "('queued')";
  const atsFilter = canBrowse ? "" : "AND ats = 'greenhouse'";
  const targets = await store.all(`SELECT * FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ${statuses} ${atsFilter} ORDER BY score DESC LIMIT ?`, [userKey, limit]);
  const stats = { read: 0, failed: 0, closed: 0 };
  if (!targets.length) return { ...stats, ...(await reclassify(store, userKey)) };
  let browser = null;
  try {
    for (const app of targets) {
      try {
        let form;
        if (app.ats === "greenhouse") form = await readGreenhouse(app, { detail_ref: app.detail_ref, location: app.job_location });
        else {
          browser = browser || (await launchBrowser());
          form = await readInBrowser(browser, app);
        }
        if (form.closed) {
          await store.run("UPDATE applications SET status = 'closed', reason = 'The form says this job is closed', updated_at = ? WHERE id = ?", [now(), app.id]);
          await apps.logApplicationEvent(store, app.id, "closed", "Form page says the job is closed");
          stats.closed += 1;
          continue;
        }
        if (form.blocked) {
          // Bot checks are never bypassed: hand the job to you.
          await store.run("UPDATE applications SET lane = 'manual', status = 'todo', reason = ?, updated_at = ? WHERE id = ?", [
            `${app.ats === "smartrecruiters" ? "SmartRecruiters" : "This site"} shows a bot check before the form, so apply yourself`,
            now(),
            app.id,
          ]);
          await apps.logApplicationEvent(store, app.id, "bot_check", "Bot check instead of the form; moved to apply yourself");
          stats.blocked = (stats.blocked || 0) + 1;
          log(`  ${app.company}: bot check, moved to apply yourself`);
          continue;
        }
        if (!form.questions.length) throw new Error("No form fields found on the apply page");
        await store.run("UPDATE applications SET questions_json = ?, status = 'needs_you', updated_at = ? WHERE id = ?", [
          JSON.stringify({ questions: form.questions, method: form.method, captcha: form.captcha, formUrl: form.formUrl, readAt: now() }),
          now(),
          app.id,
        ]);
        await apps.logApplicationEvent(store, app.id, "form_read", `${form.questions.length} questions via ${form.method}${form.captcha ? ", CAPTCHA present" : ""}`);
        stats.read += 1;
        log(`  read ${app.company}: ${form.questions.length} questions (${form.method})`);
      } catch (error) {
        stats.failed += 1;
        await store.run("UPDATE applications SET status = 'failed', reason = ?, error = ?, updated_at = ? WHERE id = ?", [
          "Couldn't read the application form",
          String(error.message).slice(0, 300),
          now(),
          app.id,
        ]);
        await apps.logApplicationEvent(store, app.id, "form_read_failed", error.message);
        log(`  failed ${app.company}: ${error.message.split("\n")[0]}`);
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return { ...stats, ...(await reclassify(store, userKey)) };
}

module.exports = { readQueuedForms, reclassify };
