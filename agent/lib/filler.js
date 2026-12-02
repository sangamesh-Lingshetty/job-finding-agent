"use strict";

// Phase 3: fills an application form in a visible Edge/Chrome window, then
// waits for YOU to press Submit. The agent never presses Submit, never solves
// a CAPTCHA, never logs in and never touches LinkedIn. Only facts from your
// apply profile and answer bank are typed. When the site shows its
// confirmation, the application is recorded as applied.

const fs = require("node:fs");
const path = require("node:path");
const apps = require("./applications");
const { HOW_HEARD, classifyQuestion, howHeardOption, numberIn, numericOption, salaryOption } = require("./questions");
const { declineCookies, extractFieldsInPage, formUrlFor, launchBrowser } = require("./forms");
const { INDIA_CITIES } = require("./location");
const { formForbidsAi, providerFrom, reusable, writeAnswer } = require("./answerWriter");

const SCREEN_DIR = path.join(__dirname, "..", "data", "screens");
// Bumped whenever filling changes in a way that can turn an earlier "needs you"
// or a filler failure into a complete form: those forms get one fresh attempt.
const FILLER_VERSION = 4;
// "Current openings at X": Greenhouse sends a closed job's form link to the
// company's job list. Lever: "couldn't find anything here ... might have closed".
const CLOSED_TEXT = /no longer (accepting|available|open)|position (has been )?(filled|closed)|job (is )?(closed|expired)|page not found|couldn'?t find anything here|might have closed|has been removed|current openings at\b/i;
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

const norm = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();

// The dropdown option that IS your answer: the same text, or your answer followed
// by detail ("India" -> "India +91", "Bengaluru" -> "Bengaluru, Karnataka, India").
// Never a longer word ("India" is not "Indian Ocean"), never a guess.
function bestOption(options, wanted) {
  const target = norm(wanted).replace(/^[^a-z0-9]+/, "");
  if (!target) return -1;
  const texts = options.map((option) => norm(option).replace(/^[^a-z0-9]+/, ""));
  const exact = texts.indexOf(target);
  if (exact >= 0) return exact;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = new RegExp(`^${escaped}(?=$|[\\s,(+/-])`);
  return texts.findIndex((text) => prefix.test(text));
}

// A city has several spellings, and location pickers only know some of them
// ("bengalore" finds nothing; "Bengaluru" and "Bangalore" do).
function answerVariants(answer) {
  const variants = [String(answer)];
  const key = ` ${norm(answer).replace(/[^a-z0-9]+/g, " ")} `;
  const city = Object.entries(INDIA_CITIES).find(([, aliases]) => aliases.some((alias) => key.trim() === alias || key.startsWith(` ${alias} `)));
  if (city) {
    for (const alias of [city[0], ...city[1]].filter((alias) => alias.length > 3 && !alias.includes("-"))) {
      const spelled = alias.replace(/\b\w/g, (c) => c.toUpperCase());
      if (!variants.some((v) => norm(v) === norm(spelled))) variants.push(spelled);
    }
  }
  return variants.slice(0, 3);
}

