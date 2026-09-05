const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildReportFromInputs,
  classifyMissionJobs,
} = require("../scripts/build-mission-proof-report");

test("mission proof passes only fresh remote-first jobs with early or mid experience", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const strongMatches = [
    {
      title: "Backend Engineer",
      company: "Remote One",
      location: "Remote India",
      locationStatus: "india_remote_verified",
      experience: "mid",
      score: 100,
      firstSeenAt: "2026-08-24T05:00:00.000Z",
      url: "https://jobs.ashbyhq.com/remote-one/backend",
    },
    {
      title: "Software Engineer I",
      company: "Remote Two",
      location: "India Remote",
      locationStatus: "india_remote_verified",
      experience: "early",
      score: 90,
      firstSeenAt: "2026-08-24T04:00:00.000Z",
      url: "https://jobs.lever.co/remote-two/software-i",
    },
    {
      title: "Full Stack Engineer",
      company: "Global Three",
      location: "Global, India eligible",
      locationStatus: "global_india_eligible",
      experience: "mid",
      score: 88,
      firstSeenAt: "2026-08-24T03:00:00.000Z",
      url: "https://job-boards.greenhouse.io/global-three/jobs/1",
    },
    {
      title: "Associate Software Engineer",
      company: "Remote Four",
      location: "Remote India",
      locationStatus: "india_remote_verified",
      experience: "early",
      score: 86,
      firstSeenAt: "2026-08-24T02:00:00.000Z",
      url: "https://jobs.keka.com/remote-four/associate",
    },
    {
      title: "Software Engineer",
      company: "Hybrid Backup",
      location: "Bengaluru Hybrid",
      locationStatus: "india_hybrid_verified",
      experience: "early",
      score: 86,
      firstSeenAt: "2026-08-24T01:00:00.000Z",
      url: "https://example.com/hybrid",
    },
  ];

  const report = buildReportFromInputs({
    diff: {
      generatedAt,
      summary: {
        surfacesChecked: 120,
        jobsFetched: 500,
        newFingerprints: 40,
        remoteStrongMatches: 4,
        cacheSavedJobs: 20,
      },
      strongMatches,
    },
    freshSignal: {
      summary: {
        webRadar: {
          queriesRun: 12,
          promoteCandidates: 3,
        },
      },
    },
    deliveryGate: {
      delivery: {
        usersWithSendableNow: 10,
        indiaTelegramUsers: 10,
        totalSendableNow: 40,
        totalAlreadySentRejected: 5,
      },
    },
    history: { days: [] },
  });

  assert.equal(report.status, "pass");
  assert.equal(report.summary.missionNewToday, 4);
  assert.equal(report.summary.remoteFirstStrong, 4);
  assert.equal(report.summary.currentPassStreakDays, 1);
});

