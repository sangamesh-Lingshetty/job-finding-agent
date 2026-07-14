require("dotenv").config();

const fs = require("fs");
const path = require("path");
const {
  CONFIG,
  dedupeJobs,
  formatMatchDetails,
  getApplyWindow,
  getExperienceFit,
  getFreshnessBucket,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  getStackMatchWeight,
  isDirectAtsJob,
  isFreshActiveJob,
  isRoleEligibleForUser,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchProductCompanyJobs } = require("../frontend/lib/sources/productCompanyRadar");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const AUDIT_INPUT = process.env.AUDIT_INPUT || "radar-live";
const PAGE_SIZE = 1000;
const MAX_ROWS = Number(process.env.AUDIT_MAX_ROWS || 10000);
const MIN_NEAR_SCORE = Number(process.env.NEAR_MATCH_MIN_SCORE || 68);
const MAX_NEAR_SCORE = Number(process.env.NEAR_MATCH_MAX_SCORE || 75);
const MIN_APPLY_WINDOW_SCORE = Number(process.env.NEAR_MATCH_MIN_APPLY_WINDOW || 65);
const MAX_RESULTS_PER_PROFILE = Number(process.env.NEAR_MATCH_LIMIT || 20);
const REQUEST_TIMEOUT_MS = Number(process.env.AUDIT_REQUEST_TIMEOUT_MS || 20000);
const REPORT_JSON = path.join(process.cwd(), "reports", "near-match-review-queue.json");
const REPORT_MD = path.join(process.cwd(), "reports", "near-match-review-queue.md");

const JUNIOR_FRIENDLY_PROFILES = [
  {
    name: "Full Stack Node AWS LLM 0-4",
    job_role: "Full Stack Engineer",
    keywords: ["nodejs", "node", "express", "aws", "llm", "database", "javascript"],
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
];

if (AUDIT_INPUT !== "radar-live" && (!SUPABASE_URL || !SUPABASE_KEY)) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required for cache near-match audits.");
}

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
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
        ...headers(),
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

    if (!Array.isArray(page) || !page.length) break;

    rows.push(...page);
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

  throw new Error("AUDIT_INPUT must be one of: cache, radar-cache, radar-live.");
}

function summarizeGate(job, user) {
  const rejection = getProfileRejectionReason(job, user);
  const score = scoreOpportunityForUser(job, user);
  const experience = getExperienceFit(job, user);
  const location = getLocationFit(job, user);
  const stackWeight = getStackMatchWeight(job, user);
  const roleEligible = isRoleEligibleForUser(job, user);
  const applyWindow = getApplyWindow(job, user, score || MIN_NEAR_SCORE, {
    skipFresh: true,
  });

  return {
    rejection,
    score,
    experience,
    location,
    stackWeight,
    roleEligible,
    applyWindow,
  };
}

function qualifiesAsNearMatch(job, user, gate) {
  if (!isVerifiedLocationEligibleForUser(job, user)) return false;
  if (!isDirectAtsJob(job)) return false;
  if (!isFreshActiveJob(job)) return false;
  if ((gate.applyWindow?.score || 0) < MIN_APPLY_WINDOW_SCORE) return false;

  const juniorLevel =
    gate.experience.status === "experience_verified" ||
    gate.experience.status === "open_level";

  if (!juniorLevel) return false;

  if (
    !gate.rejection &&
    gate.score >= MIN_NEAR_SCORE &&
    gate.score <= MAX_NEAR_SCORE
  ) {
    return true;
  }

  if (
    gate.rejection &&
    ["role", "stack"].includes(gate.rejection) &&
    gate.score >= 40 &&
    gate.stackWeight > 0
  ) {
    return true;
  }

  return false;
}

function buildNearMatch(job, user, gate) {
  const details = getMatchDetails(job, user);

  return {
    profile: user.name,
    score: gate.score,
    rejection: gate.rejection || "lowScore",
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    posted: job.posted || "",
    first_seen: job.first_seen || job.cached_at || "",
    freshness: getFreshnessBucket(job),
    registry_status: job.company_registry_status || "",
    experience: gate.experience.label,
    experience_reason: gate.experience.reason,
    stackWeight: gate.stackWeight,
    roleEligible: gate.roleEligible,
    applyWindow: gate.applyWindow.label,
    applyWindowScore: gate.applyWindow.score,
    why: formatMatchDetails(details),
    url: job.url,
  };
}

