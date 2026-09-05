const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildCandidatePool,
  buildVerificationBatch,
  candidateMissionSignals,
  candidateSurfaceId,
  prioritizeCandidatePool,
} = require("../scripts/run-supply-verification-batch");
const {
  createEmptyMemory,
  loadMemory,
  upsertHiringSurface,
} = require("../scripts/lib/supplyMemory");

function fixtureExpansionReport() {
  return {
    queues: {
      needsNetworkVerification: [
        {
          name: "New Ashby Producer",
          atsType: "ashby",
          atsSlug: "new-ashby-producer",
          priority: 1,
          source: "fixture",
          sourceKind: "exact_seed",
          sourceAction: "verify_official_direct_ats_before_promotion",
          reason: "needs live official fetch",
          discoveryEvidence: "Remote India engineering evidence.",
        },
        {
          name: "Memory Verified Not Live",
          atsType: "lever",
          atsSlug: "memory-verified-not-live",
          priority: 1,
          source: "supplyMemory",
          sourceKind: "supply_memory",
          status: "verified",
          reason: "verified in memory but not static radar",
        },
        {
          name: "Unsupported Lead",
          atsType: "unknown",
          atsSlug: "",
          priority: 3,
          source: "fixture",
        },
      ],
    },
  };
}

function tempMemoryPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-supply-batch-"));
  return path.join(dir, "state.json");
}

test("verification batch builds separate pools for queue and memory rows", () => {
  const report = fixtureExpansionReport();

  const queuePool = buildCandidatePool(report, { scope: "queue" });
  const memoryPool = buildCandidatePool(report, { scope: "memory" });
  const allPool = buildCandidatePool(report, { scope: "all" });

  assert.deepEqual(
    queuePool.map((row) => row.name),
    ["New Ashby Producer"],
  );
  assert.deepEqual(
    memoryPool.map((row) => row.name),
    ["Memory Verified Not Live"],
  );
  assert.deepEqual(
    allPool.map((row) => row.name),
    ["New Ashby Producer", "Memory Verified Not Live"],
  );
});

test("verification batch remembers selected official surfaces without crawling by default", () => {
  const memoryPath = tempMemoryPath();
  const report = buildVerificationBatch({
    expansionReport: fixtureExpansionReport(),
    manualDiscovery: {},
    memoryPath,
    limit: 1,
    scope: "queue",
    crawl: false,
  });
  const memory = loadMemory(memoryPath);
  const selected = fixtureExpansionReport().queues.needsNetworkVerification[0];
  const surfaceId = candidateSurfaceId(selected);

  assert.equal(report.summary.candidatePool, 1);
  assert.equal(report.summary.selected, 1);
  assert.equal(report.summary.surfacesAdded, 1);
  assert.equal(report.summary.companiesAdded, 1);
  assert.equal(report.summary.newlyRemembered, 1);
  assert.equal(report.diff.attempted, false);
  assert.equal(report.selected[0].target, surfaceId);
  assert.equal(report.selected[0].sourceTarget, "new-ashby-producer");
  assert.ok(memory.hiringSurfaces[surfaceId]);
  assert.equal(memory.hiringSurfaces[surfaceId].status, "watch");
});

test("verification batch prioritizes missing queue surfaces before already remembered ones", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");
  upsertHiringSurface(
    memory,
    {
      company: "Known Queue Producer",
      atsType: "ashby",
      atsSlug: "known-queue-producer",
      status: "verified",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "test" },
  );
  const candidates = [
    {
      name: "Known Queue Producer",
      atsType: "ashby",
      atsSlug: "known-queue-producer",
      source: "fixture",
    },
    {
      name: "Missing Queue Producer",
      atsType: "lever",
      atsSlug: "missing-queue-producer",
      source: "fixture",
    },
  ];

  const prioritized = prioritizeCandidatePool(memory, candidates, "missing_first");

  assert.deepEqual(
    prioritized.map((candidate) => candidate.name),
    ["Missing Queue Producer", "Known Queue Producer"],
  );
});

test("verification batch ranks mission evidence before generic queue rows", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");
  const candidates = [
    {
      name: "Generic Global Board",
      atsType: "lever",
      atsSlug: "generic-global-board",
      source: "companyRegistry",
      remoteIndiaConfidence: "unverified",
      indiaHiring: "unverified",
      discoveryEvidence: "General SaaS company.",
    },
    {
      name: "Remote India Junior Producer",
      atsType: "pyjamahr",
      atsSlug: "remote-india-junior-producer",
      source: "remote-india-product-ats-candidates.json",
      remoteIndiaConfidence: "high",
      indiaHiring: "possible",
      remotePolicy: "india_or_global_ok",
      discoveryEvidence:
        "Remote India Associate Software Engineer role with 1-3 years experience.",
    },
  ];

  const prioritized = prioritizeCandidatePool(memory, candidates, "missing_first", {
    missionFirst: true,
  });

  assert.equal(prioritized[0].name, "Remote India Junior Producer");
  assert.ok(candidateMissionSignals(prioritized[0]).score > candidateMissionSignals(prioritized[1]).score);
});

