const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DAILY_QUALITY_JSON =
  process.env.GOLD_SOURCE_DAILY_QUALITY_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.json");
const BACKTRACE_QUEUE_JSON =
  process.env.GOLD_SOURCE_BACKTRACE_QUEUE_JSON ||
  path.join(REPORTS_DIR, "visible-winner-official-backtrace-queue-latest.json");
const OUTPUT_JSON =
  process.env.GOLD_SOURCE_RESOLVER_JSON ||
  path.join(REPORTS_DIR, "gold-source-resolver-latest.json");
const OUTPUT_MD =
  process.env.GOLD_SOURCE_RESOLVER_MD ||
  path.join(REPORTS_DIR, "gold-source-resolver-latest.md");

const GOLD_SOURCE_POLICY = {
  promise:
    "Get more strong fresh India/global-remote jobs without becoming another job board.",
  sourceOrder: [
    "Direct company ATS / official careers",
    "Verified startup platform source",
    "Report-only discovery signal",
  ],
  hardRule:
    "Never promote a board/platform row as Direct ATS until an official company/ATS source passes the same gates.",
  dailyLoop:
    "daily verified winner -> official careers/ATS resolver -> scout gate -> ProductCompanyRadar promotion",
};

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function safeText(value = "", limit = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function normalize(value = "") {
  return safeText(value, 500)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function compactKey(company = "", title = "") {
  return `${normalize(company)}:${normalize(title)}`;
}

function getPostedAgeDays(value) {
  const text = safeText(value, 80);
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return null;
  const postedTime = new Date(`${text.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(postedTime)) return null;
  return Math.floor((Date.now() - postedTime) / 86400000);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function deliveryJobsFromDailyReport(dailyReport = {}) {
  return asArray(dailyReport.finalPreview?.dailyDelivery?.jobs);
}

function finalPreviewJobsFromDailyReport(dailyReport = {}) {
  return asArray(dailyReport.finalPreview?.jobs);
}

function buildVisibleJobIndex(dailyReport = {}) {
  const index = new Map();
  const add = (job = {}, lane = "") => {
    if (!job.company || !job.title) return;
    const row = {
      company: job.company,
      title: job.title,
      location: job.location || "",
      source: job.source || "",
      lane: lane || job.lane || "",
      posted: job.posted || "",
      workMode: job.workMode || "",
      url: job.url || "",
      score: Number(job.score || 0),
    };
    index.set(compactKey(row.company, row.title), row);
    if (!index.has(normalize(row.company))) {
      index.set(normalize(row.company), row);
    }
  };

  for (const job of finalPreviewJobsFromDailyReport(dailyReport)) add(job, job.lane || "preview");
  for (const job of deliveryJobsFromDailyReport(dailyReport)) add(job, "telegram_delivery");

  return index;
}

function findVisibleJob(row = {}, index = new Map()) {
  return (
    index.get(compactKey(row.company, row.title)) ||
    index.get(normalize(row.company)) ||
    null
  );
}

function classifyResolverAction(row = {}) {
  if (asArray(row.directAtsCandidates).length > 0) return "scout_supported_direct_ats_now";
  if (row.knownRadarCompany) return "repair_or_refresh_existing_official_source";
  if (asArray(row.officialDiscoveryUrls).length > 0) {
    return "inspect_discovered_official_urls";
  }
  return "find_official_careers_or_supported_ats";
}

function scoreResolverRow(row = {}, visibleJob = null) {
  const ageDays = getPostedAgeDays(row.posted);
  let score = Number(row.priorityScore || 0);
  if (visibleJob?.lane === "telegram_delivery") score += 120;
  else if (visibleJob) score += 60;
  if (/remote/i.test(`${row.location} ${visibleJob?.workMode || ""}`)) score += 60;
  if (/worldwide|global/i.test(row.location || "")) score += 20;
  if (row.knownRadarCompany) score += 35;
  if (asArray(row.directAtsCandidates).length) score += 80;
  if (asArray(row.officialDiscoveryUrls).length) score += 35;
  if (ageDays !== null && ageDays <= 2) score += 35;
  else if (ageDays !== null && ageDays <= 7) score += 25;
  else if (ageDays !== null && ageDays > 14) score -= 60;
  if (/intern|associate|junior|sde|software engineer i|0-4|1-3|no experience/i.test(
    `${row.title} ${row.reason || ""}`,
  )) {
    score += 20;
  }
  return score;
}

function buildResolverRow(row = {}, visibleIndex = new Map()) {
  const visibleJob = findVisibleJob(row, visibleIndex);
  const action = classifyResolverAction(row);
  const searchQueries = asArray(row.searchQueries).slice(0, 4);
  return {
    company: row.company,
    title: row.title,
    location: row.location,
    posted: row.posted,
    source: row.source,
    roleUrl: row.roleUrl,
    currentLane: visibleJob?.lane || "",
    currentWorkMode: visibleJob?.workMode || "",
    currentVisibleSource: visibleJob?.source || "",
    knownRadarCompany: row.knownRadarCompany || null,
    directAtsCandidates: asArray(row.directAtsCandidates),
    officialDiscoveryUrls: asArray(row.officialDiscoveryUrls),
    action,
    resolverScore: scoreResolverRow(row, visibleJob),
    promotionAllowedNow: action === "scout_supported_direct_ats_now",
    promotionBlockedReason:
      action === "scout_supported_direct_ats_now"
        ? ""
        : "Needs official company/ATS proof before ProductCompanyRadar promotion.",
    searchQueries,
  };
}

function buildGoldSourceResolverReport(options = {}) {
  const dailyReport = options.dailyReport || readJson(DAILY_QUALITY_JSON, {});
  const backtraceReport = options.backtraceReport || readJson(BACKTRACE_QUEUE_JSON, {});
  const visibleIndex = buildVisibleJobIndex(dailyReport);
  const resolverRows = asArray(backtraceReport.queue)
    .map((row) => buildResolverRow(row, visibleIndex))
    .sort((left, right) => {
      if (right.resolverScore !== left.resolverScore) {
        return right.resolverScore - left.resolverScore;
      }
      return safeText(right.posted, 80).localeCompare(safeText(left.posted, 80));
    });

  const actionCounts = resolverRows.reduce((acc, row) => {
    acc[row.action] = (acc[row.action] || 0) + 1;
    return acc;
  }, {});
  const deliveryCompanies = new Set(
    deliveryJobsFromDailyReport(dailyReport).map((job) => normalize(job.company)).filter(Boolean),
  );

  return {
    generatedAt: options.generatedAt || new Date().toISOString(),
    policy: GOLD_SOURCE_POLICY,
    bottleneck:
      "The agent has good verified remote jobs, but too few are converted into permanent official company/ATS sources.",
    targetOutcome:
      "Convert the highest-scoring verified remote winners into direct monitored company sources, then keep only sources that pass daily gates.",
    currentSupply: {
      previewJobs: Number(dailyReport.finalPreview?.count || 0),
      telegramJobs: Number(dailyReport.finalPreview?.dailyDelivery?.count || 0),
      telegramDirectJobs: Number(dailyReport.finalPreview?.dailyDelivery?.directCount || 0),
      telegramVerifiedSourceJobs: Number(
        dailyReport.finalPreview?.dailyDelivery?.verifiedSourceTopUpCount || 0,
      ),
      approvedFetchableCompanies: Number(dailyReport.registry?.approvedFetchableCompanies || 0),
      gapTo500: Number(dailyReport.registry?.gapTo500 || 0),
    },
    summary: {
      backtraceRows: resolverRows.length,
      telegramWinnerRows: resolverRows.filter((row) =>
        deliveryCompanies.has(normalize(row.company)),
      ).length,
      scoutNowRows: resolverRows.filter((row) => row.action === "scout_supported_direct_ats_now")
        .length,
      knownRadarRepairRows: resolverRows.filter(
        (row) => row.action === "repair_or_refresh_existing_official_source",
      ).length,
      manualOfficialResolveRows: resolverRows.filter(
        (row) => row.action === "find_official_careers_or_supported_ats",
      ).length,
      actionCounts,
    },
    topGoldTargets: resolverRows.slice(0, 10),
    nextCommands: {
      buildBacktraceQueue: "npm.cmd run junior:visible-backtrace",
      scoutPromotableOnly:
        "When topGoldTargets contains scout_supported_direct_ats_now rows, run npm.cmd run radar:scout with those companies only.",
      dailyMeasurement: "npm.cmd run quality:daily",
    },
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Gold Source Resolver",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.policy.hardRule,
    "",
    "## Bottleneck",
    "",
    report.bottleneck,
    "",
    "## Current Supply",
    "",
    `- Preview jobs: ${report.currentSupply.previewJobs}`,
    `- Telegram jobs: ${report.currentSupply.telegramJobs}`,
    `- Telegram Direct ATS jobs: ${report.currentSupply.telegramDirectJobs}`,
    `- Telegram Verified Source jobs: ${report.currentSupply.telegramVerifiedSourceJobs}`,
    `- Approved fetchable companies: ${report.currentSupply.approvedFetchableCompanies}`,
    `- Gap to 500: ${report.currentSupply.gapTo500}`,
    "",
    "## Resolver Summary",
    "",
    `- Backtrace rows: ${report.summary.backtraceRows}`,
    `- Telegram winner rows in resolver: ${report.summary.telegramWinnerRows}`,
    `- Scout-now rows: ${report.summary.scoutNowRows}`,
    `- Known radar repair rows: ${report.summary.knownRadarRepairRows}`,
    `- Manual official resolve rows: ${report.summary.manualOfficialResolveRows}`,
    `- Action mix: ${JSON.stringify(report.summary.actionCounts)}`,
    "",
    "## Top Gold Targets",
    "",
  ];

  if (!report.topGoldTargets?.length) {
    lines.push("_No resolver targets available._", "");
  } else {
    for (const row of report.topGoldTargets) {
      lines.push(
        `- ${row.company}: ${row.title} | ${row.location || "location_unknown"} | score=${row.resolverScore} | ${row.action}`,
      );
      if (row.currentLane) {
        lines.push(`  - Current lane: ${row.currentLane} (${row.currentVisibleSource || "source_unknown"})`);
      }
      if (row.knownRadarCompany) {
        lines.push(
          `  - Known official source: ${row.knownRadarCompany.atsType}:${row.knownRadarCompany.atsSlug}`,
        );
      }
      if (row.promotionBlockedReason) {
        lines.push(`  - Blocked: ${row.promotionBlockedReason}`);
      }
      for (const query of row.searchQueries.slice(0, 2)) {
        lines.push(`  - Search: ${query}`);
      }
    }
    lines.push("");
  }

  lines.push(
    "## Next Move",
    "",
    "Resolve the top Telegram winner companies first. Add only official ATS/company URLs, then run Radar Scout. Do not add raw board rows to ProductCompanyRadar.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function writeGoldSourceResolverReport(options = {}) {
  const report = buildGoldSourceResolverReport(options);
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  return report;
}

function main() {
  const report = writeGoldSourceResolverReport();
  console.log(`Gold targets: ${report.topGoldTargets.length}`);
  console.log(`Telegram winner rows: ${report.summary.telegramWinnerRows}`);
  console.log(`Scout-now rows: ${report.summary.scoutNowRows}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildGoldSourceResolverReport,
  buildResolverRow,
  scoreResolverRow,
  writeGoldSourceResolverReport,
};
