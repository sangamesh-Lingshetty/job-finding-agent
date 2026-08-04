require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  compareDecisionQueueItems,
  dedupeJobs,
  getApplyWindow,
  getDecisionLocationPriority,
  getDecisionRoleMatch,
  getEarlyCareerFit,
  getExperienceFit,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  hasDecisionQueueEarlyCareerProof,
  hasVerifiedWebRemoteLocationLabel,
  isApplyTodayFreshnessEligible,
  isDirectAtsJob,
  isFreshActiveJob,
  isPreviewActiveJob,
  isPreviewExploreOlderFreshnessEligible,
  isPreviewGoodBackupFreshnessEligible,
  isVerifiedJuniorBackupFreshnessEligible,
  isVerifiedLocationEligibleForUser,
  isVerifiedWebSourceJob,
  scoreOpportunityForUser,
  takeDecisionQueueItems,
} = require("../frontend/lib/jobEngine");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const PAGE_SIZE = Number(process.env.RELEASE_AUDIT_PAGE_SIZE || 500);
const CACHE_SCAN_LIMIT = Number(process.env.RELEASE_AUDIT_CACHE_SCAN_LIMIT || 2000);
const CACHE_WINDOW_DAYS = Number(
  process.env.RELEASE_AUDIT_CACHE_WINDOW_DAYS || CONFIG.MAX_FIRST_SEEN_AGE_DAYS || 2,
);
const REQUEST_TIMEOUT_MS = Number(process.env.RELEASE_AUDIT_TIMEOUT_MS || 20000);
const VERBOSE = process.env.RELEASE_AUDIT_VERBOSE !== "0";
const OUTPUT_JSON =
  process.env.RELEASE_AUDIT_JSON ||
  path.join(process.cwd(), "reports", "role-release-readiness-latest.json");
const OUTPUT_MD =
  process.env.RELEASE_AUDIT_MD ||
  path.join(process.cwd(), "reports", "role-release-readiness-latest.md");

const EXPERIENCE_LANES = [
  { key: "junior_0_4", label: "0-4 years", value: "0-4 years" },
  { key: "senior_4_plus", label: "4+ years", value: "4+ years" },
];

const PREVIEW_OPTIONS = {
  applyTodayLimit: 5,
  goodBackupLimit: 10,
  exploreOlderLimit: 5,
  verifiedWebLimit: 10,
  maxPerCompany: 1,
  freshnessWindow: "preview",
};

const DAILY_TELEGRAM_OPTIONS = {
  applyTodayLimit: 5,
  goodBackupLimit: 10,
  maxPerCompany: 1,
};

const FIRST_RUN_TELEGRAM_OPTIONS = {
  applyTodayLimit: 5,
  goodBackupLimit: 5,
  maxPerCompany: 1,
};

