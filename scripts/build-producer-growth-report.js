require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  DEFAULT_MEMORY_PATH,
  OFFICIAL_ATS_TYPES,
  computeSurfaceMissionProducerScore,
  computeSurfaceProducerScore,
  loadMemory,
  safeText,
  surfaceTierIntervalHours,
  writeJson,
} = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.PRODUCER_GROWTH_JSON ||
  path.join(REPORTS_DIR, "producer-growth-latest.json");
const OUTPUT_MD =
  process.env.PRODUCER_GROWTH_MD ||
  path.join(REPORTS_DIR, "producer-growth-latest.md");
const TARGETS_JSON =
  process.env.PRODUCER_GROWTH_TARGETS_JSON ||
  path.join(process.cwd(), "data", "supply-memory", "producer-growth-targets-latest.json");
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;

const USEFUL_DAILY_TARGET = Math.max(1, Number(process.env.PRODUCER_GROWTH_USEFUL_DAILY_TARGET || 3));
const USEFUL_DAILY_STRETCH = Math.max(USEFUL_DAILY_TARGET, Number(process.env.PRODUCER_GROWTH_USEFUL_DAILY_STRETCH || 5));
const TIER_B_ACCELERATION_LIMIT = Math.max(1, Number(process.env.PRODUCER_GROWTH_TIER_B_ACCELERATION_LIMIT || 30));

