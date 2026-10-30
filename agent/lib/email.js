"use strict";

// Morning email of new matches, sent through your own Gmail with an app
// password (free). Like Telegram, a job is emailed once: deliveries remembers it.
//
//   AGENT_EMAIL_USER          you@gmail.com (sends the email)
//   AGENT_EMAIL_APP_PASSWORD  16-letter Gmail app password (not your Gmail password)
//   AGENT_EMAIL_TO            where to send it (default: AGENT_EMAIL_USER)
//   AGENT_SITE_URL            optional link to your hosted site in the footer

const { escapeHtml, toCard } = require("./report");

function safeHref(url) {
  return /^https?:\/\//i.test(String(url || "")) ? String(url) : "#";
}

function renderEmail(cards, { siteUrl = "", date = new Date() } = {}) {
  const day = date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const rows = cards
    .map((card) => {
      const where = [card.mode, card.location].filter(Boolean).join(" · ");
      const why = (card.reasons || []).slice(0, 2).join(" · ");
      return `<tr><td style="padding:14px 0;border-bottom:1px solid #e5e7eb">
        <div style="font:600 16px/1.35 Arial,sans-serif;color:#111827">${escapeHtml(card.title)}</div>
        <div style="font:14px/1.5 Arial,sans-serif;color:#374151">${escapeHtml(card.company)} · ${escapeHtml(where)}${card.age ? ` · ${escapeHtml(card.age)}` : ""}</div>
        ${why ? `<div style="font:13px/1.5 Arial,sans-serif;color:#6b7280">${escapeHtml(why)}</div>` : ""}
        <div style="margin-top:8px"><span style="font:600 12px Arial,sans-serif;color:#065f46;background:#d1fae5;border-radius:999px;padding:3px 9px">match ${card.score}</span>
        &nbsp;<a href="${escapeHtml(safeHref(card.url))}" style="font:600 14px Arial,sans-serif;color:#1d4ed8">Apply on ${escapeHtml(card.company)} →</a></div>
      </td></tr>`;
    })
    .join("");
  const footer = siteUrl ? `<p style="font:13px Arial,sans-serif;color:#6b7280">Find more with your resume: <a href="${escapeHtml(safeHref(siteUrl))}">${escapeHtml(siteUrl)}</a></p>` : "";
  const html = `<div style="max-width:620px;margin:0 auto;padding:8px 16px">
    <h1 style="font:700 22px Arial,sans-serif;color:#111827;margin:16px 0 4px">${cards.length} new job${cards.length === 1 ? "" : "s"} for you</h1>
    <p style="font:14px Arial,sans-serif;color:#6b7280;margin:0 0 8px">${escapeHtml(day)} · fresh postings from company career pages, best match first</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>
    ${footer}
  </div>`;
  const text = cards.map((card, i) => `${i + 1}. ${card.title} · ${card.company} (${card.mode}, match ${card.score})\n   ${card.url}`).join("\n\n");
  return { subject: `${cards.length} new job match${cards.length === 1 ? "" : "es"} · ${day}`, html, text };
}

async function sendEmail(db, evaluations, profile, { log = console.log, now = Date.now() } = {}) {
  const user = process.env.AGENT_EMAIL_USER;
  const pass = process.env.AGENT_EMAIL_APP_PASSWORD;
  if (profile.email?.enabled === false) return { skipped: "disabled in profile" };
  if (!user || !pass) return { skipped: "AGENT_EMAIL_USER or AGENT_EMAIL_APP_PASSWORD not set" };

  const delivered = db.prepare("SELECT 1 FROM deliveries WHERE job_id = ? AND profile_key = ? AND channel = 'email'");
  const fresh = evaluations.filter((item) => !delivered.get(item.job.id, profile.profileKey)).slice(0, profile.email?.maxJobsPerMessage || 20);
  if (!fresh.length) return { sent: 0 };

  const message = renderEmail(fresh.map((item) => toCard(item, now)), { siteUrl: process.env.AGENT_SITE_URL || "", date: new Date(now) });
  const nodemailer = require("nodemailer");
  const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  await transport.sendMail({ from: `NextOffer <${user}>`, to: process.env.AGENT_EMAIL_TO || user, ...message });

  const insert = db.prepare("INSERT OR IGNORE INTO deliveries (job_id, profile_key, channel, delivered_at) VALUES (?, ?, 'email', ?)");
  const stamp = new Date(now).toISOString();
  for (const item of fresh) insert.run(item.job.id, profile.profileKey, stamp);
  log(`Email: sent ${fresh.length} new matches`);
  return { sent: fresh.length };
}

module.exports = { renderEmail, sendEmail };
