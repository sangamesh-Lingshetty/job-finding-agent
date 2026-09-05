require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  buildUserDecisionQueue,
  dedupeJobs,
  getFreshnessInfo,
  getLocationFit,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
} = require("../frontend/lib/jobEngine");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.PREVIEW_VISIBILITY_AUDIT_JSON ||
  path.join(REPORTS_DIR, "preview-visibility-latest.json");
const OUTPUT_MD =
  process.env.PREVIEW_VISIBILITY_AUDIT_MD ||
  path.join(REPORTS_DIR, "preview-visibility-latest.md");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CACHE_SCAN_LIMIT = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_CACHE_SCAN_LIMIT || 5000),
);
const PREVIEW_CACHE_WINDOW_DAYS = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_CACHE_WINDOW_DAYS || CONFIG.PREVIEW_MAX_JOB_AGE_DAYS || 21),
);
const TELEGRAM_CACHE_WINDOW_DAYS = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_TELEGRAM_WINDOW_DAYS || CONFIG.TELEGRAM_MAX_JOB_AGE_DAYS || 7),
);
const PREVIEW_MAX_PER_COMPANY = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_MAX_PER_COMPANY || 3),
);
const TELEGRAM_MAX_PER_COMPANY = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_TELEGRAM_MAX_PER_COMPANY || 1),
);
const TELEGRAM_MAX_JOBS = Math.max(
  1,
  Number(process.env.PREVIEW_VISIBILITY_TELEGRAM_MAX_JOBS || CONFIG.MAX_JOBS_PER_USER || 10),
);

const SOFTWARE_0_4_USER = {
  id: "preview-visibility-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, typescript, react, node, ai engineer",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const PREVIEW_REQUESTS = [
  { key: "remote", label: "Remote India", location: "Remote India" },
  {
    key: "remote_hybrid_backup",
    label: "Remote + Hybrid Backup",
    location: "India / Remote",
  },
  { key: "hybrid", label: "Hybrid India", location: "Hybrid India" },
];

function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(pathname, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      ...headers(options.prefer),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `${pathname}: ${response.status}`);
  }

  return data;
}

