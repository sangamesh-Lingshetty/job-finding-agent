require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { readJson, safeText, writeJson } = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const PLAN_JSON =
  process.env.QUALITY_PRODUCER_PLAN_JSON ||
  path.join(REPORTS_DIR, "quality-producer-expansion-plan-latest.json");
const OUTPUT_JSON =
  process.env.QUALITY_PRODUCER_SAFE_GROWTH_JSON ||
  path.join(REPORTS_DIR, "quality-producer-safe-growth-latest.json");
const OUTPUT_MD =
  process.env.QUALITY_PRODUCER_SAFE_GROWTH_MD ||
  path.join(REPORTS_DIR, "quality-producer-safe-growth-latest.md");
const DIFF_JSON =
  process.env.QUALITY_PRODUCER_DIFF_JSON ||
  path.join(REPORTS_DIR, "quality-producer-diff-latest.json");
const DIFF_MD =
  process.env.QUALITY_PRODUCER_DIFF_MD ||
  path.join(REPORTS_DIR, "quality-producer-diff-latest.md");
const VERIFY_JSON =
  process.env.QUALITY_PRODUCER_VERIFY_JSON ||
  path.join(REPORTS_DIR, "quality-producer-verification-batch-latest.json");
const VERIFY_MD =
  process.env.QUALITY_PRODUCER_VERIFY_MD ||
  path.join(REPORTS_DIR, "quality-producer-verification-batch-latest.md");
const VERIFY_DIFF_JSON =
  process.env.QUALITY_PRODUCER_VERIFY_DIFF_JSON ||
  path.join(REPORTS_DIR, "quality-producer-verification-diff-latest.json");
const VERIFY_DIFF_MD =
  process.env.QUALITY_PRODUCER_VERIFY_DIFF_MD ||
  path.join(REPORTS_DIR, "quality-producer-verification-diff-latest.md");
const PROOF_JSON =
  process.env.QUALITY_PRODUCER_PROOF_JSON ||
  path.join(REPORTS_DIR, "quality-producer-proof-latest.json");
const PROOF_MD =
  process.env.QUALITY_PRODUCER_PROOF_MD ||
  path.join(REPORTS_DIR, "quality-producer-proof-latest.md");
const PROOF_HISTORY_JSON =
  process.env.QUALITY_PRODUCER_PROOF_HISTORY_JSON ||
  path.join(REPORTS_DIR, "quality-producer-proof-history-latest.json");

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function boolEnv(name, fallback = true) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function boolValue(value, fallback = false) {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function shouldRunDiscovery(argv = process.argv.slice(2), env = process.env) {
  const args = new Set(argv.map((arg) => safeText(arg, 80).toLowerCase()));
  return Boolean(
    args.has("--discover") ||
      args.has("discover") ||
      boolValue(env.QUALITY_PRODUCER_RUN_DISCOVERY, false),
  );
}

function shouldSummarizeOnly(argv = process.argv.slice(2), env = process.env) {
  const args = new Set(argv.map((arg) => safeText(arg, 80).toLowerCase()));
  return Boolean(
    args.has("--summarize-only") ||
      args.has("summarize-only") ||
      boolValue(env.QUALITY_PRODUCER_SUMMARIZE_ONLY, false),
  );
}

function rel(filePath) {
  return path.relative(process.cwd(), filePath);
}

function runNodeScript(name, scriptPath, env = {}) {
  const startedAt = new Date();
  const timeoutMs = Math.max(30_000, numberEnv("QUALITY_PRODUCER_STAGE_TIMEOUT_MS", 12 * 60 * 1000));
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...env,
    },
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    timeout: timeoutMs,
    windowsHide: true,
  });
  const finishedAt = new Date();
  const timedOut = result.error?.code === "ETIMEDOUT";
  const exitCode = timedOut ? 124 : (result.status ?? 0);

  return {
    name,
    command: `${process.execPath} ${scriptPath}`,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    timeoutMs,
    timedOut,
    exitCode,
    signal: result.signal || "",
    ok: exitCode === 0,
    error: safeText(result.error?.message || "", 1000),
    stdout: safeText(result.stdout || "", 5000),
    stderr: safeText(result.stderr || "", 5000),
  };
}

