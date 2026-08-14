const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildReport,
  buildMarkdown,
  buildSearchRequests,
  canSpendCredits,
  evaluateJobs,
  getMode,
  isBacktraceWorthyDomain,
  isOfficialSourceCandidate,
  normalizeJobsPipeJob,
} = require("../scripts/run-jobspipe-discovery");

test("JobsPipe mode defaults to sandbox without a key and live with a key", () => {
  const originalKey = process.env.JOBSPIPE_API_KEY;
  const originalMode = process.env.JOBSPIPE_MODE;

  delete process.env.JOBSPIPE_API_KEY;
  delete process.env.JOBSPIPE_MODE;
  assert.equal(getMode(), "sandbox");

  process.env.JOBSPIPE_API_KEY = "jp_live_test";
  assert.equal(getMode(), "live");

  process.env.JOBSPIPE_MODE = "sandbox";
  assert.equal(getMode(), "sandbox");

  if (originalKey == null) delete process.env.JOBSPIPE_API_KEY;
  else process.env.JOBSPIPE_API_KEY = originalKey;

  if (originalMode == null) delete process.env.JOBSPIPE_MODE;
  else process.env.JOBSPIPE_MODE = originalMode;
});

test("JobsPipe smoke asks for only one potential credit", () => {
  const requests = buildSearchRequests({ smoke: true, remainingCredits: 10 });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.limit, 5);
  assert.deepEqual(requests[0].body.job_country_code_or, ["IN"]);
  assert.equal(requests[0].body.remote, true);
});

test("JobsPipe credit guard blocks live runs that could exceed daily budget", () => {
  const originalLimit = process.env.JOBSPIPE_DAILY_CREDIT_LIMIT;
  process.env.JOBSPIPE_DAILY_CREDIT_LIMIT = "10";
  const requests = Array.from({ length: 6 }, () => ({ body: { limit: 25 } }));
  const guard = canSpendCredits({
    requests,
    mode: "live",
    usage: {
      creditsUsed: 5,
    },
  });

  assert.equal(guard.ok, false);
  assert.equal(guard.reason, "daily_credit_limit_would_be_exceeded");

  assert.equal(canSpendCredits({ requests, mode: "sandbox", usage: { creditsUsed: 999 } }).ok, true);

  if (originalLimit == null) delete process.env.JOBSPIPE_DAILY_CREDIT_LIMIT;
  else process.env.JOBSPIPE_DAILY_CREDIT_LIMIT = originalLimit;
});

test("JobsPipe probe spends request credits by source, not row limits", () => {
  const requests = buildSearchRequests({ probe: true, remainingCredits: 3 });

  assert.equal(requests.length, 3);
  assert.deepEqual(requests.map((request) => request.body.source_or[0]), [
    "greenhouse",
    "lever",
    "ashby",
  ]);
  assert.equal(requests[0].body.limit, 10);
  assert.equal(canSpendCredits({ requests, mode: "live", usage: { creditsUsed: 7 } }).potential, 3);
});

test("JobsPipe sandbox-shaped noisy rows are rejected by existing gates", () => {
  const sampleRows = [
    {
      id: "sample_job_1",
      job_title: "Senior Backend Engineer (Sample)",
      company: "Acme Inc",
      company_domain: "example.com",
      location: "Remote - United States",
      country_code: "US",
      remote: true,
      seniority: "senior",
      date_posted: new Date().toISOString().slice(0, 10),
      technology_slugs: ["python", "postgresql", "aws"],
      final_url: "https://example.com/jobs/sample-backend-engineer",
    },
    {
      id: "sample_job_2",
      job_title: "Frontend Developer (Sample)",
      company: "Sample Corp",
      company_domain: "example.org",
      location: "Berlin, Germany",
      country_code: "DE",
      remote: false,
      seniority: "mid",
      date_posted: new Date().toISOString().slice(0, 10),
      technology_slugs: ["typescript", "react", "nextjs"],
      final_url: "https://example.com/jobs/sample-frontend-developer",
    },
  ];

  const evaluated = evaluateJobs(sampleRows.map(normalizeJobsPipeJob));

  assert.equal(evaluated.uniqueJobs.length, 2);
  assert.equal(evaluated.rows.filter((row) => row.passed).length, 0);
  assert.equal(evaluated.rejectBuckets.non_india_or_unverified_location, 2);
});

