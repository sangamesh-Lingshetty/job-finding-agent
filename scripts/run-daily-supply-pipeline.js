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

function buildMarkdown(report) {
  const lines = [
    "# Daily Supply Pipeline",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Flow",
    "",
    "1. Warm verified startup/remote sources.",
    "2. Warm India web sources already supported by the repo.",
    "3. Warm direct ProductCompanyRadar/StartupRadar sources.",
    "4. Build lane health for 0-4 and 4+ software-family roles.",
    "5. Build daily quality report with the 5-direct-ATS target.",
    "6. Build visible-winner backtrace leads.",
    "7. Convert only the top 5 verified-platform winners into official ATS resolver targets.",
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
    "## Reports",
    "",
    "- `reports/role-release-readiness-latest.md`",
    "- `reports/daily-quality-gate-latest.md`",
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
    "- Normal production warm upserts fresh jobs and lets cache freshness gates hide stale rows.",
    "- The core launch KPI is 5 fresh strong direct-company ATS jobs/day.",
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
