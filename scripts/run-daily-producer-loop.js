require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { readJson, safeText, writeJson } = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.DAILY_PRODUCER_LOOP_JSON ||
  path.join(REPORTS_DIR, "daily-producer-loop-latest.json");
const OUTPUT_MD =
  process.env.DAILY_PRODUCER_LOOP_MD ||
  path.join(REPORTS_DIR, "daily-producer-loop-latest.md");

const SAFE_GROWTH_JSON = path.join(REPORTS_DIR, "quality-producer-safe-growth-latest.json");
const PROOF_JSON = path.join(REPORTS_DIR, "quality-producer-proof-latest.json");
const ROLE_FIRST_JSON = path.join(REPORTS_DIR, "mission-role-first-intake-latest.json");
const PLATFORM_RESOLVER_JSON = path.join(REPORTS_DIR, "platform-source-resolver-latest.json");
const SUPPLY_MEMORY_JSON = path.join(REPORTS_DIR, "supply-memory-latest.json");
const PRODUCER_GROWTH_JSON = path.join(REPORTS_DIR, "producer-growth-latest.json");
const VERIFICATION_JSON =
  process.env.DAILY_PRODUCER_LOOP_VERIFY_JSON ||
  path.join(REPORTS_DIR, "daily-producer-loop-verification-latest.json");
const VERIFICATION_MD =
  process.env.DAILY_PRODUCER_LOOP_VERIFY_MD ||
  path.join(REPORTS_DIR, "daily-producer-loop-verification-latest.md");
const VERIFICATION_DIFF_JSON =
  process.env.DAILY_PRODUCER_LOOP_VERIFY_DIFF_JSON ||
  path.join(REPORTS_DIR, "daily-producer-loop-verification-diff-latest.json");
const VERIFICATION_DIFF_MD =
  process.env.DAILY_PRODUCER_LOOP_VERIFY_DIFF_MD ||
  path.join(REPORTS_DIR, "daily-producer-loop-verification-diff-latest.md");
const CONTROL_PLANE_JSON = path.join(REPORTS_DIR, "supply-control-plane-sync-latest.json");

const ROLE_FIRST_BACKTRACE_QUEUE = path.join(
  REPORTS_DIR,
  "mission-role-first-official-backtrace-queue-latest.json",
);

const DEFAULT_ROLE_FIRST_QUERIES = [
  'site:jobs.ashbyhq.com "Remote India" "Software Engineer I"',
  'site:jobs.ashbyhq.com "Remote India" "Associate Software Engineer"',
  'site:jobs.ashbyhq.com "Remote India" "SDE I"',
  'site:job-boards.greenhouse.io "Remote India" "Software Engineer I"',
  'site:jobs.lever.co "Remote India" "Associate Software Engineer"',
  'site:jobs.lever.co "India" "SDE I" "Remote"',
  'site:wellfound.com/jobs "India" "Remote" "Software Engineer I"',
  'site:cutshort.io/job "Remote" "Backend" "1-3 years"',
  'site:ycombinator.com/companies/*/jobs "Remote" "India" "Software Engineer"',
  'site:jobs.ashbyhq.com "Hybrid India" "Software Engineer I"',
  'site:job-boards.greenhouse.io "Bangalore" "Hybrid" "Associate Software Engineer"',
  'site:jobs.lever.co "Hyderabad" "Hybrid" "SDE I"',
  'site:myworkdayjobs.com "India" "Hybrid" "Software Engineer I"',
  'site:jobs.smartrecruiters.com "Pune" "Hybrid" "Associate Software Engineer"',
];

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function boolValue(value, fallback = false) {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function hasArg(argv = process.argv.slice(2), name) {
  return argv.map((arg) => safeText(arg, 80).toLowerCase()).includes(name);
}

function modeFromArgs(argv = process.argv.slice(2), env = process.env) {
  if (hasArg(argv, "--plan-only") || boolValue(env.DAILY_PRODUCER_LOOP_PLAN_ONLY, false)) {
    return "plan_only";
  }
  if (hasArg(argv, "--summary-only") || boolValue(env.DAILY_PRODUCER_LOOP_SUMMARY_ONLY, false)) {
    return "summary_only";
  }
  if (hasArg(argv, "--discovery-only") || boolValue(env.DAILY_PRODUCER_LOOP_DISCOVERY_ONLY, false)) {
    return "discovery_only";
  }
  return "run";
}

function rel(filePath) {
  return path.relative(process.cwd(), filePath);
}

function readReport(filePath) {
  const report = readJson(filePath, {});
  return { exists: fs.existsSync(filePath), report };
}

function runStage(name, args, env = {}, options = {}) {
  const startedAt = new Date();
  const timeoutMs = Math.max(
    30_000,
    Number(options.timeoutMs || numberEnv("DAILY_PRODUCER_LOOP_STAGE_TIMEOUT_MS", 15 * 60 * 1000)),
  );
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...env,
    },
    encoding: "utf8",
    maxBuffer: 40 * 1024 * 1024,
    timeout: timeoutMs,
    windowsHide: true,
  });
  const finishedAt = new Date();
  const timedOut = result.error?.code === "ETIMEDOUT";
  const exitCode = timedOut ? 124 : (result.status ?? 0);

  return {
    name,
    command: `${process.execPath} ${args.join(" ")}`,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    timeoutMs,
    timedOut,
    exitCode,
    ok: exitCode === 0,
    signal: result.signal || "",
    stdout: safeText(result.stdout || "", 5000),
    stderr: safeText(result.stderr || result.error?.message || "", 5000),
  };
}

