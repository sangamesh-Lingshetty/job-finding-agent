const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildReport,
  companyKey,
  companyHasRemoteFirstEvidence,
  isRemoteFirstLead,
  scopeRows,
  selectDirectSourceFirstCompanies,
  shouldWriteRoleLeads,
  targetMatches,
} = require("../scripts/discover-direct-source-first-role-leads");

function makeExpansionReport() {
  return {
    approved: {
      companies: [
        {
          name: "Already Live",
          atsType: "greenhouse",
          atsSlug: "alreadylive",
          priority: 1,
          registryStatus: "keep_watch",
          remotePolicy: "india_or_global_ok",
        },
      ],
    },
    queues: {
      readyForManualPromotionReview: [
        {
          name: "Priority Lever",
          atsType: "lever",
          atsSlug: "priority-lever",
          priority: 2,
          producerScore: 300,
          remotePolicy: "india_or_global_ok",
        },
      ],
      needsNetworkVerification: [
        {
          name: "Useful Ashby",
          atsType: "ashby",
          atsSlug: "useful-ashby",
          priority: 1,
          producerScore: 20,
          discoveryEvidence: "Official Ashby role found for Remote India software engineers.",
        },
        {
          name: "Slow Workday",
          atsType: "workday",
          atsSlug: "slow.wd5.myworkdayjobs.com|slow|External",
          priority: 1,
          remoteIndiaConfidence: "medium",
        },
        {
          name: "No ATS Yet",
          atsType: "unknown",
          atsSlug: "",
          priority: 1,
        },
      ],
    },
  };
}

test("direct-source-first scope defaults to supported verification queue rows", () => {
  const rows = scopeRows(makeExpansionReport(), "queue");

  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((row) => row.sourceBucket),
    [
      "promotion_review_queue",
      "network_verification_queue",
      "network_verification_queue",
      "network_verification_queue",
    ],
  );
});

test("direct-source-first remote evidence keeps global and Remote India companies first", () => {
  assert.equal(
    companyHasRemoteFirstEvidence({
      name: "Global Remote Co",
      discoveryEvidence: "Official Ashby job labelled Remote India.",
    }),
    true,
  );
  assert.equal(
    companyHasRemoteFirstEvidence({
      name: "Generic Office Co",
      discoveryEvidence: "Official Workday jobs in Bengaluru office.",
      remoteIndiaConfidence: "unverified",
      remotePolicy: "india_only_until_verified",
    }),
    false,
  );
});

test("direct-source-first selection prioritizes official ATS candidates before approved live rows", () => {
  const selected = selectDirectSourceFirstCompanies(makeExpansionReport(), {
    scope: "approved_plus_queue",
    atsTypes: ["greenhouse", "lever", "ashby"],
    limit: 10,
    offset: 0,
  });

  assert.deepEqual(
    selected.map((company) => company.name),
    ["Priority Lever", "Useful Ashby", "Already Live"],
  );
  assert.equal(selected.every((company) => company.atsType !== "unknown"), true);
});

test("direct-source-first target matching supports name and ATS identity", () => {
  const company = {
    name: "Useful Ashby",
    atsType: "ashby",
    atsSlug: "useful-ashby",
  };

  assert.equal(companyKey(company), "ashby:useful-ashby");
  assert.equal(targetMatches(company, new Set(["useful ashby"])), true);
  assert.equal(targetMatches(company, new Set(["ashby:useful-ashby"])), true);
  assert.equal(targetMatches(company, new Set(["other"])), false);
});

test("direct-source-first report writes only fresh junior role-first leads", () => {
  const selectedCompanies = [
    {
      name: "Priority Lever",
      atsType: "lever",
      atsSlug: "priority-lever",
      sourceBucket: "promotion_review_queue",
    },
  ];
  const report = buildReport(
    [
      {
        company: "Priority Lever",
        atsType: "lever",
        sourceBucket: "promotion_review_queue",
        directJobs: 4,
        radarJobs: 2,
        leads: [
          {
            title: "Associate Software Engineer",
            company: "Priority Lever",
            location: "Remote India",
            posted: "2026-08-01",
            description:
              "Associate Software Engineer role. 1-3 years of experience with React, Node, and APIs.",
            url: "https://jobs.lever.co/priority-lever/123",
            source: "direct-source-first",
            discoveryDecision: "fresh_junior_gold_lead",
            locationStatus: "india_remote_verified",
            score: 620,
            reasons: ["hard-junior-proof", "software-0-4-profile-match"],
          },
          {
            title: "Senior Software Engineer",
            company: "Priority Lever",
            location: "Remote India",
            posted: "2026-08-01",
            description: "Senior engineer role.",
            url: "https://jobs.lever.co/priority-lever/456",
            source: "direct-source-first",
            discoveryDecision: "fresh_junior_wrong_profile_watch",
            locationStatus: "india_remote_verified",
            score: 420,
          },
          {
            title: "Associate Software Engineer",
            company: "Priority Lever",
            location: "Bengaluru",
            posted: "2026-08-01",
            description: "Associate Software Engineer role. 1-3 years of experience.",
            url: "https://jobs.lever.co/priority-lever/789",
            source: "direct-source-first",
            discoveryDecision: "fresh_junior_gold_lead",
            locationStatus: "india_onsite_verified",
            score: 610,
          },
        ],
      },
    ],
    selectedCompanies,
    {
      generatedAt: "2026-08-01T00:00:00.000Z",
      scope: "queue",
      companyLimit: 1,
      companyOffset: 0,
      concurrency: 1,
      companyTimeoutMs: 1000,
      maxLeadsPerCompany: 4,
      atsTypes: ["lever"],
    },
  );

  assert.equal(report.activeProductPathChanged, false);
  assert.equal(report.summary.companiesSelected, 1);
  assert.equal(report.summary.directJobs, 4);
  assert.equal(report.summary.usefulLeads, 2);
  assert.equal(report.summary.roleFirstReadyLeads, 1);
  assert.equal(report.roleFirstReadyLeads[0].company, "Priority Lever");
  assert.equal(report.roleFirstReadyLeads[0].url, "https://jobs.lever.co/priority-lever/123");
  assert.ok(
    report.nextCommands.some((command) =>
      command.includes("ROLE_FIRST_JUNIOR_ROLE_LEADS=data"),
    ),
  );
});

test("direct-source-first lead filter keeps fully remote India/global statuses only", () => {
  assert.equal(isRemoteFirstLead({ locationStatus: "india_remote_verified" }), true);
  assert.equal(isRemoteFirstLead({ locationStatus: "global_india_eligible" }), true);
  assert.equal(isRemoteFirstLead({ locationStatus: "no_restriction_remote" }), true);
  assert.equal(isRemoteFirstLead({ locationStatus: "india_hybrid_verified" }), false);
  assert.equal(isRemoteFirstLead({ locationStatus: "india_onsite_verified" }), false);
});

test("direct-source-first keeps prior lead seed when a scout batch returns empty", () => {
  assert.equal(shouldWriteRoleLeads([], { allowEmpty: false }), false);
  assert.equal(shouldWriteRoleLeads([], { allowEmpty: true }), true);
  assert.equal(
    shouldWriteRoleLeads([{ company: "Netomi", title: "SDE I (FullStack)" }], {
      allowEmpty: false,
    }),
    true,
  );
});
