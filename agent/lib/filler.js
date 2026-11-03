"use strict";

// Phase 3: fills an application form in a visible Edge/Chrome window, then
// waits for YOU to press Submit. The agent never presses Submit, never solves
// a CAPTCHA, never logs in and never touches LinkedIn. Only facts from your
// apply profile and answer bank are typed. When the site shows its
// confirmation, the application is recorded as applied.

const fs = require("node:fs");
const path = require("node:path");
const apps = require("./applications");
const { classifyQuestion } = require("./questions");
const { extractFieldsInPage, formUrlFor, launchBrowser } = require("./forms");

const SCREEN_DIR = path.join(__dirname, "..", "data", "screens");
const CLOSED_TEXT = /no longer (accepting|available)|position (has been )?(filled|closed)|job (is )?(closed|expired)|page not found/i;
const CONFIRM_TEXT = /thanks? (you )?for (applying|your application|submitting)|application (has been |was )?(successfully )?(submitted|received|sent)|we('ve| have) received your application|successfully (submitted|applied)|your application is (in|on its way)/i;
const CONFIRM_URL = /confirmation|thank|success|submitted/i;
const BOT_WALL = "iframe[src*='captcha-delivery'], iframe[src*='challenges.cloudflare'], iframe[title*='challenge' i]";
const BOT_TEXT = /verify you are human|unusual (traffic|activity)|are you a robot|suspicious activity/i;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// ---------- in-page helpers (run inside the form page) ----------

function paintInPage(info) {
  const colors = { filled: "#16a34a", needs: "#f59e0b" };
  for (const item of info.items) {
    if (!colors[item.state]) continue;
    for (const el of document.querySelectorAll(`[data-nextoffer-q="${item.index}"]`)) {
      const target = el.type === "radio" || el.type === "checkbox" ? el.closest("fieldset, [role=radiogroup], [role=group]") || el.closest("label") || el : el;
      target.style.outline = `3px solid ${colors[item.state]}`;
      target.style.outlineOffset = "2px";
      target.style.borderRadius = "6px";
    }
  }
  document.getElementById("nextoffer-banner")?.remove();
  const box = document.createElement("div");
  box.id = "nextoffer-banner";
  box.setAttribute("style", "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:340px;background:#111827;color:#f9fafb;font:14px/1.45 system-ui,sans-serif;padding:14px 16px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.35)");
  const lines = [
    ["b", `NextOffer filled ${info.filled} of ${info.total} fields`],
    ["p", info.needs ? `${info.needs} yellow field${info.needs === 1 ? "" : "s"} need you.` : "Every required field has an answer."],
    ["p", "Check the form, then press Submit yourself. The agent never submits."],
  ];
  for (const [tag, text] of lines) {
    const line = document.createElement("div");
    line.textContent = text;
    if (tag === "b") line.style.fontWeight = "700";
    line.style.marginTop = tag === "b" ? "0" : "4px";
    box.appendChild(line);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Hide";
  close.setAttribute("style", "margin-top:8px;background:#374151;color:#fff;border:0;border-radius:8px;padding:4px 10px;cursor:pointer");
  close.addEventListener("click", () => box.remove());
  box.appendChild(close);
  document.body.appendChild(box);
  const first = document.querySelector(`[data-nextoffer-q="${info.firstNeeds}"]`);
  (first || document.querySelector("[data-nextoffer-q]"))?.scrollIntoView({ block: "center" });
}

// What the page looks like now: is the form still there, and what did you type?
function snapshotInPage(indexes) {
  const values = {};
  for (const index of indexes) {
    const els = [...document.querySelectorAll(`[data-nextoffer-q="${index}"]`)];
    if (!els.length) continue;
    const first = els[0];
    if (first.type === "radio" || first.type === "checkbox") {
      const picked = els.filter((el) => el.checked).map((el) => el.getAttribute("data-nextoffer-opt")).filter(Boolean);
      if (picked.length) values[index] = picked.join(", ");
    } else if (first.tagName === "SELECT") {
      const option = first.options[first.selectedIndex];
      if (option && first.value) values[index] = option.textContent.replace(/\s+/g, " ").trim();
    } else if (first.type !== "file") {
      values[index] = String(first.value || "").trim();
    }
  }
  return {
    url: location.href,
    marked: document.querySelectorAll("[data-nextoffer-q]").length,
    text: (document.body?.innerText || "").slice(0, 4000),
    values,
  };
}

// ---------- typing one answer ----------

async function fillField(page, question, answer) {
  const fields = page.locator(`[data-nextoffer-q="${question.index}"]`);
  const count = await fields.count();
  if (!count) return false;
  const first = fields.first();
  const kind = await first.evaluate((el) => (el.tagName === "SELECT" ? "select" : el.type === "radio" ? "radio" : el.type === "checkbox" ? "checkbox" : el.type === "file" ? "file" : el.getAttribute("role") === "combobox" ? "combobox" : "text"));

  if (kind === "file") return false; // files are attached separately
  if (kind === "select") {
    const label = await first.evaluate((el, wanted) => {
      const norm = (t) => String(t).replace(/\s+/g, " ").trim().toLowerCase();
      return [...el.options].map((o) => o.textContent).find((t) => norm(t) === norm(wanted)) || null;
    }, answer);
    if (!label) return false;
    await first.selectOption({ label });
    return true;
  }
  if (kind === "radio" || kind === "checkbox") {
    const tick = async (field) => {
      await field.check({ force: true, timeout: 5000 }).catch(() => field.evaluate((el) => (el.closest("label") || el).click()));
      return field.isChecked();
    };
    // A lone "I confirm"-style checkbox answered yes.
    if (kind === "checkbox" && count === 1 && /^(checked|yes|true)$/i.test(answer)) return tick(first);
    for (let i = 0; i < count; i += 1) {
      const option = await fields.nth(i).getAttribute("data-nextoffer-opt");
      if (option && same(option, answer)) return tick(fields.nth(i));
    }
    return false;
  }
  if (kind === "combobox") {
    // Searchable dropdown: type, then pick the option whose text is exactly the answer.
    await first.click({ timeout: 5000 });
    await first.fill(answer);
    await page.waitForTimeout(800);
    const options = page.locator("[role=option]");
    const total = Math.min(await options.count(), 40);
    for (let i = 0; i < total; i += 1) {
      const text = (await options.nth(i).innerText().catch(() => "")).replace(/\s+/g, " ").trim();
      if (same(text, answer)) {
        await options.nth(i).click({ timeout: 5000 });
        return true;
      }
    }
    await first.press("Escape").catch(() => {});
    await first.fill("").catch(() => {});
    return false;
  }
  await first.fill(answer, { timeout: 5000 });
  return (await first.inputValue().catch(() => "")).trim().length > 0;
}

// ---------- one application ----------

// A visible "prove you're human" challenge. Invisible reCAPTCHA (no challenge
// shown) is how the form normally works and isn't one; a challenge that
// appears is never solved: the job goes to you.
const CHALLENGE = "iframe[src*='recaptcha/api2/bframe'], iframe[src*='recaptcha/enterprise/bframe'], iframe[src*='hcaptcha.com'][src*='challenge'], iframe[title*='recaptcha challenge' i], iframe[src*='challenges.cloudflare']";

async function visibleChallenge(page) {
  const frames = page.locator(CHALLENGE);
  const count = await frames.count().catch(() => 0);
  for (let i = 0; i < count; i += 1) if (await frames.nth(i).isVisible().catch(() => false)) return true;
  return false;
}

// Presses the form's own Submit button and waits for the site to confirm.
// Only called when every required field has an answer from your facts.
async function submitAndConfirm(page, { timeoutMs = 45000 } = {}) {
  const button = page
    .getByRole("button", { name: /^(submit( your)?( application)?|apply( now)?|send( application)?)$/i })
    .or(page.locator("form button[type=submit], form input[type=submit]"))
    .first();
  if (!(await button.count())) return { outcome: "no_submit_button" };
  const formUrl = page.url();
  await button.click({ timeout: 10000 });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await wait(1500);
    if (await visibleChallenge(page)) return { outcome: "captcha_challenge" };
    const snap = await page.evaluate(snapshotInPage, []).catch(() => null);
    if (!snap) continue; // navigating to the confirmation page
    let urlConfirmed = false;
    try {
      const now = new URL(snap.url);
      urlConfirmed = snap.url !== formUrl && CONFIRM_URL.test(now.pathname + now.search);
    } catch (_) {}
    if (urlConfirmed || (snap.marked === 0 && CONFIRM_TEXT.test(snap.text))) return { outcome: "submitted" };
  }
  // The form is still there: usually a field the site rejected.
  return { outcome: "submit_unconfirmed" };
}

function pageState(page) {
  return page.evaluate((info) => {
    const text = (document.body?.innerText || "").slice(0, 5000);
    const wall = document.querySelectorAll(info.wall).length > 0;
    return { text, wall };
  }, { wall: BOT_WALL });
}

async function openForm(page, app, onUpdate) {
  await page.goto(formUrlFor(app), { waitUntil: "domcontentloaded", timeout: 45000 });
  if (app.ats === "smartrecruiters") {
    const interested = page.getByRole("link", { name: /i'?m interested|apply/i }).or(page.getByRole("button", { name: /i'?m interested|apply/i })).first();
    if (await interested.count()) await Promise.all([page.waitForLoadState("domcontentloaded").catch(() => {}), interested.click({ timeout: 15000 })]);
  }
  // Wait for the form. A bot check is left for you to complete in the window;
  // the agent only continues once the real form is there.
  const started = Date.now();
  let toldYou = false;
  while (Date.now() - started < (toldYou ? 5 * 60000 : 25000)) {
    if (page.isClosed()) return { outcome: "closed_by_you" };
    const found = await page.evaluate(extractFieldsInPage).catch(() => ({ questions: [] }));
    if (found.questions.length >= 2) return { ok: true };
    const state = await pageState(page).catch(() => ({ text: "", wall: false }));
    if (CLOSED_TEXT.test(state.text)) return { outcome: "job_closed" };
    if ((state.wall || BOT_TEXT.test(state.text)) && !toldYou) {
      toldYou = true;
      onUpdate({ phase: "bot_check", message: "The site shows a bot check. Complete it yourself in the window; the agent continues after." });
    }
    await wait(1500);
  }
  return { outcome: toldYou ? "bot_check" : "no_form" };
}

