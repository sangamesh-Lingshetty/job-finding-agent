const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore } = require("../lib/store");
const { fillApplication } = require("../lib/filler");
const { launchBrowser } = require("../lib/forms");

// A local form with every kind of field the filler handles. It never leaves
// this machine. Submitting it goes to a "thank you" page.
const FORM = `<!doctype html><html><body><form id="f" action="/thanks" method="get">
  <label for="fn">First Name *</label><input id="fn" name="fn" required>
  <label for="ln">Last Name *</label><input id="ln" name="ln" required>
  <label for="em">Email *</label><input id="em" type="email" name="em" required>
  <label for="cv">Resume/CV *</label><input id="cv" type="file" name="cv" required>
  <label for="np">Notice period *</label><select id="np" name="np" required><option value="">Select...</option><option>Immediate</option><option>30 days</option></select>
  <fieldset><legend>Are you legally authorized to work in India? *</legend>
    <label><input type="radio" name="auth" value="1" required> Yes</label><label><input type="radio" name="auth" value="0"> No</label></fieldset>
  <label for="loc">Which city are you in? *</label><input id="loc" role="combobox" required autocomplete="off"><ul id="lb" role="listbox"></ul>
  <label for="hear">What are you most proud of building? *</label><input id="hear" name="hear" required>
  <button type="submit">Submit application</button>
</form><script>
  window.submits = 0;
  document.getElementById("f").addEventListener("submit", () => { window.submits++; });
  loc.addEventListener("input", () => { lb.innerHTML = ["Bengaluru", "Bengaluru Rural", "Pune"].filter((c) => c.toLowerCase().includes(loc.value.toLowerCase())).map((c) => '<li role="option">' + c + "</li>").join(""); });
  lb.addEventListener("click", (e) => { if (e.target.getAttribute("role") === "option") { loc.value = e.target.textContent; loc.dataset.picked = loc.value; } });
</script></body></html>`;

// Facts for a fictional candidate.
const PROFILE = { fullName: "Asha Rao", email: "asha@example.com", phone: "+91 90000 00000", city: "Bengaluru", noticeDays: "30", authorizedIndia: "yes" };

test("filler: types only your facts, never submits, and records your submit", { timeout: 90000 }, async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(req.url.startsWith("/thanks") ? "<h1>Thank you for applying!</h1>" : FORM);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-fill-"));
  const resume = { file: path.join(tmp, "resume.pdf"), name: "resume.pdf" };
  fs.writeFileSync(resume.file, "%PDF-1.4 test");
  const db = openDb(":memory:");
  const store = localStore(db);
  await ensureOwnerSchema(store);
  db.prepare(
    `INSERT INTO applications (id, user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, created_at, updated_at)
     VALUES (1, 'me', 'test:acme:1', 'Acme', 'acme', 'Backend Engineer', ?, 'test', 'onsite', 80, 'auto', 'ready', 'x', 'x')`,
  ).run(`http://127.0.0.1:${server.address().port}/job`);
  const app = db.prepare("SELECT * FROM applications WHERE id = 1").get();

  try {
    let page = null;
    const run = fillApplication(browser, store, "me", app, {
      profile: PROFILE,
      resume,
      screenDir: tmp,
      waitMinutes: 1,
      onUpdate: (update) => {
        if (update.phase === "waiting") page = browser.contexts().at(-1).pages()[0];
      },
    });
    // If the agent stops before handing over, say why instead of hanging.
    let early = null;
    run.then((result) => { early = result; }, (error) => { early = { outcome: "error", error: error.message }; });
    while (!page && !early) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(page, `The agent stopped before waiting for you: ${JSON.stringify(early && { outcome: early.outcome, error: early.error, needs: early.needs, unfilled: early.unfilled })}`);
    const filled = await page.evaluate(() => ({
      name: `${fn.value} ${ln.value}`,
      email: em.value,
      notice: np.options[np.selectedIndex].text,
      auth: document.querySelector("input[name=auth]:checked")?.value,
      city: loc.dataset.picked,
      files: cv.files.length,
      hear: hear.value,
      submits: window.submits,
    }));
    assert.deepEqual(filled, { name: "Asha Rao", email: "asha@example.com", notice: "30 days", auth: "1", city: "Bengaluru", files: 1, hear: "", submits: 0 });

    // You answer the question the agent couldn't, then press Submit.
    await page.fill("#hear", "A payments API");
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await page.click("button[type=submit]");
    const result = await run;
    assert.equal(result.outcome, "submitted");
    assert.deepEqual(result.learned, [{ question: "What are you most proud of building?", answer: "A payments API" }]);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