async function supabasePagedRequest(pathname, maxRows, pageSize = 1000) {
  const rows = [];

  for (let start = 0; start < maxRows; start += pageSize) {
    const end = Math.min(start + pageSize, maxRows) - 1;
    const page = await supabaseRequest(pathname, {
      headers: { Range: `${start}-${end}` },
    });

    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return rows;
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function increment(target, key) {
  const clean = String(key || "unknown").trim() || "unknown";
  target[clean] = (target[clean] || 0) + 1;
}

function topCounts(counts = {}, limit = 10) {
  return Object.entries(counts)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function getRequestedPreviewWorkMode(location = "") {
  const text = String(location || "").toLowerCase();
  if (text.includes("hybrid")) return "hybrid";
  if (text.includes("onsite")) return "onsite";
  if (text.includes("remote india") || text.includes("india remote")) return "remote";
  return "";
}

function getPreviewWorkMode(locationStatus = "") {
  if (
    [
      "india_remote_verified",
      "india_verified",
      "global_india_eligible",
      "no_restriction_remote",
    ].includes(locationStatus)
  ) {
    return "remote";
  }
  if (locationStatus === "india_hybrid_verified") return "hybrid";
  if (locationStatus === "india_onsite_verified") return "onsite";
  return "other";
}

function queueItemsToJobs(items = [], lane = "") {
  return items.map((item) => ({
    lane,
    id: item.job?.id || "",
    company: item.job?.company || "",
    title: item.job?.title || "",
    location: item.job?.location || "",
    source: item.job?.source || "",
    score: item.score || 0,
    workMode: getPreviewWorkMode(item.locationFit?.status),
    locationStatus: item.locationFit?.status || "",
    freshnessBucket: item.freshness?.bucket || "",
    freshnessLabel: item.freshness?.label || "",
    posted: item.job?.posted || "",
    firstSeen: item.job?.first_seen || "",
    lastSeen: item.job?.last_seen || "",
    url: item.job?.url || "",
  }));
}

function countWorkModes(rows = []) {
  const counts = { remote: 0, hybrid: 0, onsite: 0, other: 0 };
  for (const row of rows) {
    const key = row.workMode || "other";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function buildPreviewRequestAudit(rows = [], request = PREVIEW_REQUESTS[0]) {
  const user = {
    ...SOFTWARE_0_4_USER,
    location: request.location,
  };
  const requestedWorkMode = getRequestedPreviewWorkMode(request.location);
  const queue = buildUserDecisionQueue(rows, user, {
    applyTodayLimit: 5,
    goodBackupLimit: Number.POSITIVE_INFINITY,
    recentStrongRemoteLimit: Number.POSITIVE_INFINITY,
    exploreOlderLimit: Number.POSITIVE_INFINITY,
    verifiedWebLimit: Number.POSITIVE_INFINITY,
    verifiedWebFreshnessWindow: "preview",
    maxPerCompany: PREVIEW_MAX_PER_COMPANY,
    freshnessWindow: "preview",
  });

  const freshRows = [
    ...queueItemsToJobs(queue.applyToday, "apply_today"),
    ...queueItemsToJobs(queue.goodBackup, "good_backup"),
    ...queueItemsToJobs(queue.verifiedWeb, "verified_web"),
  ];
  const recentStrongRemoteRows = queueItemsToJobs(
    queue.recentStrongRemote,
    "recent_strong_remote",
  );
  const olderRows = queueItemsToJobs(queue.exploreOlder, "explore_older");
  const workModeFilter = (job) => !requestedWorkMode || job.workMode === requestedWorkMode;
  const visibleFresh = freshRows.filter(workModeFilter);
  const visibleRecentStrongRemote = recentStrongRemoteRows.filter(workModeFilter);
  const visibleOlder = olderRows.filter(workModeFilter);
  const visible = [...visibleFresh, ...visibleRecentStrongRemote, ...visibleOlder];
  const hiddenByRequestedWorkMode = [
    ...freshRows,
    ...recentStrongRemoteRows,
    ...olderRows,
  ].filter((job) => requestedWorkMode && job.workMode !== requestedWorkMode);

  return {
    key: request.key,
    label: request.label,
    requestedWorkMode,
    totalScanned: queue.totalScanned,
    totalQualified: queue.totalQualified,
    totalRejected: queue.totalRejected,
    breakdown: queue.breakdown,
    lanes: {
      applyToday: queue.applyToday.length,
      goodBackup: queue.goodBackup.length,
      recentStrongRemote: queue.recentStrongRemote.length,
      exploreOlder: queue.exploreOlder.length,
      verifiedWeb: queue.verifiedWeb.length,
    },
    visible: {
      total: visible.length,
      fresh: visibleFresh.length,
      recentStrongRemote: visibleRecentStrongRemote.length,
      older: visibleOlder.length,
      workModes: countWorkModes(visible),
      samples: visible.slice(0, 15),
    },
    hidden: {
      byRequestedWorkMode: hiddenByRequestedWorkMode.length,
      hiddenByCompany: queue.hiddenByCompany || {},
    },
  };
}

function buildTelegramAudit(rows = []) {
  const activeCutoff = Date.now() - TELEGRAM_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const telegramRows = rows.filter((job) => {
    const freshness = getFreshnessInfo(job);
    const lastSeen = Date.parse(job.last_seen || job.lastSeenAt || "");
    const recentlySeen = Number.isFinite(lastSeen) && lastSeen >= activeCutoff;
    return recentlySeen && freshness.posted_age_days !== null && freshness.posted_age_days <= TELEGRAM_CACHE_WINDOW_DAYS;
  });
  const queue = buildUserDecisionQueue(telegramRows, SOFTWARE_0_4_USER, {
    applyTodayLimit: Math.min(TELEGRAM_MAX_JOBS, 5),
    goodBackupLimit: TELEGRAM_MAX_JOBS,
    verifiedWebLimit: TELEGRAM_MAX_JOBS,
    maxPerCompany: TELEGRAM_MAX_PER_COMPANY,
    freshnessWindow: "delivery",
  });
  const shortlist = [
    ...queueItemsToJobs(queue.applyToday, "apply_today"),
    ...queueItemsToJobs(queue.goodBackup, "good_backup"),
    ...queueItemsToJobs(queue.verifiedWeb, "verified_web"),
  ].slice(0, TELEGRAM_MAX_JOBS);

  return {
    windowDays: TELEGRAM_CACHE_WINDOW_DAYS,
    rowsConsidered: telegramRows.length,
    qualified: queue.totalQualified,
    applyToday: queue.applyToday.length,
    goodBackup: queue.goodBackup.length,
    verifiedWeb: queue.verifiedWeb.length,
    sendableForFreshUser: shortlist.length,
    workModes: countWorkModes(shortlist),
    breakdown: queue.breakdown,
    samples: shortlist.slice(0, 10),
  };
}

function buildCacheAudit(rows = []) {
  const uniqueRows = dedupeJobs(rows);
  const summary = {
    loaded: rows.length,
    unique: uniqueRows.length,
    activePreview: 0,
    strictIndia: 0,
    sourceMix: {},
    freshnessMix: {},
    locationMix: {},
  };

  for (const row of uniqueRows) {
    const freshness = getFreshnessInfo(row);
    const locationFit = getLocationFit(row, SOFTWARE_0_4_USER);
    if (isPreviewActiveJob(row)) summary.activePreview += 1;
    if (isStrictIndiaCacheJob(row)) summary.strictIndia += 1;
    increment(summary.sourceMix, row.source || "unknown");
    increment(summary.freshnessMix, freshness.bucket);
    increment(summary.locationMix, locationFit.status);
  }

  return {
    ...summary,
    sourceMix: topCounts(summary.sourceMix),
    freshnessMix: topCounts(summary.freshnessMix),
    locationMix: topCounts(summary.locationMix),
  };
}

function buildLatestSupplyComparison() {
  const producer = readJson(path.join(REPORTS_DIR, "producer-growth-latest.json"));
  const producerCrawl = readJson(path.join(REPORTS_DIR, "producer-growth-crawl-latest.json"));
  const diff =
    readJson(path.join(REPORTS_DIR, "producer-growth-crawl-diff-latest.json"), null) ||
    readJson(path.join(REPORTS_DIR, "fresh-diff-latest.json"));
  const diffSummary = diff.summary || {};
  const cacheWrite = diff.cacheWrite || {};

  return {
    producerGeneratedAt: producer.generatedAt || "",
    officialSurfaces: Number(producer.summary?.officialSurfaces || producer.summary?.surfacesRanked || 0),
    tierA: Number(producer.summary?.tierA || producer.summary?.tierCounts?.A || 0),
    tierB: Number(producer.summary?.tierB || producer.summary?.tierCounts?.B || 0),
    tierC: Number(producer.summary?.tierC || producer.summary?.tierCounts?.C || 0),
    usefulProducers: Number(producer.summary?.usefulProducerSurfaces || 0),
    usefulFreshRemoteHybrid: Number(producer.summary?.usefulRemoteHybridFresh7dJobs || 0),
    usefulFreshRemote: Number(producer.summary?.usefulRemoteFresh7dJobs || 0),
    usefulFreshHybrid: Number(producer.summary?.usefulHybridFresh7dJobs || 0),
    producerCrawlStatus: producerCrawl.status || "",
    crawlTargetsSelected: Number(producerCrawl.summary?.targetsSelected || 0),
    diffGeneratedAt: diff.generatedAt || "",
    diffSurfacesChecked: Number(diffSummary.surfacesChecked || 0),
    diffJobsFetched: Number(diffSummary.jobsFetched || 0),
    diffStrongMatches: Number(diffSummary.strongMatches || 0),
    diffRemoteStrongMatches: Number(diffSummary.remoteStrongMatches || 0),
    diffCacheEligible: Number(diffSummary.cacheWriteEligibleJobs || 0),
    diffCacheSaved: Number(diffSummary.cacheSavedJobs || cacheWrite.savedJobs || 0),
    diffCacheSkipped: Boolean(cacheWrite.skipped),
    diffCacheSkipReason: cacheWrite.skippedReason || "",
    reportOnlyVisibilityGap: Math.max(
      0,
      Number(diffSummary.cacheWriteEligibleJobs || 0) -
        Number(diffSummary.cacheSavedJobs || cacheWrite.savedJobs || 0),
    ),
  };
}

async function loadCacheRows() {
  const activeCutoff = new Date(
    Date.now() - PREVIEW_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  return supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    CACHE_SCAN_LIMIT,
  );
}

function buildReport(rows = []) {
  const uniqueRows = dedupeJobs(rows);
  const previewRequests = PREVIEW_REQUESTS.map((request) =>
    buildPreviewRequestAudit(uniqueRows, request),
  );
  const telegram = buildTelegramAudit(uniqueRows);
  const latestSupply = buildLatestSupplyComparison();

  return {
    generatedAt: new Date().toISOString(),
    mode: "read_only_preview_visibility_audit",
    rule:
      "Read-only audit of scan-to-cache-to-preview-to-Telegram visibility. It does not crawl sources, write job_cache, or send Telegram.",
    config: {
      cacheScanLimit: CACHE_SCAN_LIMIT,
      previewCacheWindowDays: PREVIEW_CACHE_WINDOW_DAYS,
      telegramCacheWindowDays: TELEGRAM_CACHE_WINDOW_DAYS,
      previewMaxPerCompany: PREVIEW_MAX_PER_COMPANY,
      telegramMaxPerCompany: TELEGRAM_MAX_PER_COMPANY,
      telegramMaxJobs: TELEGRAM_MAX_JOBS,
    },
    latestSupply,
    cache: buildCacheAudit(uniqueRows),
    previewRequests,
    telegram,
    diagnosis: buildDiagnosis({ latestSupply, cacheRows: uniqueRows, previewRequests, telegram }),
  };
}

function buildDiagnosis({ latestSupply = {}, cacheRows = [], previewRequests = [], telegram = {} } = {}) {
  const remotePreview = previewRequests.find((row) => row.key === "remote") || {};
  const allIndiaPreview =
    previewRequests.find((row) => row.key === "remote_hybrid_backup") || {};
  const issues = [];
  const next = [];

  if (latestSupply.reportOnlyVisibilityGap > 0) {
    issues.push(
      `${latestSupply.reportOnlyVisibilityGap} latest crawl candidates were cache-eligible but not saved because that run was report-only or skipped cache writes.`,
    );
    next.push("Use write-cache only on the trusted scheduled official diff, not on exploratory report-only crawls.");
  }
  if ((remotePreview.visible?.total || 0) < 5 && (allIndiaPreview.visible?.total || 0) >= 5) {
    issues.push(
      "Remote-only preview is thin, but Remote + Hybrid backup has enough visible jobs.",
    );
    next.push("Keep Remote India primary, but show Hybrid India backup clearly when the remote lane has fewer than 5 jobs.");
  }
  if ((telegram.sendableForFreshUser || 0) < 5) {
    issues.push("Telegram fresh-user sendable count is below the 5-job floor.");
    next.push("Inspect cache freshness and already-sent history before changing matching gates.");
  }
  if (!cacheRows.length) {
    issues.push("No cache rows were loaded, so preview and Telegram cannot show supply.");
    next.push("Fix scheduled cache warm / Supabase credentials before touching scoring.");
  }

  return {
    status: issues.length ? "attention_needed" : "healthy",
    issues,
    next,
  };
}

function renderMarkdown(report = {}) {
  const lines = [
    "# Preview Visibility Audit",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Latest Supply",
    "",
    `- Official surfaces: ${report.latestSupply.officialSurfaces || 0}`,
    `- Tier A/B/C: ${report.latestSupply.tierA || 0}/${report.latestSupply.tierB || 0}/${report.latestSupply.tierC || 0}`,
    `- Useful producers: ${report.latestSupply.usefulProducers || 0}`,
    `- Useful fresh Remote/Hybrid: ${report.latestSupply.usefulFreshRemoteHybrid || 0}`,
    `- Remote/Hybrid split: ${report.latestSupply.usefulFreshRemote || 0}/${report.latestSupply.usefulFreshHybrid || 0}`,
    `- Latest diff checked/fetched/strong/remote strong: ${report.latestSupply.diffSurfacesChecked || 0}/${report.latestSupply.diffJobsFetched || 0}/${report.latestSupply.diffStrongMatches || 0}/${report.latestSupply.diffRemoteStrongMatches || 0}`,
    `- Latest diff cache eligible/saved: ${report.latestSupply.diffCacheEligible || 0}/${report.latestSupply.diffCacheSaved || 0}`,
    `- Report-only visibility gap: ${report.latestSupply.reportOnlyVisibilityGap || 0}`,
    "",
    "## Cache Visibility",
    "",
    `- Cache rows loaded: ${report.cache.loaded || 0}`,
    `- Unique cache jobs: ${report.cache.unique || 0}`,
    `- Active preview-window jobs: ${report.cache.activePreview || 0}`,
    `- Strict India cache jobs: ${report.cache.strictIndia || 0}`,
    `- Freshness mix: ${report.cache.freshnessMix.map((row) => `${row.name} ${row.count}`).join(", ") || "none"}`,
    `- Location mix: ${report.cache.locationMix.map((row) => `${row.name} ${row.count}`).join(", ") || "none"}`,
    "",
    "## Public Preview",
    "",
    "| Request | Visible | Fresh | Recent Remote | Older | Apply Today | Good Backup | Verified Web | Hidden By Mode |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const row of report.previewRequests || []) {
    lines.push(
      `| ${row.label} | ${row.visible.total} | ${row.visible.fresh} | ${row.visible.recentStrongRemote} | ${row.visible.older} | ${row.lanes.applyToday} | ${row.lanes.goodBackup} | ${row.lanes.verifiedWeb} | ${row.hidden.byRequestedWorkMode} |`,
    );
  }

  lines.push(
    "",
    "## Telegram Fresh-User Simulation",
    "",
    `- Cache window days: ${report.telegram.windowDays}`,
    `- Rows considered: ${report.telegram.rowsConsidered}`,
    `- Qualified: ${report.telegram.qualified}`,
    `- Apply Today: ${report.telegram.applyToday}`,
    `- Good Backup: ${report.telegram.goodBackup}`,
    `- Verified Web: ${report.telegram.verifiedWeb}`,
    `- Sendable for a new Software 0-4 India user: ${report.telegram.sendableForFreshUser}`,
    `- Work modes: remote=${report.telegram.workModes.remote || 0}, hybrid=${report.telegram.workModes.hybrid || 0}, onsite=${report.telegram.workModes.onsite || 0}, other=${report.telegram.workModes.other || 0}`,
    "",
    "## Visible Samples",
    "",
  );

  const remote = (report.previewRequests || []).find((row) => row.key === "remote");
  const allIndia = (report.previewRequests || []).find(
    (row) => row.key === "remote_hybrid_backup",
  );
  for (const [title, request] of [
    ["Remote India Preview", remote],
    ["Remote + Hybrid Backup Preview", allIndia],
  ]) {
    lines.push(`### ${title}`, "");
    const samples = request?.visible?.samples || [];
    if (!samples.length) {
      lines.push("- None visible.");
    } else {
      for (const job of samples.slice(0, 10)) {
        lines.push(
          `- ${job.company} - ${job.title} - ${job.lane} - ${job.workMode} - ${job.freshnessLabel} - ${job.url}`,
        );
      }
    }
    lines.push("");
  }

  lines.push("## Diagnosis", "");
  lines.push(`- Status: ${report.diagnosis.status}`);
  if (!report.diagnosis.issues.length) {
    lines.push("- No visibility blocker found.");
  } else {
    for (const issue of report.diagnosis.issues) lines.push(`- ${issue}`);
  }
  lines.push("", "## Next Move", "");
  if (!report.diagnosis.next.length) {
    lines.push("- Keep the daily scan/crawl/write/audit loop running and compare the trend for 7 days.");
  } else {
    for (const item of report.diagnosis.next) lines.push(`- ${item}`);
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  requireConfig();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const rows = await loadCacheRows();
  const report = buildReport(rows);
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, renderMarkdown(report));
  console.log("Preview visibility audit written.");
  console.log(`Remote visible: ${report.previewRequests.find((row) => row.key === "remote")?.visible.total || 0}`);
  console.log(
    `Remote + Hybrid visible: ${
      report.previewRequests.find((row) => row.key === "remote_hybrid_backup")?.visible
        .total || 0
    }`,
  );
  console.log(`Telegram sendable: ${report.telegram.sendableForFreshUser}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Preview visibility audit failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  PREVIEW_REQUESTS,
  SOFTWARE_0_4_USER,
  buildCacheAudit,
  buildDiagnosis,
  buildPreviewRequestAudit,
  buildReport,
  buildTelegramAudit,
  getPreviewWorkMode,
  getRequestedPreviewWorkMode,
  renderMarkdown,
};