// Searchable dropdown (react-select on Greenhouse, location pickers): type the
// answer key by key (many only search on real key presses), read the options
// of THIS dropdown (its aria-controls list; other lists on the page, like a
// hidden phone-country list, don't count), pick the one that is your answer,
// and check it stuck.
async function pickFromCombobox(page, field, answer) {
  for (const text of answerVariants(answer)) {
    await field.scrollIntoViewIfNeeded().catch(() => {});
    await field.click({ timeout: 3000 }).catch(() => field.focus().catch(() => {}));
    await field.fill("").catch(() => {});
    await field.pressSequentially(text, { delay: 25 });
    let options = [];
    let scope = null;
    for (let tries = 0; tries < 10 && !options.length; tries += 1) {
      await page.waitForTimeout(400);
      const list = await field.getAttribute("aria-controls").catch(() => null);
      scope = list ? page.locator(`[id="${list}"] [role=option]`) : page.locator("[role=option]:visible");
      options = await scope.evaluateAll((els) => els.slice(0, 60).map((el) => el.innerText || el.textContent || "")).catch(() => []);
    }
    const index = bestOption(options, text);
    if (index >= 0) {
      const picked = options[index].replace(/\s+/g, " ").trim();
      await scope.nth(index).click({ timeout: 5000 }).catch(async () => {
        // Keyboard instead: the dropdown highlights its first option.
        if (index === 0) await field.press("Enter").catch(() => {});
      });
      await page.waitForTimeout(250);
      // What the dropdown shows now: the full choice, or a short form of it (a
      // phone-country picker shows "+91" for "India +91"), never its placeholder.
      const shown = norm(await field.evaluate((el) => {
        const box = el.closest("[class*=control]") || el.closest("[class*=container]") || el.parentElement?.parentElement;
        return `${el.value || ""} ${box ? box.innerText : ""}`;
      }).catch(() => ""));
      const want = norm(picked);
      if (shown && !/^(select|choose)\b/.test(shown) && (shown.includes(want.slice(0, 15)) || want.includes(shown))) return { ok: true };
    }
    await field.press("Escape").catch(() => {});
    await field.fill("").catch(() => {});
  }
  // A number (years, notice days): open the full list and pick the range that holds it.
  const value = numberIn(answer);
  if (Number.isFinite(value) && /^\s*(?:\d|immediate)/i.test(String(answer))) {
    // Open the full list. A click toggles react-select's menu (closing it if
    // clearing the box already opened it); the down arrow only ever opens it.
    await field.focus().catch(() => {});
    await field.fill("").catch(() => {});
    if ((await field.getAttribute("aria-expanded").catch(() => null)) !== "true") await field.press("ArrowDown").catch(() => {});
    await page.waitForTimeout(600);
    const list = await field.getAttribute("aria-controls").catch(() => null);
    const scope = list ? page.locator(`[id="${list}"] [role=option]`) : page.locator("[role=option]:visible");
    const options = (await scope.evaluateAll((els) => els.slice(0, 80).map((el) => el.innerText || el.textContent || "")).catch(() => [])).map((text) => text.replace(/\s+/g, " ").trim());
    // Pay in LPA against rupee or lakh ranges; days (notice) against day/week/month ranges.
    const pick = /\blpa\b/i.test(String(answer)) ? salaryOption(options, value) : numericOption(options, value, { unitDays: /day|immediate/i.test(String(answer)) });
    if (pick) {
      await scope.nth(options.indexOf(pick)).click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(250);
      const shown = norm(await field.evaluate((el) => `${el.value || ""} ${(el.closest("[class*=control]") || el.closest("[class*=container]") || el.parentElement?.parentElement)?.innerText || ""}`).catch(() => ""));
      if (shown.includes(norm(pick).slice(0, 15))) return { ok: true };
    }
    await field.press("Escape").catch(() => {});
  }
  // A consent answered "Yes" picks the choice that agrees ("I acknowledge"); a
  // diversity answer picks the choice that declines, or "not a veteran". Never
  // anything else: no matching choice, no answer.
  // "How did you hear": the closest of its choices (company website, any website, job board, Other).
  const kindOf = /^yes$/i.test(String(answer).trim()) ? AGREE_CHOICE : /^prefer not to say$/i.test(String(answer).trim()) ? DECLINE_CHOICE : /not a protected veteran/i.test(String(answer)) ? NOT_VETERAN_CHOICE : String(answer).trim() === HOW_HEARD ? HOW_HEARD_CHOICE : null;
  if (kindOf) {
    await field.focus().catch(() => {});
    await field.fill("").catch(() => {});
    if ((await field.getAttribute("aria-expanded").catch(() => null)) !== "true") await field.press("ArrowDown").catch(() => {});
    await page.waitForTimeout(600);
    const list = await field.getAttribute("aria-controls").catch(() => null);
    const scope = list ? page.locator(`[id="${list}"] [role=option]`) : page.locator("[role=option]:visible");
    const options = (await scope.evaluateAll((els) => els.slice(0, 80).map((el) => el.innerText || el.textContent || "")).catch(() => [])).map((text) => text.replace(/\s+/g, " ").trim());
    const index = kindOf === HOW_HEARD_CHOICE ? options.indexOf(howHeardOption(options)) : options.findIndex((option) => kindOf.test(option));
    if (index >= 0) {
      await scope.nth(index).click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(250);
      const shown = norm(await field.evaluate((el) => `${el.value || ""} ${(el.closest("[class*=control]") || el.closest("[class*=container]") || el.parentElement?.parentElement)?.innerText || ""}`).catch(() => ""));
      if (shown.includes(norm(options[index]).slice(0, 15))) return { ok: true };
    }
    await field.press("Escape").catch(() => {});
  }
  return { ok: false, why: `None of the dropdown's choices matches your answer "${String(answer).slice(0, 40)}"` };
}

