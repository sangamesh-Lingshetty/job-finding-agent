"use strict";

// The apply worker: goes through your auto-apply queue in a headless browser,
// on whatever machine runs it (GitHub Actions for the live site, or your
// laptop), and for each job:
//
//   every required question answered from your facts  -> submits (if Auto-submit
//                                                         is on), checks the
//                                                         confirmation, saves proof
//   anything it can't answer                           -> "Needs you" with the
//                                                         exact questions
//   job closed / bot check / CAPTCHA challenge          -> closed / Apply yourself
//
// Never invents an answer, never solves a CAPTCHA, never logs in. Stops at the
// daily limit and after 3 failures in a row. Writes everything to the owner
// store, so the live site and your laptop show the result.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const apps = require("./applications");
const { reclassify } = require("./formReader");

const ORDER = { ready: 0, queued: 1, needs_you: 2 };
const now = () => new Date().toISOString();

async function appliedToday(store, userKey) {
  const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  return Number((await store.get("SELECT COUNT(*) AS n FROM applications WHERE user_key = ? AND status = 'applied' AND applied_at >= ?", [userKey, today])).n);
}

// dryRun: fill and report, never submit (even with Auto-submit on).
async function runApplyWorker(store, userKey, options = {}) {
  const startedAt = now();
  const log = options.log || console.log;
  // The page shows this while a run is going: alive, how far, which company.
  const progress = (extra = {}) => apps.setSetting(store, userKey, "applyProgress", { startedAt, updatedAt: now(), total: 0, done: 0, current: "", ...extra }).catch(() => {});
  await progress({ current: "Starting up" });
  try {
    return await runQueue(store, userKey, { ...options, log }, startedAt, progress);
  } catch (error) {
    // Never leave the page on "Applying…" for a run that has died.
    const run = { startedAt, finishedAt: now(), submit: false, note: `The run stopped early: ${String(error.message).split(/\r?\n/)[0].slice(0, 200)}`, applied: 0, needsYou: 0, readyNotSent: 0, moved: 0, closed: 0, failed: 0, opened: 0 };
    await apps.setSetting(store, userKey, "lastApplyRun", run).catch(() => {});
    throw error;
  }
}