function proofSummary(filePath = PROOF_JSON) {
  const { exists, report } = readReport(filePath);
  const summary = report.summary || {};
  return {
    exists,
    status: report.status || "missing",
    targetDailyRemoteMin: Number(report.target?.dailyRemoteMin || 4),
    strictMissionJobs: Number(
      summary.strictMissionJobs || summary.missionFreshWindow || summary.missionNewToday || 0,
    ),
    missionNewToday: Number(summary.missionNewToday || 0),
    missionFreshWindow: Number(summary.missionFreshWindow || 0),
    remoteFirstStrong: Number(summary.remoteFirstStrong || 0),
    explicitRemoteIndiaStrong: Number(summary.explicitRemoteIndiaStrong || 0),
    verifiedEarlyCareerJobs: Number(summary.verifiedEarlyCareerJobs || 0),
    openLevelBackupJobs: Number(summary.openLevelBackupJobs || 0),
    missionYieldPer100Surfaces: Number(summary.missionYieldPer100Surfaces || 0),
    remoteYieldPer100Surfaces: Number(summary.remoteYieldPer100Surfaces || 0),
    earlyCareerYieldPer100Surfaces: Number(summary.earlyCareerYieldPer100Surfaces || 0),
    surfacesAttempted: Number(summary.surfacesAttempted || summary.surfacesChecked || 0),
    jobsFetched: Number(summary.jobsFetched || 0),
    missReasons: Array.isArray(report.mixes?.missionMissReasons)
      ? report.mixes.missionMissReasons
      : [],
    bottlenecks: Array.isArray(report.bottlenecks) ? report.bottlenecks : [],
  };
}

function safeGrowthSummary(filePath = SAFE_GROWTH_JSON) {
  const { exists, report } = readReport(filePath);
  const diff = report.summary?.diff || {};
  const verification = report.summary?.verification || {};
  return {
    exists,
    status: report.status || "missing",
    decision: report.decision || "missing",
    crawlLimit: Number(report.config?.crawlLimit || report.targets?.crawlLimit || 0),
    surfacesRequested: Number(diff.surfacesRequested || 0),
    surfacesSucceeded: Number(diff.surfacesSucceeded || 0),
    jobsFetched: Number(diff.jobsFetched || 0),
    remoteStrongMatches: Number(diff.remoteStrongMatches || 0),
    strictMissionJobs: Number(diff.strictMissionJobs || 0),
    cacheSavedJobs: Number(diff.cacheSavedJobs || 0),
    verificationSelected: Number(verification.selected || 0),
    verificationNewlyRemembered: Number(verification.newlyRemembered || 0),
    verificationRemoteStrongMatches: Number(verification.diffRemoteStrongMatches || 0),
  };
}