const APPLY_TODAY_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "india_verified",
  "global_india_eligible",
  "no_restriction_remote",
]);

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function supabaseRequest(pathname, options = {}) {
  const controller = new AbortController();
  let timeout;

  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error(`Supabase request timed out after ${REQUEST_TIMEOUT_MS}ms.`));
      }, REQUEST_TIMEOUT_MS);
    });

    const requestPromise = fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
        ...options,
        signal: controller.signal,
        headers: {
          ...headers(),
          ...(options.headers || {}),
        },
      }).then(async (response) => {
        const text = await response.text();
        return { response, text };
      });
    const { response, text } = await Promise.race([requestPromise, timeoutPromise]);
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      throw new Error(data?.message || `Supabase request failed: ${pathname}`);
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadCacheJobs() {
  const cutoff = new Date(Date.now() - CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const select = [
    "id",
    "title",
    "company",
    "location",
    "salary",
    "url",
    "source",
    "description",
    "posted",
    "cached_at",
    "first_seen",
    "last_seen",
    "status",
    "role",
    "level",
    "skills",
    "remote_scope",
    "confidence",
    "classification_version",
  ].join(",");
  const pathname =
    `job_cache?last_seen=gte.${encodeURIComponent(cutoff)}` +
    `&select=${select}&order=first_seen.desc`;
  const rows = [];

  for (let start = 0; start < CACHE_SCAN_LIMIT; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, CACHE_SCAN_LIMIT) - 1;
    const page = await supabaseRequest(pathname, { headers: { Range: `${start}-${end}` } });
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (VERBOSE) {
      console.log(`[cache] loaded ${rows.length} recent rows`);
    }
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

function readRoleOptions() {
  const roleOptionsPath = path.join(process.cwd(), "frontend", "lib", "roleOptions.js");
  const text = fs.readFileSync(roleOptionsPath, "utf8");
  const arrayMatch = text.match(/ROLE_OPTIONS\s*=\s*\[([\s\S]*?)\]/);
  if (!arrayMatch) throw new Error("Could not parse ROLE_OPTIONS.");

  return [...arrayMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function keywordsForRole(role) {
  const hints = CONFIG.ROLE_STACK_HINTS?.[role] || [];
  if (hints.length) return hints.join(", ");
  return role;
}

function makeUser(role, lane) {
  return {
    id: `release-audit-${role}-${lane.key}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    job_role: role,
    keywords: keywordsForRole(role),
    location: "India / Remote",
    experience_level: lane.value,
  };
}

function compactJob(item, lane = "") {
  const job = item.job || item;
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, { location: "India / Remote" });
  const directAts = isDirectAtsJob(job);
  return {
    lane,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    sourceKind: directAts
      ? "Direct ATS"
      : isVerifiedWebSourceJob(job)
        ? "Verified Source"
        : "Other",
    posted: job.posted || "",
    ageDays: freshness.posted_age_days,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    workMode: workModeFromLocationStatus(location.status),
    score: item.score || 0,
    applyWindowScore: item.applyWindow?.score || 0,
    roleMatch: item.roleMatch || "",
    url: job.url,
  };
}

function workModeFromLocationStatus(status = "") {
  if (
    [
      "india_remote_verified",
      "india_verified",
      "global_india_eligible",
      "no_restriction_remote",
    ].includes(status)
  ) {
    return "remote";
  }
  if (status === "india_hybrid_verified") return "hybrid";
  if (status === "india_onsite_verified") return "onsite";
  return "unknown";
}

function emptyWorkModeCounts() {
  return { remote: 0, hybrid: 0, onsite: 0, unknown: 0 };
}

function countWorkModes(jobs = []) {
  return jobs.reduce((counts, job) => {
    const key = job.workMode || "unknown";
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, emptyWorkModeCounts());
}

function countSourceKinds(jobs = []) {
  return jobs.reduce(
    (counts, job) => {
      const key = job.sourceKind || "Other";
      counts[key] = (counts[key] || 0) + 1;
      return counts;
    },
    { "Direct ATS": 0, "Verified Source": 0, Other: 0 },
  );
}

function countPreviewFreshness(jobs = []) {
  return jobs.reduce(
    (counts, job) => {
      if (Number.isFinite(job.ageDays) && job.ageDays <= 7) counts.fresh7 += 1;
      else if (Number.isFinite(job.ageDays) && job.ageDays <= 14) counts.older8to14 += 1;
      else counts.unknownOrOlder += 1;
      return counts;
    },
    { fresh7: 0, older8to14: 0, unknownOrOlder: 0 },
  );
}

function formatWorkModes(counts = {}) {
  return `R${counts.remote || 0}/H${counts.hybrid || 0}/O${counts.onsite || 0}`;
}

function formatSourceKinds(counts = {}) {
  return `ATS ${counts["Direct ATS"] || 0}, Verified ${counts["Verified Source"] || 0}`;
}

function buildFastDecisionQueue(jobs, user, options = {}) {
  const applyTodayLimit = Math.max(0, Number(options.applyTodayLimit ?? 5));
  const goodBackupLimit = Math.max(0, Number(options.goodBackupLimit ?? 5));
  const exploreOlderLimit = Math.max(0, Number(options.exploreOlderLimit ?? 0));
  const verifiedWebLimit = Math.max(0, Number(options.verifiedWebLimit ?? 0));
  const maxPerCompany = Math.max(1, Number(options.maxPerCompany ?? 2));
  const freshnessWindow = options.freshnessWindow === "preview" ? "preview" : "delivery";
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
  const candidates = [];

  for (const job of jobs) {
    const activeForWindow =
      freshnessWindow === "preview" ? isPreviewActiveJob(job) : isFreshActiveJob(job);

    if (!activeForWindow) {
      breakdown.freshness += 1;
      breakdown.stale += 1;
      continue;
    }

    const locationFit = getLocationFit(job, user);
    if (["india_remote_verified", "india_verified"].includes(locationFit.status)) {
      breakdown.indiaVerified += 1;
    }
    if (locationFit.status === "no_restriction_remote") {
      breakdown.noRestrictionRemote += 1;
    }
    if (locationFit.status === "global_india_eligible") {
      breakdown.globalIndiaEligible += 1;
    }
    if (locationFit.status === "india_hybrid_verified") {
      breakdown.indiaHybrid += 1;
    }
    if (locationFit.status === "india_onsite_verified") {
      breakdown.indiaOnsite += 1;
    }

    if (!isVerifiedLocationEligibleForUser(job, user)) {
      breakdown.location += 1;
      continue;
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

    const freshness = getFreshnessInfo(job);
    const experienceFit = getExperienceFit(job, user);
    const earlyCareerFit = getEarlyCareerFit(job, user);
    const roleMatch = getDecisionRoleMatch(job, user);
    const directAts = isDirectAtsJob(job);
    const applyWindow = getApplyWindow(job, user, score, { skipFresh: true });

    candidates.push({
      job,
      score,
      details: [],
      freshness,
      locationFit,
      locationPriority: getDecisionLocationPriority(locationFit.status),
      experienceFit,
      earlyCareerFit,
      earlyCareerPriority: earlyCareerFit.matched ? earlyCareerFit.score : 0,
      roleMatch,
      directAts,
      applyWindow,
    });
  }

  const orderedCandidates = candidates.sort(compareDecisionQueueItems);
  const applyTodayCandidates = orderedCandidates.filter(
    (item) =>
      item.score >= 80 &&
      item.directAts &&
      item.roleMatch === "exact" &&
      hasDecisionQueueEarlyCareerProof(item, user) &&
      APPLY_TODAY_LOCATION_STATUSES.has(item.locationFit.status) &&
      ["experience_verified", "open_level"].includes(item.experienceFit.status) &&
      isApplyTodayFreshnessEligible(item.job) &&
      item.applyWindow.score >= 80,
  );
  const applyTodayResult = takeDecisionQueueItems(
    applyTodayCandidates,
    applyTodayLimit,
    maxPerCompany,
  );
  const applyTodayIds = new Set(applyTodayResult.selected.map((item) => item.job.id));
  const backupCandidates = orderedCandidates.filter(
    (item) =>
      item.directAts &&
      !applyTodayIds.has(item.job.id) &&
      hasDecisionQueueEarlyCareerProof(item, user) &&
      (freshnessWindow !== "preview" || isPreviewGoodBackupFreshnessEligible(item.job)),
  );
  const goodBackupResult = takeDecisionQueueItems(
    backupCandidates,
    goodBackupLimit,
    maxPerCompany,
    applyTodayResult.companyCounts,
  );
  const primaryPreviewIds = new Set([
    ...applyTodayResult.selected.map((item) => item.job.id),
    ...goodBackupResult.selected.map((item) => item.job.id),
  ]);
  const exploreOlderCandidates =
    freshnessWindow === "preview"
      ? orderedCandidates.filter(
          (item) =>
            item.directAts &&
            !primaryPreviewIds.has(item.job.id) &&
            hasDecisionQueueEarlyCareerProof(item, user) &&
            item.score >= CONFIG.MIN_SCORE &&
            item.applyWindow.score >= 55 &&
            isPreviewExploreOlderFreshnessEligible(item.job),
        )
      : [];
  const exploreOlderResult = takeDecisionQueueItems(
    exploreOlderCandidates,
    exploreOlderLimit,
    maxPerCompany,
    goodBackupResult.companyCounts,
  );
  const queueIds = new Set([
    ...primaryPreviewIds,
    ...exploreOlderResult.selected.map((item) => item.job.id),
  ]);
  const verifiedWebLocationStatuses = new Set(["india_remote_verified", "india_verified"]);
  const verifiedWebCandidates =
    freshnessWindow === "preview"
      ? orderedCandidates.filter(
          (item) =>
            !item.directAts &&
            isVerifiedWebSourceJob(item.job) &&
            !queueIds.has(item.job.id) &&
            hasDecisionQueueEarlyCareerProof(item, user) &&
            item.roleMatch !== "other" &&
            isVerifiedJuniorBackupFreshnessEligible(item.job) &&
            hasVerifiedWebRemoteLocationLabel(item.job) &&
            verifiedWebLocationStatuses.has(item.locationFit.status) &&
            item.score >= 80,
        )
      : [];
  const verifiedWebResult = takeDecisionQueueItems(
    verifiedWebCandidates,
    verifiedWebLimit,
    maxPerCompany,
    exploreOlderResult.companyCounts,
  );

  return {
    totalScanned: jobs.length,
    totalQualified: orderedCandidates.length,
    totalRejected: Math.max(0, jobs.length - orderedCandidates.length),
    breakdown,
    applyToday: applyTodayResult.selected,
    goodBackup: goodBackupResult.selected,
    exploreOlder: exploreOlderResult.selected,
    verifiedWeb: verifiedWebResult.selected,
  };
}

function visiblePreviewItems(queue) {
  const applyToday = queue.applyToday || [];
  const goodBackup = (queue.goodBackup || []).slice(0, Math.max(0, 10 - applyToday.length));
  const exploreOlder = (queue.exploreOlder || []).slice(
    0,
    Math.max(0, 10 - applyToday.length - goodBackup.length),
  );
  const verifiedWeb = (queue.verifiedWeb || []).slice(
    0,
    Math.max(0, 10 - applyToday.length - goodBackup.length - exploreOlder.length),
  );
  return [
    ...applyToday.map((item) => compactJob(item, "Apply Today")),
    ...goodBackup.map((item) => compactJob(item, "Good Backup")),
    ...exploreOlder.map((item) => compactJob(item, "Explore Older")),
    ...verifiedWeb.map((item) => compactJob(item, "Verified Web")),
  ];
}

function telegramItems(queue, limit) {
  return [...(queue.applyToday || []), ...(queue.goodBackup || [])]
    .slice(0, limit)
    .map((item) => compactJob(item, "Telegram"));
}

function laneRecommendation(visiblePreview, dailyTelegram) {
  if (visiblePreview >= 10 && dailyTelegram >= 10) return "strong";
  if (visiblePreview >= 6 && dailyTelegram >= 6) return "usable";
  if (visiblePreview >= 3 || dailyTelegram >= 3) return "thin";
  return "hide_for_now";
}

function roleRecommendation(junior, senior) {
  if (junior.recommendation === "strong") return "keep_public_for_0_4";
  if (junior.recommendation === "usable") return "keep_public_but_do_not_claim_10_daily";
  if (junior.recommendation === "thin" && senior.recommendation !== "hide_for_now") {
    return "hide_for_junior_or_label_as_senior_stronger";
  }
  if (senior.recommendation === "strong" || senior.recommendation === "usable") {
    return "keep_only_if_positioned_for_senior";
  }
  return "remove_from_public_dropdown_for_now";
}

function auditLane(jobs, role, lane) {
  const user = makeUser(role, lane);
  const previewQueue = buildFastDecisionQueue(jobs, user, PREVIEW_OPTIONS);
  const dailyQueue = buildFastDecisionQueue(jobs, user, DAILY_TELEGRAM_OPTIONS);
  const previewJobs = visiblePreviewItems(previewQueue);
  const dailyTelegramJobs = telegramItems(dailyQueue, 10);
  const firstRunTelegramJobs = telegramItems(dailyQueue, 5);

  const recommendation = laneRecommendation(previewJobs.length, dailyTelegramJobs.length);

  return {
    experience: lane.label,
    totalQualifiedPreview: previewQueue.totalQualified,
    totalQualifiedDailyTelegram: dailyQueue.totalQualified,
    previewVisible: previewJobs.length,
    previewApplyToday: previewQueue.applyToday.length,
    previewGoodBackup: Math.min(
      previewQueue.goodBackup.length,
      Math.max(0, 10 - previewQueue.applyToday.length),
    ),
    previewExploreOlder: previewJobs.filter((job) => job.lane === "Explore Older").length,
    previewVerifiedWeb: previewJobs.filter((job) => job.lane === "Verified Web").length,
    dailyTelegramVisible: dailyTelegramJobs.length,
    firstRunTelegramVisible: firstRunTelegramJobs.length,
    previewWorkModes: countWorkModes(previewJobs),
    dailyTelegramWorkModes: countWorkModes(dailyTelegramJobs),
    previewSourceKinds: countSourceKinds(previewJobs),
    dailyTelegramSourceKinds: countSourceKinds(dailyTelegramJobs),
    previewFreshness: countPreviewFreshness(previewJobs),
    recommendation,
    breakdown: previewQueue.breakdown,
    previewSamples: previewJobs.slice(0, 5),
    telegramSamples: dailyTelegramJobs.slice(0, 5),
  };
}

function auditRole(jobs, role) {
  const lanes = Object.fromEntries(
    EXPERIENCE_LANES.map((lane) => [lane.key, auditLane(jobs, role, lane)]),
  );

  return {
    role,
    recommendation: roleRecommendation(lanes.junior_0_4, lanes.senior_4_plus),
    junior: lanes.junior_0_4,
    senior: lanes.senior_4_plus,
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Role Release Readiness Audit",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Scope",
    "",
    `- Cache rows scanned: ${report.cacheRows}`,
    `- Cache last_seen window: ${report.config.cacheWindowDays} days`,
    "- Preview cap measured: 10 jobs",
    "- Daily Telegram cap measured: 10 jobs",
    "- First Telegram signup cap measured: 5 jobs",
    "- Work mode priority remains: remote -> hybrid -> onsite",
    "- Experience lanes are measured separately: junior jobs do not fill senior, senior jobs do not fill junior",
    "",
    "## Release Table",
    "",
    "| Role | 0-4 Preview | 0-4 Daily TG | 0-4 Modes | 4+ Preview | 4+ Daily TG | 4+ Modes | Decision |",
    "| --- | ---: | ---: | --- | ---: | ---: | --- | --- |",
  ];

  for (const row of report.roles) {
    lines.push(
      `| ${row.role} | ${row.junior.previewVisible} | ${row.junior.dailyTelegramVisible} | ${formatWorkModes(row.junior.dailyTelegramWorkModes)} | ${row.senior.previewVisible} | ${row.senior.dailyTelegramVisible} | ${formatWorkModes(row.senior.dailyTelegramWorkModes)} | ${row.recommendation} |`,
    );
  }

  lines.push("", "## Source Mix By Lane", "");
  lines.push("| Role | 0-4 Preview Sources | 0-4 TG Sources | 4+ Preview Sources | 4+ TG Sources |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const row of report.roles) {
    lines.push(
      `| ${row.role} | ${formatSourceKinds(row.junior.previewSourceKinds)} | ${formatSourceKinds(row.junior.dailyTelegramSourceKinds)} | ${formatSourceKinds(row.senior.previewSourceKinds)} | ${formatSourceKinds(row.senior.dailyTelegramSourceKinds)} |`,
    );
  }

  lines.push("", "## Preview Freshness", "");
  lines.push("| Role | 0-4 7d | 0-4 8-14d | 4+ 7d | 4+ 8-14d |");
  lines.push("| --- | ---: | ---: | ---: | ---: |");
  for (const row of report.roles) {
    lines.push(
      `| ${row.role} | ${row.junior.previewFreshness.fresh7} | ${row.junior.previewFreshness.older8to14} | ${row.senior.previewFreshness.fresh7} | ${row.senior.previewFreshness.older8to14} |`,
    );
  }

  lines.push("", "## Keep For 0-4 Now", "");
  const keepJunior = report.roles.filter((row) =>
    ["keep_public_for_0_4", "keep_public_but_do_not_claim_10_daily"].includes(row.recommendation),
  );
  if (!keepJunior.length) lines.push("_No 0-4 role has enough supply for public confidence._");
  for (const row of keepJunior) {
    lines.push(
      `- ${row.role}: preview=${row.junior.previewVisible}, dailyTelegram=${row.junior.dailyTelegramVisible}, firstRun=${row.junior.firstRunTelegramVisible}`,
    );
  }

  lines.push("", "## Hide Or Reposition", "");
  const weak = report.roles.filter((row) => !keepJunior.includes(row));
  if (!weak.length) lines.push("_No weak dropdown roles found._");
  for (const row of weak) {
    lines.push(
      `- ${row.role}: 0-4 preview=${row.junior.previewVisible}, 0-4 dailyTelegram=${row.junior.dailyTelegramVisible}, seniorPreview=${row.senior.previewVisible}, decision=${row.recommendation}`,
    );
  }

  lines.push("", "## Top 0-4 Samples", "");
  for (const row of report.roles.filter((item) => item.junior.previewVisible > 0).slice(0, 8)) {
    const sample = row.junior.previewSamples[0];
    lines.push(
      `- ${row.role}: ${sample?.title || "sample unavailable"} | ${sample?.company || ""} | ${sample?.location || ""}`,
    );
  }

  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function main() {
  const jobs = await loadCacheJobs();
  const roles = readRoleOptions();
  const auditedRoles = [];

  for (const [index, role] of roles.entries()) {
    if (VERBOSE) {
      console.log(`[audit] ${index + 1}/${roles.length}: ${role}`);
    }
    auditedRoles.push(auditRole(jobs, role));
  }

  const report = {
    generatedAt: new Date().toISOString(),
    config: {
      cacheWindowDays: CACHE_WINDOW_DAYS,
      cacheScanLimit: CACHE_SCAN_LIMIT,
      previewOptions: PREVIEW_OPTIONS,
      dailyTelegramOptions: DAILY_TELEGRAM_OPTIONS,
      firstRunTelegramOptions: FIRST_RUN_TELEGRAM_OPTIONS,
    },
    cacheRows: jobs.length,
    roles: auditedRoles,
  };

  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Role Release Readiness Audit");
  console.log(`Cache rows scanned: ${report.cacheRows}`);
  console.table(
    report.roles.map((row) => ({
      role: row.role,
      juniorPreview: row.junior.previewVisible,
      juniorDailyTelegram: row.junior.dailyTelegramVisible,
      seniorPreview: row.senior.previewVisible,
      seniorDailyTelegram: row.senior.dailyTelegramVisible,
      decision: row.recommendation,
    })),
  );
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
