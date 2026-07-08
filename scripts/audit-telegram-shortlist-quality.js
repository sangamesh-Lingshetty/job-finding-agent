require("dotenv").config();

const fs = require("fs");
const path = require("path");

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
  isDirectAtsJob,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  matchesJobForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const PAGE_SIZE = 1000;
const CACHE_SCAN_LIMIT = Number(process.env.TELEGRAM_AUDIT_CACHE_SCAN_LIMIT || 3000);
const REQUEST_TIMEOUT_MS = Number(process.env.TELEGRAM_AUDIT_REQUEST_TIMEOUT_MS || 20000);
const AUDIT_INPUT = process.env.TELEGRAM_AUDIT_INPUT || "cache";
const AUDIT_FILE = process.env.TELEGRAM_AUDIT_FILE || "";
const MIN_SCORE = Number(process.env.TELEGRAM_AUDIT_MIN_SCORE || CONFIG.MIN_SCORE || 70);
const HIGH_QUALITY_MIN_SCORE = Number(
  process.env.TELEGRAM_MIN_SCORE || CONFIG.TELEGRAM_MIN_SCORE || 76,
);
const HIGH_QUALITY_MIN_APPLY_WINDOW = Number(
  process.env.TELEGRAM_MIN_APPLY_WINDOW_SCORE ||
    CONFIG.TELEGRAM_MIN_APPLY_WINDOW_SCORE ||
    65,
);
const TARGET_MIN = Number(process.env.TELEGRAM_AUDIT_TARGET_MIN || 6);
const TARGET_MAX = Number(process.env.TELEGRAM_AUDIT_TARGET_MAX || 10);
const REPORT_PATH =
  process.env.TELEGRAM_AUDIT_REPORT_PATH ||
  path.join("reports", "telegram-shortlist-quality.json");

if (AUDIT_INPUT === "cache" && (!SUPABASE_URL || !SUPABASE_KEY)) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

if (!["cache", "file"].includes(AUDIT_INPUT)) {
  throw new Error("TELEGRAM_AUDIT_INPUT must be cache or file.");
}

const ROLE_PROFILES = [
  {
    name: "Full Stack",
    job_role: "Full Stack Engineer",
    keywords: "node, react, javascript, typescript, aws, mongodb",
  },
  {
    name: "Backend",
    job_role: "Backend Engineer",
    keywords: "node, java, python, api, cloud, aws",
  },
  {
    name: "Frontend",
    job_role: "Frontend Engineer",
    keywords: "react, next.js, javascript, typescript, frontend",
  },
  {
    name: "Software Engineer",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python",
  },
  {
    name: "AI / ML",
    job_role: "AI / ML Engineer",
    keywords: "ai, ml, machine learning, llm, python, data",
  },
  {
    name: "Sales / BD",
    job_role: "Sales / Business Development",
    keywords: "sales, account executive, business development, saas",
  },
  {
    name: "Marketing / Growth",
    job_role: "Marketing / Growth",
    keywords: "marketing, growth, seo, product marketing, demand generation",
  },
];

const EXPERIENCE_LANES = [
  { key: "0-2", label: "0-2 years", value: "0-2 years" },
  { key: "0-4", label: "0-4 years", value: "0-4 years" },
  { key: "4-plus", label: "4+ years", value: "4+ years" },
  { key: "any", label: "Any experience", value: "Any experience" },
];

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

  let response;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error(`Supabase request timed out after ${REQUEST_TIMEOUT_MS}ms.`));
      }, REQUEST_TIMEOUT_MS);
    });

    response = await Promise.race([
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
  } finally {
    clearTimeout(timeout);
  }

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
    console.log(`Loading cache rows ${start}-${end}...`);
    const page = await supabaseRequest(pathname, {
      headers: {
        Range: `${start}-${end}`,
      },
    });

    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    console.log(`Loaded ${rows.length} cache rows.`);
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

function unwrapJobs(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.jobs)) return payload.jobs;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.cacheJobs)) return payload.cacheJobs;
  if (Array.isArray(payload?.job_cache)) return payload.job_cache;
  throw new Error("Audit file must contain a JSON job array or a jobs/data/cacheJobs field.");
}

