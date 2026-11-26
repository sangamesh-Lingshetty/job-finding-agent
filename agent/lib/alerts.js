"use strict";

// Morning alerts for every account: new matches by email (to the address they
// signed up with) and/or Telegram (linked from Profile). Each person's own list,
// each job sent once per channel, and only jobs first seen in the last two
// days, so a quiet day sends nothing.
//
// Sending needs, on the machine that sends (GitHub daily run, and Vercel for the
// Profile "test" button):
//   AGENT_EMAIL_USER, AGENT_EMAIL_APP_PASSWORD   a Gmail sender (lib/email.js)
//   TELEGRAM_TOKEN                               the bot from @BotFather
//   AGENT_SITE_URL                               link in the email footer

const crypto = require("node:crypto");
const apps = require("./applications");
const { loadDigest } = require("./digest");
const { renderEmail, skillsLine, whyLine } = require("./email");
const { eligibilityLabel, escapeHtml } = require("./report");

const WINDOW_HOURS = 48;
const KEEP_DAYS = 30;
// Fewer, better: the ten best new matches of the day.
const LIMITS = { email: 10, telegram: 10 };
const DEFAULTS = { email: true, telegram: false, telegramChatId: "", minScore: 70, reminders: true };
const REMIND_AFTER_DAYS = 7;
const REMIND_UNTIL_DAYS = 30;
const LINK_MINUTES = 15;

async function getAlerts(store, user) {
  return { ...DEFAULTS, ...(await apps.getSetting(store, user, "alerts", {})) };
}

// patch: { email, telegram, minScore }. Telegram can only be on once it's linked.
async function saveAlerts(store, user, patch = {}) {
  const current = await getAlerts(store, user);
  const next = { ...current };
  if (patch.email !== undefined) next.email = Boolean(patch.email);
  if (patch.telegram !== undefined) next.telegram = Boolean(patch.telegram);
  if (patch.reminders !== undefined) next.reminders = Boolean(patch.reminders);
  if (patch.minScore !== undefined) next.minScore = Math.min(95, Math.max(50, Math.round(Number(patch.minScore)) || current.minScore));
  if (patch.unlinkTelegram) Object.assign(next, { telegram: false, telegramChatId: "" });
  if (!next.telegramChatId) next.telegram = false;
  await apps.setSetting(store, user, "alerts", next);
  return next;
}

// Remember the address an account signed up with (email goes there).
const remembered = new Map();
async function rememberAccount(store, user) {
  if (!user?.email || remembered.get(user.id) === user.email) return;
  if ((await apps.getSetting(store, user.id, "accountEmail", null)) !== user.email) await apps.setSetting(store, user.id, "accountEmail", user.email);
  remembered.set(user.id, user.email);
}

function freshCards(digest, alerts, sent, now) {
  const since = now - WINDOW_HOURS * 3600000;
  return (digest?.jobs || [])
    .filter((card) => card.score >= alerts.minScore && !card.reposted)
    .filter((card) => {
      const seen = Date.parse(card.firstSeen || "");
      return Number.isFinite(seen) && seen >= since;
    })
    .filter((card) => !sent[card.id])
    .sort((a, b) => b.score - a.score);
}

const gmailConfigured = () => Boolean(process.env.AGENT_EMAIL_USER && process.env.AGENT_EMAIL_APP_PASSWORD);
const telegramConfigured = () => Boolean(process.env.TELEGRAM_TOKEN);
// Links in alerts point here (AGENT_SITE_URL overrides; without it, the live site).
const siteUrl = () => (process.env.AGENT_SITE_URL || "https://nextjoboffer.vercel.app").replace(/\/$/, "");

async function telegramApi(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(`Telegram refused the message (${data.description || res.status})`);
  return data.result;
}