test("JobsPipe official ATS candidates are detected without auto-promotion", () => {
  const job = normalizeJobsPipeJob({
    id: "official-one",
    job_title: "Software Engineer Intern",
    company: "YipitData",
    company_domain: "yipitdata.com",
    location: "Remote India",
    country_code: "IN",
    remote: true,
    seniority: "entry",
    date_posted: new Date().toISOString().slice(0, 10),
    source: "greenhouse",
    final_url: "https://job-boards.greenhouse.io/yipitdata/jobs/123",
    technology_slugs: ["javascript", "react"],
    description: "Remote India. Internship or 0-2 years welcome.",
  });

  const evaluated = evaluateJobs([job]);
  assert.equal(isOfficialSourceCandidate(job), true);
  assert.equal(evaluated.rows[0].officialSourceCandidate, true);
  assert.equal(evaluated.rows[0].passed, true);
});

test("JobsPipe report keeps jobs report-only and records credit usage", () => {
  const report = buildReport({
    smoke: true,
    mode: "live",
    requests: [{ name: "smoke", body: { limit: 1 } }],
    responses: [
      {
        name: "smoke",
        status: 200,
        body: {
          metadata: {
            total_results: 1,
            truncated_results: 1,
          },
          data: [
            {
              id: "official-one",
              job_title: "Software Engineer Intern",
              company: "YipitData",
              location: "Remote India",
              country_code: "IN",
              remote: true,
              seniority: "entry",
              date_posted: new Date().toISOString().slice(0, 10),
              source: "greenhouse",
              final_url: "https://job-boards.greenhouse.io/yipitdata/jobs/123",
              description: "Remote India. Internship or 0-2 years welcome.",
            },
          ],
        },
      },
    ],
    usageBefore: {
      date: "2026-08-14",
      creditsUsed: 3,
    },
  });

  assert.equal(report.usage.creditsUsed, 1);
  assert.equal(report.usage.creditsUsedAfter, 4);
  assert.match(report.noNoiseRules.join(" "), /No raw JobsPipe jobs are written to job_cache/);
  assert.equal(report.summary.officialSourceCandidates, 1);
  assert.equal(report.summary.trustedSupplyLeads, 1);
});

test("JobsPipe profile-fit aggregator rows are not accepted without proof", () => {
  const report = buildReport({
    smoke: true,
    mode: "live",
    requests: [{ name: "smoke", body: { limit: 1 } }],
    responses: [
      {
        name: "smoke",
        status: 200,
        body: {
          data: [
            {
              id: "indeed-row",
              job_title: "Full Stack Engineer",
              company: "Pavago",
              location: "India",
              country_code: "IN",
              remote: true,
              date_posted: new Date().toISOString().slice(0, 10),
              source: "jobspipe",
              final_url: "https://www.indeed.com/viewjob?jk=123",
              description: "Remote full stack engineer, React, Node.",
            },
          ],
        },
      },
    ],
    usageBefore: {
      date: "2026-08-14",
      creditsUsed: 0,
    },
  });

  assert.equal(report.summary.zeroToFourProfileFitJobs, 1);
  assert.equal(report.summary.trustedSupplyLeads, 0);
  assert.equal(report.summary.untrustedSourceRejects, 1);
  assert.equal(report.accepted.length, 0);
});

test("JobsPipe does not treat sandbox sample domains as backtrace-worthy", () => {
  assert.equal(isBacktraceWorthyDomain("example.com"), false);
  assert.equal(isBacktraceWorthyDomain("example.org"), false);
  assert.equal(isBacktraceWorthyDomain("yipitdata.com"), true);

  const report = buildReport({
    smoke: true,
    mode: "sandbox",
    requests: [{ name: "smoke", body: { limit: 1 } }],
    responses: [
      {
        name: "smoke",
        status: 200,
        body: {
          data: [
            {
              id: "sample",
              job_title: "Senior Backend Engineer",
              company: "Acme Inc",
              company_domain: "example.com",
              location: "Remote - United States",
              country_code: "US",
              remote: true,
              seniority: "senior",
              date_posted: new Date().toISOString().slice(0, 10),
              final_url: "https://example.com/jobs/sample",
            },
          ],
        },
      },
    ],
    usageBefore: {
      date: "2026-08-14",
      creditsUsed: 0,
    },
  });

  assert.equal(report.summary.companyDomainsDiscovered, 1);
  assert.equal(report.summary.backtraceCompanyDomains, 0);
  assert.match(buildMarkdown(report), /Do not spend more credits yet/);
});