function parseTime(value = "") {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function ageHours(value = "", now = new Date().toISOString()) {
  const time = parseTime(value);
  const nowMs = parseTime(now) || Date.now();
  if (!time) return Infinity;
  return Math.max(0, (nowMs - time) / 36e5);
}

function sourceFreshHours(job = {}, now = new Date().toISOString()) {
  const sourceDate = job.lastVerdict?.sourcePostedAt || job.posted || "";
  if (sourceDate) return ageHours(sourceDate, now);
  return ageHours(job.firstSeenAt, now);
}

function isEngineering(job = {}) {
  const text = `${job.title || ""} ${job.lastVerdict?.experienceFitLabel || ""}`.toLowerCase();
  return Boolean(
    job.lastVerdict?.radarCandidate ||
      /\b(software|backend|frontend|front-end|full[ -]?stack|developer|sde|engineer|ai|ml|machine learning|platform)\b/.test(text),
  );
}

function locationLane(job = {}) {
  const status = safeText(job.lastVerdict?.locationStatus, 120).toLowerCase();
  if (["india_remote_verified", "no_restriction_remote"].includes(status)) return "remote";
  if (status === "india_hybrid_verified") return "hybrid";
  if (status === "india_onsite_verified") return "onsite";
  return "other";
}

function experienceLane(job = {}) {
  const status = safeText(job.lastVerdict?.experienceFitStatus, 120).toLowerCase();
  const text = `${job.title || ""} ${job.lastVerdict?.experience || ""} ${job.lastVerdict?.experienceFitLabel || ""}`.toLowerCase();
  if (status === "experience_verified" || /\b(intern|junior|associate|graduate|sde\s*i|engineer\s*i|software engineer i)\b/.test(text)) {
    return "verified_early";
  }
  if (status === "open_level") return "open_level";
  if (status === "experience_rejected" || /\b(senior|staff|principal|lead|manager|architect)\b/.test(text)) {
    return "rejected";
  }
  return "unknown";
}

function isUsefulJob(job = {}, now = new Date().toISOString()) {
  const lane = locationLane(job);
  const experience = experienceLane(job);
  return Boolean(
    isEngineering(job) &&
      ["remote", "hybrid"].includes(lane) &&
      ["verified_early", "open_level"].includes(experience) &&
      sourceFreshHours(job, now) <= 7 * 24,
  );
}

function jobsForSurface(memory = {}, surfaceId = "") {
  return Object.values(memory.jobFingerprints || {}).filter((job) => job.surfaceId === surfaceId);
}

function companyNameForSurface(memory = {}, surface = {}) {
  return safeText(memory.companyEntities?.[surface.companyId]?.name || surface.companyName || "", 180);
}

function surfaceStats(memory = {}, surface = {}, now = new Date().toISOString()) {
  const jobs = jobsForSurface(memory, surface.id);
  const recent30d = jobs.filter((job) => {
    const seenAt = job.lastSeenAt || job.firstSeenAt || job.posted || "";
    return ageHours(seenAt, now) <= 30 * 24;
  });
  const usefulJobs = recent30d.filter((job) => isUsefulJob(job, now));
  const remoteUsefulJobs = usefulJobs.filter((job) => locationLane(job) === "remote");
  const hybridUsefulJobs = usefulJobs.filter((job) => locationLane(job) === "hybrid");
  const fresh48hUsefulJobs = usefulJobs.filter((job) => sourceFreshHours(job, now) <= 48);
  const engineeringJobs = recent30d.filter(isEngineering);
  const earlyCareerJobs = recent30d.filter((job) => experienceLane(job) === "verified_early");
  const openLevelJobs = recent30d.filter((job) => experienceLane(job) === "open_level");
  const remoteJobs = recent30d.filter((job) => locationLane(job) === "remote");
  const hybridJobs = recent30d.filter((job) => locationLane(job) === "hybrid");
  const strongJobs = recent30d.filter((job) => job.lastVerdict?.strongMatch);
  const producerScore = computeSurfaceProducerScore(surface, now);
  const missionProducerScore = computeSurfaceMissionProducerScore(surface, now);

  return {
    jobs30d: recent30d.length,
    engineeringJobs30d: engineeringJobs.length,
    remoteIndiaJobs30d: remoteJobs.length,
    hybridIndiaJobs30d: hybridJobs.length,
    earlyCareerJobs30d: earlyCareerJobs.length,
    openLevelJobs30d: openLevelJobs.length,
    strongJobs30d: strongJobs.length,
    usefulRemoteHybridJobs7d: usefulJobs.length,
    usefulRemoteJobs7d: remoteUsefulJobs.length,
    usefulHybridJobs7d: hybridUsefulJobs.length,
    usefulFresh48hJobs: fresh48hUsefulJobs.length,
    missionStrongMatches30d: Number(surface.missionStrongMatches30d || 0),
    fresh48hMissionJobs30d: Number(surface.fresh48hMissionJobs30d || 0),
    lastUsefulOpportunityAt: usefulJobs
      .map((job) => job.lastSeenAt || job.firstSeenAt || job.posted || "")
      .sort()
      .at(-1) || "",
    producerScore,
    missionProducerScore,
    samples: usefulJobs
      .sort((left, right) => sourceFreshHours(left, now) - sourceFreshHours(right, now))
      .slice(0, 3)
      .map((job) => ({
        title: job.title || "",
        company: job.company || "",
        location: job.location || "",
        url: job.url || "",
        freshnessHours: Math.round(sourceFreshHours(job, now)),
        score: Number(job.lastVerdict?.score || 0),
        locationLane: locationLane(job),
        experienceLane: experienceLane(job),
      })),
  };
}

function tierForSurface(stats = {}, surface = {}) {
  if (
    stats.fresh48hMissionJobs30d > 0 ||
    stats.missionStrongMatches30d > 0 ||
    stats.usefulFresh48hJobs > 0 ||
    stats.usefulRemoteHybridJobs7d >= 2
  ) {
    return "A";
  }
  if (
    stats.usefulRemoteHybridJobs7d > 0 ||
    stats.remoteIndiaJobs30d > 0 ||
    stats.hybridIndiaJobs30d > 0 ||
    stats.earlyCareerJobs30d > 0 ||
    ["verified", "approved", "watch"].includes(surface.status)
  ) {
    return "B";
  }
  return "C";
}

function tierReason(tier = "C", stats = {}) {
  if (tier === "A") return "proven_recent_remote_or_hybrid_useful_supply";
  if (stats.usefulRemoteHybridJobs7d > 0) return "useful_remote_or_hybrid_backup_supply";
  if (stats.remoteIndiaJobs30d > 0 || stats.hybridIndiaJobs30d > 0) return "remote_or_hybrid_india_signal";
  if (stats.earlyCareerJobs30d > 0) return "early_career_signal";
  return "unproven_or_low_signal";
}

function crawlCadence(tier = "C") {
  if (tier === "A") return "2-4h";
  if (tier === "B") return "24h";
  return "3-7d";
}

function rowForSurface(memory = {}, surface = {}, now = new Date().toISOString()) {
  const stats = surfaceStats(memory, surface, now);
  const tier = tierForSurface(stats, surface);
  return {
    surfaceId: surface.id,
    company: companyNameForSurface(memory, surface),
    atsType: surface.atsType || "",
    atsSlug: surface.atsSlug || "",
    url: surface.url || "",
    status: surface.status || "",
    tier,
    tierReason: tierReason(tier, stats),
    crawlCadence: crawlCadence(tier),
    dueIntervalHours: surfaceTierIntervalHours(surface, { missionFirst: false }),
    lastCheckedAt: surface.lastCheckedAt || "",
    failReason: surface.failReason || "",
    ...stats,
  };
}

function rankRows(rows = []) {
  const tierRank = { A: 0, B: 1, C: 2 };
  return [...rows].sort((left, right) => {
    const tierDelta = (tierRank[left.tier] ?? 9) - (tierRank[right.tier] ?? 9);
    if (tierDelta !== 0) return tierDelta;
    const usefulDelta = Number(right.usefulRemoteHybridJobs7d || 0) - Number(left.usefulRemoteHybridJobs7d || 0);
    if (usefulDelta !== 0) return usefulDelta;
    const remoteHybridDelta =
      Number(right.remoteIndiaJobs30d || 0) +
      Number(right.hybridIndiaJobs30d || 0) -
      (Number(left.remoteIndiaJobs30d || 0) + Number(left.hybridIndiaJobs30d || 0));
    if (remoteHybridDelta !== 0) return remoteHybridDelta;
    const missionDelta = Number(right.missionProducerScore || 0) - Number(left.missionProducerScore || 0);
    if (missionDelta !== 0) return missionDelta;
    const producerDelta = Number(right.producerScore || 0) - Number(left.producerScore || 0);
    if (producerDelta !== 0) return producerDelta;
    return left.company.localeCompare(right.company);
  });
}

function countBy(rows = [], key) {
  return rows.reduce((counts, row) => {
    const value = typeof key === "function" ? key(row) : row[key];
    counts[value || "unknown"] = (counts[value || "unknown"] || 0) + 1;
    return counts;
  }, {});
}

function buildProducerGrowthReport({ memoryPath = MEMORY_PATH, memory: inputMemory = null } = {}) {
  const generatedAt = new Date().toISOString();
  const memory = inputMemory || loadMemory(memoryPath);
  const rows = Object.values(memory.hiringSurfaces || {})
    .filter((surface) => OFFICIAL_ATS_TYPES.has(surface.atsType))
    .filter((surface) => !["dead", "rejected"].includes(surface.status))
    .map((surface) => rowForSurface(memory, surface, generatedAt));
  const ranked = rankRows(rows);
  const tierA = ranked.filter((row) => row.tier === "A");
  const tierB = ranked.filter((row) => row.tier === "B");
  const tierC = ranked.filter((row) => row.tier === "C");
  const tierBAcceleration = tierB.slice(0, TIER_B_ACCELERATION_LIMIT);
  const tierBPromotionCandidates = tierB.filter((row) => Number(row.usefulRemoteHybridJobs7d || 0) > 0);
  const usefulTodayRows = ranked.filter((row) => Number(row.usefulRemoteHybridJobs7d || 0) > 0);
  const usefulFresh7dJobs = ranked.reduce((sum, row) => sum + Number(row.usefulRemoteHybridJobs7d || 0), 0);
  const remoteUsefulFresh7dJobs = ranked.reduce((sum, row) => sum + Number(row.usefulRemoteJobs7d || 0), 0);
  const hybridUsefulFresh7dJobs = ranked.reduce((sum, row) => sum + Number(row.usefulHybridJobs7d || 0), 0);
  const earlyCareerJobsToday = ranked.reduce((sum, row) => sum + Number(row.earlyCareerJobs30d || 0), 0);
  const strictMissionJobsToday = ranked.reduce(
    (sum, row) => sum + Number(row.fresh48hMissionJobs30d || row.missionStrongMatches30d || 0),
    0,
  );

  return {
    generatedAt,
    activeDeliveryChanged: false,
    cacheWritesChanged: false,
    rule:
      "Report-only producer growth engine. It ranks official surfaces into Tier A/B/C for Remote/Hybrid India engineering supply and does not use per-user profile-fit score audits for producer promotion.",
    target: {
      usefulRemoteHybridJobsPerDay: USEFUL_DAILY_TARGET,
      usefulRemoteHybridStretchPerDay: USEFUL_DAILY_STRETCH,
      proofDays: 7,
    },
    summary: {
      officialSurfaces: ranked.length,
      tierA: tierA.length,
      tierB: tierB.length,
      tierC: tierC.length,
      tierBAccelerationTargets: tierBAcceleration.length,
      tierBPromotionCandidates: tierBPromotionCandidates.length,
      usefulProducerSurfaces: usefulTodayRows.length,
      usefulRemoteHybridFresh7dJobs: usefulFresh7dJobs,
      usefulRemoteFresh7dJobs: remoteUsefulFresh7dJobs,
      usefulHybridFresh7dJobs: hybridUsefulFresh7dJobs,
      earlyCareerSignals30d: earlyCareerJobsToday,
      strictMissionJobsToday,
      successToday: usefulFresh7dJobs >= USEFUL_DAILY_TARGET,
      stretchToday: usefulFresh7dJobs >= USEFUL_DAILY_STRETCH,
      tierReasonCounts: countBy(ranked, "tierReason"),
    },
    targets: {
      tierA: tierA.map((row) => row.surfaceId),
      tierBAcceleration: tierBAcceleration.map((row) => row.surfaceId),
      tierB: tierB.slice(0, 100).map((row) => row.surfaceId),
      discovery: tierC.slice(0, 100).map((row) => row.surfaceId),
    },
    rows: ranked,
    tierA: tierA.slice(0, 100),
    tierBAcceleration,
    tierBPromotionCandidates: tierBPromotionCandidates.slice(0, 50),
    tierB: tierB.slice(0, 100),
    tierC: tierC.slice(0, 100),
    usefulProducerRows: usefulTodayRows.slice(0, 50),
  };
}

function table(headers, rows) {
  if (!rows.length) return "_None._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map((value) => String(value ?? "").replace(/\|/g, "\\|")).join(" | ")} |`),
  ].join("\n");
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Producer Growth Engine",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Target",
    "",
    `- Useful Remote/Hybrid India engineering jobs/day: ${report.target?.usefulRemoteHybridJobsPerDay || 0}`,
    `- Stretch/day: ${report.target?.usefulRemoteHybridStretchPerDay || 0}`,
    "- Proof window: 7 consecutive days",
    "",
    "## Summary",
    "",
    `- Official surfaces ranked: ${s.officialSurfaces || 0}`,
    `- Tier A/B/C: ${s.tierA || 0}/${s.tierB || 0}/${s.tierC || 0}`,
    `- Tier B acceleration targets: ${s.tierBAccelerationTargets || 0}`,
    `- Tier B promotion candidates: ${s.tierBPromotionCandidates || 0}`,
    `- Useful producer surfaces: ${s.usefulProducerSurfaces || 0}`,
    `- Useful Remote/Hybrid fresh 7d jobs: ${s.usefulRemoteHybridFresh7dJobs || 0}`,
    `- Remote useful fresh 7d jobs: ${s.usefulRemoteFresh7dJobs || 0}`,
    `- Hybrid useful fresh 7d jobs: ${s.usefulHybridFresh7dJobs || 0}`,
    `- Early-career signals 30d: ${s.earlyCareerSignals30d || 0}`,
    `- Strict mission jobs today: ${s.strictMissionJobsToday || 0}`,
    `- Target met today: ${s.successToday ? "yes" : "no"}`,
    `- Tier reasons: ${JSON.stringify(s.tierReasonCounts || {})}`,
    "",
    "## Useful Producer Rows",
    "",
    table(
      ["Company", "ATS", "Tier", "Useful", "Remote", "Hybrid", "Fresh48h", "Cadence", "Target"],
      (report.usefulProducerRows || []).slice(0, 30).map((row) => [
        row.company,
        row.atsType,
        row.tier,
        row.usefulRemoteHybridJobs7d,
        row.usefulRemoteJobs7d,
        row.usefulHybridJobs7d,
        row.usefulFresh48hJobs,
        row.crawlCadence,
        row.surfaceId,
      ]),
    ),
    "",
    "## Tier B Acceleration",
    "",
    "Crawl these top Tier B surfaces daily for the next 3 days. Promote only after repeated useful Remote/Hybrid India output.",
    "",
    table(
      ["Company", "ATS", "Reason", "Useful", "Remote30d", "Hybrid30d", "Early30d", "Producer", "Target"],
      (report.tierBAcceleration || []).slice(0, TIER_B_ACCELERATION_LIMIT).map((row) => [
        row.company,
        row.atsType,
        row.tierReason,
        row.usefulRemoteHybridJobs7d,
        row.remoteIndiaJobs30d,
        row.hybridIndiaJobs30d,
        row.earlyCareerJobs30d,
        row.producerScore,
        row.surfaceId,
      ]),
    ),
    "",
    "## Tier A Producers",
    "",
    table(
      ["Company", "ATS", "Reason", "Useful", "Remote30d", "Hybrid30d", "Early30d", "Mission", "Cadence"],
      (report.tierA || []).slice(0, 50).map((row) => [
        row.company,
        row.atsType,
        row.tierReason,
        row.usefulRemoteHybridJobs7d,
        row.remoteIndiaJobs30d,
        row.hybridIndiaJobs30d,
        row.earlyCareerJobs30d,
        row.missionStrongMatches30d,
        row.crawlCadence,
      ]),
    ),
    "",
    "## Tier B Watch",
    "",
    table(
      ["Company", "ATS", "Reason", "Useful", "Remote30d", "Hybrid30d", "Early30d", "Strong30d", "Cadence"],
      (report.tierB || []).slice(0, 50).map((row) => [
        row.company,
        row.atsType,
        row.tierReason,
        row.usefulRemoteHybridJobs7d,
        row.remoteIndiaJobs30d,
        row.hybridIndiaJobs30d,
        row.earlyCareerJobs30d,
        row.strongJobs30d,
        row.crawlCadence,
      ]),
    ),
    "",
    "## Next Move",
    "",
    "- Crawl Tier A every 2-4 hours when delivery is enabled.",
    "- Crawl Tier B daily and promote only after repeated useful Remote/Hybrid India output.",
    "- Keep Tier C on a 3-7 day discovery cadence unless role-first evidence appears.",
    "- Keep strict Remote Mission as premium proof, but measure useful Remote/Hybrid supply separately.",
    "",
  ];

  return `${lines.join("\n")}\n`;
}

function writeReport(report = {}) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  writeJson(TARGETS_JSON, report.targets || {});
}

function main() {
  const report = buildProducerGrowthReport();
  writeReport(report);
  console.log("Producer growth report complete.");
  console.log(`Tier A/B/C: ${report.summary.tierA}/${report.summary.tierB}/${report.summary.tierC}`);
  console.log(`Useful Remote/Hybrid fresh 7d jobs: ${report.summary.usefulRemoteHybridFresh7dJobs}`);
  console.log(`Strict mission jobs today: ${report.summary.strictMissionJobsToday}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildProducerGrowthReport,
  experienceLane,
  isEngineering,
  isUsefulJob,
  locationLane,
  rankRows,
  sourceFreshHours,
  surfaceStats,
  tierForSurface,
};
