require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  formatMatchDetails,
  getApplyWindow,
  getExperienceFit,
  getFreshnessBucket,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const OUTPUT_PATH =
  process.env.JUNIOR_SUPPLY_REPORT_PATH ||
  path.join(process.cwd(), "reports", "junior-company-supply.json");
const COMPANY_LIMIT = Number(process.env.COMPANY_LIMIT || 80);
const COMPANY_OFFSET = Number(process.env.COMPANY_OFFSET || 0);
const COMPANY_SOURCE = process.env.JUNIOR_SUPPLY_SOURCE || "watchlist";
const REGISTRY_STATUSES = new Set(
  String(process.env.JUNIOR_SUPPLY_REGISTRY_STATUSES || "")
    .split(",")
    .map((status) => status.trim())
    .filter(Boolean),
);
const ATS_REPORT_FILES = String(process.env.JUNIOR_SUPPLY_ATS_REPORT_FILES || "")
  .split(",")
  .map((fileName) => fileName.trim())
  .filter(Boolean);
const INCLUDE_WATCH =
  process.env.JUNIOR_SUPPLY_INCLUDE_WATCH !== "0" &&
  process.env.JUNIOR_SUPPLY_APPROVED_ONLY !== "1";
const MIN_SCORE = Number(process.env.JUNIOR_SUPPLY_MIN_SCORE || CONFIG.MIN_SCORE || 70);
const FETCH_DELAY_MS = Number(process.env.JUNIOR_SUPPLY_FETCH_DELAY_MS || 200);
const QUIET = process.env.JUNIOR_SUPPLY_QUIET === "1";

const STRICT_LOCATION_STATUSES = new Set([
  "india_verified",
  "india_remote_verified",
  "india_hybrid_verified",
  "india_onsite_verified",
  "global_india_eligible",
]);

const JUNIOR_TITLE_TERMS = [
  "associate",
  "junior",
  "intern",
  "internship",
  "graduate",
  "new grad",
  "entry level",
  "trainee",
  "software engineer i",
  "sde i",
  "sde 1",
  "implementation engineer",
  "sales development representative",
  "business development representative",
  "inside sales associate",
  "growth associate",
  "marketing associate",
  "product support engineer",
];

const JUNIOR_PROFILES = [
  {
    key: "fresher",
    name: "Fresher / Associate Engineer",
    job_role: "Fresher / Associate Engineer",
    keywords: "java, spring, react, node, javascript, python, sql",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "software_0_4",
    name: "Software Engineer 0-4",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, node",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "backend_0_4",
    name: "Backend 0-4",
    job_role: "Backend Engineer",
    keywords: "backend, api, java, spring, node, python, sql",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "fullstack_0_4",
    name: "Full Stack 0-4",
    job_role: "Full Stack Engineer",
    keywords: "full stack, react, node, javascript, typescript, sql",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "frontend_0_4",
    name: "Frontend 0-4",
    job_role: "Frontend Engineer",
    keywords: "frontend, react, javascript, typescript, next.js",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "qa_0_4",
    name: "QA / SDET 0-4",
    job_role: "QA / SDET",
    keywords: "qa, sdet, test automation, api testing, selenium, playwright",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "sales_0_4",
    name: "Sales / BD 0-4",
    job_role: "Sales / Business Development",
    keywords: "sales development representative, business development representative, inside sales, account executive, growth",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    key: "marketing_0_4",
    name: "Marketing / Growth 0-4",
    job_role: "Marketing / Growth",
    keywords: "growth associate, marketing associate, content marketing, performance marketing, product marketing",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function includesAnyTerm(value = "", terms = []) {
  const text = String(value || "").toLowerCase();
  return terms.some((term) => text.includes(term));
}

function shouldAuditCompany(company) {
  if (!company?.atsSlug || company.atsType === "unknown" || company.atsType === "custom") {
    return false;
  }

  if (REGISTRY_STATUSES.size && !REGISTRY_STATUSES.has(company.registryStatus)) {
    return false;
  }

  if (isApprovedRegistryCompany(company)) return true;
  if (!INCLUDE_WATCH) return false;

  return (
    company.registryStatus === "watch" ||
    company.indiaHiring === "possible" ||
    company.remoteIndiaConfidence === "medium" ||
    company.remoteIndiaConfidence === "high"
  );
}

function readJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return null;
  }
}

