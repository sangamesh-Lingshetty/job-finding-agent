require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  classifyExperienceLevel,
  getExperienceFit,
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
const {
  buildDecisionShadowReport,
} = require("./build-strong-match-score-audit");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_DIFF_REPORT_JSON ||
  path.join(REPORTS_DIR, "fresh-diff-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_DIFF_REPORT_MD ||
  path.join(REPORTS_DIR, "fresh-diff-latest.md");
const FAILED_JSON =
  process.env.SUPPLY_DIFF_FAILED_REPORT_JSON ||
  path.join(REPORTS_DIR, "fresh-diff-failed-latest.json");
const FAILED_MD =
  process.env.SUPPLY_DIFF_FAILED_REPORT_MD ||
  path.join(REPORTS_DIR, "fresh-diff-failed-latest.md");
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
const MISSION_FIRST_SELECTION = !["0", "false", "no", "off"].includes(
  String(process.env.SUPPLY_DIFF_MISSION_FIRST || "1").trim().toLowerCase(),
);
const ALLOW_ZERO_JOB_SNAPSHOT = ["1", "true", "yes", "on"].includes(
  String(process.env.SUPPLY_DIFF_ALLOW_ZERO_JOB_SNAPSHOT || "").trim().toLowerCase(),
);
const TIER_INTERVALS = buildTierIntervals();
const MISSION_SOURCE_POSTED_WINDOW_HOURS = Math.max(
  1,
  Number(process.env.SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS || 48),
);

const MISSION_REMOTE_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "global_india_eligible",
]);

const BACKUP_REMOTE_LOCATION_STATUSES = new Set([
  "no_restriction_remote",
]);

const MISSION_EXPERIENCE_LEVELS = new Set(["early", "mid"]);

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

function hoursBetween(left, right) {
  const leftMs = Date.parse(left || "");
  const rightMs = Date.parse(right || "");
  if (!Number.isFinite(leftMs) || !Number.isFinite(rightMs)) return Number.POSITIVE_INFINITY;
  return Math.abs(rightMs - leftMs) / (60 * 60 * 1000);
}

function isMissionRemoteStatus(status = "") {
  return MISSION_REMOTE_LOCATION_STATUSES.has(status);
}

function isRemoteFirstStatus(status = "") {
  return isMissionRemoteStatus(status) || BACKUP_REMOTE_LOCATION_STATUSES.has(status);
}

function isMissionExperience(verdict = {}) {
  return (
    MISSION_EXPERIENCE_LEVELS.has(String(verdict.experience || "").toLowerCase()) &&
    verdict.experienceFitStatus === "experience_verified"
  );
}

function hasMissionFreshness(verdict = {}, generatedAt = new Date().toISOString()) {
  if (verdict.sourcePostedAt) {
    return hoursBetween(verdict.sourcePostedAt, generatedAt) <= MISSION_SOURCE_POSTED_WINDOW_HOURS;
  }
  return Boolean(verdict.firstSeenFresh);
}

function hasFreshnessWithinHours(verdict = {}, generatedAt = new Date().toISOString(), hours = 48) {
  if (verdict.sourcePostedAt) {
    return hoursBetween(verdict.sourcePostedAt, generatedAt) <= hours;
  }
  return Boolean(verdict.firstSeenFresh);
}

function jobText(row = {}) {
  const job = row.rawJob || row.job || {};
  return safeText([job.title, job.company, job.location, job.description, job.summary].filter(Boolean).join(" "), 4000);
}

function isInternshipRow(row = {}) {
  return /\bintern(ship)?\b/i.test(jobText(row));
}

function isSeniorRejectedRow(row = {}) {
  const verdict = row.verdict || {};
  return (
    verdict.rejectionReason === "level" &&
    /\b(senior|sr\.?|staff|lead|principal|manager)\b/i.test(
      `${jobText(row)} ${verdict.experience || ""} ${verdict.experienceFitLabel || ""} ${verdict.experienceFitReason || ""}`,
    )
  );
}

