require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_AGENT_JSON || path.join(REPORTS_DIR, "supply-agent-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_AGENT_MD || path.join(REPORTS_DIR, "supply-agent-latest.md");

const TARGETS = {
  freshQualifiedJobs: 10,
  newlyFoundJobs: 5,
  applyTodayJobs: 5,
  directAtsJobs: 5,
  visibleJobs: 25,
};

function readNumberEnv(name, fallback) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBooleanEnv(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function stage(name, args, options = {}) {
  return {
    name,
    command: process.execPath,
    args,
    timeoutMs: Number(
      options.timeoutMs || readNumberEnv("SUPPLY_AGENT_STAGE_TIMEOUT_MS", 8 * 60 * 1000),
    ),
    required: options.required === true,
    env: options.env || {},
  };
}

function shouldRunTavily() {
  return Boolean(process.env.TAVILY_API_KEY) && process.env.SUPPLY_AGENT_RUN_TAVILY !== "0";
}

function buildStages(env = process.env) {
  const stages = [];
  const runTavily = Boolean(env.TAVILY_API_KEY) && env.SUPPLY_AGENT_RUN_TAVILY !== "0";
  const runSourceApis = env.SUPPLY_AGENT_RUN_SOURCE_APIS !== "0";
  const runRoleFirst = env.SUPPLY_AGENT_RUN_ROLE_FIRST !== "0";
  const warmCache = ["1", "true", "yes", "on"].includes(
    String(env.SUPPLY_AGENT_WARM_CACHE || "").toLowerCase(),
  );

  if (runTavily) {
    stages.push(
      stage("tavily_fresh_remote_discovery", ["scripts/build-tavily-fresh-remote-discovery.js"], {
        timeoutMs: readNumberEnv("SUPPLY_AGENT_TAVILY_TIMEOUT_MS", 3 * 60 * 1000),
        env: {
          TAVILY_DAILY_QUERY_LIMIT:
            env.TAVILY_DAILY_QUERY_LIMIT || env.SUPPLY_AGENT_TAVILY_QUERY_LIMIT || "10",
        },
      }),
    );
  }

  stages.push(
    stage("jobspipe_smoke", ["scripts/run-jobspipe-discovery.js", "--smoke"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_JOBSPIPE_TIMEOUT_MS", 60 * 1000),
    }),
  );

  if (runSourceApis) {
    stages.push(
      stage("mixed_source_api_gate", ["scripts/build-mixed-source-gate-report.js"], {
        timeoutMs: readNumberEnv("SUPPLY_AGENT_SOURCE_API_GATE_TIMEOUT_MS", 4 * 60 * 1000),
        env: {
          MIXED_SOURCE_RUN_NETWORK: env.MIXED_SOURCE_RUN_NETWORK || "1",
          MIXED_SOURCE_IDS:
            env.MIXED_SOURCE_IDS ||
            "adzuna_verified_india,adzuna_india,findwork,jooble",
          MIXED_SOURCE_QUERY_LIMIT:
            env.MIXED_SOURCE_QUERY_LIMIT || env.SUPPLY_AGENT_SOURCE_API_QUERY_LIMIT || "3",
          MIXED_SOURCE_FETCH_TIMEOUT_MS:
            env.MIXED_SOURCE_FETCH_TIMEOUT_MS || env.SUPPLY_AGENT_SOURCE_API_FETCH_TIMEOUT_MS || "120000",
        },
      }),
      stage("junior_api_company_discovery", ["scripts/discover-junior-source-leads.js"], {
        timeoutMs: readNumberEnv("SUPPLY_AGENT_JUNIOR_DISCOVERY_TIMEOUT_MS", 4 * 60 * 1000),
        env: {
          JUNIOR_LEADS_CHANNELS:
            env.JUNIOR_LEADS_CHANNELS || env.SUPPLY_AGENT_JUNIOR_CHANNELS || "adzunaIndia,jooble",
          JUNIOR_LEADS_QUERY_LIMIT:
            env.JUNIOR_LEADS_QUERY_LIMIT || env.SUPPLY_AGENT_JUNIOR_QUERY_LIMIT || "4",
          JUNIOR_LEADS_RESULT_LIMIT:
            env.JUNIOR_LEADS_RESULT_LIMIT || env.SUPPLY_AGENT_JUNIOR_RESULT_LIMIT || "20",
        },
      }),
    );
  }

  stages.push(
    stage("tavily_discovery_handoff", ["scripts/handoff-tavily-discovery-leads.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_HANDOFF_TIMEOUT_MS", 60 * 1000),
    }),
    stage("tavily_platform_leads_ingest", ["scripts/ingest-tavily-platform-leads.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_PLATFORM_INGEST_TIMEOUT_MS", 60 * 1000),
    }),
    stage("wellfound_export_ingest", ["scripts/ingest-wellfound-remote-export.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_WELLFOUND_INGEST_TIMEOUT_MS", 60 * 1000),
    }),
    stage("wellfound_startup_source_discovery", ["scripts/run-wellfound-startup-source-discovery.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_WELLFOUND_STARTUP_TIMEOUT_MS", 90 * 1000),
    }),
    stage("naukri_product_company_radar", ["scripts/build-naukri-product-company-radar-report.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_NAUKRI_PRODUCT_TIMEOUT_MS", 60 * 1000),
    }),
    stage("cutshort_export_ingest", ["scripts/ingest-cutshort-remote-export.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_CUTSHORT_INGEST_TIMEOUT_MS", 60 * 1000),
    }),
    stage("manual_remote_source_discovery", ["scripts/build-manual-remote-source-discovery.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_MANUAL_DISCOVERY_TIMEOUT_MS", 60 * 1000),
    }),
  );

  if (runRoleFirst) {
    stages.push(
      stage("role_first_gold_pipeline", ["scripts/build-role-first-junior-gold-pipeline.js"], {
        timeoutMs: readNumberEnv("SUPPLY_AGENT_ROLE_FIRST_TIMEOUT_MS", 8 * 60 * 1000),
        env: {
          ROLE_FIRST_JUNIOR_ROLE_LIMIT:
            env.ROLE_FIRST_JUNIOR_ROLE_LIMIT || env.SUPPLY_AGENT_ROLE_FIRST_LIMIT || "20",
        },
      }),
    );
  }

  stages.push(
    stage("fresh_direct_ats_resolver", ["scripts/run-fresh-direct-ats-resolver.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_RESOLVER_TIMEOUT_MS", 12 * 60 * 1000),
      env: {
        FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT:
          env.FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT ||
          env.SUPPLY_AGENT_OFFICIAL_CONVERSION_LIMIT ||
          "5",
      },
    }),
    stage("radar_candidate_scout", ["scripts/radar-scout.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_RADAR_SCOUT_TIMEOUT_MS", 8 * 60 * 1000),
      env: {
        RADAR_SCOUT_APPROVED_LIMIT: env.RADAR_SCOUT_APPROVED_LIMIT || "0",
        RADAR_SCOUT_VERIFY_LIMIT: env.RADAR_SCOUT_VERIFY_LIMIT || "15",
        RADAR_SCOUT_CONCURRENCY: env.RADAR_SCOUT_CONCURRENCY || "2",
        RADAR_SCOUT_COMPANY_TIMEOUT_MS: env.RADAR_SCOUT_COMPANY_TIMEOUT_MS || "45000",
      },
    }),
    stage("daily_quality_gate", ["scripts/build-daily-quality-gate-report.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_QUALITY_TIMEOUT_MS", 12 * 60 * 1000),
      required: true,
      env: {
        DAILY_QUALITY_COMPANY_LIMIT: env.DAILY_QUALITY_COMPANY_LIMIT || "120",
        DAILY_QUALITY_CONCURRENCY: env.DAILY_QUALITY_CONCURRENCY || "3",
      },
    }),
    stage("source_health", ["scripts/build-source-health-report.js"], {
      timeoutMs: readNumberEnv("SUPPLY_AGENT_SOURCE_HEALTH_TIMEOUT_MS", 5 * 60 * 1000),
    }),
  );

  if (warmCache) {
    stages.push(
      stage("cache_warm_direct_radar", ["scripts/warm-strict-india-cache.js", "radar"], {
        timeoutMs: readNumberEnv("SUPPLY_AGENT_RADAR_WARM_TIMEOUT_MS", 20 * 60 * 1000),
        env: {
          WARM_RADAR_CHUNK_SIZE: env.WARM_RADAR_CHUNK_SIZE || "5",
          WARM_RADAR_CHUNK_DELAY_MS: env.WARM_RADAR_CHUNK_DELAY_MS || "200",
          RADAR_COMPANY_CONCURRENCY: env.RADAR_COMPANY_CONCURRENCY || "2",
          RADAR_COMPANY_TIMEOUT_MS: env.RADAR_COMPANY_TIMEOUT_MS || "45000",
        },
      }),
    );
  }

  return stages;
}