function loadFileJobs() {
  if (!AUDIT_FILE) {
    throw new Error("TELEGRAM_AUDIT_FILE is required when TELEGRAM_AUDIT_INPUT=file.");
  }

  const payload = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8"));
  return dedupeJobs(unwrapJobs(payload));
}

async function loadAuditJobs() {
  if (AUDIT_INPUT === "file") return loadFileJobs();
  return loadCacheJobs();
}

function getFirstSeenTime(job) {
  return (
    new Date(job.first_seen || job.firstSeen || job.cached_at || job.cachedAt || job.posted || 0)
      .getTime() || 0
  );
}

function getLocationPriority(locationStatus) {
  const priorities = {
    india_remote_verified: 6,
    india_verified: 6,
    global_india_eligible: 5,
    no_restriction_remote: 4,
    india_hybrid_verified: 3,
    india_onsite_verified: 2,
  };

  return priorities[locationStatus] || 0;
}

function emptyRejected() {
  return {
    stale: 0,
    location: 0,
    blocked: 0,
    role: 0,
    level: 0,
    stack: 0,
    lowScore: 0,
    weakApplyWindow: 0,
    lowTelegramScore: 0,
  };
}

function statusFor(highQualityCount) {
  if (highQualityCount >= TARGET_MIN) return "pass";
  if (highQualityCount > 0) return "thin";
  return "fail";
}

