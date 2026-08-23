require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  classifyJob,
  dedupeJobs,
  getDecisionRoleMatch,
  getEarlyCareerFit,
  getExperienceFit,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  getUserExperienceLevel,
  hasDecisionQueueEarlyCareerProof,
  hasVerifiedWebRemoteLocationLabel,
  isDirectAtsJob,
  isFreshActiveJob,
  isIndiaBasedUser,
  isPreviewActiveJob,
  isPreviewGoodBackupFreshnessEligible,
  isStrictIndiaCacheJob,
  isVerifiedWebSourceJob,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.DELIVERY_GATE_AUDIT_JSON ||
  path.join(REPORTS_DIR, "delivery-gate-audit-latest.json");
const OUTPUT_MD =
  process.env.DELIVERY_GATE_AUDIT_MD ||
  path.join(REPORTS_DIR, "delivery-gate-audit-latest.md");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const CACHE_WINDOW_DAYS = Number(process.env.DELIVERY_GATE_CACHE_WINDOW_DAYS || 7);
const CACHE_SCAN_LIMIT = Number(process.env.DELIVERY_GATE_CACHE_SCAN_LIMIT || 5000);
const SENT_SCAN_LIMIT = Number(process.env.DELIVERY_GATE_SENT_SCAN_LIMIT || 20000);
const MAX_PER_COMPANY = Math.max(1, Number(process.env.DELIVERY_GATE_MAX_PER_COMPANY || 1));
const MAX_JOBS_PER_USER = Math.max(1, Number(process.env.DELIVERY_GATE_MAX_JOBS_PER_USER || 10));
const FETCH_TIMEOUT_MS = Math.max(1000, Number(process.env.DELIVERY_GATE_FETCH_TIMEOUT_MS || 15000));

function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(pathname, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let response;

  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...headers(options.prefer),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`${pathname}: timed out after ${FETCH_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${pathname}: ${response.status} ${text || response.statusText}`);
  }

  if (response.status === 204) return [];
  return response.json().catch(() => []);
}

async function supabasePagedRequest(pathname, maxRows, pageSize = 1000) {
  const rows = [];

  for (let start = 0; start < maxRows; start += pageSize) {
    const end = Math.min(start + pageSize, maxRows) - 1;
    const page = await supabaseRequest(pathname, {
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

function increment(target, key, amount = 1) {
  const normalized = key || "unknown";
  target[normalized] = (target[normalized] || 0) + amount;
}

function topCounts(counts, limit = 10) {
  return Object.entries(counts || {})
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function compactUser(user = {}) {
  return {
    id: user.id,
    email: user.email || "",
    role: user.job_role || "",
    experience: user.experience_level || "",
    normalizedExperience: getUserExperienceLevel(user),
    location: user.location || "",
    active: Boolean(user.active),
    telegram: Boolean(user.telegram_chat_id),
  };
}

function sampleJob(item) {
  const job = item.job || item;
  const freshness = getFreshnessInfo(job);
  const locationFit = getLocationFit(job, { location: "India / Remote" });
  const classification = classifyJob(job);

  return {
    id: job.id,
    title: job.title || "",
    company: job.company || "",
    location: job.location || "",
    source: job.source || "",
    role: job.role || classification.role || "",
    level: job.level || classification.level || "",
    score: item.score || 0,
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: locationFit.status,
    firstSeen: job.first_seen || "",
    posted: job.posted || "",
    url: job.url || "",
  };
}

function getSentSets(sentRows = []) {
  const byUser = new Map();

  for (const row of sentRows) {
    if (!row.user_id || !row.job_id) continue;
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, new Set());
    byUser.get(row.user_id).add(row.job_id);
  }

  return byUser;
}

function mergeBreakdown(target, source = {}) {
  for (const [key, value] of Object.entries(source)) {
    target[key] = (target[key] || 0) + Number(value || 0);
  }
}

const APPLY_TODAY_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "india_verified",
  "global_india_eligible",
  "no_restriction_remote",
]);

const VERIFIED_WEB_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "india_verified",
  "global_india_eligible",
  "no_restriction_remote",
]);

function getCompanyCapKey(job = {}) {
  return String(job.company || job.url || job.id || "unknown").trim().toLowerCase();
}

