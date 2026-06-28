const crypto = require("crypto");
const {
  CONFIG,
  dedupeJobs,
  enrichJobForCache,
  getMatchDetails,
  formatMatchDetails,
  getProfileRejectionReason,
  scorePreviewOpportunity,
} = require("../../lib/jobEngine");
const { fetchAllJobs } = require("../../lib/jobSources");

const PREVIEW_JOB_LIMIT = 15;
const PREVIEW_CACHE_SCAN_LIMIT = 3000;
const PREVIEW_CACHE_WINDOW_DAYS = 4;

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

function isPreviewCacheJob(job) {
  const postedAge = getAgeDays(job.posted);
  if (postedAge !== null && postedAge > CONFIG.MAX_JOB_AGE_DAYS) {
    return false;
  }

  const firstSeenAge = getAgeDays(job.first_seen || job.cached_at);
  if (firstSeenAge !== null && firstSeenAge > CONFIG.MAX_FIRST_SEEN_AGE_DAYS) {
    return false;
  }

  return true;
}

async function saveToJobCache(jobs) {
  const seenUrls = new Set();
  const seenIds = new Set();
  const now = new Date().toISOString();
  const unique = jobs.filter((job) => {
    if (!job.id || !job.url || seenIds.has(job.id) || seenUrls.has(job.url)) {
      return false;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    return true;
  });
  const existingRows = await getCachedJobs(unique.map((job) => job.id));
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const rows = unique.map((job) => {
    const enriched = enrichJobForCache(job, now, existingById.get(job.id));

    return {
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
    };
  });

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

  try {
    await supabaseRequest(`job_cache?last_seen=lt.${encodeURIComponent(cutoff)}`, {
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
    location: String(location || "Remote worldwide").slice(0, 100),
    experience_level: String(experienceLevel || "0-2 years").slice(0, 40),
    telegram_chat_id: null,
  };

  let jobs = [];
  let cacheTotal = 0;

  try {
    cacheTotal = await supabaseCount("job_cache?select=id");
  } catch (err) {
    console.error("Cache count failed:", err.message);
  }

  try {
    const activeCutoff = new Date(
      Date.now() - PREVIEW_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    jobs = await supabaseRequest(
      `job_cache?last_seen=gte.${encodeURIComponent(
        activeCutoff,
      )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc&limit=${PREVIEW_CACHE_SCAN_LIMIT}`,
    );
  } catch (err) {
    console.error("Fresh cache load failed:", err.message);
    jobs = [];
  }

  if (!jobs || jobs.length === 0) {
    try {
      const scannedJobs = await fetchAllJobs([user]);
      jobs = await saveToJobCache(scannedJobs);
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
        lowScore: 0,
      },
      totalMatched: 0,
      jobs: [],
      message: "No jobs are available right now. Try again soon.",
    });
  }

  const unique = dedupeJobs(jobs).filter(isPreviewCacheJob);
  const totalScanned = unique.length;
  const breakdown = {
    location: 0,
    level: 0,
    stack: 0,
    role: 0,
    blocked: 0,
    stale: 0,
    lowScore: 0,
  };
  const scored = [];

  for (const job of unique) {
    const reason = getProfileRejectionReason(job, user, { skipFresh: true });

    if (reason) {
      breakdown[reason] = (breakdown[reason] || 0) + 1;
      continue;
    }

    const previewScore = scorePreviewOpportunity(job, user, { skipFresh: true });

    if (!previewScore.tier || previewScore.score <= 0) {
      breakdown.lowScore += 1;
      continue;
    }

    scored.push({
      score: previewScore.score,
      tier: previewScore.tier,
      matched: formatMatchDetails(getMatchDetails(job, user)),
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary || "",
      url: job.url,
      source: job.source,
      posted: job.posted || "",
    });
  }

  const sorted = scored.sort((a, b) => {
    const tierOrder = { Strong: 3, Stretch: 2, Explore: 1 };
    const tierDiff = (tierOrder[b.tier] || 0) - (tierOrder[a.tier] || 0);
    if (tierDiff !== 0) return tierDiff;

    const dateDiff = getPostedTime(b.posted) - getPostedTime(a.posted);
    if (dateDiff !== 0) return dateDiff;
    return b.score - a.score;
  });

  return res.status(200).json({
    cacheTotal,
    totalScanned,
    totalRejected: Math.max(0, totalScanned - scored.length),
    totalExperienceHidden: breakdown.level,
    breakdown,
    totalMatched: scored.length,
    jobs: sorted.slice(0, PREVIEW_JOB_LIMIT),
  });
}
