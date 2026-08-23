const test = require("node:test");
const assert = require("node:assert/strict");

const {
  asCandidate,
  buildExpansionReport,
  classifyCandidate,
  hasSupportedAts,
} = require("../scripts/build-verified-company-expansion-report");
const {
  createEmptyMemory,
  markSurfaceCrawl,
  upsertHiringSurface,
  upsertJobFingerprint,
} = require("../scripts/lib/supplyMemory");

function buildFixtureReport(options) {
  return buildExpansionReport({
    includeSupplyMemory: false,
    ...options,
  });
}

test("500 expansion report keeps live companies separate from candidates", () => {
  const report = buildFixtureReport({
    targetApprovedFetchable: 5,
    watchlist: [
      {
        name: "Live Co",
        atsType: "greenhouse",
        atsSlug: "liveco",
        registryStatus: "keep_watch",
        indiaHiring: "verified",
      },
      {
        name: "Second Live",
        atsType: "workday",
        atsSlug: "second.wd5.myworkdayjobs.com|second|External",
        registryStatus: "keep_watch",
        indiaHiring: "verified",
      },
    ],
    repoAtsCandidates: [],
    seedCandidates: [
      asCandidate(
        {
          name: "Live Co",
          atsType: "greenhouse",
          atsSlug: "liveco",
        },
        "fixture",
      ),
      asCandidate(
        {
          name: "New Workday",
          atsType: "workday",
          atsSlug: "new.wd5.myworkdayjobs.com|new|External",
        },
        "fixture",
      ),
    ],
    roleFirstRows: [],
    earlyCareerRows: [],
  });

  assert.equal(report.summary.approvedFetchableCompanies, 2);
  assert.equal(report.summary.gapToTarget, 3);
  assert.equal(report.summary.needsNetworkVerification, 1);
  assert.equal(report.summary.alreadyLiveDuplicates, 1);
  assert.equal(report.queues.needsNetworkVerification[0].name, "New Workday");
});

test("500 expansion report does not treat raw aggregator leads as verified supply", () => {
  const report = buildFixtureReport({
    targetApprovedFetchable: 1,
    watchlist: [],
    repoAtsCandidates: [],
    seedCandidates: [],
    roleFirstRows: [],
    earlyCareerRows: [
      asCandidate(
        {
          name: "Raw Lead",
          action: "verify_official_direct_ats_before_promotion",
          producerScore: 100,
          juniorJobs: 3,
        },
        "fixture-raw",
        "raw_job_lead",
      ),
    ],
  });

  assert.equal(report.summary.approvedFetchableCompanies, 0);
  assert.equal(report.summary.supportedCandidatesAwaitingVerification, 0);
  assert.equal(report.summary.needsAtsResolution, 1);
  assert.equal(report.queues.needsAtsResolution[0].name, "Raw Lead");
});

test("prior junior producer proof only creates a manual review queue", () => {
  const report = buildFixtureReport({
    targetApprovedFetchable: 1,
    watchlist: [],
    repoAtsCandidates: [],
    seedCandidates: [],
    roleFirstRows: [
      asCandidate(
        {
          name: "Junior Producer",
          atsType: "keka",
          atsSlug: "junior.keka.com|id|default",
          nextAction: "keep_high_priority_junior_producer",
          producerScore: 250,
        },
        "fixture-report",
        "network_report",
      ),
    ],
    earlyCareerRows: [],
  });

  assert.equal(report.summary.approvedFetchableCompanies, 0);
  assert.equal(report.summary.promotionReviewCandidates, 1);
  assert.equal(report.summary.needsNetworkVerification, 0);
  assert.equal(report.queues.readyForManualPromotionReview[0].name, "Junior Producer");
});

test("expansion queue preserves remote evidence for direct-source-first discovery", () => {
  const report = buildFixtureReport({
    targetApprovedFetchable: 1,
    watchlist: [],
    repoAtsCandidates: [],
    seedCandidates: [
      asCandidate(
        {
          name: "Remote Seed",
          atsType: "ashby",
          atsSlug: "remote-seed",
          remoteIndiaConfidence: "high",
          discoveryEvidence: "Official Ashby role labelled Remote India.",
        },
        "fixture-seed",
        "exact_seed",
      ),
    ],
    roleFirstRows: [],
    earlyCareerRows: [],
  });

  const row = report.queues.needsNetworkVerification[0];

  assert.equal(row.name, "Remote Seed");
  assert.equal(row.remoteIndiaConfidence, "high");
  assert.equal(row.discoveryEvidence, "Official Ashby role labelled Remote India.");
});

