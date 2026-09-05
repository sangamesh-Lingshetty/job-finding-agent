const crypto = require("crypto");
const {
  CONFIG,
  dedupeJobs,
  enrichJobForCache,
  getMatchDetails,
  formatMatchDetails,
  getProfileRejectionReason,
  getUserExperienceLevel,
  getExperienceFit,
  scorePreviewOpportunity,
  getTrustBadges,
  getLocationFit,
  getApplyWindow,
  getFreshnessInfo,
  getSourceTrustLabel,
  isCacheFreshnessEligible,
  isPreviewFreshnessEligible,
  classifyJob,
  normalizeTerm,
  includesTerm,
  isVerifiedLocationEligibleForUser,
  isStrictIndiaCacheJob,
  buildUserDecisionQueue,
} = require("../../lib/jobEngine");
const {
  fetchIndiaFirstJobs,
  fetchVerifiedIndiaGrowthJobs,
} = require("../../lib/jobSources");

const PREVIEW_JOB_LIMIT = 50;
const PREVIEW_CACHE_SCAN_LIMIT = 3000;
const PREVIEW_CACHE_WINDOW_DAYS = CONFIG.PREVIEW_MAX_JOB_AGE_DAYS;
const PREVIEW_CACHE_PAGE_SIZE = 1000;
const PREVIEW_FALLBACK_MIN_SCORE = 58;
const PREVIEW_APPLY_TODAY_LIMIT = 5;
const PREVIEW_GOOD_BACKUP_LIMIT = Number.POSITIVE_INFINITY;
const PREVIEW_RECENT_STRONG_REMOTE_LIMIT = Number.POSITIVE_INFINITY;
const PREVIEW_EXPLORE_OLDER_LIMIT = Number.POSITIVE_INFINITY;
const PREVIEW_VERIFIED_WEB_LIMIT = Number.POSITIVE_INFINITY;
const PREVIEW_BACKGROUND_FILL_TARGET = 15;
const PREVIEW_MAX_PER_COMPANY = Math.max(
  1,
  Number(process.env.PREVIEW_MAX_PER_COMPANY || 3),
);
const PREVIEW_RATE_LIMIT_PER_HOUR = 10;
const PREVIEW_TOP_UP_MIN_DISPLAYED = Math.min(
  PREVIEW_BACKGROUND_FILL_TARGET,
  Number(process.env.PREVIEW_TOP_UP_MIN_DISPLAYED || 5),
);
const PREVIEW_DIRECT_TOP_UP_ENABLED =
  process.env.PREVIEW_DIRECT_TOP_UP_ENABLED !== "0";

