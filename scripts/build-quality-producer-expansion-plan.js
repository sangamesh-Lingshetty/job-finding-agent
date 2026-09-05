const fs = require("node:fs");
const path = require("node:path");

const { buildWatchlist } = require("./build-mission-producer-watchlist");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DATA_DIR = path.join(process.cwd(), "data", "supply-memory");

const WATCHLIST_JSON =
  process.env.QUALITY_PRODUCER_WATCHLIST_JSON ||
  path.join(REPORTS_DIR, "mission-producer-watchlist-latest.json");
const EXPANSION_JSON =
  process.env.QUALITY_PRODUCER_EXPANSION_JSON ||
  path.join(REPORTS_DIR, "verified-company-expansion-latest.json");
const DAILY_QUALITY_JSON =
  process.env.QUALITY_PRODUCER_DAILY_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.json");
const SOURCE_HEALTH_JSON =
  process.env.QUALITY_PRODUCER_SOURCE_HEALTH_JSON ||
  path.join(REPORTS_DIR, "source-health-latest.json");
const MANUAL_REMOTE_DISCOVERY_JSON =
  process.env.QUALITY_PRODUCER_MANUAL_REMOTE_JSON ||
  path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.json");

const OUTPUT_JSON =
  process.env.QUALITY_PRODUCER_PLAN_JSON ||
  path.join(REPORTS_DIR, "quality-producer-expansion-plan-latest.json");
const OUTPUT_MD =
  process.env.QUALITY_PRODUCER_PLAN_MD ||
  path.join(REPORTS_DIR, "quality-producer-expansion-plan-latest.md");
const TARGETS_JSON =
  process.env.QUALITY_PRODUCER_TARGETS_JSON ||
  path.join(DATA_DIR, "quality-producer-targets-latest.json");

const CRAWL_LIMIT = Math.max(1, Number(process.env.QUALITY_PRODUCER_CRAWL_LIMIT || 30));
const VERIFY_LIMIT = Math.max(1, Number(process.env.QUALITY_PRODUCER_VERIFY_LIMIT || 40));
const RESOLVE_LIMIT = Math.max(1, Number(process.env.QUALITY_PRODUCER_RESOLVE_LIMIT || 20));
const WATCHLIST_JSON_OVERRIDDEN = Boolean(process.env.QUALITY_PRODUCER_WATCHLIST_JSON);