function buildDeliveryCandidateItem(job, user, score) {
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  const earlyCareerFit = getEarlyCareerFit(job, user);
  const roleMatch = getDecisionRoleMatch(job, user);
  const directAts = isDirectAtsJob(job);

  const item = {
    job,
    score,
    freshness: getFreshnessInfo(job),
    locationFit,
    experienceFit,
    earlyCareerFit,
    roleMatch,
    directAts,
  };

  return item;
}

function classifyDeliveryLane(item, user) {
  const goodBackup =
    item.directAts &&
    hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
    item.roleMatch !== "other" &&
    isPreviewGoodBackupFreshnessEligible(item.job);

  if (goodBackup) return "goodBackup";

  const verifiedWeb =
    !item.directAts &&
    isVerifiedWebSourceJob(item.job) &&
    hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
    item.roleMatch !== "other" &&
    isPreviewGoodBackupFreshnessEligible(item.job) &&
    hasVerifiedWebRemoteLocationLabel(item.job) &&
    VERIFIED_WEB_LOCATION_STATUSES.has(item.locationFit.status) &&
    item.score >= 80;

  return verifiedWeb ? "verifiedWeb" : "";
}

function getRootCause(sendableNow, sendableBeforeSent, breakdown, user) {
  if (sendableNow > 0) return "sendable";
  if (sendableBeforeSent > 0 && (breakdown.alreadySent || 0) > 0) {
    return "already_sent_history";
  }

  const mainReject = Object.entries(breakdown || {})
    .filter(([key]) => !["stale", "alreadySent"].includes(key))
    .sort((left, right) => right[1] - left[1])[0];

  if (!user.telegram) return "missing_telegram";
  if (mainReject && mainReject[1] > 0) return mainReject[0];
  if ((breakdown.freshness || 0) > 0) return "freshness";
  return "no_candidates";
}

function analyzeCache(rows = []) {
  const summary = {
    loaded: rows.length,
    unique: dedupeJobs(rows).length,
    activeFreshDelivery: 0,
    activePreview: 0,
    strictIndia: 0,
    software04Qualified: 0,
    roleMix: {},
    sourceMix: {},
    freshnessMix: {},
    locationMix: {},
    samples: [],
  };
  const software04User = {
    id: "delivery-gate-software-0-4",
    job_role: "Software Engineer",
    keywords: [
      "software engineer",
      "backend",
      "frontend",
      "full stack",
      "java",
      "python",
      "javascript",
      "react",
      "node",
    ],
    location: "India / Remote",
    experience_level: "0-4 years",
  };

  for (const row of rows) {
    const classification = classifyJob(row);
    const freshness = getFreshnessInfo(row);
    const locationFit = getLocationFit(row, software04User);
    increment(summary.roleMix, row.role || classification.role || "unknown");
    increment(summary.sourceMix, row.source || "unknown");
    increment(summary.freshnessMix, freshness.bucket);
    increment(summary.locationMix, locationFit.status);
    if (isFreshActiveJob(row)) summary.activeFreshDelivery += 1;
    if (isPreviewActiveJob(row)) summary.activePreview += 1;
    if (isStrictIndiaCacheJob(row)) summary.strictIndia += 1;

    const rejection = getProfileRejectionReason(row, software04User, { skipFresh: true });
    const score = scoreOpportunityForUser(row, software04User, { skipFresh: true });
    if (!rejection && score >= 65) {
      summary.software04Qualified += 1;
      if (summary.samples.length < 10) {
        summary.samples.push(sampleJob({ job: row, score }));
      }
    }
  }

  summary.roleMix = topCounts(summary.roleMix);
  summary.sourceMix = topCounts(summary.sourceMix);
  summary.freshnessMix = topCounts(summary.freshnessMix);
  summary.locationMix = topCounts(summary.locationMix);
  return summary;
}

