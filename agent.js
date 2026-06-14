"use strict";

require("dotenv").config();

const cron = require("node-cron");

const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,

  MAX_JOBS_PER_USER: 20,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: "0 9 * * *",
  MAX_JOB_AGE_DAYS: 14,
  MIN_SCORE: 10,

  DEFAULT_KEYWORDS: [
    "node",
    "node.js",
    "nodejs",
    "backend",
    "backend engineer",
    "typescript",
    "javascript",
    "api",
    "software engineer",
    "full stack",
    "fullstack",
    "express",
    "nestjs",
    "microservices",
  ],

  BLOCKLIST: [
    "wordpress",
    "shopify",
    "sales",
    "marketing",
    "ios",
    "android",
    ".net",
    "php",
    "customer support",
    "graphic designer",
    "content writer",
    "seo specialist",
    "data entry",
  ],

  REMOTE_KEYWORDS: [
    "remote",
    "worldwide",
    "anywhere",
    "distributed",
    "work from home",
    "remote-first",
    "remote friendly",
    "global",
  ],
};

function requireConfig() {
  const missing = [
    ["TELEGRAM_TOKEN", CONFIG.TELEGRAM_TOKEN],
    ["SUPABASE_URL", CONFIG.SUPABASE_URL],
    ["SUPABASE_KEY", CONFIG.SUPABASE_KEY],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }
}

