const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildGoldSourceResolverReport,
  buildResolverRow,
} = require("../scripts/build-gold-source-resolver-report");

test("gold source resolver ranks Telegram verified winners before generic queue rows", () => {
  const dailyReport = {
    finalPreview: {
      count: 3,
      dailyDelivery: {
        count: 1,
        directCount: 0,
        verifiedSourceTopUpCount: 1,
        jobs: [
          {
            company: "Matrix Requirements",
            title: "Full Stack Engineer",
            location: "Remote India",
            source: "WellfoundVerifiedResearch",
            workMode: "remote",
            posted: "2026-08-01",
          },
        ],
      },
      jobs: [],
    },
    registry: {
      approvedFetchableCompanies: 70,
      gapTo500: 430,
    },
  };
  const backtraceReport = {
    queue: [
      {
        company: "Other Co",
        title: "Software Engineer",
        location: "Remote India",
        posted: "2026-08-01",
        priorityScore: 210,
        source: "WellfoundVerifiedResearch",
        searchQueries: ['"Other Co" careers "Software Engineer"'],
      },
      {
        company: "Matrix Requirements",
        title: "Full Stack Engineer",
        location: "Remote India",
        posted: "2026-08-01",
        priorityScore: 210,
        source: "WellfoundVerifiedResearch",
        searchQueries: ['"Matrix Requirements" careers "Full Stack Engineer"'],
      },
    ],
  };

  const report = buildGoldSourceResolverReport({
    dailyReport,
    backtraceReport,
    generatedAt: "2026-08-03T00:00:00.000Z",
  });

  assert.equal(report.topGoldTargets[0].company, "Matrix Requirements");
  assert.equal(report.summary.telegramWinnerRows, 1);
  assert.equal(report.currentSupply.telegramVerifiedSourceJobs, 1);
});

test("gold source resolver blocks board-only rows from direct promotion", () => {
  const row = buildResolverRow(
    {
      company: "TrickCV",
      title: "Software Engineer",
      location: "Remote India / Worldwide",
      posted: "2026-08-01",
      source: "WellfoundVerifiedResearch",
      roleUrl: "https://wellfound.com/jobs/example",
      directAtsCandidates: [],
      officialDiscoveryUrls: [],
      searchQueries: ['"TrickCV" careers "Software Engineer"'],
    },
    new Map(),
  );

  assert.equal(row.action, "find_official_careers_or_supported_ats");
  assert.equal(row.promotionAllowedNow, false);
  assert.match(row.promotionBlockedReason, /official company\/ATS proof/);
});

test("gold source resolver allows only supported direct ATS candidates to scout", () => {
  const row = buildResolverRow(
    {
      company: "Direct Co",
      title: "Software Engineer I",
      location: "Remote India",
      posted: "2026-08-01",
      source: "WellfoundVerifiedResearch",
      directAtsCandidates: [
        {
          atsType: "lever",
          atsSlug: "directco",
          evidence: "https://jobs.lever.co/directco",
        },
      ],
      officialDiscoveryUrls: [],
    },
    new Map(),
  );

  assert.equal(row.action, "scout_supported_direct_ats_now");
  assert.equal(row.promotionAllowedNow, true);
  assert.equal(row.promotionBlockedReason, "");
});