const INDIA_FIRST_ATS_BONUS = {
  keka: 24,
  freshteam: 22,
  pyjamahr: 20,
  workday: 14,
  oracle_cloud: 14,
  ashby: 12,
  lever: 12,
  greenhouse: 10,
  smartrecruiters: 8,
  workable: 8,
  official_jsonld: 6,
  rippling: 6,
  kula: 6,
};

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function numberValue(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function uniqueBy(rows = [], keyFn) {
  const output = [];
  const seen = new Set();
  for (const row of rows) {
    const key = keyFn(row);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(row);
  }
  return output;
}

function shellList(values = []) {
  return values.map((value) => safeText(value, 1000)).filter(Boolean).join(",");
}

function targetFromCandidate(row = {}) {
  const atsType = safeText(row.atsType, 80).toLowerCase();
  const atsSlug = safeText(row.atsSlug, 1000);
  const name = safeText(row.name || row.company, 240);
  if (atsType && atsType !== "unknown" && atsSlug) return atsSlug;
  return name;
}

function evidenceTextFromManualLead(lead = {}) {
  return safeText(
    [
      lead.title,
      lead.location,
      lead.notes,
      lead.source,
      lead.remoteEvidence?.status,
      lead.remoteEvidence?.reason,
      lead.officialSource?.reason,
    ]
      .filter(Boolean)
      .join(" "),
    1200,
  );
}

function manualLeadToVerificationCandidate(lead = {}) {
  const officialSource = lead.officialSource || {};
  const atsType = safeText(officialSource.atsType, 80);
  const atsSlug = safeText(officialSource.atsSlug, 1000);
  const remoteStatus = safeText(lead.remoteEvidence?.status, 80);
  const discoveryEvidence = evidenceTextFromManualLead(lead);
  const isEarlyCareer = /\b(0\s*-\s*4|0\s*to\s*4|1\s*-\s*3|1\s*to\s*3|2\s*-\s*4|2\s*to\s*4|junior|associate|graduate|new grad|intern|sde\s*(i|1)|software engineer\s*(i|1))\b/i.test(
    discoveryEvidence,
  );

  if (lead.decision !== "official_ats_candidate" || !officialSource.isOfficialCandidate) return null;
  if (!atsType || !atsSlug) return null;
  if (!["remote_india", "global_possible"].includes(remoteStatus)) return null;
  if (!lead.roleEvidence) return null;

  return {
    name: safeText(lead.company, 220),
    company: safeText(lead.company, 220),
    atsType,
    atsSlug,
    careersUrl: safeText(lead.url, 1000),
    source: "manual-remote-source-discovery",
    sourceKind: safeText(lead.source, 160),
    priority: remoteStatus === "remote_india" ? 1 : 2,
    remoteIndiaConfidence: remoteStatus === "remote_india" ? "high" : "medium",
    status: "manual_api_official_ats_candidate",
    discoveryEvidence,
    jobsSeen30d: isEarlyCareer ? 1 : 0,
    qualifiedJobs30d: isEarlyCareer ? 1 : 0,
    remoteIndiaJobs30d: remoteStatus === "remote_india" ? 1 : 0,
    confidence: numberValue(lead.confidence),
  };
}

function buildManualVerificationQueue(manualDiscovery = {}) {
  const allOfficialCandidates = Array.isArray(manualDiscovery.leads)
    ? manualDiscovery.leads.filter((lead) => lead?.decision === "official_ats_candidate")
    : [];
  const leads = allOfficialCandidates.length
    ? allOfficialCandidates
    : Array.isArray(manualDiscovery.nextOfficialCandidates)
      ? manualDiscovery.nextOfficialCandidates
      : [];
  return leads.map(manualLeadToVerificationCandidate).filter(Boolean);
}

function shouldExpandWatchlistForCrawl(watchlist = {}, crawlLimit = CRAWL_LIMIT) {
  if (WATCHLIST_JSON_OVERRIDDEN) return false;
  const rowCount = Array.isArray(watchlist.rows) ? watchlist.rows.length : 0;
  const officialSurfaces = numberValue(watchlist.summary?.officialSurfaces);
  return officialSurfaces > rowCount && crawlLimit > rowCount;
}

function watchlistForPlan(watchlist = {}, { memory = null, crawlLimit = CRAWL_LIMIT } = {}) {
  if (!shouldExpandWatchlistForCrawl(watchlist, crawlLimit)) {
    return {
      watchlist,
      diagnostics: {
        watchlistExpandedFromMemory: false,
        inputRows: Array.isArray(watchlist.rows) ? watchlist.rows.length : 0,
        usedRows: Array.isArray(watchlist.rows) ? watchlist.rows.length : 0,
        officialSurfaces: numberValue(watchlist.summary?.officialSurfaces),
      },
    };
  }

  const expanded = buildWatchlist({
    memoryPath: process.env.SUPPLY_MEMORY_PATH,
    memory,
    limit: crawlLimit,
    strictLimit: Math.max(30, Number(process.env.MISSION_PRODUCER_STRICT_LIMIT || 30)),
  });
  return {
    watchlist: expanded,
    diagnostics: {
      watchlistExpandedFromMemory: true,
      inputRows: Array.isArray(watchlist.rows) ? watchlist.rows.length : 0,
      usedRows: Array.isArray(expanded.rows) ? expanded.rows.length : 0,
      officialSurfaces: numberValue(expanded.summary?.officialSurfaces || watchlist.summary?.officialSurfaces),
    },
  };
}

function scoreCrawlSurface(row = {}) {
  const missionScore = numberValue(row.missionProducerScore);
  const producerScore = numberValue(row.producerScore);
  const missionRemote = numberValue(row.missionRemoteIndiaJobs30d);
  const explicitFit = numberValue(row.explicitExperienceFitJobs30d);
  const remoteStrong = numberValue(row.remoteStrongMatches30d);
  const strong = numberValue(row.strongMatches30d);
  const freshMission = numberValue(row.fresh48hMissionJobs30d);
  const missionStrong = numberValue(row.missionStrongMatches30d);
  const newJobs = numberValue(row.newJobs30d);

  return (
    missionScore * 2 +
    producerScore +
    missionStrong * 500 +
    freshMission * 180 +
    remoteStrong * 90 +
    missionRemote * 34 +
    explicitFit * 24 +
    strong * 18 +
    newJobs * 3
  );
}

function crawlReason(row = {}) {
  if (numberValue(row.missionStrongMatches30d) > 0) return "already produced mission strong matches";
  if (numberValue(row.fresh48hMissionJobs30d) > 0) return "has fresh mission-window evidence";
  if (numberValue(row.missionRemoteIndiaJobs30d) > 0 && numberValue(row.explicitExperienceFitJobs30d) > 0) {
    return "Remote India/global-India plus explicit experience evidence";
  }
  if (numberValue(row.remoteStrongMatches30d) > 0) return "remote strong producer, needs fresh mission recrawl";
  if (numberValue(row.strongMatches30d) > 0) return "strong producer, needs remote-first proof";
  return "high producer score but mission proof is incomplete";
}

function buildCrawlTargets(watchlist = {}) {
  const rows = uniqueBy([...(watchlist.strictRows || []), ...(watchlist.rows || [])], (row) => row.surfaceId)
    .filter((row) => row.surfaceId && row.status === "verified")
    .map((row) => ({
      surfaceId: row.surfaceId,
      company: safeText(row.company, 220),
      atsType: safeText(row.atsType, 80),
      bucket: safeText(row.bucket, 120),
      tier: safeText(row.tier, 8),
      missionTier: safeText(row.missionTier, 8),
      producerScore: numberValue(row.producerScore),
      missionProducerScore: numberValue(row.missionProducerScore),
      jobsSeen30d: numberValue(row.jobsSeen30d),
      newJobs30d: numberValue(row.newJobs30d),
      strongMatches30d: numberValue(row.strongMatches30d),
      remoteStrongMatches30d: numberValue(row.remoteStrongMatches30d),
      missionRemoteIndiaJobs30d: numberValue(row.missionRemoteIndiaJobs30d),
      explicitExperienceFitJobs30d: numberValue(row.explicitExperienceFitJobs30d),
      fresh48hMissionJobs30d: numberValue(row.fresh48hMissionJobs30d),
      missionStrongMatches30d: numberValue(row.missionStrongMatches30d),
      lastCheckedAt: safeText(row.lastCheckedAt, 80),
      url: safeText(row.url, 1000),
      expansionScore: scoreCrawlSurface(row),
      reason: crawlReason(row),
    }))
    .sort((left, right) => right.expansionScore - left.expansionScore);

  return rows.slice(0, CRAWL_LIMIT);
}

function scoreVerificationCandidate(row = {}) {
  const atsType = safeText(row.atsType, 80).toLowerCase();
  const source = safeText(row.source, 240).toLowerCase();
  const confidence = safeText(row.remoteIndiaConfidence, 120).toLowerCase();
  const evidence = safeText(row.discoveryEvidence, 1200).toLowerCase();
  let score = 0;

  score += Math.max(0, 5 - numberValue(row.priority, 3)) * 20;
  score += INDIA_FIRST_ATS_BONUS[atsType] || 0;
  if (confidence === "high") score += 45;
  if (confidence === "medium") score += 20;
  if (source.includes("remote-india-product")) score += 45;
  if (source.includes("global-india-exact")) score += 34;
  if (source.includes("verified-web-direct")) score += 28;
  if (source.includes("manual-remote-source-discovery")) score += 38;
  if (source.includes("platform-official")) score += 18;
  if (/remote india|india remote|global india|worldwide remote/.test(evidence)) score += 28;
  if (/software|backend|frontend|full stack|sde|ai|machine learning/.test(evidence)) score += 24;
  if (/0-4|1-3|2-4|junior|associate|graduate|intern/.test(evidence)) score += 30;
  if (numberValue(row.jobsSeen30d) > 0) score += Math.min(40, numberValue(row.jobsSeen30d));
  if (numberValue(row.qualifiedJobs30d) > 0) score += numberValue(row.qualifiedJobs30d) * 18;
  if (numberValue(row.remoteIndiaJobs30d) > 0) score += numberValue(row.remoteIndiaJobs30d) * 24;

  return score;
}

function verificationReason(row = {}) {
  const confidence = safeText(row.remoteIndiaConfidence, 120);
  const source = safeText(row.source, 240);
  if (/manual-remote-source-discovery/i.test(source)) {
    return "manual/API official ATS lead with Remote India role evidence";
  }
  if (/remote-india-product/i.test(source)) return "remote-India product ATS seed";
  if (/global-india-exact/i.test(source)) return "global/India exact ATS seed";
  if (/verified-web-direct/i.test(source)) return "verified web winner with direct ATS candidate";
  if (/platform-official/i.test(source)) return "platform lead already resolved to official source";
  if (confidence && confidence !== "unverified") return `${confidence} remote-India confidence`;
  return "supported official ATS candidate, needs network proof";
}

function buildVerificationTargets(expansion = {}, manualDiscovery = {}) {
  const queue = [
    ...buildManualVerificationQueue(manualDiscovery),
    ...(expansion.queues?.needsNetworkVerification || []),
  ];
  return uniqueBy(queue, (row) => `${safeText(row.atsType, 80)}:${safeText(row.atsSlug || row.name, 1000)}`)
    .map((row) => ({
      company: safeText(row.name || row.company, 220),
      atsType: safeText(row.atsType, 80),
      atsSlug: safeText(row.atsSlug, 1000),
      careersUrl: safeText(row.careersUrl, 1000),
      source: safeText(row.source, 240),
      priority: numberValue(row.priority, 3),
      remoteIndiaConfidence: safeText(row.remoteIndiaConfidence, 120),
      status: safeText(row.status, 120),
      target: targetFromCandidate(row),
      expansionScore: scoreVerificationCandidate(row),
      reason: verificationReason(row),
    }))
    .sort((left, right) => right.expansionScore - left.expansionScore || left.company.localeCompare(right.company))
    .slice(0, VERIFY_LIMIT);
}

function scoreResolutionCandidate(row = {}) {
  const source = safeText(row.source, 240).toLowerCase();
  const company = safeText(row.name || row.company, 220).toLowerCase();
  const reason = safeText(row.reason || row.discoveryEvidence, 1000).toLowerCase();
  let score = 0;

  if (/role-first|visible-winner|gold/.test(source)) score += 80;
  if (/remote india|india remote|worldwide|global/.test(reason)) score += 35;
  if (/software|backend|frontend|full stack|sde|ai|engineer/.test(reason)) score += 30;
  if (/gravity|trickcv|matrix requirements|decentro|yuktee|tasklabs/.test(company)) score += 15;
  score += Math.max(0, 5 - numberValue(row.priority, 3)) * 10;

  return score;
}

function buildResolutionTargets(expansion = {}) {
  const queue = expansion.queues?.needsAtsResolution || [];
  return uniqueBy(queue, (row) => safeText(row.name || row.company, 220).toLowerCase())
    .map((row) => ({
      company: safeText(row.name || row.company, 220),
      source: safeText(row.source, 240),
      action: safeText(row.action || row.status, 180),
      reason: safeText(row.reason, 500),
      expansionScore: scoreResolutionCandidate(row),
    }))
    .sort((left, right) => right.expansionScore - left.expansionScore || left.company.localeCompare(right.company))
    .slice(0, RESOLVE_LIMIT);
}

function buildApiPlan() {
  return [
    {
      lane: "Tavily job-first web search",
      use: "highest priority discovery fuel",
      rule: "rotate many role-first ATS queries, write leads only, no job_cache",
      dailyLimit: "60-120 queries after dry-run quality stays clean",
    },
    {
      lane: "Adzuna/Jooble/FindWork/JobsPipe",
      use: "signal and company discovery, not trusted delivery",
      rule: "use fresh India role hits to backtrace official company sources",
      dailyLimit: "credit-capped probes; promote zero raw API jobs",
    },
    {
      lane: "ProductCompanyRadar official ATS",
      use: "trusted supply",
      rule: "crawl strict mission producers first, then high-signal verified candidates",
      dailyLimit: "increase coverage before adding random companies",
    },
  ];
}

function buildReport({
  watchlist = readJson(WATCHLIST_JSON, {}),
  expansion = readJson(EXPANSION_JSON, {}),
  dailyQuality = readJson(DAILY_QUALITY_JSON, {}),
  sourceHealth = readJson(SOURCE_HEALTH_JSON, {}),
  manualDiscovery = readJson(MANUAL_REMOTE_DISCOVERY_JSON, {}),
  memory = null,
} = {}) {
  const watchlistPlan = watchlistForPlan(watchlist, { memory, crawlLimit: CRAWL_LIMIT });
  const plannedWatchlist = watchlistPlan.watchlist;
  const expandedCrawlTargets = buildCrawlTargets(plannedWatchlist);
  const manualVerificationQueue = buildManualVerificationQueue(manualDiscovery);
  const verificationTargets = buildVerificationTargets(expansion, manualDiscovery);
  const resolutionTargets = buildResolutionTargets(expansion);
  const strictCrawlTargets = expandedCrawlTargets.slice(0, Math.min(16, expandedCrawlTargets.length)).map((row) => row.surfaceId);
  const verificationTargetIds = verificationTargets.map((row) => row.target).filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    activeDeliveryChanged: false,
    rule:
      "Report-only quality producer expansion plan. It ranks remote-first proven or high-signal official sources; it does not write job_cache, does not send Telegram, and does not promote random companies.",
    diagnostics: watchlistPlan.diagnostics,
    currentTruth: {
      approvedFetchableCompanies: numberValue(dailyQuality.registry?.approvedFetchableCompanies || expansion.summary?.approvedFetchableCompanies),
      directJobsScanned: numberValue(dailyQuality.gates?.scanned),
      indiaFreshnessPassed: numberValue(dailyQuality.gates?.indiaFreshnessPassed),
      zeroToFourPassed: numberValue(dailyQuality.gates?.zeroToFourPassed),
      previewVisible: numberValue(dailyQuality.finalPreview?.count),
      dailyDeliveryJobs: numberValue(dailyQuality.finalPreview?.dailyDelivery?.count || dailyQuality.finalPreview?.dailyDelivery),
      dailyRemoteJobs: numberValue(dailyQuality.finalPreview?.workModeCounts?.remote),
      sourceHealthProfilePassed: numberValue(sourceHealth.summary?.profilePassed || sourceHealth.summary?.zeroToFourPassed),
      strictMissionProducers: numberValue(plannedWatchlist.summary?.strictProducerRows),
      missionStrongProducers: numberValue(plannedWatchlist.summary?.missionStrongProducers),
      supportedCandidatesAwaitingVerification: numberValue(expansion.summary?.supportedCandidatesAwaitingVerification),
      manualRemoteOfficialCandidates: manualVerificationQueue.length,
      needsAtsResolution: numberValue(expansion.summary?.needsAtsResolution),
    },
    recommendations: {
      immediate: "Recrawl strict mission producers and top remote-strong producers in report-only mode before spending on broad APIs.",
      expansion: "Verify official ATS candidates with remote/software/0-4 evidence before adding any company to live radar.",
      discovery: "Use APIs for job-first signals; each good role hit must backtrace to official ATS before delivery.",
    },
    targetEnv: {
      strictCrawlTargets: shellList(strictCrawlTargets),
      verificationTargets: shellList(verificationTargetIds),
    },
    safeCommands: [
      "$env:SUPPLY_DIFF_WRITE_CACHE='0'",
      `$env:SUPPLY_DIFF_TARGETS='${shellList(strictCrawlTargets)}'`,
      "npm.cmd run supply:fresh:diff",
      "npm.cmd run mission:proof",
      "$env:SUPPLY_VERIFY_BATCH_CRAWL='1'",
      "$env:SUPPLY_VERIFY_BATCH_WRITE_CACHE='0'",
      `$env:SUPPLY_VERIFY_BATCH_TARGETS='${shellList(verificationTargetIds.slice(0, 20))}'`,
      "npm.cmd run supply:verify:batch",
    ],
    crawlTargets: expandedCrawlTargets,
    verificationTargets,
    resolutionTargets,
    apiPlan: buildApiPlan(),
    doNotDo: [
      "Do not promote Cutshort company-directory rows after the latest 30 -> 1 -> 0 result.",
      "Do not count onsite/hybrid broad India jobs as Remote India mission proof.",
      "Do not write raw Adzuna/Jooble/JobsPipe/Tavily rows directly to job_cache.",
      "Do not increase company count unless the source has official ATS proof or current role-first evidence.",
    ],
  };
}

