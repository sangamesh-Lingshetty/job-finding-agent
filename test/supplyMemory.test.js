const assert = require("node:assert/strict");
const test = require("node:test");

const {
  createEmptyMemory,
  getSurfaceTier,
  getMissionSurfaceTier,
  jobFingerprint,
  markSurfaceCrawl,
  selectDueSurfaces,
  summarizeMemory,
  upsertCompany,
  upsertHiringSurface,
  upsertJobFingerprint,
  upsertRawJobSignal,
} = require("../scripts/lib/supplyMemory");
const { selectCacheEligibleJobs } = require("../scripts/lib/jobCacheWriter");
const { buildStages, buildSummary } = require("../scripts/run-fresh-job-signal-engine");
const { buildStages: buildDailySupplyStages } = require("../scripts/run-daily-supply-pipeline");
const {
  evaluateJob,
  isInvalidZeroJobSnapshot,
} = require("../scripts/run-supply-diff-crawler");

test("supply memory collapses company aliases onto canonical domains", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");

  upsertCompany(
    memory,
    {
      company: "Yuktee AI",
      domain: "https://www.yuktee.ai/careers",
      status: "pending_resolution",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "wellfound" },
  );
  upsertCompany(
    memory,
    {
      company: "yuktee.ai",
      domain: "yuktee.ai",
      status: "candidate",
    },
    { now: "2026-08-23T01:00:00.000Z", sourceType: "tavily" },
  );

  const companies = Object.values(memory.companyEntities);
  assert.equal(companies.length, 1);
  assert.equal(companies[0].canonicalDomain, "yuktee.ai");
  assert.equal(companies[0].status, "candidate");
  assert.deepEqual(companies[0].sourceTypes.sort(), ["tavily", "wellfound"]);
});

test("supply memory tracks official surfaces separately from raw job signals", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");

  upsertRawJobSignal(
    memory,
    {
      company: "Outmarket AI",
      title: "Software Engineer",
      location: "Remote India",
      url: "https://jobs.ashbyhq.com/outmarket/abc",
      source: "tavily_open_web_radar",
      atsType: "ashby",
      atsSlug: "outmarket",
      officialConfidence: 80,
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "tavily" },
  );

  const summary = summarizeMemory(memory);
  assert.equal(summary.companies, 1);
  assert.equal(summary.surfaces, 1);
  assert.equal(summary.rawJobSignals, 1);
  assert.equal(selectDueSurfaces(memory, { limit: 10 }).length, 1);
});

test("job fingerprint diff preserves first seen while updating last seen", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");
  const job = {
    company: "Crop.photo",
    title: "Software Developer",
    location: "Remote India",
    url: "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
  };

  const first = upsertJobFingerprint(memory, job, {
    now: "2026-08-23T00:00:00.000Z",
    runId: "one",
  });
  const second = upsertJobFingerprint(memory, job, {
    now: "2026-08-23T02:00:00.000Z",
    runId: "two",
  });

  assert.equal(first.isNew, true);
  assert.equal(second.isNew, false);
  assert.equal(memory.jobFingerprints[jobFingerprint(job)].firstSeenAt, "2026-08-23T00:00:00.000Z");
  assert.equal(memory.jobFingerprints[jobFingerprint(job)].lastSeenAt, "2026-08-23T02:00:00.000Z");
  assert.equal(memory.jobFingerprints[jobFingerprint(job)].timesSeen, 2);
});

