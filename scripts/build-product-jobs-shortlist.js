require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  buildUserDecisionQueue,
  dedupeJobs,
  formatMatchDetails,
  getApplyWindow,
  getEarlyCareerFit,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  getTrustBadges,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const { fetchVerifiedIndiaGrowthJobs } = require("../frontend/lib/jobSources");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const OUTPUT_JSON =
  process.env.PRODUCT_SHORTLIST_JSON ||
  path.join(process.cwd(), "reports", "product-jobs-shortlist-latest.json");
const OUTPUT_MD =
  process.env.PRODUCT_SHORTLIST_MD ||
  path.join(process.cwd(), "reports", "product-jobs-shortlist-latest.md");
const COMPANY_LIMIT = Number(process.env.PRODUCT_SHORTLIST_COMPANY_LIMIT || 80);
const CONCURRENCY = Number(process.env.PRODUCT_SHORTLIST_CONCURRENCY || 10);
const COMPANY_TIMEOUT_MS = Number(process.env.PRODUCT_SHORTLIST_COMPANY_TIMEOUT_MS || 30000);
const INCLUDE_VERIFIED_WEB = process.env.PRODUCT_SHORTLIST_INCLUDE_VERIFIED_WEB !== "0";
const PRODUCT_SHORTLIST_TOTAL_JOB_LIMIT = Number(process.env.PRODUCT_SHORTLIST_TOTAL_JOB_LIMIT || 10);

const TARGET_USER = {
  id: "product-shortlist-software-0-4",
  job_role: process.env.PRODUCT_SHORTLIST_ROLE || "Software Engineer",
  keywords:
    process.env.PRODUCT_SHORTLIST_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: process.env.PRODUCT_SHORTLIST_LOCATION || "India / Remote",
  experience_level: process.env.PRODUCT_SHORTLIST_EXPERIENCE || "0-4 years",
};

function selectApprovedCompanies() {
  return PRODUCT_COMPANY_WATCHLIST
    .filter(isApprovedRegistryCompany)
    .filter((company) => company.atsType && company.atsType !== "unknown")
    .slice(0, COMPANY_LIMIT);
}

function emptyCompanyResult(company, decision, error = "") {
  return {
    company: company.name,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    registryStatus: company.registryStatus,
    directJobs: 0,
    radarJobs: 0,
    strictIndiaJobs: 0,
    previewActiveJobs: 0,
    qualifiedJobs: 0,
    decision,
    error,
  };
}

async function fetchCompanyWithinTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(null), COMPANY_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    return { error };
  } finally {
    clearTimeout(timeoutId);
  }
}

function inspectCompanyJobs(company, jobs) {
  if (!Array.isArray(jobs)) {
    return {
      stats: emptyCompanyResult(
        company,
        jobs?.error ? "fetch_error" : "fetch_timeout",
        jobs?.error?.message || "",
      ),
      jobs: [],
    };
  }

  const radarJobs = jobs.filter(isRadarCandidate);
  const strictIndiaJobs = radarJobs.filter(isStrictIndiaCacheJob);
  const previewActiveJobs = strictIndiaJobs.filter(isPreviewActiveJob);
  const qualifiedJobs = previewActiveJobs.filter(
    (job) => !getProfileRejectionReason(job, TARGET_USER, { skipFresh: true }),
  );

  let decision = "no_qualified_0_4_jobs";
  if (qualifiedJobs.length > 0) decision = "qualified_supply";
  else if (previewActiveJobs.length > 0) decision = "preview_active_but_profile_rejected";
  else if (strictIndiaJobs.length > 0) decision = "strict_india_but_stale";
  else if (radarJobs.length > 0) decision = "role_relevant_but_not_strict_india";
  else if (jobs.length > 0) decision = "direct_jobs_but_not_relevant";
  else decision = "empty_board";

  return {
    stats: {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      registryStatus: company.registryStatus,
      directJobs: jobs.length,
      radarJobs: radarJobs.length,
      strictIndiaJobs: strictIndiaJobs.length,
      previewActiveJobs: previewActiveJobs.length,
      qualifiedJobs: qualifiedJobs.length,
      decision,
    },
    jobs: radarJobs,
  };
}

