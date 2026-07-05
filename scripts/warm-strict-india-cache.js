require("dotenv").config();

const {
  CONFIG,
  dedupeJobs,
  enrichJobForCache,
  getIndiaEligibility,
  getProfileRejectionReason,
  isLocationEligibleForUser,
  isSendableIndiaLocationStatus,
  isStrictIndiaCacheJob,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchHimalayasIndia,
  fetchIndiaFirstJobs,
  fetchProductCompanyJobs,
} = require("../frontend/lib/jobSources");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const WARM_INPUT = process.env.WARM_INPUT || "india-first";
const REPORT_ONLY = process.env.WARM_REPORT_ONLY === "1";
const MIN_PROFILE_SCORE = Number(process.env.WARM_MIN_PROFILE_SCORE || CONFIG.MIN_SCORE);

const INDIA_SEED_USERS = [
  {
    id: "seed-remote-india-engineering",
    job_role: "Remote India Engineering",
    keywords: ["software engineer", "backend", "frontend", "ai", "data", "devops"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    id: "seed-software-engineer",
    job_role: "Software Engineer",
    keywords: ["node", "typescript", "java", "python", "react", "api", "aws"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    id: "seed-ai-ml",
    job_role: "AI / ML Engineer",
    keywords: ["ai", "ml", "machine learning", "llm", "python"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    id: "seed-sales",
    job_role: "Sales / Business Development",
    keywords: ["sales", "account executive", "business development", "saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    id: "seed-marketing",
    job_role: "Marketing / Growth",
    keywords: ["marketing", "growth", "seo", "product marketing", "content marketing"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
];

const INDIA_SOURCE_AUDIT_QUERIES = [
  "software engineer",
  "backend",
  "frontend",
  "full stack",
  "ai engineer",
  "sales",
  "marketing",
];

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...headers(options.prefer),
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

async function getCachedJobs(ids) {
  const rows = [];

  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const encodedIds = batch
      .map((id) => `"${String(id).replace(/"/g, '\\"')}"`)
      .join(",");

    if (!encodedIds) continue;

    try {
      const data = await supabaseRequest(
        `job_cache?id=in.(${encodedIds})&select=id,first_seen,cached_at`,
      );
      rows.push(...(Array.isArray(data) ? data : []));
    } catch (_) {}
  }

  return rows;
}

async function saveStrictJobs(jobs) {
  const now = new Date().toISOString();
  const seenIds = new Set();
  const seenUrls = new Set();
  const strict = dedupeJobs(jobs).filter((job) => {
    if (!job.id || !job.url || seenIds.has(job.id) || seenUrls.has(job.url)) {
      return false;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    return isStrictIndiaCacheJob(job);
  });
  const existingRows = await getCachedJobs(strict.map((job) => job.id));
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const rows = strict.map((job) => {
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
    await supabaseRequest("job_cache", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: JSON.stringify(rows.slice(i, i + 200)),
    });
  }

  return { strictCount: strict.length, savedCount: rows.length };
}

function emptySourceStats(source) {
  return {
    source,
    raw: 0,
    explicit: 0,
    noRestriction: 0,
    sendable: 0,
    possible: 0,
    rejected: 0,
    profileStrong: 0,
    rejection: {},
  };
}

function bestProfileFit(job) {
  let best = {
    profile: "",
    score: 0,
    rejection: "profile",
  };

  for (const user of INDIA_SEED_USERS) {
    const rejection = getProfileRejectionReason(job, user, { skipFresh: true });
    const score = rejection ? 0 : scoreOpportunityForUser(job, user, { skipFresh: true });

    if (score > best.score) {
      best = {
        profile: user.job_role,
        score,
        rejection: rejection || "",
      };
    } else if (!best.profile && rejection) {
      best = {
        ...best,
        profile: user.job_role,
        rejection,
      };
    }
  }

  return best;
}

function printSourceQualityReport(jobs) {
  const bySource = new Map();
  const unique = dedupeJobs(jobs);

  for (const job of unique) {
    const source = job.source || "Unknown";
    const stats = bySource.get(source) || emptySourceStats(source);
    bySource.set(source, stats);
    stats.raw += 1;

    const india = getIndiaEligibility(job);
    if (
      [
        "india_verified",
        "india_remote_verified",
        "india_hybrid_verified",
        "india_onsite_verified",
        "global_india_eligible",
      ].includes(india.status)
    ) {
      stats.explicit += 1;
    }
    else if (india.status === "no_restriction_remote") stats.noRestriction += 1;
    else if (india.status === "india_possible") stats.possible += 1;
    else stats.rejected += 1;
    if (isSendableIndiaLocationStatus(india.status)) stats.sendable += 1;

    const best = bestProfileFit(job);
    if (isStrictIndiaCacheJob(job) && best.score >= MIN_PROFILE_SCORE) {
      stats.profileStrong += 1;
    }

    if (!isLocationEligibleForUser(job, INDIA_SEED_USERS[0])) {
      stats.rejection.location = (stats.rejection.location || 0) + 1;
    } else if (best.rejection) {
      stats.rejection[best.rejection] = (stats.rejection[best.rejection] || 0) + 1;
    }
  }

  const rows = [...bySource.values()].sort((a, b) => {
    return b.sendable - a.sendable || b.profileStrong - a.profileStrong || b.raw - a.raw;
  });

  console.log("\nRemote India supply funnel by source");
  console.log(
    "source".padEnd(22) +
      "raw".padStart(6) +
      " explicit".padStart(10) +
      " no_restrict".padStart(13) +
      " possible".padStart(10) +
      " sendable".padStart(10) +
      " strong".padStart(8) +
      " rejected".padStart(10) +
      " top_reject",
  );

  for (const row of rows) {
    const topReject =
      Object.entries(row.rejection).sort((a, b) => b[1] - a[1])[0]?.join(":") || "-";
    console.log(
      String(row.source).slice(0, 21).padEnd(22) +
        String(row.raw).padStart(6) +
        String(row.explicit).padStart(10) +
        String(row.noRestriction).padStart(13) +
        String(row.possible).padStart(10) +
        String(row.sendable).padStart(10) +
        String(row.profileStrong).padStart(8) +
        String(row.rejected).padStart(10) +
        ` ${topReject}`,
    );
  }

  return rows;
}

async function main() {
  console.log(`Fetching ${WARM_INPUT} sources...`);
  let jobs;
  if (WARM_INPUT === "radar") {
    jobs = await fetchProductCompanyJobs();
  } else if (WARM_INPUT === "himalayas-india") {
    jobs = await fetchHimalayasIndia(INDIA_SOURCE_AUDIT_QUERIES);
  } else {
    jobs = await fetchIndiaFirstJobs(INDIA_SEED_USERS);
  }
  const unique = dedupeJobs(jobs);
  console.log(`Fetched raw=${jobs.length}, unique=${unique.length}.`);
  printSourceQualityReport(unique);

  if (REPORT_ONLY) {
    console.log("\nReport-only mode enabled. No cache writes performed.");
    return;
  }

  console.log("\nSaving sendable Remote India jobs...");
  const saved = await saveStrictJobs(unique);

  console.log(
    `Remote India cache warmed: raw=${jobs.length}, unique=${unique.length}, sendable=${saved.strictCount}, saved=${saved.savedCount}, maxPerUser=${CONFIG.MAX_JOBS_PER_USER}`,
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
