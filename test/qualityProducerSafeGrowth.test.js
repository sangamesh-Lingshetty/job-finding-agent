const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildDecision,
  buildDiffEnv,
  buildWatchlistRefreshEnv,
  buildVerifyEnv,
  crawlTargetsFromPlan,
  limitedCsv,
  parseCsv,
  shouldRunDiscovery,
  shouldSummarizeOnly,
} = require("../scripts/run-quality-producer-safe-growth");

test("quality producer safe growth limits comma-separated targets", () => {
  assert.deepEqual(parseCsv("a, b,,c "), ["a", "b", "c"]);
  assert.equal(limitedCsv("a,b,c,d", 2), "a,b");
  assert.equal(limitedCsv("a,b,c,d", 0), "");
});

test("quality producer safe growth discovery refresh is opt-in", () => {
  assert.equal(shouldRunDiscovery([], {}), false);
  assert.equal(shouldRunDiscovery(["--discover"], {}), true);
  assert.equal(shouldRunDiscovery([], { QUALITY_PRODUCER_RUN_DISCOVERY: "1" }), true);
});

test("quality producer safe growth summary-only mode is opt-in", () => {
  assert.equal(shouldSummarizeOnly([], {}), false);
  assert.equal(shouldSummarizeOnly(["--summarize-only"], {}), true);
  assert.equal(shouldSummarizeOnly([], { QUALITY_PRODUCER_SUMMARIZE_ONLY: "1" }), true);
});

test("quality producer safe growth refreshes mission watchlist at crawl limit", () => {
  process.env.QUALITY_PRODUCER_CRAWL_LIMIT = "180";
  const env = buildWatchlistRefreshEnv();

  assert.equal(env.MISSION_PRODUCER_LIMIT, "180");
  assert.equal(env.MISSION_PRODUCER_STRICT_LIMIT, "45");

  delete process.env.QUALITY_PRODUCER_CRAWL_LIMIT;
});

test("quality producer safe growth forces producer diff cache writes off", () => {
  process.env.QUALITY_PRODUCER_CRAWL_LIMIT = "2";
  const plan = {
    crawlTargets: [
      { surfaceId: "ats:ashby:ranked-a" },
      { surfaceId: "ats:lever:ranked-b" },
      { surfaceId: "ats:greenhouse:ranked-c" },
    ],
    targetEnv: {
      strictCrawlTargets: "ats:ashby:a,ats:lever:b,ats:greenhouse:c",
    },
  };

  const { targets, env } = buildDiffEnv(plan);

  assert.equal(targets, "ats:ashby:ranked-a,ats:lever:ranked-b");
  assert.equal(env.SUPPLY_DIFF_TARGETS, "ats:ashby:ranked-a,ats:lever:ranked-b");
  assert.equal(env.SUPPLY_DIFF_SURFACE_LIMIT, "2");
  assert.equal(env.SUPPLY_DIFF_MISSION_FIRST, "1");
  assert.equal(env.SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS, "48");
  assert.equal(env.SUPPLY_DIFF_WRITE_CACHE, "0");

  delete process.env.QUALITY_PRODUCER_CRAWL_LIMIT;
});

test("quality producer safe growth falls back to strict crawl env targets", () => {
  assert.equal(
    crawlTargetsFromPlan(
      {
        targetEnv: {
          strictCrawlTargets: "ats:ashby:a,ats:lever:b,ats:ashby:a",
        },
      },
      5,
    ),
    "ats:ashby:a,ats:lever:b",
  );
});

test("quality producer safe growth forces verification cache writes off", () => {
  process.env.QUALITY_PRODUCER_VERIFY_LIMIT = "3";
  const plan = {
    targetEnv: {
      verificationTargets: "h1,jumpcloud,6sense,nxp",
    },
  };

  const { targets, env } = buildVerifyEnv(plan);

  assert.equal(targets, "h1,jumpcloud,6sense");
  assert.equal(env.SUPPLY_VERIFY_BATCH_TARGETS, "h1,jumpcloud,6sense");
  assert.equal(env.SUPPLY_VERIFY_BATCH_CRAWL, "1");
  assert.equal(env.SUPPLY_VERIFY_BATCH_WRITE_CACHE, "0");

  delete process.env.QUALITY_PRODUCER_VERIFY_LIMIT;
});

test("quality producer safe growth decision blocks accidental cache writes", () => {
  assert.equal(
    buildDecision({
      diff: { remoteStrongMatches: 8, cacheSavedJobs: 1 },
      verification: { diffRemoteStrongMatches: 0, diffCacheSaved: 0 },
      proof: { missionNewToday: 0 },
    }),
    "unsafe_result_cache_written_check_flags",
  );
});

test("quality producer safe growth decision marks near-target remote evidence", () => {
  assert.equal(
    buildDecision({
      diff: { remoteStrongMatches: 3, cacheSavedJobs: 0 },
      verification: { diffRemoteStrongMatches: 3, diffCacheSaved: 0 },
      proof: { missionNewToday: 0 },
    }),
    "near_target_need_freshness_or_experience_proof",
  );
});
