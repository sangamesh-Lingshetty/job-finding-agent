"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const alerts = require("../lib/alerts");
const apps = require("../lib/applications");
const { saveDigest } = require("../lib/digest");
const { openStore } = require("../lib/store");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-alerts-"));
const opened = [];
test.after(async () => {
  for (const store of opened) await store.close();
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (_) {
    // Windows can hold the files a moment longer; the OS cleans its temp folder.
  }
});

const NOW = Date.parse("2026-11-04T01:30:00Z");
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const card = (id, score, seenHoursAgo) => ({ id, title: `Role ${id}`, company: `Co ${id}`, mode: "remote", location: "India", score, url: `https://example.com/${id}`, firstSeen: hoursAgo(seenHoursAgo) });

let n = 0;
async function setup(jobs, { email = "asha@example.com" } = {}) {
  const store = await openStore({ url: `file:${path.join(tmp, `a${(n += 1)}.db`).split(path.sep).join("/")}` });
  opened.push(store);
  await saveDigest(store, "u1", { generatedAt: hoursAgo(1), jobs });
  if (email) await apps.setSetting(store, "u1", "accountEmail", email);
  const sent = { email: [], telegram: [] };
  const deliver = {
    email: async (to, cards) => { sent.email.push({ to, ids: cards.map((c) => c.id) }); return { sent: cards.length }; },
    telegram: async (chat, cards) => { sent.telegram.push({ chat, ids: cards.map((c) => c.id) }); return { sent: cards.length }; },
  };
  return { store, sent, deliver };
}

test("emails only fresh, high-scoring jobs, best first, to the signup address", async () => {
  const { store, sent, deliver } = await setup([card("old", 95, 100), card("low", 60, 2), card("b", 80, 5), card("a", 90, 3)]);
  const result = await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.deepEqual(sent.email, [{ to: "asha@example.com", ids: ["a", "b"] }]);
  assert.equal(result.email.sent, 2);
  assert.equal(sent.telegram.length, 0, "Telegram is off until linked");
});

test("a job is sent once per channel, and a quiet day sends nothing", async () => {
  const { store, sent, deliver } = await setup([card("a", 90, 3)]);
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  const again = await alerts.notifyUser(store, "u1", { now: NOW + 3600000, deliver });
  assert.equal(sent.email.length, 1);
  assert.equal(again.email.sent, 0);
});

test("nothing is sent when email is off, or there is no address", async () => {
  const off = await setup([card("a", 90, 3)]);
  await alerts.saveAlerts(off.store, "u1", { email: false });
  await alerts.notifyUser(off.store, "u1", { now: NOW, deliver: off.deliver });
  assert.equal(off.sent.email.length, 0);
  const none = await setup([card("a", 90, 3)], { email: null });
  assert.equal((await alerts.notifyUser(none.store, "u1", { now: NOW, deliver: none.deliver })).email.skipped, "no email on file");
});

test("a failed send is not marked as sent, so it is tried again", async () => {
  const { store, sent, deliver } = await setup([card("a", 90, 3)]);
  await assert.rejects(alerts.notifyUser(store, "u1", { now: NOW, deliver: { ...deliver, email: async () => { throw new Error("smtp down"); } } }), /smtp down/);
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.equal(sent.email.length, 1);
});

test("minimum score is respected and kept within 50-95", async () => {
  const { store, sent, deliver } = await setup([card("a", 75, 3), card("b", 92, 3)]);
  assert.equal((await alerts.saveAlerts(store, "u1", { minScore: 10 })).minScore, 50);
  assert.equal((await alerts.saveAlerts(store, "u1", { minScore: 999 })).minScore, 95);
  await alerts.saveAlerts(store, "u1", { minScore: 80 });
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.deepEqual(sent.email[0].ids, ["b"]);
});

test("Telegram links with a one-time code, then receives alerts; /stop unlinks", async () => {
  const { store, sent, deliver } = await setup([card("a", 90, 3)]);
  assert.equal((await alerts.saveAlerts(store, "u1", { telegram: true })).telegram, false, "can't turn on before linking");
  const code = await alerts.startTelegramLink(store, "u1");
  assert.match(code, /^[a-f0-9]{12}$/);
  assert.equal(await alerts.completeTelegramLink(store, "ffffffffffff", 555), null, "wrong code");
  assert.equal(await alerts.completeTelegramLink(store, code, 555), "u1");
  assert.equal(await alerts.completeTelegramLink(store, code, 777), null, "a code works once");
  await alerts.notifyUser(store, "u1", { now: NOW, deliver });
  assert.deepEqual(sent.telegram, [{ chat: "555", ids: ["a"] }]);
  assert.equal(await alerts.unlinkTelegramChat(store, 555), "u1");
  const state = await alerts.alertsState(store, "u1");
  assert.equal(state.telegramLinked, false);
  assert.equal(state.telegram, false);
});

test("an expired link code is refused", async () => {
  const { store } = await setup([]);
  const code = await alerts.startTelegramLink(store, "u1");
  await apps.setSetting(store, "u1", "telegramLink", { code, expires: Date.now() - 1000 });
  assert.equal(await alerts.completeTelegramLink(store, code, 1), null);
});

