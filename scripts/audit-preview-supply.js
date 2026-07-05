require("dotenv").config();

const {
  CONFIG,
  dedupeJobs,
  getLocationFit,
  getProfileRejectionReason,
  getTrustBadges,
  isVerifiedLocationEligibleForUser,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");

const PREVIEW_JOB_LIMIT = Number(process.env.PREVIEW_AUDIT_LIMIT || 10);
const PREVIEW_FALLBACK_MIN_SCORE = Number(process.env.PREVIEW_FALLBACK_MIN_SCORE || 58);
const CACHE_WINDOW_DAYS = Number(process.env.PREVIEW_CACHE_WINDOW_DAYS || 4);
const CACHE_SCAN_LIMIT = Number(process.env.PREVIEW_CACHE_SCAN_LIMIT || 8000);
const PAGE_SIZE = 1000;

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

const PROFILES = [
  {
    name: "Full Stack",
    job_role: "Full Stack Engineer",
    keywords: "node, react, javascript, typescript, aws",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "Backend",
    job_role: "Backend Engineer",
    keywords: "node, java, python, api, cloud",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "Frontend",
    job_role: "Frontend Engineer",
    keywords: "react, javascript, typescript, frontend",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "Software Engineer",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "AI / ML",
    job_role: "AI / ML Engineer",
    keywords: "ai, ml, machine learning, llm, python",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "Sales / BD",
    job_role: "Sales / Business Development",
    keywords: "sales, account executive, business development, saas",
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    name: "Marketing / Growth",
    job_role: "Marketing / Growth",
    keywords: "marketing, growth, seo, product marketing",
    location: "India / Remote",
    experience_level: "Any experience",
  },
];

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

async function supabasePagedRequest(path, maxRows) {
  const rows = [];

  for (let start = 0; start < maxRows; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, maxRows) - 1;
    const page = await supabaseRequest(path, {
      headers: {
        Range: `${start}-${end}`,
      },
    });

    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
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

function getPostedTime(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function scoreJob(job, user, matchMode) {
  const score = scorePreviewOpportunity(job, user, { skipFresh: true });
  if (!score.tier || score.score <= 0) return null;

  const locationFit = getLocationFit(job, user);
  const badges = getTrustBadges(job, user);

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    score: score.score,
    tier: score.tier,
    matchMode,
    locationStatus: locationFit.status,
    badges: badges.map((badge) => badge.label).join(", "),
    posted: job.posted || "",
  };
}

function sortPreviewJobs(jobs) {
  return jobs.sort((a, b) => {
    const locationOrder = {
      india_remote_verified: 5,
      india_verified: 5,
      global_india_eligible: 4,
      no_restriction_remote: 1.5,
      india_hybrid_verified: 2,
      india_onsite_verified: 1,
      location_accepted: 2,
      india_possible: 1,
    };
    const locationDiff =
      (locationOrder[b.locationStatus] || 0) - (locationOrder[a.locationStatus] || 0);
    if (locationDiff !== 0) return locationDiff;

    const tierOrder = {
      Strong: 5,
      "India Eligible": 4,
      "Open Remote": 3,
      "Hybrid India": 2.5,
      "Onsite India": 2,
      Stretch: 1.5,
      Explore: 1,
    };
    const tierDiff = (tierOrder[b.tier] || 0) - (tierOrder[a.tier] || 0);
    if (tierDiff !== 0) return tierDiff;

    const dateDiff = getPostedTime(b.posted) - getPostedTime(a.posted);
    if (dateDiff !== 0) return dateDiff;
    return b.score - a.score;
  });
}

function auditProfile(jobs, profile) {
  const user = { id: `preview-audit-${profile.name}`, ...profile };
  const fallbackUser = getPreviewFallbackUser(user);
  const scored = [];
  const seenUrls = new Set();
  const rejected = {
    location: 0,
    role: 0,
    level: 0,
    stack: 0,
    lowScore: 0,
  };

  for (const job of jobs) {
    if (!isVerifiedLocationEligibleForUser(job, user)) {
      rejected.location += 1;
      continue;
    }

    const reason = getProfileRejectionReason(job, user, { skipFresh: true });
    if (reason) {
      rejected[reason] = (rejected[reason] || 0) + 1;
      continue;
    }

    const item = scoreJob(job, user, "exact");
    if (!item) {
      rejected.lowScore += 1;
      continue;
    }

    seenUrls.add(job.url);
    scored.push(item);
  }

  const exactCount = scored.length;
  let fallbackCount = 0;

  if (scored.length < PREVIEW_JOB_LIMIT && fallbackUser.job_role !== user.job_role) {
    for (const job of jobs) {
      if (scored.length >= PREVIEW_JOB_LIMIT * 2) break;
      if (!job.url || seenUrls.has(job.url)) continue;
      if (!isVerifiedLocationEligibleForUser(job, fallbackUser)) continue;
      if (getProfileRejectionReason(job, fallbackUser, { skipFresh: true })) continue;

      const item = scoreJob(job, fallbackUser, "related");
      if (!item || item.score < PREVIEW_FALLBACK_MIN_SCORE) continue;

      fallbackCount += 1;
      seenUrls.add(job.url);
      scored.push(item);
    }
  }

  return {
    profile: profile.name,
    exactCount,
    fallbackCount,
    previewCount: Math.min(PREVIEW_JOB_LIMIT, scored.length),
    rejected,
    jobs: sortPreviewJobs(scored).slice(0, PREVIEW_JOB_LIMIT),
  };
}

async function loadCacheJobs() {
  const activeCutoff = new Date(
    Date.now() - CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  return supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    CACHE_SCAN_LIMIT,
  );
}

async function main() {
  const jobs = dedupeJobs(await loadCacheJobs());
  console.log(`Preview supply audit: cache=${jobs.length}, limit=${PREVIEW_JOB_LIMIT}`);

  for (const profile of PROFILES) {
    const report = auditProfile(jobs, profile);
    console.log(
      `\n== ${report.profile} == exact=${report.exactCount} related=${report.fallbackCount} preview=${report.previewCount}`,
    );
    console.log(
      `rejected location=${report.rejected.location}, role=${report.rejected.role}, level=${report.rejected.level}, stack=${report.rejected.stack}, lowScore=${report.rejected.lowScore}`,
    );

    for (const job of report.jobs.slice(0, 5)) {
      console.log(
        `  - [${job.score}] ${job.matchMode} ${job.title} @ ${job.company} | ${job.location} | ${job.source}`,
      );
    }
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
