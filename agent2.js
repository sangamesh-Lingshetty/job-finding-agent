"use strict";

/**
 * ============================================================
 *  NEXT OFFER — CURATED OPPORTUNITY ENGINE v4
 * ============================================================
 *
 *  SOURCES (9 total, all free, no API keys)
 *
 *  ✅ Remotive         — remote dev jobs
 *  ✅ RemoteOK         — remote jobs
 *  ✅ Arbeitnow        — international jobs
 *  ✅ Himalayas        — remote jobs with salary
 *  ✅ Jobicy           — remote jobs JSON API      [NEW]
 *  ✅ Greenhouse       — real company ATS jobs     [NEW]
 *  ✅ Ashby            — YC/startup ATS jobs       [NEW]
 *  ✅ We Work Remotely — RSS feed                  [NEW]
 *  ✅ Wellfound        — startup jobs RSS          [NEW]
 *
 *  FEATURES
 *
 *  ✅ Smart deduplication (URL + title+company hash)
 *  ✅ Keyword + blocklist filtering
 *  ✅ Age filtering (14 days)
 *  ✅ Scoring engine (tech + remote + location + salary)
 *  ✅ Telegram delivery with daily cron
 *  ✅ Sent-jobs memory (no repeats)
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

require("dotenv").config();

const cron = require("node-cron");
const fs = require("fs");
const path = require("path");
const xml2js = require("xml2js"); // npm install xml2js

// Sanitize RSS XML before parsing — many feeds have raw & in URLs/text
// which is invalid XML but valid HTML. We fix it before handing to the parser.
function sanitizeXml(xml) {
  return xml.replace(
    /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-fA-F]+;)/g,
    "&amp;",
  );
}

async function parseXml(xml) {
  return xml2js.parseStringPromise(sanitizeXml(xml), {
    explicitArray: false,
    strict: false, // case-insensitive tag names
  });
}

const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

// ============================================================
// CONFIG
// ============================================================

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,

  MAX_JOBS_PER_RUN: 20,
  FETCH_TIMEOUT: 30000,
  // 9:00 PM IST = 15:30 UTC (IST is UTC+5:30)
  CRON_SCHEDULE: "30 15 * * *",
  MAX_JOB_AGE_DAYS: 14,
  MIN_SCORE: 10,

  SENT_FILE: path.join(__dirname, "sent-jobs.json"),

  // ----------------------------------------------------------
  // Greenhouse: add company board tokens you want to watch.
  // Find them at: https://boards.greenhouse.io/COMPANY
  // These are all public, no auth needed.
  // ----------------------------------------------------------
  GREENHOUSE_BOARDS: [
    "stripe",
    "notion",
    "linear",
    "figma",
    "vercel",
    "planetscale",
    "supabase",
    "Railway",
    "render",
    "loom",
    "mercury",
    "ramp",
  ],

  // ----------------------------------------------------------
  // Ashby: add company slugs from https://jobs.ashbyhq.com/SLUG
  // All public, no auth needed.
  // ----------------------------------------------------------
  ASHBY_BOARDS: [
    "posthog",
    "resend",
    "dub",
    "mintlify",
    "cal.com",
    "trigger.dev",
    "airbyte",
    "clerk",
  ],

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
    "rest api",
    "graphql",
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
    "c++",
    "golang",
    "rust",
    "ruby on rails",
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
    "wfh",
  ],

  PREFERRED_LOCATIONS: [
    "india",
    "bangalore",
    "bengaluru",
    "hyderabad",
    "pune",
    "remote",
    "asia",
    "apac",
    "worldwide",
    "anywhere",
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
  const arr = [...set].slice(-5000);
  fs.writeFileSync(CONFIG.SENT_FILE, JSON.stringify(arr, null, 2));
}

// ============================================================
// HELPERS
// ============================================================

function safeText(str = "", max = 400) {
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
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
        "User-Agent": "NextOfferBot/4.0 (job aggregator, contact via telegram)",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

// Retry up to 2 times on network errors / timeouts
async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (err) {
      if (i === retries) throw err;
      console.log(`  ↻ Retry ${i + 1} for ${url.slice(0, 60)}...`);
      await sleep(2000 * (i + 1)); // 2s, then 4s
    }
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
    const diff = (Date.now() - posted) / (1000 * 60 * 60 * 24);
    return diff <= CONFIG.MAX_JOB_AGE_DAYS;
  } catch {
    return true;
  }
}

// ============================================================
// SMART DEDUPLICATION
// Catches same job reposted with different IDs across sources
// ============================================================

function makeJobFingerprint(job) {
  const title = job.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = job.company.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${title}::${company}`;
}

// ============================================================
// FILTER ENGINE
// ============================================================

function matchesJob(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();

  if (CONFIG.BLOCKLIST.some((b) => text.includes(b))) return false;
  if (!CONFIG.KEYWORDS.some((k) => text.includes(k))) return false;
  if (!isRecentJob(job.posted)) return false;

  return true;
}

// ============================================================
// SCORING ENGINE
// ============================================================

function scoreJob(job) {
  let score = 0;
  const text = `${job.title} ${job.description}`.toLowerCase();
  const location = (job.location || "").toLowerCase();

  // Tech keywords
  if (text.includes("backend")) score += 8;
  if (text.includes("node")) score += 8;
  if (text.includes("typescript")) score += 7;
  if (text.includes("javascript")) score += 5;
  if (text.includes("api")) score += 5;
  if (text.includes("microservices")) score += 4;
  if (text.includes("express")) score += 3;
  if (text.includes("nestjs")) score += 4;
  if (text.includes("graphql")) score += 3;
  if (text.includes("rest")) score += 2;

  // Remote boost
  if (CONFIG.REMOTE_KEYWORDS.some((r) => location.includes(r))) score += 10;

  // Location boost (India-friendly)
  if (CONFIG.PREFERRED_LOCATIONS.some((l) => location.includes(l))) score += 5;

  // Salary boost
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

  // Startup / product boost
  if (text.includes("startup")) score += 4;
  if (text.includes("saas")) score += 3;
  if (text.includes("ai")) score += 2;
  if (text.includes("product")) score += 2;

  // Recency boost — newer = higher score
  if (job.posted) {
    try {
      const days = (Date.now() - new Date(job.posted)) / (1000 * 60 * 60 * 24);
      if (days <= 1) score += 8;
      else if (days <= 3) score += 5;
      else if (days <= 7) score += 2;
    } catch (_) {}
  }

  // Penalties — too senior
  if (text.includes("senior architect")) score -= 5;
  if (text.includes("principal")) score -= 5;
  if (text.includes("vp of engineering")) score -= 8;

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
    const res = await fetchWithRetry("https://remoteok.com/api");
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
    const res = await fetchWithRetry(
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
      const res = await fetchWithRetry(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(q)}&limit=20`,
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
      await sleep(1000);
    } catch (err) {
      console.error(`❌ Himalayas [${q}]:`, err.message);
    }
  }
  console.log(`✅ Himalayas: ${jobs.length}`);
  return jobs;
}

// ============================================================
// SOURCE 5 — JOBICY  [NEW]
// Free JSON API, no key. Docs: jobicy.com/jobs-rss-feed
// ============================================================

async function fetchJobicy() {
  const jobs = [];
  const searches = [
    { tag: "nodejs", count: 20 },
    { tag: "typescript", count: 20 },
    { tag: "backend", count: 20 },
  ];

  for (const s of searches) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=${s.count}&tag=${s.tag}`;
      const res = await fetchWithRetry(url);
      const data = await res.json();
      for (const j of data.jobs || []) {
        const salary =
          j.annualSalaryMin && j.annualSalaryMax
            ? `${j.salaryCurrency || "$"}${j.annualSalaryMin} - ${j.annualSalaryMax}`
            : "";
        jobs.push({
          id: `jobicy-${j.id}`,
          title: safeText(j.jobTitle),
          company: safeText(j.companyName),
          location: safeText(j.jobGeo || "Remote"),
          salary,
          url: j.url,
          source: "Jobicy",
          description: safeText(j.jobDescription, 500),
          posted: j.pubDate ? j.pubDate.slice(0, 10) : "",
        });
      }
      await sleep(1000);
    } catch (err) {
      console.error(`❌ Jobicy [${s.tag}]:`, err.message);
    }
  }
  console.log(`✅ Jobicy: ${jobs.length}`);
  return jobs;
}

// ============================================================
// SOURCE 6 — GREENHOUSE ATS  [NEW]
// Real companies post directly here. No auth needed.
// Docs: developers.greenhouse.io/job-board.html
// ============================================================

async function fetchGreenhouse() {
  const jobs = [];

  for (const board of CONFIG.GREENHOUSE_BOARDS) {
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) continue;
      const data = await res.json();

      for (const j of data.jobs || []) {
        const location =
          j.location?.name ||
          j.offices?.map((o) => o.name).join(", ") ||
          "Remote";

        jobs.push({
          id: `greenhouse-${j.id}`,
          title: safeText(j.title),
          company: board.charAt(0).toUpperCase() + board.slice(1),
          location: safeText(location),
          salary: "",
          url: j.absolute_url,
          source: "Greenhouse",
          description: safeText(j.content, 500),
          posted: j.updated_at ? j.updated_at.slice(0, 10) : "",
        });
      }
      await sleep(300);
    } catch (err) {
      // Silently skip boards that don't exist or are rate limited
    }
  }
  console.log(`✅ Greenhouse: ${jobs.length}`);
  return jobs;
}

// ============================================================
// SOURCE 7 — ASHBY ATS  [NEW]
// YC-backed startups and modern companies. No auth needed.
// Find companies at: jobs.ashbyhq.com
// ============================================================

async function fetchAshby() {
  const jobs = [];

  for (const slug of CONFIG.ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) continue;
      const data = await res.json();

      for (const j of data.jobs || []) {
        const comp = j.compensation;
        const salary =
          comp?.min && comp?.max
            ? `${comp.currency || "$"}${comp.min} - ${comp.max}`
            : "";

        jobs.push({
          id: `ashby-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName || slug),
          location: safeText(j.isRemote ? "Remote" : j.location || "Remote"),
          salary,
          url: j.jobUrl,
          source: "Ashby",
          description: safeText(j.descriptionPlain || j.description, 500),
          posted: j.publishedAt ? j.publishedAt.slice(0, 10) : "",
        });
      }
      await sleep(300);
    } catch (err) {
      // Silently skip missing boards
    }
  }
  console.log(`✅ Ashby: ${jobs.length}`);
  return jobs;
}

// ============================================================
// SOURCE 8 — WE WORK REMOTELY (RSS)  [NEW]
// One of the oldest, highest quality remote job boards.
// RSS feed is public and free.
// ============================================================

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await res.text();
      const parsed = await parseXml(xml);

      // xml2js with strict:false upcases tag names — handle both cases
      const channel =
        parsed?.rss?.channel || parsed?.RSS?.CHANNEL || parsed?.rss?.CHANNEL;
      const items = channel?.item || channel?.ITEM;
      if (!items) continue;

      const list = Array.isArray(items) ? items : [items];

      for (const item of list) {
        // CDATA fields come as objects with _ property, or plain strings
        const raw = (v) => (v?._?.trim?.() || v || "").toString().trim();

        const title = safeText(raw(item.title || item.TITLE || ""));
        const link = raw(item.link || item.LINK || item.guid || "");
        const desc = safeText(
          raw(item.description || item.DESCRIPTION || ""),
          500,
        );
        const pubDate = raw(item.pubDate || item.PUBDATE || "");

        // WWR title format: "Company Name: Job Title at Company"
        const colonIdx = title.indexOf(": ");
        const company = colonIdx > -1 ? title.slice(0, colonIdx) : "Unknown";
        const jobTitle = colonIdx > -1 ? title.slice(colonIdx + 2) : title;

        if (!link) continue;

        jobs.push({
          id: `wwr-${Buffer.from(link).toString("base64").slice(0, 24)}`,
          title: jobTitle,
          company,
          location: "Remote",
          salary: "",
          url: link,
          source: "WeWorkRemotely",
          description: desc,
          posted: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
        });
      }
      await sleep(500);
    } catch (err) {
      console.error("❌ WWR:", err.message);
    }
  }
  console.log(`✅ WeWorkRemotely: ${jobs.length}`);
  return jobs;
}

// ============================================================
// SOURCE 9 — WELLFOUND / ANGELLIST (RSS)  [NEW]
// Best startup job board. RSS is free.
// ============================================================

// ============================================================
// SOURCE 9 — JOBSCOLLIDER  (replaces Wellfound — CF blocked)
// Free JSON API, no key. Great startup + remote coverage.
// ============================================================

async function fetchJobsCollider() {
  const jobs = [];
  const queries = ["nodejs", "typescript", "backend"];

  for (const q of queries) {
    try {
      const url = `https://jobscollider.com/api/jobs?search=${encodeURIComponent(q)}&remote=true&page=1`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await res.json();

      for (const j of data.jobs || data.data || []) {
        jobs.push({
          id: `jobscollider-${j.id || j.slug}`,
          title: safeText(j.title || j.job_title || ""),
          company: safeText(j.company?.name || j.company_name || ""),
          location: safeText(j.location || "Remote"),
          salary: j.salary_range ? safeText(j.salary_range) : "",
          url: j.url || j.job_url || `https://jobscollider.com/jobs/${j.slug}`,
          source: "JobsCollider",
          description: safeText(j.description || j.job_description || "", 500),
          posted: j.published_at
            ? new Date(j.published_at).toISOString().slice(0, 10)
            : "",
        });
      }
      await sleep(1000);
    } catch (err) {
      console.error(`❌ JobsCollider [${q}]:`, err.message);
    }
  }
  console.log(`✅ JobsCollider: ${jobs.length}`);
  return jobs;
}

// ============================================================
// TELEGRAM
// ============================================================

async function sendTelegram(message) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;
  await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
⭐ Score: ${score} | 🌐 ${job.source}

🔗 <a href="${job.url}">Apply Now</a>`;

  await sendTelegram(msg);
}

// ============================================================
// MAIN ENGINE
// ============================================================

async function run() {
  console.log("\n🚀 NEXT OFFER v4 RUNNING\n");

  // ----------------------------------------------------------
  // FETCH all 9 sources in parallel
  // Promise.allSettled means one broken source never crashes the whole run
  // ----------------------------------------------------------
  const results = await Promise.allSettled([
    fetchRemotive(),
    fetchRemoteOK(),
    fetchArbeitnow(),
    fetchHimalayas(),
    fetchJobicy(),
    fetchGreenhouse(),
    fetchAshby(),
    fetchWeWorkRemotely(),
    fetchJobsCollider(),
  ]);

  const allJobs = results
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value);
  console.log(`\n📦 Raw Jobs: ${allJobs.length}`);

  // ----------------------------------------------------------
  // FILTER
  // ----------------------------------------------------------
  const filtered = allJobs.filter(matchesJob);
  console.log(`🎯 Keyword-filtered: ${filtered.length}`);

  // ----------------------------------------------------------
  // SMART DEDUPE — URL first, then title+company fingerprint
  // ----------------------------------------------------------
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const unique = [];

  for (const job of filtered) {
    if (!job.url) continue;
    if (seenUrls.has(job.url)) continue;

    const fp = makeJobFingerprint(job);
    if (seenFingerprints.has(fp)) continue;

    seenUrls.add(job.url);
    seenFingerprints.add(fp);
    unique.push(job);
  }
  console.log(`🧹 Unique: ${unique.length}`);

  // ----------------------------------------------------------
  // SCORE + RANK
  // ----------------------------------------------------------
  const scored = unique
    .map((job) => ({ job, score: scoreJob(job) }))
    .filter((x) => x.score >= CONFIG.MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  console.log(`⭐ Quality (score ≥ ${CONFIG.MIN_SCORE}): ${scored.length}`);

  // ----------------------------------------------------------
  // REMOVE ALREADY SENT
  // ----------------------------------------------------------
  const sentJobs = loadSentJobs();
  const fresh = scored.filter((x) => !sentJobs.has(x.job.id));
  console.log(`🆕 Fresh (not sent before): ${fresh.length}`);

  // ----------------------------------------------------------
  // LIMIT + SEND
  // ----------------------------------------------------------
  const finalJobs = fresh.slice(0, CONFIG.MAX_JOBS_PER_RUN);
  let sentCount = 0;

  for (const item of finalJobs) {
    try {
      await sendJob(item.job, item.score);
      sentJobs.add(item.job.id);
      sentCount++;
      console.log(
        `  ✅ [${item.score}] ${item.job.title} @ ${item.job.company}`,
      );
      await sleep(1200); // Telegram rate limit safety
    } catch (err) {
      console.error("  ❌ Send failed:", err.message);
    }
  }

  saveSentJobs(sentJobs);

  // ----------------------------------------------------------
  // SUMMARY MESSAGE
  // ----------------------------------------------------------
  await sendTelegram(
    `📊 <b>Next Offer — Run Complete</b>

📦 Raw: ${allJobs.length} jobs from 9 sources
🎯 Matched your stack: ${filtered.length}
⭐ Quality jobs: ${scored.length}
🆕 Sent today: ${sentCount}`,
  );

  console.log("\n✅ COMPLETE\n");
}

// ============================================================
// START
// ============================================================

async function start() {
  console.log("\n🤖 NEXT OFFER v4 STARTED\n");
  console.log(
    "📋 Install reminder: npm install dotenv node-fetch node-cron xml2js\n",
  );

  await run();

  cron.schedule(CONFIG.CRON_SCHEDULE, async () => {
    console.log("\n⏰ DAILY CRON RUN\n");
    await run();
  });

  console.log(`✅ Cron scheduled: daily at 9:00 PM IST (15:30 UTC)`);
  console.log(`   Next run at 9pm your time — go apply! 🚀`);
}

start();
