"use strict";

// Reads application-form questions. READ-ONLY: never types, never submits.
// Greenhouse: public job-board API (no browser). Ashby, Workable, Lever,
// SmartRecruiters: the page is opened in your installed Edge/Chrome through
// playwright-core and the visible form fields are listed. The same field
// listing (with { mark: true }) tags each field for the filler (lib/filler.js).

const { requestWithRetry } = require("./util");

function apiQuestionType(fields = []) {
  const types = fields.map((field) => field.type);
  if (types.includes("input_file")) return "file";
  if (types.some((type) => /select/.test(type))) return "choice";
  if (types.includes("textarea")) return "long_text";
  return "text";
}

async function readGreenhouse(app, job) {
  const [, slug, externalId] = String(app.job_id).split(":");
  const jobId = job?.detail_ref || externalId;
  const data = await requestWithRetry(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${jobId}?questions=true`);
  const questions = (data?.questions || []).map((question) => ({
    label: String(question.label || "").replace(/\s+/g, " ").trim(),
    required: Boolean(question.required),
    type: apiQuestionType(question.fields),
    options: (question.fields || []).flatMap((field) => (field.values || []).map((value) => String(value.label))),
  }));
  // Demographic questions are a separate block on Greenhouse.
  for (const question of data?.demographic_questions?.questions || []) {
    questions.push({
      label: String(question.name || question.label || "").trim(),
      required: Boolean(question.required),
      type: "choice",
      options: (question.answer_options || []).map((option) => String(option.label)),
    });
  }
  return { questions, method: "api", captcha: false, formUrl: data?.absolute_url || app.url };
}

// Runs inside the page: list visible fields (shadow DOM included) with labels.
// With mark, each field gets data-nextoffer-q="<question index>" (and radio or
// checkbox options data-nextoffer-opt="<option label>") so it can be filled.
function extractFieldsInPage(opts) {
  const mark = Boolean(opts && opts.mark);
  // Icon fallbacks ("SVGs not supported by this browser.") are not part of a label.
  // "*" and Lever's "✱" mark required fields; they aren't part of the question.
  const clean = (text) => String(text || "").replace(/SVGs not supported by this browser\.?/gi, "").replace(/\s+/g, " ").replace(/\s*[*✱]\s*$/, "").replace(/^[*✱]\s*/, "").trim();
  const textOf = (node) => {
    if (!node) return "";
    const copy = node.cloneNode(true);
    if (copy.querySelectorAll) copy.querySelectorAll("svg, style, script").forEach((child) => child.remove());
    return copy.textContent;
  };
  const byIds = (root, ids) => String(ids || "").split(/\s+/).filter(Boolean).map((id) => textOf(root.getElementById ? root.getElementById(id) : document.getElementById(id))).join(" ");
  const visible = (el) => {
    if (el.type === "file") return true;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0 || el.closest("label");
  };
  const all = [];
  const walk = (root) => {
    all.push(...root.querySelectorAll("input, select, textarea"));
    for (const host of root.querySelectorAll("*")) if (host.shadowRoot) walk(host.shadowRoot);
  };
  walk(document);

  // The field's own heading: an element like <span id="..._label"> in its container.
  const headingFor = (el) => {
    let node = el.parentElement;
    for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
      const heading = node.querySelector("[id$='_label'], [id$='-label']");
      if (heading && !heading.contains(el)) return textOf(heading);
    }
    return "";
  };
  const labelFor = (el) => {
    const root = el.getRootNode();
    const byId = el.id && root.querySelector ? root.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
    const candidates = [
      byIds(root, el.getAttribute("aria-labelledby")),
      el.getAttribute("aria-label"),
      textOf(byId),
      textOf(el.closest("label")),
      textOf(el.closest("fieldset")?.querySelector("legend")),
    ];
    let label = candidates.map(clean).find((text) => text && text.length > 1 && text.length < 400);
    // File inputs are often labelled only by an upload icon or "Attach"; the
    // field's own id ("resume", "cover_letter") says which file it wants, then
    // the field heading.
    if (el.type === "file" && !/resume|\bcv\b|cover|curriculum/i.test(label || "")) {
      const ref = `${el.id} ${el.name}`.replace(/[_-]+/g, " ");
      const heading = clean(headingFor(el));
      if (/\bcover\b/i.test(ref)) label = "Cover letter";
      else if (/resume|\bcv\b|curriculum/i.test(ref)) label = "Resume/CV";
      else if (/resume|\bcv\b|cover|curriculum/i.test(heading)) label = heading;
      else if (!label || !/upload|attach|autofill/i.test(label)) label = heading || label;
    }
    if (!label) {
      // Nearest preceding text block inside the field's container.
      let node = el.parentElement;
      for (let depth = 0; node && depth < 4 && !label; depth += 1, node = node.parentElement) {
        const text = clean([...node.childNodes].filter((c) => c !== el && !(c.contains && c.contains(el))).map((c) => textOf(c)).join(" "));
        if (text && text.length < 400) label = text;
      }
    }
    return label || el.placeholder || el.name || "";
  };
  const requiredOf = (el, label) => el.required || el.getAttribute("aria-required") === "true" || /[*✱]\s*$|^[*✱]/.test(label);
  // A choice question written above its options with no label/legend tying them
  // together (Lever: <div class="application-label">Notice Period</div> then the
  // options list): the nearest earlier block with text and no fields of its own.
  const questionAbove = (el) => {
    let node = el;
    for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
      const before = node.previousElementSibling;
      if (!before || before.querySelector("input, select, textarea")) continue;
      const text = clean(textOf(before));
      if (text.length > 1 && text.length < 400) return text;
    }
    return "";
  };

  const questions = [];
  const groups = new Map();
  for (const el of all) {
    const type = (el.type || el.tagName).toLowerCase();
    if (["hidden", "submit", "button", "reset", "search", "image"].includes(type)) continue;
    if (/recaptcha|captcha|honeypot|^h-captcha/i.test(`${el.name} ${el.id} ${el.className}`)) continue;
    // A searchable dropdown's validation stand-in (react-select's "requiredInput",
    // used by Greenhouse): invisible, unfocusable, hidden from screen readers. It
    // is filled by picking in the dropdown itself, never typed into.
    if (type !== "file" && el.getAttribute("aria-hidden") === "true" && el.tabIndex < 0) continue;
    if (!visible(el)) continue;
    const rawLabel = labelFor(el);
    if (type === "radio" || type === "checkbox") {
      const key = el.name || rawLabel;
      // The block around the options, if it holds only this question's options: a
      // checkbox sitting straight in the form would otherwise borrow the first label
      // on the page ("First Name") as its question.
      const ownOnly = (box) => box && [...box.querySelectorAll("input, select, textarea")].every((f) => f === el || f.type === "hidden" || (el.name && f.name === el.name));
      const container = el.closest("fieldset, [role=radiogroup], [role=group]") || [el.parentElement?.parentElement, el.parentElement].find(ownOnly) || null;
      const root = el.getRootNode();
      const groupLabel =
        clean(byIds(root, container?.getAttribute?.("aria-labelledby"))) ||
        clean(container?.getAttribute?.("aria-label")) ||
        clean(textOf(container?.querySelector("legend, label:not(:has(input))"))) ||
        // Not the first option's own text ("90 days or less"): the question above the options.
        (el.closest("label") ? questionAbove(el.closest("label")) : "") ||
        rawLabel;
      // The option's own text: a label around it, else <label for=its id> (Greenhouse
      // checkbox groups), never its internal value ("26217290008") unless that's all there is.
      const forLabel = el.id && root.querySelector ? root.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
      const optionLabel = clean(textOf(el.closest("label")) || textOf(forLabel) || el.getAttribute("aria-label") || el.value);
      if (!groups.has(key)) {
        groups.set(key, { index: questions.length, label: type === "checkbox" && !el.name ? rawLabel : groupLabel, required: requiredOf(el, groupLabel), type: type === "radio" ? "choice" : "checkbox", options: [] });
        questions.push(groups.get(key));
      }
      if (optionLabel && optionLabel !== groups.get(key).label) groups.get(key).options.push(optionLabel);
      if (mark) {
        el.setAttribute("data-nextoffer-q", String(groups.get(key).index));
        el.setAttribute("data-nextoffer-opt", optionLabel || "");
      }
      continue;
    }
    const question = {
      index: questions.length,
      label: clean(rawLabel),
      required: requiredOf(el, rawLabel),
      type: type === "file" ? "file" : el.tagName === "SELECT" ? "choice" : el.tagName === "TEXTAREA" ? "long_text" : "text",
      options: el.tagName === "SELECT" ? [...el.options].map((o) => clean(o.textContent)).filter((t) => t && !/^select|^choose|^--/i.test(t)) : [],
      // Searchable dropdowns (Greenhouse's react-select) are text inputs with role=combobox.
      combobox: el.getAttribute("role") === "combobox",
    };
    if (question.label) {
      questions.push(question);
      if (mark) el.setAttribute("data-nextoffer-q", String(question.index));
    }
  }
  // A file input without a label next to a "Resume" heading is the resume.
  for (const q of questions) if (q.type === "file" && !/resume|cv|cover/i.test(q.label)) q.label = `${q.label} (file upload)`.trim();
  const captcha = Boolean(document.querySelector("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], .g-recaptcha, [data-sitekey], textarea[name='g-recaptcha-response']"));
  return { questions, captcha, url: location.href };
}

function formUrlFor(app) {
  // Greenhouse's embeddable form is the plain application form, even for
  // companies that host the job description on their own site.
  if (app.ats === "greenhouse") {
    const [, slug, jobId] = String(app.job_id || "").split(":");
    if (slug && jobId) return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(slug)}&token=${encodeURIComponent(jobId)}`;
  }
  const url = new URL(app.url);
  if (app.ats === "ashby" && !/\/application\/?$/.test(url.pathname)) url.pathname = `${url.pathname.replace(/\/$/, "")}/application`;
  if (app.ats === "workable" && !/\/apply\/?$/.test(url.pathname)) url.pathname = `${url.pathname.replace(/\/$/, "")}/apply`;
  if (app.ats === "lever" && !/\/apply\/?$/.test(url.pathname)) url.pathname = `${url.pathname.replace(/\/$/, "")}/apply`;
  return url.toString();
}