function parseCsv(value = "") {
  return String(value || "")
    .split(",")
    .map((item) => safeText(item, 260))
    .filter(Boolean);
}

function limitedCsv(value = "", limit = 20) {
  return parseCsv(value).slice(0, Math.max(0, limit)).join(",");
}

function crawlTargetsFromPlan(plan = {}, limit = 30) {
  const rankedTargets = Array.isArray(plan.crawlTargets)
    ? plan.crawlTargets
        .map((target) => safeText(target.surfaceId, 260))
        .filter(Boolean)
    : [];
  const fallbackTargets = parseCsv(plan.targetEnv?.strictCrawlTargets);
  return [...new Set([...rankedTargets, ...fallbackTargets])]
    .slice(0, Math.max(0, limit))
    .join(",");
}

function buildDiffEnv(plan = {}) {
  const limit = numberEnv("QUALITY_PRODUCER_CRAWL_LIMIT", 30);
  const targets = crawlTargetsFromPlan(plan, limit);
  const missionWindowHours = String(numberEnv("QUALITY_PRODUCER_MISSION_SOURCE_POSTED_WINDOW_HOURS", 48));

  return {
    targets,
    env: {
      SUPPLY_DIFF_TARGETS: targets,
      SUPPLY_DIFF_SURFACE_LIMIT: String(parseCsv(targets).length),
      SUPPLY_DIFF_CONCURRENCY:
        process.env.QUALITY_PRODUCER_DIFF_CONCURRENCY ||
        process.env.SUPPLY_DIFF_CONCURRENCY ||
        "4",
      SUPPLY_DIFF_TIERED: "0",
      SUPPLY_DIFF_MISSION_FIRST: "1",
      SUPPLY_DIFF_MIN_CHECK_INTERVAL_HOURS: "0",
      SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS: missionWindowHours,
      SUPPLY_DIFF_WRITE_CACHE: "0",
      SUPPLY_DIFF_REPORT_JSON: DIFF_JSON,
      SUPPLY_DIFF_REPORT_MD: DIFF_MD,
    },
  };
}

function buildVerifyEnv(plan = {}) {
  const limit = numberEnv("QUALITY_PRODUCER_VERIFY_LIMIT", 20);
  const targets = limitedCsv(plan.targetEnv?.verificationTargets, limit);

  return {
    targets,
    env: {
      SUPPLY_VERIFY_BATCH_LIMIT: String(limit),
      SUPPLY_VERIFY_BATCH_CRAWL: "1",
      SUPPLY_VERIFY_BATCH_WRITE_CACHE: "0",
      SUPPLY_VERIFY_BATCH_TARGETS: targets,
      SUPPLY_VERIFY_BATCH_JSON: VERIFY_JSON,
      SUPPLY_VERIFY_BATCH_MD: VERIFY_MD,
      SUPPLY_VERIFY_BATCH_DIFF_JSON: VERIFY_DIFF_JSON,
      SUPPLY_VERIFY_BATCH_DIFF_MD: VERIFY_DIFF_MD,
    },
  };
}

function buildWatchlistRefreshEnv() {
  const crawlLimit = numberEnv("QUALITY_PRODUCER_CRAWL_LIMIT", 30);
  const explicitMissionLimit = Number(process.env.MISSION_PRODUCER_LIMIT);
  const missionLimit = Math.max(crawlLimit, Number.isFinite(explicitMissionLimit) ? explicitMissionLimit : 0);
  return {
    MISSION_PRODUCER_LIMIT: String(Math.max(1, missionLimit)),
    MISSION_PRODUCER_STRICT_LIMIT:
      process.env.MISSION_PRODUCER_STRICT_LIMIT ||
      String(Math.min(Math.max(30, Math.ceil(crawlLimit / 4)), crawlLimit)),
  };
}

