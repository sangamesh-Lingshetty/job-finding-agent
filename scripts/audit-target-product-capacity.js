require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  dedupeJobs,
  getFreshnessInfo,
  getProfileRejectionReason,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isStartupRadarCompany,
} = require("../frontend/lib/sources/productCompanyRadar");

const TARGETS = String(process.env.PRODUCT_CAPACITY_TARGETS || "")
  .split(",")
  .map((name) => name.trim().toLowerCase())
  .filter(Boolean);
const OUTPUT_JSON =
  process.env.PRODUCT_CAPACITY_JSON ||
  path.join(process.cwd(), "reports", "target-product-capacity-latest.json");
const OUTPUT_MD =
  process.env.PRODUCT_CAPACITY_MD ||
  path.join(process.cwd(), "reports", "target-product-capacity-latest.md");
const MIN_SCORE = Number(process.env.PRODUCT_CAPACITY_MIN_SCORE || 65);

const USERS = [
  {
    id: "software-0-4",
    label: "Software Engineer 0-4",
    job_role: "Software Engineer",
    keywords:
      "software engineer, associate software engineer, sde 1, backend, frontend, full stack, react, node, python, java, api",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "software-senior",
    label: "Software Engineer Senior",
    job_role: "Software Engineer",
    keywords:
      "senior software engineer, backend, frontend, full stack, platform, distributed systems, cloud, api, java, python, node",
    location: "India / Remote",
    experience_level: "Senior / Manager",
  },
];

function wantedCompanies() {
  if (!TARGETS.length) throw new Error("PRODUCT_CAPACITY_TARGETS is required.");
  const wanted = new Set(TARGETS);
  return PRODUCT_COMPANY_WATCHLIST.filter((company) =>
    wanted.has(String(company.name || "").toLowerCase()),
  );
}

function ageDays(job = {}) {
  const freshness = getFreshnessInfo(job);
  if (typeof freshness.posted_age_days === "number") return freshness.posted_age_days;
  if (typeof freshness.first_seen_age_days === "number") return freshness.first_seen_age_days;
  return null;
}

function passes(job, user, windowDays) {
  const age = ageDays(job);
  if (typeof age !== "number" || age > windowDays || age < -1) return false;
  if (!isVerifiedLocationEligibleForUser(job, user)) return false;
  if (getProfileRejectionReason(job, user, { skipFresh: true })) return false;
  return scoreOpportunityForUser(job, user, { skipFresh: true }) >= MIN_SCORE;
}

function summarize(jobs, user, windowDays) {
  const passed = jobs.filter((job) => passes(job, user, windowDays));
  const bucketCounts = { ProductCompanyRadar: 0, StartupRadar: 0 };
  for (const job of passed) {
    if (isStartupRadarCompany(job.company)) bucketCounts.StartupRadar += 1;
    else bucketCounts.ProductCompanyRadar += 1;
  }
  return {
    eligible: passed.length,
    companies: new Set(passed.map((job) => job.company).filter(Boolean)).size,
    bucketCounts,
    samples: passed.slice(0, 12).map((job) => ({
      company: job.company,
      title: job.title,
      location: job.location,
      posted: job.posted || "",
      source: job.source,
      url: job.url,
    })),
  };
}

async function main() {
  const companies = wantedCompanies();
  const rows = [];
  const allJobs = [];

  for (const company of companies) {
    try {
      const jobs = await fetchCompanyJobs(company);
      rows.push({ company: company.name, jobs: Array.isArray(jobs) ? jobs.length : 0, error: "" });
      allJobs.push(...(Array.isArray(jobs) ? jobs : []));
      console.log(`${company.name}: ${Array.isArray(jobs) ? jobs.length : 0}`);
    } catch (error) {
      rows.push({ company: company.name, jobs: 0, error: error?.message || String(error) });
      console.log(`${company.name}: error ${error?.message || String(error)}`);
    }
  }

  const jobs = dedupeJobs(allJobs);
  const profiles = {};
  for (const user of USERS) {
    profiles[user.id] = {
      label: user.label,
      window7d: summarize(jobs, user, 7),
      window14d: summarize(jobs, user, 14),
    };
  }

  const report = {
    generatedAt: new Date().toISOString(),
    reportOnly: true,
    companies: rows,
    uniqueJobs: jobs.length,
    profiles,
  };

  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(
    OUTPUT_MD,
    [
      `# Target Product Capacity - ${report.generatedAt.slice(0, 10)}`,
      "",
      `- Unique jobs: ${report.uniqueJobs}`,
      `- Software 0-4 7d: ${profiles["software-0-4"].window7d.eligible}`,
      `- Software 0-4 14d: ${profiles["software-0-4"].window14d.eligible}`,
      `- Senior 7d: ${profiles["software-senior"].window7d.eligible}`,
      `- Senior 14d: ${profiles["software-senior"].window14d.eligible}`,
      "",
    ].join("\n"),
  );

  console.log(JSON.stringify({
    uniqueJobs: report.uniqueJobs,
    software04_7d: profiles["software-0-4"].window7d.eligible,
    software04_14d: profiles["software-0-4"].window14d.eligible,
    senior_7d: profiles["software-senior"].window7d.eligible,
    senior_14d: profiles["software-senior"].window14d.eligible,
  }, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
