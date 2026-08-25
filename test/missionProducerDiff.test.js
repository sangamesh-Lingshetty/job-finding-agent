const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildDiffEnv,
  selectTargetsForMode,
  targetMode,
} = require("../scripts/run-mission-producer-diff");

test("mission producer diff defaults to strict target mode", () => {
  assert.equal(targetMode({}), "strict");
  assert.equal(targetMode({ MISSION_PRODUCER_DIFF_MODE: "wide" }), "wide");
  assert.equal(targetMode({ MISSION_PRODUCER_DIFF_MODE: "all" }), "wide");
});

test("mission producer diff selects strict targets by default", () => {
  const selected = selectTargetsForMode({
    strictScanTargets: ["strict-1", "strict-2"],
    scanTargets: ["wide-1", "wide-2"],
  }, {});

  assert.deepEqual(selected, ["strict-1", "strict-2"]);
});

test("mission producer diff builds report-only diff env with exact targets", () => {
  const { selectedTargets, diffEnv } = buildDiffEnv({
    targetsReport: {
      strictScanTargets: ["ats:lever:a", "ats:ashby:b"],
      scanTargets: ["ats:lever:a", "ats:ashby:b", "ats:keka:c"],
    },
    env: {
      MISSION_PRODUCER_DIFF_LIMIT: "1",
      MISSION_PRODUCER_DIFF_CONCURRENCY: "7",
    },
  });

  assert.deepEqual(selectedTargets, ["ats:lever:a"]);
  assert.equal(diffEnv.SUPPLY_DIFF_TARGETS, "ats:lever:a");
  assert.equal(diffEnv.SUPPLY_DIFF_SURFACE_LIMIT, "1");
  assert.equal(diffEnv.SUPPLY_DIFF_CONCURRENCY, "7");
  assert.equal(diffEnv.SUPPLY_DIFF_TIERED, "0");
  assert.equal(diffEnv.SUPPLY_DIFF_MISSION_FIRST, "1");
  assert.equal(diffEnv.SUPPLY_DIFF_WRITE_CACHE, "0");
});