test("mission proof blocks remote open-level jobs from mission count", () => {
  const generatedAt = new Date().toISOString();
  const firstSeenAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const mission = classifyMissionJobs(
    [
      {
        title: "Software Engineer",
        company: "Open Remote",
        location: "Remote India",
        locationStatus: "india_remote_verified",
        experience: "unknown",
        score: 100,
        firstSeenAt,
        url: "https://jobs.ashbyhq.com/open-remote/software",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.remoteFirst.length, 1);
  assert.equal(mission.missionNewToday.length, 0);
  assert.equal(mission.backupRemoteOpenLevel.length, 1);

  const report = buildReportFromInputs({
    diff: {
      generatedAt,
      summary: {
        surfacesChecked: 120,
        remoteStrongMatches: 1,
      },
      strongMatches: mission.remoteFirst,
    },
    history: { days: [] },
  });

  assert.equal(report.status, "blocked");
  assert.deepEqual(report.bottlenecks, [
    "crawl_throughput",
    "remote_source_mix",
    "new_remote_mission_supply",
    "experience_proof_risk",
  ]);
});

test("mission proof rejects stale source-posted jobs even when first seen today", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const mission = classifyMissionJobs(
    [
      {
        title: "Software Engineer",
        company: "Stale Remote",
        location: "Remote India",
        locationStatus: "india_remote_verified",
        experience: "early",
        experienceFitStatus: "experience_verified",
        score: 100,
        posted: "2026-08-16T06:00:00.000Z",
        sourcePostedAt: "2026-08-16T06:00:00.000Z",
        firstSeenAt: "2026-08-24T05:30:00.000Z",
        url: "https://jobs.ashbyhq.com/stale-remote/software",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.missionNewToday.length, 0);
  assert.equal(mission.stalePostedMissionRejects.length, 1);

  const report = buildReportFromInputs({
    diff: {
      generatedAt,
      summary: {
        surfacesChecked: 120,
        remoteStrongMatches: 1,
      },
      strongMatches: mission.remoteFirst,
    },
    history: { days: [] },
  });

  assert.equal(report.status, "blocked");
  assert.ok(report.bottlenecks.includes("mission_source_freshness"));
});

test("mission proof treats source-posted jobs within 48 hours as valid mission supply", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const mission = classifyMissionJobs(
    [
      {
        title: "Software Engineer I",
        company: "Weekly Fresh Remote",
        location: "Remote India",
        locationStatus: "india_remote_verified",
        experience: "early",
        experienceFitStatus: "experience_verified",
        score: 100,
        posted: "2026-08-23T06:00:00.000Z",
        sourcePostedAt: "2026-08-23T06:00:00.000Z",
        firstSeenAt: "2026-08-24T05:30:00.000Z",
        url: "https://jobs.ashbyhq.com/weekly-fresh/software-i",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.missionNewToday.length, 1);
  assert.equal(mission.stalePostedMissionRejects.length, 0);
});

test("mission proof keeps one-week source-posted jobs out of strict mission proof", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const mission = classifyMissionJobs(
    [
      {
        title: "Software Engineer I",
        company: "Weekly Backup Remote",
        location: "Remote India",
        locationStatus: "india_remote_verified",
        experience: "early",
        experienceFitStatus: "experience_verified",
        score: 100,
        posted: "2026-08-18T06:00:00.000Z",
        sourcePostedAt: "2026-08-18T06:00:00.000Z",
        firstSeenAt: "2026-08-24T05:30:00.000Z",
        url: "https://jobs.ashbyhq.com/weekly-backup/software-i",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.missionNewToday.length, 0);
  assert.equal(mission.stalePostedMissionRejects.length, 1);
  assert.equal(mission.remoteStrongMissionMisses[0].missReason, "STALE");
});

test("mission proof rejects internships from strict mission count", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const mission = classifyMissionJobs(
    [
      {
        title: "Software Engineer Intern",
        company: "Intern Remote",
        location: "Remote India",
        locationStatus: "india_remote_verified",
        experience: "early",
        experienceFitStatus: "experience_verified",
        score: 100,
        posted: "2026-08-24T05:00:00.000Z",
        sourcePostedAt: "2026-08-24T05:00:00.000Z",
        firstSeenAt: "2026-08-24T05:30:00.000Z",
        url: "https://jobs.ashbyhq.com/intern-remote/software-intern",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.missionNewToday.length, 0);
  assert.equal(mission.remoteStrongMissionMisses[0].missReason, "INTERNSHIP");
});

test("mission proof keeps no-restriction remote as backup instead of mission count", () => {
  const generatedAt = "2026-08-24T06:00:00.000Z";
  const mission = classifyMissionJobs(
    [
      {
        title: "Backend Engineer",
        company: "Worldwide Backup",
        location: "Remote",
        locationStatus: "no_restriction_remote",
        experience: "mid",
        experienceFitStatus: "experience_verified",
        score: 100,
        firstSeenAt: "2026-08-24T05:30:00.000Z",
        url: "https://jobs.lever.co/worldwide-backup/backend",
      },
    ],
    generatedAt,
  );

  assert.equal(mission.remoteFirst.length, 1);
  assert.equal(mission.backupNoRestrictionRemote.length, 1);
  assert.equal(mission.missionNewToday.length, 0);
});
