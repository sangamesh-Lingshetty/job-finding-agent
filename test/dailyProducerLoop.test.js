const assert = require("node:assert/strict");
const test = require("node:test");

const {
  DEFAULT_ROLE_FIRST_QUERIES,
  buildControlPlaneEnv,
  buildDecision,
  buildPlatformResolverEnv,
  buildPlan,
  buildRoleFirstEnv,
  buildSafeGrowthEnv,
  buildVerificationEnv,
  modeFromArgs,
  shouldRunRoleFirst,
} = require("../scripts/run-daily-producer-loop");

test("daily producer loop detects plan and summary modes", () => {
  assert.equal(modeFromArgs(["--plan-only"], {}), "plan_only");
  assert.equal(modeFromArgs(["--summary-only"], {}), "summary_only");
  assert.equal(modeFromArgs(["--discovery-only"], {}), "discovery_only");
  assert.equal(modeFromArgs([], { DAILY_PRODUCER_LOOP_PLAN_ONLY: "1" }), "plan_only");
  assert.equal(modeFromArgs([], { DAILY_PRODUCER_LOOP_SUMMARY_ONLY: "1" }), "summary_only");
  assert.equal(modeFromArgs([], { DAILY_PRODUCER_LOOP_DISCOVERY_ONLY: "1" }), "discovery_only");
  assert.equal(modeFromArgs([], {}), "run");
});

test("daily producer loop runs role-first only below strict mission target", () => {
  assert.equal(shouldRunRoleFirst({ strictMissionJobs: 0 }, 4), true);
  assert.equal(shouldRunRoleFirst({ strictMissionJobs: 3 }, 4), true);
  assert.equal(shouldRunRoleFirst({ strictMissionJobs: 4 }, 4), false);
  assert.equal(shouldRunRoleFirst({ strictMissionJobs: 8 }, 4), false);
});

test("daily producer loop decision is target-driven", () => {
  assert.equal(
    buildDecision({ proof: { strictMissionJobs: 0 }, target: 4 }),
    "mission_below_target_run_role_first_discovery",
  );
  assert.equal(
    buildDecision({ proof: { strictMissionJobs: 4 }, target: 4 }),
    "mission_on_track_keep_producers_hot",
  );
});

test("daily producer loop plan protects production by default", () => {
  const plan = buildPlan({
    mode: "run",
    proof: { strictMissionJobs: 0, targetDailyRemoteMin: 4 },
    env: {},
  });

  assert.equal(plan.target, 4);
  assert.equal(plan.stages.runSafeGrowth, true);
  assert.equal(plan.stages.runRoleFirst, true);
  assert.equal(plan.stages.runManualSourceDiscovery, true);
  assert.equal(plan.stages.runSupplyMemoryIngest, true);
  assert.equal(plan.stages.runExpansionRefresh, true);
  assert.equal(plan.stages.runPlatformResolve, true);
  assert.equal(plan.stages.runVerification, true);
  assert.equal(plan.stages.runControlPlane, true);
  assert.equal(plan.stages.runProducerGrowth, true);
  assert.equal(plan.productionSafety.activeDeliveryChanged, false);
  assert.equal(plan.productionSafety.telegramSendEnabled, false);
  assert.equal(plan.productionSafety.jobCacheWritesForcedOff, true);
  assert.equal(plan.productionSafety.supabaseWriteEnabled, false);
});

test("daily producer loop plan skips extra discovery when target is already met", () => {
  const plan = buildPlan({
    mode: "run",
    proof: { strictMissionJobs: 5, targetDailyRemoteMin: 4 },
    env: {},
  });

  assert.equal(plan.stages.runSafeGrowth, true);
  assert.equal(plan.stages.runRoleFirst, false);
  assert.equal(plan.stages.runManualSourceDiscovery, false);
  assert.equal(plan.stages.runSupplyMemoryIngest, false);
  assert.equal(plan.stages.runExpansionRefresh, false);
  assert.equal(plan.stages.runPlatformResolve, false);
  assert.equal(plan.stages.runVerification, false);
  assert.equal(plan.stages.runProducerGrowth, true);
});

