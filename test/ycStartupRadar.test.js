const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildRadarCandidates,
  extractAtsMatches,
  getCareerUrls,
  isPromisingStartupCompany,
  mergeRadarCandidates,
  normalizeYcCompany,
  summarizeStartupJobItem,
} = require("../scripts/build-yc-startup-radar-candidates");

test("YC startup radar detects supported direct ATS links", () => {
  const company = { name: "Acme AI" };
  const html = `
    <a href="https://jobs.ashbyhq.com/acmeai">Jobs</a>
    <a href="https://jobs.lever.co/other-company">Wrong company</a>
  `;
  const matches = extractAtsMatches(html, company);

  assert.deepEqual(
    matches.map((match) => `${match.atsType}:${match.atsSlug}`),
    ["ashby:acmeai"],
  );
});

test("YC startup radar normalizes companies and career URLs", () => {
  const company = normalizeYcCompany({
    name: "SignalBase",
    website: "signalbase.ai",
    batch: "S26",
    one_liner: "Developer tools for API teams",
    is_hiring: true,
  });

  assert.equal(company.name, "SignalBase");
  assert.equal(company.website, "https://signalbase.ai");
  assert.equal(isPromisingStartupCompany(company), true);
  assert.deepEqual(getCareerUrls(company).slice(0, 2), [
    "https://signalbase.ai/careers",
    "https://signalbase.ai/jobs",
  ]);
});

test("YC startup radar writes only candidate seed rows, not live promotions", () => {
  const candidates = buildRadarCandidates([
    {
      company: {
        name: "FreshYC",
        website: "https://freshyc.dev",
        batch: "W26",
        isHiring: true,
      },
      attempts: [{ url: "https://freshyc.dev/careers", ok: true }],
      decision: "ats_candidate_found",
      matches: [
        {
          atsType: "greenhouse",
          atsSlug: "freshyc",
          supportedByRadar: true,
        },
      ],
    },
  ]);

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].registryStatus, "candidate");
  assert.equal(candidates[0].remotePolicy, "india_only_until_verified");
  assert.match(candidates[0].discoveryEvidence, /Radar Scout must verify/);
});

test("YC startup radar merges batches without dropping older candidates", () => {
  const merged = mergeRadarCandidates(
    [
      {
        name: "Batch One",
        atsType: "ashby",
        atsSlug: "batch-one",
        priority: 3,
      },
    ],
    [
      {
        name: "Batch Two",
        atsType: "lever",
        atsSlug: "batch-two",
        priority: 2,
      },
      {
        name: "Batch One Updated",
        atsType: "ashby",
        atsSlug: "batch-one",
        priority: 1,
      },
    ],
  );

  assert.deepEqual(
    merged.map((company) => `${company.atsType}:${company.atsSlug}`),
    ["lever:batch-two", "ashby:batch-one"],
  );
});

test("startup board signals are report-only remote India hints", () => {
  const signal = summarizeStartupJobItem({
    title: ["Software Engineer at Remote Co"],
    link: ["https://startup.jobs/example"],
    pubDate: ["Tue, 28 Jul 2026 10:00:00 GMT"],
    description: ["Remote engineering role hiring in India and worldwide."],
  });

  assert.equal(signal.remoteIndiaHint, true);
  assert.equal(signal.link, "https://startup.jobs/example");
});
