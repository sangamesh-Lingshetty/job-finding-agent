require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  formatMatchDetails,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  normalizeTerm,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchVerifiedIndiaGrowthJobs } = require("../frontend/lib/jobSources");
const {
  PRODUCT_COMPANY_WATCHLIST,
} = require("../frontend/lib/sources/productCompanyRadar");

const OUTPUT_PATH =
  process.env.VERIFIED_WEB_LEADS_REPORT ||
  path.join(process.cwd(), "reports", "verified-web-promotion-leads.json");
const LEAD_LIMIT = Number(process.env.VERIFIED_WEB_LEAD_LIMIT || 25);
const SAMPLE_LIMIT = Number(process.env.VERIFIED_WEB_SAMPLE_LIMIT || 6);

const USER = {
  id: "verified-web-promotion-software-0-4",
  job_role: process.env.VERIFIED_WEB_PROFILE_ROLE || "Software Engineer",
  keywords:
    process.env.VERIFIED_WEB_PROFILE_KEYWORDS ||
    "software engineer, backend, frontend, full stack, java, python, sde 1, associate software engineer",
  location: "India / Remote",
  experience_level: process.env.VERIFIED_WEB_PROFILE_EXPERIENCE || "0-4 years",
};

function companyKey(value = "") {
  return normalizeTerm(value)
    .replace(/\b(private|limited|pvt|ltd|inc|llc|group|technologies|technology|software|systems|labs|lab)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

const radarByCompany = new Map(
  PRODUCT_COMPANY_WATCHLIST.map((company) => [companyKey(company.name), company]),
);

function summarizeJob(job) {
  const freshness = getFreshnessInfo(job);
  const locationFit = getLocationFit(job, USER);
  const score = scoreOpportunityForUser(job, USER, { skipFresh: true });

  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    score,
    posted: job.posted || "",
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: locationFit.status,
    url: job.url,
    why: formatMatchDetails(getMatchDetails(job, USER)),
  };
}

function buildCompanyLeads(jobs) {
  const grouped = new Map();

  for (const job of jobs) {
    const key = companyKey(job.company);
    if (!key) continue;

    const entry = grouped.get(key) || {
      company: job.company,
      key,
      jobs: [],
    };
    entry.jobs.push(job);
    grouped.set(key, entry);
  }

  return [...grouped.values()]
    .map((entry) => {
      const sampleJobs = entry.jobs
        .map(summarizeJob)
        .sort((a, b) => b.score - a.score || String(b.posted).localeCompare(String(a.posted)))
        .slice(0, SAMPLE_LIMIT);
      const radarCompany = radarByCompany.get(entry.key);
      const freshJobs = sampleJobs.filter((job) =>
        ["hot", "fresh", "recent", "newly_discovered"].includes(job.freshness),
      ).length;
      const juniorJobs = sampleJobs.filter((job) =>
        /\b(associate|junior|intern|graduate|software engineer i|sde[\s-]?1|sde i|engineer i)\b/i.test(
          job.title || "",
        ),
      ).length;

      return {
        company: entry.company,
        score: Math.max(...sampleJobs.map((job) => job.score), 0),
        freshJobs,
        juniorJobs,
        totalJobs: entry.jobs.length,
        sources: [...new Set(sampleJobs.map((job) => job.source).filter(Boolean))],
        existingRadar: Boolean(radarCompany),
        existingRadarStatus: radarCompany?.registryStatus || "",
        existingAtsType: radarCompany?.atsType || "",
        existingAtsSlug: radarCompany?.atsSlug || "",
        recommendedAction: radarCompany
          ? "audit_existing_radar_entry"
          : "verify_direct_ats_now",
        sampleJobs,
      };
    })
    .filter((lead) => lead.sampleJobs.length > 0)
    .sort((a, b) => {
      if (b.juniorJobs !== a.juniorJobs) return b.juniorJobs - a.juniorJobs;
      if (b.freshJobs !== a.freshJobs) return b.freshJobs - a.freshJobs;
      if (b.score !== a.score) return b.score - a.score;
      return b.totalJobs - a.totalJobs;
    })
    .slice(0, LEAD_LIMIT);
}

async function main() {
  const jobs = await fetchVerifiedIndiaGrowthJobs([USER]);
  const topCompanyLeads = buildCompanyLeads(jobs);
  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Promotion inbox for Verified India Web leads. Feed verify_direct_ats_now rows into the existing junior-source verifier, then promote only verified direct ATS companies into ProductCompanyRadar.",
    user: USER,
    rawJobs: jobs.length,
    companyLeads: topCompanyLeads.length,
    recommendedForVerification: topCompanyLeads.filter(
      (lead) => lead.recommendedAction === "verify_direct_ats_now",
    ).length,
    existingRadarLeads: topCompanyLeads.filter(
      (lead) => lead.recommendedAction === "audit_existing_radar_entry",
    ).length,
    topCompanyLeads,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  console.log("Verified Web promotion leads");
  console.log(`Raw jobs: ${report.rawJobs}`);
  console.log(`Company leads: ${report.companyLeads}`);
  console.log(`Verify now: ${report.recommendedForVerification}`);
  console.log(`Existing radar: ${report.existingRadarLeads}`);
  for (const lead of topCompanyLeads.slice(0, 12)) {
    console.log(
      `- [${lead.recommendedAction}] ${lead.company} jobs=${lead.totalJobs} junior=${lead.juniorJobs} score=${lead.score}`,
    );
  }
  console.log(`Report: ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
