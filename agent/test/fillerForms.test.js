const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore } = require("../lib/store");
const apps = require("../lib/applications");
const { bestOption, fillApplication, isApplicationForm } = require("../lib/filler");
const { launchBrowser } = require("../lib/forms");

// A local copy of the parts of Greenhouse's current application form that the
// filler got wrong on real forms (November 2026). Nothing leaves this machine.
//  - searchable dropdowns (react-select): options appear in the dropdown's own
//    list (aria-controls) only after typing, plus an invisible "required" stand-in
//    input that is filled by picking, never by typing;
//  - a hidden list of every country with a phone code (role=option, not shown);
//  - a location picker that searches only on real key presses, and knows
//    "Bengaluru" and "Bangalore" but not "bengalore";
//  - file inputs labelled "Attach" whose id says resume / cover letter;
//  - an "Apply" button at the top of the page, and a hidden submit button
//    (Lever's hCaptcha stand-in) before the real one.
const combo = (id, label) => `
  <label id="${id}-label" for="${id}">${label}<span aria-hidden="true">*</span></label>
  <div class="select__container" data-for="${id}"><div class="select__control"><div class="select__single-value"></div>
    <input id="${id}" class="select__input" role="combobox" aria-labelledby="${id}-label" aria-required="true" autocomplete="off"></div>
    <input class="requiredInput" required tabindex="-1" aria-hidden="true" value="" style="opacity:0;position:absolute;pointer-events:none;width:100%;bottom:0;left:0">
    <div class="select__menu" id="${id}-listbox" hidden></div></div>`;

const page = (extra = "") => `<!doctype html><html><body>
  <ul style="display:none">${["Afghanistan +93", "India +91", "Indonesia +62"].map((c) => `<li role="option">${c}</li>`).join("")}</ul>
  <button type="button" aria-label="Apply">Apply</button>
  <form id="f" action="/thanks" method="get">
    <label for="first_name">First Name*</label><input id="first_name" aria-label="First Name" required>
    <label for="last_name">Last Name*</label><input id="last_name" aria-label="Last Name" required>
    <label for="email">Email*</label><input id="email" aria-label="Email" required>
    ${combo("country", "Country")}
    <label for="phone">Phone*</label><input id="phone" type="tel" aria-label="Phone" required>
    ${combo("candidate-location", "Location (City)")}
    <div><div id="upload-label-resume">Resume/CV</div><label class="visually-hidden" for="resume">Attach</label><input id="resume" type="file" style="position:absolute;width:1px;height:1px;overflow:hidden"></div>
    <div><div id="upload-label-cover_letter">Cover Letter</div><label class="visually-hidden" for="cover_letter">Attach</label><input id="cover_letter" type="file" style="position:absolute;width:1px;height:1px;overflow:hidden"></div>
    ${combo("q_residence", "Country / Place of Residence")}
    <label for="q_salary">What is your annual salary expectation?*</label><input id="q_salary" aria-label="What is your annual salary expectation?" required>
    ${extra}
    <button id="hcaptchaSubmitBtn" type="submit" class="hidden" style="display:none"></button>
    <button type="submit">Submit application</button>
  </form>
<script>
  window.picked = {};
  const COUNTRIES = ["British Indian Ocean Territory +246", "India +91", "Indonesia +62"];
  const PLACES = ["British Indian Ocean Territory", "India", "Indonesia"];
  const GEO = { bengaluru: ["Bengaluru, Karnataka, India"], bangalore: ["Bangalore, Karnataka, India", "Bangalore (East), Karnataka, India"] };
  function setup(id, source, onKeysOnly) {
    const input = document.getElementById(id);
    const box = input.closest(".select__container");
    const menu = box.querySelector(".select__menu");
    const show = (list) => {
      menu.innerHTML = list.map((t) => '<div role="option">' + t + "</div>").join("");
      menu.hidden = !list.length;
      if (list.length) input.setAttribute("aria-controls", menu.id); else input.removeAttribute("aria-controls");
    };
    const search = () => {
      const q = input.value.trim().toLowerCase();
      if (!q) return show([]);
      if (typeof source === "function") setTimeout(() => show(source(q)), 300);
      else show(source.filter((t) => t.toLowerCase().includes(q)));
    };
    // The location picker searches only on real key presses, like the geocoder.
    input.addEventListener(onKeysOnly ? "keyup" : "input", search);
    menu.addEventListener("click", (e) => {
      if (e.target.getAttribute("role") !== "option") return;
      box.querySelector(".select__single-value").textContent = e.target.textContent;
      box.querySelector(".requiredInput").value = e.target.textContent;
      window.picked[id] = e.target.textContent;
      input.value = "";
      show([]);
    });
  }
  setup("country", COUNTRIES);
  setup("q_residence", PLACES);
  setup("candidate-location", (q) => Object.entries(GEO).filter(([k]) => k.startsWith(q)).flatMap(([, v]) => v), true);
  document.getElementById("f").addEventListener("submit", () => { window.submitted = true; });
</script></body></html>`;