function roleFirstSummary(filePath = ROLE_FIRST_JSON) {
  const { exists, report } = readReport(filePath);
  const summary = report.summary || {};
  return {
    exists,
    readyForBacktrace: Number(summary.readyForBacktrace || 0),
    dateRepairBacktrace: Number(summary.dateRepairBacktrace || 0),
    backtraceCandidates: Number(summary.backtraceCandidates || 0),
    uniqueCompanies: Number(summary.uniqueCompanies || 0),
    stages: Array.isArray(report.stages) ? report.stages.map((stage) => stage.name) : [],
  };
}

function platformResolverSummary(filePath = PLATFORM_RESOLVER_JSON) {
  const { exists, report } = readReport(filePath);
  const summary = report.summary || {};
  return {
    exists,
    leadsSearched: Number(summary.platformLeadsSearched || 0),
    queriesRun: Number(summary.queriesRun || 0),
    officialResolvedRows: Number(summary.officialResolvedRows || 0),
    uniqueSeedCandidates: Number(summary.uniqueSeedCandidates || 0),
    seedFileRowsAfter: Number(summary.seedFileRowsAfter || 0),
    errors: Number(summary.errors || 0),
  };
}

function verificationSummary(filePath = VERIFICATION_JSON) {
  const { exists, report } = readReport(filePath);
  const summary = report.summary || {};
  return {
    exists,
    candidatePool: Number(summary.candidatePool || 0),
    selected: Number(summary.selected || 0),
    companiesAdded: Number(summary.companiesAdded || 0),
    surfacesAdded: Number(summary.surfacesAdded || 0),
    newlyRemembered: Number(summary.newlyRemembered || 0),
    diffJobsFetched: Number(summary.diffJobsFetched || 0),
    diffRemoteStrongMatches: Number(summary.diffRemoteStrongMatches || 0),
    diffCacheSaved: Number(summary.diffCacheSaved || 0),
  };
}

function controlPlaneSummary(filePath = CONTROL_PLANE_JSON) {
  const { exists, report } = readReport(filePath);
  const payloadCounts = report.payloadCounts || {};
  return {
    exists,
    writeDb: Boolean(report.config?.writeDb),
    supabaseConfigured: Boolean(report.config?.supabaseConfigured),
    skippedReason: report.skippedReason || "",
    companies: Number(payloadCounts.supply_companies || 0),
    hiringSurfaces: Number(payloadCounts.supply_hiring_surfaces || 0),
    crawlRuns: Number(payloadCounts.supply_crawl_runs || 0),
    fingerprints: Number(payloadCounts.supply_job_fingerprints || 0),
    producerScores: Number(payloadCounts.supply_producer_scores || 0),
    resolutionQueue: Number(payloadCounts.supply_source_resolution_queue || 0),
  };
}

function supplyMemorySummary(filePath = SUPPLY_MEMORY_JSON) {
  const { exists, report } = readReport(filePath);
  const after = report.after || {};
  const delta = report.delta || {};
  return {
    exists,
    companies: Number(after.companies || 0),
    hiringSurfaces: Number(after.surfaces || 0),
    verifiedSurfaces: Number(after.verifiedSurfaces || 0),
    rawJobSignals: Number(after.rawJobSignals || 0),
    pendingResolutionCompanies: Number(after.pendingResolutionCompanies || 0),
    companiesAdded: Number(delta.companies?.added || 0),
    surfacesAdded: Number(delta.surfaces?.added || 0),
    rawJobSignalsAdded: Number(delta.rawJobSignals?.added || 0),
  };
}

