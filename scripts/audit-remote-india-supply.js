require("dotenv").config();

const {
  CONFIG,
  dedupeJobs,
  formatMatchDetails,
  getExperienceFit,
  getFreshnessBucket,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  isDirectAtsJob,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchProductCompanyJobs } = require("../frontend/lib/sources/productCompanyRadar");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const PAGE_SIZE = 1000;
const MAX_ROWS = Number(process.env.AUDIT_MAX_ROWS || 10000);
const MIN_SCORE = Number(process.env.AUDIT_MIN_SCORE || CONFIG.MIN_SCORE);
const REQUEST_TIMEOUT_MS = Number(process.env.AUDIT_REQUEST_TIMEOUT_MS || 20000);
const AUDIT_INPUT = process.env.AUDIT_INPUT || "cache";

const AUDIT_PROFILES = [
  {
    name: "Full Stack 0-4",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "javascript", "typescript", "aws", "mongodb"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    name: "Backend 0-4",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript", "java", "python", "api", "aws"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    name: "Frontend 0-4",
    job_role: "Frontend Engineer",
    keywords: ["react", "next.js", "javascript", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    name: "Java Spring 0-4",
    job_role: "Backend Engineer",
    keywords: ["java", "spring", "spring boot", "rest api", "sql", "aws"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    name: "Node React 0-4",
    job_role: "Full Stack Engineer",
    keywords: ["node", "express", "react", "javascript", "typescript"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    name: "Full Stack 0-2",
    job_role: "Full Stack Engineer",
    keywords: ["node", "react", "javascript", "typescript", "aws", "mongodb"],
    location: "India / Remote",
    experience_level: "0-2 years",
  },
  {
    name: "Backend 0-2",
    job_role: "Backend Engineer",
    keywords: ["node", "typescript", "java", "python", "api", "aws"],
    location: "India / Remote",
    experience_level: "0-2 years",
  },
  {
    name: "Frontend 0-2",
    job_role: "Frontend Engineer",
    keywords: ["react", "next.js", "javascript", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  },
  {
    name: "Java Spring 0-2",
    job_role: "Backend Engineer",
    keywords: ["java", "spring", "spring boot", "rest api", "sql", "aws"],
    location: "India / Remote",
    experience_level: "0-2 years",
  },
  {
    name: "Node React 0-2",
    job_role: "Full Stack Engineer",
    keywords: ["node", "express", "react", "javascript", "typescript"],
    location: "India / Remote",
    experience_level: "0-2 years",
  },
];

if (AUDIT_INPUT !== "radar-live" && (!SUPABASE_URL || !SUPABASE_KEY)) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required for cache audits.");
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...headers(options.prefer),
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${path}`);
  }

  return data;
}

async function loadRecentCacheJobs() {
  const cutoff = new Date(
    Date.now() - CONFIG.MAX_FIRST_SEEN_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const rows = [];
  const select =
    "id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version";
  const sourceFilter =
    AUDIT_INPUT === "radar-cache" ? "&source=eq.ProductCompanyRadar" : "";
  const path = `job_cache?last_seen=gte.${encodeURIComponent(
    cutoff,
  )}${sourceFilter}&select=${select}&order=first_seen.desc`;

  for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, MAX_ROWS) - 1;
    console.log(`Loading cache rows ${start}-${end}...`);
    const page = await supabaseRequest(path, {
      headers: {
        Range: `${start}-${end}`,
      },
    });

    if (!Array.isArray(page) || page.length === 0) break;

    rows.push(...page);
    console.log(`Loaded ${rows.length} rows so far.`);
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

async function loadAuditJobs() {
  if (AUDIT_INPUT === "radar-live") {
    console.log("Fetching live Product Company Radar jobs...");
    return dedupeJobs(await fetchProductCompanyJobs());
  }

  if (AUDIT_INPUT === "cache" || AUDIT_INPUT === "radar-cache") {
    return loadRecentCacheJobs();
  }

  throw new Error(
    "AUDIT_INPUT must be one of: cache, radar-cache, radar-live.",
  );
}

function getAgeHours(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!time || Number.isNaN(time)) return null;
  return (Date.now() - time) / 3600000;
}

function isFirstSeenWithin(job, hours) {
  const age = getAgeHours(job.first_seen || job.cached_at || job.posted);
  return age !== null && age <= hours;
}

function emptyBreakdown() {
  return {
    stale: 0,
    location: 0,
    blocked: 0,
    role: 0,
    level: 0,
    stack: 0,
    lowScore: 0,
  };
}

function auditProfile(jobs, profile) {
  const user = {
    id: `audit-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    ...profile,
  };
  const breakdown = emptyBreakdown();
  const candidates = [];
  let indiaVerified = 0;
  let noRestrictionRemote = 0;
  let sendableRemote = 0;
  let freshActive = 0;
  let directAts = 0;
  let firstSeen24h = 0;
  let firstSeen6h = 0;
  let openOrFitLevel = 0;

  for (const job of jobs) {
    const locationFit = getLocationFit(job, user);
    if (
      [
        "india_verified",
        "india_remote_verified",
        "india_hybrid_verified",
        "india_onsite_verified",
        "global_india_eligible",
      ].includes(locationFit.status)
    ) {
      indiaVerified += 1;
    }
    if (locationFit.status === "no_restriction_remote") noRestrictionRemote += 1;
    if (isVerifiedLocationEligibleForUser(job, user)) sendableRemote += 1;
    if (isFreshActiveJob(job)) freshActive += 1;
    if (isDirectAtsJob(job)) directAts += 1;
    if (isFirstSeenWithin(job, 24)) firstSeen24h += 1;
    if (isFirstSeenWithin(job, 6)) firstSeen6h += 1;

    const experience = getExperienceFit(job, user);
    if (experience.status === "experience_verified" || experience.status === "open_level") {
      openOrFitLevel += 1;
    }

    const reason = getProfileRejectionReason(job, user);
    if (reason) {
      breakdown[reason] = (breakdown[reason] || 0) + 1;
      continue;
    }

    const score = scoreOpportunityForUser(job, user);
    if (score < MIN_SCORE) {
      breakdown.lowScore += 1;
      continue;
    }

    candidates.push({
      score,
      title: job.title,
      company: job.company,
      location: job.location,
      source: job.source,
      posted: job.posted || "",
      first_seen: job.first_seen || job.cached_at || "",
      freshness: getFreshnessBucket(job),
      location_status: locationFit.status,
      experience_status: experience.status,
      experience_label: experience.label,
      direct_ats: isDirectAtsJob(job),
      url: job.url,
      why: formatMatchDetails(getMatchDetails(job, user)),
    });
  }

  candidates.sort((a, b) => {
    const aFresh = new Date(a.first_seen || a.posted || 0).getTime() || 0;
    const bFresh = new Date(b.first_seen || b.posted || 0).getTime() || 0;
    if (bFresh !== aFresh) return bFresh - aFresh;
    return b.score - a.score;
  });

  const strong = candidates.slice(0, 10);

  return {
    profile: profile.name,
    scanned: jobs.length,
    indiaVerified,
    noRestrictionRemote,
    sendableRemote,
    freshActive,
    firstSeen24h,
    firstSeen6h,
    directAts,
    openOrFitLevel,
    matched: candidates.length,
    pass: candidates.length >= 5 ? "pass" : "weak",
    breakdown,
    topJobs: strong,
  };
}

function printReport(report) {
  console.log("\nRemote India Supply Audit\n");
  console.log(`Cache rows checked: ${report.cacheRows}`);
  console.log(`Audit input: ${report.auditInput}`);
  console.log(`Minimum score: ${MIN_SCORE}`);
  console.log(`Generated: ${report.generatedAt}\n`);

  for (const item of report.profiles) {
    console.log(`== ${item.profile} ==`);
    console.log(
      `matched=${item.matched} | status=${item.pass} | indiaVerified=${item.indiaVerified} | noRestriction=${item.noRestrictionRemote} | sendable=${item.sendableRemote} | firstSeen24h=${item.firstSeen24h} | directATS=${item.directAts}`,
    );
    console.log(
      `filtered: location=${item.breakdown.location}, level=${item.breakdown.level}, role=${item.breakdown.role}, stack=${item.breakdown.stack}, lowScore=${item.breakdown.lowScore}`,
    );

    for (const job of item.topJobs.slice(0, 5)) {
      console.log(
        `  - [${job.score}] ${job.title} @ ${job.company} | ${job.location} | ${job.source} | ${job.freshness}`,
      );
    }

    if (!item.topJobs.length) {
      console.log("  - No strong jobs found.");
    }

    console.log("");
  }

  const weakProfiles = report.profiles.filter((item) => item.pass === "weak");
  if (weakProfiles.length) {
    console.log(
      `Decision: supply is not proven yet. Weak profiles: ${weakProfiles
        .map((item) => item.profile)
        .join(", ")}`,
    );
    return;
  }

  console.log("Decision: supply looks strong enough for Phase 2 Product Company Radar.");
}

async function main() {
  const jobs = await loadAuditJobs();
  const profiles = AUDIT_PROFILES.map((profile) => auditProfile(jobs, profile));
  const report = {
    generatedAt: new Date().toISOString(),
    cacheRows: jobs.length,
    auditInput: AUDIT_INPUT,
    minScore: MIN_SCORE,
    profiles,
  };

  printReport(report);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
