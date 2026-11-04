"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const alerts = require("../lib/alerts");
const apps = require("../lib/applications");
const { adminOverview, recordRun } = require("../lib/admin");
const { saveDigest } = require("../lib/digest");
const { skillGap } = require("../lib/skillGap");
const { openStore } = require("../lib/store");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-product-"));
const opened = [];
test.after(async () => {
  for (const store of opened) await store.close();
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (_) {
    // Windows can hold the files a moment longer; the OS cleans its temp folder.
  }
});

const NOW = Date.parse("2026-11-10T01:30:00Z");
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();
let n = 0;
async function setup() {
  const store = await openStore({ url: `file:${path.join(tmp, `p${(n += 1)}.db`).split(path.sep).join("/")}` });
  opened.push(store);
  return store;
}
const insertApplied = (store, user, id, appliedDaysAgo, outcome = null) =>
  store.run(
    "INSERT INTO applications (id, user_key, job_id, company, title, url, status, lane, applied_at, outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'https://example.com', 'applied', 'auto', ?, ?, ?, ?)",
    [id, user, `j${id}`, `Co${id}`, `Role ${id}`, daysAgo(appliedDaysAgo), outcome, daysAgo(appliedDaysAgo), daysAgo(appliedDaysAgo)],
  );

const sink = () => {
  const sent = { email: [], telegram: [] };
  return {
    sent,
    deliver: {
      email: async (to, cards, o) => { sent.email.push({ to, cards: cards.length, text: o.text, subject: o.subject }); return { sent: cards.length }; },
      telegram: async (chat, cards, o) => { sent.telegram.push({ chat, cards: cards.length, text: o.text }); return { sent: cards.length }; },
    },
  };
};

test("follow-up reminder: 7+ days, no outcome, once, and only when someone can be told", async () => {
  const store = await setup();
  await apps.setSetting(store, "u1", "accountEmail", "asha@example.com");
  await saveDigest(store, "u1", { generatedAt: daysAgo(0), jobs: [] });
  await insertApplied(store, "u1", 1, 9);          // due
  await insertApplied(store, "u1", 2, 2);          // too recent
  await insertApplied(store, "u1", 3, 12, "rejected"); // already answered
  await insertApplied(store, "u1", 4, 45);         // too old to chase
  const { sent, deliver } = sink();
  const first = await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.equal(first.reminders, 1);
  assert.equal(sent.email.length, 1);
  assert.match(sent.email[0].text, /Role 1 · Co1 \(9 days ago\)/);
  assert.doesNotMatch(sent.email[0].text, /Role 2|Role 3|Role 4/);
  assert.match(sent.email[0].subject, /Follow up: 1 application/);
  const again = await alerts.notifyUser(store, "u1", { now: NOW + 3600000, deliver });
  assert.equal(again.reminders, undefined, "never reminded twice about the same application");
  assert.equal(sent.email.length, 1);
});

test("reminders can be switched off, and are not marked sent if nothing was delivered", async () => {
  const store = await setup();
  await saveDigest(store, "u1", { generatedAt: daysAgo(0), jobs: [] });
  await insertApplied(store, "u1", 1, 9);
  const { sent, deliver } = sink();
  // No address and no Telegram: nobody to tell, so it stays due.
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.equal(sent.email.length + sent.telegram.length, 0);
  await apps.setSetting(store, "u1", "accountEmail", "asha@example.com");
  await alerts.saveAlerts(store, "u1", { reminders: false });
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.equal(sent.email.length, 0, "off means off");
  await alerts.saveAlerts(store, "u1", { reminders: true });
  assert.equal((await alerts.notifyUser(store, "u1", { now: NOW, deliver })).reminders, 1, "still due once it can be sent");
});

test("skill gap: what the posting names that you have, and don't", () => {
  const posting = "We are hiring a backend engineer. You will build services in Node.js and TypeScript on AWS, with PostgreSQL and Kafka. Experience with Kubernetes is a plus. Join us to build great products for customers worldwide every day.";
  const gap = skillGap(posting, ["Node.js", "TypeScript", "PostgreSQL"]);
  assert.deepEqual(gap.have.sort(), ["Node.js", "PostgreSQL", "TypeScript"].sort());
  assert.ok(gap.missing.includes("AWS"), "AWS is named and not on the resume");
  assert.ok(!gap.missing.includes("Go"), "ordinary words like 'go' are not skills");
  assert.deepEqual(skillGap("Short text", ["Node.js"]), { have: [], missing: [] }, "no description, no guessing");
});

test("admin overview: health numbers, and never anyone's details", async () => {
  const store = await setup();
  await apps.setSetting(store, "u1", "accountEmail", "secret.person@example.com");
  await apps.setSetting(store, "u1", "applySettings", { autoSubmit: true });
  await saveDigest(store, "u1", { generatedAt: daysAgo(3), jobs: [] });
  await insertApplied(store, "u1", 1, 1);
  await store.run(
    "INSERT INTO applications (id, user_key, job_id, company, title, url, status, lane, ats, reason, created_at, updated_at) VALUES (9, 'u1', 'jx', 'Hidden Corp', 'Secret Role', 'https://example.com', 'failed', 'auto', 'lever', 'No application form found on the page', ?, ?)",
    [daysAgo(0), daysAgo(0)],
  );
  await apps.setSetting(store, "u1", "lastApplyRun", { finishedAt: daysAgo(0), applied: 1, failed: 1 });
  await recordRun(store, "refresh", { accounts: 1, failed: 0 });
  const view = await adminOverview(store, { now: NOW });
  assert.equal(view.accounts, 1);
  assert.equal(view.autoSubmitOn, 1);
  assert.equal(view.lists.stale, 1, "a list from 3 days ago is stale");
  assert.equal(view.applications.applied, 1);
  assert.equal(view.applyRuns24h.failed, 1);
  assert.equal(view.steps.refresh.accounts, 1);
  assert.equal(view.failures[0].reason, "No application form found on the page");
  const everything = JSON.stringify(view);
  assert.doesNotMatch(everything, /secret\.person|Hidden Corp|Secret Role|u1/, "no email, company, role or account id");
});
