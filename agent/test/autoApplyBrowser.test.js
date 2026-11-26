const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore } = require("../lib/store");
const { fillApplication } = require("../lib/filler");
const { launchBrowser, launchPersistentBrowser } = require("../lib/forms");

// Local copies of the three things that stopped every real application
// (19-26 Nov 2026), now finished by the agent. Nothing leaves this machine.

const IDENTITY = `
  <label for="first_name">First Name*</label><input id="first_name" name="first_name" aria-label="First Name" required>
  <label for="email">Email*</label><input id="email" name="email" aria-label="Email" required>`;

// 1. Greenhouse's emailed security code, as on Cleo's form (26 Nov 2026): the job
// description first (8400 characters of page), then the form; after Submit, its
// own markup (fieldset#email-verification, inputs security-input-0..7, Submit
// disabled until all 8 are typed). "After you enter the code, resubmit."
const DESCRIPTION = `<h1>Software Engineer</h1>${"<p>We build payment tools used by millions of people. You will design APIs, review code and own services end to end with a small remote team.</p>".repeat(60)}`;
const CODE_GATE = `<!doctype html><html><head><meta charset="utf-8"></head><body>${DESCRIPTION}
<form id="f" onsubmit="event.preventDefault(); sent();">${IDENTITY}
  <div id="after"></div>
  <button type="submit" id="go">Submit application</button></form>
<script>
  window.tries = 0;
  function sent() {
    const boxes = [...document.querySelectorAll("input[id^='security-input-']")];
    if (boxes.length && boxes.map((b) => b.value).join("") === "92345235") { location.href = "/thanks"; return; }
    window.tries += 1;
    if (!boxes.length) {
      document.getElementById("after").innerHTML = '<div class="email-verification"><div class="divider" role="separator"></div><fieldset id="email-verification">' +
        "<legend>A verification code was sent to asha@example.com. To submit your application, enter the 8-character code to confirm you're a human.</legend>" +
        '<label aria-hidden="true" id="email-verification-label" for="security-input-0">Security code</label><div class="email-verification__wrapper">' +
        Array.from({ length: 8 }, (_, i) => '<input id="security-input-' + i + '" type="text" maxlength="1" aria-required="true" style="width:2em">').join("") + "</div></fieldset></div>";
      const go = document.getElementById("go");
      go.disabled = true;
      document.getElementById("after").addEventListener("input", () => { go.disabled = boxes.length === 0 && [...document.querySelectorAll("input[id^='security-input-']")].some((b) => !b.value); });
    } else document.getElementById("after").insertAdjacentHTML("beforeend", "<p>That code is not right.</p>");
  }
</script></body></html>`;

// 2. An open question nothing you saved answers.
const ESSAY = (pledge = "") => `<!doctype html><html><head><meta charset="utf-8"></head><body>
<form id="f" action="/thanks" method="get">${IDENTITY}
  <label for="q_remote">Tell us about your experience working in an async and/or remote environment.*</label>
  <textarea id="q_remote" name="q_remote" required></textarea>${pledge}
  <button type="submit">Submit application</button></form></body></html>`;
const PLEDGE = `<input type="checkbox" id="pledge" name="pledge"><label for="pledge">I confirm these answers are in my own words, without the use of AI.</label>`;

// 3. Searchable dropdowns whose choices only appear when opened: a privacy notice
// ("I acknowledge") and a diversity question ("Decline to self-identify").
const combo = (id, label, name) => `
  <label id="${id}-label" for="${id}">${label}*</label>
  <div class="select__container"><div class="select__control"><div class="select__single-value"></div>
    <input id="${id}" class="select__input" role="combobox" aria-labelledby="${id}-label" aria-required="true" autocomplete="off"></div>
    <input class="requiredInput" name="${name}" required tabindex="-1" aria-hidden="true" value="" style="opacity:0;position:absolute;pointer-events:none">
    <div class="select__menu" id="${id}-listbox" hidden></div></div>`;
const DROPDOWNS = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<form id="f" action="/thanks" method="get">${IDENTITY}
  ${combo("q_privacy", "I acknowledge that I have read the Candidate Privacy Notice", "privacy")}
  ${combo("q_hispanic", "Are you Hispanic/Latino?", "hispanic")}
  ${combo("q_heard", "How did you learn about this position", "heard")}
  <button type="submit">Submit application</button></form>
<script>
  const CHOICES = { q_privacy: ["I do not acknowledge", "I acknowledge"], q_hispanic: ["Yes", "No", "Decline to self-identify"], q_heard: ["LinkedIn", "Employee referral", "Point72 website", "Other"] };
  for (const [id, all] of Object.entries(CHOICES)) {
    const input = document.getElementById(id);
    const box = input.closest(".select__container");
    const menu = box.querySelector(".select__menu");
    const show = (list) => {
      menu.innerHTML = list.map((t) => '<div role="option">' + t + "</div>").join("");
      menu.hidden = !list.length;
      input.setAttribute("aria-expanded", String(Boolean(list.length)));
      if (list.length) input.setAttribute("aria-controls", menu.id); else input.removeAttribute("aria-controls");
    };
    input.addEventListener("input", () => { const q = input.value.trim().toLowerCase(); show(q ? all.filter((t) => t.toLowerCase().includes(q)) : []); });
    input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") show(all); if (e.key === "Escape") show([]); });
    menu.addEventListener("click", (e) => {
      if (e.target.getAttribute("role") !== "option") return;
      box.querySelector(".select__single-value").textContent = e.target.textContent;
      box.querySelector(".requiredInput").value = e.target.textContent;
      input.value = "";
      show([]);
    });
  }
