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
const PREVIEW_CACHE_SCAN_LIMIT = 8000;
const PREVIEW_CACHE_WINDOW_DAYS = CONFIG.PREVIEW_MAX_JOB_AGE_DAYS;
const PREVIEW_CACHE_PAGE_SIZE = 1000;
const PREVIEW_FALLBACK_MIN_SCORE = 58;
const PREVIEW_APPLY_TODAY_LIMIT = 5;
const PREVIEW_GOOD_BACKUP_LIMIT = 10;
const PREVIEW_TOTAL_JOB_LIMIT = 10;
const PREVIEW_EXPLORE_OLDER_LIMIT = 5;
const PREVIEW_VERIFIED_WEB_LIMIT = 10;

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

async function supabaseCount(path) {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
    method: "GET",
    headers: {
      ...supabaseHeaders("count=exact"),
      Range: "0-0",
    },
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.message || `Supabase count failed: ${path}`);
  }

  const contentRange = response.headers.get("content-range") || "";
  const total = Number(contentRange.split("/")[1]);

  return Number.isFinite(total) ? total : 0;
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
    if (count >= 5) return false;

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

function getPreviewSourceLabel(source) {
  if (
    ["adzunaverifiedindia", "cutshortverifiedindia", "wellfoundverifiedresearch"].includes(
      normalizeTerm(source),
    )
  ) {
    return "Verified Junior Backup";
  }
  if (typeof source === "string" && source.trim()) return source.trim();

  if (source && typeof source === "object") {
    const label = source.label || source.name || source.type;
    if (typeof label === "string" && label.trim()) return label.trim();
  }

  return "Direct company source";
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
    displayedMatched: 0,
    applyToday: [],
    goodBackup: [],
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
  const tierByLane = {
    apply_today: "Apply Today",
    good_backup: "Good Backup",
    explore_older: "Explore Older",
    verified_web: "Verified Junior Backup",
  };

  return {
    score: item.score,
    tier: tierByLane[lane] || "Direct match",
    lane,
    matched: formatMatchDetails(item.details),
    badges: getPreviewBadgeLabels(job, user),
    applyWindow: item.applyWindow,
    locationStatus: locationFit.status,
    freshnessBucket: freshness.bucket,
    freshnessLabel: freshness.label,
    freshnessRank: freshness.rank,
    roleMatch: item.roleMatch,
    title: getPreviewText(job.title, "Untitled role"),
    company: getPreviewText(job.company, "Company not listed"),
    location: getPreviewText(job.location, "Remote"),
    salary: getPreviewText(job.salary),
    url: job.url,
    source: getPreviewSourceLabel(job.source),
    posted: job.posted || "",
  };
}

function scorePreviewJobs(jobs, user) {
  if (!jobs || jobs.length === 0) return emptyPreviewResult();

  const queue = buildUserDecisionQueue(jobs, user, {
    applyTodayLimit: PREVIEW_APPLY_TODAY_LIMIT,
    goodBackupLimit: PREVIEW_GOOD_BACKUP_LIMIT,
    exploreOlderLimit: PREVIEW_EXPLORE_OLDER_LIMIT,
    verifiedWebLimit: PREVIEW_VERIFIED_WEB_LIMIT,
    maxPerCompany: 1,
    freshnessWindow: "preview",
  });
  const applyToday = queue.applyToday.map((item) =>
    buildPreviewQueueJob(item, user, "apply_today"),
  );
  const goodBackupLimit = Math.max(0, PREVIEW_TOTAL_JOB_LIMIT - applyToday.length);
  const goodBackup = queue.goodBackup
    .slice(0, goodBackupLimit)
    .map((item) => buildPreviewQueueJob(item, user, "good_backup"));
  const exploreOlderLimit = Math.min(
    PREVIEW_EXPLORE_OLDER_LIMIT,
    Math.max(0, PREVIEW_TOTAL_JOB_LIMIT - applyToday.length - goodBackup.length),
  );
  const exploreOlder = (queue.exploreOlder || [])
    .slice(0, exploreOlderLimit)
    .map((item) => buildPreviewQueueJob(item, user, "explore_older"));
  const verifiedWeb = (queue.verifiedWeb || [])
    .slice(
      0,
      Math.min(
        PREVIEW_VERIFIED_WEB_LIMIT,
        Math.max(0, PREVIEW_TOTAL_JOB_LIMIT - applyToday.length - goodBackup.length - exploreOlder.length),
      ),
    )
    .map((item) => buildPreviewQueueJob(item, user, "verified_web"));

  return {
    totalScanned: queue.totalScanned,
    totalRejected: queue.totalRejected,
    totalExperienceHidden: queue.breakdown.level,
    breakdown: queue.breakdown,
    hiddenByCompany: queue.hiddenByCompany || {},
    totalMatched: queue.totalQualified,
    displayedMatched:
      applyToday.length + goodBackup.length + exploreOlder.length + verifiedWeb.length,
    applyToday,
    goodBackup,
    exploreOlder,
    verifiedWeb,
    agentReport: queue.report,
    jobs: [...applyToday, ...goodBackup, ...exploreOlder, ...verifiedWeb],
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
  const scannedJobs = await fetchVerifiedIndiaGrowthJobs([user]);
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
  } = req.body || {};

  if (!jobRole) {
    return res.status(400).json({ error: "job_role required" });
  }

  const user = {
    id: "preview",
    job_role: String(jobRole).slice(0, 100),
    keywords: String(keywords || "").slice(0, 200),
    location: "India / Remote",
    experience_level: String(experienceLevel || "Any experience").slice(0, 40),
    telegram_chat_id: null,
  };

  let jobs = [];
  let cacheTotal = 0;
  let liveTopUp = false;

  try {
    cacheTotal = await supabaseCount("job_cache?select=id");
  } catch (err) {
    console.error("Cache count failed:", err.message);
  }

  try {
    jobs = await loadRecentCacheJobs();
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
  const directAndGrowthTarget = PREVIEW_TOTAL_JOB_LIMIT;

  if ((result.displayedMatched || 0) < directAndGrowthTarget) {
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

  return res.status(200).json({
    cacheTotal,
    liveTopUp,
    ...result,
  });
}