function analyzeUsers(users, jobs, sentRows) {
  const sentByUser = getSentSets(sentRows);
  const activeTelegramUsers = users.filter((user) => user.active && user.telegram_chat_id);
  const indiaUsers = activeTelegramUsers.filter(isIndiaBasedUser);
  const perUser = [];
  const totals = {
    activeTelegramUsers: activeTelegramUsers.length,
    indiaTelegramUsers: indiaUsers.length,
    usersWithSendableNow: 0,
    usersWithCandidatesBeforeSent: 0,
    usersBlockedOnlyBySentHistory: 0,
    totalSendableNow: 0,
    totalCandidatesBeforeSent: 0,
    totalAlreadySentRejected: 0,
    rootCauses: {},
    rejectionBreakdown: {},
  };

  for (let userIndex = 0; userIndex < indiaUsers.length; userIndex += 1) {
    const user = indiaUsers[userIndex];
    console.log(
      `Scoring user ${userIndex + 1}/${indiaUsers.length}: ${user.email || user.id} (${user.job_role || "unknown"})`,
    );
    const sentSet = sentByUser.get(user.id) || new Set();
    const breakdown = {
      freshness: 0,
      stale: 0,
      location: 0,
      blocked: 0,
      role: 0,
      level: 0,
      stack: 0,
      lowScore: 0,
      alreadySent: 0,
      indiaVerified: 0,
      noRestrictionRemote: 0,
      globalIndiaEligible: 0,
      indiaHybrid: 0,
      indiaOnsite: 0,
    };
    const beforeCompanyCounts = new Map();
    const nowCompanyCounts = new Map();
    const beforeSamples = [];
    const nowSamples = [];
    let qualifiedBeforeSent = 0;
    let qualifiedNow = 0;
    let candidatesBeforeSent = 0;
    let sendableNow = 0;
    let applyTodayNow = 0;
    let goodBackupNow = 0;
    let verifiedWebNow = 0;

    for (const job of jobs) {
      const locationFit = getLocationFit(job, user);
      if (["india_remote_verified", "india_verified"].includes(locationFit.status)) {
        breakdown.indiaVerified += 1;
      } else if (locationFit.status === "no_restriction_remote") {
        breakdown.noRestrictionRemote += 1;
      } else if (locationFit.status === "global_india_eligible") {
        breakdown.globalIndiaEligible += 1;
      } else if (locationFit.status === "india_hybrid_verified") {
        breakdown.indiaHybrid += 1;
      } else if (locationFit.status === "india_onsite_verified") {
        breakdown.indiaOnsite += 1;
      }

      const rejectionReason = getProfileRejectionReason(job, user, { skipFresh: true });
      if (rejectionReason) {
        breakdown[rejectionReason] = (breakdown[rejectionReason] || 0) + 1;
        continue;
      }

      const score = scoreOpportunityForUser(job, user, { skipFresh: true });
      if (score < 65) {
        breakdown.lowScore += 1;
        continue;
      }

      qualifiedBeforeSent += 1;
      const item = buildDeliveryCandidateItem(job, user, score);
      const lane = classifyDeliveryLane(item, user);

      if (lane) {
        const companyKey = getCompanyCapKey(job);
        const beforeCount = beforeCompanyCounts.get(companyKey) || 0;
        if (beforeCount < MAX_PER_COMPANY && candidatesBeforeSent < MAX_JOBS_PER_USER) {
          beforeCompanyCounts.set(companyKey, beforeCount + 1);
          candidatesBeforeSent += 1;
          if (beforeSamples.length < 5) beforeSamples.push(sampleJob(item));
        }
      }

      if (sentSet.has(job.id)) {
        breakdown.alreadySent += 1;
        continue;
      }

      qualifiedNow += 1;

      if (!lane) continue;
      const companyKey = getCompanyCapKey(job);
      const nowCount = nowCompanyCounts.get(companyKey) || 0;
      if (nowCount >= MAX_PER_COMPANY || sendableNow >= MAX_JOBS_PER_USER) continue;

      nowCompanyCounts.set(companyKey, nowCount + 1);
      sendableNow += 1;
      if (lane === "applyToday") applyTodayNow += 1;
      else if (lane === "goodBackup") goodBackupNow += 1;
      else if (lane === "verifiedWeb") verifiedWebNow += 1;
      if (nowSamples.length < 5) nowSamples.push(sampleJob(item));
    }

    const rootCause = getRootCause(
      sendableNow,
      candidatesBeforeSent,
      breakdown,
      compactUser(user),
    );

    if (sendableNow > 0) totals.usersWithSendableNow += 1;
    if (candidatesBeforeSent > 0) totals.usersWithCandidatesBeforeSent += 1;
    if (rootCause === "already_sent_history") totals.usersBlockedOnlyBySentHistory += 1;
    totals.totalSendableNow += sendableNow;
    totals.totalCandidatesBeforeSent += candidatesBeforeSent;
    totals.totalAlreadySentRejected += breakdown.alreadySent || 0;
    increment(totals.rootCauses, rootCause);
    mergeBreakdown(totals.rejectionBreakdown, breakdown);

    perUser.push({
      user: compactUser(user),
      sentHistoryCount: sentSet.size,
      rootCause,
      scanned: jobs.length,
      qualifiedBeforeSent,
      candidatesBeforeSent,
      qualifiedNow,
      sendableNow,
      applyTodayNow,
      goodBackupNow,
      verifiedWebNow,
      alreadySentRejected: breakdown.alreadySent || 0,
      rejectionBreakdown: breakdown,
      sendableSamples: nowSamples,
      blockedBySentSamples:
        rootCause === "already_sent_history"
          ? beforeSamples
          : [],
    });
  }

  totals.rootCauses = topCounts(totals.rootCauses);
  totals.rejectionBreakdown = topCounts(totals.rejectionBreakdown, 20);
  perUser.sort(
    (left, right) =>
      right.sendableNow - left.sendableNow ||
      right.candidatesBeforeSent - left.candidatesBeforeSent ||
      right.alreadySentRejected - left.alreadySentRejected,
  );

  return { totals, perUser };
}