function supabaseHeaders(prefer) {
  return {
    apikey: CONFIG.SUPABASE_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders(options.prefer),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${path}`);
  }

  return data;
}

async function supabasePagedRequest(path, maxRows, pageSize = PREVIEW_CACHE_PAGE_SIZE) {
  const rows = [];

  for (let start = 0; start < maxRows; start += pageSize) {
    const end = Math.min(start + pageSize, maxRows) - 1;
    const page = await supabaseRequest(path, {
      headers: {
        Range: `${start}-${end}`,
      },
    });

    if (!Array.isArray(page) || page.length === 0) break;

    rows.push(...page);

    if (page.length < pageSize) break;
  }

  return rows;
}

async function checkRateLimit(ip) {
  const cleanIp = String(ip || "unknown").split(",")[0].trim() || "unknown";
  const hash = crypto
    .createHash("sha256")
    .update(`${cleanIp}nextoffer2026`)
    .digest("hex")
    .slice(0, 20);
  const hour = Math.floor(Date.now() / 3600000);
  const key = `${hash}_${hour}`;

  try {
    const rows = await supabaseRequest(
      `preview_rate_limit?key=eq.${encodeURIComponent(key)}&select=count`,
    );

    if (!rows || rows.length === 0) {
      await supabaseRequest("preview_rate_limit", {
        method: "POST",
        prefer: "return=minimal",
        body: JSON.stringify({ key, count: 1 }),
      });
      return true;
    }

    const count = Number(rows[0].count || 0);
    if (count >= PREVIEW_RATE_LIMIT_PER_HOUR) return false;

    await supabaseRequest(
      `preview_rate_limit?key=eq.${encodeURIComponent(key)}`,
      {
        method: "PATCH",
        prefer: "return=minimal",
        body: JSON.stringify({ count: count + 1 }),
      },
    );
    return true;
  } catch (_) {
    return true;
  }
}

function getPostedTime(posted) {
  if (!posted) return 0;
  const time = new Date(posted).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function getAgeDays(value) {
  const time = getPostedTime(value);
  if (!time) return null;
  return (Date.now() - time) / 86400000;
}

function getRelativePreviewAge(value) {
  const time = getPostedTime(value);
  if (!time) return "";

  const diffMs = Math.max(0, Date.now() - time);
  const hours = Math.floor(diffMs / 3600000);

  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;

  return `${Math.floor(hours / 24)}d ago`;
}

function getLastVerifiedLabel(freshness = {}) {
  if (!freshness.last_seen_at) return "";

  const age = getRelativePreviewAge(freshness.last_seen_at);
  return age ? `Verified ${age}` : "";
}

function getPreviewSourceLabel(source) {
  const label = getSourceTrustLabel(source);
  if (label) return label;

  if (typeof source === "string" && source.trim()) return source.trim();

  if (source && typeof source === "object") {
    const label = source.label || source.name || source.type;
    if (typeof label === "string" && label.trim()) return label.trim();
  }

  return "Verified Startup Source";
}

function getPreviewText(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value.trim() || fallback;
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  if (Array.isArray(value)) {
    const text = value
      .map((item) => getPreviewText(item))
      .filter(Boolean)
      .join(", ");
    return text || fallback;
  }

  if (typeof value === "object") {
    const text =
      value.label ||
      value.name ||
      value.title ||
      value.text ||
      value.value ||
      value.display ||
      "";
    return typeof text === "string" && text.trim() ? text.trim() : fallback;
  }

  return fallback;
}

function hasPublicPreviewCompanyName(job = {}) {
  const company = getPreviewText(job.company);
  const normalized = normalizeTerm(company);
  const compact = company.replace(/[^a-z0-9]/gi, "").toLowerCase();

  if (!company || company.length < 2) return false;
  if (["company not listed", "unknown", "na", "n a"].includes(normalized)) return false;
  if (/^https?:/i.test(company) || /^www\./i.test(company)) return false;
  if (normalized.includes("http") || normalized.includes("www")) return false;
  if (/[?#=]/.test(company)) return false;
  if (
    compact.length >= 18 &&
    !/\s/.test(company) &&
    /(com|http|www|jobs|careers|cloud|app|io)/.test(compact)
  ) {
    return false;
  }

  return true;
}

function isPublicPreviewJob(job = {}) {
  return (
    hasPublicPreviewCompanyName(job) &&
    Boolean(getPreviewText(job.title)) &&
    Boolean(getPreviewText(job.url))
  );
}

function getPreviewBadgeLabels(job, user) {
  return getTrustBadges(job, user)
    .map((badge) =>
      getPreviewText(
        badge?.label || badge?.name || badge?.title || badge?.type || badge,
      ),
    )
    .filter(Boolean);
}

function isPreviewCacheJob(job) {
  return isPreviewFreshnessEligible(job);
}

function titleHas(title, terms) {
  return terms.some((term) => includesTerm(title, term));
}

function getPreviewRolePriority(job, user) {
  const role = String(user.job_role || "").trim();
  const title = normalizeTerm(job.title || "");
  const classification = classifyJob(job);

  if (role === "Full Stack Engineer") {
    if (titleHas(title, ["full stack", "fullstack"])) return 60;
    if (titleHas(title, ["backend", "back end", "frontend", "front end"])) return 52;
    if (titleHas(title, ["software engineer", "software developer", "sde"])) return 44;
    if (titleHas(title, ["engineer", "developer"])) return 38;
    return ["fullstack", "backend", "frontend", "software"].includes(classification.role)
      ? 24
      : 0;
  }

  if (role === "Backend Engineer") {
    if (titleHas(title, ["backend", "back end", "server", "api engineer"])) return 60;
    if (titleHas(title, ["full stack", "fullstack"])) return 48;
    if (titleHas(title, ["software engineer", "software developer", "sde"])) return 42;
    if (titleHas(title, ["engineer", "developer"])) return 34;
    return ["backend", "fullstack", "software"].includes(classification.role) ? 22 : 0;
  }

  if (role === "Frontend Engineer") {
    if (titleHas(title, ["frontend", "front end", "ui engineer"])) return 60;
    if (titleHas(title, ["full stack", "fullstack"])) return 48;
    if (titleHas(title, ["software engineer", "software developer", "sde"])) return 42;
    if (titleHas(title, ["engineer", "developer"])) return 34;
    return ["frontend", "fullstack", "software"].includes(classification.role) ? 22 : 0;
  }

  if (role === "Software Engineer") {
    if (titleHas(title, ["software engineer", "software developer", "sde"])) return 60;
    if (titleHas(title, ["backend", "back end", "frontend", "front end", "full stack", "fullstack"])) {
      return 52;
    }
    if (titleHas(title, ["engineer", "developer"])) return 42;
    return ["software", "backend", "frontend", "fullstack"].includes(classification.role)
      ? 24
      : 0;
  }

  if (role === "AI / ML Engineer") {
    if (
      titleHas(title, [
        "ai engineer",
        "ml engineer",
        "machine learning",
        "applied scientist",
        "research scientist",
        "data scientist",
      ])
    ) {
      return 60;
    }
    if (titleHas(title, ["software engineer", "backend", "engineer"])) return 36;
    return ["ai", "data", "software"].includes(classification.role) ? 22 : 0;
  }

  if (role === "Sales / Business Development") {
    if (
      titleHas(title, [
        "sales",
        "account executive",
        "business development",
        "bdr",
        "sdr",
        "partnerships",
        "revenue",
        "go to market",
        "gtm",
      ])
    ) {
      return 60;
    }
    return classification.role === "sales" ? 24 : 0;
  }

  if (role === "Marketing / Growth") {
    if (
      titleHas(title, [
        "marketing",
        "growth",
        "seo",
        "product marketing",
        "content marketing",
        "demand generation",
        "performance marketing",
      ])
    ) {
      return 60;
    }
    return ["marketing", "content"].includes(classification.role) ? 24 : 0;
  }

  return titleHas(title, ["engineer", "developer", "software"]) ? 30 : 10;
}

function getPreviewExperiencePriority(job, user) {
  const stage = getUserExperienceLevel(user);
  const fit = getExperienceFit(job, user);
  const title = normalizeTerm(job.title || "");

  if (stage === "0_4") {
    if (fit.label === "0-4 fit") return 72;
    if (fit.status === "open_level") return 48;
    if (fit.status === "experience_verified") return 42;
    return 0;
  }

  if (stage === "4_plus") {
    if (fit.label === "4+ fit") return 60;
    if (fit.status === "open_level") return 42;
    return fit.status === "experience_verified" ? 50 : 0;
  }

  if (stage === "senior_manager") {
    if (fit.label === "senior fit") return 72;
    if (fit.label === "senior/manager fit") return 68;
    return 0;
  }

  if (titleHas(title, ["manager", "head of", "director", "vp"])) return 12;
  if (titleHas(title, ["staff", "principal", "lead", "architect"])) return 20;
  if (titleHas(title, ["senior", "sr", "sr."])) return 32;
  if (fit.status === "open_level") return 56;
  return 50;
}

function getPreviewFallbackUser(user) {
  const roleText = String(user.job_role || "").toLowerCase();

  if (/\b(sales|account executive|business development|sdr|bdr)\b/.test(roleText)) {
    return {
      ...user,
      job_role: "Sales / Business Development",
      keywords: user.keywords || "sales, account executive, business development, saas",
    };
  }

  if (/\b(marketing|growth|seo|content|product marketing|performance)\b/.test(roleText)) {
    return {
      ...user,
      job_role: "Marketing / Growth",
      keywords: user.keywords || "marketing, growth, seo, product marketing",
    };
  }

  return {
    ...user,
    job_role: "Remote India Engineering",
    keywords:
      user.keywords ||
      "software engineer, backend, frontend, full stack, ai, machine learning, data, devops",
  };
}

function buildPreviewJob(job, user, matchMode = "exact") {
  const previewScore = scorePreviewOpportunity(job, user, { skipFresh: true });

  if (!previewScore.tier || previewScore.score <= 0) {
    return null;
  }

  const locationFit = getLocationFit(job, user);
  const freshness = getFreshnessInfo(job);
  const applyWindow = getApplyWindow(job, user, previewScore.score, { skipFresh: true });

  return {
    score: previewScore.score,
    tier: previewScore.tier,
    matched: formatMatchDetails(getMatchDetails(job, user)),
    badges: getPreviewBadgeLabels(job, user),
    applyWindow,
    locationStatus: locationFit.status,
    freshnessBucket: freshness.bucket,
    freshnessLabel: freshness.label,
    freshnessRank: freshness.rank,
    rolePriority: getPreviewRolePriority(job, user),
    experiencePriority: getPreviewExperiencePriority(job, user),
    matchMode,
    title: getPreviewText(job.title, "Untitled role"),
    company: getPreviewText(job.company, "Company not listed"),
    location: getPreviewText(job.location, "Remote"),
    salary: getPreviewText(job.salary),
    url: job.url,
    source: getPreviewSourceLabel(job.source),
    posted: job.posted || "",
  };
}

async function saveToJobCache(jobs) {
  const seenUrls = new Set();
  const seenIds = new Set();
  const now = new Date().toISOString();
  const unique = jobs.filter((job) => {
    if (
      !job.id ||
      !job.url ||
      seenIds.has(job.id) ||
      seenUrls.has(job.url) ||
      !isStrictIndiaCacheJob(job)
    ) {
      return false;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    return true;
  });
  const existingRows = await getCachedJobs(unique.map((job) => job.id));
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const rows = unique
    .map((job) => enrichJobForCache(job, now, existingById.get(job.id)))
    .filter(isCacheFreshnessEligible)
    .map((enriched) => ({
      id: enriched.id,
      title: enriched.title || "",
      company: enriched.company || "",
      location: enriched.location || "",
      salary: enriched.salary || "",
      url: enriched.url,
      source: enriched.source || "",
      description: enriched.description || "",
      posted: enriched.posted || "",
      cached_at: now,
      first_seen: enriched.first_seen,
      last_seen: enriched.last_seen,
      status: enriched.status,
      role: enriched.role,
      level: enriched.level,
      skills: enriched.skills,
      remote_scope: enriched.remote_scope,
      confidence: enriched.confidence,
      classification_version: enriched.classification_version,
    }));

  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);

    try {
      await supabaseRequest("job_cache", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify(batch),
      });
    } catch (err) {
      console.error(`Preview cache batch ${i} failed:`, err.message);
    }
  }

  await markStaleCachedJobs();

  return rows;
}

async function markStaleCachedJobs() {
  const cutoff = new Date(
    Date.now() - CONFIG.ACTIVE_CACHE_WINDOW_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const archiveCutoff = new Date(
    Date.now() - CONFIG.PREVIEW_MAX_JOB_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    await supabaseRequest(`job_cache?last_seen=lt.${encodeURIComponent(cutoff)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: JSON.stringify({ status: "stale" }),
    });

    await supabaseRequest(`job_cache?posted=lt.${encodeURIComponent(archiveCutoff)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: JSON.stringify({ status: "stale" }),
    });
  } catch (err) {
    console.error("Preview cache stale marking failed:", err.message);
  }
}

async function getCachedJobs(ids) {
  const rows = [];

  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    if (!batch.length) continue;

    const encodedIds = batch
      .map((id) => `"${String(id).replace(/"/g, '\\"')}"`)
      .join(",");

    try {
      const data = await supabaseRequest(
        `job_cache?id=in.(${encodedIds})&select=id,first_seen,cached_at`,
      );
      rows.push(...(Array.isArray(data) ? data : []));
    } catch (_) {}
  }

  return rows;
}

