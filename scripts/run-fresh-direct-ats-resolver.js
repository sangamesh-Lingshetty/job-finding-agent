require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.FRESH_DIRECT_ATS_RESOLVER_JSON ||
  path.join(REPORTS_DIR, "fresh-direct-ats-resolver-latest.json");
const OUTPUT_MD =
  process.env.FRESH_DIRECT_ATS_RESOLVER_MD ||
  path.join(REPORTS_DIR, "fresh-direct-ats-resolver-latest.md");
const OFFICIAL_CONVERSION_LIMIT = readNumberEnv("FRESH_DIRECT_OFFICIAL_CONVERSION_LIMIT", 5);

function readNumberEnv(name, fallback) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stage(name, args, options = {}) {
  return {
    name,
    command: process.execPath,
    args,
    timeoutMs: Number(options.timeoutMs || readNumberEnv("FRESH_DIRECT_STAGE_TIMEOUT_MS", 8 * 60 * 1000)),
    required: options.required !== false,
    env: options.env || {},
  };
}

function buildStages() {
  return [
    stage("verified_web_promotion_leads", ["scripts/build-verified-web-promotion-leads.js"], {
      timeoutMs: readNumberEnv("FRESH_DIRECT_VERIFIED_LEADS_TIMEOUT_MS", 3 * 60 * 1000),
      env: {
        REMOTIVE_VERIFIED_QUERY_LIMIT: process.env.REMOTIVE_VERIFIED_QUERY_LIMIT || "5",
        JOBICY_VERIFIED_QUERY_LIMIT: process.env.JOBICY_VERIFIED_QUERY_LIMIT || "5",
        ADZUNA_VERIFIED_QUERY_LIMIT: process.env.ADZUNA_VERIFIED_QUERY_LIMIT || "8",
        HIMALAYAS_VERIFIED_QUERY_LIMIT: process.env.HIMALAYAS_VERIFIED_QUERY_LIMIT || "3",
        HIMALAYAS_VERIFIED_PAGE_LIMIT: process.env.HIMALAYAS_VERIFIED_PAGE_LIMIT || "2",
        VERIFIED_GROWTH_BOARD_RETRIES: process.env.VERIFIED_GROWTH_BOARD_RETRIES || "1",
      },
    }),
    stage("verified_platform_company_inbox", ["scripts/build-verified-platform-company-inbox.js"], {
      timeoutMs: readNumberEnv("FRESH_DIRECT_PLATFORM_INBOX_TIMEOUT_MS", 4 * 60 * 1000),
      required: false,
      env: {
        REMOTIVE_VERIFIED_QUERY_LIMIT: process.env.REMOTIVE_VERIFIED_QUERY_LIMIT || "5",
        JOBICY_VERIFIED_QUERY_LIMIT: process.env.JOBICY_VERIFIED_QUERY_LIMIT || "5",
        ADZUNA_VERIFIED_QUERY_LIMIT: process.env.ADZUNA_VERIFIED_QUERY_LIMIT || "8",
        HIMALAYAS_VERIFIED_QUERY_LIMIT: process.env.HIMALAYAS_VERIFIED_QUERY_LIMIT || "3",
        HIMALAYAS_VERIFIED_PAGE_LIMIT: process.env.HIMALAYAS_VERIFIED_PAGE_LIMIT || "2",
        VERIFIED_GROWTH_BOARD_RETRIES: process.env.VERIFIED_GROWTH_BOARD_RETRIES || "1",
      },
    }),
    stage("visible_winner_official_backtrace", ["scripts/run-visible-winner-official-backtrace.js"], {
      timeoutMs: readNumberEnv("FRESH_DIRECT_BACKTRACE_TIMEOUT_MS", 10 * 60 * 1000),
      required: process.env.FRESH_DIRECT_REQUIRE_BACKTRACE === "1",
      env: {
        VISIBLE_WINNER_ROLE_FIRST_LIMIT:
          process.env.VISIBLE_WINNER_ROLE_FIRST_LIMIT || String(OFFICIAL_CONVERSION_LIMIT),
      },
    }),
    stage("gold_source_resolver", ["scripts/build-gold-source-resolver-report.js"], {
      timeoutMs: readNumberEnv("FRESH_DIRECT_GOLD_RESOLVER_TIMEOUT_MS", 2 * 60 * 1000),
      required: false,
    }),
  ];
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

function buildSummary(stages) {
  const verifiedLeads = readJson(path.join(REPORTS_DIR, "verified-web-promotion-leads.json"));
  const platformInbox = readJson(
    path.join(REPORTS_DIR, "verified-platform-company-inbox-latest.json"),
  );
  const backtraceQueue = readJson(path.join(REPORTS_DIR, "visible-winner-official-backtrace-queue-latest.json"));
  const goldResolver = readJson(path.join(REPORTS_DIR, "gold-source-resolver-latest.json"));
  const dailyQuality = readJson(path.join(REPORTS_DIR, "daily-quality-gate-latest.json"));

  return {
    stagesOk: stages.filter((item) => item.ok).length,
    stagesFailed: stages.filter((item) => !item.ok).length,
    verifiedWebRawJobs: Number(verifiedLeads.rawJobs || 0),
    verifiedWebCompanyLeads: Number(verifiedLeads.companyLeads || 0),
    verifiedWebVerifyNow: Number(verifiedLeads.recommendedForVerification || 0),
    platformCompanyLeads: Number(platformInbox.summary?.companyLeads || 0),
    platformResolveOfficialNext: Number(platformInbox.summary?.resolveOfficialNext || 0),
    platformExistingOfficialAudit: Number(platformInbox.summary?.existingOfficialAudit || 0),
    platformRemoteFreshStrongLeads: Number(
      platformInbox.summary?.remoteFreshStrongCompanyLeads || 0,
    ),
    backtraceRows: Array.isArray(backtraceQueue.queue) ? backtraceQueue.queue.length : 0,
    goldTargets: Array.isArray(goldResolver.topGoldTargets) ? goldResolver.topGoldTargets.length : 0,
    scoutNowRows: Number(goldResolver.summary?.scoutNowRows || 0),
    directAtsTargetJobs: Number(dailyQuality.finalPreview?.directAtsTarget?.count || 0),
    directAtsNewArrivals: Number(dailyQuality.finalPreview?.directAtsTarget?.newArrivalCount || 0),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Fresh Direct ATS Resolver",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Purpose",
    "",
    "Convert verified-platform winners into official company ATS sources without turning NextOffer into another job board.",
    `Daily official-source conversion limit: ${OFFICIAL_CONVERSION_LIMIT}`,
    "",
    "## Summary",
    "",
    `- Direct ATS target jobs: ${report.summary.directAtsTargetJobs}`,
    `- Direct ATS new arrivals: ${report.summary.directAtsNewArrivals}`,
    `- Verified web raw jobs: ${report.summary.verifiedWebRawJobs}`,
    `- Verified web company leads: ${report.summary.verifiedWebCompanyLeads}`,
    `- Verify-now company leads: ${report.summary.verifiedWebVerifyNow}`,
    `- Verified platform company inbox leads: ${report.summary.platformCompanyLeads}`,
    `- Platform leads to resolve official source: ${report.summary.platformResolveOfficialNext}`,
    `- Platform leads with existing official source: ${report.summary.platformExistingOfficialAudit}`,
    `- Remote fresh strong platform company leads: ${report.summary.platformRemoteFreshStrongLeads}`,
    `- Official backtrace rows: ${report.summary.backtraceRows}`,
    `- Gold targets: ${report.summary.goldTargets}`,
    `- Scout-now rows: ${report.summary.scoutNowRows}`,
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
    "- `reports/verified-web-promotion-leads.json`",
    "- `reports/verified-platform-company-inbox-latest.md`",
    "- `reports/visible-winner-official-backtrace-queue-latest.md`",
    "- `reports/gold-source-resolver-latest.md`",
    "",
    "## Rule",
    "",
    "Verified platforms are discovery. ProductCompanyRadar promotion still requires official careers/ATS proof and the existing gates.",
    "Default daily resolver scope is top 5 winner backtraces; increase only when the top queue is clean.",
  );

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  const stages = buildStages();
  const results = [];
  const startedAt = new Date();

  console.log("Fresh direct ATS resolver started.");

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
    summary: buildSummary(results),
    stages: results,
  };

  writeReport(report);
  console.log(`\nFresh direct ATS resolver ${report.status}.`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);

  if (requiredFailed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Fresh direct ATS resolver failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildStages,
  runStage,
};