function proofEnv() {
  const missionWindowHours = String(numberEnv("QUALITY_PRODUCER_MISSION_SOURCE_POSTED_WINDOW_HOURS", 48));
  return {
    MISSION_PROOF_DIFF_JSON: DIFF_JSON,
    MISSION_PROOF_JSON: PROOF_JSON,
    MISSION_PROOF_MD: PROOF_MD,
    MISSION_PROOF_HISTORY_JSON: PROOF_HISTORY_JSON,
    MISSION_PROOF_SOURCE_POSTED_WINDOW_HOURS: missionWindowHours,
    MISSION_PROOF_WRITE_DATED: "0",
  };
}

function summarizeDiff(filePath) {
  const report = readJson(filePath, {});
  const summary = report.summary || {};
  return {
    exists: fs.existsSync(filePath),
    surfacesRequested: Number(summary.surfacesSelected || report.config?.surfaceLimit || 0),
    surfacesChecked: Number(summary.surfacesChecked || 0),
    surfacesSucceeded: Number(summary.surfacesOk || 0),
    surfacesTimedOut: Number(summary.surfacesTimedOut || 0),
    jobsFetched: Number(summary.jobsFetched || 0),
    newFingerprints: Number(summary.newFingerprints || 0),
    freshSevenDayJobs: Number(summary.freshSevenDayJobs || summary.postedFreshJobs || 0),
    fresh48hJobs: Number(summary.fresh48hJobs || 0),
    indiaValidJobs: Number(summary.indiaValidJobs || 0),
    remoteIndiaGlobalIndiaJobs: Number(summary.missionRemoteIndiaJobs || 0),
    softwareFamilyJobs: Number(summary.softwareFamilyJobs || 0),
    verifiedEarlyCareerJobs: Number(summary.verifiedEarlyCareerJobs || summary.remoteEarlyCareerJobs || 0),
    openLevelBackupJobs: Number(summary.openLevelBackupJobs || 0),
    fourPlusRejectedJobs: Number(summary.fourPlusRejectedJobs || 0),
    seniorRejectedJobs: Number(summary.seniorRejectedJobs || 0),
    internshipRejectedJobs: Number(summary.internshipRejectedJobs || 0),
    strongMatches: Number(summary.strongMatches || 0),
    remoteStrongMatches: Number(summary.remoteStrongMatches || 0),
    strictMissionJobs: Number(summary.missionStrongMatches || summary.fresh48hMissionJobs || 0),
    newMissionProducerCandidates: Array.isArray(report.surfaceResults)
      ? report.surfaceResults.filter((surface) => Number(surface.missionStrongMatches || 0) > 0).length
      : Number(summary.newMissionProducerCandidates || 0),
    missionYieldPer100Surfaces: Number(summary.missionYieldPer100Surfaces || 0),
    remoteYieldPer100Surfaces: Number(summary.remoteYieldPer100Surfaces || 0),
    earlyCareerYieldPer100Surfaces: Number(summary.earlyCareerYieldPer100Surfaces || 0),
    cacheSavedJobs: Number(summary.cacheSavedJobs || 0),
    cacheWriteSkipped: Boolean(summary.cacheWriteSkipped),
    cacheWriteSkippedReason: summary.cacheWriteSkippedReason || "",
  };
}

function summarizeVerification(filePath) {
  const report = readJson(filePath, {});
  const summary = report.summary || {};
  return {
    exists: fs.existsSync(filePath),
    selected: Number(summary.selected || 0),
    newlyRemembered: Number(summary.newlyRemembered || 0),
    alreadyRemembered: Number(summary.alreadyRemembered || 0),
    diffJobsFetched: Number(summary.diffJobsFetched || 0),
    diffStrongMatches: Number(summary.diffStrongMatches || 0),
    diffRemoteStrongMatches: Number(summary.diffRemoteStrongMatches || 0),
    diffCacheSaved: Number(summary.diffCacheSaved || 0),
  };
}