const GONE = `<!doctype html><html><body><p>The job you are looking for is no longer open.</p><h2>Open Positions</h2><label for="s">Search</label><input id="s"><label for="d">Department</label><select id="d"><option>All</option></select></body></html>`;
const LISTING = `<!doctype html><html><body><h1>Current openings at Acme</h1>
  <label for="s">Search</label><input id="s"><label for="d">Department</label><select id="d"><option>All</option><option>Engineering</option></select>
  <label for="o">Office</label><select id="o"><option>All</option></select><p>711 jobs</p></body></html>`;

const sent = { gh: 0, number: 0 };
function site() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.writeHead(200, { "content-type": "text/html" });
    if (url.pathname === "/thanks") {
      sent[url.searchParams.get("job") || "gh"] = (sent[url.searchParams.get("job") || "gh"] || 0) + 1;
      return res.end("<h1>Thank you for applying!</h1><p>We've received your application.</p>");
    }
    if (url.pathname === "/gh") return res.end(page('<input type="hidden" name="job" value="gh">'));
    if (url.pathname === "/number") {
      return res.end(page(`<label for="q_min">What is the minimum salary you would accept per month?*</label>
        <input id="q_min" type="number" aria-label="What is the minimum salary you would accept per month?" required>
        <input type="hidden" name="job" value="number">`));
    }
    if (url.pathname === "/badupload") {
      // The site's own upload breaks (seen on Greenhouse when a file is attached too early).
      return res.end(page(`<p id="err"></p><input type="hidden" name="job" value="badupload">
        <script>document.getElementById("resume").addEventListener("change", () => { document.getElementById("err").textContent = "Cannot read properties of undefined (reading 'uploadFile')"; });</script>`));
    }
    if (url.pathname === "/closed") return res.end(LISTING);
    if (url.pathname === "/gone") return res.end(GONE);
    res.end("not found");
  });
}

async function storeWith(answers = {}) {
  const store = localStore(openDb(":memory:"));
  await ensureOwnerSchema(store);
  for (const [question, answer] of Object.entries(answers)) await apps.saveAnswer(store, "me", question, answer);
  return store;
}

// A fictional candidate whose city is spelled the way people type it.
const PROFILE = { fullName: "Asha Rao", email: "asha@example.com", phone: "+91 90000 00000", city: "bengalore", country: "India", expectedCtcLpa: "16" };
const appAt = (port, route, id) => ({ id, user_key: "me", job_id: `test:acme:${id}`, company: "Acme", title: "Backend Engineer", url: `http://127.0.0.1:${port}/${route}`, ats: "test", mode: "remote", job_location: "Remote, India", questions_json: null });

test("filler picks: the option that is your answer, never a longer word", () => {
  assert.equal(bestOption(["British Indian Ocean Territory +246", "India +91"], "India"), 1);
  assert.equal(bestOption(["Bengaluru, Karnataka, India"], "Bengaluru"), 0);
  assert.equal(bestOption(["Yes", "No"], "yes"), 0);
  assert.equal(bestOption(["None of these", "No"], "No"), 1);
  assert.equal(bestOption(["Indiana", "Indian Ocean"], "India"), -1);
  assert.equal(bestOption(["🇮🇳 India (+91)"], "India"), 0);
  assert.equal(bestOption([], "India"), -1);
});

test("filler recognises an application form, not a job list's search box", () => {
  assert.equal(isApplicationForm([{ label: "Search", type: "text" }, { label: "Department", type: "choice" }, { label: "Office", type: "choice" }]), false);
  assert.equal(isApplicationForm([{ label: "First Name", type: "text" }, { label: "Email", type: "text" }]), true);
  assert.equal(isApplicationForm([{ label: "Resume/CV", type: "file" }, { label: "Why us?", type: "long_text" }]), true);
});