const BROWSER_CHANNELS = ["msedge", "chrome"];

async function launchBrowser({ headless = true } = {}) {
  const { chromium } = require("playwright-core");
  let lastError;
  for (const channel of BROWSER_CHANNELS) {
    try {
      return await chromium.launch({ channel, headless, args: headless ? [] : ["--start-maximized"] });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Couldn't start Edge or Chrome: ${lastError?.message?.split("\n")[0]}`);
}

// A browser with a profile that persists between runs (cookies, history), on your
// own machine: to a job site it looks like a returning visitor on a home
// connection, which sees far fewer CAPTCHAs than a fresh cloud browser. To the
// filler it looks like an ordinary browser: each "context" is a set of tabs in the
// one profile, closed tab by tab.
async function launchPersistentBrowser({ userDataDir, headless = true } = {}) {
  const { chromium } = require("playwright-core");
  let context = null;
  let lastError;
  for (const channel of BROWSER_CHANNELS) {
    try {
      context = await chromium.launchPersistentContext(userDataDir, { channel, headless, locale: "en-IN", viewport: { width: 1280, height: 900 } });
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!context) throw new Error(`Couldn't start Edge or Chrome: ${lastError?.message?.split("\n")[0]}`);
  return {
    contexts: () => [context],
    async newContext() {
      const pages = [];
      return {
        async newPage() {
          const page = await context.newPage();
          pages.push(page);
          return page;
        },
        pages: () => pages,
        async close() {
          for (const page of pages) await page.close().catch(() => {});
        },
      };
    },
    async close() {
      await context.close().catch(() => {});
    },
  };
}

// A cookie banner over the page swallows clicks (Workable's covers the Submit
// button: "locator.click: Timeout", 1 Dec 2026). Closed by declining: only a
// "Decline all" / "Only necessary" button, never accepting anything.
const COOKIE_DECLINE = /^(?:decline|reject|refuse|deny)(?: all)?(?: (?:optional |non-essential )?cookies)?$|^(?:only |use )?(?:strictly )?(?:necessary|essential)(?: cookies)?(?: only)?$/i;
async function declineCookies(page) {
  const buttons = page.locator("[data-ui*='cookie' i] button, button[data-ui*='cookie' i], [id*='cookie' i] button, [class*='cookie' i] button, #onetrust-reject-all-handler").filter({ hasText: COOKIE_DECLINE });
  const count = await buttons.count().catch(() => 0);
  for (let i = 0; i < Math.min(count, 5); i += 1) {
    const button = buttons.nth(i);
    if (!(await button.isVisible().catch(() => false))) continue;
    if (!(await button.click({ timeout: 3000 }).then(() => true, () => false))) continue;
    await page.waitForTimeout(500);
    return true;
  }
  return false;
}

async function readInBrowser(browser, app) {
  const context = await browser.newContext({ locale: "en-IN", viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto(formUrlFor(app), { waitUntil: "domcontentloaded", timeout: 45000 });
    if (app.ats === "smartrecruiters") {
      // The form opens behind "I'm interested" (a link, not a submit).
      const interested = page.getByRole("link", { name: /i'?m interested|apply/i }).or(page.getByRole("button", { name: /i'?m interested|apply/i })).first();
      if (await interested.count()) {
        await Promise.all([page.waitForLoadState("domcontentloaded").catch(() => {}), interested.click({ timeout: 15000 })]);
      }
    }
    await page.waitForTimeout(5000);
    const bodyText = (await page.locator("body").innerText({ timeout: 10000 }).catch(() => "")).slice(0, 5000);
    if (/no longer (accepting|available)|position (has been )?(filled|closed)|job (is )?(closed|expired)|page not found/i.test(bodyText)) {
      return { closed: true, questions: [], method: "browser", formUrl: page.url() };
    }
    const result = await page.evaluate(extractFieldsInPage);
    // A bot check instead of the form: never try to get past it.
    const botWall = await page.locator("iframe[src*='captcha-delivery'], iframe[src*='challenges.cloudflare'], iframe[src*='hcaptcha'], iframe[title*='challenge' i]").count();
    if (!result.questions.length && (botWall || /verify you are human|unusual (traffic|activity)|are you a robot|suspicious activity/i.test(bodyText))) {
      return { blocked: true, questions: [], method: "browser", formUrl: page.url() };
    }
    return { questions: result.questions, captcha: result.captcha, method: "browser", formUrl: result.url };
  } finally {
    await context.close();
  }
}

module.exports = { declineCookies, extractFieldsInPage, formUrlFor, launchBrowser, launchPersistentBrowser, readGreenhouse, readInBrowser };
