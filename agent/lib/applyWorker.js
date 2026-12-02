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
// Every form goes through the apply queue (lib/queue.js): claimed with a lease,
// retried with backoff when the failure is transient, dead-lettered after the last
// attempt, and never worked on by two workers at once.
//
// Never invents an answer, never solves a CAPTCHA, never logs in. Stops at the
// daily limit and after 3 failures in a row. Writes everything to the owner
// store, so the live site and your laptop show the result.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const apps = require("./applications");
const queue = require("./queue");
const { reclassify } = require("./formReader");

const { FILLER_VERSION } = require("./filler");
const { codeReaderFor } = require("./mailCodes");
const { extractResumeText } = require("./resume");

const ORDER = { ready: 0, queued: 1, needs_you: 2 };
// At most this many AI-written answers per run (three runs a day: at most 75).
const AI_CALLS_PER_RUN = 25;
const now = () => new Date().toISOString();

// What the last browser attempt found, kept with the form's questions.
function lastFill(row) {
  try {
    return JSON.parse(row.questions_json || "null")?.fill || null;
  } catch (_) {
    return null;
  }
}

// When your facts last changed: apply profile, answer bank, resume.
async function factsChangedAt(store, userKey) {
  const stamps = [
    (await store.get("SELECT updated_at AS at FROM user_settings WHERE user_key = ? AND key = 'applyProfile'", [userKey]))?.at,
    (await store.get("SELECT MAX(updated_at) AS at FROM answer_bank WHERE user_key = ?", [userKey]))?.at,
    (await store.get("SELECT updated_at AS at FROM owner_files WHERE user_key = ? AND kind = 'resume'", [userKey]))?.at,
  ].filter(Boolean);
  return stamps.sort().pop() || "";
}

// A form that needed you is opened again only when something could have changed
// the answer: you added a fact or an answer, or the filler itself was improved.
// Otherwise every run would refill the same form and stop at the same question.
function worthAnotherLook(row, changedAt) {
  if (row.status !== "needs_you") return true;
  const fill = lastFill(row);
  if (!fill || (fill.v || 0) < FILLER_VERSION) return true;
  return Boolean(changedAt) && changedAt > fill.at;
}

// Failures that came from the filler (it picked a hidden Submit button, or took
// a job list for the form), not from the site. Pressing Submit never happened in
// any of them, so one more try with a newer filler can't send anything twice.
// "Pressed Submit but no confirmation" is never retried.
const FILLER_FAILURE = /^locator\.click: Timeout|Couldn't find the form's Submit button|No application form found on the page/i;

// Forms the cloud run filled completely but that met a CAPTCHA or an emailed code
// after Submit went to Apply yourself, unsent. On your laptop they go back in the
// queue (nothing was sent, so nothing can be sent twice).
// Unattended, once per application: a form that stops at the same gate on the
// laptop too stays with you (each try at a Greenhouse form emails you a fresh
// code). With you watching (--watch) every one comes back: you solve the CAPTCHA.
async function retryGatedOnLaptop(store, userKey, { watching = false } = {}) {
  const rows = await store.all(
    `SELECT a.id FROM applications a WHERE a.user_key = ? AND a.lane = 'manual' AND a.status = 'todo' AND a.reason LIKE 'Filled; after Submit%'
       ${watching ? "" : "AND NOT EXISTS (SELECT 1 FROM application_events e WHERE e.application_id = a.id AND e.type = 'requeued' AND e.detail = 'Back in the queue for a run from your laptop')"}`,
    [userKey],
  );
  for (const row of rows) {
    await store.run("UPDATE applications SET lane = 'auto', status = 'queued', reason = ?, updated_at = ? WHERE id = ?", ["Trying again from your laptop", now(), row.id]);
    await apps.logApplicationEvent(store, row.id, "requeued", "Back in the queue for a run from your laptop");
  }
  return rows.length;
}

// Forms filled completely but stopped at an emailed code were never sent. With a
// code reader that has since been fixed (a newer FILLER_VERSION; until 2 Dec 2026
// it found no code in Greenhouse's HTML-only email) each gets one more try.
async function retryCodeGated(store, userKey) {
  const rows = await store.all("SELECT id, questions_json FROM applications WHERE user_key = ? AND lane = 'manual' AND status = 'todo' AND reason LIKE 'Filled; after Submit the site emailed%'", [userKey]);
  let count = 0;
  for (const row of rows) {
    if ((lastFill(row)?.v || 0) >= FILLER_VERSION) continue;
    await store.run("UPDATE applications SET lane = 'auto', status = 'queued', reason = ?, updated_at = ? WHERE id = ?", ["Trying again: reading the emailed code was fixed since this stopped", now(), row.id]);
    await apps.logApplicationEvent(store, row.id, "requeued", "Not sent last time (the emailed code wasn't read); the code reader has been fixed, so one more try");
    count += 1;
  }
  return count;
}

