const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { openStore, localStore, ensureOwnerSchema, copyOwnerData } = require("../lib/store");
const { setFeedback } = require("../lib/feedback");
const apps = require("../lib/applications");

// Every test runs against both places your data can live: the local database,
// and Turso's client (here in file mode: same client and SQL as the cloud).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-store-"));
let fileCount = 0;
const opened = [];
// Supabase too, when SUPABASE_TEST=1: each test gets its own throwaway schema
// in your database (session pooler, port 5432), dropped afterwards.
const pgSchemas = [];
const pgSessionUrl = () => {
  const u = new URL(process.env.SUPABASE_DB_URL);
  u.port = "5432";
  return u.toString();
};
const BACKENDS = {
  local: async () => {
    const store = localStore(openDb(":memory:"));
    await ensureOwnerSchema(store);
    return store;
  },
  ...(process.env.SUPABASE_TEST === "1" && process.env.SUPABASE_DB_URL
    ? {
        supabase: async () => {
          const schema = `nextoffer_test_${process.pid}_${pgSchemas.length + 1}`;
          pgSchemas.push(schema);
          const store = await openStore({ pgUrl: process.env.SUPABASE_DB_URL, pgSchema: schema });
          opened.push(store);
          return store;
        },
      }
    : {}),
  turso: async () => {
    const store = await openStore({ url: `file:${path.join(tmp, `t${(fileCount += 1)}.db`).split(path.sep).join("/")}` });
    opened.push(store);
    return store;
  },
};
test.after(async () => {
  for (const store of opened) await store.close();
  if (pgSchemas.length) {
    const postgres = require("postgres");
    const sql = postgres(pgSessionUrl(), { prepare: false, ssl: "require", max: 1, onnotice: () => {} });
    for (const schema of pgSchemas) await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await sql.end({ timeout: 2 });
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (_) {
    // Windows can hold the files a moment longer; the OS cleans its temp folder.
  }
});

const card = (id, overrides = {}) => ({
  id,
  title: "Backend Engineer",
  company: "Acme",
  url: `https://example.com/${id}`,
  ats: "greenhouse",
  mode: "remote",
  location: "Remote, India",
  score: 80,
  ...overrides,
});
const JOB = (id, company = "Acme") => ({ company, title: "Backend Engineer", url: `https://example.com/${id}`, ats: "greenhouse", mode: "remote", location: "Remote" });
const appRow = (store, jobId) => store.get("SELECT * FROM applications WHERE job_id = ?", [jobId]);

for (const [name, open] of Object.entries(BACKENDS)) {
  test.describe(`owner data (${name})`, () => {
    test("planning splits matches into auto-apply and apply-yourself, with the score cutoff", async () => {
      const store = await open();
      const counts = await apps.planApplications(store, "me", [card("g1"), card("w1", { company: "BigCo", ats: "workday" }), card("low", { company: "Low", score: 69 })]);
      assert.deepEqual([counts.auto, counts.manual, counts.belowCutoff], [1, 1, 1]);
      const rows = (await apps.listApplications(store, "me")).rows;
      assert.equal(rows.find((r) => r.job_id === "g1").status, "queued");
      assert.equal(rows.find((r) => r.job_id === "g1").job_location, "Remote, India");
      const manual = rows.find((r) => r.job_id === "w1");
      assert.equal(manual.status, "todo");
      assert.match(manual.reason, /Workday needs a candidate account/);
      // Planning again does not duplicate or reset anything.
      assert.equal((await apps.planApplications(store, "me", [card("g1")])).alreadyPlanned, 1);
    });

    test("one auto application per company, and a 90-day cooldown after applying", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("a1"), card("a2", { title: "Full Stack Engineer" })]);
      assert.equal((await appRow(store, "a2")).status, "skipped");
      const first = await appRow(store, "a1");
      await apps.setApplicationStatus(store, "me", first.id, "skipped");
      await apps.setApplicationStatus(store, "me", first.id, "restore");
      await store.run("UPDATE applications SET status = 'applied', applied_at = ? WHERE id = ?", [new Date().toISOString(), first.id]);
      const later = await apps.planApplications(store, "me", [card("a3", { title: "API Engineer" })]);
      assert.equal(later.skippedCompany, 1);
      assert.match((await appRow(store, "a3")).reason, /one application per company/i);
    });

    test("people can only make sensible status changes", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("w1", { ats: "workday" }), card("g1", { company: "Other" })]);
      const manual = await appRow(store, "w1");
      const auto = await appRow(store, "g1");
      assert.equal((await apps.setApplicationStatus(store, "me", manual.id, "applied")).status, "applied");
      assert.equal((await apps.setApplicationStatus(store, "me", manual.id, "todo")).status, "todo");
      // A queued auto-apply job can't be marked applied by hand; that comes from a verified submit.
      await assert.rejects(apps.setApplicationStatus(store, "me", auto.id, "applied"), /Can't change/);
      await assert.rejects(apps.setApplicationStatus(store, "other-user", auto.id, "skipped"), /not found/);
      const events = (await apps.applicationEvents(store, "me", manual.id)).map((e) => e.type);
      assert.deepEqual(events, ["planned", "marked_applied", "marked_todo"]);
    });

    test("postings the crawler saw taken down leave the queue", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1")]);
      const counts = await apps.planApplications(store, "me", [], { closedJobIds: new Set(["g1"]) });
      assert.equal(counts.closed, 1);
      assert.equal((await appRow(store, "g1")).status, "closed");
    });

    test("apply profile is validated and completeness lists what's missing", async () => {
      const store = await open();
      await assert.rejects(apps.saveApplyProfile(store, "me", { email: "not-an-email" }), /Email/);
      await assert.rejects(apps.saveApplyProfile(store, "me", { noticeDays: "45" }), /Notice period/);
      const saved = await apps.saveApplyProfile(store, "me", { fullName: "Test User", email: "t@example.com", linkedin: "linkedin.com/in/test" });
      assert.equal(saved.linkedin, "https://linkedin.com/in/test");
      const { ready, missing } = await apps.profileCompleteness(store, "me");
      assert.equal(ready, false);
      assert.deepEqual(missing, ["Phone (with country code)", "Current city", "Resume file"]);
      assert.equal((await apps.saveApplyProfile(store, "me", { linkedin: "" })).linkedin, undefined);
    });

    test("your resume is stored in the database and comes back byte for byte", async () => {
      const store = await open();
      const bytes = Buffer.from("%PDF-1.4 fake resume \u0000ÿ binary");
      await assert.rejects(apps.saveResumeFile(store, "me", "resume.txt", bytes), /PDF or DOCX/);
      const info = await apps.saveResumeFile(store, "me", "My Resume.pdf", bytes);
      assert.deepEqual([info.name, info.bytes, info.mime], ["My Resume.pdf", bytes.length, "application/pdf"]);
      assert.equal((await apps.resumeInfo(store, "me")).name, "My Resume.pdf");
      assert.ok((await apps.resumeData(store, "me")).data.equals(bytes));
      assert.equal((await apps.profileCompleteness(store, "me")).missing.includes("Resume file"), false);
    });

    test("answer bank matches the same question however it is punctuated", async () => {
      const store = await open();
      await apps.saveAnswer(store, "me", "Are you willing to relocate?*", "Yes, within India");
      await apps.saveAnswer(store, "me", "are you WILLING to relocate", "Yes, within India or remote");
      const answers = await apps.listAnswers(store, "me");
      assert.equal(answers.length, 1);
      assert.equal(answers[0].answer, "Yes, within India or remote");
      assert.equal((await apps.answerBankMap(store, "me")).get("are you willing to relocate"), "Yes, within India or remote");
    });

    test("a confirmed submit marks the job applied and remembers the short answers you typed", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1")]);
      const { id } = await appRow(store, "g1");
      await apps.recordSubmitted(store, "me", id, { screenshot: "x.png", learned: [{ question: "How did you hear about us?", answer: "A friend" }] });
      const after = await appRow(store, "g1");
      assert.equal(after.status, "applied");
      assert.ok(after.applied_at);
      assert.equal(after.screenshot_path, "x.png");
      assert.deepEqual((await apps.listAnswers(store, "me")).map((a) => a.answer), ["A friend"]);
      // ...and the Jobs page shows it Applied too.
      assert.equal((await store.get("SELECT action FROM marks WHERE user_key = 'me' AND job_id = 'g1'")).action, "applied");
    });

    test("a fill that hits a permanent bot check moves the job to apply-yourself", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1")]);
      const { id } = await appRow(store, "g1");
      await apps.recordFillOutcome(store, id, "manual", "Bot check");
      const row = await appRow(store, "g1");
      assert.deepEqual([row.lane, row.status], ["manual", "todo"]);
    });

    test("outcomes: only applied jobs can get one, and stats reflect them correctly", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1"), card("g2", { company: "B" }), card("g3", { company: "C" })]);
      const ids = (await store.all("SELECT id FROM applications ORDER BY id")).map((r) => r.id);
      await assert.rejects(apps.setOutcome(store, "me", ids[0], "interview"), /applications you've actually sent/);
      for (const id of ids) await apps.recordSubmitted(store, "me", id, {});
      await apps.setOutcome(store, "me", ids[0], "interview");
      await apps.setOutcome(store, "me", ids[1], "rejected");
      const stats = await apps.applicationStats(store, "me");
      assert.equal(stats.applied, 3);
      assert.deepEqual(stats.byOutcome, { interview: 1, offer: 0, rejected: 1, ghosted: 0, pending: 1 });
      assert.equal(stats.responseRate, 67);
      assert.equal(stats.interviewRate, 33);
      await assert.rejects(apps.setOutcome(store, "me", ids[0], "not-a-real-outcome"), /Outcome must be one of/);
      await apps.setOutcome(store, "me", ids[0], null);
      assert.equal((await apps.applicationStats(store, "me")).byOutcome.pending, 2);
    });

    // "Applied" on the Jobs page and in Auto-apply must be one record, or the
    // numbers are wrong and auto-apply could send a second application.
    test("applied on the Jobs page counts in Auto-apply and takes the job out of its queue", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1")]);
      await setFeedback(store, "me", "g1", "applied", JOB("g1"));
      await setFeedback(store, "me", "g2", "applied", JOB("g2", "Beta"));
      await apps.syncAppliedFromFeedback(store, "me");
      assert.equal((await appRow(store, "g1")).status, "applied");
      const handApplied = await appRow(store, "g2");
      assert.deepEqual([handApplied.status, handApplied.url, handApplied.lane], ["applied", "https://example.com/g2", "manual"]);
      assert.equal((await apps.applicationStats(store, "me")).applied, 2);
      assert.equal(await apps.syncAppliedFromFeedback(store, "me"), 0);
    });

    test("undoing Applied on the Jobs page puts the job back where it was", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1")]);
      await setFeedback(store, "me", "g1", "applied", JOB("g1"));
      await apps.syncAppliedFromFeedback(store, "me");
      await setFeedback(store, "me", "g1", "");
      await apps.syncAppliedFromFeedback(store, "me");
      assert.equal((await appRow(store, "g1")).status, "queued");
      assert.equal((await apps.applicationStats(store, "me")).applied, 0);
    });

    test("applying from Auto-apply marks the job Applied on the Jobs page, and Undo clears it", async () => {
      const store = await open();
      await apps.planApplications(store, "me", [card("g1", { ats: "workday" })]);
      const { id } = await appRow(store, "g1");
      await apps.setApplicationStatus(store, "me", id, "applied");
      assert.equal((await store.get("SELECT action FROM marks WHERE user_key = 'me' AND job_id = 'g1'"))?.action, "applied");
      await apps.setOutcome(store, "me", id, "interview");
      await apps.setApplicationStatus(store, "me", id, "todo");
      assert.equal(await store.get("SELECT action FROM marks WHERE user_key = 'me' AND job_id = 'g1'"), undefined);
      assert.equal((await appRow(store, "g1")).outcome, null);
    });

    test("planning never re-queues a job you already applied to by hand", async () => {
      const store = await open();
      await setFeedback(store, "me", "g1", "applied", JOB("g1"));
      const counts = await apps.planApplications(store, "me", [card("g1")]);
      assert.equal(counts.auto, 0);
      assert.equal((await appRow(store, "g1")).status, "applied");
    });
  });
}