function producerGrowthSummary(filePath = PRODUCER_GROWTH_JSON) {
  const { exists, report } = readReport(filePath);
  const summary = report.summary || {};
  return {
    exists,
    officialSurfaces: Number(summary.officialSurfaces || 0),
    tierA: Number(summary.tierA || 0),
    tierB: Number(summary.tierB || 0),
    tierC: Number(summary.tierC || 0),
    usefulProducerSurfaces: Number(summary.usefulProducerSurfaces || 0),
    usefulRemoteHybridFresh7dJobs: Number(
      summary.usefulRemoteHybridFresh7dJobs || summary.usefulRemoteHybridJobsToday || 0,
    ),
    usefulRemoteFresh7dJobs: Number(summary.usefulRemoteFresh7dJobs || summary.usefulRemoteJobsToday || 0),
    usefulHybridFresh7dJobs: Number(summary.usefulHybridFresh7dJobs || summary.usefulHybridJobsToday || 0),
    strictMissionJobsToday: Number(summary.strictMissionJobsToday || 0),
    successToday: Boolean(summary.successToday),
  };
}

function shouldRunRoleFirst(proof = {}, target = 4) {
  return Number(proof.strictMissionJobs || 0) < Number(target || 4);
}

function buildRoleFirstEnv(env = process.env) {
  return {
    MISSION_ROLE_FIRST_INTAKE_RUN_WEB_DISCOVERY:
      env.DAILY_PRODUCER_LOOP_RUN_WEB_DISCOVERY || "1",
    MISSION_ROLE_FIRST_INTAKE_RUN_BACKTRACE: "1",
    MISSION_ROLE_FIRST_INTAKE_RUN_INGESTS:
      env.DAILY_PRODUCER_LOOP_RUN_PLATFORM_INGESTS || "1",
    MISSION_ROLE_FIRST_INTAKE_RUN_RADAR_DISCOVERY:
      env.DAILY_PRODUCER_LOOP_RUN_RADAR_DISCOVERY || "1",
    MISSION_ROLE_FIRST_INTAKE_DISCOVERY_LIMIT:
      env.DAILY_PRODUCER_LOOP_ROLE_DISCOVERY_LIMIT || "80",
    MISSION_ROLE_FIRST_INTAKE_BACKTRACE_LIMIT:
      env.DAILY_PRODUCER_LOOP_BACKTRACE_LIMIT || "60",
    WEB_DISCOVERY_QUERIES:
      env.DAILY_PRODUCER_LOOP_ROLE_QUERIES || DEFAULT_ROLE_FIRST_QUERIES.join(";;"),
    WEB_DISCOVERY_DAILY_QUERY_LIMIT:
      env.DAILY_PRODUCER_LOOP_WEB_QUERY_LIMIT || env.WEB_DISCOVERY_DAILY_QUERY_LIMIT || "12",
    WEB_DISCOVERY_MAX_RESULTS:
      env.DAILY_PRODUCER_LOOP_WEB_MAX_RESULTS || env.WEB_DISCOVERY_MAX_RESULTS || "5",
    WEB_DISCOVERY_FORCE_RUN: env.DAILY_PRODUCER_LOOP_FORCE_WEB_DISCOVERY || "0",
  };
}

function buildSafeGrowthEnv(env = process.env) {
  return {
    QUALITY_PRODUCER_CRAWL_LIMIT: env.DAILY_PRODUCER_LOOP_CRAWL_LIMIT || "180",
    QUALITY_PRODUCER_VERIFY_LIMIT: env.DAILY_PRODUCER_LOOP_QUALITY_VERIFY_LIMIT || "40",
    QUALITY_PRODUCER_MISSION_SOURCE_POSTED_WINDOW_HOURS: "48",
    SUPPLY_DIFF_WRITE_CACHE: "0",
    SUPPLY_VERIFY_BATCH_WRITE_CACHE: "0",
  };
}