function buildMarkdown(report) {
  const lines = [];
  lines.push("# Delivery Gate Audit");
  lines.push("");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push("## Rule");
  lines.push("");
  lines.push(
    "No-send fast audit of the core Telegram delivery gate: active user, India profile, fresh active cache, verified location, role, experience, score, per-company cap, and already-sent exclusion. It is for root-cause diagnosis and does not send Telegram.",
  );
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Cache rows loaded: ${report.cache.loaded}`);
  lines.push(`- Cache active for Telegram freshness: ${report.cache.activeFreshDelivery}`);
  lines.push(`- Strict India cache rows: ${report.cache.strictIndia}`);
  lines.push(`- Software 0-4 qualified before per-user sent history: ${report.cache.software04Qualified}`);
  lines.push(`- Active Telegram users: ${report.delivery.activeTelegramUsers}`);
  lines.push(`- India Telegram users: ${report.delivery.indiaTelegramUsers}`);
  lines.push(`- Users with candidates before sent-history gate: ${report.delivery.usersWithCandidatesBeforeSent}`);
  lines.push(`- Users with sendable jobs now: ${report.delivery.usersWithSendableNow}`);
  lines.push(`- Total candidates before sent-history gate: ${report.delivery.totalCandidatesBeforeSent}`);
  lines.push(`- Total sendable jobs now: ${report.delivery.totalSendableNow}`);
  lines.push(`- Users blocked only by sent history: ${report.delivery.usersBlockedOnlyBySentHistory}`);
  lines.push(`- Already-sent rejects: ${report.delivery.totalAlreadySentRejected}`);
  lines.push("");
  lines.push("## Root Causes");
  lines.push("");
  for (const item of report.delivery.rootCauses) {
    lines.push(`- ${item.name}: ${item.count}`);
  }
  lines.push("");
  lines.push("## Rejection Breakdown");
  lines.push("");
  for (const item of report.delivery.rejectionBreakdown) {
    lines.push(`- ${item.name}: ${item.count}`);
  }
  lines.push("");
  lines.push("## Cache Mix");
  lines.push("");
  lines.push(`- Roles: ${report.cache.roleMix.map((item) => `${item.name} ${item.count}`).join(", ")}`);
  lines.push(`- Sources: ${report.cache.sourceMix.map((item) => `${item.name} ${item.count}`).join(", ")}`);
  lines.push(
    `- Freshness: ${report.cache.freshnessMix.map((item) => `${item.name} ${item.count}`).join(", ")}`,
  );
  lines.push(
    `- Locations: ${report.cache.locationMix.map((item) => `${item.name} ${item.count}`).join(", ")}`,
  );
  lines.push("");
  lines.push("## Users With Zero Now");
  lines.push("");
  for (const row of report.users.filter((user) => user.sendableNow === 0).slice(0, 20)) {
    lines.push(
      `- ${row.user.email || row.user.id}: ${row.user.role}, ${row.user.experience}, root=${row.rootCause}, beforeSent=${row.candidatesBeforeSent}, alreadySent=${row.alreadySentRejected}, roleReject=${row.rejectionBreakdown.role || 0}, levelReject=${row.rejectionBreakdown.level || 0}, lowScore=${row.rejectionBreakdown.lowScore || 0}`,
    );
  }
  lines.push("");
  lines.push("## Sendable Samples");
  lines.push("");
  for (const row of report.users.filter((user) => user.sendableNow > 0).slice(0, 10)) {
    const samples = row.sendableSamples
      .map((job) => `${job.company} - ${job.title}`)
      .join("; ");
    lines.push(`- ${row.user.email || row.user.id}: ${row.sendableNow} now - ${samples}`);
  }
  lines.push("");
  lines.push("## Next Move");
  lines.push("");
  lines.push(
    "- If candidatesBeforeSent is high but sendableNow is zero, the blocker is sent history, not supply.",
  );
  lines.push(
    "- If role/level rejects dominate, the cache is broad/noisy and must be narrowed before writing to job_cache.",
  );
  lines.push(
    "- If freshness dominates, the crawler is not finding newly changed official surfaces fast enough.",
  );
  return `${lines.join("\n")}\n`;
}

async function main() {
  requireConfig();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const activeCutoff = new Date(Date.now() - CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const users = await supabaseRequest(
    "users?select=id,name,email,telegram_chat_id,job_role,experience_level,keywords,location,active,created_at&order=created_at.desc",
  );
  const activeTelegramUserIds = users
    .filter((user) => user.active && user.telegram_chat_id && user.id)
    .map((user) => String(user.id));
  console.log(`Loaded users: ${users.length}; active Telegram: ${activeTelegramUserIds.length}`);

  const jobs = await supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    CACHE_SCAN_LIMIT,
  );
  console.log(`Loaded cache rows: ${jobs.length}`);

  const sentRows = activeTelegramUserIds.length
    ? await supabasePagedRequest(
        `sent_jobs?user_id=in.(${activeTelegramUserIds.join(
          ",",
        )})&select=user_id,job_id,status,sent_at&order=sent_at.desc`,
        SENT_SCAN_LIMIT,
      )
    : [];
  console.log(`Loaded sent history rows for active Telegram users: ${sentRows.length}`);

  const uniqueJobs = dedupeJobs(jobs);
  const deliveryCandidateJobs = uniqueJobs.filter(
    (job) => isPreviewActiveJob(job) && isStrictIndiaCacheJob(job),
  );
  console.log(
    `Analyzing ${deliveryCandidateJobs.length} delivery-candidate jobs from ${uniqueJobs.length} unique cache jobs...`,
  );
  const userAnalysis = analyzeUsers(users, deliveryCandidateJobs, sentRows);
  const report = {
    generatedAt: new Date().toISOString(),
    mode: "no_send_delivery_gate_audit",
    cacheWindowDays: CACHE_WINDOW_DAYS,
    cacheScanLimit: CACHE_SCAN_LIMIT,
    sentScanLimit: SENT_SCAN_LIMIT,
    cache: {
      ...analyzeCache(uniqueJobs),
      deliveryCandidateRows: deliveryCandidateJobs.length,
    },
    delivery: userAnalysis.totals,
    users: userAnalysis.perUser,
  };

  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(
    `Delivery gate audit: usersWithSendable=${report.delivery.usersWithSendableNow}/${report.delivery.indiaTelegramUsers}, sendable=${report.delivery.totalSendableNow}, beforeSent=${report.delivery.totalCandidatesBeforeSent}, alreadySentRejects=${report.delivery.totalAlreadySentRejected}`,
  );
  console.log(`Reports: ${OUTPUT_MD} and ${OUTPUT_JSON}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