test("verification batch can filter to high mission-score candidates only", () => {
  const report = {
    queues: {
      needsNetworkVerification: [
        {
          name: "Generic Global Board",
          atsType: "lever",
          atsSlug: "generic-global-board",
          source: "companyRegistry",
          remoteIndiaConfidence: "unverified",
          indiaHiring: "unverified",
        },
        {
          name: "Remote India Junior Producer",
          atsType: "pyjamahr",
          atsSlug: "remote-india-junior-producer",
          source: "remote-india-product-ats-candidates.json",
          remoteIndiaConfidence: "high",
          indiaHiring: "possible",
          remotePolicy: "india_or_global_ok",
          discoveryEvidence:
            "Remote India Associate Software Engineer role with 1-3 years experience.",
        },
      ],
    },
  };

  const pool = buildCandidatePool(report, { scope: "queue", minMissionScore: 80 });

  assert.deepEqual(
    pool.map((candidate) => candidate.name),
    ["Remote India Junior Producer"],
  );
});

test("verification batch includes manual remote discovery official ATS leads", () => {
  const report = fixtureExpansionReport();
  const manualDiscovery = {
    nextOfficialCandidates: [
      {
        company: "Outmarket",
        title: "Software Engineer",
        location: "Remote India",
        url: "https://jobs.ashbyhq.com/outmarket/10a2487a-1594-4400-8404-9ad2e96eb253",
        source: "tavily_web_discovery",
        notes: "Remote India Software Engineer role.",
        decision: "official_ats_candidate",
        officialSource: { isOfficialCandidate: true, atsType: "ashby", atsSlug: "outmarket" },
        remoteEvidence: { status: "remote_india", reason: "explicit_remote_india" },
        roleEvidence: true,
        confidence: 90,
      },
    ],
  };

  const pool = buildCandidatePool(report, {
    scope: "queue",
    manualDiscovery,
    targets: new Set(["outmarket"]),
  });

  assert.equal(pool.length, 1);
  assert.equal(pool[0].name, "Outmarket");
});

test("verification batch can remember targeted manual remote discovery leads", () => {
  const memoryPath = tempMemoryPath();
  const report = buildVerificationBatch({
    expansionReport: fixtureExpansionReport(),
    manualDiscovery: {
      nextOfficialCandidates: [
        {
          company: "PeopleGrove",
          title: "Full-Stack NodeJS Software Engineer (Remote)",
          location: "India / Remote",
          url: "https://jobs.lever.co/peoplegrove/461060bb-e5f7-425e-a7a4-adb4e7b92465",
          source: "tavily_web_discovery",
          decision: "official_ats_candidate",
          officialSource: { isOfficialCandidate: true, atsType: "lever", atsSlug: "peoplegrove" },
          remoteEvidence: { status: "remote_india", reason: "explicit_remote_india" },
          roleEvidence: true,
          confidence: 90,
        },
      ],
    },
    memoryPath,
    limit: 1,
    scope: "queue",
    targets: new Set(["peoplegrove"]),
    crawl: false,
  });
  const memory = loadMemory(memoryPath);

  assert.equal(report.summary.candidatePool, 1);
  assert.equal(report.summary.selected, 1);
  assert.equal(report.selected[0].name, "PeopleGrove");
  assert.equal(report.selected[0].sourceTarget, "peoplegrove");
  assert.ok(memory.hiringSurfaces[report.selected[0].surfaceId]);
});

test("verification batch can target memory-verified-not-live rows only", () => {
  const memoryPath = tempMemoryPath();
  const report = buildVerificationBatch({
    expansionReport: fixtureExpansionReport(),
    manualDiscovery: {},
    memoryPath,
    limit: 5,
    scope: "memory",
    crawl: false,
  });
  const memory = loadMemory(memoryPath);

  assert.equal(report.summary.candidatePool, 1);
  assert.equal(report.selected[0].name, "Memory Verified Not Live");
  assert.equal(report.selected[0].status, "verified");
  assert.equal(Object.values(memory.hiringSurfaces)[0].status, "verified");
});