async function fetchApprovedProductJobs() {
  const companies = selectApprovedCompanies();
  const companyStats = [];
  const allRadarJobs = [];
  let cursor = 0;

  async function worker() {
    while (cursor < companies.length) {
      const index = cursor;
      cursor += 1;
      const company = companies[index];
      const fetched = await fetchCompanyWithinTimeout(company);
      const inspected = inspectCompanyJobs(company, fetched);
      companyStats.push(inspected.stats);
      allRadarJobs.push(...inspected.jobs);
      console.log(
        `${index + 1}/${companies.length} ${company.name}: direct=${inspected.stats.directJobs} strict=${inspected.stats.strictIndiaJobs} qualified=${inspected.stats.qualifiedJobs} ${inspected.stats.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));

  return {
    companies,
    companyStats: companyStats.sort((left, right) => {
      if (right.qualifiedJobs !== left.qualifiedJobs) return right.qualifiedJobs - left.qualifiedJobs;
      if (right.previewActiveJobs !== left.previewActiveJobs) {
        return right.previewActiveJobs - left.previewActiveJobs;
      }
      if (right.strictIndiaJobs !== left.strictIndiaJobs) return right.strictIndiaJobs - left.strictIndiaJobs;
      return left.company.localeCompare(right.company);
    }),
    jobs: dedupeJobs(allRadarJobs),
  };
}

function formatQueueItem(item, lane) {
  const job = item.job;
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const applyWindow = getApplyWindow(job, TARGET_USER, item.score, { skipFresh: true });
  const earlyCareer = getEarlyCareerFit(job, TARGET_USER);
  const trustBadges = getTrustBadges(job, TARGET_USER).map((badge) => badge.label);

  return {
    lane,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    posted: job.posted || "",
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    score: item.score,
    previewScore: preview.score,
    previewTier: preview.tier,
    applyWindow: applyWindow.label,
    applyWindowScore: applyWindow.score,
    applyReasons: applyWindow.reasons,
    risks: applyWindow.risks,
    roleMatch: item.roleMatch,
    experience: item.experienceFit.label,
    earlyCareerMatch: earlyCareer.matched,
    earlyCareerSignals: earlyCareer.signals,
    trustBadges,
    why: formatMatchDetails(getMatchDetails(job, TARGET_USER)),
    url: job.url,
  };
}

function summarizeQueue(queue) {
  const applyToday = queue.applyToday.map((item) => formatQueueItem(item, "Apply Today"));
  const goodBackup = queue.goodBackup.map((item) => formatQueueItem(item, "Good Backup"));
  const exploreOlder = queue.exploreOlder
    .slice(0, Math.max(0, PRODUCT_SHORTLIST_TOTAL_JOB_LIMIT - applyToday.length - goodBackup.length))
    .map((item) => formatQueueItem(item, "Explore Older"));
  const verifiedWeb = queue.verifiedWeb
    .slice(
      0,
      Math.max(
        0,
        PRODUCT_SHORTLIST_TOTAL_JOB_LIMIT - applyToday.length - goodBackup.length - exploreOlder.length,
      ),
    )
    .map((item) => formatQueueItem(item, "Verified Junior Backup"));

  return {
    totalScanned: queue.totalScanned,
    totalQualified: queue.totalQualified,
    totalRejected: queue.totalRejected,
    breakdown: queue.breakdown,
    hiddenByCompany: queue.hiddenByCompany || {},
    applyToday,
    goodBackup,
    exploreOlder,
    verifiedWeb,
    report: queue.report,
  };
}

function selectedJobIdsFromQueue(queue) {
  return new Set(
    [
      ...(queue.applyToday || []),
      ...(queue.goodBackup || []),
      ...(queue.exploreOlder || []),
      ...(queue.verifiedWeb || []),
    ]
      .map((item) => item.job?.id)
      .filter(Boolean),
  );
}

function getPreviewNearMissReason(job) {
  if (!isPreviewActiveJob(job)) return "stale";

  const rejection = getProfileRejectionReason(job, TARGET_USER, { skipFresh: true });
  if (rejection) return rejection;

  const previewScore = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true }).score;
  if (previewScore < 65) return "lowScore";

  return "laneCapacity";
}

function topRejectedJobs(jobs, selectedIds, limit = 20) {
  return dedupeJobs(jobs)
    .filter((job) => !selectedIds.has(job.id))
    .map((job) => ({
      title: job.title,
      company: job.company,
      location: job.location,
      posted: job.posted || "",
      reason: getPreviewNearMissReason(job),
      previewScore: scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true }).score,
      url: job.url,
    }))
    .sort((left, right) => right.previewScore - left.previewScore)
    .slice(0, limit);
}

async function fetchVerifiedWebJobs() {
  if (!INCLUDE_VERIFIED_WEB) return { jobs: [], error: "" };

  try {
    const jobs = await fetchVerifiedIndiaGrowthJobs([TARGET_USER]);
    return { jobs: dedupeJobs(jobs), error: "" };
  } catch (error) {
    return { jobs: [], error: error.message };
  }
}

function buildMarkdown(report) {
  const lines = [
    "# Product Jobs Shortlist",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Target",
    "",
    `- Role: ${report.targetUser.job_role}`,
    `- Experience: ${report.targetUser.experience_level}`,
    `- Location: ${report.targetUser.location}`,
    "",
    "## Outcome",
    "",
    `- Product companies checked: ${report.summary.productCompaniesChecked}`,
    `- Direct product jobs fetched: ${report.summary.directProductJobs}`,
    `- Strict India direct jobs: ${report.summary.strictIndiaDirectJobs}`,
    `- Direct preview-qualified jobs: ${report.summary.directPreviewQualified}`,
    `- Verified junior backup jobs fetched: ${report.summary.verifiedWebJobs}`,
    `- Total visible shortlist jobs: ${report.summary.visibleJobs}`,
    "",
  ];

  const sections = [
    ["Apply Today", report.shortlist.applyToday],
    ["Good Backup", report.shortlist.goodBackup],
    ["Explore Older", report.shortlist.exploreOlder],
    ["Verified Junior Backup", report.shortlist.verifiedWeb],
  ];

  for (const [title, jobs] of sections) {
    lines.push(`## ${title}`, "");
    if (jobs.length === 0) {
      lines.push("_No jobs cleared this lane._", "");
      continue;
    }

    jobs.forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company}`,
        `   - Location: ${job.location}`,
        `   - Posted: ${job.freshnessLabel || job.posted || "unknown"}`,
        `   - Score: ${job.score} | Apply window: ${job.applyWindow} ${job.applyWindowScore}/100`,
        `   - Fit: ${job.roleMatch}, ${job.experience}`,
        `   - URL: ${job.url}`,
        "",
      );
    });
  }

  lines.push("## Why The List Is This Size", "");
  const breakdown = report.shortlist.breakdown || {};
  lines.push(
    `- Stale/freshness rejected: ${breakdown.freshness || 0}`,
    `- Role rejected: ${breakdown.role || 0}`,
    `- Level rejected: ${breakdown.level || 0}`,
    `- Location rejected: ${breakdown.location || 0}`,
    `- Low-score rejected: ${breakdown.lowScore || 0}`,
    "",
  );

  const hiddenByCompany = Object.entries(report.shortlist.hiddenByCompany || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((left, right) => Number(right[1]) - Number(left[1]));

  lines.push("## Hidden For Company Diversity", "");
  if (hiddenByCompany.length === 0) {
    lines.push("_No matching jobs were hidden by the company diversity gate._", "");
  } else {
    for (const [company, count] of hiddenByCompany.slice(0, 10)) {
      lines.push(`- ${company}: ${count} matching role variant(s) hidden`);
    }
    lines.push("");
  }

  lines.push("## Strongest Near Misses", "");
  if (report.nearMisses.length === 0) {
    lines.push("_No near misses in the preview window._", "");
  } else {
    for (const job of report.nearMisses.slice(0, 10)) {
      lines.push(
        `- ${job.title} - ${job.company} | ${job.reason} | ${job.location} | ${job.posted}`,
      );
    }
    lines.push("");
  }

  lines.push(
    "## Rule",
    "",
    "Direct ProductCompanyRadar jobs remain the premium list. Verified Junior Backup jobs are strict 14-day researched junior leads; they stay in a separate lane until direct ATS proof promotes the company.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function writeReports(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  console.log("Product Jobs Shortlist");
  console.log(
    `Target: ${TARGET_USER.job_role} | ${TARGET_USER.experience_level} | ${TARGET_USER.location}`,
  );

  const [product, verifiedWeb] = await Promise.all([
    fetchApprovedProductJobs(),
    fetchVerifiedWebJobs(),
  ]);
  const directQueue = buildUserDecisionQueue(product.jobs, TARGET_USER, {
    freshnessWindow: "preview",
    applyTodayLimit: 5,
    goodBackupLimit: 5,
    exploreOlderLimit: 5,
    maxPerCompany: 1,
  });
  const fullQueue = buildUserDecisionQueue([...product.jobs, ...verifiedWeb.jobs], TARGET_USER, {
    freshnessWindow: "preview",
    applyTodayLimit: 5,
    goodBackupLimit: 5,
    exploreOlderLimit: 5,
    verifiedWebLimit: 10,
    maxPerCompany: 1,
  });
  const shortlist = summarizeQueue(fullQueue);
  const selectedIds = selectedJobIdsFromQueue(fullQueue);
  const directStrictIndia = product.jobs.filter(isStrictIndiaCacheJob);

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Live best-jobs product shortlist for the 0-4 India Software Engineer lane. Uses approved ProductCompanyRadar first and fills remaining slots with strict 14-day Verified Junior Backup.",
    targetUser: TARGET_USER,
    summary: {
      productCompaniesChecked: product.companies.length,
      directProductJobs: product.jobs.length,
      strictIndiaDirectJobs: directStrictIndia.length,
      directPreviewQualified: directQueue.totalQualified,
      verifiedWebJobs: verifiedWeb.jobs.length,
      verifiedWebError: verifiedWeb.error,
      visibleJobs:
        shortlist.applyToday.length +
        shortlist.goodBackup.length +
        shortlist.exploreOlder.length +
        shortlist.verifiedWeb.length,
    },
    shortlist,
    directOnlyShortlist: summarizeQueue(directQueue),
    nearMisses: topRejectedJobs(product.jobs, selectedIds),
    companyStats: product.companyStats,
  };

  writeReports(report);

  console.log("\nProduct Shortlist Summary");
  console.table({
    companies: report.summary.productCompaniesChecked,
    directJobs: report.summary.directProductJobs,
    strictIndiaDirectJobs: report.summary.strictIndiaDirectJobs,
    directQualified: report.summary.directPreviewQualified,
    verifiedWebJobs: report.summary.verifiedWebJobs,
    visibleJobs: report.summary.visibleJobs,
  });
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
}).then(() => {
  process.exit(0);
});