function emptyPreviewResult(message = "No jobs are available right now. Try again soon.") {
  return {
    totalScanned: 0,
    totalRejected: 0,
    totalExperienceHidden: 0,
    breakdown: {
      location: 0,
      level: 0,
      stack: 0,
      role: 0,
      blocked: 0,
      stale: 0,
      freshness: 0,
      lowScore: 0,
      indiaPossible: 0,
      indiaVerified: 0,
      noRestrictionRemote: 0,
      indiaHybrid: 0,
      indiaOnsite: 0,
      globalIndiaEligible: 0,
    },
    totalMatched: 0,
    eligiblePool: 0,
    displayedMatched: 0,
    newArrivalCount: 0,
    stillFreshCount: 0,
    hiddenAfterCap: 0,
    sourceMix: {},
    workModeCounts: { remote: 0, hybrid: 0, onsite: 0, other: 0 },
    allFreshWorkModeCounts: { remote: 0, hybrid: 0, onsite: 0, other: 0 },
    allOlderWorkModeCounts: { remote: 0, hybrid: 0, onsite: 0, other: 0 },
    remoteMatchCount: 0,
    backupMatchCount: 0,
    requestedWorkMode: "",
    freshnessWindowDays: CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS,
    maxBackupWindowDays: CONFIG.PREVIEW_MAX_JOB_AGE_DAYS,
    applyToday: [],
    goodBackup: [],
    recentStrongRemote: [],
    exploreOlder: [],
    verifiedWeb: [],
    agentReport: {
      show: true,
      exactMatches: 0,
      freshCandidates: 0,
      staleRejected: 0,
      roleRejected: 0,
      levelRejected: 0,
      locationRejected: 0,
      lowSignalRejected: 0,
      indiaVerified: 0,
      noRestrictionRemote: 0,
    },
    jobs: [],
    message,
  };
}

