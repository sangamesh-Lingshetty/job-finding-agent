const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore } = require("../lib/store");
const apps = require("../lib/applications");
const { launchBrowser } = require("../lib/forms");
const { runApplyWorker } = require("../lib/applyWorker");

// A local site with the four kinds of application the worker meets. Nothing
// leaves this machine. `sent` counts real submissions per job.
const FIELDS = `
  <label for="fn">First Name *</label><input id="fn" name="fn" required>
  <label for="ln">Last Name *</label><input id="ln" name="ln" required>
  <label for="em">Email *</label><input id="em" type="email" name="em" required>
  <label for="cv">Resume/CV *</label><input id="cv" type="file" name="cv" required>
  <fieldset><legend>Are you legally authorized to work in India? *</legend>
    <label><input type="radio" name="auth" value="1" required> Yes</label><label><input type="radio" name="auth" value="0"> No</label></fieldset>`;
const page = (extra, action) => `<!doctype html><html><body><form action="${action}" method="post" enctype="multipart/form-data">${FIELDS}${extra}
  <button type="submit">Submit application</button></form></body></html>`;
const sent = {};
function site() {
  return http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    res.writeHead(200, { "content-type": "text/html" });
    if (req.method === "POST") {
      const job = url.split("/")[2];
      sent[job] = (sent[job] || 0) + 1;
      // "unconfirmed" pretends the site rejected a field and shows the form again.
      return res.end(job === "unconfirmed" ? page("<p>Please fix the errors above.</p>", "/submit/unconfirmed") : "<h1>Thank you for applying!</h1>");
    }
    if (url === "/job/complete" || url === "/job/second") return res.end(page("", `/submit/${url.split("/")[2]}`));
    if (url === "/job/needs") return res.end(page(`<label for="why">Why do you want to join us? *</label><textarea id="why" name="why" required></textarea>`, "/submit/needs"));
    if (url === "/job/unconfirmed") return res.end(page("", "/submit/unconfirmed"));
    if (url === "/job/closed") return res.end("<h1>This position has been filled.</h1>");
    res.end("not found");
  });
}

async function setup(port, jobs, settings = {}) {
  const store = localStore(openDb(":memory:"));
  await ensureOwnerSchema(store);
  await apps.saveApplyProfile(store, "me", { fullName: "Asha Rao", email: "asha@example.com", phone: "+91 90000 00000", city: "Bengaluru", authorizedIndia: "yes" });
  await apps.saveResumeFile(store, "me", "resume.pdf", Buffer.from("%PDF-1.4 test resume"));
  await apps.saveApplySettings(store, "me", settings);
  const stamp = new Date().toISOString();
  for (const [i, job] of jobs.entries()) {
    await store.run(
      `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, reason, created_at, updated_at, job_location)
       VALUES ('me', ?, ?, ?, 'Backend Engineer', ?, 'test', 'remote', ?, 'auto', 'queued', '', ?, ?, 'Remote, India')`,
      [`test:${job}`, `Co ${job}`, `co${job}`, `http://127.0.0.1:${port}/job/${job}`, 90 - i, stamp, stamp],
    );
  }
  return store;
}
const statusOf = async (store, job) => store.get("SELECT status, reason, error FROM applications WHERE job_id = ?", [`test:${job}`]);

test("apply worker: submits complete forms, leaves the rest to you, never sends twice", { timeout: 180000 }, async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  await browser.close();
  const server = site();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const launch = () => launchBrowser({ headless: true });
  try {
    // Auto-submit on.
    const store = await setup(port, ["complete", "needs", "closed", "unconfirmed"], { autoSubmit: true });
    const run = await runApplyWorker(store, "me", { launch, log: () => {} });

    assert.equal((await statusOf(store, "complete")).status, "applied");
    assert.equal(sent.complete, 1);
    assert.ok(await apps.proofData(store, "me", (await store.get("SELECT id FROM applications WHERE job_id = 'test:complete'")).id), "proof screenshot saved");
    assert.equal((await store.get("SELECT action FROM marks WHERE user_key = 'me' AND job_id = 'test:complete'")).action, "applied");

    const needs = await statusOf(store, "needs");
    assert.equal(needs.status, "needs_you");
    assert.equal(sent.needs, undefined, "a form with an unanswered question is never submitted");

    assert.equal((await statusOf(store, "closed")).status, "closed");

    const unconfirmed = await statusOf(store, "unconfirmed");
    assert.deepEqual([unconfirmed.status, unconfirmed.error], ["failed", "submit_unconfirmed"]);
    assert.deepEqual([run.applied, run.needsYou, run.closed, run.failed], [1, 1, 1, 1]);

    // Running again sends nothing twice: applied, failed and closed jobs are left alone.
    await runApplyWorker(store, "me", { launch, log: () => {} });
    assert.equal(sent.complete, 1);
    assert.equal(sent.unconfirmed, 1);
    assert.equal(sent.needs, undefined);

    // Once you answer the question, the next run sends it.
    await apps.saveAnswer(store, "me", "Why do you want to join us?", "I like what you build.");
    await runApplyWorker(store, "me", { launch, log: () => {} });
    assert.equal((await statusOf(store, "needs")).status, "applied");
    assert.equal(sent.needs, 1);
    assert.equal((await apps.applicationStats(store, "me")).applied, 2);
  } finally {
    server.close();
  }
});

test("apply worker: with Auto-submit off it fills and reports, but sends nothing", { timeout: 120000 }, async (t) => {
  let probe;
  try {
    probe = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  await probe.close();
  const server = site();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const before = { ...sent };
  try {
    const store = await setup(server.address().port, ["second"], { autoSubmit: false });
    const run = await runApplyWorker(store, "me", { launch: () => launchBrowser({ headless: true }), log: () => {} });
    const row = await statusOf(store, "second");
    assert.equal(row.status, "ready");
    assert.equal(run.readyNotSent, 1);
    assert.equal(sent.second, before.second, "nothing was submitted");
  } finally {
    server.close();
  }
});

test("apply worker: respects the daily limit", { timeout: 120000 }, async (t) => {
  let probe;
  try {
    probe = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  await probe.close();
  const server = site();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const store = await setup(server.address().port, ["complete", "second"], { autoSubmit: true, dailyCap: 1 });
    const run = await runApplyWorker(store, "me", { launch: () => launchBrowser({ headless: true }), log: () => {} });
    assert.equal(run.applied, 1);
    assert.match(run.note, /daily limit/);
    assert.equal((await statusOf(store, "second")).status, "queued");
  } finally {
    server.close();
  }
});
