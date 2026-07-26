require("dotenv").config();

// Read-only 14-day source scorecard. It measures delivery evidence from the
// existing cache; it never updates job_cache, company registry, or Telegram.
const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  dedupeJobs,
  getLocationFit,
  getProfileRejectionReason,
  isDirectAtsJob,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const SCORECARD_DAYS = Number(process.env.RADAR_SCORECARD_DAYS || 14);
const PAGE_SIZE = 1000;
const MAX_ROWS = Number(process.env.RADAR_SCORECARD_MAX_ROWS || 5000);
const REQUEST_TIMEOUT_MS = Number(process.env.RADAR_SCORECARD_TIMEOUT_MS || 20000);
const MIN_SCORE = Number(process.env.RADAR_SCORECARD_MIN_SCORE || CONFIG.MIN_SCORE || 70);
const REPORT_PATH =
  process.env.RADAR_SCORECARD_REPORT_PATH ||
  path.join(process.cwd(), "reports", "product-radar-14-day-scorecard.json");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required for the radar scorecard.");
}

if (!Number.isFinite(SCORECARD_DAYS) || SCORECARD_DAYS < 1) {
  throw new Error("RADAR_SCORECARD_DAYS must be a positive number.");
}

const PROFILES = [
  {
    key: "software_0_4",
    label: "Software Engineer 0-4",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, node, react",
  },
  {
    key: "backend_0_4",
    label: "Backend 0-4",
    job_role: "Backend Engineer",
    keywords: "backend, api, java, spring, node, python, sql",
  },
  {
    key: "fullstack_0_4",
    label: "Full Stack 0-4",
    job_role: "Full Stack Engineer",
    keywords: "full stack, react, node, javascript, typescript, sql",
  },
  {
    key: "frontend_0_4",
    label: "Frontend 0-4",
    job_role: "Frontend Engineer",
    keywords: "frontend, react, javascript, typescript, next.js",
  },
  {
    key: "sales_growth_0_4",
    label: "Sales / Growth 0-4",
    job_role: "Sales / Business Development",
    keywords: "sales development representative, business development representative, inside sales, growth associate, marketing associate",
  },
].map((profile) => ({
  ...profile,
  id: `radar-scorecard-${profile.key}`,
  location: "India / Remote",
  experience_level: "0-4 years",
}));

const LOCATION_BUCKETS = {
  india_remote_verified: "remote",
  india_verified: "remote",
  global_india_eligible: "remote",
  no_restriction_remote: "remote",
  india_hybrid_verified: "hybrid",
  india_onsite_verified: "onsite",
};

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function supabaseRequest(pathname, options = {}) {
  const controller = new AbortController();
  let timeout;

  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error(`Supabase request timed out after ${REQUEST_TIMEOUT_MS}ms.`));
      }, REQUEST_TIMEOUT_MS);
    });
    const response = await Promise.race([
      fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
        ...options,
        signal: controller.signal,
        headers: {
          ...headers(),
          ...(options.headers || {}),
        },
      }),
      timeoutPromise,
    ]);
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      throw new Error(data?.message || `Supabase request failed: ${pathname}`);
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadRadarHistory(cutoff) {
  const select = [
    "id",
    "title",
    "company",
    "location",
    "url",
    "source",
    "description",
    "posted",
    "cached_at",
    "first_seen",
    "last_seen",
    "status",
    "role",
    "level",
    "skills",
    "remote_scope",
    "confidence",
    "classification_version",
  ].join(",");
  const pathname =
    `job_cache?source=eq.ProductCompanyRadar&first_seen=gte.${encodeURIComponent(cutoff)}` +
    `&select=${select}&order=first_seen.desc`;
  const rows = [];

  for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, MAX_ROWS) - 1;
    const page = await supabaseRequest(pathname, { headers: { Range: `${start}-${end}` } });
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

function asTime(value) {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) && time > 0 ? time : 0;
}

function wasFreshAtDiscovery(job) {
  const postedAt = asTime(job.posted);
  const firstSeenAt = asTime(job.first_seen || job.cached_at);
  if (!firstSeenAt) return false;
  // A source date may be a date-only value. Give it a small clock-skew buffer
  // while keeping the product's seven-day preview freshness contract intact.
  if (!postedAt) return true;
  const ageHours = (firstSeenAt - postedAt) / 3600000;
  return ageHours >= -30 && ageHours <= CONFIG.PREVIEW_MAX_JOB_AGE_DAYS * 24 + 30;
}

function getWorkMode(job) {
  const fit = getLocationFit(job, { location: "India / Remote" });
  return {
    status: fit.status,
    bucket: LOCATION_BUCKETS[fit.status] || "other",
  };
}

function matchProfiles(job) {
  const matches = [];

  for (const profile of PROFILES) {
    if (getProfileRejectionReason(job, profile, { skipFresh: true })) continue;
    const score = scoreOpportunityForUser(job, profile, { skipFresh: true });
    if (score >= MIN_SCORE) matches.push({ key: profile.key, label: profile.label, score });
  }

  return matches;
}

function createCompanyStats(company) {
  return {
    company,
    observedJobs: 0,
    directAtsJobs: 0,
    firstSeen48h: 0,
    firstSeen7d: 0,
    freshAtDiscovery: 0,
    juniorMatches: 0,
    freshJuniorMatches: 0,
    remoteJobs: 0,
    hybridJobs: 0,
    onsiteJobs: 0,
    otherLocationJobs: 0,
    profileMatches: Object.fromEntries(PROFILES.map((profile) => [profile.key, 0])),
    freshProfileMatches: Object.fromEntries(PROFILES.map((profile) => [profile.key, 0])),
    samples: [],
  };
}