test("filler on a Greenhouse-style form: dropdowns, location, resume, the right Submit", { timeout: 240000 }, async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  const server = site();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-gh-"));
  const resume = { file: path.join(tmp, "resume.pdf"), name: "resume.pdf" };
  fs.writeFileSync(resume.file, "%PDF-1.4 test");
  try {
    // 1. Every required answer is yours: it fills and sends, once.
    const store = await storeWith();
    const done = await fillApplication(browser, store, "me", appAt(port, "gh", 1), { profile: PROFILE, resume, keepOpen: false, autoSubmit: true, screenDir: tmp });
    const labels = done.form.questions.map((q) => q.label);
    assert.ok(!labels.some((label) => /^select/i.test(label)), "dropdown stand-in inputs are not questions");
    assert.equal(labels.filter((label) => label === "Location (City)").length, 1, "each dropdown is one question");
    assert.ok(labels.includes("Resume/CV") && labels.includes("Cover letter"), `upload fields named by their id: ${labels.join(", ")}`);
    assert.deepEqual(done.needs, [], `nothing left for you: ${JSON.stringify(done.needsWhy)}`);
    assert.equal(done.outcome, "submitted");
    assert.equal(sent.gh, 1);

    // 2. A number-only field and a saved answer that isn't a number: it stops,
    //    says why, and sends nothing.
    const store2 = await storeWith({ "What is the minimum salary you would accept per month?": "3000 to 4000" });
    const stuck = await fillApplication(browser, store2, "me", appAt(port, "number", 2), { profile: PROFILE, resume, keepOpen: false, autoSubmit: true, screenDir: tmp });
    assert.equal(stuck.outcome, "needs_you");
    assert.deepEqual(stuck.unfilled, ["What is the minimum salary you would accept per month?"]);
    assert.match(stuck.needsWhy[0].why, /number only/);
    assert.equal(sent.number, 0, "nothing was sent");

    // 3. The resume upload fails on the site's side: never sent without your
    //    resume, even though this form marks the resume optional.
    const noResume = await fillApplication(browser, store, "me", appAt(port, "badupload", 5), { profile: PROFILE, resume, keepOpen: false, autoSubmit: true, screenDir: tmp });
    assert.equal(noResume.outcome, "needs_you");
    assert.deepEqual(noResume.unfilled, ["Resume/CV"]);
    assert.match(noResume.needsWhy.find((n) => n.label === "Resume/CV").why, /upload failed/);
    assert.equal(sent.badupload, undefined, "nothing was sent");

    // 4. A closed job's link that lands on the company's job list is closed, not a broken form.
    const closed = await fillApplication(browser, store, "me", appAt(port, "closed", 3), { profile: PROFILE, resume, keepOpen: false, autoSubmit: true, screenDir: tmp });
    assert.equal(closed.outcome, "job_closed");
    const gone = await fillApplication(browser, store, "me", appAt(port, "gone", 4), { profile: PROFILE, resume, keepOpen: false, autoSubmit: true, screenDir: tmp });
    assert.equal(gone.outcome, "job_closed");
  } finally {
    await browser.close();
    server.close();
  }
});

// A Lever-style form: a choice question written above its options (no label or
// legend ties them), Lever's "✱" required mark, and a searchable years dropdown
// that finds nothing for "1.8" but lists "1-2 years" when opened.
const LEVER = `<!doctype html><html><body><form id="f" action="/thanks" method="get">
  <label for="first_name">First Name*</label><input id="first_name" aria-label="First Name" required>
  <label for="last_name">Last Name*</label><input id="last_name" aria-label="Last Name" required>
  <label for="email">Email*</label><input id="email" aria-label="Email" required>
  <ul><li class="application-question custom-question"><div><div class="application-label"><div class="text">Notice Period<span class="required">✱</span></div></div>
    <div class="application-field"><ul>${["90 days or less", "60 days or less", "30 days or less", "15 days or less", "Immediately available"].map((v) => `<li><label><input type="radio" name="notice" value="${v}" required><span>${v}</span></label></li>`).join("")}</ul></div></div></li></ul>
  <label id="years-label" for="years">How many years of relevant work experience do you have?*</label>
  <div class="select__container"><div class="select__control"><div class="select__single-value"></div>
    <input id="years" class="select__input" role="combobox" aria-labelledby="years-label" aria-required="true" aria-expanded="false" autocomplete="off"></div>
    <input class="requiredInput" name="years" required tabindex="-1" aria-hidden="true" value="" style="opacity:0;position:absolute;pointer-events:none">
    <div class="select__menu" id="years-listbox" hidden></div></div>
  <input type="hidden" name="job" value="lever">
  <button type="submit">Submit application</button>
</form><script>
  const input = document.getElementById("years");
  const menu = document.getElementById("years-listbox");
  const box = input.closest(".select__container");
  const ALL = ["1-2 years", "3-4 years", "5-6 years", "7-10 years", "11+ years"];
  const show = (list) => {
    menu.innerHTML = list.map((t) => '<div role="option">' + t + "</div>").join("");
    menu.hidden = !list.length;
    input.setAttribute("aria-expanded", String(list.length > 0));
    if (list.length) input.setAttribute("aria-controls", menu.id); else input.removeAttribute("aria-controls");
  };
  input.addEventListener("input", () => show(input.value ? ALL.filter((t) => t.includes(input.value)) : []));
  input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") show(ALL); if (e.key === "Escape") show([]); });
  menu.addEventListener("click", (e) => {
    if (e.target.getAttribute("role") !== "option") return;
    box.querySelector(".select__single-value").textContent = e.target.textContent;
    box.querySelector(".requiredInput").value = e.target.textContent;
    input.value = "";
    show([]);
  });
</script></body></html>`;