test("surface producer health promotes useful official sources into tier A", () => {
  const memory = createEmptyMemory("2026-08-23T00:00:00.000Z");
  const producer = upsertHiringSurface(
    memory,
    {
      company: "JumpCloud",
      atsType: "lever",
      atsSlug: "jumpcloud",
      status: "verified",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "test" },
  );
  const neverChecked = upsertHiringSurface(
    memory,
    {
      company: "H1",
      atsType: "lever",
      atsSlug: "h1",
      status: "verified",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "test" },
  );
  const empty = upsertHiringSurface(
    memory,
    {
      company: "EmptyCo",
      atsType: "greenhouse",
      atsSlug: "emptyco",
      status: "candidate",
    },
    { now: "2026-08-23T00:00:00.000Z", sourceType: "test" },
  );

  markSurfaceCrawl(memory, producer.id, {
    now: "2026-08-23T04:00:00.000Z",
    status: "verified",
    jobCount: 8,
    newJobCount: 3,
    strongMatchCount: 2,
    remoteStrongMatchCount: 1,
    cacheEligibleCount: 1,
  });
  markSurfaceCrawl(memory, empty.id, {
    now: "2026-08-23T04:00:00.000Z",
    status: "candidate",
    failReason: "empty_or_no_fetchable_jobs",
    jobCount: 0,
  });

  assert.equal(getSurfaceTier(memory.hiringSurfaces[producer.id], "2026-08-23T05:00:00.000Z"), "A");
  assert.equal(getSurfaceTier(memory.hiringSurfaces[neverChecked.id], "2026-08-23T05:00:00.000Z"), "B");
  assert.equal(getSurfaceTier(memory.hiringSurfaces[empty.id], "2026-08-23T05:00:00.000Z"), "C");

  const due = selectDueSurfaces(memory, {
    limit: 3,
    now: "2026-08-23T09:00:00.000Z",
    tiered: true,
    tierIntervals: { A: 4, B: 24, C: 72 },
  });

  assert.equal(due[0].companyName, "JumpCloud");
  assert.equal(due[0].tier, "A");
  assert.equal(due[1].companyName, "H1");
  assert.equal(due[1].tier, "B");

  const summary = summarizeMemory(memory);
  assert.equal(summary.tierA, 1);
  assert.equal(summary.tierB, 1);
  assert.equal(summary.tierC, 1);
  assert.equal(summary.neverCheckedSurfaces, 1);
});

test("mission producer health prioritizes remote India early-career surfaces", () => {
  const memory = createEmptyMemory("2026-08-24T00:00:00.000Z");
  const missionProducer = upsertHiringSurface(
    memory,
    {
      company: "Remote Mission Co",
      atsType: "ashby",
      atsSlug: "remote-mission",
      status: "verified",
    },
    { now: "2026-08-24T00:00:00.000Z", sourceType: "test" },
  );
  const genericProducer = upsertHiringSurface(
    memory,
    {
      company: "Generic India Co",
      atsType: "workday",
      atsSlug: "generic.wd1.myworkdayjobs.com|generic|careers",
      status: "verified",
    },
    { now: "2026-08-24T00:00:00.000Z", sourceType: "test" },
  );

  markSurfaceCrawl(memory, genericProducer.id, {
    now: "2026-08-24T01:00:00.000Z",
    status: "verified",
    jobCount: 100,
    newJobCount: 25,
    strongMatchCount: 5,
    remoteStrongMatchCount: 0,
    cacheEligibleCount: 5,
  });
  markSurfaceCrawl(memory, missionProducer.id, {
    now: "2026-08-24T01:00:00.000Z",
    status: "verified",
    jobCount: 5,
    newJobCount: 2,
    strongMatchCount: 1,
    remoteStrongMatchCount: 1,
    cacheEligibleCount: 1,
    remoteEarlyCareerJobCount: 1,
    missionRemoteIndiaJobCount: 2,
    explicitExperienceFitJobCount: 1,
    fresh48hMissionJobCount: 1,
    missionStrongMatchCount: 1,
  });

  assert.equal(
    getMissionSurfaceTier(memory.hiringSurfaces[missionProducer.id], "2026-08-24T05:00:00.000Z"),
    "A",
  );
  assert.equal(
    memory.hiringSurfaces[missionProducer.id].missionStrongMatches30d,
    1,
  );

  const due = selectDueSurfaces(memory, {
    limit: 2,
    now: "2026-08-24T05:00:00.000Z",
    tiered: true,
    missionFirst: true,
    tierIntervals: { A: 4, B: 24, C: 72 },
  });

  assert.equal(due[0].companyName, "Remote Mission Co");
  assert.equal(due[0].missionTier, "A");
  assert.ok(due[0].missionProducerScore > 0);
});

