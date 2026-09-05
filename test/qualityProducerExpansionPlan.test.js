const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildCrawlTargets,
  buildManualVerificationQueue,
  buildReport,
  buildVerificationTargets,
  manualLeadToVerificationCandidate,
  scoreCrawlSurface,
  scoreVerificationCandidate,
  shouldExpandWatchlistForCrawl,
  watchlistForPlan,
} = require("../scripts/build-quality-producer-expansion-plan");
const {
  createEmptyMemory,
  upsertHiringSurface,
} = require("../scripts/lib/supplyMemory");

test("quality producer plan ranks mission producers before broad producers", () => {
  const mission = {
    surfaceId: "ats:ashby:mission",
    company: "MissionCo",
    atsType: "ashby",
    status: "verified",
    bucket: "mission_watch",
    producerScore: 80,
    missionProducerScore: 120,
    missionRemoteIndiaJobs30d: 4,
    explicitExperienceFitJobs30d: 3,
    remoteStrongMatches30d: 1,
  };
  const broad = {
    surfaceId: "ats:workday:broad",
    company: "BroadCo",
    atsType: "workday",
    status: "verified",
    bucket: "general_verified",
    producerScore: 200,
    missionProducerScore: 0,
    missionRemoteIndiaJobs30d: 0,
    explicitExperienceFitJobs30d: 0,
  };

  assert.ok(scoreCrawlSurface(mission) > scoreCrawlSurface(broad));

  const targets = buildCrawlTargets({ rows: [broad, mission], strictRows: [] });
  assert.equal(targets[0].company, "MissionCo");
});

test("quality producer plan expands stale narrow watchlist from supply memory", () => {
  const memory = createEmptyMemory("2026-09-04T00:00:00.000Z");
  for (const name of ["Mission One", "Mission Two", "Mission Three"]) {
    const surface = upsertHiringSurface(
      memory,
      {
        company: name,
        atsType: "ashby",
        atsSlug: name.toLowerCase().replace(/\s+/g, "-"),
        status: "verified",
      },
      { now: "2026-09-04T00:00:00.000Z", sourceType: "test" },
    );
    surface.qualifiedJobs30d = 1;
  }

  const staleWatchlist = {
    summary: { officialSurfaces: 3, watchlistRows: 1 },
    rows: [{ surfaceId: "old-only", status: "verified", company: "Old Only" }],
    strictRows: [],
  };
  const plan = watchlistForPlan(staleWatchlist, { memory, crawlLimit: 3 });
  const report = buildReport({
    watchlist: staleWatchlist,
    expansion: { queues: { needsNetworkVerification: [], needsAtsResolution: [] } },
    dailyQuality: {},
    sourceHealth: {},
    manualDiscovery: {},
    memory,
  });

  assert.equal(shouldExpandWatchlistForCrawl(staleWatchlist, 3), true);
  assert.equal(plan.diagnostics.watchlistExpandedFromMemory, true);
  assert.equal(plan.watchlist.rows.length, 3);
  assert.equal(report.diagnostics.watchlistExpandedFromMemory, true);
  assert.equal(report.crawlTargets.length, 3);
});

test("quality producer plan prioritizes remote/product official candidates", () => {
  const remoteProduct = {
    name: "Remote Product",
    atsType: "ashby",
    atsSlug: "remote-product",
    priority: 1,
    remoteIndiaConfidence: "high",
    source: "remote-india-product-ats-candidates.json",
    discoveryEvidence: "Remote India Software Engineer 0-4 role evidence.",
  };
  const generic = {
    name: "Generic Corp",
    atsType: "workday",
    atsSlug: "generic",
    priority: 3,
    remoteIndiaConfidence: "unverified",
    source: "global-india-exact-ats-candidates.json",
    discoveryEvidence: "India careers page.",
  };

  assert.ok(scoreVerificationCandidate(remoteProduct) > scoreVerificationCandidate(generic));

  const targets = buildVerificationTargets({
    queues: { needsNetworkVerification: [generic, remoteProduct] },
  });
  assert.equal(targets[0].company, "Remote Product");
});

