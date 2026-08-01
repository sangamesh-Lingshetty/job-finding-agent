const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildRoleLeadOutput,
  dedupeLeads,
  getDiscoveryDecision,
  isCompanyInDiscoveryScope,
  mergeRoleLeadOutput,
  readNumberEnv,
  roleFirstReadyLead,
} = require("../scripts/discover-role-first-junior-leads");

test("discovery batch env supports short limit and offset aliases", () => {
  const primaryName = "ROLE_FIRST_DISCOVERY_TEST_PRIMARY";
  const aliasName = "ROLE_FIRST_DISCOVERY_TEST_ALIAS";

  delete process.env[primaryName];
  process.env[aliasName] = "37";
  assert.equal(readNumberEnv(primaryName, aliasName, 20), 37);

  process.env[primaryName] = "12";
  assert.equal(readNumberEnv(primaryName, aliasName, 20), 12);

  process.env[primaryName] = "not-a-number";
  assert.equal(readNumberEnv(primaryName, aliasName, 20), 20);

  delete process.env[primaryName];
  delete process.env[aliasName];
});

test("discovery promotes only fresh strict India profile matches with hard junior proof", () => {
  assert.equal(
    getDiscoveryDecision({}, "", true, true, true),
    "fresh_junior_gold_lead",
  );

  assert.equal(
    getDiscoveryDecision({}, "", true, true, false),
    "fresh_open_level_watch",
  );

  assert.equal(
    getDiscoveryDecision({}, "role", true, true, true),
    "fresh_junior_wrong_profile_watch",
  );

  assert.equal(
    getDiscoveryDecision({}, "", true, false, true),
    "stale_junior_watch",
  );
});

test("role-first lead output keeps only exact fresh junior gold leads", () => {
  const leads = buildRoleLeadOutput([
    {
      title: "Software Engineer, Apps",
      company: "Headout",
      location: "Bengaluru",
      posted: "2026-07-13",
      description: "You have 6+ months of experience building mobile apps.",
      url: "https://job-boards.greenhouse.io/headoutlinkedin/jobs/4696465006",
      discoveryDecision: "fresh_junior_gold_lead",
      score: 600,
      reasons: ["hard-junior-proof"],
      sourceCompany: { name: "Headout", atsType: "greenhouse", atsSlug: "headoutlinkedin" },
    },
    {
      title: "Software Engineer, Infrastructure",
      company: "Notion",
      location: "Hyderabad, India, Hybrid",
      posted: "2026-07-20",
      description: "Build infrastructure systems.",
      url: "https://jobs.ashbyhq.com/notion/42f18ccd-c4c8-4a85-8c1f-de12c575fe87",
      discoveryDecision: "fresh_open_level_watch",
      score: 300,
    },
    {
      title: "Software Engineering Intern",
      company: "Scrut Automation",
      location: "India, DL, India",
      posted: "2026-07-17",
      description:
        "Duration: 6 months. Software Engineering Intern for students or recent graduates joining the Engineering team.",
      url: "https://scrut.keka.com/careers/jobdetails/151702",
      discoveryDecision: "fresh_junior_gold_lead",
      score: 590,
      reasons: ["hard-junior-proof"],
      sourceCompany: { name: "Scrut Automation", atsType: "keka", atsSlug: "scrut.keka.com" },
    },
  ]);

  assert.equal(leads.length, 2);
  assert.equal(leads[0].company, "Headout");
  assert.equal(roleFirstReadyLead(leads[0]), true);
  assert.equal(leads[1].company, "Scrut Automation");
  assert.equal(roleFirstReadyLead(leads[1]), true);
});

test("discovery dedupes repeated role URLs by highest score", () => {
  const leads = dedupeLeads([
    {
      title: "Associate Software Engineer",
      company: "Example",
      url: "https://jobs.lever.co/example/123",
      score: 100,
    },
    {
      title: "Associate Software Engineer",
      company: "Example",
      url: "https://jobs.lever.co/example/123",
      score: 300,
    },
  ]);

  assert.equal(leads.length, 1);
  assert.equal(leads[0].score, 300);
});

test("discovery scope can inspect watch companies but skips rejected registry rows", () => {
  assert.equal(
    isCompanyInDiscoveryScope({ registryStatus: "keep_watch" }, "approved"),
    true,
  );
  assert.equal(
    isCompanyInDiscoveryScope({ registryStatus: "watch" }, "approved"),
    false,
  );
  assert.equal(
    isCompanyInDiscoveryScope({ registryStatus: "watch" }, "all-radar"),
    true,
  );
  assert.equal(
    isCompanyInDiscoveryScope({ registryStatus: "remove_mvp" }, "all-radar"),
    false,
  );
});

test("discovery merges targeted role-lead runs without dropping existing gold", () => {
  const existing = [
    {
      title: "Software Engineer, Apps",
      company: "Headout",
      location: "Bengaluru",
      posted: "2026-07-13",
      description: "You have 6+ months of experience building mobile apps.",
      url: "https://job-boards.greenhouse.io/headoutlinkedin/jobs/4696465006",
      discoveryDecision: "fresh_junior_gold_lead",
      score: 600,
    },
  ];
  const incoming = [
    {
      title: "Associate Engineer Software",
      company: "Vertiv Group",
      location: "Pune, India",
      posted: "2026-07-11",
      description: "SW Engineer Full Stack Python Software Developer building scalable applications.",
      url: "https://egup.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/20275610",
      discoveryDecision: "fresh_junior_gold_lead",
      score: 590,
    },
  ];

  const merged = mergeRoleLeadOutput(existing, incoming);

  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((lead) => lead.company).sort(),
    ["Headout", "Vertiv Group"],
  );
});