function supabaseHeaders(prefer) {
  return {
    apikey: CONFIG.SUPABASE_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders(options.prefer),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${path}`);
  }

  return data;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeText(str = "", max = 300) {
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function getUserKeywords(user) {
  const explicitKeywords = normalizeList(user.keywords);
  const role = String(user.job_role || "").trim();
  const terms = [...explicitKeywords];

  if (role) {
    terms.push(role);
  }

  return terms.length ? terms : CONFIG.DEFAULT_KEYWORDS;
}

function getUserLocations(user) {
  return normalizeList(user.location);
}

function extractSalary(salaryText = "") {
  const nums = salaryText.match(/\d+/g);
  if (!nums) return null;
  return Math.max(...nums.map(Number));
}

function extractExperience(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();

  if (text.includes("entry level") || text.includes("new grad")) {
    return "Entry level";
  }

  const range = text.match(
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );

  if (range) {
    return `${range[1]}-${range[2]} years`;
  }

  const plus = text.match(/\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr)\b/);

  if (plus) {
    return `${plus[1]}+ years`;
  }

  const minimum = text.match(
    /\b(?:minimum|min|at least|over)\s+(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );

  if (minimum) {
    return `${minimum[1]}+ years`;
  }

  const exact = text.match(
    /\b(\d{1,2})\s*(?:years|year|yrs|yr)\s+(?:of\s+)?(?:experience|professional|relevant)\b/,
  );

  if (exact) {
    return `${exact[1]} years`;
  }

  return "Not listed";
}

function isRecentJob(date) {
  if (!date) return true;

  try {
    const diff = (Date.now() - new Date(date)) / (1000 * 60 * 60 * 24);
    return diff <= CONFIG.MAX_JOB_AGE_DAYS;
  } catch {
    return true;
  }
}

function makeJobFingerprint(job) {
  const title = job.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = job.company.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${title}::${company}`;
}

function matchesJobForUser(job, user) {
  const text = `${job.title} ${job.description}`.toLowerCase();
  const keywords = getUserKeywords(user).map((item) => item.toLowerCase());

  if (CONFIG.BLOCKLIST.some((blocked) => text.includes(blocked))) {
    return false;
  }

  if (!keywords.some((keyword) => text.includes(keyword))) {
    return false;
  }

  return isRecentJob(job.posted);
}

function scoreJobForUser(job, user) {
  let score = 0;
  const text = `${job.title} ${job.description}`.toLowerCase();
  const title = String(job.title || "").toLowerCase();
  const location = String(job.location || "").toLowerCase();
  const userKeywords = getUserKeywords(user).map((item) => item.toLowerCase());
  const userLocations = getUserLocations(user).map((item) => item.toLowerCase());
  const role = String(user.job_role || "").toLowerCase();

  for (const keyword of userKeywords) {
    if (title.includes(keyword)) score += 8;
    else if (text.includes(keyword)) score += 5;
  }

  if (role && title.includes(role)) score += 10;
  if (text.includes("backend")) score += 8;
  if (text.includes("node")) score += 8;
  if (text.includes("typescript")) score += 7;
  if (text.includes("javascript")) score += 5;
  if (text.includes("api")) score += 5;
  if (text.includes("microservices")) score += 4;
  if (text.includes("express")) score += 3;
  if (text.includes("nestjs")) score += 3;

  if (CONFIG.REMOTE_KEYWORDS.some((remote) => location.includes(remote))) {
    score += 10;
  }

  if (userLocations.some((preferred) => location.includes(preferred))) {
    score += 8;
  }

  if (job.salary && job.salary !== "-") {
    const salary = extractSalary(job.salary);

    if (salary) {
      if (salary >= 150000) score += 10;
      else if (salary >= 100000) score += 8;
      else if (salary >= 70000) score += 6;
      else if (salary >= 40000) score += 4;
      else score += 2;
    }
  }

  if (text.includes("startup")) score += 4;
  if (text.includes("saas")) score += 3;
  if (text.includes("ai")) score += 2;

  if (job.posted) {
    try {
      const days = (Date.now() - new Date(job.posted)) / (1000 * 60 * 60 * 24);
      if (days <= 1) score += 8;
      else if (days <= 3) score += 5;
      else if (days <= 7) score += 2;
    } catch (_) {}
  }

  if (text.includes("senior architect")) score -= 5;
  if (text.includes("principal")) score -= 5;
  if (text.includes("vp of engineering")) score -= 8;

  return score;
}

async function fetchRemotive() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://remotive.com/api/remote-jobs?category=software-dev",
    );
    const data = await res.json();

    for (const j of data.jobs || []) {
      jobs.push({
        id: `remotive-${j.id}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.candidate_required_location || "Remote"),
        salary: safeText(j.salary),
        url: j.url,
        source: "Remotive",
        description: safeText(j.description, 500),
        posted: j.publication_date?.slice(0, 10),
      });
    }

    console.log(`Remotive: ${jobs.length}`);
  } catch (err) {
    console.error("Remotive failed:", err.message);
  }

  return jobs;
}

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");
    const data = await res.json();

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];
      if (j.salary_min) salary.push(`$${j.salary_min}`);
      if (j.salary_max) salary.push(`$${j.salary_max}`);

      let posted = "";
      try {
        if (j.date) posted = new Date(j.date * 1000).toISOString().slice(0, 10);
      } catch (_) {}

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted,
      });
    }

    console.log(`RemoteOK: ${jobs.length}`);
  } catch (err) {
    console.error("RemoteOK failed:", err.message);
  }

  return jobs;
}

async function fetchArbeitnow() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://www.arbeitnow.com/api/job-board-api",
    );
    const data = await res.json();

    for (const j of data.data || []) {
      jobs.push({
        id: `arbeit-${j.slug}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.location || "Remote"),
        salary: "",
        url: j.url,
        source: "Arbeitnow",
        description: safeText(j.description, 500),
        posted: j.created_at
          ? new Date(j.created_at * 1000).toISOString().slice(0, 10)
          : "",
      });
    }

    console.log(`Arbeitnow: ${jobs.length}`);
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

