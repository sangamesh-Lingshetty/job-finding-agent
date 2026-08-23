require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const {
  buildUserDecisionQueue,
  classifyJob,
  dedupeJobs,
  getExperienceFit,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const TODAY = new Date().toISOString().slice(0, 10);
const OUTPUT_JSON =
  process.env.DAILY_QUALITY_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.json");
const OUTPUT_MD =
  process.env.DAILY_QUALITY_MD ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.md");
const DATED_JSON =
  process.env.DAILY_QUALITY_DATED_JSON ||
  path.join(REPORTS_DIR, `daily-quality-gate-${TODAY}.json`);
const DATED_MD =
  process.env.DAILY_QUALITY_DATED_MD ||
  path.join(REPORTS_DIR, `daily-quality-gate-${TODAY}.md`);
const FAILED_JSON =
  process.env.DAILY_QUALITY_FAILED_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-failed-latest.json");
const FAILED_MD =
  process.env.DAILY_QUALITY_FAILED_MD ||
  path.join(REPORTS_DIR, "daily-quality-gate-failed-latest.md");
const ALLOW_INVALID_SNAPSHOT = process.env.DAILY_QUALITY_ALLOW_INVALID_SNAPSHOT === "1";

function readNumberEnv(name, defaultValue) {
  const parsed = Number(process.env[name] ?? defaultValue);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

const COMPANY_LIMIT = readNumberEnv("DAILY_QUALITY_COMPANY_LIMIT", 120);
const COMPANY_OFFSET = readNumberEnv("DAILY_QUALITY_COMPANY_OFFSET", 0);
const CONCURRENCY = Number(process.env.DAILY_QUALITY_CONCURRENCY || 3);
const COMPANY_TIMEOUT_MS = Number(process.env.DAILY_QUALITY_COMPANY_TIMEOUT_MS || 45000);
const SLOW_ATS_COMPANY_TIMEOUT_MS = readNumberEnv(
  "DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS",
  60000,
);
const INCLUDE_VERIFIED_GROWTH = process.env.DAILY_QUALITY_INCLUDE_VERIFIED_GROWTH !== "0";
const VERIFIED_GROWTH_FAST_ONLY =
  process.env.DAILY_QUALITY_VERIFIED_GROWTH_FAST_ONLY === "1";
const VERIFIED_GROWTH_TIMEOUT_MS = Number(
  process.env.DAILY_QUALITY_VERIFIED_GROWTH_TIMEOUT_MS || 40000,
);
const PREVIEW_TOTAL_JOB_LIMIT = readNumberEnv("DAILY_QUALITY_PREVIEW_TOTAL_JOB_LIMIT", 0);
const PREVIEW_MAX_PER_COMPANY = readNumberEnv("DAILY_QUALITY_PREVIEW_MAX_PER_COMPANY", 3);
const DAILY_DELIVERY_MIN_JOBS = readNumberEnv("DAILY_QUALITY_MIN_SENDABLE_JOBS", 5);
const DAILY_DIRECT_ATS_MIN_JOBS = readNumberEnv("DAILY_QUALITY_MIN_DIRECT_ATS_JOBS", 5);
const NEW_ARRIVAL_WINDOW_HOURS = readNumberEnv("DAILY_QUALITY_NEW_ARRIVAL_WINDOW_HOURS", 24);
const CHILD_FETCH_TIMEOUT_MS = readNumberEnv("DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS", 30000);
const CHILD_GREENHOUSE_DETAIL_LIMIT = readNumberEnv(
  "DAILY_QUALITY_GREENHOUSE_DETAIL_LIMIT",
  10,
);
const CHILD_SMARTRECRUITERS_DETAIL_LIMIT = readNumberEnv(
  "DAILY_QUALITY_SMARTRECRUITERS_DETAIL_LIMIT",
  8,
);
const TARGETS = new Set(
  String(process.env.DAILY_QUALITY_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const TARGET_ATS_ORDER = [
  "workday",
  "oracle_cloud",
  "smartrecruiters",
  "recruitee",
  "personio",
  "workable",
  "keka",
  "kula",
  "greenhouse",
  "ashby",
  "lever",
  "freshteam",
  "pyjamahr",
  "rippling",
  "official_jsonld",
];

const TARGET_USER = {
  id: "daily-quality-software-0-4",
  job_role: process.env.DAILY_QUALITY_ROLE || "Software Engineer",
  keywords:
    process.env.DAILY_QUALITY_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: process.env.DAILY_QUALITY_LOCATION || "India / Remote",
  experience_level: process.env.DAILY_QUALITY_EXPERIENCE || "0-4 years",
};

const PREVIEW_OPTIONS = {
  applyTodayLimit: 5,
  goodBackupLimit: Number.POSITIVE_INFINITY,
  exploreOlderLimit: 0,
  verifiedWebLimit: Number.POSITIVE_INFINITY,
  maxPerCompany: PREVIEW_MAX_PER_COMPANY,
  freshnessWindow: "preview",
};
const VERIFIED_SOURCE_LANE = "Verified Startup Source";

function isVerifiedSourceLane(lane = "") {
  return lane === VERIFIED_SOURCE_LANE || lane === "Verified Source" || lane === "Verified Backup";
}

function ensureReportsDir() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function atsRank(atsType = "") {
  const index = TARGET_ATS_ORDER.indexOf(atsType);
  return index === -1 ? TARGET_ATS_ORDER.length : index;
}

function selectCompanies() {
  return PRODUCT_COMPANY_WATCHLIST
    .filter(isApprovedRegistryCompany)
    .filter((company) => company.atsType && !["unknown", "custom"].includes(company.atsType))
    .filter((company) => companyMatchesTargets(company))
    .sort((left, right) => {
      if (left.priority !== right.priority) return left.priority - right.priority;
      const rankDiff = atsRank(left.atsType) - atsRank(right.atsType);
      if (rankDiff !== 0) return rankDiff;
      return left.name.localeCompare(right.name);
    })
    .slice(COMPANY_OFFSET, COMPANY_OFFSET + COMPANY_LIMIT);
}

function companyMatchesTargets(company = {}, targets = TARGETS) {
  const activeTargets = targets instanceof Set ? targets : TARGETS;
  if (!activeTargets.size) return true;
  const keys = [
    company.name,
    `${company.atsType}:${company.atsSlug}`,
    company.atsSlug,
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
  return keys.some((key) => activeTargets.has(key));
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function addCount(target, key, amount = 1) {
  target[key] = (target[key] || 0) + amount;
}

function getCompanyTimeoutMs(company = {}) {
  if (["workday", "oracle_cloud", "kula"].includes(String(company.atsType || "").toLowerCase())) {
    return SLOW_ATS_COMPANY_TIMEOUT_MS;
  }

  return COMPANY_TIMEOUT_MS;
}

function buildTempOutputPath(prefix, name = "job") {
  const safeName = String(name || "job")
    .replace(/[^a-z0-9_-]+/gi, "_")
    .slice(0, 80);
  return path.join(
    REPORTS_DIR,
    ".tmp",
    `${prefix}-${safeName}-${process.pid}-${Date.now()}-${Math.random()
      .toString(16)
      .slice(2)}.json`,
  );
}

function cleanupTempOutput(outputPath) {
  try {
    fs.rmSync(outputPath, { force: true });
  } catch (_) {
    // ignore temp cleanup errors
  }
}

function killChildProcess(child) {
  if (!child?.pid) return;

  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true,
    });
    killer.unref();
    return;
  }

  child.kill("SIGKILL");
}

function runJsonChild(scriptName, env, timeoutMs, outputName) {
  return new Promise((resolve) => {
    const outputPath = buildTempOutputPath(outputName, env.PRODUCT_COMPANY_NAME || outputName);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", scriptName)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        RADAR_FETCH_TIMEOUT: String(CHILD_FETCH_TIMEOUT_MS),
        GREENHOUSE_DETAIL_LIMIT: String(CHILD_GREENHOUSE_DETAIL_LIMIT),
        GREENHOUSE_DETAIL_CONCURRENCY:
          process.env.DAILY_QUALITY_GREENHOUSE_DETAIL_CONCURRENCY || "8",
        SMARTRECRUITERS_DETAIL_LIMIT: String(CHILD_SMARTRECRUITERS_DETAIL_LIMIT),
        ...env,
        CHILD_OUTPUT_JSON: outputPath,
        PRODUCT_COMPANY_OUTPUT_JSON: env.PRODUCT_COMPANY_OUTPUT_JSON || outputPath,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      killChildProcess(child);
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
      cleanupTempOutput(outputPath);
      resolve({ timedOut: true, payload: null, error: "" });
    }, timeoutMs);

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.stdout.on("data", () => {
      // Drain stdout so verbose child output cannot block the parent process.
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanupTempOutput(outputPath);
      resolve({ timedOut: false, payload: null, error: error?.message || String(error) });
    });

    child.on("close", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      try {
        const payload = JSON.parse(fs.readFileSync(outputPath, "utf8") || "{}");
        cleanupTempOutput(outputPath);
        resolve({ timedOut: false, payload, error: payload.error || "" });
      } catch (error) {
        cleanupTempOutput(outputPath);
        resolve({
          timedOut: false,
          payload: null,
          error: error?.message || stderr.trim() || "child_parse_error",
        });
      }
    });
  });
}