function summarizeProof(filePath) {
  const report = readJson(filePath, {});
  const summary = report.summary || {};
  return {
    exists: fs.existsSync(filePath),
    status: report.status || "missing",
    missionNewToday: Number(summary.missionNewToday || 0),
    missionFreshWindow: Number(summary.missionFreshWindow || 0),
    remoteFirstStrong: Number(summary.remoteFirstStrong || 0),
    explicitRemoteIndiaStrong: Number(summary.explicitRemoteIndiaStrong || 0),
    currentPassStreakDays: Number(summary.currentPassStreakDays || 0),
    bottlenecks: Array.isArray(report.bottlenecks) ? report.bottlenecks : [],
    missionMissReasons: Array.isArray(report.mixes?.missionMissReasons) ? report.mixes.missionMissReasons : [],
  };
}

function buildDecision(summary = {}) {
  const remoteStrong =
    Number(summary.diff?.remoteStrongMatches || 0) +
    Number(summary.verification?.diffRemoteStrongMatches || 0);
  const cacheSaved =
    Number(summary.diff?.cacheSavedJobs || 0) +
    Number(summary.verification?.diffCacheSaved || 0);
  const missionNew = Number(summary.proof?.missionNewToday || 0);

  if (cacheSaved > 0) {
    return "unsafe_result_cache_written_check_flags";
  }

  if (missionNew >= 5 || remoteStrong >= 10) {
    return "ready_for_manual_promotion_review";
  }

  if (remoteStrong >= 5) {
    return "near_target_need_freshness_or_experience_proof";
  }

  if (remoteStrong > 0) {
    return "some_remote_supply_found_continue_targeted_growth";
  }

  return "no_remote_lift_do_not_promote_run_more_role_first_discovery";
}