test("quality producer plan promotes manual remote official ATS leads into verification targets", () => {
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
        officialSource: {
          isOfficialCandidate: true,
          atsType: "ashby",
          atsSlug: "outmarket",
        },
        remoteEvidence: { status: "remote_india", reason: "explicit_remote_india" },
        roleEvidence: true,
        confidence: 90,
      },
      {
        company: "Noisy Board",
        title: "Software Engineer",
        location: "Remote India",
        url: "https://example.com/jobs/software-engineer",
        decision: "resolve_company_careers",
        officialSource: {
          isOfficialCandidate: false,
          atsType: "unknown",
          atsSlug: "",
        },
        remoteEvidence: { status: "remote_india", reason: "explicit_remote_india" },
        roleEvidence: true,
      },
    ],
  };

  const manualQueue = buildManualVerificationQueue(manualDiscovery);
  assert.equal(manualQueue.length, 1);
  assert.equal(manualQueue[0].name, "Outmarket");

  const targets = buildVerificationTargets(
    {
      queues: {
        needsNetworkVerification: [
          {
            name: "Generic Corp",
            atsType: "workday",
            atsSlug: "generic",
            priority: 3,
            remoteIndiaConfidence: "unverified",
            source: "companyRegistry",
            discoveryEvidence: "India careers page.",
          },
        ],
      },
    },
    manualDiscovery,
  );

  assert.equal(targets[0].company, "Outmarket");
  assert.equal(targets[0].target, "outmarket");
  assert.match(targets[0].reason, /manual\/API official ATS lead/);
});

test("manual verification queue uses all structured official candidates, not only the display shortlist", () => {
  const manualDiscovery = {
    nextOfficialCandidates: [
      {
        company: "Shortlist Only",
        decision: "official_ats_candidate",
        officialSource: { isOfficialCandidate: true, atsType: "lever", atsSlug: "shortlist-only" },
        remoteEvidence: { status: "remote_india" },
        roleEvidence: true,
      },
    ],
    leads: [
      {
        company: "Hidden Current Lead",
        title: "Full Stack Builder",
        location: "India Remote",
        url: "https://jobs.lever.co/current/role-id",
        source: "live_web_incident",
        notes: "India Remote Full Stack role from current live web check.",
        decision: "official_ats_candidate",
        officialSource: { isOfficialCandidate: true, atsType: "lever", atsSlug: "current" },
        remoteEvidence: { status: "remote_india" },
        roleEvidence: true,
        confidence: 90,
      },
      {
        company: "Rejected Lead",
        decision: "reject_role_evidence",
        officialSource: { isOfficialCandidate: true, atsType: "greenhouse", atsSlug: "rejected" },
        remoteEvidence: { status: "remote_india" },
        roleEvidence: false,
      },
    ],
  };

  const queue = buildManualVerificationQueue(manualDiscovery);

  assert.equal(queue.length, 1);
  assert.equal(queue[0].company, "Hidden Current Lead");
  assert.equal(queue[0].atsSlug, "current");
});

test("manual verification candidates require official ATS, remote evidence, and role evidence", () => {
  assert.equal(
    manualLeadToVerificationCandidate({
      company: "Missing Role",
      decision: "official_ats_candidate",
      officialSource: { isOfficialCandidate: true, atsType: "lever", atsSlug: "missing-role" },
      remoteEvidence: { status: "remote_india" },
      roleEvidence: false,
    }),
    null,
  );

  assert.equal(
    manualLeadToVerificationCandidate({
      company: "Missing Remote",
      decision: "official_ats_candidate",
      officialSource: { isOfficialCandidate: true, atsType: "lever", atsSlug: "missing-remote" },
      remoteEvidence: { status: "missing" },
      roleEvidence: true,
    }),
    null,
  );
});

test("quality producer report is report-only and emits safe commands", () => {
  const report = buildReport({
    watchlist: {
      summary: { strictProducerRows: 1, missionStrongProducers: 0 },
      rows: [],
      strictRows: [
        {
          surfaceId: "ats:lever:jump",
          company: "JumpCloud",
          atsType: "lever",
          status: "verified",
          bucket: "remote_strong",
          producerScore: 300,
          missionProducerScore: 700,
          remoteStrongMatches30d: 5,
          missionRemoteIndiaJobs30d: 27,
        },
      ],
    },
    expansion: {
      summary: { approvedFetchableCompanies: 133, supportedCandidatesAwaitingVerification: 10, needsAtsResolution: 2 },
      queues: {
        needsNetworkVerification: [],
        needsAtsResolution: [],
      },
    },
    dailyQuality: {
      registry: { approvedFetchableCompanies: 133 },
      gates: { scanned: 100, indiaFreshnessPassed: 20, zeroToFourPassed: 5 },
      finalPreview: { count: 5, dailyDelivery: { count: 5 }, workModeCounts: { remote: 2 } },
    },
    sourceHealth: { summary: {} },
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
  });

  assert.equal(report.activeDeliveryChanged, false);
  assert.match(report.safeCommands.join("\n"), /SUPPLY_DIFF_WRITE_CACHE='0'/);
  assert.equal(report.crawlTargets[0].company, "JumpCloud");
  assert.equal(report.currentTruth.manualRemoteOfficialCandidates, 1);
  assert.equal(report.verificationTargets[0].company, "PeopleGrove");
});
