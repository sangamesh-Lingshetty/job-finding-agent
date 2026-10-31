const test = require("node:test");
const assert = require("node:assert/strict");

const { openDb } = require("../lib/db");
const apps = require("../lib/applications");

const card = (id, overrides = {}) => ({
  id,
  title: "Backend Engineer",
  company: "Acme",
  url: `https://example.com/${id}`,
  ats: "greenhouse",
  mode: "remote",
  score: 80,
  ...overrides,
});

test("planning splits matches into auto-apply and apply-yourself, with the score cutoff", () => {
  const db = openDb(":memory:");
  const counts = apps.planApplications(db, "me", [
    card("g1"),
    card("w1", { company: "BigCo", ats: "workday" }),
    card("low", { company: "Low", score: 69 }),
  ]);
  assert.deepEqual([counts.auto, counts.manual, counts.belowCutoff], [1, 1, 1]);
  const rows = apps.listApplications(db, "me").rows;
  assert.equal(rows.find((r) => r.job_id === "g1").status, "queued");
  const manual = rows.find((r) => r.job_id === "w1");
  assert.equal(manual.status, "todo");
  assert.match(manual.reason, /Workday needs a candidate account/);
  // Planning again does not duplicate or reset anything.
  assert.equal(apps.planApplications(db, "me", [card("g1")]).alreadyPlanned, 1);
});

test("one auto application per company, and a 90-day cooldown after applying", () => {
  const db = openDb(":memory:");
  apps.planApplications(db, "me", [card("a1"), card("a2", { title: "Full Stack Engineer" })]);
  const rows = apps.listApplications(db, "me").rows;
  assert.equal(rows.find((r) => r.job_id === "a2").status, "skipped");
  const first = rows.find((r) => r.job_id === "a1");
  apps.setApplicationStatus(db, "me", first.id, "skipped");
  apps.setApplicationStatus(db, "me", first.id, "restore");
  // Mark applied through the allowed path (needs_you -> applied happens in later phases).
  db.prepare("UPDATE applications SET status = 'applied', applied_at = ? WHERE id = ?").run(new Date().toISOString(), first.id);
  const later = apps.planApplications(db, "me", [card("a3", { title: "API Engineer" })]);
  assert.equal(later.skippedCompany, 1);
  assert.match(apps.listApplications(db, "me").rows.find((r) => r.job_id === "a3").reason, /once per company|one application per company/i);
});