test("fresh signal engine runs web radar before memory ingest and diff crawl", () => {
  const stages = buildStages({
    FRESH_SIGNAL_RUN_JOBSPIPE: "0",
    FRESH_SIGNAL_TAVILY_QUERY_LIMIT: "12",
  });
  const names = stages.map((stage) => stage.name);

  assert.deepEqual(names, [
    "wide_open_web_radar",
    "jobspipe_probe_optional",
    "supply_memory_ingest",
    "mission_queue_verification_batch",
    "mission_memory_verification_batch",
    "mission_producer_watchlist",
    "supply_memory_diff_crawl",
  ]);
  assert.equal(stages[1].skip, true);
  assert.equal(stages[0].env.WEB_DISCOVERY_DAILY_QUERY_LIMIT, "12");
  assert.equal(stages[3].env.SUPPLY_VERIFY_BATCH_SCOPE, "queue");
  assert.equal(stages[3].env.SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE, "80");
  assert.equal(stages[3].env.SUPPLY_VERIFY_BATCH_LIMIT, "30");
  assert.equal(stages[3].env.SUPPLY_VERIFY_BATCH_CRAWL, "1");
  assert.equal(stages[3].env.SUPPLY_VERIFY_BATCH_WRITE_CACHE, "1");
  assert.equal(stages[4].env.SUPPLY_VERIFY_BATCH_SCOPE, "memory");
  assert.equal(stages[4].env.SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE, "50");
  assert.equal(stages[4].env.SUPPLY_VERIFY_BATCH_LIMIT, "20");
  assert.equal(stages[6].env.SUPPLY_DIFF_WRITE_CACHE, "1");
  assert.equal(stages[6].env.SUPPLY_DIFF_SURFACE_LIMIT, "180");
  assert.equal(stages[6].env.SUPPLY_DIFF_CONCURRENCY, "4");
  assert.equal(stages[6].env.SUPPLY_DIFF_TIERED, "1");
  assert.equal(stages[6].env.SUPPLY_DIFF_MISSION_FIRST, "1");
  assert.equal(stages[6].env.SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS, "48");
});

test("daily supply pipeline starts with fresh signal cache bridge", () => {
  const original = {
    FRESH_SIGNAL_TAVILY_QUERY_LIMIT: process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT,
    DAILY_SUPPLY_DIFF_SURFACE_LIMIT: process.env.DAILY_SUPPLY_DIFF_SURFACE_LIMIT,
    DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS: process.env.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS,
  };

  try {
    delete process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT;
    process.env.DAILY_SUPPLY_DIFF_SURFACE_LIMIT = "75";
    process.env.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS = "3";
    const stages = buildDailySupplyStages();

    assert.equal(stages[0].name, "fresh_signal_engine");
    assert.equal(stages[0].env.FRESH_SIGNAL_WRITE_CACHE, "1");
    assert.equal(stages[0].env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT, "12");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_SURFACE_LIMIT, "75");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_CONCURRENCY, "4");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_TIERED, "1");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_MISSION_FIRST, "1");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS, "48");
    assert.equal(stages[0].env.FRESH_SIGNAL_DIFF_TIER_A_INTERVAL_HOURS, "3");
  } finally {
    if (original.FRESH_SIGNAL_TAVILY_QUERY_LIMIT === undefined) {
      delete process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT;
    } else {
      process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT = original.FRESH_SIGNAL_TAVILY_QUERY_LIMIT;
    }
    if (original.DAILY_SUPPLY_DIFF_SURFACE_LIMIT === undefined) {
      delete process.env.DAILY_SUPPLY_DIFF_SURFACE_LIMIT;
    } else {
      process.env.DAILY_SUPPLY_DIFF_SURFACE_LIMIT = original.DAILY_SUPPLY_DIFF_SURFACE_LIMIT;
    }
    if (original.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS === undefined) {
      delete process.env.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS;
    } else {
      process.env.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS =
        original.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS;
    }
  }
});