// options.profile / options.resume override the stored ones (used by dry runs).
// options.keepOpen = false fills, takes a screenshot and closes: a dry run.
// options.autoSubmit (with keepOpen = false): when every required field was
//   filled from your facts, press Submit and wait for the confirmation. This is
//   how the apply worker sends applications on its own (lib/applyWorker.js).
// options.screenDir changes where screenshots go.
async function fillApplication(browser, store, userKey, app, options = {}) {
  const { onUpdate = () => {}, keepOpen = true, waitMinutes = 45 } = options;
  if (/linkedin\.com/i.test(String(app.url))) throw new Error("LinkedIn is never automated");
  const profile = options.profile || (await apps.getApplyProfile(store, userKey));
  // The browser attaches a file from disk: a local copy of the stored resume.
  const storedResume = options.resume !== undefined ? options.resume : await apps.resumeFilePath(store, userKey);
  const resume = storedResume && fs.existsSync(storedResume.file) ? storedResume : null;
  const answerBank = await apps.answerBankMap(store, userKey);
  const ctx = { profile, resume, answerBank, job: { company: app.company, location: app.job_location || "", mode: app.mode } };
  // Greenhouse's API lists every dropdown's choices; the page often hides them.
  const stored = app.questions_json ? JSON.parse(app.questions_json).questions || [] : [];
  const storedOptions = new Map(stored.filter((q) => q.options?.length).map((q) => [apps.questionKey(q.label), q.options]));

  const context = await browser.newContext({ locale: "en-IN", viewport: keepOpen ? null : { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    onUpdate({ phase: "opening", message: "Opening the application form…" });
    const opened = await openForm(page, app, onUpdate);
    if (!opened.ok) return { outcome: opened.outcome };
    onUpdate({ phase: "filling", message: "Filling in your details…" });

    // 1. Attach the resume first: some sites read it and pre-fill fields,
    //    which the agent then corrects from your profile.
    let found = await page.evaluate(extractFieldsInPage, { mark: true });
    let resumeAttached = false;
    for (const question of found.questions.filter((q) => q.type === "file")) {
      const item = classifyQuestion(question, ctx);
      if (item.status !== "answered" || !resume || !/resume|\bcv\b|curriculum/i.test(question.label)) continue;
      const input = page.locator(`[data-nextoffer-q="${question.index}"]`).first();
      const hasFile = await input.evaluate((el) => el.files && el.files.length > 0).catch(() => false);
      if (!hasFile) await input.setInputFiles(resume.file);
      resumeAttached = true;
      await page.waitForTimeout(3000);
      break;
    }

    // 2. Fill every other field whose answer comes from your facts.
    found = await page.evaluate(extractFieldsInPage, { mark: true });
    const items = [];
    for (const question of found.questions) {
      if (!question.options?.length && storedOptions.has(apps.questionKey(question.label))) question.options = storedOptions.get(apps.questionKey(question.label));
      const item = classifyQuestion(question, ctx);
      let state = "skip";
      if (question.type === "file") {
        state = /resume|\bcv\b|curriculum/i.test(question.label) && resumeAttached ? "filled" : question.required ? "needs" : "skip";
      } else if (item.status === "answered") {
        const ok = await fillField(page, question, String(item.answer)).catch(() => false);
        state = ok ? "filled" : question.required ? "needs" : "skip";
      } else if (question.required) {
        state = "needs";
      }
      items.push({ index: question.index, label: question.label, type: question.type, required: question.required, state, need: item.need || null });
    }
    const filled = items.filter((i) => i.state === "filled").length;
    const needs = items.filter((i) => i.state === "needs");
    await page.evaluate(paintInPage, { items, filled, total: items.length, needs: needs.length, firstNeeds: needs[0]?.index ?? -1 }).catch(() => {});

    const screenDir = options.screenDir || SCREEN_DIR;
    fs.mkdirSync(screenDir, { recursive: true });
    const screenshot = path.join(screenDir, `app-${app.id}-filled.png`);
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => {});
    const summary = { filled, total: items.length, needs: needs.map((i) => i.label), screenshot };
    // What the form asked, for the Auto-apply page's question list.
    const form = { questions: found.questions, captcha: found.captcha, formUrl: page.url() };
    if (!keepOpen) {
      if (!options.autoSubmit || needs.length) return { outcome: needs.length ? "needs_you" : "dry_run", ...summary, items, form };
      // Remove the agent's own banner and outlines so the site sees only the form.
      await page.evaluate(() => document.getElementById("nextoffer-banner")?.remove()).catch(() => {});
      const sent = await submitAndConfirm(page);
      const proof = path.join(screenDir, `app-${app.id}-${sent.outcome === "submitted" ? "submitted" : "after-submit"}.jpg`);
      await page.screenshot({ path: proof, type: "jpeg", quality: 60 }).catch(() => {});
      return { ...summary, items, form, outcome: sent.outcome, confirmation: proof };
    }

    // 3. Wait for you. Answers you type into fields the agent couldn't fill are
    //    remembered (short answers only) once the application goes through.
    await page.bringToFront().catch(() => {});
    onUpdate({ phase: "waiting", message: needs.length ? `Filled ${filled} of ${items.length}. ${needs.length} yellow field${needs.length === 1 ? "" : "s"} need you, then press Submit.` : `Filled ${filled} of ${items.length}. Check it and press Submit.`, filled, total: items.length });
    const learnable = items.filter((i) => i.state !== "filled" && ["text", "choice"].includes(i.type));
    const formUrl = page.url();
    const lastValues = {};
    const deadline = Date.now() + waitMinutes * 60000;
    while (Date.now() < deadline) {
      await wait(2000);
      if (page.isClosed()) return { outcome: "closed_by_you", ...summary };
      const snap = await page.evaluate(snapshotInPage, learnable.map((i) => i.index)).catch(() => null);
      if (!snap) continue; // page is navigating
      Object.assign(lastValues, Object.fromEntries(Object.entries(snap.values).filter(([, v]) => v)));
      let urlConfirmed = false;
      try {
        const now = new URL(snap.url);
        urlConfirmed = snap.url !== formUrl && CONFIRM_URL.test(now.pathname + now.search);
      } catch (_) {}
      if (urlConfirmed || (snap.marked === 0 && CONFIRM_TEXT.test(snap.text))) {
        const done = path.join(screenDir, `app-${app.id}-submitted.png`);
        await page.screenshot({ path: done }).catch(() => {});
        const learned = learnable
          .filter((i) => lastValues[i.index] && lastValues[i.index].length <= 300)
          .map((i) => ({ question: i.label, answer: lastValues[i.index] }));
        await wait(3000);
        return { outcome: "submitted", ...summary, confirmation: done, learned };
      }
    }
    return { outcome: "timeout", ...summary };
  } finally {
    await context.close().catch(() => {});
  }
}

// ---------- the session manager behind the Auto-apply page ----------

const ELIGIBLE = ["ready", "needs_you", "queued"];
const ORDER = { ready: 0, needs_you: 1, queued: 2 };
const MAX_OPEN = 3;

function createFillManager(store, userKey, { log = console.log } = {}) {
  let browser = null;
  let launching = null;
  let continuous = false;
  let failuresInRow = 0;
  let version = 0;
  let note = "";
  const open = new Map();
  const recent = [];
  const tried = new Set();

  async function getBrowser() {
    if (browser && browser.isConnected()) return browser;
    if (!launching) {
      launching = launchBrowser({ headless: false })
        .then((b) => {
          browser = b;
          b.on("disconnected", () => {
            browser = null;
          });
          return b;
        })
        .finally(() => {
          launching = null;
        });
    }
    return launching;
  }

  const appliedToday = async () => {
    const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    return Number((await store.get("SELECT COUNT(*) AS n FROM applications WHERE user_key = ? AND status = 'applied' AND applied_at >= ?", [userKey, today])).n);
  };

  async function checkCanOpen(row) {
    if (!row) throw Object.assign(new Error("Application not found"), { status: 404 });
    if (row.lane !== "auto" || !ELIGIBLE.includes(row.status)) throw Object.assign(new Error("This job can't be filled by the agent"), { status: 400 });
    const completeness = await apps.profileCompleteness(store, userKey);
    if (!completeness.ready) throw Object.assign(new Error(`Finish your apply profile first: ${completeness.missing.join(", ")}`), { status: 400 });
    const cap = (await apps.getApplySettings(store, userKey)).dailyCap;
    // open already holds this job's reserved slot.
    if ((await appliedToday()) + open.size - 1 >= cap) throw Object.assign(new Error(`Daily limit reached (${cap} applications). It resets at midnight.`), { status: 400 });
  }

  function finish(session, phase, message) {
    Object.assign(session, { phase, message, endedAt: new Date().toISOString() });
    open.delete(session.id);
    recent.unshift(session);
    recent.length = Math.min(recent.length, 6);
    version += 1;
  }

  async function run(row, session) {
    const event = (type, detail) => apps.logApplicationEvent(store, row.id, type, detail).catch(() => {});
    try {
      await event("fill_started", "Opened in the agent's browser");
      const b = await getBrowser();
      const result = await fillApplication(b, store, userKey, row, {
        onUpdate: (update) => {
          Object.assign(session, update);
          version += 1;
        },
      });
      failuresInRow = 0;
      if (result.outcome === "submitted") {
        await apps.recordSubmitted(store, userKey, row.id, { screenshot: result.confirmation, learned: result.learned || [] });
        finish(session, "submitted", `Applied${result.learned?.length ? `, and remembered ${result.learned.length} new answer${result.learned.length === 1 ? "" : "s"}` : ""}`);
      } else if (result.outcome === "job_closed") {
        await apps.recordFillOutcome(store, row.id, "closed", "The form says this job is closed");
        finish(session, "closed", "This job is closed");
      } else if (result.outcome === "bot_check") {
        await apps.recordFillOutcome(store, row.id, "manual", "The site kept showing a bot check, so apply yourself");
        finish(session, "moved", "Bot check never cleared; moved to Apply yourself");
      } else if (result.outcome === "no_form") {
        failuresInRow += 1;
        await event("fill_failed", "No application form found on the page");
        finish(session, "error", "No application form found on the page");
      } else {
        await event(result.outcome === "timeout" ? "fill_timeout" : "fill_closed", result.outcome === "timeout" ? "Window closed after 45 minutes without a submit" : "You closed the window without submitting");
        finish(session, "not_sent", result.outcome === "timeout" ? "Not submitted (timed out)" : "Window closed, nothing sent");
      }
    } catch (error) {
      failuresInRow += 1;
      await event("fill_failed", error.message);
      log(`Fill ${row.company} failed: ${error.message.split("\n")[0]}`);
      finish(session, "error", error.message.split("\n")[0].slice(0, 200));
    } finally {
      tried.add(row.id);
      if (continuous) setTimeout(next, 500);
    }
  }

  async function start(id, { manual = true } = {}) {
    if (manual) failuresInRow = 0;
    // Reserve the slot before any await, so two quick clicks can't open one job twice.
    if (open.has(id)) throw Object.assign(new Error("Its window is already open"), { status: 400 });
    if (open.size >= MAX_OPEN) throw Object.assign(new Error(`At most ${MAX_OPEN} forms open at once. Finish or close one first.`), { status: 400 });
    const session = { id, company: "", title: "", phase: "opening", message: "Starting Edge…", startedAt: new Date().toISOString() };
    open.set(id, session);
    try {
      const row = await store.get("SELECT * FROM applications WHERE id = ? AND user_key = ?", [id, userKey]);
      await checkCanOpen(row);
      Object.assign(session, { company: row.company, title: row.title });
      version += 1;
      run(row, session);
      return session;
    } catch (error) {
      open.delete(id);
      throw error;
    }
  }

  // Continuous mode: one form at a time, best match first, until the queue is
  // done, the daily limit is reached, you press Stop, or 3 failures in a row.
  async function next() {
    if (!continuous || open.size) return;
    if (failuresInRow >= 3) {
      continuous = false;
      note = "Stopped after 3 failures in a row. Check the History of the failed jobs.";
      version += 1;
      return;
    }
    const rows = (await store.all(`SELECT id, status, score FROM applications WHERE user_key = ? AND lane = 'auto' AND status IN (${ELIGIBLE.map(() => "?").join(",")})`, [userKey, ...ELIGIBLE]))
      .filter((row) => !tried.has(row.id))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.score || 0) - (a.score || 0));
    if (!rows.length) {
      continuous = false;
      note = "All queued jobs have been opened.";
      version += 1;
      return;
    }
    try {
      await start(rows[0].id, { manual: false });
    } catch (error) {
      continuous = false;
      note = error.message;
      version += 1;
    }
  }

  return {
    start,
    async startContinuous() {
      const completeness = await apps.profileCompleteness(store, userKey);
      if (!completeness.ready) throw Object.assign(new Error(`Finish your apply profile first: ${completeness.missing.join(", ")}`), { status: 400 });
      continuous = true;
      failuresInRow = 0;
      note = "";
      tried.clear();
      for (const id of open.keys()) tried.add(id);
      await next();
      if (!continuous && !open.size) throw Object.assign(new Error(note || "Nothing to apply to right now"), { status: 400 });
      version += 1;
    },
    stop() {
      continuous = false;
      note = open.size ? "Stopped. Open windows stay open until you submit or close them." : "Stopped.";
      version += 1;
    },
    status() {
      return { continuous, version, note, open: [...open.values()], recent: [...recent] };
    },
    async close() {
      continuous = false;
      if (browser) await browser.close().catch(() => {});
    },
  };
}

module.exports = { CONFIRM_TEXT, createFillManager, fillApplication, fillField };