function makeUser(roleProfile, lane) {
  return {
    id: `telegram-quality-${roleProfile.name}-${lane.key}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    job_role: roleProfile.job_role,
    keywords: roleProfile.keywords,
    location: "India / Remote",
    experience_level: lane.value,
  };
}

function auditLane(jobs, roleProfile, lane) {
  const user = makeUser(roleProfile, lane);
  const rejected = emptyRejected();
  const candidates = [];
  const highQuality = [];
  let freshActive = 0;
  let verifiedLocation = 0;
  let profileMatched = 0;
  let opportunity = 0;

  for (const job of jobs) {
    if (isFreshActiveJob(job)) freshActive += 1;
    if (isVerifiedLocationEligibleForUser(job, user)) verifiedLocation += 1;

    const reason = getProfileRejectionReason(job, user);
    if (reason) {
      rejected[reason] = (rejected[reason] || 0) + 1;
      continue;
    }

    if (!matchesJobForUser(job, user)) {
      rejected.lowScore += 1;
      continue;
    }
    profileMatched += 1;

    const score = scoreOpportunityForUser(job, user);
    if (score < MIN_SCORE) {
      rejected.lowScore += 1;
      continue;
    }
    opportunity += 1;

    const applyWindow = getApplyWindow(job, user, score);
    const freshness = getFreshnessInfo(job);
    const locationFit = getLocationFit(job, user);
    const experienceFit = getExperienceFit(job, user);
    const item = {
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      source: job.source,
      score,
      applyWindowScore: applyWindow.score || 0,
      applyWindowLabel: applyWindow.label,
      freshnessLabel: freshness.label,
      freshnessRank: freshness.rank || 0,
      locationStatus: locationFit.status,
      experienceLabel: experienceFit.label,
      directAts: isDirectAtsJob(job),
      firstSeen: job.first_seen || job.cached_at || "",
      posted: job.posted || "",
      url: job.url,
      why: formatMatchDetails(getMatchDetails(job, user)),
    };

    candidates.push(item);

    if (score < HIGH_QUALITY_MIN_SCORE) {
      rejected.lowTelegramScore += 1;
      continue;
    }

    if ((applyWindow.score || 0) < HIGH_QUALITY_MIN_APPLY_WINDOW) {
      rejected.weakApplyWindow += 1;
      continue;
    }

    highQuality.push(item);
  }

  const sortJobs = (items) =>
    items.sort((a, b) => {
      const applyWindowDiff = b.applyWindowScore - a.applyWindowScore;
      if (applyWindowDiff !== 0) return applyWindowDiff;

      const freshnessDiff = b.freshnessRank - a.freshnessRank;
      if (freshnessDiff !== 0) return freshnessDiff;

      const locationDiff =
        getLocationPriority(b.locationStatus) - getLocationPriority(a.locationStatus);
      if (locationDiff !== 0) return locationDiff;

      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) return scoreDiff;

      return getFirstSeenTime(b) - getFirstSeenTime(a);
    });

  const sortedHighQuality = sortJobs(highQuality);
  const sortedCandidates = sortJobs(candidates);

  return {
    profile: roleProfile.name,
    experience: lane.label,
    status: statusFor(sortedHighQuality.length),
    scanned: jobs.length,
    freshActive,
    verifiedLocation,
    profileMatched,
    opportunity,
    highQuality: sortedHighQuality.length,
    telegramSendable: Math.min(TARGET_MAX, sortedHighQuality.length),
    rejected,
    topJobs: sortedHighQuality.slice(0, TARGET_MAX),
    backupJobs: sortedCandidates
      .filter((job) => !sortedHighQuality.some((strong) => strong.url === job.url))
      .slice(0, Math.max(0, TARGET_MAX - sortedHighQuality.length)),
  };
}

function printReport(report) {
  console.log("\nTelegram Shortlist Quality Audit\n");
  console.log(`Cache rows checked: ${report.cacheRows}`);
  console.log(`Audit input: ${report.auditInput}`);
  console.log(`Target per user: ${TARGET_MIN}-${TARGET_MAX} high-quality jobs`);
  console.log(
    `High-quality gates: score>=${HIGH_QUALITY_MIN_SCORE}, applyWindow>=${HIGH_QUALITY_MIN_APPLY_WINDOW}`,
  );
  console.log(`Generated: ${report.generatedAt}\n`);

  for (const lane of report.lanes) {
    console.log(
      `[${lane.status.toUpperCase()}] ${lane.profile} | ${lane.experience} | high=${lane.highQuality} | sendable=${lane.telegramSendable} | opportunity=${lane.opportunity}`,
    );

    if (!lane.topJobs.length) {
      console.log("  - No high-quality jobs found.");
      continue;
    }

    for (const job of lane.topJobs.slice(0, 3)) {
      console.log(
        `  - [${job.score}/${job.applyWindowScore}] ${job.title} @ ${job.company} | ${job.location} | ${job.source}`,
      );
    }
  }

  const failCount = report.lanes.filter((lane) => lane.status === "fail").length;
  const thinCount = report.lanes.filter((lane) => lane.status === "thin").length;
  const passCount = report.lanes.filter((lane) => lane.status === "pass").length;

  console.log(
    `\nDecision signal: pass=${passCount}, thin=${thinCount}, fail=${failCount}. Report saved to ${REPORT_PATH}`,
  );
}

async function main() {
  const jobs = await loadAuditJobs();
  const lanes = [];

  for (const roleProfile of ROLE_PROFILES) {
    for (const lane of EXPERIENCE_LANES) {
      lanes.push(auditLane(jobs, roleProfile, lane));
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    auditInput: AUDIT_INPUT,
    auditFile: AUDIT_INPUT === "file" ? AUDIT_FILE : "",
    cacheRows: jobs.length,
    targetMin: TARGET_MIN,
    targetMax: TARGET_MAX,
    minScore: MIN_SCORE,
    highQualityMinScore: HIGH_QUALITY_MIN_SCORE,
    highQualityMinApplyWindow: HIGH_QUALITY_MIN_APPLY_WINDOW,
    lanes,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  printReport(report);
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
