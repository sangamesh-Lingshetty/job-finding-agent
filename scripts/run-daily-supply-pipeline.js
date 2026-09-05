require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.DAILY_SUPPLY_PIPELINE_JSON ||
  path.join(REPORTS_DIR, "daily-supply-pipeline-latest.json");
const OUTPUT_MD =
  process.env.DAILY_SUPPLY_PIPELINE_MD ||
  path.join(REPORTS_DIR, "daily-supply-pipeline-latest.md");

const DEFAULT_STAGE_TIMEOUT_MS = Number(
  process.env.DAILY_SUPPLY_STAGE_TIMEOUT_MS || 12 * 60 * 1000,
);

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function stage(name, args, options = {}) {
  return {
    name,
    command: process.execPath,
    args,
    timeoutMs: Number(options.timeoutMs || DEFAULT_STAGE_TIMEOUT_MS),
    required: options.required !== false,
    env: options.env || {},
  };
}

function buildStages() {
  const radarChunkSize = numberEnv("DAILY_SUPPLY_RADAR_CHUNK_SIZE", 8);
  const radarConcurrency = numberEnv("DAILY_SUPPLY_RADAR_CONCURRENCY", 2);
  const radarTimeoutMs = numberEnv("DAILY_SUPPLY_RADAR_COMPANY_TIMEOUT_MS", 45000);
  const radarStageTimeoutMs = numberEnv(
    "DAILY_SUPPLY_RADAR_STAGE_TIMEOUT_MS",
    18 * 60 * 1000,
  );

  return [
    stage("fresh_signal_engine", ["scripts/run-fresh-job-signal-engine.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_FRESH_SIGNAL_TIMEOUT_MS", 25 * 60 * 1000),
      required: false,
      env: {
        FRESH_SIGNAL_TAVILY_QUERY_LIMIT:
          process.env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT ||
          process.env.DAILY_SUPPLY_TAVILY_QUERY_LIMIT ||
          "12",
        FRESH_SIGNAL_DIFF_SURFACE_LIMIT:
          process.env.FRESH_SIGNAL_DIFF_SURFACE_LIMIT ||
          process.env.DAILY_SUPPLY_DIFF_SURFACE_LIMIT ||
          "180",
        FRESH_SIGNAL_DIFF_CONCURRENCY:
          process.env.FRESH_SIGNAL_DIFF_CONCURRENCY ||
          process.env.DAILY_SUPPLY_DIFF_CONCURRENCY ||
          "4",
        FRESH_SIGNAL_DIFF_TIERED:
          process.env.FRESH_SIGNAL_DIFF_TIERED ||
          process.env.DAILY_SUPPLY_DIFF_TIERED ||
          "1",
        FRESH_SIGNAL_DIFF_MISSION_FIRST:
          process.env.FRESH_SIGNAL_DIFF_MISSION_FIRST ||
          process.env.DAILY_SUPPLY_DIFF_MISSION_FIRST ||
          "1",
        FRESH_SIGNAL_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS:
          process.env.FRESH_SIGNAL_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS ||
          process.env.DAILY_SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS ||
          "48",
        FRESH_SIGNAL_DIFF_TIER_A_INTERVAL_HOURS:
          process.env.FRESH_SIGNAL_DIFF_TIER_A_INTERVAL_HOURS ||
          process.env.DAILY_SUPPLY_DIFF_TIER_A_INTERVAL_HOURS ||
          "4",
        FRESH_SIGNAL_DIFF_TIER_B_INTERVAL_HOURS:
          process.env.FRESH_SIGNAL_DIFF_TIER_B_INTERVAL_HOURS ||
          process.env.DAILY_SUPPLY_DIFF_TIER_B_INTERVAL_HOURS ||
          "24",
        FRESH_SIGNAL_DIFF_TIER_C_INTERVAL_HOURS:
          process.env.FRESH_SIGNAL_DIFF_TIER_C_INTERVAL_HOURS ||
          process.env.DAILY_SUPPLY_DIFF_TIER_C_INTERVAL_HOURS ||
          "72",
        FRESH_SIGNAL_WRITE_CACHE:
          process.env.FRESH_SIGNAL_WRITE_CACHE ||
          process.env.DAILY_SUPPLY_FRESH_SIGNAL_WRITE_CACHE ||
          "1",
        FRESH_SIGNAL_RUN_JOBSPIPE:
          process.env.FRESH_SIGNAL_RUN_JOBSPIPE ||
          process.env.DAILY_SUPPLY_RUN_JOBSPIPE ||
          "0",
      },
    }),
    stage("warm_verified_growth", ["scripts/warm-strict-india-cache.js", "verified-growth"], {
      env: {
        REMOTIVE_VERIFIED_QUERY_LIMIT: process.env.REMOTIVE_VERIFIED_QUERY_LIMIT || "5",
        JOBICY_VERIFIED_QUERY_LIMIT: process.env.JOBICY_VERIFIED_QUERY_LIMIT || "5",
        ADZUNA_VERIFIED_QUERY_LIMIT: process.env.ADZUNA_VERIFIED_QUERY_LIMIT || "8",
        HIMALAYAS_VERIFIED_QUERY_LIMIT: process.env.HIMALAYAS_VERIFIED_QUERY_LIMIT || "3",
        HIMALAYAS_VERIFIED_PAGE_LIMIT: process.env.HIMALAYAS_VERIFIED_PAGE_LIMIT || "2",
        VERIFIED_GROWTH_BOARD_RETRIES: process.env.VERIFIED_GROWTH_BOARD_RETRIES || "1",
      },
    }),
    stage("warm_india_web", ["scripts/warm-strict-india-cache.js", "india-web"], {
      env: {
        WARM_INDIA_WEB_QUERY_LIMIT: process.env.WARM_INDIA_WEB_QUERY_LIMIT || "4",
      },
    }),
    stage("warm_direct_radar", ["scripts/warm-strict-india-cache.js", "radar"], {
      timeoutMs: radarStageTimeoutMs,
      env: {
        WARM_RADAR_CHUNK_SIZE: String(radarChunkSize),
        WARM_RADAR_CHUNK_DELAY_MS: process.env.WARM_RADAR_CHUNK_DELAY_MS || "200",
        RADAR_COMPANY_CONCURRENCY: String(radarConcurrency),
        RADAR_COMPANY_TIMEOUT_MS: String(radarTimeoutMs),
      },
    }),
    stage("role_supply_health", ["scripts/audit-role-release-readiness.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_ROLE_HEALTH_TIMEOUT_MS", 5 * 60 * 1000),
      env: {
        RELEASE_AUDIT_CACHE_SCAN_LIMIT:
          process.env.RELEASE_AUDIT_CACHE_SCAN_LIMIT || "3000",
        RELEASE_AUDIT_CACHE_WINDOW_DAYS:
          process.env.RELEASE_AUDIT_CACHE_WINDOW_DAYS || "14",
      },
    }),
    stage("daily_quality_gate", ["scripts/build-daily-quality-gate-report.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_QUALITY_TIMEOUT_MS", 8 * 60 * 1000),
      required: process.env.DAILY_SUPPLY_REQUIRE_QUALITY === "1",
      env: {
        DAILY_QUALITY_COMPANY_LIMIT: process.env.DAILY_QUALITY_COMPANY_LIMIT || "120",
        DAILY_QUALITY_CONCURRENCY: process.env.DAILY_QUALITY_CONCURRENCY || "3",
      },
    }),
    stage("source_health", ["scripts/build-source-health-report.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_SOURCE_HEALTH_TIMEOUT_MS", 6 * 60 * 1000),
      required: false,
    }),
    stage("delivery_gate_audit", ["scripts/audit-delivery-gate.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_DELIVERY_GATE_TIMEOUT_MS", 5 * 60 * 1000),
      required: false,
      env: {
        DELIVERY_GATE_CACHE_WINDOW_DAYS:
          process.env.DELIVERY_GATE_CACHE_WINDOW_DAYS ||
          process.env.TELEGRAM_CACHE_WINDOW_DAYS ||
          "7",
      },
    }),
    stage("preview_visibility_audit", ["scripts/audit-preview-visibility.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_PREVIEW_VISIBILITY_TIMEOUT_MS", 3 * 60 * 1000),
      required: false,
      env: {
        PREVIEW_VISIBILITY_CACHE_WINDOW_DAYS:
          process.env.PREVIEW_VISIBILITY_CACHE_WINDOW_DAYS || "21",
        PREVIEW_VISIBILITY_TELEGRAM_WINDOW_DAYS:
          process.env.PREVIEW_VISIBILITY_TELEGRAM_WINDOW_DAYS ||
          process.env.TELEGRAM_CACHE_WINDOW_DAYS ||
          "7",
      },
    }),
    stage("mission_proof", ["scripts/build-mission-proof-report.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_MISSION_PROOF_TIMEOUT_MS", 60 * 1000),
      required: process.env.DAILY_SUPPLY_REQUIRE_MISSION_PROOF === "1",
    }),
    stage("role_family_supply_health", ["scripts/build-role-family-supply-health.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_ROLE_FAMILY_TIMEOUT_MS", 60 * 1000),
      required: false,
    }),
    stage("visible_winner_backtrace_leads", ["scripts/build-visible-winner-backtrace-leads.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_BACKTRACE_TIMEOUT_MS", 2 * 60 * 1000),
      required: false,
    }),
    stage("fresh_direct_ats_resolver", ["scripts/run-fresh-direct-ats-resolver.js"], {
      timeoutMs: numberEnv("DAILY_SUPPLY_FRESH_DIRECT_RESOLVER_TIMEOUT_MS", 12 * 60 * 1000),
      required: false,
      env: {
        FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT:
          process.env.FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT ||
          process.env.DAILY_SUPPLY_OFFICIAL_CONVERSION_LIMIT ||
          "5",
      },
    }),
  ];
}

