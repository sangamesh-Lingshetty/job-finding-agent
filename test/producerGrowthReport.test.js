const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildProducerGrowthReport,
  experienceLane,
  isUsefulJob,
  locationLane,
  tierForSurface,
} = require("../scripts/build-producer-growth-report");

test("producer growth classifies useful remote and hybrid jobs", () => {
  const now = "2026-09-05T08:00:00.000Z";
  const remoteJob = {
    title: "Software Engineer I",
    posted: "2026-09-05",
    lastVerdict: {
      radarCandidate: true,
      strongMatch: true,
      locationStatus: "india_remote_verified",
      experienceFitStatus: "experience_verified",
    },
  };
  const hybridJob = {
    title: "Backend Engineer",
    firstSeenAt: "2026-09-05T07:00:00.000Z",
    lastVerdict: {
      radarCandidate: true,
      strongMatch: true,
      locationStatus: "india_hybrid_verified",
      experienceFitStatus: "open_level",
    },
  };

  assert.equal(locationLane(remoteJob), "remote");
  assert.equal(locationLane(hybridJob), "hybrid");
  assert.equal(experienceLane(remoteJob), "verified_early");
  assert.equal(experienceLane(hybridJob), "open_level");
  assert.equal(isUsefulJob(remoteJob, now), true);
  assert.equal(isUsefulJob(hybridJob, now), true);
});

test("producer growth rejects onsite jobs from useful Remote/Hybrid target", () => {
  const onsiteJob = {
    posted: "2026-09-05",
    lastVerdict: {
      strongMatch: true,
      locationStatus: "india_onsite_verified",
      experienceFitStatus: "experience_verified",
    },
  };

  assert.equal(locationLane(onsiteJob), "onsite");
  assert.equal(isUsefulJob(onsiteJob, "2026-09-05T08:00:00.000Z"), false);
});

test("producer growth supply usefulness does not depend on one user's strong-match score", () => {
  const supplyQualifiedJob = {
    title: "Backend Engineer",
    location: "Remote India",
    posted: "2026-09-05",
    lastVerdict: {
      radarCandidate: true,
      strongMatch: false,
      locationStatus: "india_remote_verified",
      experienceFitStatus: "open_level",
    },
  };
  const weakSupplyJob = {
    title: "Senior Backend Engineer",
    location: "Remote India",
    posted: "2026-09-05",
    lastVerdict: {
      radarCandidate: true,
      strongMatch: true,
      locationStatus: "india_remote_verified",
      experienceFitStatus: "experience_rejected",
    },
  };

  assert.equal(isUsefulJob(supplyQualifiedJob, "2026-09-05T08:00:00.000Z"), true);
  assert.equal(isUsefulJob(weakSupplyJob, "2026-09-05T08:00:00.000Z"), false);
});

test("producer growth does not promote Tier B from profile strong-match alone", () => {
  assert.equal(
    tierForSurface({
      usefulRemoteHybridJobs7d: 0,
      remoteIndiaJobs30d: 0,
      hybridIndiaJobs30d: 0,
      earlyCareerJobs30d: 0,
      strongJobs30d: 3,
    }),
    "C",
  );
});

test("producer growth tiers proven useful producers as Tier A", () => {
  assert.equal(
    tierForSurface({
      usefulRemoteHybridJobs7d: 2,
      usefulFresh48hJobs: 0,
      missionStrongMatches30d: 0,
      fresh48hMissionJobs30d: 0,
    }),
    "A",
  );
  assert.equal(
    tierForSurface({
      usefulRemoteHybridJobs7d: 0,
      remoteIndiaJobs30d: 1,
      hybridIndiaJobs30d: 0,
      earlyCareerJobs30d: 0,
      strongJobs30d: 0,
    }),
    "B",
  );
  assert.equal(tierForSurface({}), "C");
});

test("producer growth report ranks official surfaces and counts useful supply", () => {
  const memory = {
    companyEntities: {
      "name:alpha": { id: "name:alpha", name: "Alpha" },
      "name:beta": { id: "name:beta", name: "Beta" },
    },
    hiringSurfaces: {
      "ats:ashby:a": {
        id: "ats:ashby:a",
        companyId: "name:alpha",
        companyName: "Alpha",
        atsType: "ashby",
        atsSlug: "alpha",
        status: "verified",
      },
      "ats:lever:b": {
        id: "ats:lever:b",
        companyId: "name:beta",
        companyName: "Beta",
        atsType: "lever",
        atsSlug: "beta",
        status: "candidate",
      },
    },
    jobFingerprints: {
      one: {
        surfaceId: "ats:ashby:a",
        company: "Alpha",
        title: "Software Engineer I",
        location: "Remote India",
        posted: "2026-09-05",
        lastSeenAt: "2026-09-05T08:00:00.000Z",
        lastVerdict: {
          radarCandidate: true,
          strongMatch: true,
          locationStatus: "india_remote_verified",
          experienceFitStatus: "experience_verified",
          score: 92,
        },
      },
      two: {
        surfaceId: "ats:lever:b",
        company: "Beta",
        title: "Senior Engineer",
        location: "India",
        posted: "2026-09-05",
        lastSeenAt: "2026-09-05T08:00:00.000Z",
        lastVerdict: {
          radarCandidate: true,
          strongMatch: false,
          locationStatus: "india_onsite_verified",
          experienceFitStatus: "experience_rejected",
          score: 10,
        },
      },
    },
  };

  const report = buildProducerGrowthReport({ memory });

  assert.equal(report.summary.officialSurfaces, 2);
  assert.equal(report.summary.usefulRemoteHybridFresh7dJobs, 1);
  assert.equal(report.summary.usefulRemoteFresh7dJobs, 1);
  assert.equal(report.summary.successToday, false);
  assert.equal(report.tierA[0].company, "Alpha");
});