test("people only get their own jobs, and one failing person doesn't stop the rest", async () => {
  const { store, sent, deliver } = await setup([card("mine", 90, 3)]);
  await saveDigest(store, "u2", { generatedAt: hoursAgo(1), jobs: [card("theirs", 90, 3)] });
  await apps.setSetting(store, "u2", "accountEmail", "bo@example.com");
  const flaky = { ...deliver, email: async (to, cards) => { if (to === "asha@example.com") throw new Error("boom"); return deliver.email(to, cards); } };
  const totals = await alerts.notifyAll(store, { now: NOW, deliver: flaky, log: () => {} });
  assert.equal(totals.failed, 1);
  assert.deepEqual(sent.email, [{ to: "bo@example.com", ids: ["theirs"] }]);
});

test("the owner's own env-based alerts aren't sent twice", async () => {
  const { store, sent, deliver } = await setup([card("a", 90, 3)]);
  await alerts.notifyAll(store, { now: NOW, deliver, log: () => {}, skipOwner: { user: "u1", channels: ["email"] } });
  assert.equal(sent.email.length, 0);
});

test("a test alert goes to the channels that are on, and says so when it can't", async () => {
  const { store, deliver } = await setup([]);
  const result = await alerts.sendTest(store, "u1", { deliver });
  assert.deepEqual(Object.keys(result), ["email"]);
  await alerts.saveAlerts(store, "u1", { email: false });
  assert.deepEqual(await alerts.sendTest(store, "u1", { deliver }), {});
});

test("cards say whether a remote job is open to India, and alerts mention it", () => {
  const { eligibilityLabel, toCard } = require("../lib/report");
  const { renderEmail } = require("../lib/email");
  const item = (indiaEligible, reason) => ({
    job: { id: "j", title: "Backend Engineer", company: "Acme", location: "Remote", url: "https://example.com/j", ats: "greenhouse", first_seen: hoursAgo(2) },
    location: { cities: [], indiaEligible, remoteScope: "global", reason },
    freshness: { ageDays: 0, basis: "posted" }, experience: { min: 1, max: 3 }, mode: "remote", score: 88, reasons: [], cautions: [],
  });
  const yes = toCard(item("yes", "Remote, description says open to India"), NOW);
  assert.equal(yes.eligibility, "yes");
  assert.equal(yes.eligibilityNote, "Remote, description says open to India");
  assert.equal(eligibilityLabel(yes), "Open to India");
  assert.equal(eligibilityLabel({ ...yes, remoteScope: "india" }), "Remote in India");
  assert.equal(eligibilityLabel(toCard(item("likely", ""), NOW)), "Likely open to India");
  assert.equal(eligibilityLabel(toCard(item("unknown", ""), NOW)), "");
  assert.equal(eligibilityLabel({ ...yes, mode: "hybrid" }), "", "only remote jobs get the label");
  assert.match(renderEmail([yes]).html, /Open to India/);
});

test("after an apply run, the person hears what was sent for them and what needs their answers", async () => {
  const { store } = await setup([]);
  const messages = [];
  const deliver = {
    email: async (to, cards, options) => { messages.push({ channel: "email", to, ...options }); return { sent: 0 }; },
    telegram: async (chat, cards, options) => { messages.push({ channel: "telegram", chat, ...options }); return { sent: 0 }; },
  };
  const startedAt = hoursAgo(1);
  const add = async (company, status) => (await store.run(
    `INSERT INTO applications (user_key, job_id, company, company_key, title, url, ats, mode, score, lane, status, created_at, updated_at, applied_at)
     VALUES ('u1', ?, ?, ?, 'Backend Engineer', 'https://example.com', 'greenhouse', 'remote', 80, 'auto', ?, ?, ?, ?)`,
    [`gh:${company}`, company, company.toLowerCase(), status, startedAt, startedAt, status === "applied" ? hoursAgo(0.5) : null],
  )).lastInsertRowid;
  const sentNow = await add("Acme", "applied");
  await apps.logApplicationEvent(store, sentNow, "auto_submitted", "Submitted on its own");
  // Applied by hand on the Jobs page: not something the agent sent.
  await add("ByHand", "applied");

  // Nothing sent and nothing new to answer: no message at all.
  assert.deepEqual(await alerts.notifyApplyRun(store, "u1", { startedAt, applied: 0, needsYou: 0 }, { deliver }), { skipped: "nothing to report" });
  assert.equal(messages.length, 0);

  const result = await alerts.notifyApplyRun(store, "u1", { startedAt, applied: 1, needsYou: 2 }, { deliver });
  assert.equal(result.applied, 1);
  assert.equal(messages.length, 1, "email is on by default; Telegram isn't linked");
  assert.equal(messages[0].to, "asha@example.com");
  assert.equal(messages[0].subject, "Applied for you: 1 application");
  assert.match(messages[0].text, /NextOffer applied for you:\n• Backend Engineer · Acme/);
  assert.doesNotMatch(messages[0].text, /ByHand/);
  assert.match(messages[0].text, /2 applications need your answers before they can be sent: https:\/\/\S+\/#\/apply/);
  assert.equal(result.telegram, undefined);
});