function buildPlatformResolverEnv(env = process.env) {
  return {
    PLATFORM_SOURCE_RESOLVE_INPUTS:
      env.DAILY_PRODUCER_LOOP_PLATFORM_INPUTS || ROLE_FIRST_BACKTRACE_QUEUE,
    PLATFORM_SOURCE_RESOLVE_LIMIT: env.DAILY_PRODUCER_LOOP_PLATFORM_LIMIT || "20",
    PLATFORM_SOURCE_RESOLVE_MAX_RESULTS:
      env.DAILY_PRODUCER_LOOP_PLATFORM_MAX_RESULTS || "5",
    PLATFORM_SOURCE_RESOLVE_WRITE_SEEDS:
      env.DAILY_PRODUCER_LOOP_WRITE_SOURCE_SEEDS || "1",
  };
}

function buildVerificationEnv(env = process.env) {
  const verificationEnv = {
    SUPPLY_VERIFY_BATCH_JSON: VERIFICATION_JSON,
    SUPPLY_VERIFY_BATCH_MD: VERIFICATION_MD,
    SUPPLY_VERIFY_BATCH_DIFF_JSON: VERIFICATION_DIFF_JSON,
    SUPPLY_VERIFY_BATCH_DIFF_MD: VERIFICATION_DIFF_MD,
    SUPPLY_VERIFY_BATCH_SCOPE: "queue",
    SUPPLY_VERIFY_BATCH_EXISTING_MODE: "missing_first",
    SUPPLY_VERIFY_BATCH_MISSION_FIRST: "1",
    SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE:
      env.DAILY_PRODUCER_LOOP_MIN_MISSION_SCORE || "80",
    SUPPLY_VERIFY_BATCH_LIMIT: env.DAILY_PRODUCER_LOOP_VERIFY_LIMIT || "20",
    SUPPLY_VERIFY_BATCH_CRAWL: env.DAILY_PRODUCER_LOOP_VERIFY_CRAWL || "1",
    SUPPLY_VERIFY_BATCH_WRITE_CACHE: "0",
    SUPPLY_VERIFY_BATCH_CONCURRENCY:
      env.DAILY_PRODUCER_LOOP_VERIFY_CONCURRENCY || "4",
  };
  if (env.DAILY_PRODUCER_LOOP_VERIFY_SOURCES) {
    verificationEnv.SUPPLY_VERIFY_BATCH_SOURCES = env.DAILY_PRODUCER_LOOP_VERIFY_SOURCES;
  }
  return verificationEnv;
}

function buildControlPlaneEnv(env = process.env) {
  const writeDb = boolValue(env.DAILY_PRODUCER_LOOP_WRITE_DB, false);
  return {
    SUPPLY_CONTROL_PLANE_SYNC_WRITE: writeDb ? "1" : "0",
  };
}

function buildDecision({ proof = {}, target = 4 } = {}) {
  if (shouldRunRoleFirst(proof, target)) {
    return "mission_below_target_run_role_first_discovery";
  }
  return "mission_on_track_keep_producers_hot";
}