test("candidate classification requires a supported direct source", () => {
  assert.equal(
    hasSupportedAts({ name: "Good", atsType: "oracle_cloud", atsSlug: "host|CX" }),
    true,
  );
  assert.equal(
    hasSupportedAts({ name: "Rippling Good", atsType: "rippling", atsSlug: "oneorigin" }),
    true,
  );
  assert.equal(
    hasSupportedAts({ name: "Missing", atsType: "unknown", atsSlug: "" }),
    false,
  );

  const status = classifyCandidate(
    asCandidate({ name: "Missing" }, "fixture"),
    { names: new Set(), ats: new Set() },
  );

  assert.equal(status.status, "needs_ats_resolution");
});

test("removed MVP sources stay out of the network verification queue", () => {
  const report = buildFixtureReport({
    targetApprovedFetchable: 1,
    watchlist: [
      {
        name: "Removed Source",
        atsType: "greenhouse",
        atsSlug: "removed",
        registryStatus: "remove_mvp",
        remotePolicy: "reject_for_mvp",
      },
    ],
    repoAtsCandidates: [],
    seedCandidates: [],
    roleFirstRows: [],
    earlyCareerRows: [],
  });

  assert.equal(report.summary.needsNetworkVerification, 0);
  assert.equal(report.summary.blockedOrRejected, 1);
  assert.equal(report.queues.blockedOrRejected[0].name, "Removed Source");
});

test("supply memory verified producers enter the promotion review queue", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");
  const surface = upsertHiringSurface(
    memory,
    {
      company: "Memory Producer",
      atsType: "lever",
      atsSlug: "memoryproducer",
      status: "verified",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "test" },
  );
  upsertJobFingerprint(
    memory,
    {
      company: "Memory Producer",
      title: "Software Engineer I",
      location: "India Remote",
      url: "https://jobs.lever.co/memoryproducer/job-1",
      posted: "2026-08-23",
    },
    {
      now: "2026-08-23T01:00:00.000Z",
      surfaceId: surface.id,
      verdict: { strongMatch: true, score: 100 },
    },
  );
  markSurfaceCrawl(memory, surface.id, {
    now: "2026-08-23T01:00:00.000Z",
    status: "verified",
    jobCount: 4,
    newJobCount: 1,
    strongMatchCount: 1,
    remoteStrongMatchCount: 1,
    cacheEligibleCount: 1,
  });

  const report = buildExpansionReport({
    targetApprovedFetchable: 2,
    watchlist: [],
    repoAtsCandidates: [],
    seedCandidates: [],
    roleFirstRows: [],
    earlyCareerRows: [],
    supplyMemory: memory,
  });

  assert.equal(report.summary.memoryVerifiedSurfaces, 1);
  assert.equal(report.summary.memoryPromotionCandidates, 1);
  assert.equal(report.summary.combinedApprovedOrMemoryVerifiedSources, 1);
  assert.equal(report.summary.gapToTargetAfterMemoryPromotion, 1);
  assert.equal(report.summary.supportedCandidatesAlreadyInMemory, 1);
  assert.equal(report.summary.supportedCandidatesMissingFromMemory, 0);
  assert.equal(report.supplyMemory.promotionCandidates[0].name, "Memory Producer");
  assert.equal(report.supplyMemory.promotionCandidates[0].sampleJobs[0].strongMatch, true);
});

test("supply memory blocks staffing-style sources from promotion review", () => {
  const status = classifyCandidate(
    asCandidate(
      {
        name: "Smart Working Solutions",
        atsType: "lever",
        atsSlug: "smart-working-solutions",
        nextAction: "supply_memory_verified_producer",
      },
      "supplyMemory",
      "supply_memory",
    ),
    { names: new Set(), ats: new Set() },
  );

  assert.equal(status.status, "blocked_removed_or_rejected");
  assert.match(status.reason, /staffing\/client-delivery/);
});