function addReportCompany(companies, seen, company) {
  if (!company?.name || !company?.atsType || !company?.atsSlug) return;
  if (company.atsType === "unknown" || company.atsType === "custom") return;
  const key = `${company.atsType}:${company.atsSlug}`.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  companies.push({
    priority: 3,
    careersUrl: "",
    remoteIndiaConfidence: "unverified",
    registryStatus: "watch",
    indiaHiring: "possible",
    remotePolicy: "india_only_until_verified",
    ...company,
  });
}

function loadVerifiedAtsReportCompanies() {
  const reportDir = path.join(process.cwd(), "reports");
  const companies = [];
  const seen = new Set();

  const reportFiles = ATS_REPORT_FILES.length
    ? ATS_REPORT_FILES
    : fs.existsSync(reportDir)
      ? fs.readdirSync(reportDir)
      : [];

  const shouldRead = (fileName, pattern) =>
    pattern.test(fileName) && (!ATS_REPORT_FILES.length || ATS_REPORT_FILES.includes(fileName));

  if (!ATS_REPORT_FILES.length || ATS_REPORT_FILES.includes("startup-ats-verification-summary.json")) {
    const startupSummary = readJsonFile(path.join(reportDir, "startup-ats-verification-summary.json"));
    for (const row of startupSummary?.verifiedAts || []) {
      addReportCompany(companies, seen, {
        name: row.company,
        atsType: row.atsType,
        atsSlug: row.atsSlug,
        careersUrl: row.careersUrl || "",
        verificationJobs: row.jobs || 0,
        verificationReportFile: row.reportFile || "",
      });
    }
  }

  if (!fs.existsSync(reportDir)) return companies;

  for (const fileName of reportFiles) {
    if (!shouldRead(fileName, /^junior-source-ats-startup-.*\.json$/i)) continue;
    const report = readJsonFile(path.join(reportDir, fileName));
    for (const row of report?.results || []) {
      const best = (row.candidates || []).find((candidate) => candidate.works && candidate.jobs > 0);
      if (!best) continue;
      addReportCompany(companies, seen, {
        name: row.company?.name,
        atsType: best.atsType,
        atsSlug: best.atsSlug,
        careersUrl: row.company?.careersUrl || "",
        verificationJobs: best.jobs || 0,
        verificationReportFile: fileName,
      });
    }
  }

  for (const fileName of reportFiles) {
    if (!shouldRead(fileName, /^phase6-ats-startup(?:[-_]priority|[-_]leads).*\.json$/i)) continue;
    const report = readJsonFile(path.join(reportDir, fileName));
    for (const row of report?.results || []) {
      const best = (row.candidates || []).find((candidate) => candidate.works && candidate.jobs > 0);
      if (!best) continue;
      addReportCompany(companies, seen, {
        name: row.company?.name,
        atsType: best.atsType,
        atsSlug: best.atsSlug,
        careersUrl: row.company?.careersUrl || "",
        verificationJobs: best.jobs || 0,
        verificationReportFile: fileName,
      });
    }
  }

  return companies;
}

function getCompanies() {
  const sourceCompanies =
    COMPANY_SOURCE === "ats_reports"
      ? loadVerifiedAtsReportCompanies()
      : PRODUCT_COMPANY_WATCHLIST.filter(shouldAuditCompany);

  return sourceCompanies.slice(
    COMPANY_OFFSET,
    COMPANY_OFFSET + COMPANY_LIMIT,
  );
}

