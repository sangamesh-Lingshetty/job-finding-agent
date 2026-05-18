/**
 * ============================================================
 *  NEXT OFFER — CURATED OPPORTUNITY ENGINE v3
 * ============================================================
 *
 *  FEATURES
 *
 *  ✅ 4 job APIs
 *  ✅ smart keyword filtering
 *  ✅ relaxed remote filtering
 *  ✅ location scoring
 *  ✅ salary scoring
 *  ✅ quality ranking engine
 *  ✅ duplicate prevention
 *  ✅ old-job filtering
 *  ✅ Telegram delivery
 *  ✅ daily cron automation
 *  ✅ production-ready structure
 *
 * ============================================================
 *
 *  INSTALL
 *
 *  npm init -y
 *  npm install dotenv node-fetch node-cron
 *
 * ============================================================
 *
 *  .env
 *
 *  TELEGRAM_TOKEN=YOUR_TOKEN
 *  TELEGRAM_CHAT_ID=YOUR_CHAT_ID
 *
 * ============================================================
 *
 *  RUN
 *
 *  node agent.js
 *
 * ============================================================
 */

"use strict";

require("dotenv").config();

const cron = require("node-cron");
const fs = require("fs");
const path = require("path");

const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

// ============================================================
// CONFIG
// ============================================================

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,

  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,

  MAX_JOBS_PER_RUN: 20,

  FETCH_TIMEOUT: 12000,

  CRON_SCHEDULE: "0 9 * * *",

  MAX_JOB_AGE_DAYS: 14,

  MIN_SCORE: 10,

  SENT_FILE: path.join(__dirname, "sent-jobs.json"),

  // ==========================================================
  // STRONG KEYWORDS
  // ==========================================================

  KEYWORDS: [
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

  // ==========================================================
  // BLOCK BAD JOBS
  // ==========================================================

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

  // ==========================================================
  // REMOTE DETECTION
  // ==========================================================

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

  // ==========================================================
  // LOCATION BOOST
  // ==========================================================

  PREFERRED_LOCATIONS: [
    "india",

    "bangalore",
    "bengaluru",

    "hyderabad",

    "pune",

    "remote",

    "asia",
  ],
};

// ============================================================
// STORAGE
// ============================================================

function loadSentJobs() {
  try {
    if (fs.existsSync(CONFIG.SENT_FILE)) {
      return new Set(JSON.parse(fs.readFileSync(CONFIG.SENT_FILE, "utf8")));
    }
  } catch (_) {}

  return new Set();
}

function saveSentJobs(set) {
  const arr = [...set].slice(-3000);

  fs.writeFileSync(CONFIG.SENT_FILE, JSON.stringify(arr, null, 2));
}

// ============================================================
// HELPERS
// ============================================================

function safeText(str = "", max = 300) {
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();

  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,

      signal: controller.signal,

      headers: {
        "User-Agent": "NextOfferBot/3.0",

        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractSalary(salaryText = "") {
  const nums = salaryText.match(/\d+/g);

  if (!nums) return null;

  return Math.max(...nums.map(Number));
}

function isRecentJob(date) {
  if (!date) return true;

  try {
    const posted = new Date(date);

    const now = new Date();

    const diff = (now - posted) / (1000 * 60 * 60 * 24);

    return diff <= CONFIG.MAX_JOB_AGE_DAYS;
  } catch {
    return true;
  }
}

// ============================================================
// FILTER ENGINE
// ============================================================

function matchesJob(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();

  // BLOCKLIST

  const blocked = CONFIG.BLOCKLIST.some((b) => text.includes(b));

  if (blocked) return false;

  // KEYWORDS

  const keywordMatch = CONFIG.KEYWORDS.some((k) => text.includes(k));

  if (!keywordMatch) return false;

  // OLD JOBS

  if (!isRecentJob(job.posted)) {
    return false;
  }

  return true;
}

// ============================================================
// SCORING ENGINE
// ============================================================

function scoreJob(job) {
  let score = 0;

  const text = `${job.title} ${job.description}`.toLowerCase();

  const location = (job.location || "").toLowerCase();

  // ==========================================================
  // TITLE POWER
  // ==========================================================

  if (text.includes("backend")) {
    score += 8;
  }

  if (text.includes("node")) {
    score += 8;
  }

  if (text.includes("typescript")) {
    score += 7;
  }

  if (text.includes("javascript")) {
    score += 5;
  }

  if (text.includes("api")) {
    score += 5;
  }

  if (text.includes("microservices")) {
    score += 4;
  }

  if (text.includes("express")) {
    score += 3;
  }

  if (text.includes("nestjs")) {
    score += 3;
  }

  // ==========================================================
  // REMOTE BOOST
  // ==========================================================

  const isRemote = CONFIG.REMOTE_KEYWORDS.some((r) => location.includes(r));

  if (isRemote) {
    score += 10;
  }

  // ==========================================================
  // LOCATION BOOST
  // ==========================================================

  const preferred = CONFIG.PREFERRED_LOCATIONS.some((l) =>
    location.includes(l),
  );

  if (preferred) {
    score += 5;
  }

  // ==========================================================
  // SALARY BOOST
  // ==========================================================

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

  // ==========================================================
  // STARTUP BOOST
  // ==========================================================

  if (text.includes("startup")) {
    score += 4;
  }

  if (text.includes("saas")) {
    score += 3;
  }

  if (text.includes("ai")) {
    score += 2;
  }

  // ==========================================================
  // PENALTIES
  // ==========================================================

  if (text.includes("senior architect")) {
    score -= 5;
  }

  if (text.includes("principal")) {
    score -= 5;
  }

  return score;
}

// ============================================================
// SOURCE 1 — REMOTIVE
// ============================================================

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

    console.log(`✅ Remotive: ${jobs.length}`);
  } catch (err) {
    console.error("❌ Remotive:", err.message);
  }

  return jobs;
}

