const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildBacktraceReport,
  buildCutshortCompanyLeads,
  seedTargets,
} = require("../scripts/run-cutshort-company-backtrace");

test("Cutshort company backtrace converts candidates into company-specific leads", () => {
  const leads = buildCutshortCompanyLeads([
    {
      name: "Tradelab Software Private Limited",
      domain: "tradelab.in",
      homepage: "https://tradelab.in",
      categories: ["fintech", "b2b"],
      jobs: 28,
      missionScore: 115,
      evidence: ["domain_available", "product_type"],
    },
    {
      name: "Tradelab Software Private Limited",
      domain: "tradelab.in",
      homepage: "https://tradelab.in",
      missionScore: 80,
    },
  ]);

  assert.equal(leads.length, 1);
  assert.equal(leads[0].company, "Tradelab Software Private Limited");
  assert.equal(leads[0].source, "cutshort_company_signal");
  assert.equal(leads[0].title, "Software Engineer");
  assert.match(leads[0].location, /Remote India/);
  assert.match(leads[0].notes, /cutshortJobs=28/);
});

test("Cutshort company backtrace resolves only official supported ATS seeds", async () => {
  const leads = buildCutshortCompanyLeads([
    {
      name: "Yuktee AI",
      domain: "yuktee.ai",
      homepage: "https://yuktee.ai",
      missionScore: 100,
    },
  ]);

  const report = await buildBacktraceReport({
    leads,
    limit: 1,
    maxResults: 5,
    search: async () => ({
      results: [
        {
          title: "Software Engineer at Yuktee AI",
          url: "https://jobs.ashbyhq.com/yuktee-ai/software-engineer",
          content: "Yuktee AI is hiring Remote India software engineers.",
        },
        {
          title: "Yuktee AI jobs on Cutshort",
          url: "https://cutshort.io/company/yuktee-ai",
          content: "Platform listing.",
        },
      ],
    }),
    writeSeeds: false,
    runVerify: false,
  });

  assert.equal(report.summary.cutshortLeadsLoaded, 1);
  assert.equal(report.summary.cutshortLeadsSearched, 1);
  assert.equal(report.summary.uniqueSeedCandidates, 1);
  assert.equal(report.seedCandidates[0].name, "Yuktee AI");
  assert.equal(report.seedCandidates[0].atsType, "ashby");
  assert.equal(report.verification.attempted, false);
});

test("Cutshort company backtrace targets the resolved batch only", () => {
  assert.deepEqual(
    seedTargets([
      { name: "A", atsSlug: "company-a" },
      { name: "B", careersUrl: "https://jobs.lever.co/company-b" },
      { name: "A duplicate", atsSlug: "company-a" },
    ]),
    ["company-a", "B"],
  );
});