const safeLink = (url) => (/^https?:\/\//i.test(String(url || "")) ? String(url) : "");

// The real senders. Tests pass their own.
const realDeliver = {
  async email(to, cards, { now = Date.now(), text = null, subject = null } = {}) {
    if (!gmailConfigured()) return { skipped: "email isn't set up on the server (AGENT_EMAIL_USER, AGENT_EMAIL_APP_PASSWORD)" };
    const message = cards.length ? renderEmail(cards, { siteUrl: siteUrl(), date: new Date(now) }) : { subject: subject || "NextOffer test alert", html: `<p style="font:14px/1.6 Arial,sans-serif;white-space:pre-line">${escapeHtml(text)}</p>`, text };
    const manage = siteUrl() ? `<p style="font:12px Arial,sans-serif;color:#9ca3af;margin:12px 16px">Don't want these? Turn them off in <a href="${escapeHtml(siteUrl())}/#/profile">Profile → Morning alerts</a>.</p>` : "";
    // Google shows app passwords in groups of four ("abcd efgh ..."); the login wants them without spaces.
    const transport = require("nodemailer").createTransport({ service: "gmail", auth: { user: process.env.AGENT_EMAIL_USER.trim(), pass: process.env.AGENT_EMAIL_APP_PASSWORD.replace(/\s+/g, "") } });
    await transport.sendMail({ from: `NextOffer <${process.env.AGENT_EMAIL_USER}>`, to, ...message, html: message.html + manage });
    return { sent: cards.length };
  },
  async telegram(chatId, cards, { text = null } = {}) {
    if (!telegramConfigured()) return { skipped: "Telegram isn't set up on the server (TELEGRAM_TOKEN)" };
    const lines = cards.map(
      (card, i) => [`${i + 1}. <b>${escapeHtml(card.title)}</b> · ${escapeHtml(card.company)}`, `${escapeHtml([card.mode, eligibilityLabel(card), card.location].filter(Boolean).join(" · "))} · match ${card.score}`, whyLine(card) ? `<i>${escapeHtml(whyLine(card))}</i>` : "", skillsLine(card) ? escapeHtml(skillsLine(card)) : "", `<a href="${escapeHtml(safeLink(card.url))}">Apply</a>`].filter(Boolean).join("\n"),
    );
    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: cards.length ? `<b>Your best ${cards.length} new match${cards.length === 1 ? "" : "es"} today</b>\n\n${lines.join("\n\n")}` : escapeHtml(text),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
    return { sent: cards.length };
  },
};

// After an apply run: what the agent sent for you, and how many forms wait for
// your answers. Goes out on the channels your Morning alerts use; nothing is sent
// when there's nothing to say. run: the worker's result ({ startedAt, applied, needsYou }).
async function notifyApplyRun(store, user, run, { deliver = realDeliver } = {}) {
  if (!run?.startedAt || (!run.applied && !run.needsYou)) return { skipped: "nothing to report" };
  const sent = await store.all(
    `SELECT DISTINCT a.id, a.company, a.title FROM applications a JOIN application_events e ON e.application_id = a.id
     WHERE a.user_key = ? AND a.status = 'applied' AND e.type = 'auto_submitted' AND e.at >= ? ORDER BY a.id`,
    [user, run.startedAt],
  );
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const lines = [];
  if (sent.length) {
    lines.push("NextOffer applied for you:", ...sent.map((row) => `• ${row.title} · ${row.company}`));
    lines.push("Each site confirmed the application; the company's own confirmation email goes to the address in your apply profile.");
  }
  if (run.needsYou) lines.push(`${sent.length ? "\n" : ""}${plural(run.needsYou, "application")} need${run.needsYou === 1 ? "s" : ""} your answers before ${run.needsYou === 1 ? "it" : "they"} can be sent: ${siteUrl()}/#/apply`);
  const text = lines.join("\n");
  const subject = sent.length ? `Applied for you: ${plural(sent.length, "application")}` : `${plural(run.needsYou, "application")} need your answers`;
  const alerts = await getAlerts(store, user);
  const email = await apps.getSetting(store, user, "accountEmail", null);
  const result = { applied: sent.length };
  if (alerts.email) result.email = email ? await deliver.email(email, [], { text, subject }) : { skipped: "no email on file" };
  if (alerts.telegram) result.telegram = alerts.telegramChatId ? await deliver.telegram(alerts.telegramChatId, [], { text }) : { skipped: "Telegram isn't linked" };
  return result;
}

// Applications sent 7-30 days ago with no outcome marked, not reminded about yet.
// Silence is the usual answer to an application; a nudge to follow up (and to
// record what happened, which feeds the Numbers page) is the useful part.
async function dueReminders(store, user, now, reminded = {}) {
  const newest = new Date(now - REMIND_AFTER_DAYS * 86400000).toISOString();
  const oldest = new Date(now - REMIND_UNTIL_DAYS * 86400000).toISOString();
  const rows = await store.all(
    "SELECT id, company, title, applied_at FROM applications WHERE user_key = ? AND status = 'applied' AND (outcome IS NULL OR outcome = '') AND applied_at <= ? AND applied_at >= ? ORDER BY applied_at",
    [user, newest, oldest],
  );
  return rows.filter((row) => !reminded[row.id]).slice(0, 8);
}

function reminderText(rows, now) {
  const lines = rows.map((row) => {
    const days = Math.max(1, Math.round((now - Date.parse(row.applied_at)) / 86400000));
    return "• " + row.title + " · " + row.company + " (" + days + " days ago)";
  });
  const site = siteUrl();
  return [
    rows.length + (rows.length === 1 ? " application has" : " applications have") + " had no reply yet.",
    "",
    ...lines,
    "",
    "A short follow-up to the recruiter often helps. Got an answer already? Record it" + (site ? ": " + site + "/#/apply" : " in Auto-apply."),
  ].join("\n");
}

// One person's morning alerts. skip: channels to leave out (see run.js).
async function notifyUser(store, user, { now = Date.now(), deliver = realDeliver, skip = [] } = {}) {
  const alerts = await getAlerts(store, user);
  const digest = await loadDigest(store, user);
  const email = await apps.getSetting(store, user, "accountEmail", null);
  const sent = await apps.getSetting(store, user, "alertsSent", { email: {}, telegram: {} });
  const stamp = new Date(now).toISOString();
  const keep = now - KEEP_DAYS * 86400000;
  const result = {};
  for (const channel of ["email", "telegram"]) {
    sent[channel] = Object.fromEntries(Object.entries(sent[channel] || {}).filter(([, at]) => Date.parse(at) >= keep));
    if (!alerts[channel]) continue;
    if (skip.includes(channel)) { result[channel] = { skipped: "your own alert settings send this one" }; continue; }
    const target = channel === "email" ? email : alerts.telegramChatId;
    if (!target) { result[channel] = { skipped: channel === "email" ? "no email on file" : "Telegram isn't linked" }; continue; }
    const cards = freshCards(digest, alerts, sent[channel], now).slice(0, LIMITS[channel]);
    if (!cards.length) { result[channel] = { sent: 0 }; continue; }
    const out = await deliver[channel](target, cards, { now });
    result[channel] = out;
    if (out.skipped) continue;
    for (const card of cards) sent[channel][card.id] = stamp;
    await apps.setSetting(store, user, "alertsSent", sent);
  }
  // Follow-up reminders go out on the channels that are on, once per application.
  if (alerts.reminders) {
    const reminded = await apps.getSetting(store, user, "remindersSent", {});
    const due = await dueReminders(store, user, now, reminded);
    if (due.length) {
      const text = reminderText(due, now);
      let delivered = 0;
      if (alerts.email && email && !skip.includes("email")) {
        const out = await deliver.email(email, [], { now, text, subject: "Follow up: " + due.length + " application" + (due.length === 1 ? "" : "s") + " with no reply" });
        if (!out.skipped) delivered += 1;
      }
      if (alerts.telegram && alerts.telegramChatId && !skip.includes("telegram")) {
        const out = await deliver.telegram(alerts.telegramChatId, [], { now, text });
        if (!out.skipped) delivered += 1;
      }
      if (delivered) {
        const stamp2 = new Date(now).toISOString();
        for (const row of due) reminded[row.id] = stamp2;
        await apps.setSetting(store, user, "remindersSent", reminded);
        result.reminders = due.length;
      }
    }
  }
  return result;
}

// Everyone with alerts on. A failure for one person never stops the others.
async function notifyAll(store, { now = Date.now(), deliver = realDeliver, log = console.log, skipOwner = null } = {}) {
  const users = await store.all("SELECT DISTINCT user_key FROM owner_digest");
  const totals = { users: 0, emails: 0, telegrams: 0, reminders: 0, failed: 0, skipped: 0 };
  for (const { user_key: user } of users) {
    const skip = skipOwner && user === skipOwner.user ? skipOwner.channels : [];
    try {
      const result = await notifyUser(store, user, { now, deliver, skip });
      totals.users += 1;
      totals.emails += result.email?.sent || 0;
      totals.telegrams += result.telegram?.sent || 0;
      totals.reminders += result.reminders || 0;
      if (result.email?.sent || result.telegram?.sent) log(`  ${user}: ${result.email?.sent || 0} email, ${result.telegram?.sent || 0} Telegram`);
      // Never silent: why someone got nothing ("email isn't set up on the server").
      for (const [channel, outcome] of [["email", result.email], ["Telegram", result.telegram]]) {
        if (!outcome?.skipped) continue;
        totals.skipped += 1;
        log(`  ${user}: no ${channel} (${outcome.skipped})`);
      }
    } catch (error) {
      totals.failed += 1;
      log(`  ${user}: alert failed (${String(error.message).split("\n")[0]})`);
    }
  }
  return totals;
}

// Profile "Send a test": proves the channels work without waiting for morning.
async function sendTest(store, user, { deliver = realDeliver } = {}) {
  const alerts = await getAlerts(store, user);
  const email = await apps.getSetting(store, user, "accountEmail", null);
  const text = "This is a test from NextOffer. Your morning alerts will arrive like this.";
  const result = {};
  if (alerts.email) result.email = email ? await deliver.email(email, [], { text }) : { skipped: "no email on file" };
  if (alerts.telegram) result.telegram = alerts.telegramChatId ? await deliver.telegram(alerts.telegramChatId, [], { text }) : { skipped: "Telegram isn't linked" };
  return result;
}

// Telegram linking: Profile shows a button that opens the bot with a one-time
// code; the bot's webhook (deploy/vercel/api/telegram.js) completes it.
async function startTelegramLink(store, user) {
  const code = crypto.randomBytes(6).toString("hex");
  await apps.setSetting(store, user, "telegramLink", { code, expires: Date.now() + LINK_MINUTES * 60000 });
  return code;
}

async function completeTelegramLink(store, code, chatId) {
  if (!/^[a-f0-9]{12}$/.test(String(code || ""))) return null;
  const row = await store.get("SELECT user_key FROM user_settings WHERE key = 'telegramLink' AND value_json LIKE ?", [`%${code}%`]);
  if (!row) return null;
  const link = await apps.getSetting(store, row.user_key, "telegramLink", null);
  if (!link || link.code !== code || link.expires < Date.now()) return null;
  const current = await getAlerts(store, row.user_key);
  await apps.setSetting(store, row.user_key, "alerts", { ...current, telegram: true, telegramChatId: String(chatId) });
  await apps.setSetting(store, row.user_key, "telegramLink", {});
  return row.user_key;
}

async function unlinkTelegramChat(store, chatId) {
  const row = await store.get("SELECT user_key FROM user_settings WHERE key = 'alerts' AND value_json LIKE ?", [`%"telegramChatId":"${String(chatId).replace(/[^0-9-]/g, "")}"%`]);
  if (!row) return null;
  await saveAlerts(store, row.user_key, { unlinkTelegram: true });
  return row.user_key;
}

async function botUsername() {
  if (process.env.TELEGRAM_BOT_USERNAME) return process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, "");
  if (!telegramConfigured()) return null;
  return (await telegramApi("getMe", {})).username;
}