async function retryFillerFailures(store, userKey) {
  const rows = await store.all("SELECT id, error, questions_json FROM applications WHERE user_key = ? AND lane = 'auto' AND status = 'failed' AND error IS NOT NULL", [userKey]);
  let count = 0;
  for (const row of rows) {
    if (!FILLER_FAILURE.test(String(row.error)) || (lastFill(row)?.v || 0) >= FILLER_VERSION) continue;
    await store.run("UPDATE applications SET status = 'queued', reason = ?, error = NULL, updated_at = ? WHERE id = ?", ["Trying again: the form filler was fixed since this failed", now(), row.id]);
    await apps.logApplicationEvent(store, row.id, "requeued", `Earlier failure (${String(row.error).slice(0, 120)}) came from the filler, which has been fixed; one more try`);
    count += 1;
  }
  return count;
}

// Keeps what this attempt found with the application: the form's questions (for
// the page) and what blocked it, so a later re-sort can't hide it.
async function recordAttempt(store, row, result) {
  let saved = {};
  try {
    saved = JSON.parse(row.questions_json || "null") || {};
  } catch (_) {}
  const fill = { v: FILLER_VERSION, at: now(), outcome: result.outcome, needs: result.needsWhy || [], unfilled: result.unfilled || [] };
  const next = result.form?.questions?.length
    ? { questions: result.form.questions, method: "browser", captcha: result.form.captcha, formUrl: result.form.formUrl, readAt: now(), fill }
    : { ...saved, questions: saved.questions || [], fill };
  await store.run("UPDATE applications SET questions_json = ?, updated_at = ? WHERE id = ?", [JSON.stringify(next), now(), row.id]);
}

function needsReason(result) {
  const stuck = new Set(result.unfilled || []);
  const why = new Map((result.needsWhy || []).map((item) => [item.label, item.why]));
  const parts = result.needs.slice(0, 3).map((label) => (stuck.has(label) && why.get(label) ? `${label} (${why.get(label)})` : label));
  return `${result.needs.length} question${result.needs.length === 1 ? "" : "s"} need you: ${parts.join(" · ")}`.slice(0, 300);
}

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

