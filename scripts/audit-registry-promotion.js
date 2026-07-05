require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  getLocationFit,
  getProfileRejectionReason,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyNameKey,
  companyKey,
  loadAllCandidateCompanies,
} = require("./lib/companySeeds");

const SOURCE = process.env.REGISTRY_SOURCE || "all";
const LIMIT = Number(process.env.COMPANY_LIMIT || 250);
const OFFSET = Number(process.env.COMPANY_OFFSET || 0);
const MIN_SCORE = Number(process.env.AUDIT_MIN_SCORE || 70);
const REPORT_PATH =
  process.env.REPORT_PATH ||
  path.join(process.cwd(), "reports", "phase6-registry-promotion.json");

const CORE_PROFILES = [
  {
    key: "remote_india_engineering_any",
    name: "Remote India Engineering",
    job_role: "Remote India Engineering",
    keywords: ["software engineer", "backend", "frontend", "ai", "data", "devops"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "software_engineer_any",
    name: "Software Engineer",
    job_role: "Software Engineer",
    keywords: ["node", "typescript", "java", "python", "react", "api", "aws"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "ai_ml_any",
    name: "AI / ML",
    job_role: "AI / ML Engineer",
    keywords: ["ai", "ml", "machine learning", "llm", "python"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "sales_any",
    name: "Sales / BD",
    job_role: "Sales / Business Development",
    keywords: ["sales", "account executive", "business development", "saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "marketing_any",
    name: "Marketing / Growth",
    job_role: "Marketing / Growth",
    keywords: ["marketing", "growth", "seo", "product marketing", "content marketing"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mergeCompanies() {
  const seedCandidates = loadAllCandidateCompanies();
  const merged = [];
  const seen = new Set();
  const seenNames = new Set();

  for (const company of [...PRODUCT_COMPANY_WATCHLIST, ...seedCandidates]) {
    const key = companyKey(company);
    const nameKey = companyNameKey(company);
    if (!key || seen.has(key) || seenNames.has(nameKey)) continue;
    seen.add(key);
    seenNames.add(nameKey);
    merged.push(company);
  }

  return merged.filter((company) => {
    if (SOURCE === "all") return true;
    if (SOURCE === "approved") {
      return ["keep", "keep_watch"].includes(company.registryStatus);
    }
    if (SOURCE === "seeds") return company.seedSource && company.seedSource !== "repo-company-registry";
    if (SOURCE === "repo_ats") return company.seedSource === "repo-company-registry";
    if (SOURCE === "candidates") return company.registryStatus === "candidate";
    return ["candidate", "watch"].includes(company.registryStatus);
  });
}

function getStrongMatches(jobs, profile) {
  const matches = [];

  for (const job of jobs) {
    const reason = getProfileRejectionReason(job, profile);
    if (reason) continue;

    const score = scoreOpportunityForUser(job, profile);
    if (score < MIN_SCORE) continue;

    matches.push({
      profile: profile.name,
      score,
      title: job.title,
      location: job.location,
      url: job.url,
    });
  }

  return matches;
}

function decide(stats) {
  if (stats.atsType === "unknown" || !stats.atsSlug) return "needs_ats";
  if (!stats.atsWorks) return "fix_ats";
  if (stats.roleRelevant === 0) return "remove_mvp";
  if (stats.indiaVerified === 0) return "remove_mvp";
  if (stats.strongMatches > 0) return "keep_watch";
  if (stats.indiaVerified >= 3) return "watch";
  return "watch";
}

async function auditCompany(company) {
  let rawJobs = [];
  let error = "";

  try {
    rawJobs = await fetchCompanyJobs(company);
  } catch (err) {
    error = err.message;
  }

  const roleRelevantJobs = rawJobs.filter(isRadarCandidate);
  const indiaVerifiedJobs = roleRelevantJobs.filter((job) => {
    return [
      "india_verified",
      "india_remote_verified",
      "india_hybrid_verified",
      "india_onsite_verified",
      "global_india_eligible",
    ].includes(getLocationFit(job, { location: "India / Remote" }).status);
  });
  const matches = CORE_PROFILES.flatMap((profile) =>
    getStrongMatches(indiaVerifiedJobs, {
      id: `phase6-${company.name}-${profile.name}`,
      ...profile,
    }),
  );
  const strongByProfile = CORE_PROFILES.reduce((counts, profile) => {
    counts[profile.key] = matches.filter((match) => match.profile === profile.name).length;
    return counts;
  }, {});
  const stats = {
    company: company.name,
    priority: company.priority,
    source: company.seedSource || "product-radar",
    currentStatus: company.registryStatus,
    suggestedStatus: "",
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    atsWorks: rawJobs.length > 0,
    fetched: rawJobs.length,
    roleRelevant: roleRelevantJobs.length,
    indiaVerified: indiaVerifiedJobs.length,
    strongMatches: matches.length,
    strongByProfile,
    error,
    topMatches: matches.sort((a, b) => b.score - a.score).slice(0, 5),
  };

  stats.suggestedStatus = decide(stats);
  return stats;
}

function printReport(results) {
  console.log("\nPhase 6 Registry Promotion Audit\n");
  console.log(`Source: ${SOURCE}`);
  console.log(`Offset: ${OFFSET}`);
  console.log(`Limit: ${LIMIT}`);
  console.log(`Companies checked: ${results.length}`);
  console.log(`Minimum score: ${MIN_SCORE}\n`);

  const summary = {};
  for (const item of results) {
    summary[item.suggestedStatus] = (summary[item.suggestedStatus] || 0) + 1;
  }

  console.log("Summary:");
  for (const [status, count] of Object.entries(summary).sort()) {
    console.log(`  ${status}: ${count}`);
  }
  console.log("");

  for (const item of results) {
    console.log(
      `${item.suggestedStatus.padEnd(18)} ${item.company.padEnd(28)} jobs=${String(
        item.fetched,
      ).padStart(3)} role=${String(item.roleRelevant).padStart(3)} india=${String(
        item.indiaVerified,
      ).padStart(3)} strong=${String(item.strongMatches).padStart(2)} ats=${item.atsType}:${
        item.atsSlug || "-"
      }`,
    );

    for (const match of item.topMatches.slice(0, 2)) {
      console.log(`  - [${match.score}] ${match.profile}: ${match.title} | ${match.location}`);
    }
    if (item.error) console.log(`  error: ${item.error}`);
  }
}

function writeReport(results) {
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: SOURCE,
        offset: OFFSET,
        limit: LIMIT,
        minScore: MIN_SCORE,
        results,
      },
      null,
      2,
    ),
  );
}

async function main() {
  const companies = mergeCompanies().slice(OFFSET, OFFSET + LIMIT);
  const results = [];

  for (const company of companies) {
    console.log(`Auditing ${company.name}...`);
    results.push(await auditCompany(company));
    await sleep(200);
  }

  results.sort((a, b) => {
    const order = {
      keep_watch: 0,
      watch: 1,
      needs_ats: 2,
      fix_ats: 3,
      remove_mvp: 4,
    };
    const diff = (order[a.suggestedStatus] ?? 99) - (order[b.suggestedStatus] ?? 99);
    if (diff !== 0) return diff;
    return b.indiaVerified - a.indiaVerified || b.roleRelevant - a.roleRelevant;
  });

  printReport(results);
  writeReport(results);
  console.log(`\nReport written: ${REPORT_PATH}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
