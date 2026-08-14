const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildDecision,
  buildMarkdown,
  buildStages,
  buildTargetReport,
} = require("../scripts/run-supply-agent");

test("supply agent stages do not warm cache unless explicitly opted in", () => {
  const stages = buildStages({});
  const names = stages.map((item) => item.name);
  const commands = stages.map((item) => [item.command, ...item.args].join(" "));

  assert.equal(names.includes("daily_quality_gate"), true);
  assert.equal(names.includes("cache_warm_direct_radar"), false);
  assert.equal(commands.some((command) => command.includes("agent.js")), false);
  assert.equal(commands.some((command) => command.includes("webhook.js")), false);
});

test("supply agent can opt into Tavily discovery and strict cache warm", () => {
  const stages = buildStages({
    TAVILY_API_KEY: "test-key",
    SUPPLY_AGENT_WARM_CACHE: "1",
  });
  const names = stages.map((item) => item.name);

  assert.equal(names[0], "tavily_fresh_remote_discovery");
  assert.equal(names.includes("cache_warm_direct_radar"), true);
});

test("supply agent includes controlled API supply stages by default", () => {
  const stages = buildStages({});
  const names = stages.map((item) => item.name);

  assert.equal(names.includes("mixed_source_api_gate"), true);
  assert.equal(names.includes("junior_api_company_discovery"), true);
  assert.equal(names.includes("role_first_gold_pipeline"), true);

  const gated = stages.find((item) => item.name === "mixed_source_api_gate");
  assert.equal(gated.env.MIXED_SOURCE_RUN_NETWORK, "1");
  assert.equal(gated.env.MIXED_SOURCE_QUERY_LIMIT, "3");
  assert.match(gated.env.MIXED_SOURCE_IDS, /adzuna_india/);
  assert.match(gated.env.MIXED_SOURCE_IDS, /findwork/);
  assert.match(gated.env.MIXED_SOURCE_IDS, /jooble/);
});

test("supply agent targets expose the real new-daily supply gap", () => {
  const summary = {
    dailyQuality: {
      freshQualifiedJobs: 19,
      newlyFoundJobs: 1,
      applyTodayJobs: 5,
      directAtsJobs: 19,
      visibleJobs: 25,
    },
    discovery: {
      manualOfficialAtsCandidates: 8,
      mixedSourceGate: {
        sources: {
          adzunaIndia: {
            profilePassed: 39,
            verifiedBackupCandidates: 29,
          },
          adzunaVerifiedIndia: {
            raw: 1,
            visibleVerifiedBackup: 0,
          },
          findwork: {
            raw: 313,
            profilePassed: 13,
          },
          jooble: {
            skipped: true,
          },
        },
      },
      juniorCompanyDiscovery: {
        companyLeads: 43,
        verificationQueue: 43,
        channelSummary: {
          jooble: {
            jobs: 66,
          },
        },
      },
      roleFirst: {
        goldRoleProducers: 2,
        officialBacktraceQueue: 4,
      },
      wellfoundStartup: {
        sourceLeads: 35,
        careersResolutions: 35,
      },
      naukriProduct: {
        backtraceNow: 14,
        checkNext: 20,
      },
    },
    scout: {
      passed: 0,
    },
  };

  const targets = buildTargetReport(summary);
  const actions = buildDecision(summary, targets);

  assert.equal(targets.freshQualifiedJobs.met, true);
  assert.equal(targets.newlyFoundJobs.met, false);
  assert.equal(targets.newlyFoundJobs.gap, 4);
  assert.equal(actions[0].type, "increase_new_daily_supply");
  assert.equal(
    actions.some((action) => action.type === "verify_official_ats_candidates"),
    true,
  );
  assert.equal(actions.some((action) => action.type === "use_adzuna_for_company_discovery"), true);
  assert.equal(actions.some((action) => action.type === "use_jooble_for_company_discovery_only"), true);
  assert.equal(actions.some((action) => action.type === "continue_role_first_backtrace"), true);
  assert.equal(actions.some((action) => action.type === "resolve_wellfound_remote_company_sources"), true);
  assert.equal(actions.some((action) => action.type === "resolve_naukri_product_company_sources"), true);
});