test("migrate-owner copies everything from the laptop to Turso, ids and resume bytes intact", async () => {
  const source = await BACKENDS.local();
  await apps.planApplications(source, "me", [card("g1"), card("w1", { company: "BigCo", ats: "workday" })]);
  const { id } = await appRow(source, "g1");
  await apps.recordSubmitted(source, "me", id, { learned: [{ question: "Why us?", answer: "Product" }] });
  await apps.saveApplyProfile(source, "me", { fullName: "Asha Rao", email: "asha@example.com" });
  const resume = Buffer.from("%PDF resume bytes ÿ");
  await apps.saveResumeFile(source, "me", "cv.pdf", resume);

  const target = await BACKENDS.turso();
  const counts = await copyOwnerData(source, target);
  assert.equal(counts.applications, 2);
  assert.equal((await target.get("SELECT id FROM applications WHERE job_id = 'g1'")).id, id);
  assert.deepEqual((await apps.applicationEvents(target, "me", id)).map((e) => e.type), (await apps.applicationEvents(source, "me", id)).map((e) => e.type));
  assert.equal((await apps.getApplyProfile(target, "me")).fullName, "Asha Rao");
  assert.ok((await apps.resumeData(target, "me")).data.equals(resume));
  assert.equal((await apps.applicationStats(target, "me")).applied, 1);
  // Running it again is safe.
  await copyOwnerData(source, target);
  assert.equal((await target.get("SELECT COUNT(*) AS n FROM applications")).n, 2);
});
