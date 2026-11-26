"use strict";

// Morning email of new matches, sent through your own Gmail with an app
// password (free). Like Telegram, a job is emailed once: deliveries remembers it.
//
//   AGENT_EMAIL_USER          you@gmail.com (sends the email)
//   AGENT_EMAIL_APP_PASSWORD  16-letter Gmail app password (not your Gmail password)
//   AGENT_EMAIL_TO            where to send it (default: AGENT_EMAIL_USER)
//   AGENT_SITE_URL            optional link to your hosted site in the footer

const { alertable, eligibilityLabel, escapeHtml, toCard } = require("./report");
const { FEED_LABELS } = require("./feeds");

// The button says where it goes: the employer, or the feed that listed the job (their terms).
const applyLabel = (card) => (FEED_LABELS[card.ats] ? `Apply via ${FEED_LABELS[card.ats]} →` : `Apply on ${card.company} →`);
// One line on why it fits, one on what to brush up: the two things worth reading in a list.
const whyLine = (card) => (card.reasons || []).filter((reason) => !/^Skills:/.test(reason)).slice(0, 2).join(" · ");
const skillsLine = (card) => [
  (card.skillsHave || []).length ? `You have: ${card.skillsHave.slice(0, 5).join(", ")}` : "",
  (card.skillsMissing || []).length ? `Also asks for: ${card.skillsMissing.slice(0, 4).join(", ")}` : "",
].filter(Boolean).join(" · ");

function safeHref(url) {
  return /^https?:\/\//i.test(String(url || "")) ? String(url) : "#";
}

function renderEmail(cards, { siteUrl = "", date = new Date() } = {}) {
  const day = date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const rows = cards
    .map((card) => {
      const where = [card.mode, eligibilityLabel(card), card.location].filter(Boolean).join(" · ");
      const why = whyLine(card);
      const skills = skillsLine(card);
      return `<tr><td style="padding:14px 0;border-bottom:1px solid #e5e7eb">
        <div style="font:600 16px/1.35 Arial,sans-serif;color:#111827">${escapeHtml(card.title)}</div>
        <div style="font:14px/1.5 Arial,sans-serif;color:#374151">${escapeHtml(card.company)} · ${escapeHtml(where)}${card.age ? ` · ${escapeHtml(card.age)}` : ""}</div>
        ${why ? `<div style="font:13px/1.5 Arial,sans-serif;color:#6b7280">${escapeHtml(why)}</div>` : ""}
        ${skills ? `<div style="font:13px/1.5 Arial,sans-serif;color:#6b7280">${escapeHtml(skills)}</div>` : ""}
        <div style="margin-top:8px"><span style="font:600 12px Arial,sans-serif;color:#065f46;background:#d1fae5;border-radius:999px;padding:3px 9px">match ${card.score}</span>
        &nbsp;<a href="${escapeHtml(safeHref(card.url))}" style="font:600 14px Arial,sans-serif;color:#1d4ed8">${escapeHtml(applyLabel(card))}</a></div>
      </td></tr>`;
    })
    .join("");
  const footer = siteUrl ? `<p style="font:13px Arial,sans-serif;color:#6b7280">Find more with your resume: <a href="${escapeHtml(safeHref(siteUrl))}">${escapeHtml(siteUrl)}</a></p>` : "";
  const html = `<div style="max-width:620px;margin:0 auto;padding:8px 16px">
    <h1 style="font:700 22px Arial,sans-serif;color:#111827;margin:16px 0 4px">Your ${cards.length === 1 ? "best new match" : `best ${cards.length} new matches`} today</h1>
    <p style="font:14px Arial,sans-serif;color:#6b7280;margin:0 0 8px">${escapeHtml(day)} · new in the last two days, best match first, each sent once</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>
    ${footer}
  </div>`;
  const text = cards.map((card, i) => [`${i + 1}. ${card.title} · ${card.company} (${card.mode}, match ${card.score})`, whyLine(card), skillsLine(card), card.url].filter(Boolean).join("\n   ")).join("\n\n");
  return { subject: `${cards.length === 1 ? "Your best new job match" : `Your best ${cards.length} new job matches`} · ${day}`, html, text };
}

async function sendEmail(db, evaluations, profile, { log = console.log, now = Date.now() } = {}) {
  const user = String(process.env.AGENT_EMAIL_USER || "").trim();
  // Google shows app passwords in groups of four; the login wants them without spaces.
  const pass = String(process.env.AGENT_EMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (profile.email?.enabled === false) return { skipped: "disabled in profile" };
  if (!user || !pass) return { skipped: "AGENT_EMAIL_USER or AGENT_EMAIL_APP_PASSWORD not set" };

  const fresh = alertable(db, evaluations, profile, "email", profile.email?.maxJobsPerMessage || 20, now);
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

module.exports = { renderEmail, sendEmail, skillsLine, whyLine };
