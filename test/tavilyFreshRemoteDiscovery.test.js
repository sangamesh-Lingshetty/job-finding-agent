const assert = require("node:assert/strict");
const test = require("node:test");

const {
  DEFAULT_QUERIES,
  buildDefaultQueries,
  buildDiscoveryReport,
  classifySearchResult,
  collectTavilyResults,
  rotateQueries,
  rowsFromExistingReport,
  selectQueries,
} = require("../scripts/build-tavily-fresh-remote-discovery");
const { classifyLead } = require("../scripts/build-manual-remote-source-discovery");
const { toManualLead } = require("../scripts/handoff-tavily-discovery-leads");

test("web discovery daily query limit is respected", () => {
  const queries = ["one", "two", "three", "four"];
  assert.deepEqual(selectQueries(queries, 2), ["one", "two"]);
  assert.deepEqual(selectQueries(queries, 0), []);
});

test("default Tavily queries stay official-source-first and avoid senior/platform spend", () => {
  const text = DEFAULT_QUERIES.join("\n").toLowerCase();

  assert.equal(/senior|staff|principal/.test(text), false);
  assert.equal(/wellfound|cutshort|hirist|instahyre/.test(text), false);
  assert.equal(DEFAULT_QUERIES.every((query) => query.startsWith("site:")), true);
  assert.equal(DEFAULT_QUERIES.length >= 200, true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("jobs.ashbyhq.com") && query.includes('"Founding Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("jobs.ashbyhq.com") && query.includes('"AI Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("jobs.lever.co") && query.includes('"Backend Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("jobs.workable.com/view") && query.includes('"Remote India"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("jobs.pyjamahr.com") && query.includes('"0 - 2 years"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("myworkdayjobs.com") && query.includes('"Associate Software Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("oraclecloud.com") && query.includes('"Software Engineer I"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes("keka.com") && query.includes('"Frontend Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes('"Graduate Software Engineer"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes('"1-3 years"')), true);
  assert.equal(DEFAULT_QUERIES.some((query) => query.includes('"2-4 years"')), true);
  assert.equal(buildDefaultQueries().length, DEFAULT_QUERIES.length);
});

test("open web radar can rotate default query batches without losing coverage", () => {
  const queries = ["q1", "q2", "q3", "q4", "q5"];

  assert.deepEqual(rotateQueries(queries, 2), ["q3", "q4", "q5", "q1", "q2"]);
  assert.deepEqual(selectQueries(queries, 2, { rotate: true, offset: 3 }), ["q4", "q5"]);
});

test("default Tavily query order interleaves ATS families for small credit budgets", () => {
  const batch = selectQueries(DEFAULT_QUERIES, 12, { rotate: false });
  const hosts = new Set(
    batch
      .map((query) => query.match(/^site:([^\s]+)/)?.[1] || "")
      .filter(Boolean),
  );

  assert.equal(hosts.size >= 8, true);
  assert.equal(hosts.has("jobs.ashbyhq.com"), true);
  assert.equal(hosts.has("jobs.lever.co"), true);
  assert.equal(hosts.has("jobs.pyjamahr.com"), true);
  assert.equal(hosts.has("jobs.workable.com/view"), true);
  assert.equal(
    batch.every((query) =>
      /Associate Software Engineer|Junior Software Engineer|SDE I|SDE 1|Software Engineer I|Graduate Software Engineer|Software Engineer Intern|0 - 2 years|1-3 years|2-4 years/.test(
        query,
      ),
    ),
    true,
  );
});

test("official ATS URLs are classified as promote candidates only with role and remote evidence", () => {
  const result = {
    title: "Software Engineer - Remote India",
    url: "https://jobs.lever.co/example/abc123",
    content: "Remote India role for 1-3 years building backend APIs.",
  };
  const classified = classifySearchResult(result);

  assert.equal(classified.type, "official_ats");
  assert.equal(classified.decision, "promote_candidate");
  assert.equal(classified.atsType, "lever");
  assert.equal(classified.atsSlug, "example");
});

test("official ATS classifier accepts India-based remote snippets from Tavily", () => {
  const classified = classifySearchResult({
    title: "PeopleGrove - Full-Stack NodeJS Software Engineer (Remote)",
    url: "https://jobs.lever.co/peoplegrove/461060bb-e5f7-425e-a7a4-adb4e7b92465",
    content:
      "Mumbai Metropolitan Region Engineering / Full Time (Remote). This posting is for an India-based engineer.",
  });

  assert.equal(classified.type, "official_ats");
  assert.equal(classified.decision, "promote_candidate");
  assert.equal(classified.remoteIndiaEvidence, true);
});

test("official ATS classifier promotes PyjamaHR remote India job pages", () => {
  const classified = classifySearchResult({
    title: "AI Platform Engineer (India - Remote)",
    url: "https://jobs.pyjamahr.com/dwell/ai-platform-engineer",
    content: "Engineering Remote India 1 - 8 years Python backend AI platform role.",
  });

  assert.equal(classified.type, "official_ats");
  assert.equal(classified.decision, "promote_candidate");
  assert.equal(classified.atsType, "pyjamahr");
  assert.equal(classified.atsSlug, "dwell");
  assert.equal(classified.remoteIndiaEvidence, true);
});

test("official ATS classifier treats public Workable view pages as exact JSON-LD leads", () => {
  const url =
    "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo";
  const classified = classifySearchResult({
    title: "Software Developer | Crop.photo",
    url,
    content: "Remote Software Developer in India. React and Node role for 1-3 years.",
  });

  assert.equal(classified.type, "official_ats");
  assert.equal(classified.decision, "promote_candidate");
  assert.equal(classified.atsType, "official_jsonld");
  assert.equal(classified.atsSlug, url);
  assert.equal(classified.remoteIndiaEvidence, true);
});

test("official ATS classifier keeps Workday remote type onsite rows out of promotion", () => {
  const classified = classifySearchResult({
    title: "ASSOCIATE SOFTWARE ENGINEER - Myworkdayjobs.com",
    url: "https://lnw.wd5.myworkdayjobs.com/LightWonderExternalCareers/job/Bangalore-India/ASSOCIATE-SOFTWARE-ENGINEER_R322506",
    content: "Apply remote type Onsite locations Bangalore, India time.",
  });

  assert.equal(classified.type, "official_ats");
  assert.equal(classified.decision, "review");
  assert.equal(classified.remoteEvidence, false);
});

test("platform, company careers, and aggregator URLs are classified safely", () => {
  assert.equal(
    classifySearchResult({
      title: "SDE Intern Remote India",
      url: "https://wellfound.com/jobs/123-sde-intern",
      content: "Remote India software internship.",
    }).type,
    "wellfound",
  );
  assert.equal(
    classifySearchResult({
      title: "Associate Software Engineer Remote India",
      url: "https://example.ai/careers/associate-software-engineer",
      content: "Remote India software role.",
    }).type,
    "company_careers",
  );
  const aggregator = classifySearchResult({
    title: "Software Engineer",
    url: "https://www.linkedin.com/jobs/view/123",
    content: "Remote India",
  });
  assert.equal(aggregator.type, "aggregator");
  assert.equal(aggregator.decision, "reject");
});

test("ATS vendor marketing and own careers pages are rejected as discovery noise", () => {
  for (const url of [
    "https://www.ashbyhq.com/careers",
    "https://www.workday.com/en-us/company/careers/overview.html",
    "https://www.greenhouse.io/careers",
    "https://www.lever.co/careers",
  ]) {
    const classified = classifySearchResult({
      title: "Careers",
      url,
      content: "Software Engineer jobs Remote India",
    });

    assert.equal(classified.type, "spam", url);
    assert.equal(classified.decision, "reject", url);
    assert.equal(classified.rejectReason, "ats_vendor_marketing_or_own_careers_page", url);
  }
});

test("query text alone does not turn search pages into promote candidates", () => {
  const result = classifySearchResult({
    query: 'site:jobs.workable.com "Remote India" "Software Engineer"',
    title: "Software Engineer Jobs in India | Jobs By Workable",
    url: "https://jobs.workable.com/search/india/software-engineer-jobs",
    content: "Search job openings by title and location.",
  });

  assert.equal(result.type, "spam");
  assert.equal(result.decision, "reject");

  const board = classifySearchResult({
    query: '"Remote India" "Software Engineer"',
    title: "Remote Software Engineer Jobs in India",
    url: "https://www.remoterocketship.com/country/india/jobs/software-engineer",
    content: "A list of remote software jobs.",
  });
  assert.equal(board.type, "aggregator");
  assert.equal(board.decision, "reject");
});

test("country-scoped remote roles are rejected even on official ATS URLs", () => {
  const result = classifySearchResult({
    title: "Senior Backend Software Engineer (USA Remote)",
    url: "https://jobs.smartrecruiters.com/TurnitinLLC/744000136826111-senior-backend-software-engineer-usa-remote-",
    content: "This is a USA remote role. Must be based in the United States.",
  });

  assert.equal(result.type, "spam");
  assert.equal(result.decision, "reject");
  assert.equal(result.rejectReason, "remote_excludes_india");
});

test("senior and ATS test pages are rejected before Tavily promotion", () => {
  const senior = classifySearchResult({
    title: "Senior Staff Software Engineer - Remote India",
    url: "https://job-boards.greenhouse.io/airbnb/jobs/7525479",
    content: "Remote India platform role.",
  });
  assert.equal(senior.decision, "reject");
  assert.equal(senior.rejectReason, "senior_or_noisy_role");

  const testPage = classifySearchResult({
    title: "Software Engineer Remote India",
    url: "https://careers.kula.ai/ats-test/jobs/123",
    content: "Remote India software role.",
  });
  assert.equal(testPage.decision, "reject");
  assert.equal(testPage.rejectReason, "test_ats_page");
});

test("discovery report keeps raw search results report-only", () => {
  const report = buildDiscoveryReport({
    provider: "tavily",
    queries: ['site:jobs.lever.co "Remote India" "Software Engineer"'],
    rawResults: [
      {
        query: "q",
        title: "Software Engineer Remote India",
        url: "https://jobs.ashbyhq.com/acme/123",
        content: "Remote India software engineer role.",
      },
    ],
    errors: [],
  });

  assert.equal(report.summary.promoteCandidates, 1);
  assert.equal(report.promoteCandidates[0].classification.type, "official_ats");
  assert.equal(report.skipped, false);
  assert.equal(report.summary.errors, 0);
});

test("Tavily handoff does not store role titles as Rippling company names", () => {
  const row = {
    query: 'site:ats.rippling.com "Remote India" "Software Engineer"',
    title: "Junior Software Engineer - Backend and Optimisation",
    url: "https://ats.rippling.com/benchmark-construction-technology/jobs/3bdf1ad9-5dfb-4156-8873-2682ea823138",
    content:
      "Engineering Remote (India). About Benchmark Construction Technology [...] Junior Software Engineer - Backend and Optimisation.",
    classification: {
      type: "official_ats",
      atsType: "rippling",
      atsSlug: "benchmark-construction-technology",
    },
  };

  const lead = toManualLead(row);

  assert.equal(lead.company, "Benchmark Construction Technology");
});

test("manual remote resolver repairs existing role-as-company Rippling leads", () => {
  const lead = classifyLead({
    company: "Junior Software Engineer",
    title: "Junior Software Engineer - Backend and Optimisation",
    location: "India / Remote evidence from Tavily",
    url: "https://ats.rippling.com/benchmark-construction-technology/jobs/3bdf1ad9-5dfb-4156-8873-2682ea823138",
    notes:
      "Engineering Remote (India). About Benchmark Construction Technology [...] early-career role for someone with strong programming fundamentals.",
  });

  assert.equal(lead.company, "Benchmark Construction Technology");
  assert.equal(lead.decision, "official_ats_candidate");
});

test("discovery report can reclassify saved categorized rows without refetching", () => {
  const rows = rowsFromExistingReport({
    officialAtsLeads: [
      {
        query: "q",
        title: "PeopleGrove - Full-Stack NodeJS Software Engineer (Remote)",
        url: "https://jobs.lever.co/peoplegrove/461060bb-e5f7-425e-a7a4-adb4e7b92465",
        content: "Full Time (Remote). This posting is for an India-based engineer.",
      },
    ],
    rejectedLeads: [
      {
        query: "q",
        title: "Senior Software Engineer - Remote India",
        url: "https://jobs.ashbyhq.com/hopper/123",
        content: "Remote India senior role.",
      },
    ],
  });
  const report = buildDiscoveryReport({ provider: "tavily", queries: ["q"], rawResults: rows });

  assert.equal(rows.length, 2);
  assert.equal(report.summary.promoteCandidates, 1);
  assert.equal(report.summary.rejectedLeads, 1);
});

test("Tavily collection can be tested without network and does not need an API key in tests", async () => {
  const { results, errors } = await collectTavilyResults(["q1", "q2"], {
    search: async (query) => ({
      results: [
        {
          title: `Software Engineer ${query}`,
          url: `https://jobs.lever.co/acme/${query}`,
          content: "Remote India software role.",
          score: 0.9,
        },
      ],
    }),
  });

  assert.equal(errors.length, 0);
  assert.equal(results.length, 2);
  assert.equal(results[0].query, "q1");
});