function isFourPlusRejectedRow(row = {}) {
  const verdict = row.verdict || {};
  return (
    verdict.rejectionReason === "level" &&
    /\b(?:4\+|4\s*\+\s*years|minimum\s+4|5\+|6\+|7\+|8\+|five\s+years|six\s+years)\b/i.test(
      `${jobText(row)} ${verdict.experienceFitLabel || ""} ${verdict.experienceFitReason || ""}`,
    )
  );
}

function isRemoteEarlyCareerRow(row = {}) {
  const verdict = row.verdict || {};
  return Boolean(
    verdict.strongMatch &&
      isRemoteFirstStatus(verdict.locationStatus) &&
      isMissionExperience(verdict) &&
      !isInternshipRow(row),
  );
}

function isOpenLevelBackupRow(row = {}) {
  const verdict = row.verdict || {};
  return Boolean(
    verdict.strongMatch &&
      isRemoteFirstStatus(verdict.locationStatus) &&
      String(verdict.experienceFitStatus || "").toLowerCase() === "open_level",
  );
}

function isMissionStrongRow(row = {}, generatedAt = new Date().toISOString()) {
  const verdict = row.verdict || {};
  return Boolean(
    verdict.strongMatch &&
      isMissionRemoteStatus(verdict.locationStatus) &&
      isMissionExperience(verdict) &&
      !isInternshipRow(row) &&
      hasMissionFreshness(verdict, generatedAt) &&
      Number(verdict.score || 0) >= 80,
  );
}

function yieldPer100(count, surfacesChecked) {
  const denominator = Number(surfacesChecked || 0);
  if (!denominator) return 0;
  return Number(((Number(count || 0) / denominator) * 100).toFixed(2));
}