// ============================================================
// SOURCE 2 — REMOTEOK
// ============================================================

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");

    const data = await res.json();

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];

      if (j.salary_min) {
        salary.push(`$${j.salary_min}`);
      }

      if (j.salary_max) {
        salary.push(`$${j.salary_max}`);
      }

      let posted = "";

      try {
        if (j.date) {
          posted = new Date(j.date * 1000).toISOString().slice(0, 10);
        }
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

    console.log(`✅ RemoteOK: ${jobs.length}`);
  } catch (err) {
    console.error("❌ RemoteOK:", err.message);
  }

  return jobs;
}

// ============================================================
// SOURCE 3 — ARBEITNOW
// ============================================================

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

    console.log(`✅ Arbeitnow: ${jobs.length}`);
  } catch (err) {
    console.error("❌ Arbeitnow:", err.message);
  }

  return jobs;
}

// ============================================================
// SOURCE 4 — HIMALAYAS
// ============================================================

async function fetchHimalayas() {
  const jobs = [];

  const queries = ["nodejs", "backend", "typescript"];

  for (const q of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${q}`,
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
      console.error(`❌ Himalayas ${q}:`, err.message);
    }
  }

  console.log(`✅ Himalayas: ${jobs.length}`);

  return jobs;
}

// ============================================================
// TELEGRAM
// ============================================================

async function sendTelegram(message) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;

  await fetchWithTimeout(url, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
    },

    body: JSON.stringify({
      chat_id: CONFIG.TELEGRAM_CHAT_ID,

      text: message,

      parse_mode: "HTML",

      disable_web_page_preview: true,
    }),
  });
}

async function sendJob(job, score) {
  const salary = job.salary ? `\n💰 ${job.salary}` : "";

  const posted = job.posted ? `\n📅 ${job.posted}` : "";

  const msg = `🚀 <b>${job.title}</b>

🏢 ${job.company}

📍 ${job.location}${salary}${posted}

⭐ Score: ${score}

🌐 ${job.source}

🔗 <a href="${job.url}">Apply Now</a>`;

  await sendTelegram(msg);
}

// ============================================================
// MAIN ENGINE
// ============================================================

async function run() {
  console.log("\n🚀 NEXT OFFER RUNNING\n");

  // ==========================================================
  // FETCH
  // ==========================================================

  const results = await Promise.all([
    fetchRemotive(),

    fetchRemoteOK(),

    fetchArbeitnow(),

    fetchHimalayas(),
  ]);

  const allJobs = results.flat();

  console.log(`📦 Raw Jobs: ${allJobs.length}`);

  // ==========================================================
  // FILTER
  // ==========================================================

  const filtered = allJobs.filter(matchesJob);

  console.log(`🎯 Filtered: ${filtered.length}`);

  // ==========================================================
  // DEDUPE
  // ==========================================================

  const urls = new Set();

  const unique = filtered.filter((job) => {
    if (!job.url || urls.has(job.url)) {
      return false;
    }

    urls.add(job.url);

    return true;
  });

  console.log(`🧹 Unique: ${unique.length}`);

  // ==========================================================
  // SCORING
  // ==========================================================

  const scored = unique.map((job) => ({
    job,

    score: scoreJob(job),
  }));

  // ==========================================================
  // REMOVE LOW QUALITY
  // ==========================================================

  const quality = scored.filter((x) => x.score >= CONFIG.MIN_SCORE);

  // ==========================================================
  // SORT BEST FIRST
  // ==========================================================

  quality.sort((a, b) => b.score - a.score);

  // ==========================================================
  // REMOVE SENT
  // ==========================================================

  const sentJobs = loadSentJobs();

  const fresh = quality.filter((x) => !sentJobs.has(x.job.id));

  console.log(`🆕 Fresh: ${fresh.length}`);

  // ==========================================================
  // LIMIT
  // ==========================================================

  const finalJobs = fresh.slice(0, CONFIG.MAX_JOBS_PER_RUN);

  // ==========================================================
  // SEND
  // ==========================================================

  let sentCount = 0;

  for (const item of finalJobs) {
    try {
      await sendJob(item.job, item.score);

      sentJobs.add(item.job.id);

      sentCount++;

      console.log(`✅ ${item.job.title}`);

      await sleep(1200);
    } catch (err) {
      console.error(err.message);
    }
  }

  // ==========================================================
  // SAVE
  // ==========================================================

  saveSentJobs(sentJobs);

  // ==========================================================
  // SUMMARY
  // ==========================================================

  await sendTelegram(
    `✅ <b>Curated Jobs Complete</b>

📦 Raw Jobs: ${allJobs.length}

🎯 Filtered: ${filtered.length}

⭐ Quality Jobs: ${quality.length}

🆕 Sent Today: ${sentCount}`,
  );

  console.log("\n✅ COMPLETE\n");
}

// ============================================================
// START
// ============================================================

async function start() {
  console.log("\n🤖 NEXT OFFER ENGINE STARTED\n");

  await run();

  cron.schedule(CONFIG.CRON_SCHEDULE, async () => {
    console.log("\n⏰ DAILY RUN\n");

    await run();
  });

  console.log("✅ Cron Running");
}

start();