function buildPreviewQueueJob(item, user, lane) {
  const { job, freshness, locationFit } = item;
  const sourceLabel = getPreviewSourceLabel(job.source);
  const firstSeenAgeHours =
    freshness.first_seen_age_hours === null || freshness.first_seen_age_hours === undefined
      ? null
      : freshness.first_seen_age_hours;
  const tierByLane = {
    apply_today: "Apply Today",
    good_backup: "Strong Match",
    recent_strong_remote: "Recent Strong Remote",
    explore_older: "Explore Older",
    verified_web:
      sourceLabel === "Verified Startup Source"
        ? "Verified Startup Source"
        : "Verified Source",
    older_verified:
      sourceLabel === "Verified Startup Source"
        ? "Older Verified Startup Source"
        : "Older Verified Source",
  };

  return {
    score: item.score,
    tier: tierByLane[lane] || "Direct match",
    lane,
    matched: formatMatchDetails(item.details),
    badges: getPreviewBadgeLabels(job, user),
    applyWindow: item.applyWindow,
    locationStatus: locationFit.status,
    workMode: getPreviewWorkMode(locationFit.status),
    freshnessBucket: freshness.bucket,
    freshnessLabel: freshness.label,
    freshnessRank: freshness.rank,
    lastVerifiedLabel: getLastVerifiedLabel(freshness),
    firstSeenAgeHours,
    isNewArrival:
      firstSeenAgeHours !== null &&
      firstSeenAgeHours <= CONFIG.NEWLY_DISCOVERED_WINDOW_HOURS,
    postedAgeDays: freshness.posted_age_days,
    roleMatch: item.roleMatch,
    title: getPreviewText(job.title, "Untitled role"),
    company: getPreviewText(job.company, "Company not listed"),
    location: getPreviewText(job.location, "Remote"),
    salary: getPreviewText(job.salary),
    url: job.url,
    source: sourceLabel,
    posted: job.posted || "",
  };
}

