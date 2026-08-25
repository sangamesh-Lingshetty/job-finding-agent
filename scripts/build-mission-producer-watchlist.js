require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  DEFAULT_MEMORY_PATH,
  OFFICIAL_ATS_TYPES,
  computeSurfaceMissionProducerScore,
  computeSurfaceProducerScore,
  getMissionSurfaceTier,
  getSurfaceTier,
  loadMemory,
  safeText,
  writeJson,
} = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DATA_DIR = path.join(process.cwd(), "data", "supply-memory");
const OUTPUT_JSON =
  process.env.MISSION_PRODUCER_WATCHLIST_JSON ||
  path.join(REPORTS_DIR, "mission-producer-watchlist-latest.json");
const OUTPUT_MD =
  process.env.MISSION_PRODUCER_WATCHLIST_MD ||
  path.join(REPORTS_DIR, "mission-producer-watchlist-latest.md");
const TARGETS_JSON =
  process.env.MISSION_PRODUCER_TARGETS_JSON ||
  path.join(DATA_DIR, "mission-producer-targets-latest.json");
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;

const LIMIT = Math.max(1, Number(process.env.MISSION_PRODUCER_LIMIT || 80));
const STRICT_LIMIT = Math.max(1, Number(process.env.MISSION_PRODUCER_STRICT_LIMIT || 30));

