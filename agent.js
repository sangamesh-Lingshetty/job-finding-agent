/**
 * ============================================================
 *  JOB HUNTER AGENT — v1.0
 *  Pulls jobs from 4 FREE APIs, filters by your keywords,
 *  deduplicates, and sends top 10 to Telegram daily.
 *
 *  Sources:
 *    1. Remotive      — https://remotive.com/api/remote-jobs
 *    2. RemoteOK      — https://remoteok.com/api
 *    3. Arbeitnow     — https://www.arbeitnow.com/api/job-board-api
 *    4. Himalayas     — https://himalayas.app/jobs/api
 *
 *  Setup: npm install node-cron node-fetch
 *  Run:   node agent.js
 * ============================================================
 */

'use strict';

require('dotenv').config();
const cron    = require('node-cron');
const fetch   = (...a) => import('node-fetch').then(({ default: f }) => f(...a));
const fs      = require('fs');
const path    = require('path');

// ─────────────────────────────────────────────
//  CONFIG — edit these to match your profile
// ─────────────────────────────────────────────
const CONFIG = {
  // Your Telegram bot token from @BotFather
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN || 'YOUR_BOT_TOKEN_HERE',

  // Your Telegram chat ID (send /start to your bot, then visit
  // https://api.telegram.org/bot<TOKEN>/getUpdates to find it)
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || 'YOUR_CHAT_ID_HERE',

  // Keywords — a job matches if its title OR description contains ANY of these
  KEYWORDS: [
    'node.js',
    'nodejs',
    'backend',
    'backend engineer',
    'software engineer',
    'typescript',
    'javascript',
    'fullstack',
    'full stack',
    'api developer',
  ],

  // Block these if they show up too often and aren't relevant
  BLOCKLIST: [
    'php',
    'wordpress',
    'shopify',
    'ruby on rails',
    'c++',
    '.net',
  ],

  // Max jobs to send per run
  MAX_JOBS: 10,

  // File to track already-sent job IDs (prevents duplicates across runs)
  SENT_FILE: path.join(__dirname, 'sent-jobs.json'),

  // Cron schedule — default: every day at 9:00 AM
  // Format: 'minute hour * * *'
  CRON_SCHEDULE: '0 9 * * *',

  // Request timeout in ms
  FETCH_TIMEOUT: 12000,
};


// ─────────────────────────────────────────────
//  SENT-JOB STORE  (flat JSON file, no DB needed)
// ─────────────────────────────────────────────
function loadSentIds() {
  try {
    if (fs.existsSync(CONFIG.SENT_FILE)) {
      const raw = fs.readFileSync(CONFIG.SENT_FILE, 'utf8');
      return new Set(JSON.parse(raw));
    }
  } catch (_) {}
  return new Set();
}

function saveSentIds(set) {
  // Keep only the last 2000 IDs to prevent file bloat
  const arr = [...set].slice(-2000);
  fs.writeFileSync(CONFIG.SENT_FILE, JSON.stringify(arr, null, 2));
}


// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function matchesKeywords(job) {
  const haystack = `${job.title} ${job.description}`.toLowerCase();

  const blocked = CONFIG.BLOCKLIST.some(b => haystack.includes(b.toLowerCase()));
  if (blocked) return false;

  return CONFIG.KEYWORDS.some(k => haystack.includes(k.toLowerCase()));
}

function safeText(str = '', maxLen = 100) {
  return String(str).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'JobHunterAgent/1.0 (personal job alert bot)',
        ...(options.headers || {}),
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}