test("people can only make sensible status changes", () => {
  const db = openDb(":memory:");
  apps.planApplications(db, "me", [card("w1", { ats: "workday" }), card("g1", { company: "Other" })]);
  const rows = apps.listApplications(db, "me").rows;
  const manual = rows.find((r) => r.job_id === "w1");
  const auto = rows.find((r) => r.job_id === "g1");
  assert.equal(apps.setApplicationStatus(db, "me", manual.id, "applied").status, "applied");
  assert.equal(apps.setApplicationStatus(db, "me", manual.id, "todo").status, "todo");
  // A queued auto-apply job can't be marked applied by hand; that comes from a verified submit.
  assert.throws(() => apps.setApplicationStatus(db, "me", auto.id, "applied"), /Can't change/);
  assert.throws(() => apps.setApplicationStatus(db, "other-user", auto.id, "skipped"), /not found/);
  const events = apps.applicationEvents(db, "me", manual.id).map((e) => e.type);
  assert.deepEqual(events, ["planned", "marked_applied", "marked_todo"]);
});

test("closed postings leave the queue", () => {
  const db = openDb(":memory:");
  db.prepare(
    `INSERT INTO jobs (id, board_id, ats, title, url, first_seen, last_seen, status) VALUES ('g1', 'b', 'greenhouse', 'Backend Engineer', 'u', '2026-10-01', '2026-10-01', 'closed')`,
  ).run();
  const counts = apps.planApplications(db, "me", [card("g1")]);
  assert.equal(counts.closed, 1);
  assert.equal(apps.listApplications(db, "me").rows[0].status, "closed");
});

test("apply profile is validated and completeness lists what's missing", () => {
  const db = openDb(":memory:");
  assert.throws(() => apps.saveApplyProfile(db, "me", { email: "not-an-email" }), /Email/);
  assert.throws(() => apps.saveApplyProfile(db, "me", { noticeDays: "45" }), /Notice period/);
  const saved = apps.saveApplyProfile(db, "me", { fullName: "Test User", email: "t@example.com", linkedin: "linkedin.com/in/test" });
  assert.equal(saved.linkedin, "https://linkedin.com/in/test");
  const { ready, missing } = apps.profileCompleteness(db, "me");
  assert.equal(ready, false);
  assert.deepEqual(missing, ["Phone (with country code)", "Current city", "Resume file"]);
  // Clearing a field removes it.
  assert.equal(apps.saveApplyProfile(db, "me", { linkedin: "" }).linkedin, undefined);
});

test("answer bank matches the same question however it is punctuated", () => {
  const db = openDb(":memory:");
  apps.saveAnswer(db, "me", "Are you willing to relocate?*", "Yes, within India");
  apps.saveAnswer(db, "me", "are you WILLING to relocate", "Yes, within India or remote");
  const answers = apps.listAnswers(db, "me");
  assert.equal(answers.length, 1);
  assert.equal(answers[0].answer, "Yes, within India or remote");
  assert.equal(apps.questionKey("Notice period (in days)?"), "notice period in days");
});

test("a confirmed submit marks the job applied and remembers the short answers you typed", () => {
  const db = openDb(":memory:");
  apps.planApplications(db, "me", [card("g1")]);
  const row = db.prepare("SELECT id FROM applications WHERE job_id = 'g1'").get();
  apps.recordSubmitted(db, "me", row.id, { screenshot: "x.png", learned: [{ question: "How did you hear about us?", answer: "A friend" }] });
  const after = db.prepare("SELECT status, applied_at, screenshot_path FROM applications WHERE id = ?").get(row.id);
  assert.equal(after.status, "applied");
  assert.ok(after.applied_at);
  assert.equal(after.screenshot_path, "x.png");
  assert.deepEqual(apps.listAnswers(db, "me").map((a) => a.answer), ["A friend"]);
  assert.ok(apps.applicationEvents(db, "me", row.id).some((e) => e.type === "applied"));
});

test("a fill that hits a permanent bot check moves the job to apply-yourself", () => {
  const db = openDb(":memory:");
  apps.planApplications(db, "me", [card("g1")]);
  const row = db.prepare("SELECT id FROM applications WHERE job_id = 'g1'").get();
  apps.recordFillOutcome(db, row.id, "manual", "Bot check");
  assert.deepEqual({ ...db.prepare("SELECT lane, status FROM applications WHERE id = ?").get(row.id) }, { lane: "manual", status: "todo" });
});

test("outcomes: only applied jobs can get one, and stats reflect them correctly", () => {
  const db = openDb(":memory:");
  apps.planApplications(db, "me", [card("g1"), card("g2", { url: "https://example.com/g2" }), card("g3", { url: "https://example.com/g3" })]);
  const rows = db.prepare("SELECT id FROM applications ORDER BY id").all();

  // Can't set an outcome before you've actually applied.
  assert.throws(() => apps.setOutcome(db, "me", rows[0].id, "interview"), /applications you've actually sent/);

  for (const row of rows) apps.recordSubmitted(db, "me", row.id, {});
  apps.setOutcome(db, "me", rows[0].id, "interview");
  apps.setOutcome(db, "me", rows[1].id, "rejected");
  // rows[2] stays pending (no outcome set)

  const stats = apps.applicationStats(db, "me");
  assert.equal(stats.applied, 3);
  assert.deepEqual(stats.byOutcome, { interview: 1, offer: 0, rejected: 1, ghosted: 0, pending: 1 });
  assert.equal(stats.responseRate, 67); // interview + rejected out of 3
  assert.equal(stats.interviewRate, 33); // interview + offer out of 3
  assert.equal(stats.daysActive, 1);

  assert.throws(() => apps.setOutcome(db, "me", rows[0].id, "not-a-real-outcome"), /Outcome must be one of/);

  // Clearing it back to null is allowed and reflected immediately.
  apps.setOutcome(db, "me", rows[0].id, null);
  assert.equal(apps.applicationStats(db, "me").byOutcome.pending, 2);

  // listApplications carries the same stats for the UI.
  assert.deepEqual(apps.listApplications(db, "me").stats.byOutcome, apps.applicationStats(db, "me").byOutcome);
});
