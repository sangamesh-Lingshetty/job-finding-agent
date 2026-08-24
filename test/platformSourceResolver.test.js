const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildCompanyQuery,
  classifyResolvedResult,
  resolvePlatformSources,
} = require("../scripts/resolve-platform-company-sources");

test("platform source resolver builds company-specific official-source queries", () => {
  const query = buildCompanyQuery({
    company: "Yuktee AI",
    title: "Software Engineer",
    location: "Remote India",
  });

  assert.match(query, /"Yuktee AI"/);
  assert.match(query, /"Software Engineer"/);
  assert.match(query, /Remote India/);
  assert.match(query, /Ashby/);
  assert.match(query, /PyjamaHR/);
});

test("platform source resolver accepts supported official ATS results with company evidence", () => {
  const row = classifyResolvedResult(
    {
      title: "Software Engineer - Yuktee AI",
      url: "https://jobs.ashbyhq.com/yuktee-ai/software-engineer",
      content: "Yuktee AI is hiring a Remote India Software Engineer.",
    },
    { company: "Yuktee AI" },
  );

  assert.equal(row.accept, true);
  assert.equal(row.official.atsType, "ashby");
  assert.equal(row.official.atsSlug, "yuktee-ai");
});

test("platform source resolver keeps job boards out of official seed candidates", () => {
  const row = classifyResolvedResult(
    {
      title: "Software Engineer at Yuktee AI | Wellfound",
      url: "https://wellfound.com/company/yuktee-ai/jobs",
      content: "Remote India Software Engineer.",
    },
    { company: "Yuktee AI" },
  );

  assert.equal(row.accept, false);
  assert.equal(row.official.atsType, "platform");
});

test("platform source resolver rejects official ATS results for a different company", () => {
  const row = classifyResolvedResult(
    {
      title: "Cohere Jobs",
      url: "https://jobs.ashbyhq.com/cohere",
      content: "Machine learning data platform engineering roles.",
    },
    { company: "Kyron Data Tech" },
  );

  assert.equal(row.accept, false);
  assert.equal(row.rejectReason, "company_name_not_evident");
});

test("platform source resolver converts only official results into seeds", async () => {
  const report = await resolvePlatformSources({
    leads: [
      {
        company: "Yuktee AI",
        title: "Software Engineer",
        location: "Remote India",
        source: "WellfoundVerifiedResearch",
        url: "https://wellfound.com/company/yuktee-ai/jobs",
      },
    ],
    search: async () => ({
      results: [
        {
          title: "Software Engineer at Yuktee AI",
          url: "https://jobs.ashbyhq.com/yuktee-ai/software-engineer",
          content: "Remote India role for software engineers.",
        },
        {
          title: "Yuktee AI jobs on Wellfound",
          url: "https://wellfound.com/company/yuktee-ai/jobs",
          content: "Platform listing.",
        },
      ],
    }),
    limit: 1,
    maxResults: 5,
  });

  assert.equal(report.summary.platformLeadsSearched, 1);
  assert.equal(report.summary.officialResolvedRows, 1);
  assert.equal(report.summary.uniqueSeedCandidates, 1);
  assert.deepEqual(report.seedCandidates.map((seed) => seed.atsType), ["ashby"]);
});
