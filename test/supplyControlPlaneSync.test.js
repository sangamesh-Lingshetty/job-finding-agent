const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildReport,
  buildSyncPayloads,
  discoveredJobRowFromSignal,
  sourceResolutionRow,
  surfaceRow,
} = require("../scripts/sync-supply-control-plane");

test("supply control plane sync maps memory into table payloads", () => {
  const memory = {
    companyEntities: {
      "domain:example.com": {
        id: "domain:example.com",
        name: "Example",
        canonicalDomain: "example.com",
        status: "verified",
        sourceTypes: ["product_company_radar"],
        firstSeenAt: "2026-08-25T00:00:00.000Z",
      },
    },
    hiringSurfaces: {
      "ats:ashby:abc": {
        id: "ats:ashby:abc",
        companyId: "domain:example.com",
        companyName: "Example",
        atsType: "ashby",
        atsSlug: "example",
        url: "https://jobs.ashbyhq.com/example?utm_source=x",
        status: "verified",
        producerScore: 91,
        missionProducerScore: 63,
        tier: "A",
        missionTier: "B",
        missionRemoteIndiaJobs30d: 3,
        explicitExperienceFitJobs30d: 2,
        fresh48hMissionJobs30d: 1,
        missionStrongMatches30d: 1,
      },
    },
    jobFingerprints: {
      "job:1": {
        id: "job:1",
        surfaceId: "ats:ashby:abc",
        company: "Example",
        title: "Software Engineer I",
        location: "Remote India",
        url: "https://jobs.ashbyhq.com/example/role",
        posted: "2026-08-25",
        status: "active",
        timesSeen: 2,
        lastVerdict: {
          radarCandidate: true,
          indiaValid: true,
          postedFresh: true,
          profileFit: true,
          strongMatch: true,
          score: 100,
          tier: "Strong",
          locationStatus: "india_remote_verified",
          rejectionReason: "",
        },
      },
    },
    rawJobSignals: {
      "signal:1": {
        id: "signal:1",
        company: "Example",
        title: "Example jobs",
        location: "Remote India",
        url: "https://jobs.ashbyhq.com/example",
        source: "tavily_web_discovery",
        decision: "official_ats_candidate",
        officialConfidence: 90,
        surfaceId: "ats:ashby:abc",
      },
    },
    crawlRuns: [
      {
        id: "run:1",
        startedAt: "2026-08-25T01:00:00.000Z",
        finishedAt: "2026-08-25T01:01:00.000Z",
        surfacesChecked: 1,
        jobsFetched: 4,
        newJobs: 1,
        strongMatches: 1,
      },
    ],
  };

  const payloads = buildSyncPayloads({
    memory,
    generatedAt: "2026-08-25T02:00:00.000Z",
  });

  assert.equal(payloads.supply_companies.length, 1);
  assert.equal(payloads.supply_hiring_surfaces.length, 1);
  assert.equal(payloads.supply_job_fingerprints.length, 1);
  assert.equal(payloads.supply_discovered_jobs.length, 2);
  assert.equal(payloads.supply_job_verdicts.length, 1);
  assert.equal(payloads.supply_crawl_runs.length, 1);
  assert.equal(payloads.supply_source_resolution_queue.length, 1);
  assert.equal(payloads.supply_producer_scores.length, 1);

  assert.equal(payloads.supply_hiring_surfaces[0].surface_key, "ats:ashby:abc");
  assert.equal(payloads.supply_hiring_surfaces[0].normalized_url, "https://jobs.ashbyhq.com/example");
  assert.equal(payloads.supply_producer_scores[0].score_date, "2026-08-25");
  assert.equal(payloads.supply_discovered_jobs[1].india_status, "india_remote_verified");
  assert.equal(payloads.supply_job_verdicts[0].status, "passed");
  assert.equal(payloads.supply_source_resolution_queue[0].action, "verify_resolved_surface");
});

test("supply control plane sync keeps dry run report-only by default", async () => {
  const report = await buildReport({
    memory: {
      companyEntities: {},
      hiringSurfaces: {},
      jobFingerprints: {},
      rawJobSignals: {},
      crawlRuns: [],
    },
    writeDb: false,
  });

  assert.equal(report.activeDeliveryChanged, false);
  assert.equal(report.config.writeDb, false);
  assert.equal(report.skippedReason, "dry_run");
});

test("supply control plane row helpers preserve mission producer fields", () => {
  const row = surfaceRow({
    id: "ats:lever:abc",
    companyName: "RemoteCo",
    atsType: "lever",
    atsSlug: "remoteco",
    url: "https://jobs.lever.co/remoteco",
    missionProducerScore: 120,
    missionStrongMatches30d: 2,
    recentCrawls: [{ at: "2026-08-25T00:00:00.000Z", missionStrongMatchCount: 2 }],
  });

  assert.equal(row.mission_producer_score, 120);
  assert.equal(row.mission_strong_matches_30d, 2);
  assert.equal(row.recent_crawls.length, 1);
});

test("source resolution rows remain queue data, not job cache data", () => {
  const row = sourceResolutionRow({
    id: "signal:company",
    company: "Lead School",
    url: "https://cutshort.io/company/lead-school",
    source: "cutshort_company_signal",
    decision: "platform_lead",
    rejectReason: "platform_url_needs_official_company_careers_resolution",
  });

  assert.equal(row.queue_key, "signal:company");
  assert.equal(row.status, "candidate");
  assert.equal(row.action, "resolve_official_source");
  assert.equal(row.reject_reason, "platform_url_needs_official_company_careers_resolution");
});

test("discovered job signal rows expose source-resolution loss points", () => {
  const row = discoveredJobRowFromSignal({
    id: "signal:lost",
    company: "NoisyCo",
    title: "Remote Software Engineer",
    location: "Remote India",
    url: "https://wellfound.com/company/noisyco/jobs",
    source: "wellfound_platform_lead",
    decision: "platform_lead",
    rejectReason: "platform_url_needs_official_company_careers_resolution",
  });

  assert.equal(row.discovered_job_key, "signal:lost");
  assert.equal(row.resolution_status, "needs_resolution");
  assert.equal(row.rejection_reason, "platform_url_needs_official_company_careers_resolution");
});
