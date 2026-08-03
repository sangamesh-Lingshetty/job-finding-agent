require("dotenv").config();

const fs = require("fs");
const path = require("path");

process.env.RADAR_COMPANY_CONCURRENCY ||= "4";
process.env.RADAR_COMPANY_TIMEOUT_MS ||= "25000";
process.env.GREENHOUSE_DETAIL_LIMIT ||= "8";
process.env.GREENHOUSE_DETAIL_CONCURRENCY ||= "4";
process.env.WORKDAY_SEARCH_LIMIT ||= "10";
process.env.WORKDAY_DETAIL_LIMIT ||= "4";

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
  fetchAdzunaIndia,
  fetchHimalayasIndia,
  fetchIndiaFirstJobs,
  fetchRemotiveIndia,
  fetchTheMuseIndia,
  fetchVerifiedIndiaGrowthJobs,
} = require("../frontend/lib/jobSources");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchProductCompanyJobs,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const WARM_INPUT = process.argv[2] || process.env.WARM_INPUT || "india-first";
const REPORT_ONLY = process.env.WARM_REPORT_ONLY === "1";
const MIN_PROFILE_SCORE = Number(process.env.WARM_MIN_PROFILE_SCORE || CONFIG.MIN_SCORE);
const WARM_RADAR_CHUNK_SIZE = Number(process.env.WARM_RADAR_CHUNK_SIZE || 10);
const WARM_RADAR_START_OFFSET = Number(process.env.WARM_RADAR_START_OFFSET || 0);
const WARM_RADAR_MAX_COMPANIES = process.env.WARM_RADAR_MAX_COMPANIES
  ? Number(process.env.WARM_RADAR_MAX_COMPANIES)
  : null;
const WARM_RADAR_CHUNK_DELAY_MS = Number(process.env.WARM_RADAR_CHUNK_DELAY_MS || 1000);
const WARM_INDIA_WEB_QUERY_LIMIT = Number(process.env.WARM_INDIA_WEB_QUERY_LIMIT || 1);
const WARM_RADAR_REPORT_JSON =
  process.env.WARM_RADAR_REPORT_JSON ||
  path.join("reports", "warm-strict-india-cache-radar-latest.json");