function isInvalidZeroJobSnapshot({ surfaces = [], surfaceResults = [], allRows = [] } = {}) {
  if (ALLOW_ZERO_JOB_SNAPSHOT) return false;
  if (surfaces.length < 10) return false;
  if (surfaceResults.length < Math.min(10, surfaces.length)) return false;
  return allRows.length === 0;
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
  const experienceFit = getExperienceFit(job, TARGET_USER);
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
    sourcePostedAt: freshness.source_posted_at || "",
    experience: classifyExperienceLevel(job),
    experienceFitStatus: experienceFit.status,
    experienceFitLabel: experienceFit.label,
    experienceFitReason: experienceFit.reason || "",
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
    sourcePostedAt: verdict.sourcePostedAt || "",
    experience: verdict.experience,
    experienceFitStatus: verdict.experienceFitStatus || "",
    experienceFitLabel: verdict.experienceFitLabel || "",
    experienceFitReason: verdict.experienceFitReason || "",
    missionStrong: isMissionStrongRow({ verdict, rawJob: job }, fingerprintRow?.lastSeenAt || new Date().toISOString()),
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
        remoteEarlyCareerJobCount: 0,
        missionRemoteIndiaJobCount: 0,
        explicitExperienceFitJobCount: 0,
        fresh48hMissionJobCount: 0,
        missionStrongMatchCount: 0,
      });
      return {
        surfaceId: surface.id,
        company: company.name,
        atsType: surface.atsType,
        tier: surface.tier || "",
        missionTier: surface.missionTier || "",
        producerScore: Number(surface.producerScore || 0),
        missionProducerScore: Number(surface.missionProducerScore || 0),
        status: "timeout",
        jobsFetched: 0,
        newJobs: 0,
        strongMatches: 0,
        remoteStrongMatches: 0,
        remoteEarlyCareerJobs: 0,
        missionRemoteIndiaJobs: 0,
        explicitExperienceFitJobs: 0,
        fresh48hMissionJobs: 0,
        missionStrongMatches: 0,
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
      isRemoteFirstStatus(row.verdict.locationStatus),
    );
    const remoteEarlyCareerRows = rows.filter(isRemoteEarlyCareerRow);
    const missionRemoteIndiaRows = rows.filter((row) =>
      isMissionRemoteStatus(row.verdict.locationStatus),
    );
    const explicitExperienceFitRows = rows.filter((row) => isMissionExperience(row.verdict));
    const fresh48hMissionRows = rows.filter((row) => isMissionStrongRow(row, now));
    const missionStrongRows = fresh48hMissionRows;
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
      remoteEarlyCareerJobCount: remoteEarlyCareerRows.length,
      missionRemoteIndiaJobCount: missionRemoteIndiaRows.length,
      explicitExperienceFitJobCount: explicitExperienceFitRows.length,
      fresh48hMissionJobCount: fresh48hMissionRows.length,
      missionStrongMatchCount: missionStrongRows.length,
    });

    return {
      surfaceId: surface.id,
      company: company.name,
      atsType: surface.atsType,
      tier: surface.tier || "",
      missionTier: surface.missionTier || "",
      producerScore: Number(surface.producerScore || 0),
      missionProducerScore: Number(surface.missionProducerScore || 0),
      status: "ok",
      jobsFetched: rows.length,
      newJobs: newJobs.length,
      strongMatches: strongMatches.length,
      remoteStrongMatches: remoteStrongMatches.length,
      remoteEarlyCareerJobs: remoteEarlyCareerRows.length,
      missionRemoteIndiaJobs: missionRemoteIndiaRows.length,
      explicitExperienceFitJobs: explicitExperienceFitRows.length,
      fresh48hMissionJobs: fresh48hMissionRows.length,
      missionFreshWindowHours: MISSION_SOURCE_POSTED_WINDOW_HOURS,
      missionStrongMatches: missionStrongRows.length,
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
      remoteEarlyCareerJobCount: 0,
      missionRemoteIndiaJobCount: 0,
      explicitExperienceFitJobCount: 0,
      fresh48hMissionJobCount: 0,
      missionStrongMatchCount: 0,
    });
    return {
      surfaceId: surface.id,
      company: company.name,
      atsType: surface.atsType,
      tier: surface.tier || "",
      missionTier: surface.missionTier || "",
      producerScore: Number(surface.producerScore || 0),
      missionProducerScore: Number(surface.missionProducerScore || 0),
      status: "error",
      jobsFetched: 0,
      newJobs: 0,
      strongMatches: 0,
      remoteStrongMatches: 0,
      remoteEarlyCareerJobs: 0,
      missionRemoteIndiaJobs: 0,
      explicitExperienceFitJobs: 0,
      fresh48hMissionJobs: 0,
      missionStrongMatches: 0,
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
    missionFirst: MISSION_FIRST_SELECTION,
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
  const fresh48hRows = allRows.filter((row) => hasFreshnessWithinHours(row.verdict, finishedAt, 48));
  const firstSeenFreshRows = allRows.filter((row) => row.verdict.firstSeenFresh);
  const cacheCandidateRows = allRows.filter(isCacheDeliveryCandidate);
  const remoteStrongRows = strongRows.filter((row) =>
    isRemoteFirstStatus(row.verdict.locationStatus),
  );
  const softwareFamilyRows = allRows.filter((row) => row.verdict.radarCandidate);
  const remoteEarlyCareerRows = allRows.filter(isRemoteEarlyCareerRow);
  const openLevelBackupRows = allRows.filter(isOpenLevelBackupRow);
  const internshipRejectedRows = allRows.filter(isInternshipRow);
  const seniorRejectedRows = allRows.filter(isSeniorRejectedRow);
  const fourPlusRejectedRows = allRows.filter(isFourPlusRejectedRow);
  const missionRemoteIndiaRows = allRows.filter((row) => isMissionRemoteStatus(row.verdict.locationStatus));
  const explicitExperienceFitRows = allRows.filter((row) => isMissionExperience(row.verdict));
  const fresh48hMissionRows = allRows.filter((row) => isMissionStrongRow(row, finishedAt));

  if (isInvalidZeroJobSnapshot({ surfaces, surfaceResults, allRows })) {
    throw new Error(
      `Invalid zero-job diff snapshot: ${surfaceResults.length}/${surfaces.length} surfaces checked but 0 jobs fetched. This usually means network/source fetch failure; preserving previous latest report and memory.`,
    );
  }

  const run = {
    id: runId,
    startedAt,
    finishedAt,
    surfacesChecked: surfaceResults.length,
    jobsFetched: allRows.length,
    newJobs: newRows.length,
    strongMatches: strongRows.length,
    remoteStrongMatches: remoteStrongRows.length,
    remoteEarlyCareerJobs: remoteEarlyCareerRows.length,
    missionRemoteIndiaJobs: missionRemoteIndiaRows.length,
    explicitExperienceFitJobs: explicitExperienceFitRows.length,
    fresh48hMissionJobs: fresh48hMissionRows.length,
    missionStrongMatches: fresh48hMissionRows.length,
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
  const decisionShadow = buildDecisionShadowReport({
    rows: allRows,
    user: TARGET_USER,
    generatedAt: finishedAt,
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
      missionFirstSelection: MISSION_FIRST_SELECTION,
      missionSourcePostedWindowHours: MISSION_SOURCE_POSTED_WINDOW_HOURS,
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
      surfacesTimedOut: surfaceResults.filter((result) => result.status === "timeout").length,
      jobsFetched: allRows.length,
      newFingerprints: newRows.length,
      freshSevenDayJobs: postedFreshRows.length,
      fresh48hJobs: fresh48hRows.length,
      indiaValidJobs: indiaRows.length,
      postedFreshJobs: postedFreshRows.length,
      firstSeenFreshJobs: firstSeenFreshRows.length,
      softwareFamilyJobs: softwareFamilyRows.length,
      profileFitJobs: profileRows.length,
      strongMatches: strongRows.length,
      remoteStrongMatches: remoteStrongRows.length,
      remoteEarlyCareerJobs: remoteEarlyCareerRows.length,
      verifiedEarlyCareerJobs: remoteEarlyCareerRows.length,
      openLevelBackupJobs: openLevelBackupRows.length,
      internshipRejectedJobs: internshipRejectedRows.length,
      seniorRejectedJobs: seniorRejectedRows.length,
      fourPlusRejectedJobs: fourPlusRejectedRows.length,
      missionRemoteIndiaJobs: missionRemoteIndiaRows.length,
      explicitExperienceFitJobs: explicitExperienceFitRows.length,
      fresh48hMissionJobs: fresh48hMissionRows.length,
      missionStrongMatches: fresh48hMissionRows.length,
      missionYieldPer100Surfaces: yieldPer100(fresh48hMissionRows.length, surfaceResults.length),
      remoteYieldPer100Surfaces: yieldPer100(missionRemoteIndiaRows.length, surfaceResults.length),
      earlyCareerYieldPer100Surfaces: yieldPer100(remoteEarlyCareerRows.length, surfaceResults.length),
      cacheWriteEligibleJobs: cacheCandidateRows.length,
      cacheSavedJobs: cacheWrite.savedJobs || 0,
      decisionApplyToday: decisionShadow.summary.applyToday,
      decisionGoodBackup: decisionShadow.summary.goodBackup,
      decisionWatch: decisionShadow.summary.watch,
      decisionSkip: decisionShadow.summary.skip,
      decisionOverall80ProfileWeak: decisionShadow.summary.overall80ProfileWeak,
      byAtsType: countBy(surfaceResults, (row) => row.atsType),
      bySelectedTier: countBy(surfaces, (surface) => surface.tier),
      selectedNeverChecked: surfaces.filter((surface) => !surface.lastCheckedAt).length,
      selectedKnownProducers: surfaces.filter((surface) => Number(surface.producerScore || 0) >= 50).length,
      selectedMissionProducers: surfaces.filter((surface) => Number(surface.missionProducerScore || 0) >= 50).length,
      rejectReasons: countBy(
        allRows.filter((row) => !row.verdict.strongMatch),
        (row) => row.verdict.rejectionReason,
      ),
    },
    missionStrongMatches: fresh48hMissionRows
      .sort((left, right) => Number(right.job.score || 0) - Number(left.job.score || 0))
      .slice(0, 50)
      .map((row) => row.job),
    strongMatches: strongRows
      .sort((left, right) => Number(right.job.score || 0) - Number(left.job.score || 0))
      .slice(0, 50)
      .map((row) => row.job),
    newJobs: newRows.slice(0, 80).map((row) => row.job),
    decisionShadow,
    cacheWrite,
    surfaceResults: surfaceResults.map((result) => ({
      surfaceId: result.surfaceId,
      company: result.company,
      atsType: result.atsType,
      tier: result.tier,
      missionTier: result.missionTier,
      producerScore: result.producerScore,
      missionProducerScore: result.missionProducerScore,
      status: result.status,
      jobsFetched: result.jobsFetched,
      newJobs: result.newJobs,
      strongMatches: result.strongMatches,
      remoteStrongMatches: result.remoteStrongMatches,
      remoteEarlyCareerJobs: result.remoteEarlyCareerJobs,
      missionRemoteIndiaJobs: result.missionRemoteIndiaJobs,
      explicitExperienceFitJobs: result.explicitExperienceFitJobs,
      fresh48hMissionJobs: result.fresh48hMissionJobs,
      missionStrongMatches: result.missionStrongMatches,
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
    `- Selected mission producers: ${s.selectedMissionProducers || 0}`,
    `- Surfaces ok/failed/timed out: ${s.surfacesOk || 0}/${s.surfacesFailed || 0}/${s.surfacesTimedOut || 0}`,
    `- Jobs fetched: ${s.jobsFetched || 0}`,
    `- New fingerprints: ${s.newFingerprints || 0}`,
    `- Fresh <=7d jobs: ${s.freshSevenDayJobs || s.postedFreshJobs || 0}`,
    `- Fresh <=48h jobs: ${s.fresh48hJobs || 0}`,
    `- India-valid jobs: ${s.indiaValidJobs || 0}`,
    `- First-seen fresh jobs: ${s.firstSeenFreshJobs || 0}`,
    `- Software-family jobs: ${s.softwareFamilyJobs || 0}`,
    `- 0-4 profile-fit jobs: ${s.profileFitJobs || 0}`,
    `- Strong matches: ${s.strongMatches || 0}`,
    `- Remote strong matches: ${s.remoteStrongMatches || 0}`,
    `- Mission Remote India/global India jobs: ${s.missionRemoteIndiaJobs || 0}`,
    `- Verified early-career jobs: ${s.verifiedEarlyCareerJobs || s.remoteEarlyCareerJobs || 0}`,
    `- Open-level backup jobs: ${s.openLevelBackupJobs || 0}`,
    `- 4+ rejected jobs: ${s.fourPlusRejectedJobs || 0}`,
    `- Senior rejected jobs: ${s.seniorRejectedJobs || 0}`,
    `- Internship rejected jobs: ${s.internshipRejectedJobs || 0}`,
    `- Strict mission jobs <=${s.missionFreshWindowHours || report.config?.missionSourcePostedWindowHours || 48}h: ${s.fresh48hMissionJobs || 0}`,
    `- Mission yield per 100 surfaces: ${s.missionYieldPer100Surfaces || 0}`,
    `- Remote yield per 100 surfaces: ${s.remoteYieldPer100Surfaces || 0}`,
    `- Early-career yield per 100 surfaces: ${s.earlyCareerYieldPer100Surfaces || 0}`,
    `- Cache-write eligible jobs: ${s.cacheWriteEligibleJobs || 0}`,
    `- Cache jobs saved: ${s.cacheSavedJobs || 0}`,
    `- Shadow APPLY_TODAY: ${s.decisionApplyToday || 0}`,
    `- Shadow GOOD_BACKUP: ${s.decisionGoodBackup || 0}`,
    `- Shadow WATCH: ${s.decisionWatch || 0}`,
    `- Shadow SKIP: ${s.decisionSkip || 0}`,
    `- Shadow >=80 but weak profile: ${s.decisionOverall80ProfileWeak || 0}`,
    "",
    "## Mission Strong Matches",
    "",
  ];

  if (!report.missionStrongMatches?.length) {
    lines.push("- None this run.");
  } else {
    for (const job of report.missionStrongMatches.slice(0, 25)) {
      lines.push(
        `- ${job.company} - ${job.title} - ${job.location} - score=${job.score} - ${job.experienceFitLabel || job.experience || "experience"} - ${job.freshnessProof} - ${job.url}`,
      );
    }
  }

  lines.push(
    "",
    "## Strong Matches",
    "",
  );

  if (!report.strongMatches?.length) {
    lines.push("- None this run.");
  } else {
    for (const job of report.strongMatches.slice(0, 25)) {
      lines.push(
        `- ${job.company} - ${job.title} - ${job.location} - score=${job.score} - ${job.freshnessProof} - ${job.url}`,
      );
    }
  }

  const decisionShadow = report.decisionShadow || {};
  const decisionSummary = decisionShadow.summary || {};
  lines.push(
    "",
    "## Decision Engine Shadow",
    "",
    decisionShadow.rule || "Report-only Decision Engine shadow.",
    "",
    `- Audited jobs: ${decisionSummary.auditedJobs || 0}`,
    `- APPLY_TODAY: ${decisionSummary.applyToday || 0}`,
    `- GOOD_BACKUP: ${decisionSummary.goodBackup || 0}`,
    `- WATCH: ${decisionSummary.watch || 0}`,
    `- SKIP: ${decisionSummary.skip || 0}`,
    `- Overall >=80 but weak profile: ${decisionSummary.overall80ProfileWeak || 0}`,
    "",
    "| Decision | Company | Title | Reported | Opportunity | Profile | Reason |",
    "| --- | --- | --- | ---: | ---: | ---: | --- |",
  );

  const decisionRows = decisionShadow.rows || [];
  if (!decisionRows.length) {
    lines.push("| - | - | - | - | - | - | No non-skip candidates in this run. |");
  } else {
    for (const row of decisionRows.slice(0, 25)) {
      lines.push(
        `| ${row.decision} | ${row.company} | ${row.title} | ${row.reportedScore} | ${row.opportunityQualityScore} | ${row.profileFitScore} | ${row.decisionReason} |`,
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
        `- ${item.company} (${item.atsType}, tier ${item.tier || "C"}/${item.missionTier || "C"}, score ${item.producerScore || 0}/${item.missionProducerScore || 0}): jobs=${item.jobsFetched || 0}, new=${item.newJobs || 0}, strong=${item.strongMatches || 0}, mission=${item.missionStrongMatches || 0}, freshWindow=${item.fresh48hMissionJobs || 0}, cache=${item.cacheWriteEligibleJobs || 0}, ${item.status}${item.error ? `, ${item.error}` : ""}`,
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
    `- Mission strong matches are stricter: explicit Remote India/global-India, verified early-career/0-4 proof, no internship, score >= 80, and source posted <=${report.config?.missionSourcePostedWindowHours || 48}h or first-seen freshness only when no source date exists.`,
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
    writeJson(FAILED_JSON, report);
    fs.writeFileSync(FAILED_MD, buildMarkdown(report));
    console.error(`Supply diff crawler failed: ${error.message}`);
    console.error(`Failed report: ${path.relative(process.cwd(), FAILED_MD)}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildMarkdown,
  buildReport,
  evaluateJob,
  isInvalidZeroJobSnapshot,
};
