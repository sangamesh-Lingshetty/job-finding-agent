const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.PRODUCTION_SCOREBOARD_JSON ||
  path.join(REPORTS_DIR, "role-first-production-scoreboard-latest.json");
const OUTPUT_MD =
  process.env.PRODUCTION_SCOREBOARD_MD ||
  path.join(REPORTS_DIR, "role-first-production-scoreboard-latest.md");
const DAILY_QUALITY_JSON =
  process.env.PRODUCTION_SCOREBOARD_DAILY_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.json");
const OFFICIAL_BACKTRACE_JSON =
  process.env.PRODUCTION_SCOREBOARD_BACKTRACE_JSON ||
  path.join(REPORTS_DIR, "role-first-official-backtrace-queue-latest.json");
const VISIBLE_WINNER_BACKTRACE_JSON =
  process.env.PRODUCTION_SCOREBOARD_VISIBLE_BACKTRACE_JSON ||
  path.join(REPORTS_DIR, "visible-winner-official-backtrace-queue-latest.json");
const EXPANSION_JSON =
  process.env.PRODUCTION_SCOREBOARD_EXPANSION_JSON ||
  path.join(REPORTS_DIR, "verified-company-expansion-latest.json");
const VERIFIED_SOURCE_LABEL = "Verified Source";

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function ensureReportsDir() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeText(value = "", maxLength = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeKey(value = "") {
  return safeText(value, 300)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function companyTitleKey(company = "", title = "") {
  return `${normalizeKey(company)}:${normalizeKey(title)}`;
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function getVisibleJobs(dailyQuality = {}) {
  const preview = dailyQuality.finalPreview || {};
  if (Array.isArray(preview.jobs) && preview.jobs.length) {
    return preview.jobs;
  }

  return [
    ...asArray(preview.applyToday),
    ...asArray(preview.strongMatch),
    ...asArray(preview.exploreOlder),
    ...asArray(preview.verifiedSource),
    ...asArray(preview.verifiedBackup),
  ];
}

function getDeliveryStatus(dailyQuality = {}) {
  const preview = dailyQuality.finalPreview || {};
  const delivery = preview.dailyDelivery || {};
  const target = Number(delivery.minimumTarget || 3);
  const count = Number(delivery.count || 0);
  const directCount = Number(delivery.directCount || 0);
  const verifiedSourceTopUpCount = Number(
    delivery.verifiedSourceTopUpCount ?? delivery.verifiedBackupTopUpCount ?? 0,
  );
  const meetsMinimum = Boolean(delivery.meetsMinimum);

  let status = "delivery_floor_failed";
  if (meetsMinimum && directCount >= target) status = "direct_floor_met";
  else if (meetsMinimum && directCount > 0) status = "mixed_direct_plus_verified_source";
  else if (meetsMinimum) status = "verified_source_floor_met_direct_gap";

  return {
    target,
    count,
    meetsMinimum,
    directCount,
    verifiedBackupTopUpCount: verifiedSourceTopUpCount,
    verifiedSourceTopUpCount,
    workModeCounts: delivery.workModeCounts || {},
    status,
  };
}

function buildOfficialQueueIndex(officialBacktrace = {}) {
  const index = new Map();
  for (const row of asArray(officialBacktrace.queue)) {
    const key = companyTitleKey(row.company, row.title);
    if (key) index.set(key, row);

    const companyOnly = companyTitleKey(row.company, "");
    if (companyOnly && !index.has(companyOnly)) index.set(companyOnly, row);
  }
  return index;
}

function queueRowKey(row = {}) {
  const company = normalizeKey(row.company);
  if (!company) return "";

  const title = normalizeKey(row.title);
  return title ? `${company}:${title}` : company;
}

function mergeOfficialBacktraceQueues(...reports) {
  const seen = new Set();
  const queue = [];

  for (const report of reports) {
    for (const row of asArray(report?.queue)) {
      const key = queueRowKey(row);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      queue.push(row);
    }
  }

  return queue;
}

function isVerifiedBackupJob(job = {}) {
  const lane = safeText(job.lane).toLowerCase();
  return (
    lane === "verified backup" ||
    lane === "verified source" ||
    /verified|wellfound|cutshort|adzuna|jobicy|remotive|himalayas/i.test(
      `${job.source || ""}`,
    )
  );
}

function buildVisibleBacktraceTargets(dailyQuality = {}, officialBacktrace = {}) {
  const index = buildOfficialQueueIndex(officialBacktrace);

  return getVisibleJobs(dailyQuality)
    .filter(isVerifiedBackupJob)
    .map((job, order) => {
      const exact = index.get(companyTitleKey(job.company, job.title));
      const companyOnly = index.get(companyTitleKey(job.company, ""));
      const queueRow = exact || companyOnly || null;

      return {
        order: order + 1,
        company: safeText(job.company, 120),
        title: safeText(job.title, 180),
        location: safeText(job.location, 180),
        posted: safeText(job.posted, 80),
        source: safeText(job.source, 120),
        url: safeText(job.url, 500),
        score: Number(job.score || 0),
        workMode: safeText(job.workMode, 40),
        experience: safeText(job.experience, 80),
        inOfficialBacktraceQueue: Boolean(queueRow),
        nextAction: queueRow?.nextAction || "add_to_official_backtrace_queue",
        reason: queueRow?.reason || "visible_verified_source_needs_direct_company_source",
        priorityScore: Number(queueRow?.priorityScore || 0),
        knownRadarCompany: queueRow?.knownRadarCompany || null,
        searchQueries: asArray(queueRow?.searchQueries).slice(0, 3),
      };
    });
}

function summarizeDirectSourceHealth(dailyQuality = {}) {
  const companyStats = asArray(dailyQuality.companyStats);
  const topProfileSuppliers = companyStats
    .filter((company) => Number(company.profilePassed || 0) > 0)
    .sort((left, right) => {
      if (Number(right.profilePassed || 0) !== Number(left.profilePassed || 0)) {
        return Number(right.profilePassed || 0) - Number(left.profilePassed || 0);
      }
      return Number(right.directJobs || 0) - Number(left.directJobs || 0);
    })
    .slice(0, 8)
    .map((company) => ({
      company: company.company,
      atsType: company.atsType,
      directJobs: company.directJobs,
      indiaFreshnessPassed: company.indiaFreshnessPassed,
      profilePassed: company.profilePassed,
      decision: company.decision,
    }));

  return {
    directJobsScanned: dailyQuality.gates?.scanned || 0,
    indiaFreshnessPassed: dailyQuality.gates?.indiaFreshnessPassed || 0,
    zeroToFourPassed: dailyQuality.gates?.zeroToFourPassed || 0,
    rejectedSeniorNoisy: dailyQuality.gates?.rejectedSeniorNoisy || 0,
    fetchFailuresCount: dailyQuality.repairQueue?.fetchFailuresCount || 0,
    goodSourceNoProfile: asArray(dailyQuality.repairQueue?.goodSourceNoProfile).slice(0, 8),
    topProfileSuppliers,
  };
}

function buildNextCommands(deliveryStatus = {}, expansionSummary = {}, visibleTargets = []) {
  const commands = [
    "npm run junior:board-role-discover",
    "npm run junior:direct-source-first",
  ];

  if (visibleTargets.length) {
    commands.push("npm run production:visible-backtrace-leads");
    commands.push("npm run junior:visible-backtrace");
  }

  commands.push("npm run junior:role-first");

  if (deliveryStatus.directCount < deliveryStatus.target) {
    commands.push(
      "RADAR_SCOUT_ATS_TYPES=greenhouse,lever,ashby RADAR_SCOUT_VERIFY_OFFSET=60 RADAR_SCOUT_VERIFY_LIMIT=20 RADAR_SCOUT_APPROVED_LIMIT=0 npm run radar:scout",
    );
  }

  commands.push(
    "DAILY_QUALITY_CONCURRENCY=4 DAILY_QUALITY_COMPANY_TIMEOUT_MS=30000 DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS=45000 DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS=16000 npm run quality:daily",
  );
  commands.push("npm run production:scoreboard");

  if (Number(expansionSummary.supportedCandidatesAwaitingVerification || 0) <= 0) {
    commands.push("npm run supply:500");
  }

  return commands;
}

function buildDecision(deliveryStatus = {}, visibleTargets = []) {
  if (!deliveryStatus.meetsMinimum) {
    return "Do not launch. Delivery floor is not met; find fresh verified source jobs before source expansion.";
  }
  if (deliveryStatus.status === "direct_floor_met") {
    return "Delivery and direct moat are both healthy. Continue expansion, but do not relax gates.";
  }
  if (deliveryStatus.directCount > 0) {
    return "Delivery works with direct plus verified sources. Keep converting visible verified winners into direct sources.";
  }
  if (visibleTargets.length) {
    return "Delivery works because verified startup sources carry it today. Launchable, while direct moat work focuses on official backtrace for visible winners.";
  }
  return "Delivery works, but the direct source path is not carrying today. Run role-first discovery before more broad scouting.";
}

function buildProductionScoreboard(options = {}) {
  const dailyQuality = options.dailyQuality || readJson(DAILY_QUALITY_JSON, {});
  const officialBacktrace = options.officialBacktrace || readJson(OFFICIAL_BACKTRACE_JSON, {});
  const visibleWinnerBacktrace =
    options.visibleWinnerBacktrace || readJson(VISIBLE_WINNER_BACKTRACE_JSON, {});
  const expansionReport = options.expansionReport || readJson(EXPANSION_JSON, {});
  const generatedAt = options.generatedAt || new Date().toISOString();
  const deliveryStatus = getDeliveryStatus(dailyQuality);
  const baseOfficialQueue = asArray(officialBacktrace.queue);
  const visibleWinnerQueue = asArray(visibleWinnerBacktrace.queue);
  const mergedOfficialQueue = mergeOfficialBacktraceQueues(
    visibleWinnerBacktrace,
    officialBacktrace,
  );
  const mergedOfficialBacktrace = {
    ...officialBacktrace,
    queue: mergedOfficialQueue,
  };
  const visibleBacktraceTargets = buildVisibleBacktraceTargets(
    dailyQuality,
    mergedOfficialBacktrace,
  );
  const expansionSummary = expansionReport.summary || {};
  const officialQueue = mergedOfficialQueue;
  const directSourceHealth = summarizeDirectSourceHealth(dailyQuality);

  return {
    generatedAt,
    purpose:
      "Daily production scoreboard for role-first delivery: deliver strong jobs today from direct ATS and verified startup sources, then convert visible verified winners into official direct sources.",
    activeProductPathChanged: false,
    summary: {
      previewJobs: dailyQuality.finalPreview?.count || 0,
      deliveryFloorTarget: deliveryStatus.target,
      deliveryJobs: deliveryStatus.count,
      deliveryFloorMet: deliveryStatus.meetsMinimum,
      directDeliveryJobs: deliveryStatus.directCount,
      verifiedBackupDeliveryJobs: deliveryStatus.verifiedSourceTopUpCount,
      verifiedSourceDeliveryJobs: deliveryStatus.verifiedSourceTopUpCount,
      deliveryStatus: deliveryStatus.status,
      previewWorkModes: dailyQuality.finalPreview?.workModeCounts || {},
      approvedFetchableCompanies: dailyQuality.registry?.approvedFetchableCompanies || 0,
      gapTo500: dailyQuality.registry?.gapTo500 || expansionSummary.gapToTarget || 0,
      supportedCandidatesAwaitingVerification:
        expansionSummary.supportedCandidatesAwaitingVerification || 0,
      officialBacktraceQueueCompanies: officialQueue.length,
      baseOfficialBacktraceQueueCompanies: baseOfficialQueue.length,
      visibleWinnerOfficialBacktraceQueueCompanies: visibleWinnerQueue.length,
      visibleVerifiedBacktraceTargets: visibleBacktraceTargets.length,
      visibleTargetsAlreadyQueued: visibleBacktraceTargets.filter(
        (target) => target.inOfficialBacktraceQueue,
      ).length,
    },
    targetUser: dailyQuality.targetUser || officialBacktrace.targetUser || {},
    delivery: {
      ...deliveryStatus,
      jobs: asArray(dailyQuality.finalPreview?.dailyDelivery?.jobs),
    },
    directSourceHealth,
    verifiedBackup: {
      label: VERIFIED_SOURCE_LABEL,
      returnedJobs: dailyQuality.verifiedGrowth?.returnedJobs || 0,
      bySource: dailyQuality.verifiedGrowth?.bySource || {},
      visibleBacktraceTargets,
    },
    verifiedSource: {
      returnedJobs: dailyQuality.verifiedGrowth?.returnedJobs || 0,
      bySource: dailyQuality.verifiedGrowth?.bySource || {},
      visibleBacktraceTargets,
    },
    officialBacktrace: {
      queueCompanies: officialQueue.length,
      baseQueueCompanies: baseOfficialQueue.length,
      visibleWinnerQueueCompanies: visibleWinnerQueue.length,
      byNextAction: countBy(officialQueue, (row) => row.nextAction),
      topQueue: officialQueue.slice(0, 10),
    },
    decision: buildDecision(deliveryStatus, visibleBacktraceTargets),
    nextCommands: buildNextCommands(deliveryStatus, expansionSummary, visibleBacktraceTargets),
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Role-First Production Scoreboard",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Brutal Status",
    "",
    `- Preview jobs: ${report.summary.previewJobs}`,
    `- Daily delivery: ${report.summary.deliveryJobs}/${report.summary.deliveryFloorTarget}`,
    `- Delivery floor met: ${report.summary.deliveryFloorMet ? "yes" : "no"}`,
    `- Direct delivery jobs: ${report.summary.directDeliveryJobs}`,
    `- Verified source delivery jobs: ${report.summary.verifiedSourceDeliveryJobs}`,
    `- Delivery status: ${report.summary.deliveryStatus}`,
    `- Preview work modes: remote=${report.summary.previewWorkModes.remote || 0}, hybrid=${report.summary.previewWorkModes.hybrid || 0}, onsite=${report.summary.previewWorkModes.onsite || 0}, other=${report.summary.previewWorkModes.other || 0}`,
    `- Approved fetchable companies: ${report.summary.approvedFetchableCompanies}`,
    `- Supported candidates awaiting verification: ${report.summary.supportedCandidatesAwaitingVerification}`,
    `- Official backtrace queue companies: ${report.summary.officialBacktraceQueueCompanies}`,
    `- Base role-first queue companies: ${report.summary.baseOfficialBacktraceQueueCompanies || 0}`,
    `- Visible-winner queue companies: ${report.summary.visibleWinnerOfficialBacktraceQueueCompanies || 0}`,
    `- Visible verified source winners needing direct backtrace: ${report.summary.visibleVerifiedBacktraceTargets}`,
    `- Visible winners already in official queue: ${report.summary.visibleTargetsAlreadyQueued}`,
    "",
    "## Decision",
    "",
    report.decision,
    "",
    "## Delivery Jobs",
    "",
  ];

  const deliveryJobs = asArray(report.delivery?.jobs);
  if (!deliveryJobs.length) {
    lines.push("_No sendable jobs in the latest daily quality report._", "");
  } else {
    for (const job of deliveryJobs) {
      lines.push(
        `- ${job.company} - ${job.title} - ${job.lane || job.source} - ${job.workMode || "unknown"} - ${job.freshness || job.posted || ""}`,
      );
    }
    lines.push("");
  }

  lines.push("## Direct Source Health", "");
  lines.push(`- Direct jobs scanned: ${report.directSourceHealth.directJobsScanned}`);
  lines.push(`- India + freshness passed: ${report.directSourceHealth.indiaFreshnessPassed}`);
  lines.push(`- 0-4 profile passed: ${report.directSourceHealth.zeroToFourPassed}`);
  lines.push(`- Rejected senior/noisy: ${report.directSourceHealth.rejectedSeniorNoisy}`);
  lines.push(`- Fetch failures: ${report.directSourceHealth.fetchFailuresCount}`);
  lines.push("");

  if (report.directSourceHealth.topProfileSuppliers.length) {
    lines.push("Top direct profile suppliers:");
    for (const company of report.directSourceHealth.topProfileSuppliers) {
      lines.push(
        `- ${company.company} (${company.atsType}) - profile=${company.profilePassed}, india+fresh=${company.indiaFreshnessPassed}, direct=${company.directJobs}`,
      );
    }
    lines.push("");
  }

  lines.push("## Visible Verified Source Backtrace Targets", "");
  const targets = asArray(report.verifiedSource?.visibleBacktraceTargets);
  if (!targets.length) {
    lines.push("_No visible verified source targets to backtrace._", "");
  } else {
    for (const target of targets.slice(0, 10)) {
      lines.push(
        `- ${target.company} - ${target.title} - ${target.posted || "date_unknown"} - ${target.nextAction}`,
      );
    }
    lines.push("");
  }

  lines.push("## Official Queue Top", "");
  const queue = asArray(report.officialBacktrace?.topQueue);
  if (!queue.length) {
    lines.push("_No official backtrace queue rows._", "");
  } else {
    for (const row of queue.slice(0, 8)) {
      lines.push(
        `- ${row.company} - ${row.title} - score=${row.priorityScore || 0} - ${row.nextAction}`,
      );
    }
    lines.push("");
  }

  lines.push("## Next Commands", "");
  for (const command of report.nextCommands) {
    lines.push(`- \`${command}\``);
  }
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  ensureReportsDir();
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function main() {
  const report = buildProductionScoreboard();
  writeReport(report);
  console.log(
    [
      `Preview jobs: ${report.summary.previewJobs}`,
      `Delivery: ${report.summary.deliveryJobs}/${report.summary.deliveryFloorTarget}`,
      `Direct delivery: ${report.summary.directDeliveryJobs}`,
      `Verified source delivery: ${report.summary.verifiedSourceDeliveryJobs}`,
      `Official backtrace targets: ${report.summary.visibleVerifiedBacktraceTargets}`,
      `Report: ${OUTPUT_MD}`,
    ].join("\n"),
  );
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMarkdown,
  buildProductionScoreboard,
  buildVisibleBacktraceTargets,
  getDeliveryStatus,
  mergeOfficialBacktraceQueues,
};