function scoreCompany(stats) {
  let score = 0;
  score += Math.min(35, stats.freshJuniorEligible * 12);
  score += Math.min(25, stats.juniorEligible * 4);
  score += Math.min(20, stats.strictIndiaEligible * 1.5);
  score += Math.min(10, stats.juniorTitleJobs * 3);
  score += stats.remoteIndiaJobs * 2;
  score -= Math.min(25, Math.round(stats.seniorHeavyPct / 4));
  if (stats.rawJobs === 0) score -= 20;
  if (stats.error) score -= 15;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function recommend(stats) {
  if (stats.freshJuniorEligible >= 2 && stats.companyScore >= 60) return "junior_gold";
  if (stats.juniorEligible >= 4 && stats.companyScore >= 55) return "junior_gold";
  if (stats.freshJuniorEligible >= 1 || stats.juniorEligible >= 2) return "junior_watch";
  if (stats.strictIndiaEligible >= 5 && stats.seniorHeavyPct < 70) return "junior_watch";
  if (stats.strictIndiaEligible > 0 && stats.seniorHeavyPct >= 70) return "senior_heavy";
  if (stats.rawJobs > 0) return "jobs_exist_not_junior_fit";
  return "no_jobs";
}

function summarizeJob(job, user, score = 0) {
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  const freshness = getFreshnessInfo(job);
  const applyWindow = getApplyWindow(job, user, score, { skipFresh: true });

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    locationStatus: locationFit.status,
    experience: experienceFit.label,
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    score,
    applyWindow: applyWindow.label,
    posted: job.posted || "",
    url: job.url,
    why: formatMatchDetails(getMatchDetails(job, user)),
  };
}