test("fresh signal engine does not report stale JobsPipe spend when probe is skipped", () => {
  const summary = buildSummary([
    {
      name: "jobspipe_probe_optional",
      skipped: true,
      ok: true,
    },
  ]);

  assert.equal(summary.jobsPipeProbe.skipped, true);
  assert.equal(summary.jobsPipeProbe.creditsUsed, 0);
  assert.equal(summary.jobsPipeProbe.rawJobs, 0);
});

test("diff crawler rejects all-zero multi-surface network snapshots", () => {
  const surfaces = Array.from({ length: 10 }, (_, index) => ({ id: `surface-${index}` }));
  const surfaceResults = surfaces.map((surface) => ({
    surfaceId: surface.id,
    status: "error",
    jobsFetched: 0,
    rows: [],
  }));

  assert.equal(isInvalidZeroJobSnapshot({ surfaces, surfaceResults, allRows: [] }), true);
  assert.equal(
    isInvalidZeroJobSnapshot({
      surfaces,
      surfaceResults,
      allRows: [{ job: { id: "job-1" } }],
    }),
    false,
  );
  assert.equal(
    isInvalidZeroJobSnapshot({
      surfaces: surfaces.slice(0, 2),
      surfaceResults: surfaceResults.slice(0, 2),
      allRows: [],
    }),
    false,
  );
});

test("diff freshness does not override an explicit stale posted date", () => {
  const verdict = evaluateJob(
    {
      title: "Software Engineer",
      company: "YipitData",
      location: "India Remote",
      posted: "2022-02-16",
      url: "https://job-boards.greenhouse.io/yipitdata/jobs/3947930",
      source: "ProductCompanyRadar",
      company_registry_status: "keep_watch",
      company_india_hiring: "verified",
      india_hiring_verified: true,
      company_remote_policy: "remote_india_verified",
      description: "Early-career software engineer role.",
    },
    { wasNew: true },
  );

  assert.equal(verdict.firstSeenFresh, false);
  assert.equal(verdict.postedFresh, false);
  assert.equal(verdict.strongMatch, false);
  assert.equal(verdict.rejectionReason, "not_fresh_by_posted_or_first_seen");
});

test("cache writer selects only strict India freshness-eligible jobs", () => {
  const now = new Date().toISOString();
  const freshRemoteIndia = {
    id: "supply-memory-crop-photo-software-developer",
    title: "Software Developer",
    company: "Crop.photo",
    location: "Remote / India",
    url: "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
    source: "ProductCompanyRadar",
    company_registry_status: "keep_watch",
    company_india_hiring: "verified",
    company_remote_policy: "india_only_until_verified",
    india_hiring_verified: true,
    description: "Remote India software engineer role for 1-3 years.",
    first_seen: now,
  };
  const staleExplicit = {
    ...freshRemoteIndia,
    id: "supply-memory-stale",
    title: "Backend Engineer",
    url: "https://jobs.workable.com/view/stale",
    posted: "2020-01-01",
    first_seen: now,
  };
  const foreignOnly = {
    ...freshRemoteIndia,
    id: "supply-memory-foreign",
    title: "Frontend Developer",
    location: "Remote - United States",
    url: "https://jobs.workable.com/view/foreign",
    company_india_hiring: "unverified",
    india_hiring_verified: false,
    description: "Remote US only. Must be based in the United States.",
  };
  const { jobs, report } = selectCacheEligibleJobs(
    [freshRemoteIndia, staleExplicit, foreignOnly],
    now,
  );

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, freshRemoteIndia.id);
  assert.equal(report.strictIndiaJobs, 2);
  assert.equal(report.freshnessEligibleJobs, 1);
  assert.equal(report.rejected.location, 1);
  assert.equal(report.rejected.freshness, 1);
});
