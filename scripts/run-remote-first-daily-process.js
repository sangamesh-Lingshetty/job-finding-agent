require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.REMOTE_DAILY_PROCESS_JSON ||
  path.join(REPORTS_DIR, "remote-first-daily-process-latest.json");
const OUTPUT_MD =
  process.env.REMOTE_DAILY_PROCESS_MD ||
  path.join(REPORTS_DIR, "remote-first-daily-process-latest.md");

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function getRotatingScoutOffset() {
  const limit = numberEnv("RADAR_SCOUT_VERIFY_LIMIT", 15);
  const span = numberEnv("REMOTE_DAILY_SCOUT_ROTATION_SPAN", 150);
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(span) || span <= 0) {
    return 0;
  }

  const dayIndex = Math.floor(Date.now() / 86400000);
  return (dayIndex * limit) % span;
}

function stage(name, args, options = {}) {
  return {
    name,
    command: process.execPath,
    args,
    timeoutMs: Number(options.timeoutMs || numberEnv("REMOTE_DAILY_STAGE_TIMEOUT_MS", 10 * 60 * 1000)),
    required: options.required !== false,
    env: options.env || {},
  };
}

function buildStages() {
  return [
    stage("fresh_job_signal_engine", ["scripts/run-fresh-job-signal-engine.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_FRESH_SIGNAL_TIMEOUT_MS", 25 * 60 * 1000),
      required: false,
      env: {
        FRESH_SIGNAL_TAVILY_QUERY_LIMIT:
          process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT || "12",
        FRESH_SIGNAL_DIFF_SURFACE_LIMIT:
          process.env.FRESH_SIGNAL_DIFF_SURFACE_LIMIT || "30",
        FRESH_SIGNAL_DIFF_CONCURRENCY:
          process.env.FRESH_SIGNAL_DIFF_CONCURRENCY || "3",
        FRESH_SIGNAL_WRITE_CACHE:
          process.env.FRESH_SIGNAL_WRITE_CACHE || "1",
      },
    }),
    stage("quality_daily_first", ["scripts/build-daily-quality-gate-report.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_QUALITY_TIMEOUT_MS", 10 * 60 * 1000),
      env: {
        DAILY_QUALITY_COMPANY_LIMIT: process.env.DAILY_QUALITY_COMPANY_LIMIT || "120",
        DAILY_QUALITY_CONCURRENCY: process.env.DAILY_QUALITY_CONCURRENCY || "3",
      },
    }),
    stage("wellfound_startup_radar", ["scripts/build-wellfound-startup-radar-report.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_WELLFOUND_RADAR_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("wellfound_export_ingest", ["scripts/ingest-wellfound-remote-export.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_WELLFOUND_INGEST_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("cutshort_export_ingest", ["scripts/ingest-cutshort-remote-export.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_CUTSHORT_INGEST_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("manual_remote_source_discovery", ["scripts/build-manual-remote-source-discovery.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_MANUAL_DISCOVERY_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("source_fresh_direct_resolver", ["scripts/run-fresh-direct-ats-resolver.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_RESOLVER_TIMEOUT_MS", 12 * 60 * 1000),
      required: false,
      env: {
        FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT:
          process.env.FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT || "5",
      },
    }),
    stage("radar_candidate_scout_batch", ["scripts/radar-scout.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_RADAR_SCOUT_TIMEOUT_MS", 8 * 60 * 1000),
      required: false,
      env: {
        RADAR_SCOUT_APPROVED_LIMIT: process.env.RADAR_SCOUT_APPROVED_LIMIT || "0",
        RADAR_SCOUT_VERIFY_LIMIT: process.env.RADAR_SCOUT_VERIFY_LIMIT || "15",
        RADAR_SCOUT_VERIFY_OFFSET:
          process.env.RADAR_SCOUT_VERIFY_OFFSET || String(getRotatingScoutOffset()),
        RADAR_SCOUT_CONCURRENCY: process.env.RADAR_SCOUT_CONCURRENCY || "2",
        RADAR_SCOUT_COMPANY_TIMEOUT_MS:
          process.env.RADAR_SCOUT_COMPANY_TIMEOUT_MS || "45000",
        RADAR_SCOUT_ATS_TYPES:
          process.env.RADAR_SCOUT_ATS_TYPES || "ashby,lever,greenhouse,keka,kula,rippling,pyjamahr",
      },
    }),
    stage("radar_source_priority", ["scripts/build-radar-source-priority.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_SOURCE_PRIORITY_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("cache_warm_direct_radar", ["scripts/warm-strict-india-cache.js", "radar"], {
      timeoutMs: numberEnv("REMOTE_DAILY_RADAR_WARM_TIMEOUT_MS", 20 * 60 * 1000),
      env: {
        WARM_RADAR_CHUNK_SIZE: process.env.WARM_RADAR_CHUNK_SIZE || "5",
        WARM_RADAR_CHUNK_DELAY_MS: process.env.WARM_RADAR_CHUNK_DELAY_MS || "200",
        RADAR_COMPANY_CONCURRENCY: process.env.RADAR_COMPANY_CONCURRENCY || "2",
        RADAR_COMPANY_TIMEOUT_MS: process.env.RADAR_COMPANY_TIMEOUT_MS || "45000",
      },
    }),
    stage("release_roles_exact", ["scripts/audit-role-release-readiness.js"], {
      timeoutMs: numberEnv("REMOTE_DAILY_RELEASE_TIMEOUT_MS", 8 * 60 * 1000),
      required: false,
      env: {
        RELEASE_AUDIT_CACHE_SCAN_LIMIT:
          process.env.RELEASE_AUDIT_CACHE_SCAN_LIMIT || "3000",
        RELEASE_AUDIT_CACHE_WINDOW_DAYS:
          process.env.RELEASE_AUDIT_CACHE_WINDOW_DAYS || "14",
      },
    }),
  ];
}