function decisionFor(stats, observedWindowDays) {
  if (stats.freshJuniorMatches >= 2) return "keep_producing";
  if (stats.freshJuniorMatches === 1) return "watch_producing";
  if (observedWindowDays < SCORECARD_DAYS) return "insufficient_history";
  return "watch_no_fresh_0_4_in_window";
}

function summarizeHistory(jobs, cutoffTime) {
  const now = Date.now();
  const companyMap = new Map();

  for (const job of jobs) {
    const company = String(job.company || "Unknown company").trim() || "Unknown company";
    const stats = companyMap.get(company) || createCompanyStats(company);
    companyMap.set(company, stats);

    const firstSeenAt = asTime(job.first_seen || job.cached_at);
    const ageHours = firstSeenAt ? (now - firstSeenAt) / 3600000 : Infinity;
    const freshAtDiscovery = wasFreshAtDiscovery(job);
    const workMode = getWorkMode(job);
    const matches = matchProfiles(job);

    stats.observedJobs += 1;
    if (isDirectAtsJob(job)) stats.directAtsJobs += 1;
    if (ageHours <= 48) stats.firstSeen48h += 1;
    if (ageHours <= 7 * 24) stats.firstSeen7d += 1;
    if (freshAtDiscovery) stats.freshAtDiscovery += 1;
    if (workMode.bucket === "remote") stats.remoteJobs += 1;
    else if (workMode.bucket === "hybrid") stats.hybridJobs += 1;
    else if (workMode.bucket === "onsite") stats.onsiteJobs += 1;
    else stats.otherLocationJobs += 1;

    if (matches.length) stats.juniorMatches += 1;
    if (freshAtDiscovery && matches.length) stats.freshJuniorMatches += 1;
    for (const match of matches) {
      stats.profileMatches[match.key] += 1;
      if (freshAtDiscovery) stats.freshProfileMatches[match.key] += 1;
    }

    if (freshAtDiscovery && matches.length && stats.samples.length < 6) {
      stats.samples.push({
        title: job.title,
        location: job.location,
        workMode: workMode.bucket,
        firstSeen: job.first_seen || job.cached_at || "",
        posted: job.posted || "",
        profiles: matches.map((match) => match.label),
        score: Math.max(...matches.map((match) => match.score)),
        url: job.url,
      });
    }
  }

  return [...companyMap.values()]
    .map((stats) => ({
      ...stats,
      decision: decisionFor(stats, (now - cutoffTime) / 86400000),
    }))
    .sort((a, b) => {
      if (b.freshJuniorMatches !== a.freshJuniorMatches) {
        return b.freshJuniorMatches - a.freshJuniorMatches;
      }
      if (b.firstSeen7d !== a.firstSeen7d) return b.firstSeen7d - a.firstSeen7d;
      return b.observedJobs - a.observedJobs;
    });
}

function buildReport(jobs, cutoff, companies) {
  const summary = companies.reduce(
    (totals, company) => {
      totals[company.decision] = (totals[company.decision] || 0) + 1;
      totals.observedJobs += company.observedJobs;
      totals.freshJuniorMatches += company.freshJuniorMatches;
      totals.remoteJobs += company.remoteJobs;
      totals.hybridJobs += company.hybridJobs;
      totals.onsiteJobs += company.onsiteJobs;
      return totals;
    },
    {
      observedJobs: 0,
      freshJuniorMatches: 0,
      remoteJobs: 0,
      hybridJobs: 0,
      onsiteJobs: 0,
    },
  );

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Read-only evidence scorecard for Product Company Radar supply. It does not modify cache rows, source status, ranking, or Telegram delivery.",
    window: {
      days: SCORECARD_DAYS,
      from: cutoff,
      cacheRows: jobs.length,
      notes: [
        "A fresh junior match means the job was first observed within the product freshness allowance and passes an existing 0-4 role/experience/profile check.",
        "The scorecard recommends review only. It never auto-removes a live source because hiring cadence is uneven.",
      ],
    },
    summary,
    profiles: PROFILES.map(({ key, label }) => ({ key, label })),
    companies,
  };
}

function printReport(report) {
  console.log("\nProduct Radar 14-day scorecard\n");
  console.log(
    `Observed=${report.summary.observedJobs} | fresh 0-4 matches=${report.summary.freshJuniorMatches} | ` +
      `remote=${report.summary.remoteJobs} | hybrid=${report.summary.hybridJobs} | onsite=${report.summary.onsiteJobs}`,
  );

  for (const company of report.companies.slice(0, 30)) {
    console.log(
      `- [${company.decision}] ${company.company}: observed=${company.observedJobs} fresh0-4=${company.freshJuniorMatches} remote=${company.remoteJobs} hybrid=${company.hybridJobs} onsite=${company.onsiteJobs}`,
    );
  }
}

async function main() {
  const cutoff = new Date(Date.now() - SCORECARD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const jobs = await loadRadarHistory(cutoff);
  const companies = summarizeHistory(jobs, asTime(cutoff));
  const report = buildReport(jobs, cutoff, companies);

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  printReport(report);
  console.log(`\nReport: ${REPORT_PATH}`);
}

main().catch((error) => {
  console.error(error.message);
  // Undici can retain a stalled socket after an aborted request. This report is
  // read-only, so fail the scheduled audit decisively instead of hanging CI.
  process.exit(1);
});