function truncate(value = "", maxLength = 3500) {
  const text = String(value || "");
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}\n... truncated ${text.length - maxLength} chars`;
}

function runStage(stageConfig) {
  return new Promise((resolve) => {
    const startedAt = new Date();
    const child = spawn(stageConfig.command, stageConfig.args, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        ...stageConfig.env,
      },
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 5000);
    }, stageConfig.timeoutMs);

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeout);
      const finishedAt = new Date();
      resolve({
        name: stageConfig.name,
        command: [stageConfig.command, ...stageConfig.args].join(" "),
        required: stageConfig.required,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        exitCode: code,
        signal,
        timedOut,
        ok: code === 0 && !timedOut,
        stdout: truncate(stdout),
        stderr: truncate(stderr),
      });
    });
  });
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function countArray(value) {
  return Array.isArray(value) ? value.length : 0;
}

function sourceMetrics(report = {}, sourceId) {
  const source = (report.sources || []).find((item) => item.id === sourceId) || {};
  const metrics = source.metrics || {};
  return {
    label: source.label || sourceId,
    skipped: Boolean(source.skipped),
    skipReason: source.skipReason || "",
    decision: source.decision || "",
    raw: Number(metrics.raw || 0),
    indiaPassed: Number(metrics.indiaPassed || 0),
    profilePassed: Number(metrics.profilePassed || 0),
    verifiedBackupCandidates: Number(metrics.verifiedBackupCandidates || 0),
    visibleDirect: Number(metrics.visibleDirect || 0),
    visibleVerifiedBackup: Number(metrics.visibleVerifiedBackup || 0),
    missingEnv: source.missingEnv || [],
    error: source.error || "",
  };
}

function summarizeMixedSourceGate(report = {}) {
  const totals = report.totals || {};
  return {
    generatedAt: report.generatedAt || "",
    networkRun: Boolean(report.networkRun),
    selectedSourceIds: report.config?.selectedSourceIds || [],
    raw: Number(totals.raw || 0),
    indiaPassed: Number(totals.indiaPassed || 0),
    profilePassed: Number(totals.profilePassed || 0),
    verifiedBackupCandidates: Number(totals.verifiedBackupCandidates || 0),
    visibleDirect: Number(totals.visibleDirect || 0),
    visibleVerifiedBackup: Number(totals.visibleVerifiedBackup || 0),
    sources: {
      adzunaVerifiedIndia: sourceMetrics(report, "adzuna_verified_india"),
      adzunaIndia: sourceMetrics(report, "adzuna_india"),
      findwork: sourceMetrics(report, "findwork"),
      jooble: sourceMetrics(report, "jooble"),
    },
  };
}

function summarizeJuniorCompanyDiscovery(report = {}) {
  return {
    generatedAt: report.generatedAt || "",
    channels: report.channels || [],
    queryLimit: Number(report.queryLimit || 0),
    rawJobs: Number(report.rawJobs || 0),
    scoredJobs: Number(report.scoredJobs || 0),
    companyLeads: countArray(report.topCompanyLeads),
    verificationQueue: countArray(report.verificationQueue),
    channelSummary: report.channelSummary || {},
    topCompanies: (report.topCompanyLeads || []).slice(0, 10).map((lead) => ({
      company: lead.company || "",
      score: Number(lead.score || 0),
      jobs: Number(lead.jobs || 0),
      freshJobs: Number(lead.freshJobs || 0),
      juniorJobs: Number(lead.juniorJobs || 0),
      sources: lead.sources || [],
      recommendedAction: lead.recommendedAction || "",
    })),
  };
}

function summarizeRoleFirst(report = {}) {
  const summary = report.summary || {};
  return {
    generatedAt: report.generatedAt || "",
    roleLeadsFound: Number(summary.roleLeadsFound || 0),
    roleLeadsInspected: Number(summary.roleLeadsInspected || 0),
    directAtsResolved: Number(summary.directAtsResolved || 0),
    goldRoleProducers: Number(summary.goldRoleProducers || 0),
    seedCandidatesAdded: Number(summary.seedCandidatesAdded || 0),
    officialBacktraceQueue: countArray(report.officialBacktraceQueue),
    decisions: summary.decisions || {},
    topGoldProducers: (report.juniorProducerScorecard?.activeJuniorProducers || [])
      .slice(0, 8)
      .map((row) => ({
        company: row.company || "",
        atsType: row.atsType || "",
        trustedPreviewJunior: Number(row.trustedPreviewJunior || 0),
        producerScore: Number(row.producerScore || 0),
        nextAction: row.nextAction || "",
      })),
  };
}

function summarizeReports() {
  const dailyQuality = readJson(path.join(REPORTS_DIR, "daily-quality-gate-latest.json"));
  const sourceHealth = readJson(path.join(REPORTS_DIR, "source-health-latest.json"));
  const tavilyDiscovery = readJson(path.join(REPORTS_DIR, "web-discovery-fresh-remote-latest.json"));
  const tavilyHandoff = readJson(path.join(REPORTS_DIR, "tavily-discovery-handoff-latest.json"));
  const tavilyPlatformIngest = readJson(
    path.join(REPORTS_DIR, "tavily-platform-leads-ingest-latest.json"),
  );
  const jobsPipeSmoke = readJson(path.join(REPORTS_DIR, "jobspipe-smoke-latest.json"));
  const jobsPipeProbe = readJson(path.join(REPORTS_DIR, "jobspipe-probe-latest.json"));
  const jobsPipeSupply = readJson(path.join(REPORTS_DIR, "jobspipe-supply-latest.json"));
  const wellfound = readJson(path.join(REPORTS_DIR, "wellfound-export-ingest-latest.json"));
  const wellfoundStartup = readJson(
    path.join(REPORTS_DIR, "wellfound-startup-source-pipeline-latest.json"),
  );
  const naukriProduct = readJson(path.join(REPORTS_DIR, "naukri-product-company-radar-latest.json"));
  const cutshort = readJson(path.join(REPORTS_DIR, "cutshort-export-ingest-latest.json"));
  const manual = readJson(path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.json"));
  const resolver = readJson(path.join(REPORTS_DIR, "fresh-direct-ats-resolver-latest.json"));
  const mixedSourceGate = readJson(path.join(REPORTS_DIR, "mixed-source-gate-latest.json"));
  const juniorCompanyDiscovery = readJson(path.join(REPORTS_DIR, "junior-source-discovery-leads.json"));
  const roleFirst = readJson(path.join(REPORTS_DIR, "role-first-junior-gold-pipeline-latest.json"));
  const scout = readJson(path.join(REPORTS_DIR, "radar-scout", "latest.json"));
  const promotions = readJson(
    path.join(REPORTS_DIR, "radar-scout", "promotion-candidates.json"),
    [],
  );

  const finalPreview = dailyQuality.finalPreview || {};
  const directAtsTarget = finalPreview.directAtsTarget || {};
  const dailyDelivery = finalPreview.dailyDelivery || {};

  return {
    dailyQuality: {
      generatedAt: dailyQuality.generatedAt || "",
      companiesScanned: Number(dailyQuality.registry?.companiesScanned || 0),
      fetchErrors: Number(dailyQuality.registry?.fetchErrorsOrTimeouts || 0),
      jobsScanned: Number(dailyQuality.gates?.scanned || 0),
      indiaFreshnessPassed: Number(dailyQuality.gates?.indiaFreshnessPassed || 0),
      profilePassed: Number(dailyQuality.gates?.zeroToFourPassed || 0),
      visibleJobs: Number(finalPreview.count || 0),
      freshQualifiedJobs: Number(finalPreview.primaryFreshCount || 0),
      newlyFoundJobs: Number(finalPreview.newArrivalCount || 0),
      applyTodayJobs: Number(finalPreview.laneCounts?.applyToday || 0),
      directAtsJobs: Number(directAtsTarget.count || 0),
      directAtsNewArrivals: Number(directAtsTarget.newArrivalCount || 0),
      dailySendableJobs: Number(dailyDelivery.count || 0),
      dailyDirectJobs: Number(dailyDelivery.directCount || 0),
      workModeCounts: finalPreview.workModeCounts || {},
      deliveryWorkModeCounts: dailyDelivery.workModeCounts || {},
    },
    discovery: {
      jobsPipeSmoke: {
        mode: jobsPipeSmoke.mode || "",
        skipped: Boolean(jobsPipeSmoke.skipped),
        creditsUsed: Number(jobsPipeSmoke.usage?.creditsUsed || 0),
        rawJobs: Number(jobsPipeSmoke.summary?.rawJobs || 0),
        indiaValidJobs: Number(jobsPipeSmoke.summary?.indiaValidJobs || 0),
        zeroToFourProfileFitJobs: Number(jobsPipeSmoke.summary?.zeroToFourProfileFitJobs || 0),
        zeroToFourFitJobs: Number(jobsPipeSmoke.summary?.zeroToFourFitJobs || 0),
        trustedSupplyLeads: Number(jobsPipeSmoke.summary?.trustedSupplyLeads || 0),
        officialSourceCandidates: Number(jobsPipeSmoke.summary?.officialSourceCandidates || 0),
        promoteCandidates: Number(jobsPipeSmoke.summary?.promoteCandidates || 0),
      },
      jobsPipeProbe: {
        mode: jobsPipeProbe.mode || "",
        skipped: Boolean(jobsPipeProbe.skipped),
        creditsUsed: Number(jobsPipeProbe.usage?.creditsUsed || 0),
        rawJobs: Number(jobsPipeProbe.summary?.rawJobs || 0),
        indiaValidJobs: Number(jobsPipeProbe.summary?.indiaValidJobs || 0),
        zeroToFourProfileFitJobs: Number(jobsPipeProbe.summary?.zeroToFourProfileFitJobs || 0),
        zeroToFourFitJobs: Number(jobsPipeProbe.summary?.zeroToFourFitJobs || 0),
        trustedSupplyLeads: Number(jobsPipeProbe.summary?.trustedSupplyLeads || 0),
        officialSourceCandidates: Number(jobsPipeProbe.summary?.officialSourceCandidates || 0),
        promoteCandidates: Number(jobsPipeProbe.summary?.promoteCandidates || 0),
      },
      jobsPipeSupply: {
        mode: jobsPipeSupply.mode || "",
        skipped: Boolean(jobsPipeSupply.skipped),
        creditsUsed: Number(jobsPipeSupply.usage?.creditsUsed || 0),
        rawJobs: Number(jobsPipeSupply.summary?.rawJobs || 0),
        indiaValidJobs: Number(jobsPipeSupply.summary?.indiaValidJobs || 0),
        zeroToFourProfileFitJobs: Number(jobsPipeSupply.summary?.zeroToFourProfileFitJobs || 0),
        zeroToFourFitJobs: Number(jobsPipeSupply.summary?.zeroToFourFitJobs || 0),
        trustedSupplyLeads: Number(jobsPipeSupply.summary?.trustedSupplyLeads || 0),
        officialSourceCandidates: Number(jobsPipeSupply.summary?.officialSourceCandidates || 0),
        promoteCandidates: Number(jobsPipeSupply.summary?.promoteCandidates || 0),
      },
      tavilyEnabled: shouldRunTavily(),
      tavilyQueriesRun: Number(tavilyDiscovery.summary?.queriesRun || 0),
      tavilyOfficialAtsLeads: Number(tavilyDiscovery.summary?.officialAtsLeads || 0),
      tavilyCompanyCareerLeads: Number(tavilyDiscovery.summary?.companyCareerLeads || 0),
      tavilyVerifiedPlatformLeads: Number(tavilyDiscovery.summary?.verifiedPlatformLeads || 0),
      tavilyPromoteCandidates: Number(tavilyDiscovery.summary?.promoteCandidates || 0),
      handoffManualRows: Number(tavilyHandoff.summary?.manualResolverRows || 0),
      handoffAppendedManualRows: Number(tavilyHandoff.summary?.appendedManualRows || 0),
      handoffUpdatedManualRows: Number(tavilyHandoff.summary?.updatedManualRows || 0),
      handoffPlatformJobLeads: Number(tavilyHandoff.summary?.platformJobLeads || 0),
      tavilyPlatformAccepted: Number(tavilyPlatformIngest.summary?.accepted || 0),
      wellfoundAccepted: Number(wellfound.summary?.accepted || 0),
      wellfoundAppended: Number(wellfound.summary?.appended || 0),
      wellfoundStartup: {
        parsedCompanies: Number(wellfoundStartup.radar?.summary?.parsedCompanies || 0),
        backtraceNow: Number(wellfoundStartup.radar?.summary?.backtraceNow || 0),
        checkNext: Number(wellfoundStartup.radar?.summary?.checkNext || 0),
        sourceLeads: Number(wellfoundStartup.sourceLeadCount || 0),
        officialAtsCandidates: Number(
          wellfoundStartup.discovery?.summary?.officialAtsCandidates || 0,
        ),
        careersResolutions: Number(
          wellfoundStartup.discovery?.summary?.resolveCompanyCareers || 0,
        ),
      },
      naukriProduct: {
        parsedCompanies: Number(naukriProduct.summary?.parsedCompanies || 0),
        backtraceNow: Number(naukriProduct.summary?.backtraceNow || 0),
        checkNext: Number(naukriProduct.summary?.checkNext || 0),
        checkLater: Number(naukriProduct.summary?.checkLater || 0),
        lowPriority: Number(naukriProduct.summary?.lowPriority || 0),
      },
      cutshortAccepted: Number(cutshort.summary?.accepted || 0),
      cutshortAppended: Number(cutshort.summary?.appended || 0),
      manualOfficialAtsCandidates: Number(manual.summary?.officialAtsCandidates || 0),
      manualCareersToResolve: Number(manual.summary?.resolveCompanyCareers || 0),
      mixedSourceGate: summarizeMixedSourceGate(mixedSourceGate),
      juniorCompanyDiscovery: summarizeJuniorCompanyDiscovery(juniorCompanyDiscovery),
      roleFirst: summarizeRoleFirst(roleFirst),
    },
    resolver: resolver.summary || {},
    scout: {
      checked: Number(scout.summary?.verificationCandidatesChecked || 0),
      passed: Number(scout.summary?.passed || 0),
      failed: Number(scout.summary?.failed || 0),
      failedByDecision: scout.summary?.failedByDecision || {},
      promotionCandidates: countArray(promotions),
    },
    sourceHealth: sourceHealth.summary || {},
  };
}

function targetStatus(value, target) {
  const current = Number(value || 0);
  return {
    current,
    target,
    met: current >= target,
    gap: Math.max(0, target - current),
  };
}

function buildTargetReport(summary) {
  const q = summary.dailyQuality || {};
  return {
    freshQualifiedJobs: targetStatus(q.freshQualifiedJobs, TARGETS.freshQualifiedJobs),
    newlyFoundJobs: targetStatus(q.newlyFoundJobs, TARGETS.newlyFoundJobs),
    applyTodayJobs: targetStatus(q.applyTodayJobs, TARGETS.applyTodayJobs),
    directAtsJobs: targetStatus(q.directAtsJobs, TARGETS.directAtsJobs),
    visibleJobs: targetStatus(q.visibleJobs, TARGETS.visibleJobs),
  };
}

function buildDecision(summary, targets) {
  const actions = [];

  if (!targets.newlyFoundJobs.met) {
    actions.push({
      priority: 1,
      type: "increase_new_daily_supply",
      reason: `Only ${targets.newlyFoundJobs.current} newly found jobs; target is ${targets.newlyFoundJobs.target}.`,
      next:
        "Work Tavily/Wellfound/Cutshort leads through official-source resolver and scout before building more UI.",
    });
  }

  if (!targets.directAtsJobs.met) {
    actions.push({
      priority: 2,
      type: "increase_direct_ats_supply",
      reason: `Only ${targets.directAtsJobs.current} direct ATS target jobs; target is ${targets.directAtsJobs.target}.`,
      next:
        "Promote only candidates with official careers/ATS proof and passing India/freshness/0-4 gates.",
    });
  }

  if (!targets.applyTodayJobs.met) {
    actions.push({
      priority: 3,
      type: "increase_apply_today_lane",
      reason: `Only ${targets.applyTodayJobs.current} Apply Today jobs; target is ${targets.applyTodayJobs.target}.`,
      next: "Prioritize fresh direct ATS sources that published roles in the last 7 days, with newly found/apply-today tracked separately.",
    });
  }

  if (!targets.visibleJobs.met) {
    actions.push({
      priority: 4,
      type: "increase_visible_quality_pool",
      reason: `Only ${targets.visibleJobs.current} visible gated jobs; target is ${targets.visibleJobs.target}.`,
      next: "Expand proven producers, not raw job boards.",
    });
  }

  if ((summary.scout?.passed || 0) > 0) {
    actions.push({
      priority: 1,
      type: "review_promotion_candidates",
      reason: `${summary.scout.passed} scout candidates passed strict preview gates.`,
      next: "Manually review reports/radar-scout/promotion-candidates.json before ProductCompanyRadar edits.",
    });
  }

  if ((summary.discovery?.manualOfficialAtsCandidates || 0) > 0) {
    actions.push({
      priority: 2,
      type: "verify_official_ats_candidates",
      reason: `${summary.discovery.manualOfficialAtsCandidates} official ATS candidates are waiting in manual discovery.`,
      next: "Run focused scout batches by ATS family and promote only proven producers.",
    });
  }

  const jobsPipeSmoke = summary.discovery?.jobsPipeSmoke || {};
  const jobsPipeProbe = summary.discovery?.jobsPipeProbe || {};
  if (
    (jobsPipeSmoke.rawJobs || 0) > 0 &&
    (jobsPipeSmoke.trustedSupplyLeads || 0) === 0 &&
    (jobsPipeSmoke.officialSourceCandidates || 0) === 0
  ) {
    actions.push({
      priority: 2,
      type: "tighten_jobspipe_query",
      reason: `JobsPipe smoke returned ${jobsPipeSmoke.rawJobs} raw jobs but no trusted fit or official-source candidates.`,
      next: "Do not spend the full 10-credit run until the query shape improves.",
    });
  } else if (
    (jobsPipeSmoke.trustedSupplyLeads || 0) >= 1 ||
    (jobsPipeSmoke.officialSourceCandidates || 0) >= 1
  ) {
    actions.push({
      priority: 2,
      type: "run_jobspipe_full_discovery",
      reason: "JobsPipe smoke produced useful gated supply or official-source candidates.",
      next: "Run npm.cmd run supply:jobspipe, then scout official candidates before promotion.",
    });
  }

  if (
    (jobsPipeProbe.creditsUsed || 0) > 0 &&
    (jobsPipeProbe.promoteCandidates || 0) === 0 &&
    (jobsPipeProbe.trustedSupplyLeads || 0) === 0
  ) {
    actions.push({
      priority: 2,
      type: "pause_jobspipe_spend",
      reason: `JobsPipe probe spent ${jobsPipeProbe.creditsUsed} credits for ${jobsPipeProbe.rawJobs} raw jobs and 0 promote candidates.`,
      next: "Use JobsPipe only for targeted company/source verification until a new query shape proves better yield.",
    });
  }

  const mixedGate = summary.discovery?.mixedSourceGate || {};
  const adzunaIndia = mixedGate.sources?.adzunaIndia || {};
  const adzunaVerifiedIndia = mixedGate.sources?.adzunaVerifiedIndia || {};
  const findwork = mixedGate.sources?.findwork || {};
  const jooble = mixedGate.sources?.jooble || {};
  const juniorDiscovery = summary.discovery?.juniorCompanyDiscovery || {};
  const roleFirst = summary.discovery?.roleFirst || {};
  const wellfoundStartup = summary.discovery?.wellfoundStartup || {};
  const naukriProduct = summary.discovery?.naukriProduct || {};

  if ((adzunaIndia.profilePassed || 0) >= 10 || (adzunaIndia.verifiedBackupCandidates || 0) >= 5) {
    actions.push({
      priority: 1,
      type: "use_adzuna_for_company_discovery",
      reason: `Adzuna India produced ${adzunaIndia.profilePassed || 0} profile-fit rows and ${adzunaIndia.verifiedBackupCandidates || 0} verified-source candidates.`,
      next:
        "Use Adzuna to backtrace companies to official ATS pages; do not deliver Adzuna board URLs directly.",
    });
  }

  if ((adzunaVerifiedIndia.raw || 0) > 0 && (adzunaVerifiedIndia.visibleVerifiedBackup || 0) === 0) {
    actions.push({
      priority: 2,
      type: "tighten_adzuna_verified_remote_gate",
      reason: `Adzuna verified India returned ${adzunaVerifiedIndia.raw} raw rows but ${adzunaVerifiedIndia.visibleVerifiedBackup || 0} visible verified-source rows.`,
      next: "Keep the remote/hybrid label strict; use the company names as official-source leads.",
    });
  }

  if ((juniorDiscovery.companyLeads || 0) >= 10) {
    actions.push({
      priority: 1,
      type: "verify_api_company_leads",
      reason: `Adzuna/Jooble junior discovery produced ${juniorDiscovery.companyLeads} company leads and ${juniorDiscovery.verificationQueue || 0} verification queue rows.`,
      next: "Work the top queue through official careers/ATS backtrace, then scout before promotion.",
    });
  }

  if ((findwork.raw || 0) > 0 && (findwork.profilePassed || 0) < 20) {
    actions.push({
      priority: 3,
      type: "keep_findwork_low_priority",
      reason: `FindWork returned ${findwork.raw} raw rows but only ${findwork.profilePassed || 0} profile-fit rows.`,
      next: "Use FindWork as occasional discovery fuel, not as a primary daily source.",
    });
  }

  if (jooble.skipped || (juniorDiscovery.channelSummary?.jooble?.jobs || 0) > 0) {
    actions.push({
      priority: 2,
      type: "use_jooble_for_company_discovery_only",
      reason: `Jooble yielded ${juniorDiscovery.channelSummary?.jooble?.jobs || 0} discovery rows and is not trusted for direct delivery.`,
      next: "Treat Jooble as a company-name signal; require official ATS proof before any promotion.",
    });
  }

  if ((roleFirst.goldRoleProducers || 0) > 0 || (roleFirst.officialBacktraceQueue || 0) > 0) {
    actions.push({
      priority: 1,
      type: "continue_role_first_backtrace",
      reason: `Role-first found ${roleFirst.goldRoleProducers || 0} gold producers and ${roleFirst.officialBacktraceQueue || 0} companies needing official backtrace.`,
      next: "Prioritize official-source resolution for the backtrace queue before broadening more queries.",
    });
  }

  if ((wellfoundStartup.careersResolutions || 0) > 0) {
    actions.push({
      priority: 1,
      type: "resolve_wellfound_remote_company_sources",
      reason: `Wellfound remote-company paste produced ${wellfoundStartup.sourceLeads || 0} source leads and ${wellfoundStartup.careersResolutions} company careers resolutions.`,
      next:
        "Use Tavily/search only on the highest ranked companies to find official careers/ATS, then scout before promotion.",
    });
  }

  if ((naukriProduct.backtraceNow || 0) > 0 || (naukriProduct.checkNext || 0) > 0) {
    actions.push({
      priority: 2,
      type: "resolve_naukri_product_company_sources",
      reason: `Naukri product-company paste produced ${naukriProduct.backtraceNow || 0} backtrace-now and ${naukriProduct.checkNext || 0} check-next company seeds.`,
      next:
        "Use it as India product-company radar only; search official careers/ATS for fresh remote/hybrid/India software roles before promotion.",
    });
  }

  if (!actions.length) {
    actions.push({
      priority: 5,
      type: "maintain_quality_supply",
      reason: "Core supply targets are met.",
      next: "Keep rotating scout batches and monitor newly found jobs so supply does not go stale.",
    });
  }

  return actions.sort((a, b) => a.priority - b.priority);
}

function buildMarkdown(report) {
  const q = report.summary.dailyQuality;
  const d = report.summary.discovery;
  const mixedGate = d.mixedSourceGate || {};
  const juniorDiscovery = d.juniorCompanyDiscovery || {};
  const roleFirst = d.roleFirst || {};
  const scout = report.summary.scout;
  const source = report.summary.sourceHealth;
  const targets = report.targets;
  const lines = [
    "# Supply Agent",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Mission",
    "",
    "Increase fresh qualified job supply for Indian engineers without turning NextOffer into a noisy job board.",
    "",
    "## No-Noise Rules",
    "",
    "- Raw Tavily, Wellfound, Cutshort, Naukri, YC, or manual leads are never user-visible.",
    "- Discovery rows must resolve to official careers/ATS proof before ProductCompanyRadar promotion.",
    "- Existing freshness, India eligibility, role, 0-4/senior, source trust, duplicate, and company quality gates stay in charge.",
    "- This command does not send Telegram jobs and does not edit ProductCompanyRadar.",
    "- Cache warming is opt-in via `SUPPLY_AGENT_WARM_CACHE=1` and still uses strict cache gates.",
    "",
    "## Targets",
    "",
    "| KPI | Current | Target | Status |",
    "| --- | ---: | ---: | --- |",
  ];

  for (const [key, item] of Object.entries(targets)) {
    lines.push(`| ${key} | ${item.current} | ${item.target} | ${item.met ? "met" : `gap ${item.gap}`} |`);
  }

  lines.push(
    "",
    "## Current Quality",
    "",
    `- Latest quality report: ${q.generatedAt || "missing"}`,
    `- Companies scanned: ${q.companiesScanned}`,
    `- Fetch errors/timeouts: ${q.fetchErrors}`,
    `- Jobs scanned: ${q.jobsScanned}`,
    `- India + freshness passed: ${q.indiaFreshnessPassed}`,
    `- 0-4 profile passed: ${q.profilePassed}`,
    `- Visible gated jobs: ${q.visibleJobs}`,
    `- Fresh qualified jobs: ${q.freshQualifiedJobs}`,
    `- Newly found jobs: ${q.newlyFoundJobs}`,
    `- Apply Today jobs: ${q.applyTodayJobs}`,
    `- Direct ATS target jobs: ${q.directAtsJobs}`,
    `- Direct ATS new arrivals: ${q.directAtsNewArrivals}`,
    `- Daily sendable jobs: ${q.dailySendableJobs}`,
    `- Work modes: remote=${q.workModeCounts.remote || 0}, hybrid=${q.workModeCounts.hybrid || 0}, onsite=${q.workModeCounts.onsite || 0}`,
    "",
    "## Discovery Inputs",
    "",
    `- JobsPipe smoke mode/skipped: ${d.jobsPipeSmoke?.mode || "missing"}/${d.jobsPipeSmoke?.skipped ? "yes" : "no"}`,
    `- JobsPipe smoke credits/raw/profile-fit/trusted/official: ${d.jobsPipeSmoke?.creditsUsed || 0}/${d.jobsPipeSmoke?.rawJobs || 0}/${d.jobsPipeSmoke?.zeroToFourProfileFitJobs || 0}/${d.jobsPipeSmoke?.trustedSupplyLeads || 0}/${d.jobsPipeSmoke?.officialSourceCandidates || 0}`,
    `- JobsPipe probe credits/raw/profile-fit/trusted/official: ${d.jobsPipeProbe?.creditsUsed || 0}/${d.jobsPipeProbe?.rawJobs || 0}/${d.jobsPipeProbe?.zeroToFourProfileFitJobs || 0}/${d.jobsPipeProbe?.trustedSupplyLeads || 0}/${d.jobsPipeProbe?.officialSourceCandidates || 0}`,
    `- JobsPipe supply credits/raw/profile-fit/trusted/official: ${d.jobsPipeSupply?.creditsUsed || 0}/${d.jobsPipeSupply?.rawJobs || 0}/${d.jobsPipeSupply?.zeroToFourProfileFitJobs || 0}/${d.jobsPipeSupply?.trustedSupplyLeads || 0}/${d.jobsPipeSupply?.officialSourceCandidates || 0}`,
    `- Tavily enabled this run: ${d.tavilyEnabled ? "yes" : "no"}`,
    `- Tavily queries run: ${d.tavilyQueriesRun}`,
    `- Tavily official ATS leads: ${d.tavilyOfficialAtsLeads}`,
    `- Tavily company career leads: ${d.tavilyCompanyCareerLeads}`,
    `- Tavily verified platform leads: ${d.tavilyVerifiedPlatformLeads}`,
    `- Handoff manual resolver rows: ${d.handoffManualRows}`,
    `- Handoff appended/updated manual rows: ${d.handoffAppendedManualRows}/${d.handoffUpdatedManualRows}`,
    `- Platform job leads: ${d.handoffPlatformJobLeads}`,
    `- Tavily platform accepted role leads: ${d.tavilyPlatformAccepted}`,
    `- Wellfound accepted/appended: ${d.wellfoundAccepted}/${d.wellfoundAppended}`,
    `- Wellfound startup companies/backtrace-now/check-next: ${d.wellfoundStartup?.parsedCompanies || 0}/${d.wellfoundStartup?.backtraceNow || 0}/${d.wellfoundStartup?.checkNext || 0}`,
    `- Wellfound startup source leads/careers resolutions: ${d.wellfoundStartup?.sourceLeads || 0}/${d.wellfoundStartup?.careersResolutions || 0}`,
    `- Naukri product companies/backtrace-now/check-next: ${d.naukriProduct?.parsedCompanies || 0}/${d.naukriProduct?.backtraceNow || 0}/${d.naukriProduct?.checkNext || 0}`,
    `- Cutshort accepted/appended: ${d.cutshortAccepted}/${d.cutshortAppended}`,
    `- Manual official ATS candidates: ${d.manualOfficialAtsCandidates}`,
    `- Manual careers pages to resolve: ${d.manualCareersToResolve}`,
    "",
    "## API Value Extraction",
    "",
    `- Mixed source gate network run: ${mixedGate.networkRun ? "yes" : "no"}`,
    `- Mixed source selected APIs: ${(mixedGate.selectedSourceIds || []).join(", ") || "none"}`,
    `- Mixed source raw/India/profile/verified-source candidates: ${mixedGate.raw || 0}/${mixedGate.indiaPassed || 0}/${mixedGate.profilePassed || 0}/${mixedGate.verifiedBackupCandidates || 0}`,
    "",
    "| API | Raw | India | Profile | Verified Candidates | Decision |",
    "| --- | ---: | ---: | ---: | ---: | --- |",
    ...Object.values(mixedGate.sources || {}).map(
      (item) =>
        `| ${item.label || "unknown"} | ${item.raw || 0} | ${item.indiaPassed || 0} | ${item.profilePassed || 0} | ${item.verifiedBackupCandidates || 0} | ${item.skipped ? `skipped:${item.skipReason || "unknown"}` : item.decision || "unknown"} |`,
    ),
    "",
    `- Junior API channels: ${(juniorDiscovery.channels || []).join(", ") || "none"}`,
    `- Junior raw/scored/company leads/verification queue: ${juniorDiscovery.rawJobs || 0}/${juniorDiscovery.scoredJobs || 0}/${juniorDiscovery.companyLeads || 0}/${juniorDiscovery.verificationQueue || 0}`,
    `- Top company leads: ${(juniorDiscovery.topCompanies || [])
      .slice(0, 8)
      .map((item) => `${item.company}(${item.sources.join("+")}, score=${item.score})`)
      .join(", ") || "none"}`,
    `- Role-first leads inspected/direct ATS/gold producers/backtrace queue: ${roleFirst.roleLeadsInspected || 0}/${roleFirst.directAtsResolved || 0}/${roleFirst.goldRoleProducers || 0}/${roleFirst.officialBacktraceQueue || 0}`,
    `- Role-first top producers: ${(roleFirst.topGoldProducers || [])
      .slice(0, 5)
      .map((item) => `${item.company}(${item.atsType}, score=${item.producerScore})`)
      .join(", ") || "none"}`,
    "",
    "## Official Proof Queue",
    "",
    `- Scout checked: ${scout.checked}`,
    `- Scout passed: ${scout.passed}`,
    `- Scout failed: ${scout.failed}`,
    `- Promotion candidates file rows: ${scout.promotionCandidates}`,
    `- Scout failure mix: ${Object.entries(scout.failedByDecision || {})
      .map(([key, count]) => `${key}=${count}`)
      .join(", ") || "none"}`,
    "",
    "## Source Health",
    "",
    `- Sources configured/enabled: ${source.sourcesConfigured || 0}/${source.sourcesEnabled || 0}`,
    `- Raw/unique jobs: ${source.rawJobs || 0}/${source.uniqueJobs || 0}`,
    `- Profile-passed jobs: ${source.passedProfile || 0}`,
    `- Remote/hybrid/onsite: ${source.remote || 0}/${source.hybrid || 0}/${source.onsite || 0}`,
    "",
    "## Agent Decision",
    "",
  );

  for (const action of report.actions) {
    lines.push(`- ${action.type}: ${action.reason} Next: ${action.next}`);
  }

  lines.push(
    "",
    "## Stages",
    "",
    "| Stage | Status | Duration | Required |",
    "| --- | --- | ---: | --- |",
  );

  for (const item of report.stages) {
    lines.push(
      `| ${item.name} | ${item.ok ? "ok" : item.timedOut ? "timeout" : "failed"} | ${Math.round(
        item.durationMs / 1000,
      )}s | ${item.required ? "yes" : "no"} |`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  const startedAt = new Date();
  const results = [];
  const stages = buildStages();
  const reportOnly = readBooleanEnv("SUPPLY_AGENT_REPORT_ONLY", false);

  console.log("Supply Agent started.");
  console.log("Rule: discovery is not delivery; official proof plus existing gates decide.");

  if (reportOnly) {
    console.log("Report-only mode: reading latest reports without running source stages.");
  } else {
    for (const stageConfig of stages) {
      console.log(`\n=== ${stageConfig.name} ===`);
      const result = await runStage(stageConfig);
      results.push(result);

      if (!result.ok && result.required) {
        console.error(`Required stage failed: ${stageConfig.name}`);
        break;
      }
    }
  }

  const finishedAt = new Date();
  const requiredFailed = results.some((item) => item.required && !item.ok);
  const summary = summarizeReports();
  const targets = buildTargetReport(summary);
  const actions = buildDecision(summary, targets);
  const report = {
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    status: reportOnly ? "report_only" : requiredFailed ? "failed" : "ok",
    reportOnly,
    targets,
    actions,
    summary,
    stages: results,
  };

  writeReport(report);
  console.log(`\nSupply Agent ${report.status}.`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(
    `KPI: newlyFound=${targets.newlyFoundJobs.current}/${targets.newlyFoundJobs.target}, directATS=${targets.directAtsJobs.current}/${targets.directAtsJobs.target}, visible=${targets.visibleJobs.current}/${targets.visibleJobs.target}`,
  );

  if (requiredFailed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Supply Agent failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  TARGETS,
  buildDecision,
  buildMarkdown,
  buildStages,
  buildTargetReport,
  readBooleanEnv,
  readNumberEnv,
  summarizeReports,
};
