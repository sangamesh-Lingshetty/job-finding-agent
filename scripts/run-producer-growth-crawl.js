require("dotenv").config();

const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const { readJson, safeText, writeJson } = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const TARGETS_JSON =
  process.env.PRODUCER_GROWTH_TARGETS_JSON ||
  path.join(process.cwd(), "data", "supply-memory", "producer-growth-targets-latest.json");
const OUTPUT_JSON =
  process.env.PRODUCER_GROWTH_CRAWL_JSON ||
  path.join(REPORTS_DIR, "producer-growth-crawl-latest.json");
const OUTPUT_MD =
  process.env.PRODUCER_GROWTH_CRAWL_MD ||
  path.join(REPORTS_DIR, "producer-growth-crawl-latest.md");
const DIFF_JSON =
  process.env.PRODUCER_GROWTH_CRAWL_DIFF_JSON ||
  path.join(REPORTS_DIR, "producer-growth-crawl-diff-latest.json");
const DIFF_MD =
  process.env.PRODUCER_GROWTH_CRAWL_DIFF_MD ||
  path.join(REPORTS_DIR, "producer-growth-crawl-diff-latest.md");

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function unique(values = []) {
  return [...new Set(values.map((value) => safeText(value, 240)).filter(Boolean))];
}

function selectTargets(targets = {}, limit = numberEnv("PRODUCER_GROWTH_CRAWL_TIER_B_LIMIT", 30)) {
  const tierA = Array.isArray(targets.tierA) ? targets.tierA : [];
  const tierBAcceleration = Array.isArray(targets.tierBAcceleration) ? targets.tierBAcceleration : [];
  return unique([...tierA, ...tierBAcceleration.slice(0, Math.max(0, limit))]);
}

function runNodeScript(args = [], env = {}) {
  const startedAt = new Date();
  const result = childProcess.spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...env,
    },
    encoding: "utf8",
    maxBuffer: 30 * 1024 * 1024,
    windowsHide: true,
  });
  const finishedAt = new Date();
  return {
    command: `${process.execPath} ${args.join(" ")}`,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    exitCode: result.status ?? 0,
    ok: (result.status ?? 0) === 0,
    stdout: safeText(result.stdout || "", 5000),
    stderr: safeText(result.stderr || result.error?.message || "", 5000),
  };
}

function summarizeDiff(filePath = DIFF_JSON) {
  const report = readJson(filePath, {});
  const summary = report.summary || {};
  return {
    exists: fs.existsSync(filePath),
    surfacesSelected: Number(summary.surfacesSelected || 0),
    surfacesChecked: Number(summary.surfacesChecked || 0),
    surfacesOk: Number(summary.surfacesOk || 0),
    surfacesFailed: Number(summary.surfacesFailed || 0),
    surfacesTimedOut: Number(summary.surfacesTimedOut || 0),
    jobsFetched: Number(summary.jobsFetched || 0),
    newFingerprints: Number(summary.newFingerprints || 0),
    freshSevenDayJobs: Number(summary.freshSevenDayJobs || 0),
    fresh48hJobs: Number(summary.fresh48hJobs || 0),
    indiaValidJobs: Number(summary.indiaValidJobs || 0),
    softwareFamilyJobs: Number(summary.softwareFamilyJobs || 0),
    strongMatches: Number(summary.strongMatches || 0),
    remoteStrongMatches: Number(summary.remoteStrongMatches || 0),
    verifiedEarlyCareerJobs: Number(summary.verifiedEarlyCareerJobs || 0),
    openLevelBackupJobs: Number(summary.openLevelBackupJobs || 0),
    strictMissionJobs: Number(summary.missionStrongMatches || summary.fresh48hMissionJobs || 0),
    decisionApplyToday: Number(summary.decisionApplyToday || 0),
    decisionGoodBackup: Number(summary.decisionGoodBackup || 0),
    decisionWatch: Number(summary.decisionWatch || 0),
    decisionSkip: Number(summary.decisionSkip || 0),
    decisionOverall80ProfileWeak: Number(summary.decisionOverall80ProfileWeak || 0),
    cacheSavedJobs: Number(summary.cacheSavedJobs || 0),
  };
}

