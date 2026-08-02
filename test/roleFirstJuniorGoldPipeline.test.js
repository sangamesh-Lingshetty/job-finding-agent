const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildJuniorProducerScorecard,
  buildOfficialBacktraceQueue,
  buildOfficialSearchQueries,
  buildSeedCandidatesFromResults,
  candidateMatchesKnownCompany,
  detectAtsCandidatesFromText,
  extractOfficialDiscoveryUrls,
  extractWellfoundCompanyPages,
  findKnownRadarCompanyForCandidate,
  hasHardJuniorProof,
  isRoleFirstJuniorLead,
} = require("../scripts/build-role-first-junior-gold-pipeline");

test("role-first pipeline resolves exact Greenhouse role URLs to company boards", () => {
  const candidates = detectAtsCandidatesFromText(
    "https://job-boards.greenhouse.io/headoutlinkedin/jobs/4696465006",
    "unit-test",
  );

  assert.deepEqual(candidates[0], {
    atsType: "greenhouse",
    atsSlug: "headoutlinkedin",
    evidence: "job-boards.greenhouse.io/headoutlinkedin",
    source: "unit-test",
  });
});

test("role-first pipeline resolves exact Rippling role URLs to company boards", () => {
  const candidates = detectAtsCandidatesFromText(
    "https://ats.rippling.com/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc",
    "unit-test",
  );

  assert.deepEqual(candidates[0], {
    atsType: "rippling",
    atsSlug: "oneorigin",
    evidence: "https://ats.rippling.com/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc",
    source: "unit-test",
  });
});

test("role-first verifier reuses known radar slug for short Keka role URLs", () => {
  assert.equal(
    candidateMatchesKnownCompany(
      { atsType: "keka", atsSlug: "scrut.keka.com" },
      {
        name: "Scrut Automation",
        atsType: "keka",
        atsSlug: "scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default",
      },
    ),
    true,
  );

  const known = findKnownRadarCompanyForCandidate(
    {
      title: "Software Engineering Intern",
      company: "Scrut Automation",
      url: "https://scrut.keka.com/careers/jobdetails/151702",
    },
    { atsType: "keka", atsSlug: "scrut.keka.com" },
  );

  assert.equal(known.name, "Scrut Automation");
  assert.equal(
    known.atsSlug,
    "scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default",
  );
});

test("role-first junior filter keeps exact junior software leads and rejects noisy roles", () => {
  assert.equal(
    isRoleFirstJuniorLead({
      title: "Software Engineer I",
      company: "Example",
      location: "Remote India",
      url: "https://jobs.ashbyhq.com/example/abc",
    }),
    true,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Software Engineer, Apps",
      company: "Headout",
      location: "Bengaluru",
      url: "https://job-boards.greenhouse.io/headoutlinkedin/jobs/4696465006",
    }),
    true,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Software Engineer Intern",
      company: "Venwiz",
      location: "Remote India",
      url: "https://wellfound.com/jobs/4039710-software-engineer-intern",
    }),
    true,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Full Stack Engineer Intern",
      company: "PNEUMA",
      location: "Remote India",
      url: "https://wellfound.com/jobs/3324911-full-stack-engineer-intern",
    }),
    true,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Senior Software Engineer",
      company: "Example",
      location: "India",
      url: "https://jobs.ashbyhq.com/example/senior",
    }),
    false,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Junior QA Tester",
      company: "Example",
      location: "Remote",
      url: "https://remoteok.com/remote-jobs/example",
    }),
    false,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Software Engineer, Investor and Fund Administration",
      company: "Point72",
      location: "Bengaluru, India",
      url: "https://boards.greenhouse.io/point72/jobs/8372903002",
    }),
    false,
  );

  assert.equal(
    isRoleFirstJuniorLead({
      title: "Software Engineer, Controllers Technology",
      company: "Point72",
      location: "Bengaluru, India",
      url: "https://boards.greenhouse.io/point72/jobs/8568265002",
    }),
    false,
  );
});

test("hard junior proof requires real early-career evidence, not open-level title alone", () => {
  assert.equal(
    hasHardJuniorProof({
      title: "Software Engineer, Apps",
      description: "You have 6+ months of experience building mobile apps with React Native.",
    }),
    true,
  );

  assert.equal(
    hasHardJuniorProof({
      title: "Software Engineer, Apps",
      description:
        "You have 6+ months of experience building mobile apps. Our senior leaders bring 5+ years of product experience.",
    }),
    true,
  );

  assert.equal(
    hasHardJuniorProof({
      title: "Software Engineer",
      description: "Build reliable product systems for a large engineering organization.",
    }),
    false,
  );
});

test("seed generation promotes only gold role producers and skips known companies", () => {
  const rows = buildSeedCandidatesFromResults(
    [
      {
        lead: {
          title: "Associate Software Engineer",
          company: "New Producer",
          url: "https://jobs.lever.co/newproducer/123",
        },
        best: {
          decision: "gold_role_producer",
          company: "New Producer",
          atsType: "lever",
          atsSlug: "newproducer",
          trustedVisibleJobs: [
            {
              title: "Associate Software Engineer",
              posted: "2026-07-21",
              url: "https://jobs.lever.co/newproducer/123",
            },
          ],
        },
      },
      {
        lead: {
          title: "Software Engineer I",
          company: "Known Producer",
          url: "https://jobs.ashbyhq.com/known/456",
        },
        best: {
          decision: "gold_role_producer",
          company: "Known Producer",
          atsType: "ashby",
          atsSlug: "known",
          trustedVisibleJobs: [],
        },
      },
      {
        lead: {
          title: "Software Engineer",
          company: "Open Only",
          url: "https://jobs.ashbyhq.com/open/789",
        },
        best: {
          decision: "watch_open_level_profile_match",
          company: "Open Only",
          atsType: "ashby",
          atsSlug: "open",
          trustedVisibleJobs: [],
        },
      },
    ],
    new Set(["ashby:known"]),
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "New Producer");
  assert.equal(rows[0].atsType, "lever");
  assert.equal(rows[0].atsSlug, "newproducer");
  assert.equal(rows[0].seedSource, "role-first-junior-gold-pipeline");
});

