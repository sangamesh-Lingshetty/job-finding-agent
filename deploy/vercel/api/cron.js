"use strict";

// Starts the daily run on time. GitHub's own schedule often fires hours late
// (it is best-effort and busiest on the hour), so Vercel's cron calls this
// once a day and it asks GitHub to run daily.yml right away.
//
//   CRON_SECRET                          any long random string (Vercel sends it back)
//   GITHUB_DISPATCH_TOKEN, GITHUB_REPOSITORY   same ones Apply now uses

const crypto = require("node:crypto");

function authorised(header) {
  const want = `Bearer ${process.env.CRON_SECRET || ""}`;
  const a = Buffer.from(String(header || ""));
  const b = Buffer.from(want);
  return Boolean(process.env.CRON_SECRET) && a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async function cron(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const reply = (status, text) => {
    res.statusCode = status;
    res.end(text);
  };
  if (!authorised(req.headers.authorization)) return reply(403, "Forbidden");
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) return reply(503, "GITHUB_DISPATCH_TOKEN and GITHUB_REPOSITORY are not set");
  try {
    const result = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/daily.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || "main", inputs: { notify: "true", deploy: "true" } }),
    });
    if (result.status !== 204) return reply(502, `GitHub refused (${result.status}). Check the token's Actions permission.`);
    return reply(200, "Daily run started");
  } catch (error) {
    console.error(error);
    return reply(502, "Could not reach GitHub");
  }
};