</script></body></html>`;

const received = [];
function site() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (url.pathname === "/thanks") {
      received.push(Object.fromEntries(url.searchParams));
      return res.end("<h1>Thank you for applying!</h1><p>We've received your application.</p>");
    }
    if (url.pathname === "/code") return res.end(CODE_GATE);
    if (url.pathname === "/essay") return res.end(ESSAY());
    if (url.pathname === "/pledge") return res.end(ESSAY(PLEDGE));
    if (url.pathname === "/dropdowns") return res.end(DROPDOWNS);
    res.end("not found");
  });
}

async function newStore() {
  const store = localStore(openDb(":memory:"));
  await ensureOwnerSchema(store);
  return store;
}

const PROFILE = { fullName: "Asha Rao", email: "asha@example.com", city: "Bengaluru", country: "India", totalYears: "2" };
const appAt = (port, route, id) => ({ id, user_key: "me", job_id: `test:acme:${id}`, company: "Acme", title: "Backend Engineer", url: `http://127.0.0.1:${port}/${route}`, ats: "test", mode: "remote", job_location: "Remote, India", questions_json: null });

async function withSite(t, body, launch = () => launchBrowser({ headless: true })) {
  let browser;
  try {
    browser = await launch();
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  const server = site();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-auto-"));
  try {
    const store = await newStore();
    const run = (route, id, options = {}) =>
      fillApplication(browser, store, "me", appAt(server.address().port, route, id), { profile: PROFILE, resume: null, keepOpen: false, autoSubmit: true, screenDir: tmp, skills: ["Node.js"], ...options });
    await body(run);
  } finally {
    await browser.close();
    server.close();
  }
}

test("auto-apply: the emailed security code is read from your inbox, typed into the boxes, and the form resubmitted", { timeout: 180000 }, async (t) => {
  await withSite(t, async (run) => {
    const asked = [];
    const codeReader = async (query) => {
      asked.push(query);
      await new Promise((r) => setTimeout(r, 300));
      return "92345235";
    };
    const before = Date.now();
    const done = await run("code", 31, { codeReader });
    assert.equal(done.outcome, "submitted");
    assert.equal(asked.length, 1);
    assert.equal(asked[0].company, "Acme", "only this company's code");
    assert.ok(asked[0].since >= before && asked[0].since <= Date.now(), "only mail sent after this Submit");
    // No code in the inbox: it stops and says why, as before.
    assert.equal((await run("code", 32, { codeReader: async () => null })).outcome, "email_code");
    // No reader (you didn't turn it on): stops at the code.
    assert.equal((await run("code", 33)).outcome, "email_code");
  });
});

test("auto-apply: an open question is answered from your resume when you allow it, never on a no-AI form", { timeout: 180000 }, async (t) => {
  await withSite(t, async (run) => {
    const asked = [];
    const writeAnswer = async (question, facts) => {
      asked.push({ question, facts });
      return { answer: "At Acme Payments I worked fully remote across three time zones, async-first with written design docs.", provider: "test/model" };
    };
    const options = { writeAnswer, resumeText: "RESUME TEXT", jobDescription: "Remote-first team" };
    // Not turned on: yours, as before.
    assert.equal((await run("essay", 41, options)).outcome, "needs_you");
    assert.equal(asked.length, 0);
    // Turned on: written, typed, submitted.
    const done = await run("essay", 42, { ...options, profile: { ...PROFILE, aiAnswers: "yes" } });
    assert.equal(done.outcome, "submitted");
    assert.equal(asked.length, 1);
    assert.match(asked[0].question.label, /async and\/or remote/);
    assert.equal(asked[0].facts.resumeText, "RESUME TEXT");
    assert.equal(asked[0].facts.job.description, "Remote-first team");
    assert.equal(done.aiAnswers.length, 1);
    assert.equal(done.aiAnswers[0].reusable, true);
    assert.match(received.at(-1).q_remote, /three time zones/);
    // The form asks for your own words: no AI, even when turned on.
    const pledged = await run("pledge", 43, { ...options, profile: { ...PROFILE, aiAnswers: "yes" } });
    assert.equal(pledged.outcome, "needs_you");
    assert.equal(asked.length, 1, "the writer wasn't asked");
  });
});

test("auto-apply: a consent picks the choice that agrees, a diversity question the one that declines", { timeout: 180000 }, async (t) => {
  await withSite(t, async (run) => {
    // Without your one-time permission, the consent is yours.
    assert.equal((await run("dropdowns", 51)).outcome, "needs_you");
    const done = await run("dropdowns", 52, { profile: { ...PROFILE, acceptConsents: "yes" } });
    assert.equal(done.outcome, "submitted", JSON.stringify(done.needsWhy || done.unfilled));
    assert.equal(received.at(-1).privacy, "I acknowledge");
    assert.equal(received.at(-1).hispanic, "Decline to self-identify");
    assert.equal(received.at(-1).heard, "Point72 website", "the list's own words for the company's site");
  });
});

test("auto-apply: the laptop browser keeps its profile between runs and fills forms like the cloud one", { timeout: 180000 }, async (t) => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-profile-"));
  await withSite(t, async (run) => {
    const done = await run("essay", 61, { profile: { ...PROFILE, aiAnswers: "yes" }, writeAnswer: async () => ({ answer: "Two years fully remote at Acme Payments.", provider: "test/model" }), resumeText: "x" });
    assert.equal(done.outcome, "submitted");
  }, () => launchPersistentBrowser({ userDataDir, headless: true }));
  assert.ok(fs.readdirSync(userDataDir).length > 0, "the profile folder holds the browser's data");
});