function buildMarkdown(report = {}) {
  const d = report.summary?.diff || {};
  return [
    "# Producer Growth Crawl",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Rule",
    "",
    "Report-only crawl of Tier A plus top Tier B acceleration targets. It does not send Telegram and forces job-cache writes off.",
    "",
    "## Target Set",
    "",
    `- Tier A + Tier B acceleration targets selected: ${report.summary?.targetsSelected || 0}`,
    `- Tier B limit: ${report.config?.tierBLimit || 0}`,
    "",
    "## Diff Result",
    "",
    `- Surfaces selected/checked/ok/failed/timed out: ${d.surfacesSelected || 0}/${d.surfacesChecked || 0}/${d.surfacesOk || 0}/${d.surfacesFailed || 0}/${d.surfacesTimedOut || 0}`,
    `- Jobs fetched: ${d.jobsFetched || 0}`,
    `- New fingerprints: ${d.newFingerprints || 0}`,
    `- Fresh <=7d jobs: ${d.freshSevenDayJobs || 0}`,
    `- Fresh <=48h jobs: ${d.fresh48hJobs || 0}`,
    `- India-valid jobs: ${d.indiaValidJobs || 0}`,
    `- Software-family jobs: ${d.softwareFamilyJobs || 0}`,
    `- Strong matches: ${d.strongMatches || 0}`,
    `- Remote strong matches: ${d.remoteStrongMatches || 0}`,
    `- Verified early-career jobs: ${d.verifiedEarlyCareerJobs || 0}`,
    `- Open-level backup jobs: ${d.openLevelBackupJobs || 0}`,
    `- Strict mission jobs: ${d.strictMissionJobs || 0}`,
    `- Shadow APPLY_TODAY: ${d.decisionApplyToday || 0}`,
    `- Shadow GOOD_BACKUP: ${d.decisionGoodBackup || 0}`,
    `- Shadow WATCH: ${d.decisionWatch || 0}`,
    `- Shadow SKIP: ${d.decisionSkip || 0}`,
    `- Shadow >=80 but weak profile: ${d.decisionOverall80ProfileWeak || 0}`,
    `- Cache saved: ${d.cacheSavedJobs || 0}`,
    "",
    "## Stage Status",
    "",
    `- Build producer targets: ${report.stages?.buildTargets?.ok ? "ok" : "failed"}`,
    `- Crawl acceleration targets: ${report.stages?.crawl?.ok ? "ok" : "failed"}`,
    `- Refresh producer report: ${report.stages?.refreshProducerReport?.ok ? "ok" : "failed"}`,
    "",
    "## Next Move",
    "",
    "- Run this once per day for 3 days, then compare useful producer count and Tier A count.",
    "- Promote only surfaces that repeatedly produce useful Remote/Hybrid India engineering jobs.",
    "- Keep cache writes disabled until the production promise is explicitly changed.",
    "",
  ].join("\n");
}

function buildProducerGrowthCrawl() {
  const tierBLimit = numberEnv("PRODUCER_GROWTH_CRAWL_TIER_B_LIMIT", 30);
  const buildTargets = runNodeScript([path.join("scripts", "build-producer-growth-report.js")]);
  const targetRows = selectTargets(readJson(TARGETS_JSON, {}), tierBLimit);
  const crawl = targetRows.length
    ? runNodeScript([path.join("scripts", "run-supply-diff-crawler.js")], {
        SUPPLY_DIFF_TARGETS: targetRows.join(","),
        SUPPLY_DIFF_SURFACE_LIMIT: String(targetRows.length),
        SUPPLY_DIFF_CONCURRENCY: process.env.PRODUCER_GROWTH_CRAWL_CONCURRENCY || "4",
        SUPPLY_DIFF_TIERED: "0",
        SUPPLY_DIFF_WRITE_CACHE: "0",
        SUPPLY_DIFF_REPORT_JSON: DIFF_JSON,
        SUPPLY_DIFF_REPORT_MD: DIFF_MD,
      })
    : {
        ok: true,
        exitCode: 0,
        durationMs: 0,
        stdout: "",
        stderr: "no targets selected",
      };
  const refreshProducerReport = runNodeScript([path.join("scripts", "build-producer-growth-report.js")]);
  const summary = {
    targetsSelected: targetRows.length,
    diff: summarizeDiff(),
  };
  return {
    generatedAt: new Date().toISOString(),
    status: buildTargets.ok && crawl.ok && refreshProducerReport.ok ? "ok" : "failed",
    activeDeliveryChanged: false,
    cacheWritesForcedOff: true,
    config: {
      tierBLimit,
      outputJson: path.relative(process.cwd(), OUTPUT_JSON),
      outputMd: path.relative(process.cwd(), OUTPUT_MD),
      diffJson: path.relative(process.cwd(), DIFF_JSON),
      diffMd: path.relative(process.cwd(), DIFF_MD),
    },
    summary,
    targets: targetRows,
    stages: {
      buildTargets,
      crawl,
      refreshProducerReport,
    },
  };
}

function writeReport(report = {}) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, `${buildMarkdown(report)}\n`);
}

function main() {
  const report = buildProducerGrowthCrawl();
  writeReport(report);
  console.log(`Producer growth crawl ${report.status}.`);
  console.log(`Targets selected: ${report.summary.targetsSelected}`);
  console.log(`Remote strong matches: ${report.summary.diff.remoteStrongMatches}`);
  console.log(`Strict mission jobs: ${report.summary.diff.strictMissionJobs}`);
  console.log(`Cache saved: ${report.summary.diff.cacheSavedJobs}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  if (report.status !== "ok") process.exitCode = 1;
}

if (require.main === module) {
  main();
}

module.exports = {
  buildProducerGrowthCrawl,
  selectTargets,
  summarizeDiff,
};