async function fetchCompanyWithinTimeout(company) {
  const timeoutMs = getCompanyTimeoutMs(company);
  const result = await runJsonChild(
    "fetch-product-company-once.js",
    {
      PRODUCT_COMPANY_JSON: JSON.stringify(company),
      PRODUCT_COMPANY_OUTPUT_JSON: "",
      PRODUCT_COMPANY_NAME: company.name || "company",
    },
    timeoutMs,
    "daily-quality-company",
  );

  if (result.timedOut) return { timeout: true };
  if (result.error) return { error: result.error };
  return Array.isArray(result.payload?.jobs) ? result.payload.jobs : [];
}

function inspectJob(job) {
  const indiaPassed = isVerifiedLocationEligibleForUser(job, TARGET_USER);
  const freshnessPassed = isPreviewActiveJob(job);
  const locationFit = getLocationFit(job, TARGET_USER);
  const freshness = getFreshnessInfo(job);
  const experienceFit = getExperienceFit(job, TARGET_USER);
  const classification = classifyJob(job);
  let rejectionReason = "";
  let score = 0;

  if (indiaPassed && freshnessPassed) {
    rejectionReason = getProfileRejectionReason(job, TARGET_USER, { skipFresh: true });
    if (!rejectionReason) {
      score = scoreOpportunityForUser(job, TARGET_USER, { skipFresh: true });
      if (score < 65) rejectionReason = "lowScore";
    }
  }

  return {
    indiaPassed,
    freshnessPassed,
    profilePassed: indiaPassed && freshnessPassed && !rejectionReason,
    rejectionReason,
    score,
    locationStatus: locationFit.status,
    freshnessLabel: freshness.label,
    experienceStatus: experienceFit.status,
    experienceLabel: experienceFit.label,
    role: classification.role,
    level: classification.level,
  };
}

function inspectCompany(company, fetched) {
  if (!Array.isArray(fetched)) {
    return {
      stats: {
        company: company.name,
        atsType: company.atsType,
        registryStatus: company.registryStatus,
        directJobs: 0,
        radarCandidateJobs: 0,
        indiaPassed: 0,
        freshnessPassed: 0,
        indiaFreshnessPassed: 0,
        profilePassed: 0,
        seniorNoisyRejected: 0,
        lowScoreRejected: 0,
        decision: fetched?.timeout ? "fetch_timeout" : "fetch_error",
        error:
          typeof fetched?.error === "string"
            ? fetched.error
            : fetched?.error?.message || "",
      },
      jobs: [],
    };
  }

  const jobs = dedupeJobs(fetched);
  const inspected = jobs.map((job) => ({ job, gates: inspectJob(job) }));
  const radarCandidateJobs = jobs.filter(isRadarCandidate);
  const indiaFreshnessPassed = inspected.filter(
    (item) => item.gates.indiaPassed && item.gates.freshnessPassed,
  );
  const profilePassed = inspected.filter((item) => item.gates.profilePassed);
  const seniorNoisyRejected = indiaFreshnessPassed.filter((item) =>
    ["level", "role", "blocked", "stack"].includes(item.gates.rejectionReason),
  );
  const lowScoreRejected = indiaFreshnessPassed.filter(
    (item) => item.gates.rejectionReason === "lowScore",
  );

  let decision = "no_profile_passed_jobs";
  if (profilePassed.length) decision = "profile_passed_supply";
  else if (indiaFreshnessPassed.length) decision = "india_fresh_but_rejected";
  else if (inspected.some((item) => item.gates.indiaPassed)) decision = "india_but_not_fresh";
  else if (inspected.some((item) => item.gates.freshnessPassed)) decision = "fresh_but_not_india_verified";
  else if (jobs.length) decision = "direct_jobs_but_no_gate_pass";
  else decision = "empty_board";

  return {
    stats: {
      company: company.name,
      atsType: company.atsType,
      registryStatus: company.registryStatus,
      directJobs: jobs.length,
      radarCandidateJobs: radarCandidateJobs.length,
      indiaPassed: inspected.filter((item) => item.gates.indiaPassed).length,
      freshnessPassed: inspected.filter((item) => item.gates.freshnessPassed).length,
      indiaFreshnessPassed: indiaFreshnessPassed.length,
      profilePassed: profilePassed.length,
      seniorNoisyRejected: seniorNoisyRejected.length,
      lowScoreRejected: lowScoreRejected.length,
      decision,
      error: "",
    },
    jobs,
  };
}

