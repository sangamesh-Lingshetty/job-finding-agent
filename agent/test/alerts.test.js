const test = require("node:test");
const assert = require("node:assert/strict");

const { openDb } = require("../lib/db");
const { ALERT_WINDOW_HOURS, alertable } = require("../lib/report");

const NOW = Date.parse("2026-10-31T02:30:00Z"); // 08:00 IST, when daily.yml runs
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const match = (id, firstSeenHoursAgo, score = 80) => ({ job: { id, first_seen: firstSeenHoursAgo === null ? null : hoursAgo(firstSeenHoursAgo) }, score });
const PROFILE = { profileKey: "me" };
const deliver = (db, id, channel) =>
  db.prepare("INSERT INTO deliveries (job_id, profile_key, channel, delivered_at) VALUES (?, 'me', ?, ?)").run(id, channel, hoursAgo(1));

test("alerts: only jobs discovered in the last 48 hours, never older backlog", () => {
  const db = openDb(":memory:");
  const matches = [match("old-but-best", 5 * 24, 95), match("new", 2, 70), match("edge", ALERT_WINDOW_HOURS - 1, 60)];
  // The best-scoring job is 5 days old: it must not reappear as "new" just
  // because it was never sent.
  assert.deepEqual(alertable(db, matches, PROFILE, "telegram", 10, NOW).map((m) => m.job.id), ["new", "edge"]);
});

test("alerts: a job is sent once per channel, ever", () => {
  const db = openDb(":memory:");
  const matches = [match("a", 3), match("b", 3)];
  deliver(db, "a", "telegram");
  assert.deepEqual(alertable(db, matches, PROFILE, "telegram", 10, NOW).map((m) => m.job.id), ["b"]);
  // Channels are independent: Telegram having sent "a" doesn't stop the email.
  assert.deepEqual(alertable(db, matches, PROFILE, "email", 10, NOW).map((m) => m.job.id), ["a", "b"]);
});

test("alerts: a quiet day sends nothing at all", () => {
  const db = openDb(":memory:");
  assert.deepEqual(alertable(db, [match("old", 72), match("older", 200)], PROFILE, "email", 20, NOW), []);
  assert.deepEqual(alertable(db, [], PROFILE, "email", 20, NOW), []);
});

test("alerts: capped per message, best score first (input order kept)", () => {
  const db = openDb(":memory:");
  const matches = Array.from({ length: 15 }, (_, i) => match(`j${i}`, 1, 100 - i));
  const sent = alertable(db, matches, PROFILE, "telegram", 10, NOW);
  assert.equal(sent.length, 10);
  assert.deepEqual(sent.map((m) => m.job.id), matches.slice(0, 10).map((m) => m.job.id));
});

test("alerts: a job with no discovery date is never sent", () => {
  const db = openDb(":memory:");
  assert.deepEqual(alertable(db, [match("unknown", null)], PROFILE, "telegram", 10, NOW), []);
});
