require("dotenv").config();

const {
  getApplyWindow,
  getExperienceFit,
  getLocationFit,
  getProfileRejectionReason,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const PRIORITY_LIMIT = Number(process.env.RADAR_PRIORITY_LIMIT || 3);
const MIN_SCORE = Number(process.env.AUDIT_MIN_SCORE || 70);

const AUDIT_PROFILES = [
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
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function profileMatches(jobs, company) {
  const matches = [];

  for (const profile of AUDIT_PROFILES) {
    const user = {
      id: `audit-${company.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      ...profile,
    };

    for (const job of jobs) {
      const reason = getProfileRejectionReason(job, user);
      if (reason) continue;

      const score = scoreOpportunityForUser(job, user);
      if (score < MIN_SCORE) continue;

      matches.push({
        profile: profile.name,
        score,
        applyWindow: getApplyWindow(job, user, score).label,
        title: job.title,
        location: job.location,
      });
    }
  }

  return matches;
}

function decide(stats) {
  if (!stats.atsWorks) return "fix_ats";
  if (stats.indiaVerified === 0) return "remove_mvp";
  if (stats.earlyCareer === 0 && stats.matches === 0) return "watch_senior_heavy";
  if (stats.matches > 0) return "keep";
  if (stats.indiaVerified >= 5 && stats.earlyCareer > 0) return "keep_watch";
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

  const radarJobs = rawJobs.filter(isRadarCandidate);
  const indiaVerifiedJobs = radarJobs.filter((job) => {
    return [
      "india_verified",
      "india_remote_verified",
      "india_hybrid_verified",
      "india_onsite_verified",
      "global_india_eligible",
    ].includes(getLocationFit(job, { location: "India / Remote" }).status);
  });
  const earlyCareerJobs = indiaVerifiedJobs.filter((job) => {
    const fit = getExperienceFit(job, { experience_level: "0-2 years" });
    return fit.status === "experience_verified" || fit.status === "open_level";
  });
  const matches = profileMatches(indiaVerifiedJobs, company);
  const stats = {
    company: company.name,
    priority: company.priority,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    confidence: company.remoteIndiaConfidence,
    registryStatus: company.registryStatus,
    indiaHiring: company.indiaHiring,
    remotePolicy: company.remotePolicy,
    atsWorks: rawJobs.length > 0,
    fetched: rawJobs.length,
    engineering: radarJobs.length,
    indiaVerified: indiaVerifiedJobs.length,
    earlyCareer: earlyCareerJobs.length,
    matches: matches.length,
    decision: "",
    error,
    topMatches: matches
      .sort((a, b) => b.score - a.score)
      .slice(0, 3),
  };

  stats.decision = decide(stats);
  return stats;
}

function printReport(results) {
  console.log("\nVerified India-Hiring Company Registry Audit\n");
  console.log(`Companies checked: ${results.length}`);
  console.log(`Priority limit: ${PRIORITY_LIMIT}`);
  console.log(`Minimum score: ${MIN_SCORE}\n`);

  for (const item of results) {
    console.log(
      `${item.decision.padEnd(18)} ${item.company.padEnd(22)} fetched=${String(
        item.fetched,
      ).padStart(3)} eng=${String(item.engineering).padStart(3)} india=${String(
        item.indiaVerified,
      ).padStart(3)} early=${String(item.earlyCareer).padStart(3)} matches=${String(
        item.matches,
      ).padStart(2)} registry=${String(item.registryStatus).padEnd(10)} ats=${item.atsType}:${item.atsSlug}`,
    );

    for (const match of item.topMatches) {
      console.log(
        `  - [${match.score}] ${match.profile}: ${match.title} | ${match.location} | ${match.applyWindow}`,
      );
    }

    if (item.error) console.log(`  error: ${item.error}`);
  }

  const keep = results.filter((item) => item.decision === "keep").length;
  const keepWatch = results.filter((item) => item.decision === "keep_watch").length;
  const fixAts = results.filter((item) => item.decision === "fix_ats").length;
  const remove = results.filter((item) => item.decision === "remove_mvp").length;

  console.log(
    `\nSummary: keep=${keep}, keep_watch=${keepWatch}, fix_ats=${fixAts}, remove_mvp=${remove}`,
  );
}

async function main() {
  const companies = PRODUCT_COMPANY_WATCHLIST.filter(
    (company) => company.priority <= PRIORITY_LIMIT,
  );
  const results = [];

  for (const company of companies) {
    console.log(`Auditing ${company.name}...`);
    results.push(await auditCompany(company));
    await sleep(200);
  }

  results.sort((a, b) => {
    const decisionOrder = {
      keep: 0,
      keep_watch: 1,
      watch: 2,
      watch_senior_heavy: 3,
      fix_ats: 4,
      remove_mvp: 5,
    };
    const decisionDiff =
      (decisionOrder[a.decision] ?? 99) - (decisionOrder[b.decision] ?? 99);
    if (decisionDiff !== 0) return decisionDiff;
    return b.indiaVerified - a.indiaVerified;
  });

  printReport(results);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
