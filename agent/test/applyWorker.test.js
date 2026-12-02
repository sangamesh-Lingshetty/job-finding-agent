const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore } = require("../lib/store");
const apps = require("../lib/applications");
const { launchBrowser } = require("../lib/forms");
const { runApplyWorker } = require("../lib/applyWorker");
const { FILLER_VERSION } = require("../lib/filler");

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
    if (url === "/job/essay") {
      return res.end(page(`<label for="remote">Tell us about your experience working in a remote team *</label><textarea id="remote" name="remote" required></textarea>
        <label for="why">Why do you want to join us? *</label><textarea id="why" name="why" required></textarea>`, "/submit/essay"));
    }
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

test("apply worker: submits complete forms, leaves the rest to you, never sends twice", { timeout: 300000 }, async (t) => {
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

    // Running again sends nothing twice: applied, failed and closed jobs are left
    // alone, and the form that needs you isn't refilled while nothing changed.
    const again = await runApplyWorker(store, "me", { launch, log: () => {} });
    assert.equal(again.opened, 0);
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

test("apply worker: a page that won't load is retried with backoff, then dead-lettered, never sent", { timeout: 240000 }, async (t) => {
  let probe;
  try {
    probe = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  await probe.close();
  const queue = require("../lib/queue");
  // Nothing listens on port 1, so every attempt fails the way a down site does.
  const store = await setup(1, ["down"], { autoSubmit: true });
  const launch = () => launchBrowser({ headless: true });
  const app = await store.get("SELECT id FROM applications WHERE job_id = 'test:down'");

  const first = await runApplyWorker(store, "me", { launch, log: () => {} });
  assert.equal(first.retrying, 1);
  assert.equal(first.failed, 0, "a first failure is not shown as a failure");
  assert.equal((await statusOf(store, "down")).status, "queued", "still waiting its turn");
  let job = await store.get("SELECT * FROM apply_jobs WHERE application_id = ?", [app.id]);
  assert.deepEqual([job.status, job.attempts], ["pending", 1]);
  assert.ok(Date.parse(job.run_at) > Date.now(), "backed off into the future");
  assert.ok((await apps.applicationEvents(store, "me", app.id)).some((event) => event.type === "retry_scheduled"));

  // Straight away again: nothing is due yet, so nothing is touched.
  const early = await runApplyWorker(store, "me", { launch, log: () => {} });
  assert.equal(early.opened, 0);

  // Time passes (we move the clock by editing the due time), twice.
  for (const attempt of [2, 3]) {
    await store.run("UPDATE apply_jobs SET run_at = ? WHERE application_id = ?", [new Date(Date.now() - 1000).toISOString(), app.id]);
    await runApplyWorker(store, "me", { launch, log: () => {} });
    job = await store.get("SELECT * FROM apply_jobs WHERE application_id = ?", [app.id]);
    assert.equal(job.attempts, attempt);
  }
  assert.equal(job.status, "dead");
  const failed = await statusOf(store, "down");
  assert.equal(failed.status, "failed", "after the last attempt the person sees it");
  assert.equal(sent.down, undefined);

  // The person puts it back; the application is waiting again.
  assert.equal(await queue.requeueDead(store, "me", job.id), true);
  assert.equal((await statusOf(store, "down")).status, "queued");
});

test("apply worker: pause stops it before anything opens", { timeout: 60000 }, async () => {
  const queue = require("../lib/queue");
  const store = await setup(1, ["complete"], { autoSubmit: true });
  await queue.setPaused(store, "me", true);
  const run = await runApplyWorker(store, "me", { launch: () => { throw new Error("must not open a browser"); }, log: () => {} });
  assert.match(run.note, /paused/);
  assert.equal(run.opened, 0);
  assert.equal((await statusOf(store, "complete")).status, "queued");
});

test("apply worker: a field the form wouldn't take keeps the job in 'needs you'", async () => {
  const { reclassify } = require("../lib/formReader");
  const { FILLER_VERSION } = require("../lib/filler");
  const store = await setup(1, ["stuck"], {});
  const questions = [{ label: "Email", required: true, type: "text", options: [] }, { label: "Location (City)", required: true, type: "text", options: [] }];
  // The browser found that the location dropdown has no choice matching your city.
  const fill = { v: FILLER_VERSION, at: new Date().toISOString(), outcome: "needs_you", needs: [{ label: "Location (City)", why: 'None of the dropdown\'s choices matches your answer "Bengaluru"' }], unfilled: ["Location (City)"] };
  await store.run("UPDATE applications SET status = 'needs_you', questions_json = ? WHERE job_id = 'test:stuck'", [JSON.stringify({ questions, fill })]);
  await reclassify(store, "me");
  const row = await statusOf(store, "stuck");
  assert.equal(row.status, "needs_you", "a re-sort of the questions alone doesn't hide what the browser found");
  assert.match(row.reason, /wouldn't take your answer for Location \(City\)/);
  // Sorting the same questions without that finding: every answer is in your facts.
  await store.run("UPDATE applications SET questions_json = ? WHERE job_id = 'test:stuck'", [JSON.stringify({ questions })]);
  await reclassify(store, "me");
  assert.equal((await statusOf(store, "stuck")).status, "ready");
});

test("apply worker: one application per company, checked again right before sending", async () => {
  const { FILLER_VERSION } = require("../lib/filler");
  const store = await setup(1, ["one", "two", "old"], { autoSubmit: true });
  await store.run("UPDATE applications SET company = 'Acme', company_key = 'acme' WHERE job_id IN ('test:one', 'test:two')");
  // You applied to Acme's other job yesterday, after both were queued.
  await store.run("UPDATE applications SET status = 'applied', applied_at = ? WHERE job_id = 'test:one'", [new Date(Date.now() - 86400000).toISOString()]);
  // A filler failure that already had its retry with this filler stays failed.
  await store.run("UPDATE applications SET status = 'failed', error = 'locator.click: Timeout 10000ms exceeded.', questions_json = ? WHERE job_id = 'test:old'", [
    JSON.stringify({ questions: [], fill: { v: FILLER_VERSION, at: new Date().toISOString() } }),
  ]);
  const run = await runApplyWorker(store, "me", { launch: async () => ({ close: async () => {} }), log: () => {} });
  const two = await statusOf(store, "two");
  assert.equal(two.status, "skipped");
  assert.match(two.reason, /You applied to Acme on/);
  assert.equal(run.opened, 0, "no form was opened");
  assert.equal((await statusOf(store, "old")).status, "failed");
});

test("apply worker: a failure caused by the filler gets one more try; an unconfirmed submit never does", { timeout: 120000 }, async (t) => {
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
    const store = await setup(server.address().port, ["second", "unconfirmed"], { autoSubmit: true });
    // Earlier runs: the old filler clicked a hidden button (never pressed Submit),
    // and a real Submit the site never confirmed.
    await store.run("UPDATE applications SET status = 'failed', error = 'locator.click: Timeout 10000ms exceeded.' WHERE job_id = 'test:second'");
    await store.run("UPDATE applications SET status = 'failed', error = 'submit_unconfirmed' WHERE job_id = 'test:unconfirmed'");
    await runApplyWorker(store, "me", { launch: () => launchBrowser({ headless: true }), log: () => {} });
    assert.equal((await statusOf(store, "second")).status, "applied");
    assert.equal(sent.second, (before.second || 0) + 1);
    assert.equal((await statusOf(store, "unconfirmed")).status, "failed");
    assert.equal(sent.unconfirmed || 0, before.unconfirmed || 0, "maybe-sent applications are never sent again");
  } finally {
    server.close();
  }
});

test("answer bank: a dropdown placeholder can't be saved as a question; feed jobs say where to apply", async () => {
  const store = await setup(1, [], {});
  await assert.rejects(apps.saveAnswer(store, "me", "Select...", "https://example.com"), /no question text/);
  const counts = await apps.planApplications(store, "me", [
    { id: "himalayas:himalayas:1", company: "Particle41", title: "Full Stack Developer", url: "https://himalayas.app/companies/particle41/jobs/1", ats: "himalayas", mode: "remote", score: 90, location: "Remote (India)" },
  ]);
  assert.equal(counts.manual, 1);
  const row = await store.get("SELECT lane, status, reason FROM applications WHERE job_id = 'himalayas:himalayas:1'");
  assert.deepEqual([row.lane, row.status], ["manual", "todo"]);
  assert.match(row.reason, /Found on Himalayas: apply through their link/);
});

test("auto-apply settings: you choose the minimum match score; lowering it queues today's matches now", async () => {
  const { createOwnerApi } = require("../lib/applyApi");
  const { saveDigest } = require("../lib/digest");
  const store = await setup(1, [], {});
  await assert.rejects(apps.saveApplySettings(store, "me", { minScore: 30 }), /between 50 and 95/);
  // Until you choose a score, your account follows the default (60), even after
  // you change another setting, so a better default reaches you.
  await apps.saveApplySettings(store, "me", { autoSubmit: true });
  assert.equal((await apps.getSetting(store, "me", "applySettings", {})).minScore, undefined);
  assert.equal((await apps.getApplySettings(store, "me")).minScore, 60);
  await saveDigest(store, "me", {
    generatedAt: new Date().toISOString(),
    jobs: [{ id: "greenhouse:acme:1", company: "Acme", title: "Backend Engineer", url: "https://job-boards.greenhouse.io/acme/jobs/1", ats: "greenhouse", mode: "remote", score: 57, location: "Remote" }],
  });
  const handle = createOwnerApi(store, { log: () => {} });
  const call = async (body) => {
    const res = { status: 0, writeHead(status) { this.status = status; }, end(text) { this.body = JSON.parse(text); } };
    await handle({ method: "POST", url: "/api/apply/settings", parsedBody: body }, res, "me");
    return res;
  };
  // At the default 60 the 57-point match isn't queued; at 55 it is, straight away.
  const { planFromDigest } = require("../lib/applyApi");
  assert.equal((await planFromDigest(store, { user: "me" })).belowCutoff, 1);
  assert.equal(Number((await store.get("SELECT COUNT(*) AS n FROM applications WHERE user_key = 'me'")).n), 0);
  assert.equal((await call({ minScore: 55 })).status, 200);
  assert.equal((await apps.getApplySettings(store, "me")).minScore, 55);
  // Once chosen, it stays yours when you change something else.
  await apps.saveApplySettings(store, "me", { autoSubmit: false });
  assert.equal((await apps.getApplySettings(store, "me")).minScore, 55);
  const row = await store.get("SELECT lane, status FROM applications WHERE job_id = 'greenhouse:acme:1'");
  assert.deepEqual([row.lane, row.status], ["auto", "queued"]);
  assert.equal((await call({ minScore: 10 })).status, 400);
});

test("apply worker: AI-written answers are in the history; ones not about one company go to your answer bank", { timeout: 180000 }, async (t) => {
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
  const before = sent.essay || 0;
  try {
    const store = await setup(server.address().port, ["essay"], { autoSubmit: true });
    await apps.saveApplyProfile(store, "me", { aiAnswers: "yes" });
    const writeAnswer = async (question) => ({ answer: /why/i.test(question.label) ? "I build payment APIs, the work your team does." : "Two years fully remote across three time zones.", provider: "test/model" });
    const run = await runApplyWorker(store, "me", { launch: () => launchBrowser({ headless: true }), log: () => {}, writeAnswer });
    assert.equal(run.applied, 1);
    assert.equal(sent.essay, before + 1);
    const row = await store.get("SELECT id, status FROM applications WHERE job_id = 'test:essay'");
    assert.equal(row.status, "applied");
    const events = await store.all("SELECT type, detail FROM application_events WHERE application_id = ?", [row.id]);
    assert.equal(events.filter((e) => e.type === "ai_answered").length, 2);
    assert.match(events.find((e) => e.type === "auto_submitted").detail, /2 written from your resume/);
    const bank = (await store.all("SELECT question FROM answer_bank WHERE user_key = 'me'")).map((r) => r.question);
    assert.ok(bank.some((q) => /remote team/.test(q)), "a general answer is reused next time");
    assert.ok(!bank.some((q) => /why do you want/i.test(q)), "an answer about one company isn't");
  } finally {
    server.close();
  }
});

test("apply worker: a form that stopped at an emailed code before the reader was fixed gets one more try", async (t) => {
  const store = await setup(1, ["coded"], { autoSubmit: true });
  const saved = { user: process.env.AGENT_EMAIL_USER, pass: process.env.AGENT_EMAIL_APP_PASSWORD };
  process.env.AGENT_EMAIL_USER = "asha@example.com";
  process.env.AGENT_EMAIL_APP_PASSWORD = "made-up";
  t.after(() => {
    for (const [key, value] of [["AGENT_EMAIL_USER", saved.user], ["AGENT_EMAIL_APP_PASSWORD", saved.pass]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  await apps.saveApplyProfile(store, "me", { ...(await apps.getApplyProfile(store, "me")), readCodes: "yes" });
  const GATED = "Filled; after Submit the site emailed you a code to type in, so it was not sent. Finish it yourself, or run Apply with --watch on your laptop";
  const stoppedAt = (version) => store.run("UPDATE applications SET lane = 'manual', status = 'todo', reason = ?, questions_json = ? WHERE job_id = 'test:coded'", [GATED, JSON.stringify({ questions: [], fill: { v: version, at: new Date().toISOString() } })]);
  const launch = async () => ({ close: async () => {} });
  await stoppedAt(FILLER_VERSION - 1);
  assert.equal((await runApplyWorker(store, "me", { launch, log: () => {} })).opened, 1);
  // Stopped there with today's reader: it stays with you.
  await stoppedAt(FILLER_VERSION);
  await store.run("UPDATE apply_jobs SET status = 'done', locked_until = NULL");
  assert.equal((await runApplyWorker(store, "me", { launch, log: () => {} })).opened, 0);
});

test("apply worker: with your laptop as the runner the cloud leaves your queue alone; the laptop retries a gated form once", async () => {
  const store = await setup(1, ["gated"], { autoSubmit: true, runner: "laptop" });
  const was = process.env.GITHUB_ACTIONS;
  process.env.GITHUB_ACTIONS = "true";
  try {
    const run = await runApplyWorker(store, "me", { launch: () => { throw new Error("must not open a browser"); }, log: () => {} });
    assert.match(run.note, /laptop/);
    assert.equal(run.opened, 0);
  } finally {
    if (was === undefined) delete process.env.GITHUB_ACTIONS;
    else process.env.GITHUB_ACTIONS = was;
  }
  // In the cloud it stopped at an emailed code: the laptop run tries it again...
  const GATED = "Filled; after Submit the site emailed you a code to type in, so it was not sent. Finish it yourself, or run Apply with --watch on your laptop";
  await store.run("UPDATE applications SET lane = 'manual', status = 'todo', reason = ? WHERE job_id = 'test:gated'", [GATED]);
  const first = await runApplyWorker(store, "me", { local: true, launch: async () => ({ close: async () => {} }), log: () => {} });
  assert.equal(first.opened, 1);
  // ...and when it stops at the same gate there too (the job is done, the form is yours), it stays with you.
  const stoppedAtGate = async () => {
    await store.run("UPDATE applications SET lane = 'manual', status = 'todo', reason = ? WHERE job_id = 'test:gated'", [GATED]);
    await store.run("UPDATE apply_jobs SET status = 'done', locked_until = NULL WHERE application_id = (SELECT id FROM applications WHERE job_id = 'test:gated')");
  };
  await stoppedAtGate();
  const second = await runApplyWorker(store, "me", { local: true, launch: async () => ({ close: async () => {} }), log: () => {} });
  assert.equal(second.opened, 0);
  const row = await store.get("SELECT lane, status FROM applications WHERE job_id = 'test:gated'");
  assert.deepEqual([row.lane, row.status], ["manual", "todo"]);
  // With you watching (you solve the CAPTCHA), it comes back every time.
  await stoppedAtGate();
  const watching = await runApplyWorker(store, "me", { local: true, watch: true, launch: async () => ({ close: async () => {} }), log: () => {} });
  assert.equal(watching.opened, 1);
});