test("junior producer scorecard separates active producers and repair queues", () => {
  const scorecard = buildJuniorProducerScorecard([
    {
      decision: "gold_role_producer",
      lead: {
        title: "Associate Software Engineer",
        company: "Visible Co",
        url: "https://jobs.lever.co/visible/123",
      },
      best: {
        company: "Visible Co",
        atsType: "lever",
        atsSlug: "visible",
        stats: {
          directJobs: 10,
          radarJobs: 10,
          strictIndia: 5,
          previewActiveStrictIndia: 2,
          previewProfileMatches: 2,
          trustedPreviewJunior: 1,
          staleTrustedJunior: 0,
          exactRoleMatches: 1,
          queueQualified: 1,
        },
        trustedVisibleJobs: [
          {
            title: "Associate Software Engineer",
            location: "Remote India",
            url: "https://jobs.lever.co/visible/123",
          },
        ],
      },
    },
    {
      decision: "reject_no_0_4_profile_match",
      lead: {
        title: "Software Engineer",
        company: "Repair Co",
        url: "https://jobs.ashbyhq.com/repair/456",
      },
      best: {
        company: "Repair Co",
        atsType: "ashby",
        atsSlug: "repair",
        stats: {
          directJobs: 8,
          radarJobs: 8,
          strictIndia: 4,
          previewActiveStrictIndia: 3,
          previewProfileMatches: 0,
          trustedPreviewJunior: 0,
          staleTrustedJunior: 0,
          exactRoleMatches: 0,
          queueQualified: 0,
        },
      },
    },
  ]);

  assert.equal(scorecard.activeJuniorProducers.length, 1);
  assert.equal(scorecard.activeJuniorProducers[0].company, "Visible Co");
  assert.equal(scorecard.classifierRepairQueue.length, 1);
  assert.equal(scorecard.classifierRepairQueue[0].company, "Repair Co");
});

test("junior producer scorecard keeps no-ATS backtrace rows per company", () => {
  const scorecard = buildJuniorProducerScorecard([
    {
      decision: "reject_no_direct_ats_from_role_url",
      lead: {
        title: "Full Stack Engineer",
        company: "Matrix Requirements",
        url: "https://wellfound.com/jobs/matrix",
      },
      best: null,
    },
    {
      decision: "reject_no_direct_ats_from_role_url",
      lead: {
        title: "Software Developer",
        company: "SWARA AI",
        url: "https://wellfound.com/jobs/swara",
      },
      best: null,
    },
  ]);

  assert.deepEqual(
    scorecard.fetchRepairQueue.map((row) => row.company).sort(),
    ["Matrix Requirements", "SWARA AI"],
  );
});

test("official backtrace helpers extract company and official page clues", () => {
  const html = `
    <a href="/company/venwiz">Venwiz</a>
    <a href="https://venwiz.com/careers">Careers</a>
    <a href="https://wellfound.com/jobs/4039710-software-engineer-intern">Board job</a>
    <a href="https://cdn.venwiz.com/site.css">Asset</a>
  `;

  assert.deepEqual(extractWellfoundCompanyPages(html, "https://wellfound.com/jobs/4039710"), [
    "https://wellfound.com/company/venwiz/jobs",
  ]);

  assert.deepEqual(
    extractOfficialDiscoveryUrls(html, "https://wellfound.com/jobs/4039710", {
      company: "Venwiz",
    }),
    ["https://venwiz.com/careers"],
  );
});

test("official backtrace queue keeps verified board winners out of promotion until ATS proof", () => {
  const queue = buildOfficialBacktraceQueue([
    {
      decision: "reject_no_direct_ats_from_role_url",
      lead: {
        title: "Software Engineer Intern",
        company: "Venwiz",
        location: "Remote India / Worldwide / Bengaluru",
        posted: "2026-07-24",
        source: "WellfoundVerifiedResearch",
        url: "https://wellfound.com/jobs/4039710-software-engineer-intern",
        description: "No experience required internship building backend services and APIs.",
      },
      candidates: [],
      companyPages: ["https://wellfound.com/company/venwiz/jobs"],
      officialDiscoveryUrls: ["https://venwiz.com/careers"],
    },
    {
      decision: "gold_role_producer",
      lead: {
        title: "SDE I",
        company: "Direct Producer",
        source: "productCompanyRadar-live",
        url: "https://jobs.lever.co/direct/123",
      },
      best: {
        decision: "gold_role_producer",
      },
    },
  ]);

  assert.equal(queue.length, 1);
  assert.equal(queue[0].company, "Venwiz");
  assert.equal(queue[0].nextAction, "inspect_discovered_official_url_for_supported_ats");
  assert.equal(queue[0].reason, "board_or_backup_role_did_not_expose_supported_direct_ats");
  assert.ok(queue[0].searchQueries.some((query) => query.includes('"Venwiz" careers')));
  assert.deepEqual(buildOfficialSearchQueries({ company: "Venwiz", title: "Software Engineer Intern" }).slice(0, 2), [
    '"Venwiz" careers "Software Engineer Intern"',
    '"Venwiz" jobs "Software Engineer Intern"',
  ]);
});
