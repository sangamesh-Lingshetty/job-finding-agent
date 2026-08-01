require("dotenv").config();

// Report-only verification for official company career pages that expose
// JobPosting JSON-LD. It never writes cache rows, changes the registry, or
// sends a Telegram alert.
const fs = require("node:fs");
const path = require("node:path");

const {
  getLocationFit,
  getProfileRejectionReason,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const INPUT_PATH =
  process.env.OFFICIAL_JSONLD_AUDIT_INPUT ||
  path.join(process.cwd(), "data", "company-seeds", "official-jsonld-candidates.json");
const OUTPUT_PATH =
  process.env.OFFICIAL_JSONLD_AUDIT_REPORT ||
  path.join(process.cwd(), "reports", "official-jsonld-radar-audit.json");
const LIMIT = Number(process.env.OFFICIAL_JSONLD_AUDIT_LIMIT || 10);

const PROFILES = [
  {
    key: "engineering_0_4",
    label: "Engineering 0-4",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, node, react, python, qa",
    experience_level: "0-4 years",
  },
  {
    key: "senior_engineering",
    label: "Senior Engineering",
    job_role: "Software Engineer",
    keywords: "senior software engineer, staff engineer, principal engineer, backend, frontend, full stack, java, node, react, python",
    experience_level: "Senior / Manager",
  },
  {
    key: "sales_growth_0_4",
    label: "Sales/Growth 0-4",
    job_role: "Sales / Business Development",
    keywords: "sales development representative, business development representative, growth associate, marketing associate",
    experience_level: "0-4 years",
  },
].map((profile) => ({
  ...profile,
  id: `official-jsonld-audit-${profile.key}`,
  location: "India / Remote",
}));

function readCandidates() {
  const candidates = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));
  if (!Array.isArray(candidates)) {
    throw new Error("Official JSON-LD candidate input must be a JSON array.");
  }

  return candidates.slice(0, LIMIT).map((candidate) => ({
    ...candidate,
    atsType: "official_jsonld",
    atsSlug: candidate.careersUrl,
    priority: 3,
    registryStatus: "candidate",
    indiaHiring: "unverified",
    remotePolicy: "india_only_until_verified",
  }));
}

function summarizeMatch(job, profile, score) {
  const location = getLocationFit(job, profile);
  return {
    title: job.title,
    location: job.location,
    locationStatus: location.status,
    posted: job.posted,
    score,
    url: job.url,
  };
}

function profileMatches(jobs) {
  const matches = [];

  for (const profile of PROFILES) {
    for (const job of jobs) {
      if (getProfileRejectionReason(job, profile)) continue;
      const score = scoreOpportunityForUser(job, profile);
      if (score < 70) continue;
      matches.push({ profile: profile.key, ...summarizeMatch(job, profile, score) });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}

async function auditCandidate(candidate) {
  let jobs = [];
  let error = "";

  try {
    jobs = await fetchCompanyJobs(candidate);
  } catch (err) {
    error = err.message;
  }

  const radarJobs = jobs.filter(isRadarCandidate);
  const locationUser = { location: "India / Remote" };
  const indiaJobs = radarJobs.filter((job) =>
    isVerifiedLocationEligibleForUser(job, locationUser),
  );
  const matches = profileMatches(indiaJobs);
  const hasJunior = matches.some((match) =>
    ["engineering_0_4", "sales_growth_0_4"].includes(match.profile),
  );
  const hasSenior = matches.some((match) => match.profile === "senior_engineering");

  return {
    company: candidate.name,
    careersUrl: candidate.careersUrl,
    officialHosts: candidate.officialHosts,
    reason: candidate.reason,
    rawFreshJobPostings: jobs.length,
    radarJobs: radarJobs.length,
    strictIndiaJobs: indiaJobs.length,
    freshJobs: indiaJobs.filter(isFreshActiveJob).length,
    juniorMatches: matches.filter((match) =>
      ["engineering_0_4", "sales_growth_0_4"].includes(match.profile),
    ),
    seniorMatches: matches.filter((match) => match.profile === "senior_engineering"),
    decision:
      hasJunior || hasSenior
        ? "promotion_candidate_requires_manual_registry_review"
        : error
          ? "fetch_or_parse_failed"
          : jobs.length === 0
            ? "no_fresh_official_jsonld_jobs"
            : "fresh_official_jobs_not_india_role_fit",
    error,
  };
}

async function main() {
  const candidates = readCandidates();
  const results = [];

  for (const [index, candidate] of candidates.entries()) {
    const result = await auditCandidate(candidate);
    results.push(result);
    console.log(
      `${index + 1}/${candidates.length} ${result.company}: ` +
        `fresh=${result.rawFreshJobPostings} india=${result.strictIndiaJobs} ` +
        `junior=${result.juniorMatches.length} senior=${result.seniorMatches.length} ${result.decision}`,
    );
  }

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Report-only proof for direct official JobPosting JSON-LD. A positive candidate still needs an intentional registry promotion before live cache or Telegram delivery.",
    candidatesChecked: results.length,
    summary: results.reduce((totals, result) => {
      totals[result.decision] = (totals[result.decision] || 0) + 1;
      return totals;
    }, {}),
    results,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report: ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