const AGREE_CHOICE = /^(?:yes|i agree|agree|i acknowledge|acknowledged?|i confirm|confirm(?:ed)?|i understand|understood|accept(?:ed)?|i have read|i accept|i consent)\b/i;
const DECLINE_CHOICE = /decline|prefer not|rather not|do not wish|don'?t wish|not to (?:say|answer|disclose|self-identify)|choose not/i;
const NOT_VETERAN_CHOICE = /not a (?:protected )?veteran|^i am not\b/i;
const HOW_HEARD_CHOICE = /how-heard/; // marker: picked by howHeardOption, not by a pattern

// Returns { ok, why } (why: what stopped it, in words for the person).
async function fillFieldDetailed(page, question, answer) {
  const fields = page.locator(`[data-nextoffer-q="${question.index}"]`);
  const count = await fields.count();
  if (!count) return { ok: false, why: "The field disappeared from the form" };
  const first = fields.first();
  const kind = await first.evaluate((el) => (el.tagName === "SELECT" ? "select" : el.type === "radio" ? "radio" : el.type === "checkbox" ? "checkbox" : el.type === "file" ? "file" : el.getAttribute("role") === "combobox" ? "combobox" : el.type === "number" ? "number" : "text"));

  if (kind === "file") return { ok: false }; // files are attached separately
  if (kind === "select") {
    const label = await first.evaluate((el, wanted) => {
      const norm = (t) => String(t).replace(/\s+/g, " ").trim().toLowerCase();
      return [...el.options].map((o) => o.textContent).find((t) => norm(t) === norm(wanted)) || null;
    }, answer);
    if (!label) return { ok: false, why: `None of the choices matches your answer "${String(answer).slice(0, 40)}"` };
    await first.selectOption({ label });
    return { ok: true };
  }
  if (kind === "radio" || kind === "checkbox") {
    const tick = async (field) => {
      await field.check({ force: true, timeout: 5000 }).catch(() => field.evaluate((el) => (el.closest("label") || el).click()));
      return { ok: await field.isChecked() };
    };
    // A lone "I confirm"-style checkbox answered yes.
    if (kind === "checkbox" && count === 1 && /^(checked|yes|true)$/i.test(answer)) return tick(first);
    for (let i = 0; i < count; i += 1) {
      const option = await fields.nth(i).getAttribute("data-nextoffer-opt");
      if (option && same(option, answer)) return tick(fields.nth(i));
    }
    return { ok: false, why: `None of the choices matches your answer "${String(answer).slice(0, 40)}"` };
  }
  if (kind === "combobox") return pickFromCombobox(page, first, answer);
  if (kind === "number") {
    // Only a plain number is typed; "3000 to 4000" is never rewritten. "16 LPA" becomes
    // 16 only when the question itself asks in lakhs ("Current CTC (LPA)").
    const lakhs = String(answer).match(/^\s*(\d+(?:\.\d+)?)\s*LPA\s*$/i);
    if (lakhs && /\b(?:lpa|lakhs?|lacs?)\b/i.test(question.label || "")) answer = lakhs[1];
    // A CGPA kept as "8.2/10" goes into a number box as 8.2.
    const outOfTen = String(answer).match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*10\s*$/);
    if (outOfTen) answer = outOfTen[1];
    if (!/^\s*-?\d+(?:\.\d+)?\s*$/.test(answer)) return { ok: false, why: `This field takes a number only; your answer is "${String(answer).slice(0, 40)}"` };
    await first.fill(answer.trim(), { timeout: 5000 });
    return { ok: (await first.inputValue().catch(() => "")).trim().length > 0 };
  }
  await first.fill(answer, { timeout: 5000 });
  return { ok: (await first.inputValue().catch(() => "")).trim().length > 0 };
}