function buildPlan({ mode = "run", proof = proofSummary(), env = process.env } = {}) {
  const target = numberEnv("DAILY_PRODUCER_LOOP_TARGET", proof.targetDailyRemoteMin || 4);
  const runSafeGrowth =
    mode === "run" && boolValue(env.DAILY_PRODUCER_LOOP_RUN_SAFE_GROWTH, true);
  const canRunDiscoveryStages = mode === "run" || mode === "discovery_only";
  const runRoleFirst =
    canRunDiscoveryStages &&
    boolValue(env.DAILY_PRODUCER_LOOP_RUN_ROLE_FIRST, shouldRunRoleFirst(proof, target));
  const runPlatformResolve =
    canRunDiscoveryStages && runRoleFirst && boolValue(env.DAILY_PRODUCER_LOOP_RUN_PLATFORM_RESOLVE, true);
  const runVerification =
    canRunDiscoveryStages && runRoleFirst && boolValue(env.DAILY_PRODUCER_LOOP_RUN_VERIFICATION, true);
  const runManualSourceDiscovery =
    canRunDiscoveryStages && runRoleFirst && boolValue(env.DAILY_PRODUCER_LOOP_RUN_MANUAL_SOURCE_DISCOVERY, true);
  const runSupplyMemoryIngest =
    canRunDiscoveryStages && runRoleFirst && boolValue(env.DAILY_PRODUCER_LOOP_RUN_SUPPLY_MEMORY_INGEST, true);
  const runExpansionRefresh =
    canRunDiscoveryStages && runRoleFirst && boolValue(env.DAILY_PRODUCER_LOOP_RUN_EXPANSION_REFRESH, true);
  const runControlPlane =
    canRunDiscoveryStages && boolValue(env.DAILY_PRODUCER_LOOP_RUN_CONTROL_PLANE_SYNC, true);
  const runProducerGrowth =
    canRunDiscoveryStages && boolValue(env.DAILY_PRODUCER_LOOP_RUN_PRODUCER_GROWTH, true);

  return {
    mode,
    target,
    decision: buildDecision({ proof, target }),
    productionSafety: {
      activeDeliveryChanged: false,
      telegramSendEnabled: false,
      jobCacheWritesForcedOff: true,
      supabaseWriteEnabled: boolValue(env.DAILY_PRODUCER_LOOP_WRITE_DB, false),
    },
    stages: {
      runSafeGrowth,
      runRoleFirst,
      runManualSourceDiscovery,
      runSupplyMemoryIngest,
      runExpansionRefresh,
      runPlatformResolve,
      runVerification,
      runControlPlane,
      runProducerGrowth,
    },
    roleFirstQueries: DEFAULT_ROLE_FIRST_QUERIES,
  };
}

function collectSummaries() {
  return {
    proof: proofSummary(),
    safeGrowth: safeGrowthSummary(),
    roleFirst: roleFirstSummary(),
    platformResolver: platformResolverSummary(),
    verification: verificationSummary(),
    supplyMemory: supplyMemorySummary(),
    controlPlane: controlPlaneSummary(),
    producerGrowth: producerGrowthSummary(),
  };
}

