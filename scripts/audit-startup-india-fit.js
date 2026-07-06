const fs = require("node:fs");
const path = require("node:path");

const {
  formatMatchDetails,
  getFreshnessBucket,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  isFreshActiveJob,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const INPUT_PATH =
  process.env.STARTUP_ATS_SUMMARY ||
  path.join(process.cwd(), "reports", "startup-ats-verification-summary.json");
const OUTPUT_PATH =
  process.env.REPORT_PATH || path.join(process.cwd(), "reports", "startup-india-fit-audit.json");
const LIMIT = Number(process.env.COMPANY_LIMIT || 200);
const OFFSET = Number(process.env.COMPANY_OFFSET || 0);
const MIN_SCORE = Number(process.env.AUDIT_MIN_SCORE || 70);

const STRICT_LOCATION_STATUSES = new Set([
  "india_verified",
  "india_remote_verified",
  "india_hybrid_verified",
  "india_onsite_verified",
  "global_india_eligible",
]);

const PROFILES = [
  {
    key: "software",
    name: "Software Engineer",
    job_role: "Software Engineer",
    keywords: ["software engineer", "backend", "frontend", "full stack", "api", "python", "java"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "backend",
    name: "Backend",
    job_role: "Backend Engineer",
    keywords: ["backend", "api", "node", "java", "python", "distributed systems"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "frontend",
    name: "Frontend",
    job_role: "Frontend Engineer",
    keywords: ["frontend", "react", "javascript", "typescript", "next.js"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "ai_ml",
    name: "AI / ML",
    job_role: "AI / ML Engineer",
    keywords: ["ai", "ml", "machine learning", "llm", "python"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "sales",
    name: "Sales / BD",
    job_role: "Sales / Business Development",
    keywords: ["sales", "account executive", "business development", "saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "marketing",
    name: "Marketing / Growth",
    job_role: "Marketing / Growth",
    keywords: ["marketing", "growth", "product marketing", "content", "seo"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadVerifiedCompanies() {
  if (!fs.existsSync(INPUT_PATH)) {
    throw new Error(`Missing startup ATS summary: ${INPUT_PATH}`);
  }

  const summary = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));
  return (summary.verifiedAts || []).slice(OFFSET, OFFSET + LIMIT).map((row) => ({
    name: row.company,
    atsType: row.atsType,
    atsSlug: row.atsSlug,
    careersUrl: row.careersUrl,
    priority: 3,
    registryStatus: "watch",
    indiaHiring: "possible",
    remotePolicy: "india_only_until_verified",
  }));
}

function getStrongMatches(jobs, profile) {
  const user = {
    id: `startup-fit-${profile.key}`,
    ...profile,
  };

  return jobs
    .map((job) => {
      const reason = getProfileRejectionReason(job, user);
      if (reason) return null;
      const score = scoreOpportunityForUser(job, user);
      if (score < MIN_SCORE) return null;
      const locationFit = getLocationFit(job, user);

      return {
        profile: profile.name,
        score,
        title: job.title,
        company: job.company,
        location: job.location,
        locationStatus: locationFit.status,
        freshness: getFreshnessBucket(job),
        posted: job.posted || "",
        url: job.url,
        why: formatMatchDetails(getMatchDetails(job, user)),
      };
    })
    .filter(Boolean);
}

function recommend(stats) {
  if (stats.strictIndiaEligible >= 5 && stats.strongMatches >= 5) return "promote_candidate";
  if (stats.strictIndiaEligible >= 5) return "watch_candidate";
  if (stats.strictIndiaEligible >= 1 && stats.strongMatches >= 1) return "watch_candidate";
  if (stats.strictIndiaEligible >= 1) return "ranking_review";
  if (stats.noRestrictionRemote >= 3 && stats.strongMatches >= 1) return "manual_review";
  if (stats.rawJobs > 0) return "jobs_exist_not_india_fit";
  return "no_jobs";
}

async function auditCompany(company) {
  let rawJobs = [];
  let error = "";

  try {
    rawJobs = await fetchCompanyJobs(company);
  } catch (err) {
    error = err.message;
  }

  const roleRelevant = rawJobs.filter(isRadarCandidate);
  const strictJobs = [];
  const noRestrictionRemoteJobs = [];

  for (const job of roleRelevant) {
    const locationFit = getLocationFit(job, { location: "India / Remote" });
    if (STRICT_LOCATION_STATUSES.has(locationFit.status)) {
      strictJobs.push({ ...job, location_status: locationFit.status });
    } else if (locationFit.status === "no_restriction_remote") {
      noRestrictionRemoteJobs.push({ ...job, location_status: locationFit.status });
    }
  }

  const strongMatches = PROFILES.flatMap((profile) => getStrongMatches(strictJobs, profile)).sort(
    (a, b) => b.score - a.score,
  );
  const strongByProfile = PROFILES.reduce((acc, profile) => {
    acc[profile.key] = strongMatches.filter((match) => match.profile === profile.name).length;
    return acc;
  }, {});
  const strictByLocation = strictJobs.reduce((acc, job) => {
    acc[job.location_status] = (acc[job.location_status] || 0) + 1;
    return acc;
  }, {});

  const stats = {
    company: company.name,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    rawJobs: rawJobs.length,
    roleRelevant: roleRelevant.length,
    strictIndiaEligible: strictJobs.length,
    noRestrictionRemote: noRestrictionRemoteJobs.length,
    freshActive: strictJobs.filter(isFreshActiveJob).length,
    strictByLocation,
    strongMatches: strongMatches.length,
    strongByProfile,
    recommendation: "",
    sampleStrictJobs: strictJobs.slice(0, 8).map((job) => ({
      title: job.title,
      location: job.location,
      locationStatus: job.location_status,
      freshness: getFreshnessBucket(job),
      posted: job.posted || "",
      url: job.url,
    })),
    topMatches: strongMatches.slice(0, 8),
    sampleNoRestrictionRemote: noRestrictionRemoteJobs.slice(0, 5).map((job) => ({
      title: job.title,
      location: job.location,
      url: job.url,
    })),
    error,
  };

  stats.recommendation = recommend(stats);
  return stats;
}

function printReport(results) {
  const summary = results.reduce((acc, item) => {
    acc[item.recommendation] = (acc[item.recommendation] || 0) + 1;
    return acc;
  }, {});

  console.log("\nStartup India-Fit Audit\n");
  console.log(`Companies checked: ${results.length}`);
  console.log(`Minimum score: ${MIN_SCORE}`);
  console.log(`Summary: ${JSON.stringify(summary)}`);
  console.log("");

  for (const item of results) {
    console.log(
      `${item.recommendation.padEnd(22)} ${item.company.padEnd(24)} raw=${String(
        item.rawJobs,
      ).padStart(3)} role=${String(item.roleRelevant).padStart(3)} strict=${String(
        item.strictIndiaEligible,
      ).padStart(3)} openRemote=${String(item.noRestrictionRemote).padStart(
        3,
      )} strong=${String(item.strongMatches).padStart(3)} fresh=${String(item.freshActive).padStart(3)}`,
    );

    for (const match of item.topMatches.slice(0, 3)) {
      console.log(
        `  - [${match.score}] ${match.profile}: ${match.title} | ${match.location} | ${match.locationStatus} | ${match.freshness}`,
      );
    }
    if (!item.topMatches.length) {
      for (const job of item.sampleStrictJobs.slice(0, 3)) {
        console.log(
          `  - strict: ${job.title} | ${job.location} | ${job.locationStatus} | ${job.freshness}`,
        );
      }
    }
    if (item.error) console.log(`  error: ${item.error}`);
  }
}

async function main() {
  const companies = loadVerifiedCompanies();
  const results = [];

  for (const company of companies) {
    console.log(`Auditing ${company.name}...`);
    results.push(await auditCompany(company));
    await sleep(200);
  }

  results.sort((a, b) => {
    const order = {
      promote_candidate: 0,
      watch_candidate: 1,
      manual_review: 2,
      ranking_review: 3,
      jobs_exist_not_india_fit: 4,
      no_jobs: 5,
    };
    const orderDiff = (order[a.recommendation] ?? 99) - (order[b.recommendation] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return (
      b.strongMatches - a.strongMatches ||
      b.strictIndiaEligible - a.strictIndiaEligible ||
      b.rawJobs - a.rawJobs
    );
  });

  const report = {
    generatedAt: new Date().toISOString(),
    input: INPUT_PATH,
    minScore: MIN_SCORE,
    companiesChecked: companies.length,
    results,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  printReport(results);
  console.log(`\nReport written: ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