test("daily producer loop discovery-only skips broad crawl but runs below-target growth stages", () => {
  const plan = buildPlan({
    mode: "discovery_only",
    proof: { strictMissionJobs: 0, targetDailyRemoteMin: 4 },
    env: {},
  });

  assert.equal(plan.stages.runSafeGrowth, false);
  assert.equal(plan.stages.runRoleFirst, true);
  assert.equal(plan.stages.runManualSourceDiscovery, true);
  assert.equal(plan.stages.runSupplyMemoryIngest, true);
  assert.equal(plan.stages.runExpansionRefresh, true);
  assert.equal(plan.stages.runPlatformResolve, true);
  assert.equal(plan.stages.runVerification, true);
  assert.equal(plan.stages.runControlPlane, true);
  assert.equal(plan.stages.runProducerGrowth, true);
});

test("daily producer loop safe-growth env keeps mission proof strict and cache off", () => {
  const env = buildSafeGrowthEnv({
    DAILY_PRODUCER_LOOP_CRAWL_LIMIT: "180",
    DAILY_PRODUCER_LOOP_QUALITY_VERIFY_LIMIT: "40",
  });

  assert.equal(env.QUALITY_PRODUCER_CRAWL_LIMIT, "180");
  assert.equal(env.QUALITY_PRODUCER_VERIFY_LIMIT, "40");
  assert.equal(env.QUALITY_PRODUCER_MISSION_SOURCE_POSTED_WINDOW_HOURS, "48");
  assert.equal(env.SUPPLY_DIFF_WRITE_CACHE, "0");
  assert.equal(env.SUPPLY_VERIFY_BATCH_WRITE_CACHE, "0");
});

test("daily producer loop role-first env uses exact-title bounded queries", () => {
  const env = buildRoleFirstEnv({});

  assert.equal(env.MISSION_ROLE_FIRST_INTAKE_RUN_WEB_DISCOVERY, "1");
  assert.equal(env.MISSION_ROLE_FIRST_INTAKE_RUN_BACKTRACE, "1");
  assert.equal(env.WEB_DISCOVERY_DAILY_QUERY_LIMIT, "12");
  assert.equal(env.WEB_DISCOVERY_MAX_RESULTS, "5");
  assert.match(env.WEB_DISCOVERY_QUERIES, /Software Engineer I/);
  assert.match(env.WEB_DISCOVERY_QUERIES, /Associate Software Engineer/);
  assert.match(env.WEB_DISCOVERY_QUERIES, /SDE I/);
  assert.match(env.WEB_DISCOVERY_QUERIES, /Hybrid/);
  assert.equal(DEFAULT_ROLE_FIRST_QUERIES.length, 14);
});

test("daily producer loop platform resolver focuses on role-first queue", () => {
  const env = buildPlatformResolverEnv({});

  assert.match(
    env.PLATFORM_SOURCE_RESOLVE_INPUTS,
    /mission-role-first-official-backtrace-queue-latest\.json$/,
  );
  assert.equal(env.PLATFORM_SOURCE_RESOLVE_LIMIT, "20");
  assert.equal(env.PLATFORM_SOURCE_RESOLVE_WRITE_SEEDS, "1");
});

test("daily producer loop verification adds surfaces but never writes job cache", () => {
  const env = buildVerificationEnv({});

  assert.equal(env.SUPPLY_VERIFY_BATCH_SCOPE, "queue");
  assert.equal(env.SUPPLY_VERIFY_BATCH_EXISTING_MODE, "missing_first");
  assert.equal(env.SUPPLY_VERIFY_BATCH_MISSION_FIRST, "1");
  assert.equal(env.SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE, "80");
  assert.equal(env.SUPPLY_VERIFY_BATCH_CRAWL, "1");
  assert.equal(env.SUPPLY_VERIFY_BATCH_WRITE_CACHE, "0");
  assert.equal(env.SUPPLY_VERIFY_BATCH_SOURCES, undefined);
  assert.match(env.SUPPLY_VERIFY_BATCH_JSON, /daily-producer-loop-verification-latest\.json$/);
});

test("daily producer loop keeps Supabase dry-run unless explicitly enabled", () => {
  assert.deepEqual(buildControlPlaneEnv({}), {
    SUPPLY_CONTROL_PLANE_SYNC_WRITE: "0",
  });
  assert.deepEqual(buildControlPlaneEnv({ DAILY_PRODUCER_LOOP_WRITE_DB: "1" }), {
    SUPPLY_CONTROL_PLANE_SYNC_WRITE: "1",
  });
});