// What Profile shows. Alerts go out from the daily run (GitHub), not from this
// server, so whether email can be sent is what that run last recorded; this
// server's own settings decide only before any run has recorded it.
async function alertsState(store, user) {
  const alerts = await getAlerts(store, user);
  const lastRun = await apps.getSetting(store, "_system", "run:alerts", null);
  const recorded = (key, fallback) => (lastRun && typeof lastRun[key] === "boolean" ? lastRun[key] : fallback);
  return {
    email: alerts.email,
    telegram: alerts.telegram,
    telegramLinked: Boolean(alerts.telegramChatId),
    minScore: alerts.minScore,
    reminders: alerts.reminders,
    accountEmail: await apps.getSetting(store, user, "accountEmail", null),
    emailAvailable: recorded("emailReady", gmailConfigured()),
    telegramAvailable: recorded("telegramReady", telegramConfigured()) || telegramConfigured(),
    lastAlertsAt: lastRun?.at || null,
  };
}

module.exports = { dueReminders, reminderText, WINDOW_HOURS, alertsState, botUsername, completeTelegramLink, freshCards, getAlerts, notifyAll, notifyApplyRun, notifyUser, realDeliver, rememberAccount, saveAlerts, sendTest, startTelegramLink, telegramApi, unlinkTelegramChat };
