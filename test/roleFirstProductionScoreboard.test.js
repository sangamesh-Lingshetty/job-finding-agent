const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildProductionScoreboard,
  buildVisibleBacktraceTargets,
  getDeliveryStatus,
  mergeOfficialBacktraceQueues,
} = require("../scripts/build-role-first-production-scoreboard");

function makeDailyQuality(overrides = {}) {
  return {
    targetUser: {
      role: "Software Engineer",
      experience: "0-4",
      location: "India / Remote",
    },
    registry: {
      approvedFetchableCompanies: 68,
      gapTo500: 432,
    },
    gates: {
      scanned: 640,
      indiaFreshnessPassed: 103,
      zeroToFourPassed: 25,
      rejectedSeniorNoisy: 78,
    },
    repairQueue: {
      fetchFailuresCount: 0,
    },
    companyStats: [
      {
        company: "SaaS Labs",
        atsType: "kula",
        directJobs: 19,
        indiaFreshnessPassed: 4,
        profilePassed: 1,
        decision: "pass",
      },
    ],
    verifiedGrowth: {
      returnedJobs: 17,
      bySource: {
        WellfoundVerifiedResearch: 17,
      },
    },
    finalPreview: {
      count: 10,
      workModeCounts: {
        remote: 10,
        hybrid: 0,
        onsite: 0,
        other: 0,
      },
      applyToday: [],
      strongMatch: [],
      exploreOlder: [],
      verifiedBackup: [
        {
          company: "Matrix Requirements",
          title: "Full Stack Engineer - Spring Boot + React",
          location: "Remote India",
          posted: "today",
          source: "WellfoundVerifiedResearch",
          lane: "Verified Source",
          score: 100,
          workMode: "remote",
          url: "https://wellfound.com/company/matrix-requirements/jobs/1",
        },
      ],
      dailyDelivery: {
        minimumTarget: 3,
        count: 3,
        meetsMinimum: true,
        directCount: 0,
        verifiedSourceTopUpCount: 3,
        workModeCounts: {
          remote: 3,
          hybrid: 0,
          onsite: 0,
          other: 0,
        },
        jobs: [
          {
            company: "Matrix Requirements",
            title: "Full Stack Engineer - Spring Boot + React",
            location: "Remote India",
            posted: "today",
            source: "WellfoundVerifiedResearch",
            lane: "Verified Source",
            score: 100,
            workMode: "remote",
          },
        ],
      },
    },
    ...overrides,
  };
}

test("production scoreboard classifies verified-source delivery as a direct gap", () => {
  const status = getDeliveryStatus(makeDailyQuality());

  assert.equal(status.target, 3);
  assert.equal(status.count, 3);
  assert.equal(status.meetsMinimum, true);
  assert.equal(status.directCount, 0);
  assert.equal(status.verifiedSourceTopUpCount, 3);
  assert.equal(status.status, "verified_source_floor_met_direct_gap");
});

test("production scoreboard turns visible verified source jobs into backtrace targets", () => {
  const targets = buildVisibleBacktraceTargets(makeDailyQuality(), {
    queue: [
      {
        company: "Matrix Requirements",
        title: "Full Stack Engineer - Spring Boot + React",
        nextAction: "find_official_company_careers_or_ats",
        priorityScore: 230,
        reason: "visible_remote_verified_backup",
        searchQueries: [
          '"Matrix Requirements" careers "Full Stack Engineer"',
          '"Matrix Requirements" jobs remote India',
        ],
      },
    ],
  });

  assert.equal(targets.length, 1);
  assert.equal(targets[0].company, "Matrix Requirements");
  assert.equal(targets[0].inOfficialBacktraceQueue, true);
  assert.equal(targets[0].nextAction, "find_official_company_careers_or_ats");
  assert.equal(targets[0].priorityScore, 230);
});

test("production scoreboard gives the correct next decision for the current launch gap", () => {
  const report = buildProductionScoreboard({
    dailyQuality: makeDailyQuality(),
    officialBacktrace: {
      queue: [
        {
          company: "Matrix Requirements",
          title: "Full Stack Engineer - Spring Boot + React",
          nextAction: "find_official_company_careers_or_ats",
          priorityScore: 230,
        },
      ],
    },
    expansionReport: {
      summary: {
        supportedCandidatesAwaitingVerification: 592,
        gapToTarget: 432,
      },
    },
    visibleWinnerBacktrace: {},
    generatedAt: "2026-08-01T00:00:00.000Z",
  });

  assert.equal(report.summary.previewJobs, 10);
  assert.equal(report.summary.deliveryFloorMet, true);
  assert.equal(report.summary.directDeliveryJobs, 0);
  assert.equal(report.summary.verifiedSourceDeliveryJobs, 3);
  assert.equal(report.summary.visibleVerifiedBacktraceTargets, 1);
  assert.equal(
    report.decision,
    "Delivery works because verified startup sources carry it today. Launchable, while direct moat work focuses on official backtrace for visible winners.",
  );
  assert.ok(
    report.nextCommands.some((command) => command.includes("npm run radar:scout")),
  );
  assert.ok(
    report.nextCommands.some((command) =>
      command.includes("npm run junior:visible-backtrace"),
    ),
  );
});

test("production scoreboard merges the targeted visible-winner queue before broad queue rows", () => {
  const dailyQuality = makeDailyQuality();
  dailyQuality.finalPreview.verifiedBackup.push({
    company: "TrickCV",
    title: "Software Engineer",
    location: "Remote India / Worldwide",
    posted: "2026-07-29",
    source: "WellfoundVerifiedResearch",
    lane: "Verified Source",
    score: 100,
    workMode: "remote",
    url: "https://wellfound.com/jobs/4144645-software-engineer",
  });

  const report = buildProductionScoreboard({
    dailyQuality,
    officialBacktrace: {
      queue: [
        {
          company: "Matrix Requirements",
          title: "Full Stack Engineer - Spring Boot + React",
          nextAction: "find_official_company_careers_or_ats",
          priorityScore: 230,
        },
      ],
    },
    visibleWinnerBacktrace: {
      queue: [
        {
          company: "TrickCV",
          title: "Software Engineer",
          nextAction: "find_official_careers_url_or_supported_ats",
          priorityScore: 210,
        },
      ],
    },
    expansionReport: {
      summary: {
        supportedCandidatesAwaitingVerification: 592,
        gapToTarget: 432,
      },
    },
    generatedAt: "2026-08-01T00:00:00.000Z",
  });

  assert.equal(report.summary.officialBacktraceQueueCompanies, 2);
  assert.equal(report.summary.baseOfficialBacktraceQueueCompanies, 1);
  assert.equal(report.summary.visibleWinnerOfficialBacktraceQueueCompanies, 1);
  assert.equal(report.summary.visibleVerifiedBacktraceTargets, 2);
  assert.equal(report.summary.visibleTargetsAlreadyQueued, 2);
  assert.equal(report.officialBacktrace.topQueue[0].company, "TrickCV");
});

test("official backtrace queue merge dedupes identical company and title rows", () => {
  const merged = mergeOfficialBacktraceQueues(
    {
      queue: [
        {
          company: "Matrix Requirements",
          title: "Full Stack Engineer - Spring Boot + React",
          priorityScore: 230,
        },
      ],
    },
    {
      queue: [
        {
          company: "Matrix Requirements",
          title: "Full Stack Engineer - Spring Boot + React",
          priorityScore: 10,
        },
        {
          company: "PNEUMA",
          title: "Full Stack Engineer Intern",
          priorityScore: 210,
        },
      ],
    },
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].priorityScore, 230);
  assert.equal(merged[1].company, "PNEUMA");
});