const INDIA_SEED_USERS = [
  {
    id: "seed-remote-india-engineering",
    job_role: "Remote India Engineering",
    keywords: ["software engineer", "backend", "frontend", "ai", "data", "devops"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    id: "seed-software-engineer-0-4",
    job_role: "Software Engineer",
    keywords: ["node", "typescript", "java", "python", "react", "api", "aws"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "seed-software-engineer-senior",
    job_role: "Software Engineer",
    keywords: ["node", "typescript", "java", "python", "react", "api", "aws", "architecture"],
    location: "India / Remote",
    experience_level: "4+ years",
  },
  {
    id: "seed-backend-0-4",
    job_role: "Backend Engineer",
    keywords: ["backend", "node", "java", "python", "api", "microservices"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "seed-full-stack-0-4",
    job_role: "Full Stack Engineer",
    keywords: ["full stack", "react", "node", "typescript", "java", "python"],
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "seed-frontend-0-4",
    job_role: "Frontend Engineer",
    keywords: ["frontend", "react", "next.js", "typescript", "javascript"],
    location: "India / Remote",
    experience_level: "0-4 years",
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function strictCacheJobs(jobs) {
  const seenIds = new Set();
  const seenUrls = new Set();

  return dedupeJobs(jobs).filter((job) => {
    if (!job.id || !job.url || seenIds.has(job.id) || seenUrls.has(job.url)) {
      return false;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    return isStrictIndiaCacheJob(job);
  });
}

async function saveStrictJobs(jobs) {
  const now = new Date().toISOString();
  const strict = strictCacheJobs(jobs);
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

function eligibleRadarCompanies() {
  const priorityLimit = Number(process.env.RADAR_PRIORITY_LIMIT || 3);
  const includeUnproven = process.env.RADAR_INCLUDE_UNPROVEN === "1";

  return PRODUCT_COMPANY_WATCHLIST.filter(
    (company) =>
      company.priority <= priorityLimit &&
      (includeUnproven || isApprovedRegistryCompany(company)),
  );
}

function buildRadarWarmReport({
  allEligible,
  plannedCompanies,
  totalChunks,
  chunkReports,
  failedChunks,
  rawTotal,
  allJobs,
  strictTotal,
  savedTotal,
  sourceQuality = [],
  partial = false,
}) {
  const unique = dedupeJobs(allJobs);
  const strictUnique = strictCacheJobs(unique);

  return {
    generatedAt: new Date().toISOString(),
    input: WARM_INPUT,
    reportOnly: REPORT_ONLY,
    partial,
    chunkSize: WARM_RADAR_CHUNK_SIZE,
    startOffset: Math.max(0, WARM_RADAR_START_OFFSET),
    plannedCompanies: plannedCompanies.length,
    totalEligibleCompanies: allEligible.length,
    chunksPlanned: totalChunks,
    chunksCompleted: chunkReports.filter((chunk) => !chunk.error).length,
    chunksFailed: failedChunks,
    rawJobs: rawTotal,
    uniqueJobs: unique.length,
    strictUniqueJobs: strictUnique.length,
    strictJobsSeenAcrossChunks: strictTotal,
    savedJobs: savedTotal,
    maxPerUser: CONFIG.MAX_JOBS_PER_USER,
    chunks: chunkReports,
    sourceQuality,
  };
}

function writeRadarWarmReport(report) {
  const outputPath = path.resolve(WARM_RADAR_REPORT_JSON);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    `${report.partial ? "Partial r" : "R"}adar warm report written: ${path.relative(
      process.cwd(),
      outputPath,
    )}`,
  );
}

async function warmRadarInChunks() {
  if (!Number.isFinite(WARM_RADAR_CHUNK_SIZE) || WARM_RADAR_CHUNK_SIZE <= 0) {
    throw new Error("WARM_RADAR_CHUNK_SIZE must be a positive number.");
  }

  const allEligible = eligibleRadarCompanies();
  const startOffset = Math.max(0, WARM_RADAR_START_OFFSET);
  const maxCompanies =
    Number.isFinite(WARM_RADAR_MAX_COMPANIES) && WARM_RADAR_MAX_COMPANIES > 0
      ? WARM_RADAR_MAX_COMPANIES
      : null;
  const plannedCompanies =
    maxCompanies === null
      ? allEligible.slice(startOffset)
      : allEligible.slice(startOffset, startOffset + maxCompanies);
  const totalChunks = Math.ceil(plannedCompanies.length / WARM_RADAR_CHUNK_SIZE);
  const allJobs = [];
  const chunkReports = [];
  let rawTotal = 0;
  let savedTotal = 0;
  let strictTotal = 0;
  let failedChunks = 0;

  console.log(
    `Fetching radar sources in chunks: companies=${plannedCompanies.length}/${allEligible.length}, ` +
      `startOffset=${startOffset}, chunkSize=${WARM_RADAR_CHUNK_SIZE}, reportOnly=${REPORT_ONLY}`,
  );

  for (let offset = 0; offset < plannedCompanies.length; offset += WARM_RADAR_CHUNK_SIZE) {
    const chunkIndex = Math.floor(offset / WARM_RADAR_CHUNK_SIZE) + 1;
    const companyOffset = startOffset + offset;
    const companies = plannedCompanies.slice(offset, offset + WARM_RADAR_CHUNK_SIZE);
    const startedAt = Date.now();
    const companyNames = companies.map((company) => company.name);

    console.log(
      `\nRadar chunk ${chunkIndex}/${totalChunks}: offset=${companyOffset}, ` +
        `companies=${companyNames.join(", ")}`,
    );

    try {
      const chunkJobs = await fetchProductCompanyJobs({
        companyOffset,
        companyLimit: companies.length,
      });
      const uniqueChunk = dedupeJobs(chunkJobs);
      const strictChunk = strictCacheJobs(uniqueChunk);
      let saved = { strictCount: strictChunk.length, savedCount: 0 };

      rawTotal += chunkJobs.length;
      allJobs.push(...uniqueChunk);
      strictTotal += strictChunk.length;

      if (REPORT_ONLY) {
        console.log(
          `Radar chunk ${chunkIndex}/${totalChunks} report-only: ` +
            `raw=${chunkJobs.length}, unique=${uniqueChunk.length}, sendable=${strictChunk.length}`,
        );
      } else {
        saved = await saveStrictJobs(uniqueChunk);
        savedTotal += saved.savedCount;
        console.log(
          `Radar chunk ${chunkIndex}/${totalChunks} saved: ` +
            `raw=${chunkJobs.length}, unique=${uniqueChunk.length}, ` +
            `sendable=${saved.strictCount}, saved=${saved.savedCount}`,
        );
      }

      chunkReports.push({
        chunkIndex,
        companyOffset,
        companies: companyNames,
        rawJobs: chunkJobs.length,
        uniqueJobs: uniqueChunk.length,
        strictCount: saved.strictCount,
        savedCount: saved.savedCount,
        durationMs: Date.now() - startedAt,
        error: "",
      });
    } catch (err) {
      failedChunks += 1;
      console.error(`Radar chunk ${chunkIndex}/${totalChunks} failed: ${err.message}`);
      chunkReports.push({
        chunkIndex,
        companyOffset,
        companies: companyNames,
        rawJobs: 0,
        uniqueJobs: 0,
        strictCount: 0,
        savedCount: 0,
        durationMs: Date.now() - startedAt,
        error: err.message,
      });
    }

    writeRadarWarmReport(
      buildRadarWarmReport({
        allEligible,
        plannedCompanies,
        totalChunks,
        chunkReports,
        failedChunks,
        rawTotal,
        allJobs,
        strictTotal,
        savedTotal,
        partial: true,
      }),
    );

    if (offset + WARM_RADAR_CHUNK_SIZE < plannedCompanies.length && WARM_RADAR_CHUNK_DELAY_MS > 0) {
      await sleep(WARM_RADAR_CHUNK_DELAY_MS);
    }
  }

  const unique = dedupeJobs(allJobs);
  const strictUnique = strictCacheJobs(unique);
  const qualityRows = printSourceQualityReport(unique);
  const report = buildRadarWarmReport({
    allEligible,
    plannedCompanies,
    totalChunks,
    chunkReports,
    failedChunks,
    rawTotal,
    allJobs,
    strictTotal,
    savedTotal,
    sourceQuality: qualityRows,
    partial: false,
  });

  writeRadarWarmReport(report);
  console.log(
    `\nRadar cache warm complete: raw=${rawTotal}, unique=${unique.length}, ` +
      `sendable=${strictUnique.length}, sendableAcrossChunks=${strictTotal}, saved=${savedTotal}, ` +
      `chunks=${chunkReports.length}, failed=${failedChunks}`,
  );

  return report;
}

async function main() {
  console.log(`Fetching ${WARM_INPUT} sources...`);
  let jobs;
  if (WARM_INPUT === "radar") {
    await warmRadarInChunks();
    return;
  } else if (WARM_INPUT === "himalayas-india") {
    jobs = await fetchHimalayasIndia(INDIA_SOURCE_AUDIT_QUERIES);
  } else if (WARM_INPUT === "india-web") {
    const webQueries = INDIA_SOURCE_AUDIT_QUERIES.slice(
      0,
      Math.max(1, WARM_INDIA_WEB_QUERY_LIMIT),
    );
    const results = await Promise.all([
      fetchRemotiveIndia(webQueries),
      fetchTheMuseIndia(webQueries),
      fetchAdzunaIndia(webQueries),
    ]);
    jobs = results.flat();
  } else if (WARM_INPUT === "verified-growth") {
    jobs = await fetchVerifiedIndiaGrowthJobs(INDIA_SEED_USERS);
  } else {
    const includeVerifiedGrowth = process.env.WARM_INCLUDE_VERIFIED_GROWTH !== "0";
    const results = await Promise.all([
      fetchIndiaFirstJobs(INDIA_SEED_USERS),
      includeVerifiedGrowth
        ? fetchVerifiedIndiaGrowthJobs(INDIA_SEED_USERS)
        : Promise.resolve([]),
    ]);
    jobs = results.flat();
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

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
