require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { readJson, safeText, writeJson } = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const TARGETS_JSON =
  process.env.MISSION_PRODUCER_TARGETS_JSON ||
  path.join(process.cwd(), "data", "supply-memory", "mission-producer-targets-latest.json");
const RUN_REPORT_JSON =
  process.env.MISSION_PRODUCER_DIFF_RUN_JSON ||
  path.join(REPORTS_DIR, "mission-producer-diff-run-latest.json");
const RUN_REPORT_MD =
  process.env.MISSION_PRODUCER_DIFF_RUN_MD ||
  path.join(REPORTS_DIR, "mission-producer-diff-run-latest.md");

function numberEnv(env, name, fallback) {
  const parsed = Number(env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function targetMode(env = process.env) {
  const mode = safeText(env.MISSION_PRODUCER_DIFF_MODE || "strict", 40).toLowerCase();
  return mode === "wide" || mode === "all" ? "wide" : "strict";
}

function selectTargetsForMode(targetsReport = {}, env = process.env) {
  const mode = targetMode(env);
  const sourceTargets =
    mode === "wide"
      ? targetsReport.scanTargets || []
      : targetsReport.strictScanTargets || [];
  const fallbackLimit = mode === "wide" ? 80 : 30;
  const limit = Math.max(1, numberEnv(env, "MISSION_PRODUCER_DIFF_LIMIT", fallbackLimit));
  return [...new Set(sourceTargets.map((target) => safeText(target, 260)).filter(Boolean))].slice(0, limit);
}

function buildDiffEnv({ targetsReport = {}, env = process.env } = {}) {
  const selectedTargets = selectTargetsForMode(targetsReport, env);
  return {
    selectedTargets,
    diffEnv: {
      SUPPLY_DIFF_TARGETS: selectedTargets.join(","),
      SUPPLY_DIFF_SURFACE_LIMIT: String(selectedTargets.length),
      SUPPLY_DIFF_CONCURRENCY:
        env.MISSION_PRODUCER_DIFF_CONCURRENCY ||
        env.SUPPLY_DIFF_CONCURRENCY ||
        "4",
      SUPPLY_DIFF_TIERED: "0",
      SUPPLY_DIFF_MISSION_FIRST: "1",
      SUPPLY_DIFF_MIN_CHECK_INTERVAL_HOURS: "0",
      SUPPLY_DIFF_WRITE_CACHE:
        env.MISSION_PRODUCER_DIFF_WRITE_CACHE ||
        env.SUPPLY_DIFF_WRITE_CACHE ||
        "0",
      SUPPLY_DIFF_CACHE_REPORT_ONLY:
        env.MISSION_PRODUCER_DIFF_CACHE_REPORT_ONLY ||
        env.SUPPLY_DIFF_CACHE_REPORT_ONLY ||
        "0",
      SUPPLY_DIFF_REPORT_JSON:
        env.MISSION_PRODUCER_DIFF_JSON ||
        path.join(REPORTS_DIR, "mission-producer-diff-latest.json"),
      SUPPLY_DIFF_REPORT_MD:
        env.MISSION_PRODUCER_DIFF_MD ||
        path.join(REPORTS_DIR, "mission-producer-diff-latest.md"),
      SUPPLY_DIFF_FAILED_REPORT_JSON:
        env.MISSION_PRODUCER_DIFF_FAILED_JSON ||
        path.join(REPORTS_DIR, "mission-producer-diff-failed-latest.json"),
      SUPPLY_DIFF_FAILED_REPORT_MD:
        env.MISSION_PRODUCER_DIFF_FAILED_MD ||
        path.join(REPORTS_DIR, "mission-producer-diff-failed-latest.md"),
    },
  };
}

function buildRunMarkdown(report = {}) {
  const lines = [
    "# Mission Producer Diff Run",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Rule",
    "",
    "Rebuild the mission producer watchlist, then force the official diff crawler to scan those exact producer surfaces. Report-only by default; cache writes require `MISSION_PRODUCER_DIFF_WRITE_CACHE=1`.",
    "",
    "## Summary",
    "",
    `- Mode: ${report.mode}`,
    `- Targets selected: ${report.targetsSelected || 0}`,
    `- Cache write enabled: ${report.cacheWriteEnabled ? "yes" : "no"}`,
    `- Watchlist report: ${report.watchlistReport}`,
    `- Diff report: ${report.diffReport}`,
    `- Proof report: ${report.proofReport || "reports/mission-producer-proof-latest.md"}`,
    "",
    "## Targets",
    "",
  ];

  if (!report.targets?.length) {
    lines.push("- None.");
  } else {
    for (const target of report.targets.slice(0, 80)) {
      lines.push(`- ${target}`);
    }
  }

  if (report.error) {
    lines.push("", "## Error", "", report.error);
  }

  return `${lines.join("\n")}\n`;
}

function writeRunReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(RUN_REPORT_JSON, report);
  fs.writeFileSync(RUN_REPORT_MD, buildRunMarkdown(report));
}

function main() {
  const startedAt = new Date().toISOString();
  console.log("Building mission producer watchlist...");
  const watchlist = spawnSync(process.execPath, ["scripts/build-mission-producer-watchlist.js"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });

  if (watchlist.status !== 0) {
    const report = {
      generatedAt: new Date().toISOString(),
      startedAt,
      status: "failed",
      mode: targetMode(process.env),
      targetsSelected: 0,
      targets: [],
      cacheWriteEnabled: false,
      watchlistReport: "reports/mission-producer-watchlist-latest.md",
      diffReport: "reports/mission-producer-diff-latest.md",
      proofReport: "reports/mission-producer-proof-latest.md",
      error: `Watchlist build failed with exit code ${watchlist.status}`,
    };
    writeRunReport(report);
    process.exitCode = watchlist.status || 1;
    return;
  }

  const targetsReport = readJson(TARGETS_JSON, {});
  const { selectedTargets, diffEnv } = buildDiffEnv({ targetsReport, env: process.env });
  const cacheWriteEnabled = ["1", "true", "yes", "on"].includes(
    String(diffEnv.SUPPLY_DIFF_WRITE_CACHE || "").trim().toLowerCase(),
  );

  if (!selectedTargets.length) {
    const report = {
      generatedAt: new Date().toISOString(),
      startedAt,
      status: "failed",
      mode: targetMode(process.env),
      targetsSelected: 0,
      targets: [],
      cacheWriteEnabled,
      watchlistReport: "reports/mission-producer-watchlist-latest.md",
      diffReport: path.relative(process.cwd(), diffEnv.SUPPLY_DIFF_REPORT_MD),
      proofReport: "reports/mission-producer-proof-latest.md",
      error: "No mission producer targets were generated.",
    };
    writeRunReport(report);
    console.error(report.error);
    process.exitCode = 1;
    return;
  }

  console.log(`Running mission producer diff on ${selectedTargets.length} ${targetMode(process.env)} targets...`);
  const diff = spawnSync(process.execPath, ["scripts/run-supply-diff-crawler.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...diffEnv,
    },
    stdio: "inherit",
    windowsHide: true,
  });

  let proofStatus = null;
  if (diff.status === 0 && process.env.MISSION_PRODUCER_DIFF_RUN_PROOF !== "0") {
    console.log("Building mission proof for producer diff...");
    const proof = spawnSync(process.execPath, ["scripts/build-mission-proof-report.js"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        MISSION_PROOF_DIFF_JSON: diffEnv.SUPPLY_DIFF_REPORT_JSON,
        MISSION_PROOF_JSON:
          process.env.MISSION_PRODUCER_PROOF_JSON ||
          path.join(REPORTS_DIR, "mission-producer-proof-latest.json"),
        MISSION_PROOF_MD:
          process.env.MISSION_PRODUCER_PROOF_MD ||
          path.join(REPORTS_DIR, "mission-producer-proof-latest.md"),
        MISSION_PROOF_HISTORY_JSON:
          process.env.MISSION_PRODUCER_PROOF_HISTORY_JSON ||
          path.join(process.cwd(), "data", "mission-producer-proof-history.json"),
        MISSION_PROOF_WRITE_DATED: "0",
      },
      stdio: "inherit",
      windowsHide: true,
    });
    proofStatus = proof.status;
  }

  const report = {
    generatedAt: new Date().toISOString(),
    startedAt,
    status: diff.status === 0 ? "ok" : "failed",
    mode: targetMode(process.env),
    targetsSelected: selectedTargets.length,
    targets: selectedTargets,
    cacheWriteEnabled,
    watchlistReport: "reports/mission-producer-watchlist-latest.md",
    diffReport: path.relative(process.cwd(), diffEnv.SUPPLY_DIFF_REPORT_MD),
    proofReport:
      process.env.MISSION_PRODUCER_PROOF_MD ||
      path.join("reports", "mission-producer-proof-latest.md"),
    exitCode: diff.status,
    proofExitCode: proofStatus,
    error: diff.status === 0 ? "" : `Diff crawler failed with exit code ${diff.status}`,
  };
  writeRunReport(report);
  console.log(`Run report: ${path.relative(process.cwd(), RUN_REPORT_MD)}`);
  if (diff.status !== 0) process.exitCode = diff.status || 1;
}

if (require.main === module) {
  main();
}

module.exports = {
  buildDiffEnv,
  selectTargetsForMode,
  targetMode,
};