function auditProfile(jobs, profile) {
  const user = {
    id: `near-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    ...profile,
  };
  const nearMatches = [];
  const rejectedBreakdown = {
    stale: 0,
    location: 0,
    blocked: 0,
    role: 0,
    level: 0,
    stack: 0,
    lowScore: 0,
  };

  for (const job of jobs) {
    const gate = summarizeGate(job, user);
    if (gate.rejection) {
      rejectedBreakdown[gate.rejection] = (rejectedBreakdown[gate.rejection] || 0) + 1;
    } else if (gate.score < CONFIG.MIN_SCORE) {
      rejectedBreakdown.lowScore += 1;
    }

    if (qualifiesAsNearMatch(job, user, gate)) {
      nearMatches.push(buildNearMatch(job, user, gate));
    }
  }

  nearMatches.sort((a, b) => {
    const aStrong = Number(!a.rejection || a.rejection === "lowScore");
    const bStrong = Number(!b.rejection || b.rejection === "lowScore");
    if (bStrong !== aStrong) return bStrong - aStrong;
    if (b.applyWindowScore !== a.applyWindowScore) {
      return b.applyWindowScore - a.applyWindowScore;
    }
    if (b.score !== a.score) return b.score - a.score;
    return b.stackWeight - a.stackWeight;
  });

  return {
    profile: profile.name,
    nearMatches: nearMatches.slice(0, MAX_RESULTS_PER_PROFILE),
    rejectedBreakdown,
  };
}

function printReport(report) {
  console.log("\nJunior-Friendly Near-Match Review Queue\n");
  console.log(`Audit input: ${report.auditInput}`);
  console.log(`Rows checked: ${report.rowsChecked}`);
  console.log(`Near score band: ${MIN_NEAR_SCORE}-${MAX_NEAR_SCORE}`);
  console.log(`Minimum apply-window score: ${MIN_APPLY_WINDOW_SCORE}`);
  console.log(`Generated: ${report.generatedAt}\n`);

  for (const profile of report.profiles) {
    console.log(`== ${profile.profile} ==`);
    console.log(
      `nearMatches=${profile.nearMatches.length} | rejected location=${profile.rejectedBreakdown.location}, level=${profile.rejectedBreakdown.level}, role=${profile.rejectedBreakdown.role}, stack=${profile.rejectedBreakdown.stack}, lowScore=${profile.rejectedBreakdown.lowScore}`,
    );

    for (const item of profile.nearMatches.slice(0, 10)) {
      console.log(
        `  - [${item.score}] ${item.rejection} | ${item.title} @ ${item.company} | ${item.location} | ${item.source} | ${item.experience} | apply=${item.applyWindow}`,
      );
      console.log(`    why: ${item.why.split("\n").slice(0, 3).join(" | ")}`);
      console.log(`    url: ${item.url}`);
    }

    if (!profile.nearMatches.length) {
      console.log("  - No near matches found.");
    }

    console.log("");
  }
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(REPORT_JSON), { recursive: true });
  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  const lines = [
    "# Near-Match Review Queue",
    "",
    `Generated: ${report.generatedAt}`,
    `Audit input: ${report.auditInput}`,
    `Rows checked: ${report.rowsChecked}`,
    `Near score band: ${report.nearScoreBand}`,
    `Minimum apply-window score: ${report.minApplyWindowScore}`,
    "",
    "Purpose: find fresh, India-valid, direct ATS, 0-4/open-level jobs that are close to Telegram quality but blocked by score or profile fit.",
    "",
  ];

  for (const profile of report.profiles) {
    lines.push(`## ${profile.profile}`);
    lines.push(
      `Near matches: ${profile.nearMatches.length}; rejected location=${profile.rejectedBreakdown.location}, level=${profile.rejectedBreakdown.level}, role=${profile.rejectedBreakdown.role}, lowScore=${profile.rejectedBreakdown.lowScore}`,
    );
    lines.push("");

    if (!profile.nearMatches.length) {
      lines.push("- No near matches found.");
      lines.push("");
      continue;
    }

    for (const item of profile.nearMatches.slice(0, 10)) {
      lines.push(
        `- [${item.score}/${item.applyWindowScore}] ${item.title} @ ${item.company} | ${item.location} | ${item.experience} | ${item.rejection}`,
      );
      lines.push(`  ${item.url}`);
    }
    lines.push("");
  }

  fs.writeFileSync(REPORT_MD, `${lines.join("\n")}\n`);
  console.log(`Report saved: ${REPORT_MD}`);
}

async function main() {
  const jobs = await loadAuditJobs();
  const report = {
    generatedAt: new Date().toISOString(),
    auditInput: AUDIT_INPUT,
    rowsChecked: jobs.length,
    nearScoreBand: `${MIN_NEAR_SCORE}-${MAX_NEAR_SCORE}`,
    minApplyWindowScore: MIN_APPLY_WINDOW_SCORE,
    profiles: JUNIOR_FRIENDLY_PROFILES.map((profile) =>
      auditProfile(jobs, profile),
    ),
  };

  printReport(report);
  writeReport(report);
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