async function fetchHimalayas() {
  const jobs = [];
  const queries = ["nodejs", "backend", "typescript"];

  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(query)}`,
      );
      const data = await res.json();

      for (const j of data.jobs || []) {
        jobs.push({
          id: `himalayas-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "Himalayas",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas ${query} failed:`, err.message);
    }
  }

  console.log(`Himalayas: ${jobs.length}`);
  return jobs;
}

async function fetchAllJobs() {
  const results = await Promise.allSettled([
    fetchRemotive(),
    fetchRemoteOK(),
    fetchArbeitnow(),
    fetchHimalayas(),
  ]);

  return results
    .filter((result) => result.status === "fulfilled")
    .flatMap((result) => result.value);
}

function dedupeJobs(jobs) {
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const unique = [];

  for (const job of jobs) {
    if (!job.url || seenUrls.has(job.url)) continue;

    const fingerprint = makeJobFingerprint(job);
    if (seenFingerprints.has(fingerprint)) continue;

    seenUrls.add(job.url);
    seenFingerprints.add(fingerprint);
    unique.push(job);
  }

  return unique;
}

async function getActiveUsers() {
  return supabaseRequest(
    "users?active=is.true&telegram_chat_id=not.is.null&select=id,name,email,telegram_chat_id,keywords,job_role,location",
  );
}

async function getSentJobIds(userId) {
  const rows = await supabaseRequest(
    `sent_jobs?user_id=eq.${encodeURIComponent(userId)}&select=job_id`,
  );

  return new Set(rows.map((row) => row.job_id));
}

async function markJobSent(userId, jobId) {
  try {
    await supabaseRequest("sent_jobs", {
      method: "POST",
      prefer: "return=minimal",
      body: JSON.stringify({
        user_id: userId,
        job_id: jobId,
      }),
    });
  } catch (err) {
    console.error(`Could not save sent job ${jobId}:`, err.message);
  }
}

async function sendTelegram(chatId, message) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;

  await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
}

async function sendJob(user, job, score) {
  const salary = job.salary && job.salary !== "-" ? job.salary : "Not listed";
  const experience = extractExperience(job);
  const posted = job.posted || "Not listed";
  const message = `<b>${escapeHtml(job.title)}</b>

Company: ${escapeHtml(job.company)}
Location: ${escapeHtml(job.location)}
Salary: ${escapeHtml(salary)}
Experience: ${escapeHtml(experience)}
Posted: ${escapeHtml(posted)}
Score: ${score}
Source: ${escapeHtml(job.source)}

<a href="${escapeHtml(job.url)}">Apply Now</a>`;

  await sendTelegram(user.telegram_chat_id, message);
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function runForUser(user, jobs) {
  const sentJobs = await getSentJobIds(user.id);

  const scored = dedupeJobs(jobs)
    .filter((job) => matchesJobForUser(job, user))
    .map((job) => ({ job, score: scoreJobForUser(job, user) }))
    .filter((item) => item.score >= CONFIG.MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  const fresh = scored.filter((item) => !sentJobs.has(item.job.id));
  const finalJobs = fresh.slice(0, CONFIG.MAX_JOBS_PER_USER);
  let sentCount = 0;

  console.log(
    `${user.email || user.id}: ${scored.length} quality, ${fresh.length} fresh`,
  );

  for (const item of finalJobs) {
    try {
      await sendJob(user, item.job, item.score);
      await markJobSent(user.id, item.job.id);
      sentCount++;
      await sleep(1200);
    } catch (err) {
      console.error(`Send failed for ${user.email || user.id}:`, err.message);
    }
  }

  const summary =
    sentCount > 0
      ? `<b>Next Offer complete</b>\nSent ${sentCount} curated jobs today.`
      : `<b>Next Offer complete</b>\nNo fresh matching jobs today.\n\nQuality matches: ${scored.length}\nFresh matches: ${fresh.length}`;

  await sendTelegram(user.telegram_chat_id, summary);

  return sentCount;
}

async function run() {
  console.log("\nNext Offer multi-user run started\n");
  requireConfig();

  const users = await getActiveUsers();
  console.log(`Active users: ${users.length}`);

  if (!users.length) {
    console.log("No active users with Telegram chat IDs.");
    return;
  }

  const allJobs = await fetchAllJobs();
  console.log(`Raw jobs: ${allJobs.length}`);

  let totalSent = 0;

  for (const user of users) {
    totalSent += await runForUser(user, allJobs);
  }

  console.log(`\nComplete. Sent ${totalSent} jobs across ${users.length} users.\n`);
}

async function start() {
  await run();

  if (process.env.GITHUB_ACTIONS === "true" || process.env.RUN_ONCE === "true") {
    console.log("Run-once mode complete.");
    return;
  }

  cron.schedule(
    CONFIG.CRON_SCHEDULE,
    async () => {
      try {
        await run();
      } catch (err) {
        console.error("Scheduled run failed:", err.message);
      }
    },
    {
      timezone: "Asia/Kolkata",
    },
  );

  console.log(`Cron running: ${CONFIG.CRON_SCHEDULE} Asia/Kolkata`);
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