async function runQueue(store, userKey, { dryRun = false, limit = 30, log = console.log, launch = null }, startedAt, progress) {
  const settings = await apps.getApplySettings(store, userKey);
  const submit = settings.autoSubmit && !dryRun;
  const counts = { applied: 0, needsYou: 0, readyNotSent: 0, moved: 0, closed: 0, failed: 0, opened: 0 };
  const finish = async (note) => {
    const run = { startedAt, finishedAt: now(), submit, note, ...counts };
    await apps.setSetting(store, userKey, "lastApplyRun", run);
    log(`Apply run: ${counts.applied} applied, ${counts.needsYou} need you, ${counts.readyNotSent} ready (Auto-submit off), ${counts.moved} to apply yourself, ${counts.closed} closed, ${counts.failed} failed${note ? `. ${note}` : ""}`);
    return run;
  };

  const completeness = await apps.profileCompleteness(store, userKey);
  if (!completeness.ready) return finish(`Finish your apply profile first: ${completeness.missing.join(", ")}`);
  let room = settings.dailyCap - (await appliedToday(store, userKey));
  if (room <= 0) return finish(`Daily limit reached (${settings.dailyCap}).`);

  const rows = (await store.all("SELECT * FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ('ready', 'queued', 'needs_you')", [userKey]))
    .filter((row) => !/linkedin\.com/i.test(String(row.url)))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.score || 0) - (a.score || 0))
    .slice(0, limit);
  if (!rows.length) return finish("Nothing waiting in the queue.");

  const { fillApplication } = require("./filler");
  await progress({ total: rows.length, current: "Opening the browser" });
  const browser = await (launch || (() => require("./forms").launchBrowser({ headless: true })))();
  const screenDir = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-proof-"));
  let failuresInRow = 0;
  let note = "";
  try {
    for (const row of rows) {
      if (room <= 0) {
        note = `Stopped at the daily limit (${settings.dailyCap}).`;
        break;
      }
      if (failuresInRow >= 3) {
        note = "Stopped after 3 failures in a row. Check the History of the failed jobs.";
        break;
      }
      counts.opened += 1;
      await progress({ total: rows.length, done: counts.opened - 1, current: `${row.company} · ${row.title}`.slice(0, 120) });
      await apps.logApplicationEvent(store, row.id, "worker_started", submit ? "Filling, and submitting if every answer is yours" : "Filling (Auto-submit is off)");
      let result;
      try {
        result = await fillApplication(browser, store, userKey, row, { keepOpen: false, autoSubmit: submit, screenDir });
      } catch (error) {
        result = { outcome: "error", error: error.message.split("\n")[0] };
      }
      // Keep what the form asked, so the page can show each question and its answer.
      if (result.form?.questions?.length) {
        await store.run("UPDATE applications SET questions_json = ?, updated_at = ? WHERE id = ?", [
          JSON.stringify({ questions: result.form.questions, method: "browser", captcha: result.form.captcha, formUrl: result.form.formUrl, readAt: now() }),
          now(),
          row.id,
        ]);
      }
      const proof = result.confirmation && fs.existsSync(result.confirmation) ? fs.readFileSync(result.confirmation) : null;

      if (result.outcome === "submitted") {
        await apps.recordSubmitted(store, userKey, row.id, {});
        if (proof) await apps.saveProof(store, userKey, row.id, proof);
        await apps.logApplicationEvent(store, row.id, "auto_submitted", `Submitted on its own: all ${result.filled} answers from your facts; the site confirmed it`);
        counts.applied += 1;
        room -= 1;
        failuresInRow = 0;
        log(`  applied: ${row.company} · ${row.title}`);
      } else if (result.outcome === "needs_you") {
        await store.run("UPDATE applications SET status = 'needs_you', reason = ?, updated_at = ? WHERE id = ?", [
          `${result.needs.length} question${result.needs.length === 1 ? "" : "s"} need you: ${result.needs.slice(0, 3).join(" · ")}`.slice(0, 300),
          now(),
          row.id,
        ]);
        counts.needsYou += 1;
        failuresInRow = 0;
        log(`  needs you: ${row.company} (${result.needs.length})`);
      } else if (result.outcome === "dry_run") {
        await store.run("UPDATE applications SET status = 'ready', reason = ?, updated_at = ? WHERE id = ?", [
          `Every question answered from your facts (${result.filled}). Turn on Auto-submit to send it.`,
          now(),
          row.id,
        ]);
        counts.readyNotSent += 1;
        failuresInRow = 0;
      } else if (result.outcome === "job_closed") {
        await apps.recordFillOutcome(store, row.id, "closed", "The form says this job is closed");
        counts.closed += 1;
        failuresInRow = 0;
      } else if (["bot_check", "captcha_challenge"].includes(result.outcome)) {
        await apps.recordFillOutcome(store, row.id, "manual", result.outcome === "bot_check" ? "The site shows a bot check, so apply yourself" : "The site asked for a CAPTCHA after Submit, so finish it yourself");
        if (proof) await apps.saveProof(store, userKey, row.id, proof);
        counts.moved += 1;
        failuresInRow = 0;
      } else if (result.outcome === "submit_unconfirmed") {
        // Maybe sent, maybe not: never retried on its own, so you can't apply twice.
        await store.run("UPDATE applications SET status = 'failed', reason = ?, error = ?, updated_at = ? WHERE id = ?", [
          "Pressed Submit but the site didn't confirm. Check your email or the screenshot, then mark it.",
          "submit_unconfirmed",
          now(),
          row.id,
        ]);
        if (proof) await apps.saveProof(store, userKey, row.id, proof);
        await apps.logApplicationEvent(store, row.id, "submit_unconfirmed", "No confirmation after Submit; not retried automatically");
        counts.failed += 1;
        failuresInRow += 1;
      } else {
        const why = result.outcome === "no_form" ? "No application form found on the page" : result.outcome === "no_submit_button" ? "Couldn't find the form's Submit button" : result.error || result.outcome;
        await store.run("UPDATE applications SET status = 'failed', reason = ?, error = ?, updated_at = ? WHERE id = ?", ["The agent couldn't complete this form", String(why).slice(0, 300), now(), row.id]);
        await apps.logApplicationEvent(store, row.id, "worker_failed", why);
        counts.failed += 1;
        failuresInRow += 1;
        log(`  failed: ${row.company}: ${why}`);
      }
    }
  } finally {
    await browser.close().catch(() => {});
    fs.rmSync(screenDir, { recursive: true, force: true });
  }
  // Sort what was read into answered / needs you for the page.
  await reclassify(store, userKey);
  return finish(note);
}

module.exports = { runApplyWorker };
