require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  dedupeJobs,
  formatMatchDetails,
  getApplyWindow,
  getExperienceFit,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  matchesJobForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CACHE_SCAN_LIMIT = Number(process.env.PROFILE_DIAG_CACHE_SCAN_LIMIT || 1200);
const PAGE_SIZE = Number(process.env.PROFILE_DIAG_PAGE_SIZE || 500);
const REPORT_PATH =
  process.env.PROFILE_DIAG_REPORT_PATH ||
  path.join("reports", "single-profile-shortlist-diagnosis.json");
const TELEGRAM_MIN_SCORE = Number(process.env.TELEGRAM_MIN_SCORE || 76);
const TELEGRAM_MIN_APPLY_WINDOW_SCORE = Number(
  process.env.TELEGRAM_MIN_APPLY_WINDOW_SCORE || 65,
);
const MAX_JOBS_PER_USER = Number(process.env.MAX_JOBS_PER_USER || 10);

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

const USER = {
  id: "diagnose-fullstack-0-4",
  job_role: process.env.PROFILE_DIAG_ROLE || "Full Stack Engineer",
  keywords: process.env.PROFILE_DIAG_KEYWORDS || "nodejs, node.js, aws, llm, database, javascript, express.js",
  location: "India / Remote",
  experience_level: process.env.PROFILE_DIAG_EXPERIENCE || "0-4 years",
};

function headers(prefer = "") {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(pathname, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      ...headers(options.prefer),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${pathname}`);
  }
  return data;
}

async function loadCacheJobs() {
  const cutoff = new Date(
    Date.now() - CONFIG.MAX_FIRST_SEEN_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const select =
    "id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version";
  const pathname = `job_cache?last_seen=gte.${encodeURIComponent(
    cutoff,
  )}&select=${select}&order=first_seen.desc`;
  const rows = [];

  for (let start = 0; start < CACHE_SCAN_LIMIT; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, CACHE_SCAN_LIMIT) - 1;
    const page = await supabaseRequest(pathname, {
      headers: { Range: `${start}-${end}` },
    });
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

function summarizeJob(job, score = 0) {
  const applyWindow = getApplyWindow(job, USER, score);
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, USER);
  const experience = getExperienceFit(job, USER);

  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    posted: job.posted || "",
    status: job.status || "",
    score,
    applyWindowScore: applyWindow.score || 0,
    applyWindow: applyWindow.label,
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    experience: experience.label,
    url: job.url,
    why: formatMatchDetails(getMatchDetails(job, USER)),
  };
}

function sortShortlist(items) {
  return items.sort((a, b) => {
    if (b.applyWindowScore !== a.applyWindowScore) return b.applyWindowScore - a.applyWindowScore;
    const freshnessRank =
      (getFreshnessInfo(b.raw).rank || 0) - (getFreshnessInfo(a.raw).rank || 0);
    if (freshnessRank !== 0) return freshnessRank;
    return b.score - a.score;
  });
}

async function main() {
  const jobs = await loadCacheJobs();
  const counts = {
    raw: jobs.length,
    freshActive: 0,
    verifiedLocation: 0,
    profileRejected: {},
    matched: 0,
    opportunity: 0,
    telegramScorePass: 0,
    applyWindowPass: 0,
  };
  const candidates = [];
  const rejectedSamples = {};

  for (const job of jobs) {
    if (isFreshActiveJob(job)) counts.freshActive += 1;
    if (isVerifiedLocationEligibleForUser(job, USER)) counts.verifiedLocation += 1;

    const reason = getProfileRejectionReason(job, USER);
    if (reason) {
      counts.profileRejected[reason] = (counts.profileRejected[reason] || 0) + 1;
      rejectedSamples[reason] ||= [];
      if (rejectedSamples[reason].length < 5) rejectedSamples[reason].push(summarizeJob(job));
      continue;
    }

    if (!matchesJobForUser(job, USER)) {
      counts.profileRejected.match = (counts.profileRejected.match || 0) + 1;
      continue;
    }

    counts.matched += 1;
    const score = scoreOpportunityForUser(job, USER);
    if (score < CONFIG.MIN_SCORE) {
      counts.profileRejected.lowScore = (counts.profileRejected.lowScore || 0) + 1;
      continue;
    }

    counts.opportunity += 1;
    const item = { raw: job, ...summarizeJob(job, score) };
    if (score >= TELEGRAM_MIN_SCORE) counts.telegramScorePass += 1;
    if ((item.applyWindowScore || 0) >= TELEGRAM_MIN_APPLY_WINDOW_SCORE) {
      counts.applyWindowPass += 1;
    }
    candidates.push(item);
  }

  const shortlist = sortShortlist(
    candidates.filter(
      (item) =>
        item.score >= TELEGRAM_MIN_SCORE &&
        item.applyWindowScore >= TELEGRAM_MIN_APPLY_WINDOW_SCORE,
    ),
  ).map(({ raw, ...item }) => item);
  const backups = sortShortlist(candidates)
    .slice(0, 20)
    .map(({ raw, ...item }) => item);

  const report = {
    generatedAt: new Date().toISOString(),
    user: USER,
    thresholds: {
      minScore: CONFIG.MIN_SCORE,
      telegramMinScore: TELEGRAM_MIN_SCORE,
      telegramMinApplyWindowScore: TELEGRAM_MIN_APPLY_WINDOW_SCORE,
      maxJobsPerUser: MAX_JOBS_PER_USER,
    },
    counts,
    telegramShortlist: shortlist.slice(0, MAX_JOBS_PER_USER),
    backupCandidates: backups,
    rejectedSamples,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  console.log("Single profile shortlist diagnosis");
  console.log(`Raw=${counts.raw}, freshActive=${counts.freshActive}, verifiedLocation=${counts.verifiedLocation}`);
  console.log(`matched=${counts.matched}, opportunity=${counts.opportunity}, telegramScorePass=${counts.telegramScorePass}, applyWindowPass=${counts.applyWindowPass}`);
  console.log(`shortlist=${report.telegramShortlist.length}`);
  for (const job of report.telegramShortlist.slice(0, 10)) {
    console.log(`- [${job.score}/${job.applyWindowScore}] ${job.title} @ ${job.company} | ${job.location} | ${job.freshnessLabel}`);
  }
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