function evaluateJuniorMatches(jobs) {
  const bestByUrl = new Map();
  const seen = new Set();

  for (const profile of JUNIOR_PROFILES) {
    const user = { id: `junior-audit-${profile.key}`, ...profile };

    for (const job of jobs) {
      if (!job?.url) continue;
      const key = `${profile.key}:${job.url}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const reason = getProfileRejectionReason(job, user, { skipFresh: true });
      if (reason) continue;

      const score = scoreOpportunityForUser(job, user, { skipFresh: true });
      if (score < MIN_SCORE) continue;

      const existing = bestByUrl.get(job.url);
      const match = {
        profile: profile.name,
        matchedProfiles: [profile.name],
        ...summarizeJob(job, user, score),
      };

      if (!existing || score > existing.score) {
        if (existing?.matchedProfiles?.length) {
          match.matchedProfiles = Array.from(
            new Set([...existing.matchedProfiles, profile.name]),
          );
        }
        bestByUrl.set(job.url, match);
      } else {
        existing.matchedProfiles = Array.from(
          new Set([...(existing.matchedProfiles || [existing.profile]), profile.name]),
        );
      }
    }
  }

  const matches = Array.from(bestByUrl.values());
  return matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.freshness || "").localeCompare(a.freshness || "");
  });
}

async function auditCompany(company) {
  let rawJobs = [];
  let error = "";

  try {
    rawJobs = await fetchCompanyJobs(company);
  } catch (err) {
    error = err.message;
  }

  const radarJobs = rawJobs.filter(isRadarCandidate);
  const locationUser = { location: "India / Remote" };
  const strictIndiaJobs = radarJobs.filter((job) =>
    isVerifiedLocationEligibleForUser(job, locationUser),
  );
  const remoteIndiaJobs = strictIndiaJobs.filter((job) =>
    ["india_remote_verified", "global_india_eligible"].includes(
      getLocationFit(job, locationUser).status,
    ),
  );
  const juniorMatches = evaluateJuniorMatches(strictIndiaJobs);
  const freshJuniorMatches = juniorMatches.filter((match) =>
    ["hot", "fresh", "recent", "newly_discovered"].includes(match.freshness),
  );
  const juniorTitleJobs = strictIndiaJobs.filter((job) =>
    includesAnyTerm(`${job.title} ${job.description}`, JUNIOR_TITLE_TERMS),
  );
  const seniorRejected = strictIndiaJobs.filter((job) => {
    const fit = getExperienceFit(job, {
      location: "India / Remote",
      job_role: "Fresher / Associate Engineer",
      experience_level: "0-4 years",
      keywords: "java, react, node, python",
    });
    return fit.status === "experience_rejected";
  });
  const seniorHeavyPct = strictIndiaJobs.length
    ? Math.round((seniorRejected.length / strictIndiaJobs.length) * 100)
    : 0;

  const stats = {
    company: company.name,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    registryStatus: company.registryStatus,
    indiaHiring: company.indiaHiring,
    remotePolicy: company.remotePolicy,
    rawJobs: rawJobs.length,
    radarCandidates: radarJobs.length,
    strictIndiaEligible: strictIndiaJobs.length,
    remoteIndiaJobs: remoteIndiaJobs.length,
    freshStrictIndia: strictIndiaJobs.filter(isFreshActiveJob).length,
    juniorEligible: juniorMatches.length,
    freshJuniorEligible: freshJuniorMatches.length,
    juniorTitleJobs: juniorTitleJobs.length,
    seniorRejected: seniorRejected.length,
    seniorHeavyPct,
    companyScore: 0,
    recommendation: "",
    sampleJuniorJobs: juniorMatches.slice(0, 10),
    sampleFreshJuniorJobs: freshJuniorMatches.slice(0, 8),
    sampleStrictIndiaJobs: strictIndiaJobs.slice(0, 8).map((job) =>
      summarizeJob(job, {
        location: "India / Remote",
        job_role: "Fresher / Associate Engineer",
        experience_level: "0-4 years",
        keywords: "java, react, node, python",
      }),
    ),
    error,
  };

  stats.companyScore = scoreCompany(stats);
  stats.recommendation = recommend(stats);
  return stats;
}

function printReport(results) {
  const summary = results.reduce((acc, item) => {
    acc[item.recommendation] = (acc[item.recommendation] || 0) + 1;
    return acc;
  }, {});

  console.log("\nJunior company supply audit\n");
  console.log(`Companies checked: ${results.length}`);
  console.log(`Recommendations: ${JSON.stringify(summary)}`);

  for (const item of results.slice(0, 20)) {
    console.log(
      `- [${item.recommendation}] ${item.company} score=${item.companyScore} raw=${item.rawJobs} strict=${item.strictIndiaEligible} junior=${item.juniorEligible} freshJunior=${item.freshJuniorEligible} seniorHeavy=${item.seniorHeavyPct}%`,
    );

    for (const job of item.sampleJuniorJobs.slice(0, 3)) {
      console.log(`  * ${job.title} | ${job.location} | ${job.experience} | ${job.freshness}`);
    }
  }
}

function buildReport(results, partial = false) {
  return {
    generatedAt: new Date().toISOString(),
    partial,
    companySource: COMPANY_SOURCE,
    companyOffset: COMPANY_OFFSET,
    companyLimit: COMPANY_LIMIT,
    includeWatch: INCLUDE_WATCH,
    minScore: MIN_SCORE,
    profiles: JUNIOR_PROFILES.map((profile) => ({
      key: profile.key,
      role: profile.job_role,
      experience: profile.experience_level,
    })),
    summary: results.reduce((acc, item) => {
      acc[item.recommendation] = (acc[item.recommendation] || 0) + 1;
      return acc;
    }, {}),
    results,
  };
}

function writeReport(results, partial = false) {
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(buildReport(results, partial), null, 2)}\n`);
}

async function main() {
  const companies = getCompanies();
  const results = [];

  for (let index = 0; index < companies.length; index += 1) {
    const company = companies[index];
    console.log(
      `Auditing ${COMPANY_OFFSET + index + 1}/${COMPANY_OFFSET + companies.length}: ${company.name}`,
    );
    results.push(await auditCompany(company));
    results.sort((a, b) => {
      if (b.freshJuniorEligible !== a.freshJuniorEligible) {
        return b.freshJuniorEligible - a.freshJuniorEligible;
      }
      if (b.companyScore !== a.companyScore) return b.companyScore - a.companyScore;
      return b.juniorEligible - a.juniorEligible;
    });
    writeReport(results, true);
    await sleep(FETCH_DELAY_MS);
  }

  results.sort((a, b) => {
    if (b.freshJuniorEligible !== a.freshJuniorEligible) {
      return b.freshJuniorEligible - a.freshJuniorEligible;
    }
    if (b.companyScore !== a.companyScore) return b.companyScore - a.companyScore;
    return b.freshJuniorEligible - a.freshJuniorEligible;
  });

  writeReport(results, false);

  if (!QUIET) printReport(results);
  console.log(`\nReport: ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