async function fetchCompanies(companies) {
  const companyStats = [];
  const jobs = [];
  let cursor = 0;

  async function worker() {
    while (cursor < companies.length) {
      const index = cursor;
      cursor += 1;
      const company = companies[index];
      const fetched = await fetchCompanyWithinTimeout(company);
      const inspected = inspectCompany(company, fetched);

      companyStats.push(inspected.stats);
      jobs.push(...inspected.jobs);
      console.log(
        `${index + 1}/${companies.length} ${company.name}: direct=${inspected.stats.directJobs} india=${inspected.stats.indiaPassed} fresh=${inspected.stats.freshnessPassed} profile=${inspected.stats.profilePassed} ${inspected.stats.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));

  return {
    companyStats,
    jobs: dedupeJobs(jobs),
  };
}

async function fetchVerifiedGrowthWithinTimeout() {
  if (!INCLUDE_VERIFIED_GROWTH) {
    return { disabled: true, jobs: [] };
  }

  const result = await runJsonChild(
    "fetch-verified-growth-once.js",
    {
      VERIFIED_GROWTH_TARGET_USER: JSON.stringify(TARGET_USER),
      VERIFIED_GROWTH_FAST_ONLY: VERIFIED_GROWTH_FAST_ONLY ? "1" : "0",
    },
    VERIFIED_GROWTH_TIMEOUT_MS,
    "daily-quality-verified-growth",
  );

  if (result.timedOut) return { timeout: true, jobs: [] };
  if (result.error) return { error: result.error, jobs: [] };
  return { jobs: dedupeJobs(result.payload?.jobs || []) };
}

function buildVerifiedGrowthReport(fetchResult) {
  const jobs = Array.isArray(fetchResult.jobs) ? fetchResult.jobs : [];

  return {
    enabled: !fetchResult.disabled,
    timedOut: Boolean(fetchResult.timeout),
    error: fetchResult.error?.message || "",
    returnedJobs: jobs.length,
    bySource: countBy(jobs, (job) => job.source),
    note:
      "Verified source jobs are already filtered before this count: fresh, India/no-restriction remote, junior proof, and strong profile fit.",
  };
}

function compactQueueItem(item, lane) {
  const job = item.job;
  const locationStatus = item.locationFit?.status || "";
  const firstSeenAgeHours =
    item.freshness?.first_seen_age_hours === null ||
    item.freshness?.first_seen_age_hours === undefined
      ? null
      : item.freshness.first_seen_age_hours;

  return {
    lane,
    score: item.score,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    posted: job.posted || "",
    freshness: item.freshness?.label || "",
    freshnessRank: item.freshness?.rank || 0,
    firstSeenAgeHours,
    isNewArrival:
      firstSeenAgeHours !== null && firstSeenAgeHours <= NEW_ARRIVAL_WINDOW_HOURS,
    postedAgeDays: item.freshness?.posted_age_days,
    locationStatus,
    workMode: getWorkModeBucket(locationStatus),
    experience: item.experienceFit?.label || "",
    roleMatch: item.roleMatch || "",
    applyWindowScore: item.applyWindow?.score || 0,
    url: job.url,
  };
}

function getJobIdentity(job = {}) {
  const url = String(job.url || "").trim().toLowerCase();
  if (url) return `url:${url}`;

  return [
    "job",
    job.source || "",
    job.company || "",
    job.title || "",
    job.location || "",
    job.posted || job.source_posted_at || "",
  ]
    .map((value) => String(value).trim().toLowerCase())
    .join(":");
}

function getCompactJobIdentity(job = {}) {
  return getJobIdentity(job);
}

function getSourceTier(job = {}) {
  if (String(job.source || "") === "ProductCompanyRadar") return "direct_ats";
  if (["WellfoundVerifiedResearch", "CutshortVerifiedIndia", "JobicyVerifiedIndia"].includes(job.source)) {
    return "verified_startup_source";
  }
  return "other_source";
}

function compactPostProfileJob(item, status, reason = "") {
  const { job, gates } = item;
  const locationStatus = gates.locationStatus || getLocationFit(job, TARGET_USER).status;
  const workMode = getWorkModeBucket(locationStatus);
  const sourceTier = getSourceTier(job);
  const freshness = getFreshnessInfo(job);

  return {
    title: job.title || "",
    company: job.company || "",
    source: job.source || "",
    sourceTier,
    location: job.location || "",
    workMode,
    locationStatus,
    posted: job.posted || job.source_posted_at || "",
    freshness: gates.freshnessLabel || freshness.label || "",
    postedAgeDays: freshness.posted_age_days,
    score: gates.score || 0,
    role: gates.role || "",
    level: gates.level || "",
    experience: gates.experienceLabel || "",
    status,
    reason,
    url: job.url || "",
  };
}

function sortPostProfileJobs(left, right) {
  const modeDiff = getWorkModePriority(right.workMode) - getWorkModePriority(left.workMode);
  if (modeDiff !== 0) return modeDiff;

  const tierPriority = { direct_ats: 3, verified_startup_source: 2, other_source: 1 };
  const tierDiff = (tierPriority[right.sourceTier] || 0) - (tierPriority[left.sourceTier] || 0);
  if (tierDiff !== 0) return tierDiff;

  const leftAge =
    left.postedAgeDays === null || left.postedAgeDays === undefined
      ? Number.POSITIVE_INFINITY
      : left.postedAgeDays;
  const rightAge =
    right.postedAgeDays === null || right.postedAgeDays === undefined
      ? Number.POSITIVE_INFINITY
      : right.postedAgeDays;
  const ageDiff = leftAge - rightAge;
  if (ageDiff !== 0) return ageDiff;

  const scoreDiff = (right.score || 0) - (left.score || 0);
  if (scoreDiff !== 0) return scoreDiff;

  return `${left.company} ${left.title}`.localeCompare(`${right.company} ${right.title}`);
}

function buildPostProfileAudit(jobs, finalPreview) {
  const inspected = dedupeJobs(jobs).map((job) => ({ job, gates: inspectJob(job) }));
  const profilePassed = inspected.filter((item) => item.gates.profilePassed);
  const selectedPreviewIds = new Set((finalPreview.jobs || []).map(getCompactJobIdentity));

  const queue = buildUserDecisionQueue(jobs, TARGET_USER, PREVIEW_OPTIONS);
  const actualQueueItems = [
    ...queue.applyToday,
    ...queue.goodBackup,
    ...queue.exploreOlder,
    ...queue.verifiedWeb,
  ];
  const actualQueueIds = new Set(actualQueueItems.map((item) => getJobIdentity(item.job)));

  const expandedQueue = buildUserDecisionQueue(jobs, TARGET_USER, {
    ...PREVIEW_OPTIONS,
    applyTodayLimit: 100,
    goodBackupLimit: 100,
    exploreOlderLimit: 100,
    verifiedWebLimit: 100,
  });
  const expandedQueueIds = new Set(
    [
      ...expandedQueue.applyToday,
      ...expandedQueue.goodBackup,
      ...expandedQueue.exploreOlder,
      ...expandedQueue.verifiedWeb,
    ].map((item) => getJobIdentity(item.job)),
  );

  const noCompanyCapQueue = buildUserDecisionQueue(jobs, TARGET_USER, {
    ...PREVIEW_OPTIONS,
    applyTodayLimit: 100,
    goodBackupLimit: 100,
    exploreOlderLimit: 100,
    verifiedWebLimit: 100,
    maxPerCompany: 100,
  });
  const noCompanyCapQueueIds = new Set(
    [
      ...noCompanyCapQueue.applyToday,
      ...noCompanyCapQueue.goodBackup,
      ...noCompanyCapQueue.exploreOlder,
      ...noCompanyCapQueue.verifiedWeb,
    ].map((item) => getJobIdentity(item.job)),
  );

  const rows = profilePassed.map((item) => {
    const id = getJobIdentity(item.job);
    if (selectedPreviewIds.has(id)) {
      return compactPostProfileJob(item, "selected_preview", "shown in preview shortlist");
    }
    if (actualQueueIds.has(id)) {
      return compactPostProfileJob(
        item,
        "selected_queue_hidden_by_preview_cap",
        "qualified for a preview lane, but lost the final 15-job cap",
      );
    }
    if (expandedQueueIds.has(id)) {
      return compactPostProfileJob(
        item,
        "hidden_by_lane_limit",
        "qualified when lane limits are expanded, but lost apply-today/strong-match/verified-source lane limits",
      );
    }
    if (noCompanyCapQueueIds.has(id)) {
      return compactPostProfileJob(
        item,
        "hidden_by_company_cap",
        "qualified only when per-company cap is removed",
      );
    }
    return compactPostProfileJob(
      item,
      "profile_passed_but_not_preview_lane",
      "passed basic profile gate, but missed stricter preview lane rules like direct/verified source, early-career proof, role-match, apply-window, or verified remote label",
    );
  });

  const selected = rows
    .filter((job) => job.status === "selected_preview")
    .sort(sortPostProfileJobs);
  const notSelected = rows
    .filter((job) => job.status !== "selected_preview")
    .sort(sortPostProfileJobs);

  return {
    profilePassedCount: profilePassed.length,
    selectedPreviewCount: selected.length,
    notSelectedCount: notSelected.length,
    statusCounts: countBy(rows, (job) => job.status),
    reasonCounts: countBy(notSelected, (job) => job.reason),
    workModeCounts: countWorkModes(rows),
    sourceTierCounts: countBy(rows, (job) => job.sourceTier),
    selectedWorkModeCounts: countWorkModes(selected),
    notSelectedWorkModeCounts: countWorkModes(notSelected),
    directRemoteProfilePassedCount: rows.filter(
      (job) => job.sourceTier === "direct_ats" && job.workMode === "remote",
    ).length,
    verifiedRemoteProfilePassedCount: rows.filter(
      (job) => job.sourceTier === "verified_startup_source" && job.workMode === "remote",
    ).length,
    selected: selected.slice(0, 20),
    notSelected: notSelected.slice(0, 30),
  };
}

function getWorkModeBucket(locationStatus = "") {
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

function countWorkModes(jobs = []) {
  return {
    remote: jobs.filter((job) => job.workMode === "remote").length,
    hybrid: jobs.filter((job) => job.workMode === "hybrid").length,
    onsite: jobs.filter((job) => job.workMode === "onsite").length,
    other: jobs.filter((job) => job.workMode === "other").length,
  };
}

function getWorkModePriority(workMode = "") {
  return { remote: 3, hybrid: 2, onsite: 1, other: 0 }[workMode] || 0;
}

function getLanePriority(lane = "") {
  return {
    "Apply Today": 4,
    "Strong Match": 3,
    [VERIFIED_SOURCE_LANE]: 2,
    "Verified Backup": 2,
    "Explore Older": 1,
  }[lane] || 0;
}

function compareFreshFirstPreviewJobs(a, b) {
  const workModeDiff = getWorkModePriority(b.workMode) - getWorkModePriority(a.workMode);
  if (workModeDiff !== 0) return workModeDiff;

  const newArrivalDiff = Number(b.isNewArrival) - Number(a.isNewArrival);
  if (newArrivalDiff !== 0) return newArrivalDiff;

  const freshnessDiff = (b.freshnessRank || 0) - (a.freshnessRank || 0);
  if (freshnessDiff !== 0) return freshnessDiff;

  const aAge =
    a.postedAgeDays === null || a.postedAgeDays === undefined
      ? Number.POSITIVE_INFINITY
      : a.postedAgeDays;
  const bAge =
    b.postedAgeDays === null || b.postedAgeDays === undefined
      ? Number.POSITIVE_INFINITY
      : b.postedAgeDays;
  const ageDiff = aAge - bAge;
  if (ageDiff !== 0) return ageDiff;

  const laneDiff = getLanePriority(b.lane) - getLanePriority(a.lane);
  if (laneDiff !== 0) return laneDiff;

  return (b.score || 0) - (a.score || 0);
}

function buildFinalPreview(jobs) {
  const queue = buildUserDecisionQueue(jobs, TARGET_USER, PREVIEW_OPTIONS);
  const sortedVisibleJobs = [
    ...queue.applyToday.map((item) => compactQueueItem(item, "Apply Today")),
    ...queue.goodBackup.map((item) => compactQueueItem(item, "Strong Match")),
    ...queue.exploreOlder.map((item) => compactQueueItem(item, "Explore Older")),
    ...queue.verifiedWeb.map((item) => compactQueueItem(item, VERIFIED_SOURCE_LANE)),
  ]
    .sort(compareFreshFirstPreviewJobs);
  const visibleJobs =
    PREVIEW_TOTAL_JOB_LIMIT > 0
      ? sortedVisibleJobs.slice(0, PREVIEW_TOTAL_JOB_LIMIT)
      : sortedVisibleJobs;
  const applyToday = visibleJobs.filter((job) => job.lane === "Apply Today");
  const strongMatch = visibleJobs.filter((job) => job.lane === "Strong Match");
  const exploreOlder = visibleJobs.filter((job) => job.lane === "Explore Older");
  const verifiedSource = visibleJobs.filter((job) => isVerifiedSourceLane(job.lane));
  const dailyDeliveryJobs = visibleJobs.slice(0, DAILY_DELIVERY_MIN_JOBS);
  const directDelivery = dailyDeliveryJobs.filter((job) => !isVerifiedSourceLane(job.lane));
  const verifiedTopUp = dailyDeliveryJobs.filter((job) => isVerifiedSourceLane(job.lane));
  const directAtsVisibleJobs = visibleJobs.filter((job) => !isVerifiedSourceLane(job.lane));
  const newArrivalCount = visibleJobs.filter((job) => job.isNewArrival).length;
  const dailyNewArrivalCount = dailyDeliveryJobs.filter((job) => job.isNewArrival).length;
  const directAtsNewArrivalCount = directAtsVisibleJobs.filter((job) => job.isNewArrival).length;

  return {
    count: visibleJobs.length,
    jobs: visibleJobs,
    newArrivalCount,
    stillFreshCount: Math.max(0, visibleJobs.length - newArrivalCount),
    primaryFreshCount: applyToday.length + strongMatch.length,
    olderBackupCount: exploreOlder.length + verifiedSource.length,
    olderVerifiedSourceCount: exploreOlder.length + verifiedSource.length,
    workModeCounts: countWorkModes(visibleJobs),
    directAtsTarget: {
      minimumTarget: DAILY_DIRECT_ATS_MIN_JOBS,
      count: directAtsVisibleJobs.length,
      meetsMinimum: directAtsVisibleJobs.length >= DAILY_DIRECT_ATS_MIN_JOBS,
      newArrivalCount: directAtsNewArrivalCount,
      stillFreshCount: Math.max(0, directAtsVisibleJobs.length - directAtsNewArrivalCount),
      workModeCounts: countWorkModes(directAtsVisibleJobs),
      jobs: directAtsVisibleJobs,
    },
    dailyDelivery: {
      minimumTarget: DAILY_DELIVERY_MIN_JOBS,
      count: dailyDeliveryJobs.length,
      meetsMinimum: dailyDeliveryJobs.length >= DAILY_DELIVERY_MIN_JOBS,
      directCount: directDelivery.length,
      verifiedBackupTopUpCount: verifiedTopUp.length,
      verifiedSourceTopUpCount: verifiedTopUp.length,
      newArrivalCount: dailyNewArrivalCount,
      stillFreshCount: Math.max(0, dailyDeliveryJobs.length - dailyNewArrivalCount),
      workModeCounts: countWorkModes(dailyDeliveryJobs),
      jobs: dailyDeliveryJobs,
    },
    laneCounts: {
      applyToday: applyToday.length,
      strongMatch: strongMatch.length,
      exploreOlder: exploreOlder.length,
      verifiedBackup: verifiedSource.length,
      verifiedSource: verifiedSource.length,
    },
    applyToday,
    strongMatch,
    exploreOlder,
    verifiedBackup: verifiedSource,
    verifiedSource,
    breakdown: queue.breakdown,
    totalQualified: queue.totalQualified,
    totalRejected: queue.totalRejected,
  };
}

function summarizeGates(jobs) {
  const inspected = jobs.map((job) => ({ job, gates: inspectJob(job) }));
  const indiaPassed = inspected.filter((item) => item.gates.indiaPassed);
  const freshnessPassed = inspected.filter((item) => item.gates.freshnessPassed);
  const indiaFreshnessPassed = inspected.filter(
    (item) => item.gates.indiaPassed && item.gates.freshnessPassed,
  );
  const profilePassed = inspected.filter((item) => item.gates.profilePassed);
  const rejectionBreakdown = {};

  for (const item of indiaFreshnessPassed) {
    if (item.gates.rejectionReason) addCount(rejectionBreakdown, item.gates.rejectionReason);
  }

  return {
    scanned: inspected.length,
    radarCandidateJobs: inspected.filter((item) => isRadarCandidate(item.job)).length,
    indiaPassed: indiaPassed.length,
    freshnessPassed: freshnessPassed.length,
    indiaFreshnessPassed: indiaFreshnessPassed.length,
    zeroToFourPassed: profilePassed.length,
    rejectedSeniorNoisy: ["level", "role", "blocked", "stack"].reduce(
      (sum, key) => sum + (rejectionBreakdown[key] || 0),
      0,
    ),
    lowScoreRejected: rejectionBreakdown.lowScore || 0,
    rejectionBreakdown,
    byLocationStatus: countBy(inspected, (item) => item.gates.locationStatus),
    byRole: countBy(inspected, (item) => item.gates.role),
    byLevel: countBy(inspected, (item) => item.gates.level),
  };
}

function buildRepairQueue(companyStats) {
  const fetchFailures = companyStats
    .filter((company) => ["fetch_error", "fetch_timeout"].includes(company.decision))
    .map((company) => ({
      company: company.company,
      atsType: company.atsType,
      decision: company.decision,
      error: company.error || "",
    }));
  const goodSourceNoProfile = companyStats
    .filter((company) => company.directJobs > 0 && company.profilePassed === 0)
    .sort((left, right) => {
      if (right.indiaFreshnessPassed !== left.indiaFreshnessPassed) {
        return right.indiaFreshnessPassed - left.indiaFreshnessPassed;
      }
      if (right.freshnessPassed !== left.freshnessPassed) {
        return right.freshnessPassed - left.freshnessPassed;
      }
      return right.directJobs - left.directJobs;
    })
    .slice(0, 15)
    .map((company) => ({
      company: company.company,
      atsType: company.atsType,
      decision: company.decision,
      directJobs: company.directJobs,
      indiaFreshnessPassed: company.indiaFreshnessPassed,
      seniorNoisyRejected: company.seniorNoisyRejected,
    }));

  return {
    fetchFailuresCount: fetchFailures.length,
    fetchFailuresByAts: countBy(fetchFailures, (company) => company.atsType),
    topFetchFailures: fetchFailures.slice(0, 30),
    goodSourceNoProfile,
  };
}

function getInvalidSnapshotReason(report) {
  const companiesScanned = report?.registry?.companiesScanned || 0;
  const fetchErrors = report?.registry?.fetchErrorsOrTimeouts || 0;
  const directJobsScanned = report?.gates?.scanned || 0;

  if (!companiesScanned) return "";

  const failureRatio = fetchErrors / companiesScanned;
  if (directJobsScanned === 0 && fetchErrors >= 3 && failureRatio >= 0.5) {
    return "network_or_sandbox_fetch_failure";
  }
  if (directJobsScanned < 250 && fetchErrors >= 8 && failureRatio >= 0.6) {
    return "degraded_source_timeout_snapshot";
  }

  return "";
}

function buildMarkdown(report) {
  const lines = [];
  lines.push(`# Daily Quality Gate Report - ${report.date}`);
  lines.push("");
  lines.push(`Target: ${report.targetUser.job_role}, ${report.targetUser.experience_level}, ${report.targetUser.location}`);
  lines.push(
    `Batch: offset ${report.config.companyOffset}, limit ${report.config.companyLimit}, concurrency ${report.config.concurrency}, timeout ${report.config.companyTimeoutMs}ms, slow ATS timeout ${report.config.slowAtsCompanyTimeoutMs}ms`,
  );
  lines.push(
    `Preview cap: ${report.config.previewTotalJobLimit}, delivery floor: ${report.config.dailyDeliveryMinJobs}`,
  );
  lines.push(
    `Child fetch timeout: ${report.config.childFetchTimeoutMs}ms, Greenhouse details: ${report.config.childGreenhouseDetailLimit}, SmartRecruiters details: ${report.config.childSmartRecruitersDetailLimit}`,
  );
  lines.push("");
  lines.push("## Gate Counts");
  lines.push("");
  lines.push(`- Companies scanned: ${report.registry.companiesScanned}`);
  lines.push(`- Fetch errors/timeouts: ${report.registry.fetchErrorsOrTimeouts}`);
  lines.push(`- Direct jobs scanned: ${report.gates.scanned}`);
  lines.push(`- Radar candidate jobs: ${report.gates.radarCandidateJobs}`);
  lines.push(`- India passed: ${report.gates.indiaPassed}`);
  lines.push(`- Freshness passed: ${report.gates.freshnessPassed}`);
  lines.push(`- India + freshness passed: ${report.gates.indiaFreshnessPassed}`);
  lines.push(`- 0-4 profile passed: ${report.gates.zeroToFourPassed}`);
  lines.push(`- Rejected senior/noisy: ${report.gates.rejectedSeniorNoisy}`);
  lines.push(`- Low score rejected: ${report.gates.lowScoreRejected}`);
  lines.push(`- Final visible preview jobs: ${report.finalPreview.count}`);
  lines.push(`- New arrivals in preview: ${report.finalPreview.newArrivalCount}`);
  lines.push(`- Still-fresh 7-day preview jobs: ${report.finalPreview.stillFreshCount}`);
  lines.push(
    `- Preview work modes: remote=${report.finalPreview.workModeCounts.remote}, hybrid=${report.finalPreview.workModeCounts.hybrid}, onsite=${report.finalPreview.workModeCounts.onsite}, other=${report.finalPreview.workModeCounts.other}`,
  );
  lines.push(`- Primary fresh visible jobs: ${report.finalPreview.primaryFreshCount}`);
  lines.push(`- Older/source visible jobs: ${report.finalPreview.olderVerifiedSourceCount}`);
  lines.push(`- Apply Today lane: ${report.finalPreview.laneCounts.applyToday}`);
  lines.push(`- Strong Match lane: ${report.finalPreview.laneCounts.strongMatch}`);
  lines.push(`- Explore Older lane: ${report.finalPreview.laneCounts.exploreOlder}`);
  lines.push(`- Verified Source lane: ${report.finalPreview.laneCounts.verifiedSource}`);
  lines.push(`- Daily sendable jobs: ${report.finalPreview.dailyDelivery.count}`);
  lines.push(`- Daily new arrivals: ${report.finalPreview.dailyDelivery.newArrivalCount}`);
  lines.push(`- Daily still-fresh backup jobs: ${report.finalPreview.dailyDelivery.stillFreshCount}`);
  lines.push(`- Direct ATS target jobs: ${report.finalPreview.directAtsTarget.count}`);
  lines.push(
    `- Meets ${report.finalPreview.directAtsTarget.minimumTarget}-direct-ATS target: ${
      report.finalPreview.directAtsTarget.meetsMinimum ? "yes" : "no"
    }`,
  );
  lines.push(`- Direct ATS new arrivals: ${report.finalPreview.directAtsTarget.newArrivalCount}`);
  lines.push(
    `- Direct ATS work modes: remote=${report.finalPreview.directAtsTarget.workModeCounts.remote}, hybrid=${report.finalPreview.directAtsTarget.workModeCounts.hybrid}, onsite=${report.finalPreview.directAtsTarget.workModeCounts.onsite}, other=${report.finalPreview.directAtsTarget.workModeCounts.other}`,
  );
  lines.push(
    `- Meets ${report.finalPreview.dailyDelivery.minimumTarget}-job delivery floor: ${
      report.finalPreview.dailyDelivery.meetsMinimum ? "yes" : "no"
    }`,
  );
  lines.push(`- Direct delivery jobs: ${report.finalPreview.dailyDelivery.directCount}`);
  lines.push(
    `- Verified source jobs used for delivery floor: ${report.finalPreview.dailyDelivery.verifiedSourceTopUpCount}`,
  );
  lines.push(
    `- Delivery work modes: remote=${report.finalPreview.dailyDelivery.workModeCounts.remote}, hybrid=${report.finalPreview.dailyDelivery.workModeCounts.hybrid}, onsite=${report.finalPreview.dailyDelivery.workModeCounts.onsite}, other=${report.finalPreview.dailyDelivery.workModeCounts.other}`,
  );
  lines.push("");
  lines.push("## Verified Source Top-Up");
  lines.push("");
  lines.push(`- Enabled: ${report.verifiedGrowth.enabled ? "yes" : "no"}`);
  lines.push(`- Fast trusted research mode: ${report.config.verifiedGrowthFastOnly ? "yes" : "no"}`);
  lines.push(`- Timed out: ${report.verifiedGrowth.timedOut ? "yes" : "no"}`);
  lines.push(`- Returned strict verified source jobs: ${report.verifiedGrowth.returnedJobs}`);
  const sourceMix = Object.entries(report.verifiedGrowth.bySource || {})
    .sort((left, right) => right[1] - left[1])
    .map(([source, count]) => `${source}: ${count}`)
    .join(", ");
  lines.push(`- Source mix: ${sourceMix || "none"}`);
  if (report.verifiedGrowth.error) {
    lines.push(`- Error: ${report.verifiedGrowth.error}`);
  }
  lines.push(`- Note: ${report.verifiedGrowth.note}`);
  lines.push("");
  lines.push("## Final Visible Jobs");
  lines.push("");

  const visibleJobs = report.finalPreview.jobs || [
    ...report.finalPreview.applyToday,
    ...report.finalPreview.strongMatch,
    ...report.finalPreview.exploreOlder,
    ...report.finalPreview.verifiedSource,
  ];

  if (!visibleJobs.length) {
    lines.push("- None cleared every gate.");
  } else {
    visibleJobs.forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company} (${job.lane}, ${job.score}/100, ${job.workMode}, ${job.locationStatus}, ${job.experience})`,
      );
    });
  }

  lines.push("");
  lines.push("## Post-Profile Audit");
  lines.push("");
  const postProfileAudit = report.postProfileAudit || {};
  lines.push(`- 0-4 profile-passed jobs: ${postProfileAudit.profilePassedCount || 0}`);
  lines.push(`- Selected for preview: ${postProfileAudit.selectedPreviewCount || 0}`);
  lines.push(`- Not selected after profile pass: ${postProfileAudit.notSelectedCount || 0}`);
  lines.push(
    `- Profile-passed work modes: remote=${postProfileAudit.workModeCounts?.remote || 0}, hybrid=${postProfileAudit.workModeCounts?.hybrid || 0}, onsite=${postProfileAudit.workModeCounts?.onsite || 0}, other=${postProfileAudit.workModeCounts?.other || 0}`,
  );
  lines.push(
    `- Direct remote profile-passed: ${postProfileAudit.directRemoteProfilePassedCount || 0}`,
  );
  lines.push(
    `- Verified startup remote profile-passed: ${postProfileAudit.verifiedRemoteProfilePassedCount || 0}`,
  );
  const statusEntries = Object.entries(postProfileAudit.statusCounts || {})
    .sort((left, right) => right[1] - left[1])
    .map(([status, count]) => `${status}: ${count}`)
    .join(", ");
  lines.push(`- Post-profile statuses: ${statusEntries || "none"}`);
  lines.push("");
  if (!postProfileAudit.notSelected?.length) {
    lines.push("- No profile-passed jobs were hidden after the final preview selection.");
  } else {
    lines.push("Profile-passed jobs not selected:");
    postProfileAudit.notSelected.slice(0, 20).forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company} (${job.sourceTier}, ${job.score}/100, ${job.workMode}, ${job.locationStatus}, ${job.experience}) - ${job.status}: ${job.reason}`,
      );
    });
  }

  lines.push("");
  lines.push("## Direct ATS Target Jobs");
  lines.push("");
  if (!report.finalPreview.directAtsTarget.jobs.length) {
    lines.push("- None cleared the direct ATS target queue.");
  } else {
    report.finalPreview.directAtsTarget.jobs.forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company} (${job.lane}, ${job.score}/100, ${job.workMode}, ${job.locationStatus}, ${job.experience}, ${job.isNewArrival ? "new arrival" : "still fresh"})`,
      );
    });
  }

  lines.push("");
  lines.push("## Daily Sendable Jobs");
  lines.push("");
  if (!report.finalPreview.dailyDelivery.jobs.length) {
    lines.push("- None cleared the delivery floor.");
  } else {
    report.finalPreview.dailyDelivery.jobs.forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company} (${job.lane}, ${job.score}/100, ${job.workMode}, ${job.locationStatus}, ${job.experience}, ${job.isNewArrival ? "new arrival" : "still fresh"})`,
      );
    });
  }

  lines.push("");
  lines.push("## Top Supplying Companies");
  lines.push("");
  const topCompanies = report.companyStats
    .filter((company) => company.profilePassed > 0)
    .slice(0, 15);
  if (!topCompanies.length) {
    lines.push("- No company produced a 0-4 profile-passed job in this run.");
  } else {
    topCompanies.forEach((company, index) => {
      lines.push(
        `${index + 1}. ${company.company} (${company.atsType}) - profile=${company.profilePassed}, india=${company.indiaPassed}, fresh=${company.freshnessPassed}, direct=${company.directJobs}`,
      );
    });
  }

  lines.push("");
  lines.push("## Rejection Breakdown");
  lines.push("");
  const rejectionEntries = Object.entries(report.gates.rejectionBreakdown);
  if (!rejectionEntries.length) {
    lines.push("- No India+fresh jobs were rejected after profile gates.");
  } else {
    rejectionEntries
      .sort((left, right) => right[1] - left[1])
      .forEach(([reason, count]) => {
        lines.push(`- ${reason}: ${count}`);
      });
  }

  lines.push("");
  lines.push("## Repair Queue");
  lines.push("");
  lines.push(`- Fetch failures/timeouts to verify: ${report.repairQueue.fetchFailuresCount}`);
  const failureMix = Object.entries(report.repairQueue.fetchFailuresByAts)
    .sort((left, right) => right[1] - left[1])
    .map(([atsType, count]) => `${atsType}: ${count}`)
    .join(", ");
  lines.push(`- Failure ATS mix: ${failureMix || "none"}`);
  lines.push("");
  if (!report.repairQueue.topFetchFailures.length) {
    lines.push("- No fetch repair items in this run.");
  } else {
    lines.push("Top source repairs:");
    report.repairQueue.topFetchFailures.slice(0, 15).forEach((company, index) => {
      const error = company.error ? `, ${company.error}` : "";
      lines.push(
        `${index + 1}. ${company.company} (${company.atsType}) - ${company.decision}${error}`,
      );
    });
  }
  lines.push("");
  if (!report.repairQueue.goodSourceNoProfile.length) {
    lines.push("- No working source produced India+fresh jobs while missing 0-4 profile fit.");
  } else {
    lines.push("Working sources with India/fresh supply but no 0-4 profile pass:");
    report.repairQueue.goodSourceNoProfile.slice(0, 10).forEach((company, index) => {
      lines.push(
        `${index + 1}. ${company.company} (${company.atsType}) - direct=${company.directJobs}, india+fresh=${company.indiaFreshnessPassed}, rejected=${company.seniorNoisyRejected}`,
      );
    });
  }

  lines.push("");
  lines.push("## Registry Gap");
  lines.push("");
  lines.push(`- Total registry companies: ${report.registry.totalCompanies}`);
  lines.push(`- Approved fetchable companies: ${report.registry.approvedFetchableCompanies}`);
  lines.push(`- Gap to 500 approved fetchable companies: ${report.registry.gapTo500}`);
  lines.push("");
  lines.push("Decision: show fewer jobs when the final visible count is low. Do not pad with filler.");
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function writeReportFiles(report, markdown, options = {}) {
  const invalidReason = options.invalidReason || "";
  const outputJson = invalidReason ? FAILED_JSON : OUTPUT_JSON;
  const outputMd = invalidReason ? FAILED_MD : OUTPUT_MD;

  fs.writeFileSync(outputJson, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(outputMd, markdown);

  if (!invalidReason) {
    fs.writeFileSync(DATED_JSON, `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(DATED_MD, markdown);
  }

  return {
    outputJson,
    outputMd,
    wroteLatest: !invalidReason,
  };
}

async function main() {
  ensureReportsDir();

  const companies = selectCompanies();
  const { companyStats, jobs: directJobs } = await fetchCompanies(companies);
  const verifiedGrowthFetch = await fetchVerifiedGrowthWithinTimeout();
  const verifiedGrowth = buildVerifiedGrowthReport(verifiedGrowthFetch);
  const verifiedGrowthJobs = Array.isArray(verifiedGrowthFetch.jobs)
    ? verifiedGrowthFetch.jobs
    : [];
  const jobs = dedupeJobs([...directJobs, ...verifiedGrowthJobs]);
  const gates = summarizeGates(jobs);
  const finalPreview = buildFinalPreview(jobs);
  const postProfileAudit = buildPostProfileAudit(jobs, finalPreview);
  const sortedCompanyStats = companyStats.sort((left, right) => {
    if (right.profilePassed !== left.profilePassed) return right.profilePassed - left.profilePassed;
    if (right.indiaFreshnessPassed !== left.indiaFreshnessPassed) {
      return right.indiaFreshnessPassed - left.indiaFreshnessPassed;
    }
    if (right.directJobs !== left.directJobs) return right.directJobs - left.directJobs;
    return left.company.localeCompare(right.company);
  });

  const approvedFetchableCompanies = PRODUCT_COMPANY_WATCHLIST.filter(isApprovedRegistryCompany).filter(
    (company) => company.atsType && !["unknown", "custom"].includes(company.atsType),
  );
  const report = {
    date: TODAY,
    generatedAt: new Date().toISOString(),
    targetUser: TARGET_USER,
    config: {
      companyLimit: COMPANY_LIMIT,
      companyOffset: COMPANY_OFFSET,
      targets: [...TARGETS],
      concurrency: CONCURRENCY,
      companyTimeoutMs: COMPANY_TIMEOUT_MS,
      slowAtsCompanyTimeoutMs: SLOW_ATS_COMPANY_TIMEOUT_MS,
      includeVerifiedGrowth: INCLUDE_VERIFIED_GROWTH,
      verifiedGrowthTimeoutMs: VERIFIED_GROWTH_TIMEOUT_MS,
      verifiedGrowthFastOnly: VERIFIED_GROWTH_FAST_ONLY,
      previewTotalJobLimit: PREVIEW_TOTAL_JOB_LIMIT > 0 ? PREVIEW_TOTAL_JOB_LIMIT : "unlimited",
      previewMaxPerCompany: PREVIEW_MAX_PER_COMPANY,
      dailyDeliveryMinJobs: DAILY_DELIVERY_MIN_JOBS,
      dailyDirectAtsMinJobs: DAILY_DIRECT_ATS_MIN_JOBS,
      newArrivalWindowHours: NEW_ARRIVAL_WINDOW_HOURS,
      childFetchTimeoutMs: CHILD_FETCH_TIMEOUT_MS,
      childGreenhouseDetailLimit: CHILD_GREENHOUSE_DETAIL_LIMIT,
      childSmartRecruitersDetailLimit: CHILD_SMARTRECRUITERS_DETAIL_LIMIT,
    },
    registry: {
      totalCompanies: PRODUCT_COMPANY_WATCHLIST.length,
      approvedFetchableCompanies: approvedFetchableCompanies.length,
      companiesScanned: companies.length,
      fetchErrorsOrTimeouts: sortedCompanyStats.filter((company) =>
        ["fetch_error", "fetch_timeout"].includes(company.decision),
      ).length,
      gapTo500: Math.max(0, 500 - approvedFetchableCompanies.length),
      atsMix: countBy(approvedFetchableCompanies, (company) => company.atsType),
    },
    gates,
    finalPreview,
    postProfileAudit,
    verifiedGrowth,
    repairQueue: buildRepairQueue(sortedCompanyStats),
    companyStats: sortedCompanyStats,
  };
  const invalidReason = getInvalidSnapshotReason(report);
  if (invalidReason && !ALLOW_INVALID_SNAPSHOT) {
    report.snapshotIntegrity = {
      status: "invalid_not_promoted_to_latest",
      reason: invalidReason,
      note:
        "This run looked like a network/sandbox failure, so the last valid latest report was preserved.",
    };
  } else {
    report.snapshotIntegrity = {
      status: invalidReason ? "valid_forced_by_env" : "valid_snapshot",
      reason: invalidReason,
    };
  }

  const markdown = buildMarkdown(report);

  const writeResult = writeReportFiles(report, markdown, {
    invalidReason: invalidReason && !ALLOW_INVALID_SNAPSHOT ? invalidReason : "",
  });

  if (writeResult.wroteLatest) {
    console.log(`Wrote ${OUTPUT_JSON}`);
    console.log(`Wrote ${OUTPUT_MD}`);
    console.log(`Wrote ${DATED_JSON}`);
    console.log(`Wrote ${DATED_MD}`);
  } else {
    console.warn(`Skipped latest report write: ${invalidReason}`);
    console.warn(`Wrote failed run to ${writeResult.outputJson}`);
    console.warn(`Wrote failed run to ${writeResult.outputMd}`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildFinalPreview,
  buildPostProfileAudit,
  buildRepairQueue,
  companyMatchesTargets,
  getCompanyTimeoutMs,
  getInvalidSnapshotReason,
  readNumberEnv,
};