function truncate(value = "", maxLength = 4000) {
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

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function buildSummary() {
  const fresh = readJson(path.join(REPORTS_DIR, "fresh-job-signal-engine-latest.json"));
  const diff = readJson(path.join(REPORTS_DIR, "fresh-diff-latest.json"));
  const quality = readJson(path.join(REPORTS_DIR, "daily-quality-gate-latest.json"));
  const deliveryGate = readJson(path.join(REPORTS_DIR, "delivery-gate-audit-latest.json"));
  const previewVisibility = readJson(path.join(REPORTS_DIR, "preview-visibility-latest.json"));
  const mission = readJson(path.join(REPORTS_DIR, "mission-proof-latest.json"));
  const delivery = quality.finalPreview?.dailyDelivery || {};
  const remotePreview =
    (previewVisibility.previewRequests || []).find((row) => row.key === "remote") || {};
  const allIndiaPreview =
    (previewVisibility.previewRequests || []).find((row) => row.key === "all_india") || {};

  return {
    freshSignal: {
      status: fresh.status || "missing",
      webQueriesRun: Number(fresh.summary?.webRadar?.queriesRun || 0),
      webOfficialAtsLeads: Number(fresh.summary?.webRadar?.officialAtsLeads || 0),
      webPromoteCandidates: Number(fresh.summary?.webRadar?.promoteCandidates || 0),
      queueVerifySelected: Number(fresh.summary?.verification?.queue?.selected || 0),
      queueVerifyNewlyRemembered: Number(
        fresh.summary?.verification?.queue?.newlyRemembered || 0,
      ),
      queueVerifyRemoteStrong: Number(
        fresh.summary?.verification?.queue?.diffRemoteStrongMatches || 0,
      ),
      queueVerifyCacheSaved: Number(fresh.summary?.verification?.queue?.diffCacheSaved || 0),
      memoryVerifySelected: Number(fresh.summary?.verification?.memory?.selected || 0),
      memoryVerifyRemoteStrong: Number(
        fresh.summary?.verification?.memory?.diffRemoteStrongMatches || 0,
      ),
      memoryVerifyCacheSaved: Number(fresh.summary?.verification?.memory?.diffCacheSaved || 0),
      memoryCompanies: Number(fresh.summary?.memory?.companies || 0),
      memorySurfaces: Number(fresh.summary?.memory?.surfaces || 0),
      memoryCheckedSurfaces: Number(fresh.summary?.memory?.checkedSurfaces || 0),
      memoryNeverCheckedSurfaces: Number(fresh.summary?.memory?.neverCheckedSurfaces || 0),
      memoryTierA: Number(fresh.summary?.memory?.tierA || 0),
      memoryTierB: Number(fresh.summary?.memory?.tierB || 0),
      memoryTierC: Number(fresh.summary?.memory?.tierC || 0),
      memoryProducingSurfaces: Number(fresh.summary?.memory?.producingSurfaces || 0),
      diffSurfacesChecked: Number(fresh.summary?.diff?.surfacesChecked || 0),
      diffNewFingerprints: Number(fresh.summary?.diff?.newFingerprints || 0),
      diffStrongMatches: Number(fresh.summary?.diff?.strongMatches || 0),
      diffCacheSavedJobs: Number(fresh.summary?.diff?.cacheSavedJobs || 0),
      diffSelectedNeverChecked: Number(fresh.summary?.diff?.selectedNeverChecked || 0),
      diffSelectedKnownProducers: Number(fresh.summary?.diff?.selectedKnownProducers || 0),
      diffSelectedTierA: Number(fresh.summary?.diff?.selectedTierA || 0),
      diffSelectedTierB: Number(fresh.summary?.diff?.selectedTierB || 0),
      diffSelectedTierC: Number(fresh.summary?.diff?.selectedTierC || 0),
      diffCacheSkipped: Boolean(fresh.summary?.diff?.cacheWriteSkipped),
      diffCacheSkipReason: fresh.summary?.diff?.cacheWriteSkippedReason || "",
    },
    dailyQuality: {
      generatedAt: quality.generatedAt || "",
      companiesScanned: Number(quality.registry?.companiesScanned || 0),
      directJobsScanned: Number(quality.gates?.scanned || 0),
      profilePassed: Number(quality.gates?.zeroToFourPassed || 0),
      finalVisible: Number(quality.finalPreview?.count || 0),
      previewNewArrivals: Number(quality.finalPreview?.newArrivalCount || 0),
      dailySendable: Number(delivery.count || 0),
      dailyNewArrivals: Number(delivery.newArrivalCount || 0),
      dailyStillFresh: Number(delivery.stillFreshCount || 0),
    },
    deliveryGate: {
      generatedAt: deliveryGate.generatedAt || "",
      activeTelegramUsers: Number(deliveryGate.delivery?.activeTelegramUsers || 0),
      indiaTelegramUsers: Number(deliveryGate.delivery?.indiaTelegramUsers || 0),
      usersWithCandidatesBeforeSent: Number(
        deliveryGate.delivery?.usersWithCandidatesBeforeSent || 0,
      ),
      usersWithSendableNow: Number(deliveryGate.delivery?.usersWithSendableNow || 0),
      totalCandidatesBeforeSent: Number(deliveryGate.delivery?.totalCandidatesBeforeSent || 0),
      totalSendableNow: Number(deliveryGate.delivery?.totalSendableNow || 0),
      usersBlockedOnlyBySentHistory: Number(
        deliveryGate.delivery?.usersBlockedOnlyBySentHistory || 0,
      ),
      totalAlreadySentRejected: Number(deliveryGate.delivery?.totalAlreadySentRejected || 0),
      deliveryCandidateRows: Number(deliveryGate.cache?.deliveryCandidateRows || 0),
      cacheActivePreview: Number(deliveryGate.cache?.activePreview || 0),
      cacheActiveFreshDelivery: Number(deliveryGate.cache?.activeFreshDelivery || 0),
    },
    previewVisibility: {
      generatedAt: previewVisibility.generatedAt || "",
      cacheLoaded: Number(previewVisibility.cache?.loaded || 0),
      cacheUnique: Number(previewVisibility.cache?.unique || 0),
      cacheActivePreview: Number(previewVisibility.cache?.activePreview || 0),
      cacheStrictIndia: Number(previewVisibility.cache?.strictIndia || 0),
      remoteVisible: Number(remotePreview.visible?.total || 0),
      remoteFresh: Number(remotePreview.visible?.fresh || 0),
      remoteRecentStrong: Number(remotePreview.visible?.recentStrongRemote || 0),
      allIndiaVisible: Number(allIndiaPreview.visible?.total || 0),
      allIndiaFresh: Number(allIndiaPreview.visible?.fresh || 0),
      allIndiaRecentStrong: Number(allIndiaPreview.visible?.recentStrongRemote || 0),
      telegramSendable: Number(previewVisibility.telegram?.sendableForFreshUser || 0),
      reportOnlyVisibilityGap: Number(
        previewVisibility.latestSupply?.reportOnlyVisibilityGap || 0,
      ),
      diagnosis: previewVisibility.diagnosis?.status || "missing",
    },
    missionProof: {
      generatedAt: mission.generatedAt || "",
      status: mission.status || "missing",
      missionNewToday: Number(mission.summary?.missionNewToday || 0),
      missionFreshWindow: Number(mission.summary?.missionFreshWindow || 0),
      remoteFirstStrong: Number(mission.summary?.remoteFirstStrong || 0),
      explicitRemoteIndiaStrong: Number(mission.summary?.explicitRemoteIndiaStrong || 0),
      backupRemoteOpenLevel: Number(mission.summary?.backupRemoteOpenLevel || 0),
      openExperienceRisk: Number(mission.summary?.openExperienceRisk || 0),
      currentPassStreakDays: Number(mission.summary?.currentPassStreakDays || 0),
      bottlenecks: Array.isArray(mission.bottlenecks) ? mission.bottlenecks : [],
    },
    diffCacheWrite: diff.cacheWrite || {},
  };
}

function buildMarkdown(report) {
  const summary = report.summary || {};
  const fresh = summary.freshSignal || {};
  const quality = summary.dailyQuality || {};
  const deliveryGate = summary.deliveryGate || {};
  const visibility = summary.previewVisibility || {};
  const mission = summary.missionProof || {};
  const lines = [
    "# Daily Supply Pipeline",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Flow",
    "",
    "1. Run Fresh Signal Engine: wide web radar, supply memory ingest, mission-first verification batches, official-source diff crawl, and cache upsert.",
    "2. Warm verified startup/remote sources.",
    "3. Warm India web sources already supported by the repo.",
    "4. Warm direct ProductCompanyRadar/StartupRadar sources.",
    "5. Build lane health for 0-4 and 4+ software-family roles.",
    "6. Build daily quality report with the 5-direct-ATS target.",
    "7. Build visible-winner backtrace leads.",
    "8. Convert only the top 5 verified-platform winners into official ATS resolver targets.",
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
    "## Closed Loop Health",
    "",
    `- Fresh signal status: ${fresh.status || "missing"}`,
    `- Web queries run: ${fresh.webQueriesRun || 0}`,
    `- Web official ATS leads: ${fresh.webOfficialAtsLeads || 0}`,
    `- Web promote candidates: ${fresh.webPromoteCandidates || 0}`,
    `- Mission queue verified/new/remote/cache: ${fresh.queueVerifySelected || 0}/${fresh.queueVerifyNewlyRemembered || 0}/${fresh.queueVerifyRemoteStrong || 0}/${fresh.queueVerifyCacheSaved || 0}`,
    `- Mission memory verified/remote/cache: ${fresh.memoryVerifySelected || 0}/${fresh.memoryVerifyRemoteStrong || 0}/${fresh.memoryVerifyCacheSaved || 0}`,
    `- Memory companies/surfaces: ${fresh.memoryCompanies || 0}/${fresh.memorySurfaces || 0}`,
    `- Memory checked/never-checked surfaces: ${fresh.memoryCheckedSurfaces || 0}/${fresh.memoryNeverCheckedSurfaces || 0}`,
    `- Memory tiers A/B/C: ${fresh.memoryTierA || 0}/${fresh.memoryTierB || 0}/${fresh.memoryTierC || 0}`,
    `- Memory producing surfaces: ${fresh.memoryProducingSurfaces || 0}`,
    `- Diff surfaces checked: ${fresh.diffSurfacesChecked || 0}`,
    `- Diff selected tiers A/B/C: ${fresh.diffSelectedTierA || 0}/${fresh.diffSelectedTierB || 0}/${fresh.diffSelectedTierC || 0}`,
    `- Diff selected never checked: ${fresh.diffSelectedNeverChecked || 0}`,
    `- Diff selected known producers: ${fresh.diffSelectedKnownProducers || 0}`,
    `- Diff new fingerprints: ${fresh.diffNewFingerprints || 0}`,
    `- Diff strong matches: ${fresh.diffStrongMatches || 0}`,
    `- Diff cache jobs saved: ${fresh.diffCacheSavedJobs || 0}`,
    `- Diff cache skipped: ${fresh.diffCacheSkipped ? "yes" : "no"}`,
    `- Diff cache skip reason: ${fresh.diffCacheSkipReason || "none"}`,
    `- Daily quality generated: ${quality.generatedAt || "missing"}`,
    `- Quality companies/direct jobs scanned: ${quality.companiesScanned || 0}/${quality.directJobsScanned || 0}`,
    `- Quality profile-passed jobs: ${quality.profilePassed || 0}`,
    `- Preview visible/new arrivals: ${quality.finalVisible || 0}/${quality.previewNewArrivals || 0}`,
    `- Telegram daily sendable/new arrivals/still fresh: ${quality.dailySendable || 0}/${quality.dailyNewArrivals || 0}/${quality.dailyStillFresh || 0}`,
    `- Delivery gate users sendable now: ${deliveryGate.usersWithSendableNow || 0}/${deliveryGate.indiaTelegramUsers || 0}`,
    `- Delivery gate sendable/candidates before sent: ${deliveryGate.totalSendableNow || 0}/${deliveryGate.totalCandidatesBeforeSent || 0}`,
    `- Delivery gate blocked by sent history: ${deliveryGate.usersBlockedOnlyBySentHistory || 0} users, ${deliveryGate.totalAlreadySentRejected || 0} rejects`,
    `- Delivery gate active preview/fresh rows: ${deliveryGate.cacheActivePreview || 0}/${deliveryGate.cacheActiveFreshDelivery || 0}`,
    `- Preview visibility generated: ${visibility.generatedAt || "missing"}`,
    `- Preview cache loaded/unique/active/strict India: ${visibility.cacheLoaded || 0}/${visibility.cacheUnique || 0}/${visibility.cacheActivePreview || 0}/${visibility.cacheStrictIndia || 0}`,
    `- Public preview remote visible/fresh/recent: ${visibility.remoteVisible || 0}/${visibility.remoteFresh || 0}/${visibility.remoteRecentStrong || 0}`,
    `- Public preview all-India visible/fresh/recent: ${visibility.allIndiaVisible || 0}/${visibility.allIndiaFresh || 0}/${visibility.allIndiaRecentStrong || 0}`,
    `- Telegram fresh-user sendable from cache: ${visibility.telegramSendable || 0}`,
    `- Report-only visibility gap: ${visibility.reportOnlyVisibilityGap || 0}`,
    `- Visibility diagnosis: ${visibility.diagnosis || "missing"}`,
    `- Mission proof status: ${mission.status || "missing"}`,
    `- Mission new today/fresh window: ${mission.missionNewToday || 0}/${mission.missionFreshWindow || 0}`,
    `- Mission remote-first/explicit-remote strong: ${mission.remoteFirstStrong || 0}/${mission.explicitRemoteIndiaStrong || 0}`,
    `- Mission backup open-level/risk: ${mission.backupRemoteOpenLevel || 0}/${mission.openExperienceRisk || 0}`,
    `- Mission pass streak: ${mission.currentPassStreakDays || 0}/7`,
    `- Mission bottlenecks: ${(mission.bottlenecks || []).join(", ") || "none"}`,
    "",
    "## Reports",
    "",
    "- `reports/fresh-job-signal-engine-latest.md`",
    "- `reports/fresh-diff-latest.md`",
    "- `reports/supply-memory-latest.md`",
    "- `reports/web-discovery-fresh-remote-latest.md`",
    "- `reports/role-release-readiness-latest.md`",
    "- `reports/daily-quality-gate-latest.md`",
    "- `reports/delivery-gate-audit-latest.md`",
    "- `reports/preview-visibility-latest.md`",
    "- `reports/mission-proof-latest.md`",
    "- `reports/source-health-latest.md`",
    "- `reports/role-family-supply-health-latest.md`",
    "- `reports/visible-winner-backtrace-leads-latest.md`",
    "- `reports/fresh-direct-ats-resolver-latest.md`",
    "- `reports/gold-source-resolver-latest.md`",
    "- `reports/warm-strict-india-cache-radar-latest.json`",
    "",
    "## Notes",
    "",
    "- This command does not clear cache.",
    "- Fresh Signal Engine writes only cache-eligible official-source jobs into `job_cache`; raw web/API leads remain discovery-only.",
    "- Normal production warm upserts fresh jobs and lets cache freshness gates hide stale rows.",
    "- The core launch KPI is 5 fresh strong direct-company ATS jobs/day.",
    "- The mission KPI is 4-5 fresh remote-first explicit 0-4/2-4 jobs/day for 7 consecutive days.",
    "- Verified startup sources can help preview, but they must not hide a direct ATS supply gap.",
    "- Supply expansion target is approved direct sources 76 -> 120 before chasing broader 500-company volume.",
    "- Promotion rule: India Remote/Worldwide-India role proof + software-family/AI role + 0-4 or 4+ fit + official ATS/company page evidence.",
    "- If a non-required report stage fails, delivery cache warm can still be considered usable.",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  const stages = buildStages();
  const results = [];
  const startedAt = new Date();

  console.log("Daily supply pipeline started.");
  for (const stageConfig of stages) {
    console.log(`\n=== ${stageConfig.name} ===`);
    const result = await runStage(stageConfig);
    results.push(result);

    if (!result.ok && result.required) {
      console.error(`Required stage failed: ${stageConfig.name}`);
      break;
    }
  }

  const requiredFailed = results.some((item) => item.required && !item.ok);
  const finishedAt = new Date();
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
  console.log(`\nDaily supply pipeline ${report.status}.`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);

  if (requiredFailed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Daily supply pipeline failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildStages,
  runStage,
};