async function fillField(page, question, answer) {
  return (await fillFieldDetailed(page, question, answer)).ok;
}

// ---------- the resume upload ----------

// Sites upload the file in the background as soon as it's picked (Greenhouse:
// to its file store, which answers 401 if the page hasn't finished starting up,
// then shows "Cannot read properties of undefined (reading 'uploadFile')").
const UPLOAD_ERROR = /cannot read properties of|upload failed|failed to upload|could(?:n'?t| not) upload|error uploading|file (?:is )?too (?:large|big)|unsupported file|invalid file type/i;

// Done when the page shows the file's name and no upload error; an error wins.
// A site that never shows the name, without an error, keeps the file in its input.
async function uploadVerdict(page, fileName, { timeoutMs = 4000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let seenName = false;
  while (Date.now() < deadline) {
    await wait(500);
    const text = await page.evaluate(() => document.body?.innerText || "").catch(() => "");
    const error = text.match(UPLOAD_ERROR);
    if (error) return { ok: false, why: `The site's resume upload failed ("${error[0]}"), so attach it yourself` };
    // Seen twice in a row, so an error that follows the name isn't missed.
    if (text.includes(fileName)) {
      if (seenName) return { ok: true };
      seenName = true;
    }
  }
  return { ok: true, unconfirmed: !seenName };
}

// Waits (up to timeoutMs) for the network to go quiet and the list of fields to
// stop changing between two looks.
async function waitForSettledForm(page, { timeoutMs = 10000 } = {}) {
  await page.waitForLoadState("networkidle", { timeout: Math.min(6000, timeoutMs) }).catch(() => {});
  const shape = async () => (await page.evaluate(extractFieldsInPage).catch(() => ({ questions: [] }))).questions.map((q) => `${q.type}:${q.label}`).join("|");
  const end = Date.now() + timeoutMs;
  let last = await shape();
  while (Date.now() < end) {
    await page.waitForTimeout(1000);
    const now = await shape();
    if (now === last) return;
    last = now;
  }
}

// present: the form has a resume field. ok: your resume is attached and uploaded.
async function attachResume(page, ctx, resume) {
  // Let the page finish starting up first: uploading too early is what fails.
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  const fileName = path.basename(resume.file);
  let why = "";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const found = await page.evaluate(extractFieldsInPage, { mark: true });
    const question = found.questions.find((q) => q.type === "file" && /resume|\bcv\b|curriculum/i.test(q.label) && classifyQuestion(q, ctx).status === "answered");
    if (!question) {
      if (attempt === 1) return { present: false };
      // The field is gone after the first try: some sites swap it for the uploaded file.
      return (await uploadVerdict(page, fileName, { timeoutMs: 1500 })).ok ? { present: true, ok: true } : { present: true, ok: false, why };
    }
    const input = page.locator(`[data-nextoffer-q="${question.index}"]`).first();
    const hasFile = await input.evaluate((el) => el.files && el.files.length > 0).catch(() => false);
    if (hasFile && attempt === 1) return { present: true, ok: true };
    try {
      await input.setInputFiles(resume.file);
    } catch (error) {
      why = `Couldn't attach the resume (${String(error.message).split("\n")[0].slice(0, 80)})`;
      continue;
    }
    const verdict = await uploadVerdict(page, fileName);
    if (verdict.ok) return { present: true, ok: true };
    why = verdict.why;
    await page.waitForTimeout(3000);
  }
  return { present: true, ok: false, why };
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

// The form's own Submit button: visible and enabled, named "Submit (application)"
// first, then a submit-type button inside the form, then "Apply" inside the form.
// Hidden buttons (Lever's hCaptcha stand-in) and the job page's "Apply" link at
// the top (Greenhouse) never count. Marks it so it can be clicked.
function markSubmitInPage() {
  document.querySelectorAll("[data-nextoffer-submit]").forEach((el) => el.removeAttribute("data-nextoffer-submit"));
  const visible = (el) => (el.offsetWidth > 0 || el.offsetHeight > 0) && getComputedStyle(el).visibility !== "hidden" && !el.disabled;
  const nameOf = (el) => String(el.innerText || el.value || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
  const rank = (el) => {
    const name = nameOf(el);
    if (/^(submit( your)?( application)?|send( application)?)$/i.test(name)) return 0;
    const inForm = Boolean(el.closest("form"));
    if (inForm && (el.type === "submit" || el.getAttribute("type") === "submit")) return /submit|apply|send/i.test(name) ? 1 : 2;
    if (inForm && /^apply( now)?$/i.test(name)) return 3;
    return 9;
  };
  const best = [...document.querySelectorAll("button, input[type=submit], [role=button]")]
    .filter(visible)
    .map((el) => [rank(el), el])
    .filter(([score]) => score < 9)
    .sort((a, b) => a[0] - b[0])[0];
  if (!best) return false;
  best[1].setAttribute("data-nextoffer-submit", "1");
  return true;
}

// Presses the form's own Submit button and waits for the site to confirm.
// Only called when every required field has an answer from your facts.
// A challenge drawn in the page: any visible CAPTCHA frame asking for a puzzle
// (hCaptcha images on Lever, reCAPTCHA, Cloudflare). Seen live: Lever showed one
// after Submit from GitHub servers and the frame-selector check missed it.
function challengeInPage() {
  return [...document.querySelectorAll("iframe")].some((frame) => {
    const where = `${frame.src || ""} ${frame.title || ""}`;
    if (!/hcaptcha|recaptcha|turnstile|challenges.cloudflare|arkoselabs|funcaptcha/i.test(where)) return false;
    if (!/challenge|bframe/i.test(where)) return false;
    const box = frame.getBoundingClientRect();
    const style = getComputedStyle(frame);
    return box.width > 80 && box.height > 80 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity || 1) > 0.1;
  });
}

// Greenhouse: "A verification code was sent to you@... enter the 8-character code".
const EMAIL_CODE = /verification code (?:was|has been) sent|enter the \d+[- ]character code|security code to (?:confirm|submit)/i;

// Presses the form's own Submit button and waits for the site to confirm.
// Only called when every required field has an answer from your facts.
// waitForPerson (watch mode, a window you can see): a CAPTCHA or an emailed code
// after Submit is left for you to finish in that window; the agent waits up to
// personMinutes for the confirmation. Unattended, it stops there and says why.
// codeReader (lib/mailCodes.js): when the site emails a security code, read it from
// your inbox, type it in and submit again. company narrows which email is the one.
async function submitAndConfirm(page, { timeoutMs = 45000, waitForPerson = false, personMinutes = 10, onUpdate = () => {}, codeReader = null, company = "" } = {}) {
  if (!(await page.evaluate(markSubmitInPage).catch(() => false))) return { outcome: "no_submit_button" };
  const button = page.locator("[data-nextoffer-submit='1']").first();
  const formUrl = page.url();
  // A banner that appeared late would swallow the click.
  await declineCookies(page);
  const clickedAt = Date.now();
  await button.click({ timeout: 10000 });
  let deadline = Date.now() + timeoutMs;
  let gate = null;
  let codeTried = false;
  let codeEntered = false;
  while (Date.now() < deadline) {
    await wait(1500);
    const snap = await page.evaluate(snapshotInPage, []).catch(() => null);
    let urlConfirmed = false;
    try {
      const now = new URL(snap?.url || page.url());
      urlConfirmed = Boolean(snap) && snap.url !== formUrl && CONFIRM_URL.test(now.pathname + now.search);
    } catch (_) {}
    if (snap && (urlConfirmed || (snap.marked === 0 && CONFIRM_TEXT.test(snap.text)))) return { outcome: "submitted", gate };
    const found = (await visibleChallenge(page)) || (await page.evaluate(challengeInPage).catch(() => false)) ? "captcha_challenge" : (await codeAsked(page)) ? "email_code" : null;
    if (found === "email_code" && codeReader && !codeTried) {
      codeTried = true;
      onUpdate({ phase: "code", message: "The site emailed a security code: reading it from your Gmail" });
      const code = await codeReader({ since: clickedAt, company }).catch(() => null);
      if (code && (await enterCode(page, code))) {
        // "After you enter the code, resubmit your application."
        if (await page.evaluate(markSubmitInPage).catch(() => false)) await page.locator("[data-nextoffer-submit='1']").first().click({ timeout: 10000 }).catch(() => {});
        deadline = Date.now() + timeoutMs;
        codeEntered = true;
        continue;
      }
    }
    // Code typed and resubmitted: the notice can linger while the site confirms.
    if (found === "email_code" && codeEntered) continue;
    if (found && !gate) {
      gate = found;
      if (!waitForPerson) return { outcome: found };
      onUpdate({ phase: "waiting", message: found === "email_code" ? "The site emailed you a code: type it into the form in this window, then submit." : "The site wants a CAPTCHA solved: please solve it in this window. The agent waits." });
      deadline = Date.now() + personMinutes * 60000;
    }
    if (!snap) continue; // navigating to the confirmation page
  }
  if (gate) return { outcome: gate };
  // The form is still there: usually a field the site rejected.
  return { outcome: "submit_unconfirmed" };
}

// Is the page asking for an emailed code? The whole page is read: on Greenhouse the
// notice sits below the job description, past the first 4000 characters that the
// confirmation check reads (missed on a real form, 26 Nov 2026). Greenhouse's own
// markup: <fieldset id="email-verification"> with inputs security-input-0..7.
function codeAsked(page) {
  return page
    .evaluate((source) => Boolean(document.querySelector("#email-verification, input[id^='security-input-']")) || new RegExp(source, "i").test(document.body?.innerText || ""), EMAIL_CODE.source)
    .catch(() => false);
}

// Types a one-time code: into eight single-character boxes (Greenhouse), or one
// code field. True when the boxes hold exactly the code.
async function enterCode(page, code) {
  const own = page.locator("#email-verification input:visible, input[id^='security-input-']:visible");
  const boxes = (await own.count().catch(() => 0)) >= code.length ? own : page.locator("input[maxlength='1']:visible");
  const count = await boxes.count().catch(() => 0);
  if (count >= code.length) {
    for (let i = 0; i < code.length; i += 1) {
      await boxes.nth(i).click({ timeout: 3000 }).catch(() => {});
      await boxes.nth(i).fill("").catch(() => {});
      await boxes.nth(i).pressSequentially(code[i], { delay: 40 }).catch(() => {});
    }
    const typed = (await boxes.evaluateAll((els) => els.map((el) => el.value || "")).catch(() => [])).join("");
    return typed.slice(0, code.length).toUpperCase() === code.toUpperCase();
  }
  const single = page.locator("input[autocomplete='one-time-code']:visible, input[id*='security' i]:visible, input[name*='security' i]:visible, input[aria-label*='code' i]:visible, input[id*='code' i]:visible").first();
  if (!(await single.count().catch(() => 0))) return false;
  await single.fill(code).catch(() => {});
  return (await single.inputValue().catch(() => "")).trim().toUpperCase() === code.toUpperCase();
}

function pageState(page) {
  return page.evaluate((info) => {
    const text = (document.body?.innerText || "").slice(0, 5000);
    const wall = document.querySelectorAll(info.wall).length > 0;
    return { text, wall };
  }, { wall: BOT_WALL });
}

// An application form asks who you are (email, name, phone) or for a file. A
// job list's search box and filters (where a closed job's link lands) is not one.
function isApplicationForm(questions = []) {
  return questions.length >= 2 && questions.some((q) => q.type === "file" || /e-?mail|first\s*name|last\s*name|full\s*name|^name\b|phone|mobile/i.test(q.label));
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
    if (isApplicationForm(found.questions)) return { ok: true };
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
  // Your skills (from the resume answers you saved) answer "strongest language?".
  const searchAnswers = options.skills ? null : await apps.getSetting(store, userKey, "searchAnswers", {}).catch(() => ({}));
  const skills = options.skills || [...(searchAnswers?.skillsPrimary || []), ...(searchAnswers?.skillsSecondary || [])];
  const ctx = { profile, resume, answerBank, skills, job: { company: app.company, location: app.job_location || "", mode: app.mode } };
  // Greenhouse's API lists every dropdown's choices; the page often hides them.
  const stored = app.questions_json ? JSON.parse(app.questions_json).questions || [] : [];
  const storedOptions = new Map(stored.filter((q) => q.options?.length).map((q) => [apps.questionKey(q.label), q.options]));

  const context = await browser.newContext({ locale: "en-IN", viewport: keepOpen ? null : { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    onUpdate({ phase: "opening", message: "Opening the application form…" });
    const opened = await openForm(page, app, onUpdate);
    if (!opened.ok) return { outcome: opened.outcome };
    await declineCookies(page);
    onUpdate({ phase: "filling", message: "Filling in your details…" });

    // 1. Attach the resume first: some sites read it and pre-fill fields,
    //    which the agent then corrects from your profile. The upload is checked
    //    (see attachResume): a form that takes a resume never goes without yours.
    const attach = resume ? await attachResume(page, ctx, resume) : { present: false };
    const resumeAttached = Boolean(attach.ok);
    // Some sites read the resume and redraw the form with what they found (Ashby):
    // fill only once it has settled, or a field can vanish mid-way.
    if (resumeAttached) await waitForSettledForm(page);

    // 2. Fill every other field whose answer comes from your facts.
    let found = await page.evaluate(extractFieldsInPage, { mark: true });
    // A site can redraw its form mid-way (Ashby, after reading the resume): the
    // field we were filling is gone. Then the form is read again and each field
    // found by its question; answers typed before the redraw are checked at the end.
    let current = found;
    let redrawn = false;
    const answers = new Map();
    const whereNow = (question) => (redrawn ? current.questions.find((q) => q.label === question.label && q.type === question.type) || null : question);
    const failedFill = (error) => ({ ok: false, why: `The form wouldn't take your answer (${String(error.message).split("\n")[0].slice(0, 80)})` });
    const fill = async (question, answer) => {
      let result = await fillFieldDetailed(page, whereNow(question) || question, answer).catch(failedFill);
      if (!result.ok && /disappeared|Timeout/i.test(result.why || "")) {
        await page.waitForTimeout(1500);
        const again = await page.evaluate(extractFieldsInPage, { mark: true }).catch(() => null);
        if (again?.questions?.length) {
          current = again;
          redrawn = true;
        }
        const target = whereNow(question);
        if (target) result = await fillFieldDetailed(page, target, answer).catch(failedFill);
      }
      return result;
    };
    const items = [];
    // AI-written answers: only if you turned them on, a provider key is set, and
    // this form doesn't ask for answers in your own words without AI.
    const writer = options.writeAnswer || writeAnswer;
    const aiOn = profile.aiAnswers === "yes" && (Boolean(options.writeAnswer) || Boolean(providerFrom())) && !formForbidsAi(found.questions);
    const aiAnswers = [];
    for (const question of found.questions) {
      if (!question.options?.length && storedOptions.has(apps.questionKey(question.label))) question.options = storedOptions.get(apps.questionKey(question.label));
      const item = classifyQuestion(question, ctx);
      let state = "skip";
      let need = item.need || null;
      // Your answer exists but the form wouldn't take it (kept apart: a re-sort
      // of the questions alone can't see this, only a browser can).
      let unfillable = false;
      if (question.type === "file") {
        const isResume = /resume|\bcv\b|curriculum/i.test(question.label);
        // Never sent without your resume where the form takes one, even if optional.
        state = isResume && resumeAttached ? "filled" : question.required || (isResume && attach.present) ? "needs" : "skip";
        if (state === "needs" && isResume && attach.present) {
          need = attach.why || "The resume didn't attach";
          unfillable = true;
        } else if (state === "needs") need = need || (resume ? "Only your resume is ever attached" : "Upload your resume first");
        items.push({ index: question.index, label: question.label, type: question.type, required: question.required || isResume, state, need, unfillable });
        continue;
      } else if (item.status === "answered") {
        const result = await fill(question, String(item.answer));
        if (result.ok) answers.set(question, String(item.answer));
        state = result.ok ? "filled" : question.required ? "needs" : "skip";
        if (!result.ok) {
          unfillable = true;
          need = result.why || "The form wouldn't take your saved answer";
        }
      } else if (question.required && item.status === "needs_you" && aiOn) {
        // An open question nothing you saved answers: the AI writes it from your
        // resume, or says it can't (then it's yours, as before).
        const written = await writer(question, { profile, skills, resumeText: options.resumeText, job: { title: app.title, company: app.company, description: options.jobDescription } }).catch((error) => ({ needsPerson: true, why: error.message }));
        if (written.answer) {
          const result = await fill(question, written.answer);
          state = result.ok ? "filled" : "needs";
          if (result.ok) {
            answers.set(question, written.answer);
            aiAnswers.push({ question: question.label, answer: written.answer, provider: written.provider, reusable: reusable(question, app.company) });
          } else {
            unfillable = true;
            need = result.why || "The form wouldn't take the written answer";
          }
        } else {
          state = "needs";
          need = written.why || need;
        }
      } else if (question.required) {
        state = "needs";
      }
      items.push({ index: question.index, label: question.label, type: question.type, required: question.required, state, need, unfillable });
    }
    // After a redraw, answers typed before it may be gone: check each once and
    // type it again where the field is empty (or a dropdown is back to "Select...").
    if (redrawn) {
      const again = await page.evaluate(extractFieldsInPage, { mark: true }).catch(() => null);
      if (again?.questions?.length) current = again;
      for (const [question, answer] of answers) {
        const target = whereNow(question);
        if (!target) continue;
        const empty = await page.locator(`[data-nextoffer-q="${target.index}"]`).first().evaluate((el) => {
          if (el.type === "radio" || el.type === "checkbox" || el.type === "file") return false;
          if (el.getAttribute("role") === "combobox") {
            const shown = String((el.closest("[class*=control]") || el.parentElement)?.innerText || "").trim();
            return !shown || /^(select|choose)\b/i.test(shown);
          }
          return !String(el.value || "").trim();
        }).catch(() => false);
        if (empty) await fillFieldDetailed(page, target, answer).catch(() => {});
      }
    }
    // The upload failed and the site then hid its file field: still blocked.
    if (attach.present && !attach.ok && !items.some((i) => i.type === "file" && i.state === "needs")) {
      items.push({ index: -1, label: "Resume/CV", type: "file", required: true, state: "needs", need: attach.why || "The resume didn't attach", unfillable: true });
    }
    const filled = items.filter((i) => i.state === "filled").length;
    const needs = items.filter((i) => i.state === "needs");
    await page.evaluate(paintInPage, { items, filled, total: items.length, needs: needs.length, firstNeeds: needs[0]?.index ?? -1 }).catch(() => {});

    const screenDir = options.screenDir || SCREEN_DIR;
    fs.mkdirSync(screenDir, { recursive: true });
    const screenshot = path.join(screenDir, `app-${app.id}-filled.png`);
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => {});
    const summary = { aiAnswers, filled, total: items.length, needs: needs.map((i) => i.label), needsWhy: needs.map((i) => ({ label: i.label, why: i.need || "" })), unfilled: items.filter((i) => i.unfillable && i.required).map((i) => i.label), screenshot };
    // What the form asked, for the Auto-apply page's question list.
    const form = { questions: found.questions, captcha: found.captcha, formUrl: page.url() };
    if (!keepOpen) {
      if (!options.autoSubmit || needs.length) return { outcome: needs.length ? "needs_you" : "dry_run", ...summary, items, form };
      // Remove the agent's own banner and outlines so the site sees only the form.
      await page.evaluate(() => document.getElementById("nextoffer-banner")?.remove()).catch(() => {});
      const sent = await submitAndConfirm(page, { waitForPerson: Boolean(options.waitForPerson), onUpdate, codeReader: options.codeReader || null, company: app.company });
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

module.exports = { CONFIRM_TEXT, FILLER_VERSION, bestOption, createFillManager, fillApplication, fillField, isApplicationForm, markSubmitInPage };