test("filler on a Lever-style form: the question above the options, and a years range picked from the list", { timeout: 180000 }, async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  const submitted = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (url.pathname === "/thanks") {
      submitted.push(Object.fromEntries(url.searchParams));
      return res.end("<h1>Thank you for applying!</h1>");
    }
    res.end(LEVER);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-lever-"));
  try {
    const store = await storeWith();
    const app = { ...appAt(server.address().port, "lever", 7), ats: "test" };
    const done = await fillApplication(browser, store, "me", app, { profile: { ...PROFILE, noticeDays: "30", totalYears: "1.8" }, resume: null, keepOpen: false, autoSubmit: true, screenDir: tmp });
    const labels = done.form.questions.map((question) => question.label);
    assert.ok(labels.includes("Notice Period"), `the question, not its first option, and no ✱: ${labels.join(" | ")}`);
    assert.ok(!labels.includes("90 days or less"));
    assert.deepEqual(done.needs, [], JSON.stringify(done.needsWhy));
    assert.equal(done.outcome, "submitted");
    assert.equal(submitted[0].notice, "30 days or less", "a 30-day notice is the 30-day bucket");
    assert.equal(submitted[0].years, "1-2 years", "1.8 years is in 1-2 years");
  } finally {
    await browser.close();
    server.close();
  }
});

// After Submit, the site puts up a gate the agent must not get past on its own.
const GATED = (gate) => `<!doctype html><html><head><meta charset="utf-8"></head><body><form id="f" onsubmit="event.preventDefault(); gate();">
  <label for="first_name">First Name*</label><input id="first_name" aria-label="First Name" required>
  <label for="email">Email*</label><input id="email" aria-label="Email" required>
  <button type="submit">Submit application</button></form><div id="after"></div>
<script>
  function gate() {
    ${gate === "code"
      ? `document.getElementById("after").innerHTML = '<p>A verification code was sent to you. To submit your application, enter the 8-character code to confirm you are a human.</p><input id="code">';
         document.getElementById("code").addEventListener("input", (e) => { if (e.target.value === "ABCD1234") location.href = "/thanks"; });`
      : `const f = document.createElement("iframe"); f.title = "Main content of the hCaptcha challenge"; f.src = "about:blank#hcaptcha-challenge"; f.style.cssText = "width:400px;height:500px;border:1px solid #ccc"; document.body.appendChild(f);`}
  }
</script></body></html>`;

test("after Submit: a CAPTCHA or an emailed code stops an unattended run; with you watching, it waits for you", { timeout: 240000 }, async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (req.url.startsWith("/thanks")) return res.end("<h1>Thank you for applying!</h1>");
    res.end(GATED(req.url.includes("code") ? "code" : "captcha"));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-gate-"));
  const port = server.address().port;
  try {
    const store = await storeWith();
    const run = (route, id, extra = {}) => fillApplication(browser, store, "me", appAt(port, route, id), { profile: PROFILE, resume: null, keepOpen: false, autoSubmit: true, screenDir: tmp, ...extra });
    assert.equal((await run("code", 21)).outcome, "email_code");
    assert.equal((await run("captcha", 22)).outcome, "captcha_challenge");
    // Watching: the person types the emailed code; the agent waits and sees the confirmation.
    const messages = [];
    const pending = run("code", 23, { waitForPerson: true, onUpdate: (update) => messages.push(update.message) });
    const deadline = Date.now() + 30000;
    let typed = false;
    while (!typed && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      for (const context of browser.contexts()) for (const page of context.pages()) {
        // Like a person: after the agent says what it needs.
        if (messages.some((m) => /emailed you a code/.test(m || "")) && (await page.locator("#code").count().catch(() => 0))) {
          await page.fill("#code", "ABCD1234");
          typed = true;
        }
      }
    }
    assert.ok(typed, "the code field appeared");
    const done = await pending;
    assert.equal(done.outcome, "submitted");
    assert.ok(messages.some((m) => /emailed you a code/.test(m || "")));
  } finally {
    await browser.close();
    server.close();
  }
});