// watch: a browser window you can see; at a CAPTCHA or an emailed code after Submit
// the agent waits for you to finish it there (it never solves one itself).
// local: this run is on your laptop (home connection), where job sites show far
// fewer CAPTCHAs than on cloud servers; forms that stopped at one in the cloud get
// another try here. describeJob(jobId): the posting text, for AI-written answers.
async function runQueue(store, userKey, { dryRun = false, limit = 30, log = console.log, launch = null, watch = false, local = false, describeJob = null, writeAnswer = null }, startedAt, progress) {
  const settings = await apps.getApplySettings(store, userKey);
  const submit = settings.autoSubmit && !dryRun;
  const counts = { applied: 0, needsYou: 0, readyNotSent: 0, moved: 0, closed: 0, failed: 0, retrying: 0, opened: 0 };
  const finish = async (note) => {
    const run = { startedAt, finishedAt: now(), submit, note, ...counts };
    await apps.setSetting(store, userKey, "lastApplyRun", run);
    log(`Apply run: ${counts.applied} applied, ${counts.needsYou} need you, ${counts.readyNotSent} ready (Auto-submit off), ${counts.moved} to apply yourself, ${counts.closed} closed, ${counts.failed} failed${counts.retrying ? `, ${counts.retrying} will retry` : ""}${note ? `. ${note}` : ""}`);
    return run;
  };

  // The kill switch: nothing runs for a person who paused auto-apply.
  if (await queue.isPaused(store, userKey)) return finish("Auto-apply is paused. Turn it back on to continue.");
  // You apply from your laptop: the cloud run leaves your queue to it (it would only
  // meet the CAPTCHAs that a home connection mostly doesn't).
  if (settings.runner === "laptop" && process.env.GITHUB_ACTIONS === "true" && !local) return finish("You apply from your laptop; the cloud run leaves your queue to it.");
  const completeness = await apps.profileCompleteness(store, userKey);
  if (!completeness.ready) return finish(`Finish your apply profile first: ${completeness.missing.join(", ")}`);
  let room = settings.dailyCap - (await appliedToday(store, userKey));
  if (room <= 0) return finish(`Daily limit reached (${settings.dailyCap}).`);

  if (local) {
    const back = await retryGatedOnLaptop(store, userKey, { watching: watch });
    if (back) log(`  ${back} form${back === 1 ? "" : "s"} that met a CAPTCHA or emailed code in the cloud get another try here`);
  }
  const retried = await retryFillerFailures(store, userKey);
  if (retried) log(`  ${retried} earlier filler failure${retried === 1 ? "" : "s"} queued for one more try`);
  if (submit && codeReaderFor(await apps.getApplyProfile(store, userKey))) {
    const coded = await retryCodeGated(store, userKey);
    if (coded) log(`  ${coded} form${coded === 1 ? "" : "s"} that stopped at an emailed code queued for one more try`);
  }
  const changedAt = await factsChangedAt(store, userKey);
  const rows = (await store.all("SELECT * FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN ('ready', 'queued', 'needs_you')", [userKey]))
    .filter((row) => !/linkedin\.com/i.test(String(row.url)))
    .filter((row) => worthAnotherLook(row, changedAt))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.score || 0) - (a.score || 0))
    .slice(0, limit);
  if (!rows.length) return finish("Nothing new to try: forms that need you wait for your answers on the Auto-apply page.");
  const cooldownCutoff = new Date(Date.now() - settings.companyCooldownDays * 86400000).toISOString();

  // Each waiting application becomes a job (or finds the one it already has).
  for (const row of rows) await queue.enqueue(store, { application: row, user: userKey });

  const { fillApplication } = require("./filler");
  // Per run: the Gmail code reader (if you allowed it) and your resume's text (for
  // AI-written answers, if you allowed those).
  const profile = await apps.getApplyProfile(store, userKey);
  const codeReader = submit ? codeReaderFor(profile) : null;
  let resumeText = "";
  // A hard ceiling on AI calls per run (free tiers stop at their limit; this keeps
  // usage far below it either way). Past it, the question waits for you.
  const answerWriter = require("./answerWriter");
  let aiCalls = 0;
  const baseWriter = writeAnswer || answerWriter.writeAnswer;
  const cappedWriter = writeAnswer || answerWriter.providerFrom()
    ? async (question, facts) => {
        if (!answerWriter.eligible(question)) return baseWriter(question, facts);
        if (aiCalls >= AI_CALLS_PER_RUN) return { needsPerson: true, why: `The AI already wrote ${AI_CALLS_PER_RUN} answers this run; the rest wait for the next run` };
        aiCalls += 1;
        return baseWriter(question, facts);
      }
    : null;
  if (profile.aiAnswers === "yes") {
    const file = await apps.resumeData(store, userKey);
    if (file) resumeText = await extractResumeText(file.data, file.name).then((out) => (typeof out === "string" ? out : out?.text || "")).catch(() => "");
  }
  await progress({ total: rows.length, current: "Opening the browser" });
  const browser = await (launch || (() => require("./forms").launchBrowser({ headless: !watch })))();
  const screenDir = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-proof-"));
  let failuresInRow = 0;
  let note = "";
  try {
    const workerId = `${os.hostname()}-${process.pid}`;
    while (true) {
      if (room <= 0) {
        note = `Stopped at the daily limit (${settings.dailyCap}).`;
        break;
      }
      if (failuresInRow >= 3) {
        note = "Stopped after 3 failures in a row. Check the History of the failed jobs.";
        break;
      }
      const job = await queue.claim(store, { workerId, userKey });
      if (!job) break;
      const row = await store.get("SELECT * FROM applications WHERE id = ? AND user_key = ?", [job.application_id, userKey]);
      if (!row || !["ready", "queued", "needs_you"].includes(row.status) || /linkedin\.com/i.test(String(row.url))) {
        // Answered another way (applied by hand, skipped) since it was queued.
        await queue.complete(store, job, { skipped: "no longer waiting" });
        continue;
      }
      // One application per company per cooldown, checked again right before
      // sending: you may have applied there since this job was queued.
      const recent = await store.get(
        "SELECT company, applied_at FROM applications WHERE user_key = ? AND company_key = ? AND status = 'applied' AND applied_at >= ? AND id <> ? ORDER BY applied_at DESC LIMIT 1",
        [userKey, row.company_key, cooldownCutoff, row.id],
      );
      if (recent) {
        const why = `You applied to ${recent.company} on ${String(recent.applied_at).slice(0, 10)} (one application per company every ${settings.companyCooldownDays} days)`;
        await store.run("UPDATE applications SET status = 'skipped', reason = ?, updated_at = ? WHERE id = ?", [why, now(), row.id]);
        await apps.logApplicationEvent(store, row.id, "skipped", why);
        await queue.complete(store, job, { skipped: "company cooldown" });
        continue;
      }
      counts.opened += 1;
      await progress({ total: rows.length, done: counts.opened - 1, current: `${row.company} · ${row.title}`.slice(0, 120) });
      await apps.logApplicationEvent(store, row.id, "worker_started", submit ? "Filling, and submitting if every answer is yours" : "Filling (Auto-submit is off)");
      let result;
      try {
        // The posting's text helps the AI; without it (no local job store) it still works.
        let jobDescription = "";
        try {
          jobDescription = describeJob ? String((await describeJob(row.job_id)) || "") : "";
        } catch (_) {}
        result = await fillApplication(browser, store, userKey, row, { keepOpen: false, autoSubmit: submit, screenDir, waitForPerson: watch, codeReader, resumeText, jobDescription, ...(cappedWriter ? { writeAnswer: cappedWriter } : {}), onUpdate: (update) => update.message && (watch || update.phase === "code") && log(`    ${update.message}`) });
      } catch (error) {
        result = { outcome: "error", error: error.message.split("\n")[0] };
      }
      // Keep what the form asked (the page shows each question and its answer)
      // and what this attempt found.
      await recordAttempt(store, row, result);
      // What the AI wrote is in this application's history; answers that aren't about
      // one company go to your answer bank, so the next form reuses them as they are.
      for (const ai of result.aiAnswers || []) {
        await apps.logApplicationEvent(store, row.id, "ai_answered", `${ai.question} -> ${ai.answer}`);
        if (ai.reusable) await apps.saveAnswer(store, userKey, ai.question, ai.answer).catch(() => {});
      }
      const proof = result.confirmation && fs.existsSync(result.confirmation) ? fs.readFileSync(result.confirmation) : null;

      if (result.outcome === "submitted") {
        await apps.recordSubmitted(store, userKey, row.id, {});
        if (proof) await apps.saveProof(store, userKey, row.id, proof);
        await apps.logApplicationEvent(store, row.id, "auto_submitted", `Submitted on its own: ${result.filled} answers from your facts${result.aiAnswers?.length ? ` (${result.aiAnswers.length} written from your resume)` : ""}; the site confirmed it`);
        counts.applied += 1;
        room -= 1;
        failuresInRow = 0;
        log(`  applied: ${row.company} · ${row.title}`);
      } else if (result.outcome === "needs_you") {
        await store.run("UPDATE applications SET status = 'needs_you', reason = ?, updated_at = ? WHERE id = ?", [needsReason(result), now(), row.id]);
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
      } else if (["bot_check", "captcha_challenge", "email_code"].includes(result.outcome)) {
        await apps.recordFillOutcome(store, row.id, "manual", { bot_check: "The site shows a bot check, so apply yourself", captcha_challenge: "Filled; after Submit the site asked for a CAPTCHA, so it was not sent. Finish it yourself, or run Apply with --watch on your laptop", email_code: "Filled; after Submit the site emailed you a code to type in, so it was not sent. Finish it yourself, or run Apply with --watch on your laptop" }[result.outcome]);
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
        // A transient failure goes back on the queue with backoff; only the last
        // attempt makes it a failure the person sees.
        const verdict = await queue.fail(store, job, why);
        job.handled = true;
        if (verdict.state === "retry") {
          await apps.logApplicationEvent(store, row.id, "retry_scheduled", `Attempt ${job.attempts} of ${job.max_attempts} failed (${why}). Trying again after ${verdict.runAt}`);
          counts.retrying += 1;
          log(`  will retry: ${row.company}: ${why}`);
        } else {
          await store.run("UPDATE applications SET status = 'failed', reason = ?, error = ?, updated_at = ? WHERE id = ?", ["The agent couldn't complete this form", String(why).slice(0, 300), now(), row.id]);
          await apps.logApplicationEvent(store, row.id, "worker_failed", why);
          counts.failed += 1;
          log(`  failed: ${row.company}: ${why}`);
        }
        failuresInRow += 1;
      }
      // Every other outcome is final for this attempt (sent, needs you, closed,
      // bot check, unconfirmed: none of them is retried on its own).
      if (!job.handled) await queue.complete(store, job, { outcome: result.outcome });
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