function countBy(rows = [], mapper) {
  const counts = {};
  for (const row of rows) {
    const key = mapper(row) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function companyForSurface(memory = {}, surface = {}) {
  return memory.companyEntities?.[surface.companyId] || {};
}

function recentJobSamples(memory = {}, surfaceId = "", limit = 3) {
  return Object.values(memory.jobFingerprints || {})
    .filter((job) => job.surfaceId === surfaceId)
    .sort((left, right) => {
      const leftVerdict = left.lastVerdict || {};
      const rightVerdict = right.lastVerdict || {};
      const leftMission =
        Number(Boolean(leftVerdict.missionStrong)) * 1000 +
        Number(Boolean(leftVerdict.strongMatch)) * 250 +
        Number(leftVerdict.score || 0);
      const rightMission =
        Number(Boolean(rightVerdict.missionStrong)) * 1000 +
        Number(Boolean(rightVerdict.strongMatch)) * 250 +
        Number(rightVerdict.score || 0);
      if (leftMission !== rightMission) return rightMission - leftMission;
      return String(right.lastSeenAt || "").localeCompare(String(left.lastSeenAt || ""));
    })
    .slice(0, limit)
    .map((job) => ({
      title: job.title || "",
      company: job.company || "",
      location: job.location || "",
      url: job.url || "",
      posted: job.posted || "",
      firstSeenAt: job.firstSeenAt || "",
      lastSeenAt: job.lastSeenAt || "",
      verdict: {
        strongMatch: Boolean(job.lastVerdict?.strongMatch),
        locationStatus: job.lastVerdict?.locationStatus || "",
        experience: job.lastVerdict?.experience || "",
        experienceFitStatus: job.lastVerdict?.experienceFitStatus || "",
        score: Number(job.lastVerdict?.score || 0),
      },
    }));
}

function bucketForSurface(surface = {}) {
  const missionStrong = Number(surface.missionStrongMatches30d || 0);
  const freshMission = Number(surface.fresh48hMissionJobs30d || 0);
  const missionRemote = Number(surface.missionRemoteIndiaJobs30d || 0);
  const explicitExperience = Number(surface.explicitExperienceFitJobs30d || 0);
  const remoteEarly = Number(surface.remoteEarlyCareerJobs30d || 0);
  const remoteStrong = Number(surface.remoteIndiaJobs30d || 0);
  const strong = Number(surface.qualifiedJobs30d || 0);

  if (missionStrong > 0 || freshMission > 0) return "mission_active";
  if ((missionRemote > 0 && explicitExperience > 0) || remoteEarly > 0) return "mission_watch";
  if (remoteStrong > 0 || Number(surface.lastRemoteStrongMatchCount || 0) > 0) return "remote_strong";
  if (strong > 0 || Number(surface.lastStrongMatchCount || 0) > 0) return "strong_india_0_4";
  if (Number(surface.missionProducerScore || 0) >= 45) return "mission_signal";
  return "general_verified";
}

function bucketRank(bucket = "") {
  return {
    mission_active: 0,
    mission_watch: 1,
    remote_strong: 2,
    strong_india_0_4: 3,
    mission_signal: 4,
    general_verified: 5,
  }[bucket] ?? 9;
}

function rowForSurface(memory = {}, surface = {}, now = new Date().toISOString()) {
  const company = companyForSurface(memory, surface);
  const missionProducerScore = computeSurfaceMissionProducerScore(surface, now);
  const producerScore = computeSurfaceProducerScore(surface, now);
  const bucket = bucketForSurface({
    ...surface,
    missionProducerScore,
    producerScore,
  });

  return {
    surfaceId: surface.id,
    company: safeText(company.name || surface.companyName, 180),
    atsType: surface.atsType,
    atsSlug: surface.atsSlug,
    url: surface.url || "",
    status: surface.status || "",
    bucket,
    tier: getSurfaceTier(surface, now),
    missionTier: getMissionSurfaceTier(surface, now),
    producerScore,
    missionProducerScore,
    checkCount: Number(surface.checkCount || 0),
    lastCheckedAt: surface.lastCheckedAt || "",
    lastNewJobAt: surface.lastNewJobAt || "",
    lastMissionJobAt: surface.lastMissionJobAt || "",
    jobsSeen30d: Number(surface.jobsSeen30d || 0),
    newJobs30d: Number(surface.newJobs30d || 0),
    strongMatches30d: Number(surface.qualifiedJobs30d || 0),
    remoteStrongMatches30d: Number(surface.remoteIndiaJobs30d || 0),
    remoteEarlyCareerJobs30d: Number(surface.remoteEarlyCareerJobs30d || 0),
    missionRemoteIndiaJobs30d: Number(surface.missionRemoteIndiaJobs30d || 0),
    explicitExperienceFitJobs30d: Number(surface.explicitExperienceFitJobs30d || 0),
    fresh48hMissionJobs30d: Number(surface.fresh48hMissionJobs30d || 0),
    missionStrongMatches30d: Number(surface.missionStrongMatches30d || 0),
    lastJobCount: Number(surface.lastJobCount || 0),
    lastStrongMatchCount: Number(surface.lastStrongMatchCount || 0),
    lastRemoteStrongMatchCount: Number(surface.lastRemoteStrongMatchCount || 0),
    lastMissionStrongMatchCount: Number(surface.lastMissionStrongMatchCount || 0),
    samples: recentJobSamples(memory, surface.id),
  };
}

function rankRows(rows = []) {
  return [...rows].sort((left, right) => {
    const bucketDelta = bucketRank(left.bucket) - bucketRank(right.bucket);
    if (bucketDelta !== 0) return bucketDelta;
    const missionScoreDelta = Number(right.missionProducerScore || 0) - Number(left.missionProducerScore || 0);
    if (missionScoreDelta !== 0) return missionScoreDelta;
    const producerScoreDelta = Number(right.producerScore || 0) - Number(left.producerScore || 0);
    if (producerScoreDelta !== 0) return producerScoreDelta;
    const freshDelta = String(right.lastMissionJobAt || right.lastNewJobAt || "").localeCompare(
      String(left.lastMissionJobAt || left.lastNewJobAt || ""),
    );
    if (freshDelta !== 0) return freshDelta;
    return left.company.localeCompare(right.company);
  });
}

function buildWatchlist({ memoryPath = MEMORY_PATH, memory: memoryInput = null, limit = LIMIT, strictLimit = STRICT_LIMIT } = {}) {
  const generatedAt = new Date().toISOString();
  const memory = memoryInput || loadMemory(memoryPath);
  const rows = Object.values(memory.hiringSurfaces || {})
    .filter((surface) => OFFICIAL_ATS_TYPES.has(surface.atsType))
    .filter((surface) => !["rejected", "dead"].includes(surface.status))
    .map((surface) => rowForSurface(memory, surface, generatedAt));
  const ranked = rankRows(rows);
  const strictRows = ranked.filter((row) =>
    ["mission_active", "mission_watch", "remote_strong"].includes(row.bucket),
  );
  const scanTargets = ranked.slice(0, limit).map((row) => row.surfaceId);
  const strictScanTargets = strictRows.slice(0, strictLimit).map((row) => row.surfaceId);

  return {
    generatedAt,
    rule:
      "Producer watchlist from supply memory. Crawl these official surfaces first; do not send or promote unless fresh Remote India/global-India 0-4 gates pass.",
    summary: {
      officialSurfaces: rows.length,
      watchlistRows: Math.min(limit, ranked.length),
      strictProducerRows: strictRows.length,
      strictTargets: strictScanTargets.length,
      bucketCounts: countBy(rows, (row) => row.bucket),
      missionProducers: rows.filter((row) => Number(row.missionProducerScore || 0) >= 50).length,
      remoteStrongProducers: rows.filter((row) => Number(row.remoteStrongMatches30d || 0) > 0).length,
      missionStrongProducers: rows.filter((row) => Number(row.missionStrongMatches30d || 0) > 0).length,
    },
    targetEnv: {
      supplyDiffTargets: scanTargets.join(","),
      strictSupplyDiffTargets: strictScanTargets.join(","),
    },
    strictScanTargets,
    scanTargets,
    rows: ranked.slice(0, limit),
    strictRows: strictRows.slice(0, strictLimit),
  };
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Mission Producer Watchlist",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Official crawlable surfaces: ${s.officialSurfaces || 0}`,
    `- Watchlist rows: ${s.watchlistRows || 0}`,
    `- Strict producer rows: ${s.strictProducerRows || 0}`,
    `- Strict crawl targets: ${s.strictTargets || 0}`,
    `- Mission producers score>=50: ${s.missionProducers || 0}`,
    `- Remote strong producers: ${s.remoteStrongProducers || 0}`,
    `- Mission strong producers: ${s.missionStrongProducers || 0}`,
    `- Bucket counts: ${JSON.stringify(s.bucketCounts || {})}`,
    "",
    "## Strict Producer Scan",
    "",
    "| Company | ATS | Bucket | Mission Score | Strong | Remote | Mission Remote | 0-4 Proof | Fresh48h Mission | Last Mission | Target |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
  ];

  for (const row of report.strictRows || []) {
    lines.push(
      `| ${row.company} | ${row.atsType} | ${row.bucket} | ${row.missionProducerScore} | ${row.strongMatches30d} | ${row.remoteStrongMatches30d} | ${row.missionRemoteIndiaJobs30d} | ${row.explicitExperienceFitJobs30d} | ${row.fresh48hMissionJobs30d} | ${row.lastMissionJobAt || "-"} | ${row.surfaceId} |`,
    );
  }

  if (!report.strictRows?.length) {
    lines.push("| _None_ | | | | | | | | | | |");
  }

  lines.push(
    "",
    "## Top Watchlist",
    "",
    "| Company | ATS | Bucket | Tier | Mission Tier | Producer | Mission Producer | Jobs30d | New30d | Last Checked | Target |",
    "| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |",
  );

  for (const row of report.rows || []) {
    lines.push(
      `| ${row.company} | ${row.atsType} | ${row.bucket} | ${row.tier} | ${row.missionTier} | ${row.producerScore} | ${row.missionProducerScore} | ${row.jobsSeen30d} | ${row.newJobs30d} | ${row.lastCheckedAt || "-"} | ${row.surfaceId} |`,
    );
  }

  lines.push(
    "",
    "## Commands",
    "",
    "Report-only strict producer crawl:",
    "",
    "```powershell",
    `$env:SUPPLY_DIFF_TARGETS='${report.targetEnv?.strictSupplyDiffTargets || ""}'`,
    "$env:SUPPLY_DIFF_SURFACE_LIMIT='30'",
    "npm.cmd run supply:fresh:diff",
    "npm.cmd run mission:proof",
    "```",
    "",
    "Production cache write should happen only after reviewing mission proof:",
    "",
    "```powershell",
    "$env:SUPPLY_DIFF_WRITE_CACHE='1'",
    "npm.cmd run supply:fresh:diff",
    "```",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildWatchlist();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  writeJson(TARGETS_JSON, {
    generatedAt: report.generatedAt,
    strictScanTargets: report.strictScanTargets,
    scanTargets: report.scanTargets,
    strictRows: report.strictRows.map((row) => ({
      company: row.company,
      atsType: row.atsType,
      surfaceId: row.surfaceId,
      bucket: row.bucket,
      missionProducerScore: row.missionProducerScore,
    })),
  });
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Mission producer watchlist built.");
  console.log(`Strict producers: ${report.summary.strictProducerRows}`);
  console.log(`Strict targets: ${report.summary.strictTargets}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(`Targets: ${path.relative(process.cwd(), TARGETS_JSON)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMarkdown,
  buildWatchlist,
  bucketForSurface,
  rankRows,
  rowForSurface,
};