test("supply agent report states discovery is not user-visible delivery", () => {
  const report = {
    generatedAt: "2026-08-14T00:00:00.000Z",
    status: "ok",
    targets: buildTargetReport({
      dailyQuality: {
        freshQualifiedJobs: 10,
        newlyFoundJobs: 5,
        applyTodayJobs: 5,
        directAtsJobs: 5,
        visibleJobs: 25,
      },
    }),
    summary: {
      dailyQuality: {
        generatedAt: "2026-08-14T00:00:00.000Z",
        companiesScanned: 1,
        fetchErrors: 0,
        jobsScanned: 10,
        indiaFreshnessPassed: 5,
        profilePassed: 5,
        visibleJobs: 5,
        freshQualifiedJobs: 5,
        newlyFoundJobs: 5,
        applyTodayJobs: 5,
        directAtsJobs: 5,
        directAtsNewArrivals: 5,
        dailySendableJobs: 5,
        workModeCounts: {},
      },
      discovery: {},
      scout: {},
      sourceHealth: {},
    },
    actions: [],
    stages: [],
  };

  const markdown = buildMarkdown(report);

  assert.match(markdown, /Raw Tavily, Wellfound, Cutshort, Naukri, YC, or manual leads are never user-visible/);
  assert.match(markdown, /does not send Telegram jobs/);
  assert.match(markdown, /does not edit ProductCompanyRadar/);
});

test("supply agent markdown supports report-only runs with no stages", () => {
  const report = {
    generatedAt: "2026-08-14T00:00:00.000Z",
    status: "report_only",
    targets: buildTargetReport({
      dailyQuality: {
        freshQualifiedJobs: 0,
        newlyFoundJobs: 0,
        applyTodayJobs: 0,
        directAtsJobs: 0,
        visibleJobs: 0,
      },
    }),
    summary: {
      dailyQuality: {
        generatedAt: "",
        companiesScanned: 0,
        fetchErrors: 0,
        jobsScanned: 0,
        indiaFreshnessPassed: 0,
        profilePassed: 0,
        visibleJobs: 0,
        freshQualifiedJobs: 0,
        newlyFoundJobs: 0,
        applyTodayJobs: 0,
        directAtsJobs: 0,
        directAtsNewArrivals: 0,
        dailySendableJobs: 0,
        workModeCounts: {},
      },
      discovery: {},
      scout: {},
      sourceHealth: {},
    },
    actions: [],
    stages: [],
  };

  assert.match(buildMarkdown(report), /Status: report_only/);
});

test("supply agent markdown shows API value extraction", () => {
  const report = {
    generatedAt: "2026-08-14T00:00:00.000Z",
    status: "report_only",
    targets: buildTargetReport({
      dailyQuality: {
        freshQualifiedJobs: 0,
        newlyFoundJobs: 0,
        applyTodayJobs: 0,
        directAtsJobs: 0,
        visibleJobs: 0,
      },
    }),
    summary: {
      dailyQuality: {
        generatedAt: "",
        companiesScanned: 0,
        fetchErrors: 0,
        jobsScanned: 0,
        indiaFreshnessPassed: 0,
        profilePassed: 0,
        visibleJobs: 0,
        freshQualifiedJobs: 0,
        newlyFoundJobs: 0,
        applyTodayJobs: 0,
        directAtsJobs: 0,
        directAtsNewArrivals: 0,
        dailySendableJobs: 0,
        workModeCounts: {},
      },
      discovery: {
        mixedSourceGate: {
          networkRun: true,
          selectedSourceIds: ["adzuna_india"],
          raw: 10,
          indiaPassed: 9,
          profilePassed: 4,
          verifiedBackupCandidates: 2,
          sources: {
            adzunaIndia: {
              label: "AdzunaIndia",
              raw: 10,
              indiaPassed: 9,
              profilePassed: 4,
              verifiedBackupCandidates: 2,
              decision: "candidate_for_verified_source_promotion",
            },
          },
        },
        juniorCompanyDiscovery: {
          channels: ["adzunaIndia", "jooble"],
          rawJobs: 12,
          scoredJobs: 6,
          companyLeads: 3,
          verificationQueue: 2,
          topCompanies: [{ company: "Amazon", sources: ["AdzunaIndia"], score: 85 }],
        },
        roleFirst: {
          roleLeadsInspected: 5,
          directAtsResolved: 2,
          goldRoleProducers: 1,
          officialBacktraceQueue: 1,
          topGoldProducers: [{ company: "Teachmint", atsType: "keka", producerScore: 223 }],
        },
      },
      scout: {},
      sourceHealth: {},
    },
    actions: [],
    stages: [],
  };

  const markdown = buildMarkdown(report);

  assert.match(markdown, /API Value Extraction/);
  assert.match(markdown, /AdzunaIndia/);
  assert.match(markdown, /Amazon/);
  assert.match(markdown, /Teachmint/);
});
