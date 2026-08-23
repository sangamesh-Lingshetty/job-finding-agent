const {
  dedupeJobs,
  enrichJobForCache,
  isCacheFreshnessEligible,
  isStrictIndiaCacheJob,
} = require("../../frontend/lib/jobEngine");

function getSupabaseConfig(env = process.env) {
  const url = env.SUPABASE_URL?.replace(/\/$/, "");
  const key = env.SUPABASE_KEY;

  return { url, key, configured: Boolean(url && key) };
}

function supabaseHeaders(key, prefer) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}, config = getSupabaseConfig()) {
  if (!config.configured) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }

  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders(config.key, options.prefer),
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

async function getCachedJobs(ids = [], config = getSupabaseConfig()) {
  const rows = [];

  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100).filter(Boolean);
    if (!batch.length) continue;

    const encodedIds = batch
      .map((id) => `"${String(id).replace(/"/g, '\\"')}"`)
      .join(",");

    try {
      const data = await supabaseRequest(
        `job_cache?id=in.(${encodedIds})&select=id,first_seen,cached_at`,
        {},
        config,
      );
      rows.push(...(Array.isArray(data) ? data : []));
    } catch (_) {}
  }

  return rows;
}

function buildEmptyCacheWriteReport(overrides = {}) {
  return {
    attempted: false,
    reportOnly: false,
    skipped: false,
    skippedReason: "",
    rawJobs: 0,
    uniqueCandidates: 0,
    strictIndiaJobs: 0,
    freshnessEligibleJobs: 0,
    savedJobs: 0,
    rejected: {
      missing: 0,
      duplicate: 0,
      location: 0,
      freshness: 0,
    },
    sourceMix: {},
    ...overrides,
  };
}

function increment(map, key) {
  const clean = String(key || "Unknown").trim() || "Unknown";
  map[clean] = (map[clean] || 0) + 1;
}

function buildCacheRows(jobs = [], existingRows = [], now = new Date().toISOString()) {
  const existingById = new Map(existingRows.map((row) => [row.id, row]));

  return jobs.map((job) => {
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
}

function selectCacheEligibleJobs(jobs = [], now = new Date().toISOString()) {
  const report = buildEmptyCacheWriteReport({ rawJobs: jobs.length });
  const seenIds = new Set();
  const seenUrls = new Set();
  const unique = [];

  for (const job of dedupeJobs(jobs)) {
    increment(report.sourceMix, job.source);

    if (!job.id || !job.url) {
      report.rejected.missing += 1;
      continue;
    }

    if (seenIds.has(job.id) || seenUrls.has(job.url)) {
      report.rejected.duplicate += 1;
      continue;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    unique.push(job);
  }

  report.uniqueCandidates = unique.length;

  const strictIndia = [];
  for (const job of unique) {
    if (!isStrictIndiaCacheJob(job)) {
      report.rejected.location += 1;
      continue;
    }
    strictIndia.push(job);
  }
  report.strictIndiaJobs = strictIndia.length;

  const enriched = strictIndia.map((job) => enrichJobForCache(job, now));
  const freshnessEligible = [];
  for (const job of enriched) {
    if (!isCacheFreshnessEligible(job)) {
      report.rejected.freshness += 1;
      continue;
    }
    freshnessEligible.push(job);
  }
  report.freshnessEligibleJobs = freshnessEligible.length;

  return { jobs: freshnessEligible, report };
}

async function saveJobsToCache(jobs = [], options = {}) {
  const now = options.now || new Date().toISOString();
  const reportOnly = Boolean(options.reportOnly);
  const config = options.supabaseConfig || getSupabaseConfig(options.env || process.env);
  const selected = selectCacheEligibleJobs(jobs, now);
  const report = {
    ...selected.report,
    attempted: true,
    reportOnly,
  };

  if (!selected.jobs.length) return report;

  if (reportOnly) {
    report.skipped = true;
    report.skippedReason = "report_only";
    return report;
  }

  if (!config.configured) {
    report.skipped = true;
    report.skippedReason = "missing_supabase_config";
    return report;
  }

  const existingRows = await getCachedJobs(
    selected.jobs.map((job) => job.id),
    config,
  );
  const rows = buildCacheRows(selected.jobs, existingRows, now);

  for (let i = 0; i < rows.length; i += 200) {
    await supabaseRequest(
      "job_cache",
      {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify(rows.slice(i, i + 200)),
      },
      config,
    );
  }

  report.savedJobs = rows.length;
  return report;
}

module.exports = {
  buildCacheRows,
  buildEmptyCacheWriteReport,
  getCachedJobs,
  getSupabaseConfig,
  saveJobsToCache,
  selectCacheEligibleJobs,
};