function getPreviewWorkModePriority(workMode = "") {
  return { remote: 3, hybrid: 2, onsite: 1, other: 0 }[workMode] || 0;
}

function getPreviewLanePriority(lane = "") {
  return {
    apply_today: 4,
    good_backup: 3,
    verified_web: 2,
    explore_older: 1,
  }[lane] || 0;
}

function compareFreshFirstPreviewJobs(a, b) {
  const workModeDiff = getPreviewWorkModePriority(b.workMode) - getPreviewWorkModePriority(a.workMode);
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

  const laneDiff = getPreviewLanePriority(b.lane) - getPreviewLanePriority(a.lane);
  if (laneDiff !== 0) return laneDiff;

  return (b.score || 0) - (a.score || 0);
}

function isFreshPreviewCandidate(job = {}) {
  if (job.postedAgeDays === null || job.postedAgeDays === undefined) return true;
  return job.postedAgeDays <= CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS;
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

function getRequestedPreviewWorkMode(location = "") {
  const rawLocation = String(location || "").trim().toLowerCase();
  if (
    !rawLocation ||
    rawLocation === "india / remote" ||
    rawLocation === "india/remote" ||
    rawLocation === "remote + hybrid backup" ||
    rawLocation === "all india modes"
  ) {
    return "";
  }

  const locationText = normalizeTerm(location);

  if (includesTerm(locationText, "hybrid india")) return "hybrid";
  if (includesTerm(locationText, "onsite india")) return "onsite";
  if (
    includesTerm(locationText, "remote india") ||
    includesTerm(locationText, "india remote")
  ) {
    return "remote";
  }

  return "";
}

function filterPreviewJobsByRequestedWorkMode(jobs = [], requestedWorkMode = "") {
  if (!requestedWorkMode) return jobs;
  return jobs.filter((job) => job.workMode === requestedWorkMode);
}

function countPreviewWorkModes(jobs = []) {
  return jobs.reduce(
    (counts, job) => {
      const workMode = job.workMode || "other";
      counts[workMode] = (counts[workMode] || 0) + 1;
      return counts;
    },
    { remote: 0, hybrid: 0, onsite: 0, other: 0 },
  );
}

function getPreviewModeLabel(requestedWorkMode = "") {
  if (requestedWorkMode === "remote") return "remote-first";
  if (requestedWorkMode === "hybrid") return "hybrid";
  if (requestedWorkMode === "onsite") return "onsite";
  return "strong";
}

function buildPreviewResultMessage(result = {}) {
  const displayedMatched = Number(result.displayedMatched || 0);
  const recentStrongRemote = Number(result.recentStrongRemoteCount || 0);
  if (displayedMatched <= 0 && recentStrongRemote <= 0) return result.message;

  const modeLabel = getPreviewModeLabel(result.requestedWorkMode);
  const remoteCount = Number(result.remoteMatchCount || 0);
  const backupCount = Number(result.backupMatchCount || 0);
  const newlyFound = Number(result.newArrivalCount || 0);
  const stillFresh = Number(result.stillFreshCount || 0);
  const windowDays = Number(result.freshnessWindowDays || 7);
  const recentSuffix =
    recentStrongRemote > 0
      ? ` Also worth considering: ${recentStrongRemote} recent strong remote role${recentStrongRemote === 1 ? "" : "s"} from the 8-21 day window, re-verified recently and not counted as fresh.`
      : "";

  if (displayedMatched <= 0) {
    return `No fresh ${modeLabel} jobs cleared the ${windowDays}-day gate right now.${recentSuffix} We never pad with filler.`;
  }

  if (result.requestedWorkMode === "remote") {
    return `Showing ${displayedMatched} ${modeLabel} strong matches: ${newlyFound} newly found by NextOffer and ${stillFresh} still fresh from the ${windowDays}-day window. Hybrid backup jobs stay out of this view.${recentSuffix} We never pad with filler.`;
  }

  if (!result.requestedWorkMode && backupCount > 0) {
    return `Showing ${displayedMatched} strong matches: ${remoteCount} remote-first and ${backupCount} India backup matches. ${newlyFound} newly found by NextOffer and ${stillFresh} still fresh from the ${windowDays}-day window.${recentSuffix} We never pad with filler.`;
  }

  return `Showing ${displayedMatched} ${modeLabel} strong matches: ${newlyFound} newly found by NextOffer and ${stillFresh} still fresh from the ${windowDays}-day window.${recentSuffix} We never pad with filler.`;
}

function scorePreviewJobs(jobs, user) {
  if (!jobs || jobs.length === 0) return emptyPreviewResult();

  const requestedWorkMode = getRequestedPreviewWorkMode(user.location);
  const queue = buildUserDecisionQueue(jobs, user, {
    applyTodayLimit: PREVIEW_APPLY_TODAY_LIMIT,
    goodBackupLimit: PREVIEW_GOOD_BACKUP_LIMIT,
    recentStrongRemoteLimit: PREVIEW_RECENT_STRONG_REMOTE_LIMIT,
    exploreOlderLimit: PREVIEW_EXPLORE_OLDER_LIMIT,
    verifiedWebLimit: PREVIEW_VERIFIED_WEB_LIMIT,
    verifiedWebFreshnessWindow: "preview",
    maxPerCompany: PREVIEW_MAX_PER_COMPANY,
    freshnessWindow: "preview",
  });
  const verifiedWebCandidates = (queue.verifiedWeb || [])
    .map((item) => buildPreviewQueueJob(item, user, "verified_web"))
    .filter(isPublicPreviewJob);
  const freshVerifiedWeb = verifiedWebCandidates.filter(isFreshPreviewCandidate);
  const olderVerifiedWeb = verifiedWebCandidates
    .filter((job) => !isFreshPreviewCandidate(job))
    .map((job) => ({
      ...job,
      lane: "older_verified",
      tier:
        job.source === "Verified Startup Source"
          ? "Older Verified Startup Source"
          : "Older Verified Source",
    }));
  const publicCandidates = [
    ...queue.applyToday.map((item) => buildPreviewQueueJob(item, user, "apply_today")),
    ...queue.goodBackup.map((item) => buildPreviewQueueJob(item, user, "good_backup")),
    ...freshVerifiedWeb,
  ]
    .filter(isPublicPreviewJob)
    .sort(compareFreshFirstPreviewJobs);
  const olderCandidates = [
    ...queue.exploreOlder.map((item) => buildPreviewQueueJob(item, user, "explore_older")),
    ...olderVerifiedWeb,
  ]
    .filter(isPublicPreviewJob)
    .sort(compareFreshFirstPreviewJobs);
  const recentStrongRemote = filterPreviewJobsByRequestedWorkMode(
    (queue.recentStrongRemote || [])
      .map((item) => buildPreviewQueueJob(item, user, "recent_strong_remote"))
      .filter(isPublicPreviewJob)
      .sort(compareFreshFirstPreviewJobs),
    requestedWorkMode,
  );
  const allFreshWorkModeCounts = countPreviewWorkModes(publicCandidates);
  const allOlderWorkModeCounts = countPreviewWorkModes([
    ...recentStrongRemote,
    ...olderCandidates,
  ]);
  const shownJobs = filterPreviewJobsByRequestedWorkMode(
    publicCandidates,
    requestedWorkMode,
  );
  const applyToday = shownJobs.filter((job) => job.lane === "apply_today");
  const goodBackup = shownJobs.filter((job) => job.lane === "good_backup");
  const exploreOlder = filterPreviewJobsByRequestedWorkMode(
    olderCandidates,
    requestedWorkMode,
  );
  const verifiedWeb = shownJobs.filter((job) => job.lane === "verified_web");
  const sourceMix = [...shownJobs, ...recentStrongRemote, ...exploreOlder].reduce((counts, job) => {
    const source = job.source || "Unknown";
    counts[source] = (counts[source] || 0) + 1;
    return counts;
  }, {});
  const eligiblePool = shownJobs.length;
  const olderEligiblePool = exploreOlder.length;
  const displayedMatched = shownJobs.length;
  const recentStrongRemoteCount = recentStrongRemote.length;
  const newArrivalCount = shownJobs.filter((job) => job.isNewArrival).length;
  const stillFreshCount = Math.max(0, displayedMatched - newArrivalCount);
  const workModeCounts = countPreviewWorkModes(shownJobs);
  const remoteMatchCount = workModeCounts.remote || 0;
  const backupMatchCount =
    (workModeCounts.hybrid || 0) +
    (workModeCounts.onsite || 0) +
    (workModeCounts.other || 0);

  return {
    totalScanned: queue.totalScanned,
    totalRejected: queue.totalRejected,
    totalExperienceHidden: queue.breakdown.level,
    breakdown: queue.breakdown,
    hiddenByCompany: queue.hiddenByCompany || {},
    totalMatched: eligiblePool + recentStrongRemoteCount + olderEligiblePool,
    eligiblePool,
    olderEligiblePool,
    displayedMatched,
    newArrivalCount,
    stillFreshCount,
    recentStrongRemoteCount,
    hiddenAfterCap: 0,
    sourceMix,
    workModeCounts,
    allFreshWorkModeCounts,
    allOlderWorkModeCounts,
    remoteMatchCount,
    backupMatchCount,
    requestedWorkMode,
    freshnessWindowDays: CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS,
    maxBackupWindowDays: CONFIG.PREVIEW_MAX_JOB_AGE_DAYS,
    applyToday,
    goodBackup,
    recentStrongRemote,
    exploreOlder,
    verifiedWeb,
    agentReport: queue.report,
    jobs: shownJobs,
  };
}

async function loadRecentCacheJobs() {
  const activeCutoff = new Date(
    Date.now() - PREVIEW_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  return supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    PREVIEW_CACHE_SCAN_LIMIT,
  );
}

async function runLivePreviewScan(user) {
  const scannedJobs = await fetchIndiaFirstJobs([user]);
  return saveToJobCache(scannedJobs);
}

async function runVerifiedGrowthTopUp(user) {
  const scannedJobs = await fetchVerifiedIndiaGrowthJobs([user], {
    fastOnly: process.env.PREVIEW_VERIFIED_GROWTH_FAST_ONLY === "1",
  });
  return saveToJobCache(scannedJobs);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST only" });
  }

  const ip =
    req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown";
  const allowed = await checkRateLimit(ip);

  if (!allowed) {
    return res.status(429).json({
      error: "Too many searches. Try again in an hour.",
    });
  }

  const {
    job_role: jobRole,
    keywords,
    location,
    experience_level: experienceLevel,
    fast_only: fastOnly,
  } = req.body || {};

  if (!jobRole) {
    return res.status(400).json({ error: "job_role required" });
  }

  const user = {
    id: "preview",
    job_role: String(jobRole).slice(0, 100),
    keywords: String(keywords || "").slice(0, 200),
    location: String(location || "India / Remote").slice(0, 60),
    experience_level: String(experienceLevel || "Any experience").slice(0, 40),
    telegram_chat_id: null,
  };

  let jobs = [];
  let cacheTotal = 0;
  let liveTopUp = false;

  try {
    jobs = await loadRecentCacheJobs();
    cacheTotal = Array.isArray(jobs) ? jobs.length : 0;
  } catch (err) {
    console.error("Fresh cache load failed:", err.message);
    jobs = [];
  }

  if (!jobs || jobs.length === 0) {
    try {
      jobs = await runLivePreviewScan(user);
      liveTopUp = true;
    } catch (err) {
      console.error("Preview live scan failed:", err.message);
      return res.status(500).json({
        error: "Could not load jobs. Try again.",
      });
    }
  }

  if (!jobs || jobs.length === 0) {
    return res.status(200).json({
      cacheTotal,
      liveTopUp,
      ...emptyPreviewResult(),
    });
  }

  let result = scorePreviewJobs(jobs, user);

  if (!fastOnly && (result.displayedMatched || 0) < PREVIEW_TOP_UP_MIN_DISPLAYED) {
    try {
      const growthJobs = await runVerifiedGrowthTopUp(user);
      if (growthJobs.length > 0) {
        jobs = dedupeJobs([...jobs, ...growthJobs]);
        result = scorePreviewJobs(jobs, user);
        liveTopUp = true;
      }
    } catch (err) {
      console.error("Verified growth top-up failed:", err.message);
    }
  }

  if (
    !fastOnly &&
    PREVIEW_DIRECT_TOP_UP_ENABLED &&
    (result.displayedMatched || 0) < PREVIEW_TOP_UP_MIN_DISPLAYED
  ) {
    try {
      const directTopUpJobs = await runLivePreviewScan(user);
      if (directTopUpJobs.length > 0) {
        jobs = dedupeJobs([...jobs, ...directTopUpJobs]);
        result = scorePreviewJobs(jobs, user);
        liveTopUp = true;
      }
    } catch (err) {
      console.error("Direct/source preview top-up failed:", err.message);
    }
  }

  return res.status(200).json({
    cacheTotal,
    liveTopUp,
    targetVisible: PREVIEW_BACKGROUND_FILL_TARGET,
    deliveryFloor: PREVIEW_TOP_UP_MIN_DISPLAYED,
    needsMore: (result.displayedMatched || 0) < PREVIEW_TOP_UP_MIN_DISPLAYED,
    resultMode: fastOnly
      ? "fast"
      : (result.displayedMatched || 0) >= PREVIEW_TOP_UP_MIN_DISPLAYED
        ? "cache_floor_met"
        : "filled",
    message:
      (result.displayedMatched || result.recentStrongRemoteCount || 0) > 0
        ? buildPreviewResultMessage(result)
        : result.message,
    ...result,
  });
}
