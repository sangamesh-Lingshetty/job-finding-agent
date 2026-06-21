const crypto = require("crypto");
const {
  CONFIG,
  dedupeJobs,
  getMatchDetails,
  formatMatchDetails,
  matchesForPreview,
  scoreJobForUser,
} = require("../../lib/jobEngine");
const { fetchAllJobs } = require("../../lib/jobSources");

const PREVIEW_JOB_LIMIT = 15;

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

async function saveToJobCache(jobs) {
  const seenUrls = new Set();
  const seenIds = new Set();
  const unique = jobs.filter((job) => {
    if (!job.id || !job.url || seenIds.has(job.id) || seenUrls.has(job.url)) {
      return false;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    return true;
  });
  const rows = unique.map((job) => ({
    id: job.id,
    title: job.title || "",
    company: job.company || "",
    location: job.location || "",
    salary: job.salary || "",
    url: job.url,
    source: job.source || "",
    description: job.description || "",
    posted: job.posted || "",
    cached_at: new Date().toISOString(),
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

  return unique;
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

  const { job_role: jobRole, keywords } = req.body || {};

  if (!jobRole) {
    return res.status(400).json({ error: "job_role required" });
  }

  const user = {
    id: "preview",
    job_role: String(jobRole).slice(0, 100),
    keywords: String(keywords || "").slice(0, 200),
    location: "remote worldwide",
    telegram_chat_id: null,
  };

  let jobs = [];

  try {
    jobs = await supabaseRequest(
      "job_cache?select=id,title,company,location,salary,url,source,description,posted&order=cached_at.desc&limit=2000",
    );
  } catch (_) {
    return res.status(500).json({
      error: "Could not load jobs. Try again.",
    });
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
      totalScanned: 0,
      totalMatched: 0,
      jobs: [],
      message: "No jobs are available right now. Try again soon.",
    });
  }

  const totalScanned = jobs.length;
  const unique = dedupeJobs(jobs);
  const matched = unique.filter((job) => matchesForPreview(job, user));
  const scored = matched
    .map((job) => ({
      score: scoreJobForUser(job, user),
      matched: formatMatchDetails(getMatchDetails(job, user)),
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary || "",
      url: job.url,
      source: job.source,
      posted: job.posted || "",
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      const dateDiff = getPostedTime(b.posted) - getPostedTime(a.posted);
      if (dateDiff !== 0) return dateDiff;
      return b.score - a.score;
    });

  return res.status(200).json({
    totalScanned,
    totalMatched: scored.length,
    jobs: scored.slice(0, PREVIEW_JOB_LIMIT),
  });
}