function buildMarkdown(report = {}) {
  const p = report.summary?.proof || {};
  const g = report.summary?.safeGrowth || {};
  const r = report.summary?.roleFirst || {};
  const pr = report.summary?.platformResolver || {};
  const v = report.summary?.verification || {};
  const sm = report.summary?.supplyMemory || {};
  const c = report.summary?.controlPlane || {};
  const pg = report.summary?.producerGrowth || {};
  const stageRows = report.stages.length
    ? report.stages.map((stage) =>
        `| ${stage.name} | ${stage.timedOut ? "timeout" : stage.ok ? "ok" : "failed"} | ${Math.round(stage.durationMs / 1000)}s |`,
      )
    : ["| none | planned only | 0s |"];

  return [
    "# Daily Producer Loop",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    `Mode: ${report.plan.mode}`,
    `Decision: ${report.plan.decision}`,
    "",
    "## Rule",
    "",
    "Production is protected. This command does not send Telegram and forces job-cache writes off. Supabase is dry-run unless DAILY_PRODUCER_LOOP_WRITE_DB=1 is set.",
    "",
    "## Mission Target",
    "",
    `- Strict mission target: ${report.plan.target}/day`,
    `- Strict mission jobs: ${p.strictMissionJobs || 0}`,
    `- Remote strong jobs: ${p.remoteFirstStrong || 0}`,
    `- Verified early-career jobs: ${p.verifiedEarlyCareerJobs || 0}`,
    `- Open-level backup jobs: ${p.openLevelBackupJobs || 0}`,
    `- Mission yield per 100 surfaces: ${p.missionYieldPer100Surfaces || 0}`,
    `- Bottlenecks: ${(p.bottlenecks || []).join(", ") || "none"}`,
    `- Mission miss reasons: ${(p.missReasons || []).map((row) => `${row.name}:${row.count}`).join(", ") || "none"}`,
    "",
    "## Daily Supply Actions",
    "",
    `- Wide official safe-growth crawl: ${report.plan.stages.runSafeGrowth ? "run" : "skip"}`,
    `- Role-first exact-title discovery: ${report.plan.stages.runRoleFirst ? "run" : "skip"}`,
    `- Manual official-source classification: ${report.plan.stages.runManualSourceDiscovery ? "run" : "skip"}`,
    `- Supply memory ingest: ${report.plan.stages.runSupplyMemoryIngest ? "run" : "skip"}`,
    `- Verified expansion refresh: ${report.plan.stages.runExpansionRefresh ? "run" : "skip"}`,
    `- Official source backtrace resolver: ${report.plan.stages.runPlatformResolve ? "run" : "skip"}`,
    `- Queue verification crawl: ${report.plan.stages.runVerification ? "run" : "skip"}`,
    `- Supabase control-plane mirror: ${report.plan.stages.runControlPlane ? "run" : "skip"}`,
    `- Producer growth report: ${report.plan.stages.runProducerGrowth ? "run" : "skip"}`,
    "",
    "## Latest Results",
    "",
    `- Safe-growth decision: ${g.decision || "missing"}`,
    `- Safe-growth surfaces/jobs/remote strong: ${g.surfacesRequested || 0}/${g.jobsFetched || 0}/${g.remoteStrongMatches || 0}`,
    `- Role-first backtrace candidates/companies: ${r.backtraceCandidates || 0}/${r.uniqueCompanies || 0}`,
    `- Platform resolved official rows: ${pr.officialResolvedRows || 0}`,
    `- Verification added companies/surfaces: ${v.companiesAdded || 0}/${v.surfacesAdded || 0}`,
    `- Verification remote strong/cache saved: ${v.diffRemoteStrongMatches || 0}/${v.diffCacheSaved || 0}`,
    `- Supply memory companies/surfaces/raw signals: ${sm.companies || 0}/${sm.hiringSurfaces || 0}/${sm.rawJobSignals || 0}`,
    `- Supabase dry-run surfaces/producer scores: ${c.hiringSurfaces || 0}/${c.producerScores || 0}`,
    `- Producer growth Tier A/B/C: ${pg.tierA || 0}/${pg.tierB || 0}/${pg.tierC || 0}`,
    `- Useful Remote/Hybrid fresh 7d jobs: ${pg.usefulRemoteHybridFresh7dJobs || 0}`,
    "",
    "## Stage Status",
    "",
    "| Stage | Status | Duration |",
    "| --- | --- | ---: |",
    ...stageRows,
    "",
    "## Exact Role-First Queries",
    "",
    ...report.plan.roleFirstQueries.map((query) => `- ${query}`),
    "",
    "## Next Move",
    "",
    report.plan.decision === "mission_below_target_run_role_first_discovery"
      ? "- Below target: keep discovery bounded, backtrace only official sources, and promote only producers that pass strict mission proof."
      : "- Target met: keep proven producers hot and avoid extra discovery spend today.",
    "- Do not count open-level backup as strict early-career proof.",
    "- Do not enable Supabase writes until the schema exists and dry-run payload counts look correct.",
    "",
    "## Reports",
    "",
    `- ${rel(OUTPUT_MD)}`,
    "- reports\\quality-producer-safe-growth-latest.md",
    "- reports\\quality-producer-proof-latest.md",
    "- reports\\mission-role-first-intake-latest.md",
    "- reports\\platform-source-resolver-latest.md",
    "- reports\\supply-control-plane-sync-latest.md",
    "",
  ].join("\n");
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, `${buildMarkdown(report)}\n`);
}

