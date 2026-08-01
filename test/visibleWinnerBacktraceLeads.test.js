const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildResearchIndex,
  buildVisibleWinnerBacktraceLeads,
} = require("../scripts/build-visible-winner-backtrace-leads");

test("visible winner backtrace lead builder targets exact preview winners", () => {
  const report = buildVisibleWinnerBacktraceLeads({
    generatedAt: "2026-08-01T00:00:00.000Z",
    scoreboard: {
      verifiedBackup: {
        visibleBacktraceTargets: [
          {
            company: "TrickCV",
            title: "Software Engineer",
            location: "Remote India / Worldwide",
            posted: "2026-07-29",
            source: "WellfoundVerifiedResearch",
            url: "https://wellfound.com/jobs/4144645-software-engineer",
            score: 100,
            inOfficialBacktraceQueue: false,
          },
          {
            company: "Matrix Requirements",
            title: "Full Stack Engineer - Spring Boot + React",
            location: "Remote India",
            posted: "2026-07-30",
            source: "WellfoundVerifiedResearch",
            url: "https://wellfound.com/jobs/3976865-full-stack-engineer-spring-boot-react",
            score: 100,
            inOfficialBacktraceQueue: true,
          },
        ],
      },
    },
    researchRows: [
      {
        company: "TrickCV",
        title: "Software Engineer",
        location: "Remote India / Worldwide",
        posted: "2026-07-29",
        source: "WellfoundVerifiedResearch",
        url: "https://wellfound.com/jobs/4144645-software-engineer",
        description:
          "Wellfound verified research. Remote only, hires remotely everywhere, no experience required. AI job-search product role building backend APIs and React.",
      },
    ],
  });

  assert.equal(report.activeDeliveryChanged, false);
  assert.equal(report.summary.visibleTargets, 2);
  assert.equal(report.summary.leadsWritten, 2);
  assert.equal(report.summary.alreadyQueued, 1);
  assert.equal(report.summary.missingFromOfficialQueue, 1);
  const trickCv = report.leads.find((lead) => lead.company === "TrickCV");
  assert.ok(trickCv);
  assert.match(trickCv.description, /no experience required/);
  assert.deepEqual(trickCv.reasons, [
    "visible-preview-winner",
    "verified-source-gate-passed",
    "strict-india-or-remote-india",
    "needs-direct-ats-backtrace",
  ]);
});

test("visible winner research index supports company-only fallback evidence", () => {
  const index = buildResearchIndex([
    {
      company: "SWARA AI",
      title: "Software Developer",
      url: "https://wellfound.com/jobs/4475642-software-developer",
      description: "Wellfound verified research. No experience required.",
    },
  ]);

  assert.equal(index.get("swara ai").company, "SWARA AI");
});
