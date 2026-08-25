const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildWatchlist,
  bucketForSurface,
  rankRows,
} = require("../scripts/build-mission-producer-watchlist");
const {
  createEmptyMemory,
  upsertHiringSurface,
} = require("../scripts/lib/supplyMemory");

test("mission producer watchlist buckets active mission producers first", () => {
  assert.equal(
    bucketForSurface({
      missionStrongMatches30d: 1,
      fresh48hMissionJobs30d: 0,
    }),
    "mission_active",
  );
  assert.equal(
    bucketForSurface({
      missionRemoteIndiaJobs30d: 2,
      explicitExperienceFitJobs30d: 1,
    }),
    "mission_watch",
  );
  assert.equal(
    bucketForSurface({
      remoteIndiaJobs30d: 1,
    }),
    "remote_strong",
  );
});

test("mission producer watchlist ranking prefers mission producers over generic strong sources", () => {
  const ranked = rankRows([
    {
      company: "Generic Strong",
      bucket: "strong_india_0_4",
      producerScore: 200,
      missionProducerScore: 0,
    },
    {
      company: "Remote Mission",
      bucket: "mission_active",
      producerScore: 50,
      missionProducerScore: 80,
    },
  ]);

  assert.equal(ranked[0].company, "Remote Mission");
});

test("mission producer watchlist emits exact strict crawl targets", () => {
  const memory = createEmptyMemory("2026-08-24T00:00:00.000Z");
  const missionSurface = upsertHiringSurface(
    memory,
    {
      company: "Mission Producer",
      atsType: "lever",
      atsSlug: "mission-producer",
      status: "verified",
    },
    { now: "2026-08-24T00:00:00.000Z", sourceType: "test" },
  );
  missionSurface.missionStrongMatches30d = 1;
  missionSurface.missionProducerScore = 90;
  const genericSurface = upsertHiringSurface(
    memory,
    {
      company: "Generic Producer",
      atsType: "ashby",
      atsSlug: "generic-producer",
      status: "verified",
    },
    { now: "2026-08-24T00:00:00.000Z", sourceType: "test" },
  );
  genericSurface.qualifiedJobs30d = 3;

  const report = buildWatchlist({
    memoryPath: "",
    limit: 10,
    strictLimit: 5,
    memory,
  });

  assert.equal(report.strictRows[0].company, "Mission Producer");
  assert.deepEqual(report.strictScanTargets, [missionSurface.id]);
});
