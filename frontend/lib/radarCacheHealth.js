const {
  buildUserDecisionQueue,
  getFreshnessInfo,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
  scoreOpportunityForUser,
} = require("./jobEngine");
const { isStartupRadarCompany } = require("./sources/productCompanyRadar");

const ACTIVE_FRESH_BUCKETS = new Set(["hot", "fresh", "recent", "newly_discovered"]);
const PRODUCT_RADAR_SOURCE = "ProductCompanyRadar";
const PREVIEW_QUEUE_OPTIONS = {
  applyTodayLimit: 5,
  goodBackupLimit: 10,
  exploreOlderLimit: 5,
  verifiedWebLimit: 0,
  maxPerCompany: 1,
  freshnessWindow: "preview",
};

const SOFTWARE_0_4_USER = {
  id: "radar-cache-health-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const SENIOR_SOFTWARE_USER = {
  ...SOFTWARE_0_4_USER,
  id: "radar-cache-health-senior",
  experience_level: "Senior / Manager",
};

function isActiveCacheRow(row = {}) {
  return (row.status || "active") === "active";
}

function countTop(rows, getter, limit = 6) {
  const counts = new Map();

  for (const row of rows || []) {
    const value = getter(row) || "unknown";
    counts.set(value, (counts.get(value) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function sampleJob(row = {}) {
  return {
    title: row.title || "",
    company: row.company || "",
    location: row.location || "",
    role: row.role || "unknown",
    posted: row.posted || "",
    url: row.url || "",
  };
}

function getProfileCacheDecision(row, user) {
  if (!isActiveCacheRow(row)) return { qualified: false, reason: "inactive", score: 0 };
  if (!isPreviewActiveJob(row)) return { qualified: false, reason: "stale", score: 0 };
  if (!isStrictIndiaCacheJob(row)) return { qualified: false, reason: "location", score: 0 };

  const rejectionReason = getProfileRejectionReason(row, user, { skipFresh: true });
  if (rejectionReason) return { qualified: false, reason: rejectionReason, score: 0 };

  const score = scoreOpportunityForUser(row, user, { skipFresh: true });
  if (score < 65) return { qualified: false, reason: "lowScore", score };

  return { qualified: true, reason: "", score };
}

function buildProfileSummary(rows, user) {
  const rejectionReasons = {};
  const qualifiedRows = [];

  for (const row of rows) {
    const decision = getProfileCacheDecision(row, user);
    if (decision.qualified) {
      qualifiedRows.push({ ...row, __qualityScore: decision.score });
    } else {
      rejectionReasons[decision.reason] = (rejectionReasons[decision.reason] || 0) + 1;
    }
  }

  const queue = buildUserDecisionQueue(qualifiedRows, user, PREVIEW_QUEUE_OPTIONS);
  const visibleJobs = [
    ...(queue.applyToday || []),
    ...(queue.goodBackup || []),
    ...(queue.exploreOlder || []),
  ];

  return {
    qualified: qualifiedRows.length,
    visible: visibleJobs.length,
    applyToday: queue.applyToday?.length || 0,
    goodBackup: queue.goodBackup?.length || 0,
    exploreOlder: queue.exploreOlder?.length || 0,
    rejectionReasons,
    topCompanies: countTop(qualifiedRows, (row) => row.company, 6),
    samples: qualifiedRows
      .sort((left, right) => right.__qualityScore - left.__qualityScore)
      .slice(0, 8)
      .map(sampleJob),
  };
}

function buildScopeSummary(rows, name) {
  const activeRows = rows.filter(isActiveCacheRow);
  const freshRows = activeRows.filter((row) =>
    ACTIVE_FRESH_BUCKETS.has(getFreshnessInfo(row).bucket),
  );
  const strictIndiaRows = freshRows.filter(isStrictIndiaCacheJob);
  const software04 = buildProfileSummary(rows, SOFTWARE_0_4_USER);
  const senior = buildProfileSummary(rows, SENIOR_SOFTWARE_USER);
  const noUsefulProfileRows = freshRows.filter((row) => {
    return (
      !getProfileCacheDecision(row, SOFTWARE_0_4_USER).qualified &&
      !getProfileCacheDecision(row, SENIOR_SOFTWARE_USER).qualified
    );
  });

  return {
    name,
    total: rows.length,
    active: activeRows.length,
    fresh: freshRows.length,
    strictIndiaFresh: strictIndiaRows.length,
    roleMix: countTop(rows, (row) => row.role, 8),
    companyMix: countTop(rows, (row) => row.company, 8),
    software04,
    senior,
    noUsefulProfileFresh: noUsefulProfileRows.length,
    noisyFreshCompanies: countTop(noUsefulProfileRows, (row) => row.company, 8),
    noisyFreshRoles: countTop(noUsefulProfileRows, (row) => row.role, 8),
  };
}

function buildRadarCacheQualitySummary(rows = []) {
  const cacheRows = Array.isArray(rows) ? rows : [];
  const productRadarRows = cacheRows.filter((row) => row.source === PRODUCT_RADAR_SOURCE);
  const startupRadarRows = cacheRows.filter((row) => isStartupRadarCompany(row.company));

  return {
    generatedAt: new Date().toISOString(),
    mode: "cache_quality_read",
    productRadar: buildScopeSummary(productRadarRows, "ProductCompanyRadar"),
    startupRadar: buildScopeSummary(startupRadarRows, "Startup Radar"),
    nextMove:
      "Promote and repair companies by visible Software 0-4/Senior qualified jobs, not by raw cached rows.",
  };
}

module.exports = {
  ACTIVE_FRESH_BUCKETS,
  SOFTWARE_0_4_USER,
  SENIOR_SOFTWARE_USER,
  buildProfileSummary,
  buildRadarCacheQualitySummary,
  buildScopeSummary,
  getProfileCacheDecision,
};