function buildMarkdown(report = {}) {
  const diff = report.summary?.diff || {};
  const verify = report.summary?.verification || {};
  const proof = report.summary?.proof || {};
  const lines = [
    "# Quality Producer Safe Growth Run",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    `Decision: ${report.decision}`,
    "",
    "## Rule",
    "",
    "Local-only growth run for stronger Remote India supply. It forces cache writes off, does not send Telegram, and does not promote random companies.",
    "",
    "## Targets",
    "",
    `- Crawl targets selected: ${report.config?.crawlTargetCount || 0}`,
    `- Verification targets selected: ${report.config?.verificationTargetCount || 0}`,
    `- Crawl limit: ${report.config?.crawlLimit || 0}`,
    `- Verification limit: ${report.config?.verificationLimit || 0}`,
    `- Discovery refresh: ${report.config?.runDiscovery ? "yes" : "no"}`,
    "",
    "## Results",
    "",
    `- Producer diff surfaces requested/checked/succeeded/timed out: ${diff.surfacesRequested || 0}/${diff.surfacesChecked || 0}/${diff.surfacesSucceeded || 0}/${diff.surfacesTimedOut || 0}`,
    `- Producer diff jobs fetched: ${diff.jobsFetched || 0}`,
    `- Producer diff strong/remote strong: ${diff.strongMatches || 0}/${diff.remoteStrongMatches || 0}`,
    `- Producer diff cache saved: ${diff.cacheSavedJobs || 0}`,
    `- Verification selected/new remembered: ${verify.selected || 0}/${verify.newlyRemembered || 0}`,
    `- Verification diff jobs fetched: ${verify.diffJobsFetched || 0}`,
    `- Verification diff strong/remote strong: ${verify.diffStrongMatches || 0}/${verify.diffRemoteStrongMatches || 0}`,
    `- Verification diff cache saved: ${verify.diffCacheSaved || 0}`,
    `- Mission proof status: ${proof.status || "missing"}`,
    `- Mission new today/fresh window: ${proof.missionNewToday || 0}/${proof.missionFreshWindow || 0}`,
    `- Mission remote-first/explicit remote strong: ${proof.remoteFirstStrong || 0}/${proof.explicitRemoteIndiaStrong || 0}`,
    `- Mission pass streak: ${proof.currentPassStreakDays || 0}`,
    `- Mission bottlenecks: ${(proof.bottlenecks || []).join(", ") || "none"}`,
    `- Mission miss reasons: ${(proof.missionMissReasons || []).map((row) => `${row.name}:${row.count}`).join(", ") || "none"}`,
    "",
    "## Blunt Mission Funnel",
    "",
    `- Fresh <=7d: ${diff.freshSevenDayJobs || 0}`,
    `- Fresh <=48h: ${diff.fresh48hJobs || 0}`,
    `- India eligible: ${diff.indiaValidJobs || 0}`,
    `- Remote India/global-India: ${diff.remoteIndiaGlobalIndiaJobs || 0}`,
    `- Software-family: ${diff.softwareFamilyJobs || 0}`,
    `- Verified early-career: ${diff.verifiedEarlyCareerJobs || 0}`,
    `- Open-level backup: ${diff.openLevelBackupJobs || 0}`,
    `- 4+ rejected: ${diff.fourPlusRejectedJobs || 0}`,
    `- Senior rejected: ${diff.seniorRejectedJobs || 0}`,
    `- Internship rejected: ${diff.internshipRejectedJobs || 0}`,
    `- Strict mission jobs: ${diff.strictMissionJobs || proof.missionNewToday || 0}`,
    `- New mission-producer candidates: ${diff.newMissionProducerCandidates || 0}`,
    `- Mission yield per 100 surfaces: ${diff.missionYieldPer100Surfaces || 0}`,
    `- Remote yield per 100 surfaces: ${diff.remoteYieldPer100Surfaces || 0}`,
    `- Early-career yield per 100 surfaces: ${diff.earlyCareerYieldPer100Surfaces || 0}`,
    "",
    "## Stage Status",
    "",
    "| Stage | Status | Duration |",
    "| --- | --- | ---: |",
    ...report.stages.map((stage) =>
      `| ${stage.name} | ${stage.timedOut ? "timeout" : stage.ok ? "ok" : "failed"} | ${Math.round(stage.durationMs / 1000)}s |`,
    ),
    "",
    "## Reports",
    "",
    `- Plan: ${rel(PLAN_JSON)}`,
    `- Producer diff: ${rel(DIFF_MD)}`,
    `- Verification: ${rel(VERIFY_MD)}`,
    `- Verification diff: ${rel(VERIFY_DIFF_MD)}`,
    `- Mission proof: ${rel(PROOF_MD)}`,
    "",
    "## Next Move",
    "",
    "- If remote strong is 5-10 and cache saved is 0, manually review promotion candidates before enabling any cache writes.",
    "- If remote strong is low, spend APIs on role-first Remote India queries and backtrace official ATS sources.",
    "- Do not loosen freshness, India, or 0-4 gates to make the number look better.",
  ];

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function main() {
  const startedAt = new Date();
  const stages = [];
  const runDiscovery = shouldRunDiscovery();
  const summarizeOnly = shouldSummarizeOnly();

  if (runDiscovery && !summarizeOnly) {
    stages.push(
      runNodeScript(
        "fresh_remote_discovery",
        path.join("scripts", "build-tavily-fresh-remote-discovery.js"),
      ),
    );
    stages.push(
      runNodeScript(
        "tavily_discovery_handoff",
        path.join("scripts", "handoff-tavily-discovery-leads.js"),
      ),
    );
    stages.push(
      runNodeScript(
        "manual_remote_source_discovery",
        path.join("scripts", "build-manual-remote-source-discovery.js"),
      ),
    );
    stages.push(
      runNodeScript(
        "supply_memory_ingest",
        path.join("scripts", "build-supply-memory-ingest.js"),
      ),
    );
    stages.push(
      runNodeScript(
        "supply_500_refresh",
        path.join("scripts", "build-verified-company-expansion-report.js"),
      ),
    );
  }

  if (!summarizeOnly) {
    stages.push(
      runNodeScript(
        "mission_producer_watchlist_refresh",
        path.join("scripts", "build-mission-producer-watchlist.js"),
        buildWatchlistRefreshEnv(),
      ),
    );

    stages.push(
      runNodeScript(
        "quality_producer_plan",
        path.join("scripts", "build-quality-producer-expansion-plan.js"),
      ),
    );
  }

  const plan = readJson(PLAN_JSON, {});
  const { targets: crawlTargets, env: diffEnv } = buildDiffEnv(plan);
  const { targets: verificationTargets, env: verifyEnv } = buildVerifyEnv(plan);

  if (crawlTargets && !summarizeOnly) {
    stages.push(
      runNodeScript("quality_producer_diff", path.join("scripts", "run-supply-diff-crawler.js"), diffEnv),
    );
  }

  if (boolEnv("QUALITY_PRODUCER_RUN_PROOF", true) && !summarizeOnly) {
    stages.push(
      runNodeScript("quality_producer_proof", path.join("scripts", "build-mission-proof-report.js"), proofEnv()),
    );
  }

  if (verificationTargets && boolEnv("QUALITY_PRODUCER_RUN_VERIFY", true) && !summarizeOnly) {
    stages.push(
      runNodeScript(
        "quality_producer_verification",
        path.join("scripts", "run-supply-verification-batch.js"),
        verifyEnv,
      ),
    );
  }

  const summary = {
    diff: summarizeDiff(DIFF_JSON),
    verification: summarizeVerification(VERIFY_JSON),
    proof: summarizeProof(PROOF_JSON),
  };
  const requiredFailed = stages.some((stage) => !stage.ok);
  const finishedAt = new Date();
  const report = {
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    status: requiredFailed ? "failed" : "ok",
    activeDeliveryChanged: false,
    cacheWriteForcedOff: true,
    decision: buildDecision(summary),
    config: {
      crawlLimit: summarizeOnly
        ? Number(summary.diff?.surfacesRequested || numberEnv("QUALITY_PRODUCER_CRAWL_LIMIT", 30))
        : numberEnv("QUALITY_PRODUCER_CRAWL_LIMIT", 30),
      verificationLimit: summarizeOnly
        ? Number(summary.verification?.selected || numberEnv("QUALITY_PRODUCER_VERIFY_LIMIT", 20))
        : numberEnv("QUALITY_PRODUCER_VERIFY_LIMIT", 20),
      stageTimeoutMs: Math.max(30_000, numberEnv("QUALITY_PRODUCER_STAGE_TIMEOUT_MS", 12 * 60 * 1000)),
      crawlTargetCount: summarizeOnly ? Number(summary.diff?.surfacesRequested || 0) : parseCsv(crawlTargets).length,
      verificationTargetCount: summarizeOnly
        ? Number(summary.verification?.selected || 0)
        : parseCsv(verificationTargets).length,
      runDiscovery,
      summarizeOnly,
      runProof: boolEnv("QUALITY_PRODUCER_RUN_PROOF", true),
      runVerification: boolEnv("QUALITY_PRODUCER_RUN_VERIFY", true),
    },
    summary,
    stages,
  };

  writeReport(report);
  console.log(`Quality producer safe growth ${report.status}.`);
  console.log(`Decision: ${report.decision}`);
  console.log(`Report: ${rel(OUTPUT_MD)}`);

  if (requiredFailed) process.exitCode = 1;
}

if (require.main === module) {
  main();
}

module.exports = {
  buildDecision,
  buildDiffEnv,
  buildWatchlistRefreshEnv,
  buildVerifyEnv,
  shouldSummarizeOnly,
  crawlTargetsFromPlan,
  limitedCsv,
  parseCsv,
  shouldRunDiscovery,
  summarizeDiff,
  summarizeProof,
  summarizeVerification,
};