function main() {
  const startedAt = new Date();
  const mode = modeFromArgs();
  const initialProof = proofSummary();
  const plan = buildPlan({ mode, proof: initialProof });
  const stages = [];

  if (plan.stages.runSafeGrowth) {
    stages.push(
      runStage(
        "quality_producer_safe_growth",
        [path.join("scripts", "run-quality-producer-safe-growth.js")],
        buildSafeGrowthEnv(),
      ),
    );
  }

  const afterSafeGrowthProof = proofSummary();
  const target = plan.target;
  const belowTargetAfterSafeGrowth = shouldRunRoleFirst(afterSafeGrowthProof, target);
  const runRoleFirstNow = plan.stages.runRoleFirst && belowTargetAfterSafeGrowth;

  if (runRoleFirstNow) {
    stages.push(
      runStage(
        "mission_role_first_intake",
        [path.join("scripts", "run-mission-role-first-intake.js")],
        buildRoleFirstEnv(),
      ),
    );
  }

  if (plan.stages.runManualSourceDiscovery && runRoleFirstNow) {
    stages.push(
      runStage(
        "manual_remote_source_discovery",
        [path.join("scripts", "build-manual-remote-source-discovery.js")],
      ),
    );
  }

  if (plan.stages.runSupplyMemoryIngest && runRoleFirstNow) {
    stages.push(
      runStage(
        "supply_memory_ingest",
        [path.join("scripts", "build-supply-memory-ingest.js")],
      ),
    );
  }

  if (plan.stages.runExpansionRefresh && runRoleFirstNow) {
    stages.push(
      runStage(
        "verified_company_expansion",
        [path.join("scripts", "build-verified-company-expansion-report.js")],
      ),
    );
  }

  if (plan.stages.runPlatformResolve && runRoleFirstNow) {
    stages.push(
      runStage(
        "platform_source_resolver",
        [path.join("scripts", "resolve-platform-company-sources.js")],
        buildPlatformResolverEnv(),
      ),
    );
  }

  if (plan.stages.runVerification && runRoleFirstNow) {
    stages.push(
      runStage(
        "role_first_queue_verification",
        [path.join("scripts", "run-supply-verification-batch.js")],
        buildVerificationEnv(),
      ),
    );
  }

  if (plan.stages.runControlPlane) {
    stages.push(
      runStage(
        "supply_control_plane_sync",
        [path.join("scripts", "sync-supply-control-plane.js")],
        buildControlPlaneEnv(),
      ),
    );
  }

  if (plan.stages.runProducerGrowth) {
    stages.push(
      runStage(
        "producer_growth_report",
        [path.join("scripts", "build-producer-growth-report.js")],
      ),
    );
  }

  const finishedAt = new Date();
  const failed = stages.some((stage) => !stage.ok);
  const report = {
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    status: failed ? "failed" : "ok",
    activeDeliveryChanged: false,
    cacheWritesForcedOff: true,
    plan: {
      ...plan,
      stages: {
        ...plan.stages,
        runRoleFirst: runRoleFirstNow,
        skippedRoleFirstReason:
          plan.stages.runRoleFirst && !runRoleFirstNow
            ? "strict_mission_target_met_after_safe_growth"
            : "",
      },
    },
    summary: collectSummaries(),
    stages,
  };

  writeReport(report);

  console.log(`Daily producer loop ${report.status}.`);
  console.log(`Decision: ${report.plan.decision}`);
  console.log(`Strict mission jobs: ${report.summary.proof.strictMissionJobs}/${report.plan.target}`);
  console.log(`Role-first discovery: ${report.plan.stages.runRoleFirst ? "run" : "skip"}`);
  console.log(`Supabase write: ${report.plan.productionSafety.supabaseWriteEnabled ? "enabled" : "dry-run"}`);
  console.log(`Report: ${rel(OUTPUT_MD)}`);

  if (failed) process.exitCode = 1;
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_ROLE_FIRST_QUERIES,
  buildControlPlaneEnv,
  buildDecision,
  buildMarkdown,
  buildPlatformResolverEnv,
  buildPlan,
  producerGrowthSummary,
  buildRoleFirstEnv,
  buildSafeGrowthEnv,
  buildVerificationEnv,
  modeFromArgs,
  shouldRunRoleFirst,
  supplyMemorySummary,
};