function table(headers, rows) {
  if (!rows.length) return "_None._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map((value) => safeText(value, 300).replace(/\|/g, "\\|")).join(" | ")} |`),
  ].join("\n");
}

function buildMarkdown(report = {}) {
  const truth = report.currentTruth || {};
  const lines = [
    "# Quality Producer Expansion Plan",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Current Truth",
    "",
    `- Approved fetchable companies: ${truth.approvedFetchableCompanies || 0}`,
    `- Direct jobs scanned: ${truth.directJobsScanned || 0}`,
    `- India + fresh passed: ${truth.indiaFreshnessPassed || 0}`,
    `- 0-4 profile passed: ${truth.zeroToFourPassed || 0}`,
    `- Preview visible: ${truth.previewVisible || 0}`,
    `- Daily delivery jobs: ${truth.dailyDeliveryJobs || 0}`,
    `- Daily remote jobs: ${truth.dailyRemoteJobs || 0}`,
    `- Strict mission producer rows: ${truth.strictMissionProducers || 0}`,
    `- Mission strong producers: ${truth.missionStrongProducers || 0}`,
    `- Supported candidates awaiting verification: ${truth.supportedCandidatesAwaitingVerification || 0}`,
    `- Manual/API remote official candidates: ${truth.manualRemoteOfficialCandidates || 0}`,
    `- Needs ATS resolution: ${truth.needsAtsResolution || 0}`,
    "",
    "## Brutal Decision",
    "",
    "- Increase remote-first strong jobs by recrawling and expanding proven official producers, not random companies.",
    "- Use web/job APIs as signal generators only.",
    "- Every good API hit must become an official ATS/company source before it can affect users.",
    "",
    "## Crawl Now",
    "",
    table(
      ["Company", "ATS", "Bucket", "Mission Score", "Remote Strong", "Mission Remote", "0-4 Proof", "Reason"],
      (report.crawlTargets || []).slice(0, 20).map((row) => [
        row.company,
        row.atsType,
        row.bucket,
        row.missionProducerScore,
        row.remoteStrongMatches30d,
        row.missionRemoteIndiaJobs30d,
        row.explicitExperienceFitJobs30d,
        row.reason,
      ]),
    ),
    "",
    "## Verify Next Official Candidates",
    "",
    table(
      ["Company", "ATS", "Source", "Confidence", "Score", "Reason"],
      (report.verificationTargets || []).slice(0, 25).map((row) => [
        row.company,
        row.atsType,
        row.source,
        row.remoteIndiaConfidence,
        row.expansionScore,
        row.reason,
      ]),
    ),
    "",
    "## Resolve Next Companies",
    "",
    table(
      ["Company", "Source", "Action", "Score", "Reason"],
      (report.resolutionTargets || []).slice(0, 20).map((row) => [
        row.company,
        row.source,
        row.action,
        row.expansionScore,
        row.reason,
      ]),
    ),
    "",
    "## Safe Commands",
    "",
    "These commands are report-only or cache-disabled, so they do not change Telegram delivery:",
    "",
    "```powershell",
    ...(report.safeCommands || []),
    "```",
    "",
    "## API Use",
    "",
    table(
      ["Lane", "Use", "Rule", "Daily Limit"],
      (report.apiPlan || []).map((row) => [row.lane, row.use, row.rule, row.dailyLimit]),
    ),
    "",
    "## Do Not Do",
    "",
    ...(report.doNotDo || []).map((item) => `- ${item}`),
    "",
    "## Next Move",
    "",
    "- Run the safe crawl over strict mission producers first.",
    "- Verify the top official candidates next with cache writes disabled.",
    "- Only sources that produce fresh Remote India/global-India 0-4 jobs should be promoted.",
  ];

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  writeJson(OUTPUT_JSON, report);
  writeJson(TARGETS_JSON, {
    generatedAt: report.generatedAt,
    strictCrawlTargets: report.targetEnv.strictCrawlTargets.split(",").filter(Boolean),
    verificationTargets: report.targetEnv.verificationTargets.split(",").filter(Boolean),
  });
  fs.mkdirSync(path.dirname(OUTPUT_MD), { recursive: true });
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Quality producer expansion plan complete.");
  console.log(`Crawl targets: ${report.crawlTargets.length}`);
  console.log(`Verify targets: ${report.verificationTargets.length}`);
  console.log(`Resolve targets: ${report.resolutionTargets.length}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildApiPlan,
  buildCrawlTargets,
  buildManualVerificationQueue,
  buildMarkdown,
  buildReport,
  buildResolutionTargets,
  buildVerificationTargets,
  manualLeadToVerificationCandidate,
  scoreCrawlSurface,
  scoreResolutionCandidate,
  scoreVerificationCandidate,
  shouldExpandWatchlistForCrawl,
  targetFromCandidate,
  watchlistForPlan,
};