// ─────────────────────────────────────────────
//  SOURCE 1 — REMOTIVE
//  Docs: https://github.com/remotive-com/remote-jobs-api
//  Free, no key, ~500–1000 active remote tech jobs
// ─────────────────────────────────────────────
async function fetchRemotive() {
  const jobs = [];
  try {
    const res  = await fetchWithTimeout(
      'https://remotive.com/api/remote-jobs?category=software-dev&limit=100'
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    for (const j of (data.jobs || [])) {
      jobs.push({
        id:          `remotive-${j.id}`,
        title:       safeText(j.title),
        company:     safeText(j.company_name),
        location:    safeText(j.candidate_required_location || 'Remote'),
        salary:      safeText(j.salary || ''),
        url:         j.url,
        source:      'Remotive',
        description: safeText(j.description, 300),
        posted:      j.publication_date?.slice(0, 10) || '',
      });
    }
    console.log(`  ✅ Remotive: ${jobs.length} jobs fetched`);
  } catch (err) {
    console.error(`  ❌ Remotive failed: ${err.message}`);
  }
  return jobs;
}


// ─────────────────────────────────────────────
//  SOURCE 2 — REMOTEOK
//  Docs: https://remoteok.com/api
//  Free, no key, real-time, has salary data
// ─────────────────────────────────────────────
async function fetchRemoteOK() {
  const jobs = [];
  try {
    const res  = await fetchWithTimeout('https://remoteok.com/api', {
      headers: { 'Accept': 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // First item is a legal notice object — skip it
    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salaryParts = [];
      if (j.salary_min) salaryParts.push(`$${Number(j.salary_min).toLocaleString()}`);
      if (j.salary_max) salaryParts.push(`$${Number(j.salary_max).toLocaleString()}`);

      jobs.push({
        id:          `remoteok-${j.id}`,
        title:       safeText(j.position),
        company:     safeText(j.company),
        location:    safeText(j.location || 'Remote Worldwide'),
        salary:      salaryParts.join(' – '),
        url:         j.url,
        source:      'RemoteOK',
        description: safeText((j.description || '').replace(/<[^>]*>/g, ' '), 300),
        posted:      j.date ? new Date(j.date * 1000).toISOString().slice(0, 10) : '',
      });
    }
    console.log(`  ✅ RemoteOK: ${jobs.length} jobs fetched`);
  } catch (err) {
    console.error(`  ❌ RemoteOK failed: ${err.message}`);
  }
  return jobs;
}


// ─────────────────────────────────────────────
//  SOURCE 3 — ARBEITNOW
//  Docs: https://www.arbeitnow.com/api/job-board-api
//  Free, no key, EU + Remote, pulls from real ATS systems
// ─────────────────────────────────────────────
async function fetchArbeitnow() {
  const jobs = [];
  try {
    // Fetch page 1 and 2 to get more variety
    for (const page of [1, 2]) {
      const res  = await fetchWithTimeout(
        `https://www.arbeitnow.com/api/job-board-api?page=${page}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      for (const j of (data.data || [])) {
        jobs.push({
          id:          `arbeitnow-${j.slug}`,
          title:       safeText(j.title),
          company:     safeText(j.company_name),
          location:    safeText(j.location || (j.remote ? 'Remote' : 'Europe')),
          salary:      '',
          url:         j.url,
          source:      'Arbeitnow',
          description: safeText((j.description || '').replace(/<[^>]*>/g, ' '), 300),
          posted:      j.created_at ? new Date(j.created_at * 1000).toISOString().slice(0, 10) : '',
        });
      }
    }
    console.log(`  ✅ Arbeitnow: ${jobs.length} jobs fetched`);
  } catch (err) {
    console.error(`  ❌ Arbeitnow failed: ${err.message}`);
  }
  return jobs;
}


// ─────────────────────────────────────────────
//  SOURCE 4 — HIMALAYAS
//  Docs: https://himalayas.app/jobs/api
//  Free, no key, filter by keyword + seniority
// ─────────────────────────────────────────────
async function fetchHimalayas() {
  const jobs = [];

  // Run one request per high-value keyword to get targeted results
  const queries = ['nodejs', 'backend', 'typescript'];

  for (const q of queries) {
    try {
      const res  = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(q)}&limit=50`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      for (const j of (data.jobs || [])) {
        jobs.push({
          id:          `himalayas-${j.id || j.slug}`,
          title:       safeText(j.title),
          company:     safeText(j.companyName || j.company?.name || ''),
          location:    safeText(j.locationRestrictions?.join(', ') || 'Remote'),
          salary:      j.minSalary && j.maxSalary
                         ? `$${Number(j.minSalary).toLocaleString()} – $${Number(j.maxSalary).toLocaleString()}`
                         : '',
          url:         `https://himalayas.app/jobs/${j.slug}`,
          source:      'Himalayas',
          description: safeText(j.description || '', 300),
          posted:      j.publicationDate?.slice(0, 10) || '',
        });
      }
    } catch (err) {
      console.error(`  ❌ Himalayas (${q}) failed: ${err.message}`);
    }
  }
  console.log(`  ✅ Himalayas: ${jobs.length} jobs fetched`);
  return jobs;
}


// ─────────────────────────────────────────────
//  TELEGRAM SENDER
// ─────────────────────────────────────────────
async function sendTelegram(message) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;
  const res = await fetchWithTimeout(url, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({
      chat_id:                  CONFIG.TELEGRAM_CHAT_ID,
      text:                     message,
      parse_mode:               'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Telegram error: ${err}`);
  }
}

async function sendJobAlert(job) {
  const salary = job.salary ? `\n💰 <b>Salary:</b> ${job.salary}` : '';
  const posted = job.posted ? `\n📅 <b>Posted:</b> ${job.posted}` : '';

  const msg =
    `🚀 <b>${job.title}</b>\n` +
    `🏢 ${job.company}\n` +
    `📍 ${job.location}` +
    salary +
    posted +
    `\n🔗 <a href="${job.url}">Apply Now</a>\n` +
    `<i>via ${job.source}</i>`;

  await sendTelegram(msg);
}

async function sendSummary(count, total) {
  const msg =
    count > 0
      ? `✅ <b>Job Hunt Complete</b>\nSent <b>${count}</b> new jobs to you today (filtered from ${total} total matches).`
      : `😴 <b>No New Jobs Today</b>\nAll ${total} matching jobs were already sent before. Check back tomorrow!`;

  await sendTelegram(msg);
}


// ─────────────────────────────────────────────
//  MAIN RUN FUNCTION
// ─────────────────────────────────────────────
async function run() {
  console.log('\n══════════════════════════════════════');
  console.log(`  JOB HUNTER AGENT — ${new Date().toLocaleString()}`);
  console.log('══════════════════════════════════════');

  // 1. Fetch all sources in parallel
  console.log('\n📡 Fetching jobs from all 4 sources...');
  const [remotive, remoteok, arbeitnow, himalayas] = await Promise.allSettled([
    fetchRemotive(),
    fetchRemoteOK(),
    fetchArbeitnow(),
    fetchHimalayas(),
  ]);

  const allJobs = [
    ...(remotive.value   || []),
    ...(remoteok.value   || []),
    ...(arbeitnow.value  || []),
    ...(himalayas.value  || []),
  ];

  console.log(`\n📦 Total raw jobs collected: ${allJobs.length}`);

  // 2. Filter by keywords
  const matched = allJobs.filter(matchesKeywords);
  console.log(`🎯 Keyword-matched jobs: ${matched.length}`);

  // 3. Deduplicate by URL
  const seenUrls = new Set();
  const unique   = matched.filter(j => {
    if (!j.url || seenUrls.has(j.url)) return false;
    seenUrls.add(j.url);
    return true;
  });
  console.log(`🧹 After dedup: ${unique.length} unique jobs`);

  // 4. Filter out already-sent jobs
  const sentIds = loadSentIds();
  const newJobs = unique.filter(j => !sentIds.has(j.id));
  console.log(`🆕 New (unsent) jobs: ${newJobs.length}`);

  // 5. Take top N
  const toSend = newJobs.slice(0, CONFIG.MAX_JOBS);

  if (toSend.length === 0) {
    console.log('\n💤 Nothing new to send today.');
    await sendSummary(0, unique.length);
    return;
  }

  // 6. Send each job to Telegram with a small delay between messages
  console.log(`\n📨 Sending ${toSend.length} jobs to Telegram...`);
  let sent = 0;

  for (const job of toSend) {
    try {
      await sendJobAlert(job);
      sentIds.add(job.id);
      sent++;
      console.log(`  ✅ Sent: ${job.title} @ ${job.company}`);

      // Small delay — be nice to Telegram API
      await new Promise(r => setTimeout(r, 800));
    } catch (err) {
      console.error(`  ❌ Failed to send "${job.title}": ${err.message}`);
    }
  }

  // 7. Save updated sent IDs
  saveSentIds(sentIds);

  // 8. Send daily summary message
  await sendSummary(sent, unique.length);

  console.log(`\n✅ Done. Sent ${sent} jobs.\n`);
}


// ─────────────────────────────────────────────
//  STARTUP
// ─────────────────────────────────────────────
function validateConfig() {
  const errors = [];
  if (CONFIG.TELEGRAM_TOKEN === 'YOUR_BOT_TOKEN_HERE')
    errors.push('TELEGRAM_TOKEN is not set');
  if (CONFIG.TELEGRAM_CHAT_ID === 'YOUR_CHAT_ID_HERE')
    errors.push('TELEGRAM_CHAT_ID is not set');
  if (CONFIG.KEYWORDS.length === 0)
    errors.push('KEYWORDS array is empty');
  return errors;
}

async function main() {
  const errors = validateConfig();
  if (errors.length > 0) {
    console.error('\n❌ CONFIG ERRORS:');
    errors.forEach(e => console.error(`   • ${e}`));
    console.error('\nCreate a .env file with TELEGRAM_TOKEN and TELEGRAM_CHAT_ID.');
    console.error('See README.md for setup instructions.\n');
    process.exit(1);
  }

  console.log('🤖 Job Hunter Agent started');
  console.log(`⏰ Schedule: ${CONFIG.CRON_SCHEDULE} (daily 9 AM)`);
  console.log(`🔑 Keywords: ${CONFIG.KEYWORDS.join(', ')}`);
  console.log(`📩 Max jobs per day: ${CONFIG.MAX_JOBS}`);

  // Run immediately on start
  await run();

  // Then schedule daily
  cron.schedule(CONFIG.CRON_SCHEDULE, async () => {
    console.log('\n⏰ Cron triggered...');
    await run();
  });

  console.log('\n✅ Agent is running. Press Ctrl+C to stop.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});