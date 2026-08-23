require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  classifyExperienceLevel,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const {
  DEFAULT_MEMORY_PATH,
  jobFingerprint,
  loadMemory,
  markSurfaceCrawl,
  readJson,
  recordCrawlRun,
  safeText,
  saveMemory,
  selectDueSurfaces,
  summarizeMemory,
  surfaceToCompany,
  upsertJobFingerprint,
  writeJson,
} = require("./lib/supplyMemory");
const {
  buildEmptyCacheWriteReport,
  saveJobsToCache,
} = require("./lib/jobCacheWriter");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_DIFF_REPORT_JSON ||
  path.join(REPORTS_DIR, "fresh-diff-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_DIFF_REPORT_MD ||
  path.join(REPORTS_DIR, "fresh-diff-latest.md");
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;

const TARGET_USER = {
  id: "supply-diff-software-0-4",
  job_role: process.env.SUPPLY_DIFF_ROLE || "Software Engineer",
  keywords:
    process.env.SUPPLY_DIFF_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, typescript, react, node, ai engineer",
  location: process.env.SUPPLY_DIFF_LOCATION || "India / Remote",
  experience_level: process.env.SUPPLY_DIFF_EXPERIENCE || "0-4 years",
};

function numberEnv(name, fallback) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildTierIntervals() {
  return {
    A: Math.max(0, numberEnv("SUPPLY_DIFF_TIER_A_INTERVAL_HOURS", 4)),
    B: Math.max(0, numberEnv("SUPPLY_DIFF_TIER_B_INTERVAL_HOURS", 24)),
    C: Math.max(0, numberEnv("SUPPLY_DIFF_TIER_C_INTERVAL_HOURS", 72)),
  };
}

const SURFACE_LIMIT = Math.max(0, Number(process.env.SUPPLY_DIFF_SURFACE_LIMIT || 120));
const SURFACE_OFFSET = Math.max(0, Number(process.env.SUPPLY_DIFF_SURFACE_OFFSET || 0));
const CONCURRENCY = Math.max(1, Number(process.env.SUPPLY_DIFF_CONCURRENCY || 3));
const COMPANY_TIMEOUT_MS = Math.max(5000, Number(process.env.SUPPLY_DIFF_COMPANY_TIMEOUT_MS || 45000));
const MIN_CHECK_INTERVAL_HOURS = Math.max(
  0,
  Number(process.env.SUPPLY_DIFF_MIN_CHECK_INTERVAL_HOURS || 0),
);
const WRITE_CACHE = ["1", "true", "yes", "on"].includes(
  String(process.env.SUPPLY_DIFF_WRITE_CACHE || "").trim().toLowerCase(),
);
const CACHE_REPORT_ONLY = ["1", "true", "yes", "on"].includes(
  String(process.env.SUPPLY_DIFF_CACHE_REPORT_ONLY || "").trim().toLowerCase(),
);
const TIERED_SURFACE_SELECTION = !["0", "false", "no", "off"].includes(
  String(process.env.SUPPLY_DIFF_TIERED || "1").trim().toLowerCase(),
);
const TIER_INTERVALS = buildTierIntervals();

function readCsvEnv(name) {
  return String(process.env[name] || "")
    .split(",")
    .map((item) => safeText(item, 240).toLowerCase())
    .filter(Boolean);
}

function countBy(rows = [], mapper) {
  const counts = {};
  for (const row of rows) {
    const key = mapper(row) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function withTimeout(promise, timeoutMs, fallback) {
  let timeoutId;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timeoutId = setTimeout(() => resolve(fallback), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timeoutId));
}

function evaluateJob(job, { wasNew }) {
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const profileRejectNoFresh = getProfileRejectionReason(job, TARGET_USER, {
    skipFresh: true,
  });
  const score = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const radarCandidate = isRadarCandidate(job);
  const indiaValid = isStrictIndiaCacheJob(job);
  const postedFresh = isPreviewActiveJob(job);
  const hasExplicitPostedDate = Boolean(freshness.source_posted_at);
  const firstSeenFresh = Boolean(wasNew && !hasExplicitPostedDate);
  const profileFit = radarCandidate && indiaValid && !profileRejectNoFresh && score.score >= 65;
  const strongMatch = profileFit && (postedFresh || firstSeenFresh);

  return {
    radarCandidate,
    indiaValid,
    postedFresh,
    firstSeenFresh,
    profileFit,
    strongMatch,
    score: score.score,
    tier: score.tier,
    locationStatus: location.status,
    freshnessBucket: freshness.bucket,
    freshnessLabel: freshness.label,
    freshnessSource: freshness.source,
    experience: classifyExperienceLevel(job),
    rejectionReason:
      !radarCandidate
        ? "not_engineering_radar_candidate"
        : !indiaValid
          ? "not_india_valid"
          : profileRejectNoFresh
            ? profileRejectNoFresh
            : !postedFresh && !firstSeenFresh
              ? "not_fresh_by_posted_or_first_seen"
              : score.score < 65
                ? "low_score"
                : "",
  };
}

function summarizeJob(job, verdict, fingerprintRow) {
  return {
    title: job.title,
    company: job.company,
    location: job.location,
    posted: job.posted || "",
    firstSeenAt: fingerprintRow?.firstSeenAt || "",
    lastSeenAt: fingerprintRow?.lastSeenAt || "",
    score: verdict.score,
    tier: verdict.tier,
    locationStatus: verdict.locationStatus,
    freshnessBucket: verdict.freshnessBucket,
    freshnessProof: verdict.firstSeenFresh ? "first_seen_by_nextoffer" : verdict.freshnessSource || "posted",
    experience: verdict.experience,
    url: job.url,
  };
}

function isCacheDeliveryCandidate(row = {}) {
  const verdict = row.verdict || {};
  return Boolean(verdict.strongMatch);
}

function buildCacheCandidateJob(row = {}) {
  const job = row.rawJob || {};
  const fingerprint = row.fingerprintRow || {};

  return {
    ...job,
    first_seen: fingerprint.firstSeenAt || job.first_seen || job.firstSeenAt || "",
    last_seen: fingerprint.lastSeenAt || job.last_seen || job.lastSeenAt || "",
  };
}

async function crawlSurface(memory, surface, runId, now) {
  const companyEntity = memory.companyEntities?.[surface.companyId] || {};
  const company = surfaceToCompany(surface, companyEntity);

  try {
    const jobs = await withTimeout(
      fetchCompanyJobs(company),
      COMPANY_TIMEOUT_MS,
      { timeout: true, jobs: [] },
    );
    if (jobs?.timeout) {
      markSurfaceCrawl(memory, surface.id, {
        now,
        failReason: "timeout",
        jobCount: 0,
        strongMatchCount: 0,
        remoteStrongMatchCount: 0,
        cacheEligibleCount: 0,
      });
      return {
        surfaceId: surface.id,
        company: company.name,
        atsType: surface.atsType,
        tier: surface.tier || "",
        producerScore: Number(surface.producerScore || 0),
        status: "timeout",
        jobsFetched: 0,
        newJobs: 0,
        strongMatches: 0,
        remoteStrongMatches: 0,
        cacheWriteEligibleJobs: 0,
        rows: [],
        error: "timeout",
      };
    }

    const rows = [];
    for (const job of Array.isArray(jobs) ? jobs : []) {
      const existing = memory.jobFingerprints;
      const fingerprintBefore = Object.prototype.hasOwnProperty.call(existing, jobFingerprint(job));
      const verdict = evaluateJob(job, { wasNew: !fingerprintBefore });
      const { isNew, row } = upsertJobFingerprint(memory, job, {
        now,
        runId,
        surfaceId: surface.id,
        status: "active",
        verdict,
      });
      rows.push({
        isNew,
        verdict,
        rawJob: {
          ...job,
          first_seen: row.firstSeenAt,
          last_seen: row.lastSeenAt,
        },
        fingerprintRow: row,
        job: summarizeJob(job, verdict, row),
      });
    }

    const strongMatches = rows.filter((row) => row.verdict.strongMatch);
    const newJobs = rows.filter((row) => row.isNew);
    const remoteStrongMatches = strongMatches.filter((row) =>
      ["india_remote_verified", "global_india_eligible", "no_restriction_remote"].includes(
        row.verdict.locationStatus,
      ),
    );
    const cacheEligibleRows = rows.filter(isCacheDeliveryCandidate);
    markSurfaceCrawl(memory, surface.id, {
      now,
      status: rows.length ? "verified" : "candidate",
      failReason: rows.length ? "" : "empty_or_no_fetchable_jobs",
      jobCount: rows.length,
      newJobCount: newJobs.length,
      strongMatchCount: strongMatches.length,
      remoteStrongMatchCount: remoteStrongMatches.length,
      cacheEligibleCount: cacheEligibleRows.length,
    });

    return {
      surfaceId: surface.id,
      company: company.name,
      atsType: surface.atsType,
      tier: surface.tier || "",
      producerScore: Number(surface.producerScore || 0),
      status: "ok",
      jobsFetched: rows.length,
      newJobs: newJobs.length,
      strongMatches: strongMatches.length,
      remoteStrongMatches: remoteStrongMatches.length,
      cacheWriteEligibleJobs: cacheEligibleRows.length,
      rows,
      error: "",
    };
  } catch (error) {
    markSurfaceCrawl(memory, surface.id, {
      now,
      failReason: error.message,
      jobCount: 0,
      strongMatchCount: 0,
      remoteStrongMatchCount: 0,
      cacheEligibleCount: 0,
    });
    return {
      surfaceId: surface.id,
      company: company.name,
      atsType: surface.atsType,
      tier: surface.tier || "",
      producerScore: Number(surface.producerScore || 0),
      status: "error",
      jobsFetched: 0,
      newJobs: 0,
      strongMatches: 0,
      remoteStrongMatches: 0,
      cacheWriteEligibleJobs: 0,
      rows: [],
      error: error.message,
    };
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const output = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      output[index] = await mapper(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return output;
}

async function buildReport({ memoryPath = MEMORY_PATH } = {}) {
  const startedAt = new Date().toISOString();
  const runId = `crawl:${startedAt}`;
  const memory = loadMemory(memoryPath);
  const before = summarizeMemory(memory);
  const surfaces = selectDueSurfaces(memory, {
    limit: SURFACE_LIMIT,
    offset: SURFACE_OFFSET,
    atsTypes: readCsvEnv("SUPPLY_DIFF_ATS_TYPES"),
    targets: readCsvEnv("SUPPLY_DIFF_TARGETS"),
    minIntervalHours: MIN_CHECK_INTERVAL_HOURS,
    tiered: TIERED_SURFACE_SELECTION,
    tierIntervals: TIER_INTERVALS,
    now: startedAt,
  });

  console.log(`Supply diff crawler: surfaces=${surfaces.length}, limit=${SURFACE_LIMIT}, concurrency=${CONCURRENCY}`);

  const surfaceResults = await mapWithConcurrency(surfaces, CONCURRENCY, async (surface, index) => {
    const result = await crawlSurface(memory, surface, runId, new Date().toISOString());
    console.log(
      `${index + 1}/${surfaces.length} ${result.company}: jobs=${result.jobsFetched} new=${result.newJobs} strong=${result.strongMatches} ${result.status}`,
    );
    return result;
  });

  const finishedAt = new Date().toISOString();
  const allRows = surfaceResults.flatMap((result) => result.rows || []);
  const strongRows = allRows.filter((row) => row.verdict.strongMatch);
  const newRows = allRows.filter((row) => row.isNew);
  const profileRows = allRows.filter((row) => row.verdict.profileFit);
  const indiaRows = allRows.filter((row) => row.verdict.indiaValid);
  const postedFreshRows = allRows.filter((row) => row.verdict.postedFresh);
  const firstSeenFreshRows = allRows.filter((row) => row.verdict.firstSeenFresh);
  const cacheCandidateRows = allRows.filter(isCacheDeliveryCandidate);
  const remoteStrongRows = strongRows.filter((row) =>
    ["india_remote_verified", "global_india_eligible", "no_restriction_remote"].includes(
      row.verdict.locationStatus,
    ),
  );

  const run = {
    id: runId,
    startedAt,
    finishedAt,
    surfacesChecked: surfaceResults.length,
    jobsFetched: allRows.length,
    newJobs: newRows.length,
    strongMatches: strongRows.length,
    remoteStrongMatches: remoteStrongRows.length,
    cacheWriteEligibleJobs: cacheCandidateRows.length,
    selectedTierCounts: countBy(surfaces, (surface) => surface.tier),
  };
  recordCrawlRun(memory, run);
  const saved = saveMemory(memory, memoryPath);
  const after = summarizeMemory(saved);
  const cacheWrite = WRITE_CACHE
    ? await saveJobsToCache(cacheCandidateRows.map(buildCacheCandidateJob), {
        now: finishedAt,
        reportOnly: CACHE_REPORT_ONLY,
      })
    : buildEmptyCacheWriteReport({
        skipped: true,
        skippedReason: "SUPPLY_DIFF_WRITE_CACHE is not enabled",
      });

  return {
    generatedAt: finishedAt,
    startedAt,
    finishedAt,
    runId,
    memoryPath: path.relative(process.cwd(), memoryPath),
    rule:
      WRITE_CACHE
        ? "Closed-loop diff crawler. It fetches official surfaces, updates supply memory fingerprints, and upserts only strong profile-fit official-source jobs into job_cache; it does not edit registry code or send Telegram."
        : "Report-only diff crawler. It fetches official surfaces, updates supply memory fingerprints, and proves first-seen freshness; it does not write job_cache, edit registry code, or send Telegram.",
    targetUser: TARGET_USER,
    config: {
      surfaceLimit: SURFACE_LIMIT,
      surfaceOffset: SURFACE_OFFSET,
      concurrency: CONCURRENCY,
      companyTimeoutMs: COMPANY_TIMEOUT_MS,
      minCheckIntervalHours: MIN_CHECK_INTERVAL_HOURS,
      tieredSurfaceSelection: TIERED_SURFACE_SELECTION,
      tierIntervalsHours: TIER_INTERVALS,
      atsTypes: readCsvEnv("SUPPLY_DIFF_ATS_TYPES"),
      targets: readCsvEnv("SUPPLY_DIFF_TARGETS"),
    },
    before,
    after,
    summary: {
      surfacesSelected: surfaces.length,
      surfacesChecked: surfaceResults.length,
      surfacesOk: surfaceResults.filter((result) => result.status === "ok").length,
      surfacesFailed: surfaceResults.filter((result) => result.status !== "ok").length,
      jobsFetched: allRows.length,
      newFingerprints: newRows.length,
      indiaValidJobs: indiaRows.length,
      postedFreshJobs: postedFreshRows.length,
      firstSeenFreshJobs: firstSeenFreshRows.length,
      profileFitJobs: profileRows.length,
      strongMatches: strongRows.length,
      remoteStrongMatches: remoteStrongRows.length,
      cacheWriteEligibleJobs: cacheCandidateRows.length,
      cacheSavedJobs: cacheWrite.savedJobs || 0,
      byAtsType: countBy(surfaceResults, (row) => row.atsType),
      bySelectedTier: countBy(surfaces, (surface) => surface.tier),
      selectedNeverChecked: surfaces.filter((surface) => !surface.lastCheckedAt).length,
      selectedKnownProducers: surfaces.filter((surface) => Number(surface.producerScore || 0) >= 50).length,
      rejectReasons: countBy(
        allRows.filter((row) => !row.verdict.strongMatch),
        (row) => row.verdict.rejectionReason,
      ),
    },
    strongMatches: strongRows
      .sort((left, right) => Number(right.job.score || 0) - Number(left.job.score || 0))
      .slice(0, 50)
      .map((row) => row.job),
    newJobs: newRows.slice(0, 80).map((row) => row.job),
    cacheWrite,
    surfaceResults: surfaceResults.map((result) => ({
      surfaceId: result.surfaceId,
      company: result.company,
      atsType: result.atsType,
      tier: result.tier,
      producerScore: result.producerScore,
      status: result.status,
      jobsFetched: result.jobsFetched,
      newJobs: result.newJobs,
      strongMatches: result.strongMatches,
      remoteStrongMatches: result.remoteStrongMatches,
      cacheWriteEligibleJobs: result.cacheWriteEligibleJobs,
      error: result.error,
      sampleStrong: (result.rows || [])
        .filter((row) => row.verdict.strongMatch)
        .slice(0, 3)
        .map((row) => row.job),
    })),
  };
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Fresh Diff Crawler",
    "",
    `Generated: ${report.generatedAt}`,
    `Memory: ${report.memoryPath}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Surfaces selected: ${s.surfacesSelected || 0}`,
    `- Surfaces checked: ${s.surfacesChecked || 0}`,
    `- Selected tiers A/B/C: ${(s.bySelectedTier || {}).A || 0}/${(s.bySelectedTier || {}).B || 0}/${(s.bySelectedTier || {}).C || 0}`,
    `- Selected never checked: ${s.selectedNeverChecked || 0}`,
    `- Selected known producers: ${s.selectedKnownProducers || 0}`,
    `- Surfaces ok/failed: ${s.surfacesOk || 0}/${s.surfacesFailed || 0}`,
    `- Jobs fetched: ${s.jobsFetched || 0}`,
    `- New fingerprints: ${s.newFingerprints || 0}`,
    `- India-valid jobs: ${s.indiaValidJobs || 0}`,
    `- Posted-fresh jobs: ${s.postedFreshJobs || 0}`,
    `- First-seen fresh jobs: ${s.firstSeenFreshJobs || 0}`,
    `- 0-4 profile-fit jobs: ${s.profileFitJobs || 0}`,
    `- Strong matches: ${s.strongMatches || 0}`,
    `- Remote strong matches: ${s.remoteStrongMatches || 0}`,
    `- Cache-write eligible jobs: ${s.cacheWriteEligibleJobs || 0}`,
    `- Cache jobs saved: ${s.cacheSavedJobs || 0}`,
    "",
    "## Strong Matches",
    "",
  ];

  if (!report.strongMatches?.length) {
    lines.push("- None this run.");
  } else {
    for (const job of report.strongMatches.slice(0, 25)) {
      lines.push(
        `- ${job.company} - ${job.title} - ${job.location} - score=${job.score} - ${job.freshnessProof} - ${job.url}`,
      );
    }
  }

  lines.push("", "## New Jobs Seen", "");
  if (!report.newJobs?.length) {
    lines.push("- None.");
  } else {
    for (const job of report.newJobs.slice(0, 25)) {
      lines.push(`- ${job.company} - ${job.title} - ${job.location} - ${job.url}`);
    }
  }

  lines.push("", "## Reject Reasons", "");
  const rejectReasons = s.rejectReasons || {};
  if (!Object.keys(rejectReasons).length) {
    lines.push("- None.");
  } else {
    for (const [reason, count] of Object.entries(rejectReasons)) {
      lines.push(`- ${reason}: ${count}`);
    }
  }

  lines.push("", "## Surface Production", "");
  const surfaceResults = report.surfaceResults || [];
  if (!surfaceResults.length) {
    lines.push("- None.");
  } else {
    for (const item of surfaceResults
      .slice()
      .sort((left, right) => {
        const eligibleDelta =
          Number(right.cacheWriteEligibleJobs || 0) - Number(left.cacheWriteEligibleJobs || 0);
        if (eligibleDelta !== 0) return eligibleDelta;
        const strongDelta = Number(right.strongMatches || 0) - Number(left.strongMatches || 0);
        if (strongDelta !== 0) return strongDelta;
        return Number(right.jobsFetched || 0) - Number(left.jobsFetched || 0);
      })
      .slice(0, 25)) {
      lines.push(
        `- ${item.company} (${item.atsType}, tier ${item.tier || "C"}, score ${item.producerScore || 0}): jobs=${item.jobsFetched || 0}, new=${item.newJobs || 0}, strong=${item.strongMatches || 0}, cache=${item.cacheWriteEligibleJobs || 0}, ${item.status}${item.error ? `, ${item.error}` : ""}`,
      );
    }
  }

  const cacheWrite = report.cacheWrite || {};
  lines.push(
    "",
    "## Cache Write",
    "",
    `- Enabled: ${cacheWrite.attempted ? "yes" : "no"}`,
    `- Report-only: ${cacheWrite.reportOnly ? "yes" : "no"}`,
    `- Skipped: ${cacheWrite.skipped ? "yes" : "no"}`,
    `- Skip reason: ${cacheWrite.skippedReason || "none"}`,
    `- Raw candidates: ${cacheWrite.rawJobs || 0}`,
    `- Unique candidates: ${cacheWrite.uniqueCandidates || 0}`,
    `- Strict India jobs: ${cacheWrite.strictIndiaJobs || 0}`,
    `- Freshness eligible jobs: ${cacheWrite.freshnessEligibleJobs || 0}`,
    `- Saved jobs: ${cacheWrite.savedJobs || 0}`,
  );

  lines.push(
    "",
    "## Next Move",
    "",
    "- Strong matches here are official-source candidates proven by current gates plus posted-date freshness, or first-seen freshness only when the source has no explicit posted date.",
    "- Cache writes contain only strong profile-fit official-source matches for the configured target lane. Raw discovery leads still never bypass the gates.",
    "- Promote surfaces that repeatedly produce strong matches into the permanent ProductCompanyRadar watchlist.",
    "- Keep failed surfaces in memory with cooldown instead of rediscovering them from scratch.",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  const report = await buildReport();
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log("Supply diff crawler ok.");
  console.log(`Strong matches: ${report.summary.strongMatches}`);
  console.log(`New fingerprints: ${report.summary.newFingerprints}`);
  console.log(`Cache saved: ${report.summary.cacheSavedJobs || 0}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    const report = {
      generatedAt: new Date().toISOString(),
      status: "failed",
      error: error.message,
      memoryPath: path.relative(process.cwd(), MEMORY_PATH),
      summary: {},
    };
    writeJson(OUTPUT_JSON, report);
    fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
    console.error(`Supply diff crawler failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildMarkdown,
  buildReport,
  evaluateJob,
};
