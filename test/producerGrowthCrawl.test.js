const assert = require("node:assert/strict");
const test = require("node:test");

const {
  selectTargets,
  summarizeDiff,
} = require("../scripts/run-producer-growth-crawl");

test("producer growth crawl selects Tier A plus top Tier B acceleration targets", () => {
  const targets = selectTargets(
    {
      tierA: ["a", "b"],
      tierBAcceleration: ["b", "c", "d", "e"],
    },
    2,
  );

  assert.deepEqual(targets, ["a", "b", "c"]);
});

test("producer growth crawl handles empty target files", () => {
  assert.deepEqual(selectTargets({}, 30), []);
  assert.deepEqual(selectTargets({ tierA: [], tierBAcceleration: [] }, 30), []);
});

test("producer growth crawl summarizes missing diff reports safely", () => {
  const summary = summarizeDiff("not-a-real-file.json");

  assert.equal(summary.exists, false);
  assert.equal(summary.jobsFetched, 0);
  assert.equal(summary.remoteStrongMatches, 0);
  assert.equal(summary.strictMissionJobs, 0);
});