function truncate(value = "", maxLength = 3000) {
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
        required: stageConfig.required,
        command: [stageConfig.command, ...stageConfig.args].join(" "),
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

function getDailyQualitySummary() {
  const report = readJson(path.join(REPORTS_DIR, "daily-quality-gate-latest.json"));
  const finalPreview = report.finalPreview || {};
  const directAtsTarget = finalPreview.directAtsTarget || {};
  const delivery = finalPreview.dailyDelivery || {};

  return {
    companiesScanned: report.registry?.companiesScanned || 0,
    fetchErrors: report.registry?.fetchErrorsOrTimeouts || 0,
    directJobsScanned: report.gates?.scanned || 0,
    indiaFreshnessPassed: report.gates?.indiaFreshnessPassed || 0,
    profilePassed: report.gates?.zeroToFourPassed || 0,
    finalVisible: finalPreview.count || 0,
    freshNewArrivals: finalPreview.newArrivalCount || 0,
    directAtsTarget: directAtsTarget.count || 0,
    dailySendable: delivery.count || 0,
    previewWorkModes: finalPreview.workModeCounts || {},
    deliveryWorkModes: delivery.workModeCounts || {},
  };
}

function getResolverSummary() {
  const report = readJson(path.join(REPORTS_DIR, "fresh-direct-ats-resolver-latest.json"));
  return report.summary || {};
}

function getRadarWarmSummary() {
  const report = readJson(path.join(REPORTS_DIR, "warm-strict-india-cache-radar-latest.json"));
  return {
    plannedCompanies: report.plannedCompanies || 0,
    totalEligibleCompanies: report.totalEligibleCompanies || 0,
    chunkSize: report.chunkSize || 0,
    chunksCompleted: report.chunksCompleted || 0,
    chunksFailed: report.chunksFailed || 0,
    rawJobs: report.rawJobs || 0,
    uniqueJobs: report.uniqueJobs || 0,
    strictUniqueJobs: report.strictUniqueJobs || 0,
    savedJobs: report.savedJobs || 0,
  };
}

function getCandidateScoutSummary() {
  const report = readJson(path.join(REPORTS_DIR, "radar-scout", "latest.json"));
  return {
    offset: report.config?.verifyOffset || 0,
    checked: report.summary?.verificationCandidatesChecked || 0,
    passed: report.summary?.passed || 0,
    failed: report.summary?.failed || 0,
    failedByDecision: report.summary?.failedByDecision || {},
  };
}

function getWellfoundIngestSummary() {
  const report = readJson(path.join(REPORTS_DIR, "wellfound-export-ingest-latest.json"));
  return {
    skipped: Boolean(report.skipped),
    companyBlocks: report.summary?.companyBlocks || 0,
    rawCandidates: report.summary?.rawCandidates || 0,
    accepted: report.summary?.accepted || 0,
    appended: report.summary?.appended || 0,
    duplicates: report.summary?.duplicates || 0,
  };
}

function getCutshortIngestSummary() {
  const report = readJson(path.join(REPORTS_DIR, "cutshort-export-ingest-latest.json"));
  return {
    skipped: Boolean(report.skipped),
    rawCandidates: report.summary?.rawCandidates || 0,
    accepted: report.summary?.accepted || 0,
    appended: report.summary?.appended || 0,
    duplicates: report.summary?.duplicates || 0,
    rejected: report.summary?.rejected || 0,
  };
}

function getWellfoundStartupRadarSummary() {
  const report = readJson(path.join(REPORTS_DIR, "wellfound-startup-radar-latest.json"));
  return {
    parsedCompanies: report.summary?.parsedCompanies || 0,
    backtraceNow: report.summary?.backtraceNow || 0,
    checkNext: report.summary?.checkNext || 0,
    checkLater: report.summary?.checkLater || 0,
    lowPriority: report.summary?.lowPriority || 0,
  };
}

function getFreshSignalSummary() {
  const report = readJson(path.join(REPORTS_DIR, "fresh-job-signal-engine-latest.json"));
  return {
    status: report.status || "missing",
    webQueriesRun: Number(report.summary?.webRadar?.queriesRun || 0),
    webOfficialAtsLeads: Number(report.summary?.webRadar?.officialAtsLeads || 0),
    webPromoteCandidates: Number(report.summary?.webRadar?.promoteCandidates || 0),
    memoryCompanies: Number(report.summary?.memory?.companies || 0),
    memorySurfaces: Number(report.summary?.memory?.surfaces || 0),
    memoryVerifiedSurfaces: Number(report.summary?.memory?.verifiedSurfaces || 0),
    memoryRawSignals: Number(report.summary?.memory?.rawJobSignals || 0),
    diffSurfacesChecked: Number(report.summary?.diff?.surfacesChecked || 0),
    diffNewFingerprints: Number(report.summary?.diff?.newFingerprints || 0),
    diffStrongMatches: Number(report.summary?.diff?.strongMatches || 0),
    diffRemoteStrongMatches: Number(report.summary?.diff?.remoteStrongMatches || 0),
    diffCacheSavedJobs: Number(report.summary?.diff?.cacheSavedJobs || 0),
    diffCacheSkipped: Boolean(report.summary?.diff?.cacheWriteSkipped),
    diffCacheSkipReason: report.summary?.diff?.cacheWriteSkippedReason || "",
  };
}

function buildSummary() {
  return {
    freshSignalEngine: getFreshSignalSummary(),
    dailyQuality: getDailyQualitySummary(),
    wellfoundStartupRadar: getWellfoundStartupRadarSummary(),
    wellfoundIngest: getWellfoundIngestSummary(),
    cutshortIngest: getCutshortIngestSummary(),
    resolver: getResolverSummary(),
    candidateScout: getCandidateScoutSummary(),
    radarWarm: getRadarWarmSummary(),
  };
}

function buildMarkdown(report) {
  const freshSignal = report.summary.freshSignalEngine;
  const q = report.summary.dailyQuality;
  const startupRadar = report.summary.wellfoundStartupRadar;
  const wellfound = report.summary.wellfoundIngest;
  const cutshort = report.summary.cutshortIngest;
  const resolver = report.summary.resolver;
  const scout = report.summary.candidateScout;
  const warm = report.summary.radarWarm;
  const lines = [
    "# Remote-First Daily Process",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Rule",
    "",
    "This process is for trusted shortlist supply, not a job board. Verified platforms and future search APIs are discovery only. A source becomes trusted supply only after official careers/ATS proof and existing gates pass.",
    "",
    "## Flow",
    "",
    "1. Run the Fresh Job Signal Engine: wide web radar, supply memory ingest, and diff-based official-source crawl.",
    "2. Measure current quality after discovery has refreshed the known universe.",
    "3. Convert pasted Wellfound Discover startups into a report-only StartupRadar backtrace queue.",
    "4. Ingest a pasted Wellfound Remote export into strict verified startup source rows when present.",
    "5. Ingest pasted Cutshort saved-search winners into the same strict verified-source gate when present.",
    "6. Normalize manual/API remote leads into official-source candidates.",
    "7. Resolve verified winners into official-source candidates.",
    "8. Scout a small official ATS candidate batch without remeasuring approved companies.",
    "9. Build source priority so promotion work is evidence-led.",
    "10. Warm direct ProductCompanyRadar cache with slow-safe chunk size 5.",
    "11. Measure role release readiness from cache.",
    "",
    "## Stages",
    "",
    "| Stage | Status | Duration | Required |",
    "| --- | --- | ---: | --- |",
  ];

  for (const item of report.stages) {
    lines.push(
      `| ${item.name} | ${item.ok ? "ok" : item.timedOut ? "timeout" : "failed"} | ${Math.round(
        item.durationMs / 1000,
      )}s | ${item.required ? "yes" : "no"} |`,
    );
  }

  lines.push(
    "",
    "## Fresh Signal Engine",
    "",
    `- Status: ${freshSignal.status}`,
    `- Web queries run: ${freshSignal.webQueriesRun}`,
    `- Web official ATS leads: ${freshSignal.webOfficialAtsLeads}`,
    `- Web promote candidates: ${freshSignal.webPromoteCandidates}`,
    `- Memory companies/surfaces: ${freshSignal.memoryCompanies}/${freshSignal.memorySurfaces}`,
    `- Verified memory surfaces: ${freshSignal.memoryVerifiedSurfaces}`,
    `- Raw job signals remembered: ${freshSignal.memoryRawSignals}`,
    `- Diff surfaces checked: ${freshSignal.diffSurfacesChecked}`,
    `- Diff new fingerprints: ${freshSignal.diffNewFingerprints}`,
    `- Diff strong/remote strong matches: ${freshSignal.diffStrongMatches}/${freshSignal.diffRemoteStrongMatches}`,
    `- Diff cache jobs saved: ${freshSignal.diffCacheSavedJobs}`,
    `- Diff cache skipped: ${freshSignal.diffCacheSkipped ? "yes" : "no"}`,
    `- Diff cache skip reason: ${freshSignal.diffCacheSkipReason || "none"}`,
    "",
    "## Daily Quality",
    "",
    `- Companies scanned: ${q.companiesScanned}`,
    `- Fetch errors/timeouts: ${q.fetchErrors}`,
    `- Direct jobs scanned: ${q.directJobsScanned}`,
    `- India + freshness passed: ${q.indiaFreshnessPassed}`,
    `- 0-4 profile passed: ${q.profilePassed}`,
    `- Final visible preview jobs: ${q.finalVisible}`,
    `- Newly found preview jobs: ${q.freshNewArrivals}`,
    `- Direct ATS target jobs: ${q.directAtsTarget}`,
    `- Daily sendable jobs: ${q.dailySendable}`,
    `- Preview work modes: remote=${q.previewWorkModes.remote || 0}, hybrid=${q.previewWorkModes.hybrid || 0}, onsite=${q.previewWorkModes.onsite || 0}`,
    `- Delivery work modes: remote=${q.deliveryWorkModes.remote || 0}, hybrid=${q.deliveryWorkModes.hybrid || 0}, onsite=${q.deliveryWorkModes.onsite || 0}`,
    "",
    "## Wellfound Startup Radar",
    "",
    `- Parsed startup companies: ${startupRadar.parsedCompanies}`,
    `- Backtrace now: ${startupRadar.backtraceNow}`,
    `- Check next: ${startupRadar.checkNext}`,
    `- Check later: ${startupRadar.checkLater}`,
    `- Low priority: ${startupRadar.lowPriority}`,
    "- Report-only seed queue. These companies are not shown to users and are not promoted until official source proof passes.",
    "",
    "## Wellfound Export Ingest",
    "",
    `- Skipped: ${wellfound.skipped ? "yes" : "no"}`,
    `- Company blocks parsed: ${wellfound.companyBlocks}`,
    `- Raw remote candidates: ${wellfound.rawCandidates}`,
    `- Accepted fresh junior remote roles: ${wellfound.accepted}`,
    `- New verified source rows appended: ${wellfound.appended}`,
    `- Existing duplicates skipped: ${wellfound.duplicates}`,
    "",
    "## Cutshort Export Ingest",
    "",
    `- Skipped: ${cutshort.skipped ? "yes" : "no"}`,
    `- Raw remote candidates: ${cutshort.rawCandidates}`,
    `- Accepted fresh junior remote roles: ${cutshort.accepted}`,
    `- Rejected candidates: ${cutshort.rejected}`,
    `- New verified source rows appended: ${cutshort.appended}`,
    `- Existing duplicates skipped: ${cutshort.duplicates}`,
    "- Pasted Cutshort winners pass the same verified-source gate before they can feed preview/Telegram.",
    "",
    "## Resolver",
    "",
    `- Verified web company leads: ${resolver.verifiedWebCompanyLeads || 0}`,
    `- Verify-now company leads: ${resolver.verifiedWebVerifyNow || 0}`,
    `- Platform company leads: ${resolver.platformCompanyLeads || 0}`,
    `- Platform resolve official next: ${resolver.platformResolveOfficialNext || 0}`,
    `- Remote fresh strong platform leads: ${resolver.platformRemoteFreshStrongLeads || 0}`,
    `- Scout-now rows: ${resolver.scoutNowRows || 0}`,
    "",
    "## Candidate Scout",
    "",
    `- Verification offset: ${scout.offset || 0}`,
    `- Candidates checked: ${scout.checked || 0}`,
    `- Passed promotion candidates: ${scout.passed || 0}`,
    `- Failed candidates: ${scout.failed || 0}`,
    `- Failure mix: ${Object.entries(scout.failedByDecision || {})
      .map(([key, count]) => `${key}=${count}`)
      .join(", ") || "none"}`,
    "- Runs only a small rotating candidate batch by default.",
    "- Uses approved limit `0` so it does not duplicate the quality scan.",
    "- Writes `reports/radar-scout/latest.md` and `reports/radar-scout/promotion-candidates.json`.",
    "- Promotion is still manual and requires reviewing direct ATS proof.",
    "",
    "## Radar Warm",
    "",
    `- Planned companies: ${warm.plannedCompanies}/${warm.totalEligibleCompanies}`,
    `- Chunk size: ${warm.chunkSize}`,
    `- Chunks completed/failed: ${warm.chunksCompleted}/${warm.chunksFailed}`,
    `- Raw jobs: ${warm.rawJobs}`,
    `- Unique jobs: ${warm.uniqueJobs}`,
    `- Strict unique jobs: ${warm.strictUniqueJobs}`,
    `- Saved jobs: ${warm.savedJobs}`,
    "",
    "## Next Move",
    "",
    "- If remote is low, do not loosen gates.",
    "- Work the resolver/backtrace queue for real Remote India/global-India official source conversions.",
    "- Promote only sources that answer: which exact fresh official job did this source produce?",
  );

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  const startedAt = new Date();
  const stages = buildStages();
  const results = [];

  console.log("Remote-first daily process started.");

  for (const stageConfig of stages) {
    console.log(`\n=== ${stageConfig.name} ===`);
    const result = await runStage(stageConfig);
    results.push(result);
    if (!result.ok && result.required) {
      console.error(`Required stage failed: ${stageConfig.name}`);
      break;
    }
  }

  const finishedAt = new Date();
  const requiredFailed = results.some((item) => item.required && !item.ok);
  const report = {
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    status: requiredFailed ? "failed" : "ok",
    stages: results,
    summary: buildSummary(),
  };

  writeReport(report);
  console.log(`Remote-first daily process ${report.status}.`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);

  if (requiredFailed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
