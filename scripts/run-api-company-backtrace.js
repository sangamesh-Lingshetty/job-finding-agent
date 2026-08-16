require("dotenv").config();

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const CANDIDATES_PATH = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "verified-web-direct-ats-candidates.json",
);
const OUTPUT_JSON = path.join(REPORTS_DIR, "api-company-backtrace-latest.json");
const OUTPUT_MD = path.join(REPORTS_DIR, "api-company-backtrace-latest.md");

const DATE_KEY = new Date().toISOString().slice(0, 10);
const VERIFY_OFFSET = String(process.env.API_COMPANY_BACKTRACE_OFFSET || process.env.JUNIOR_LEADS_VERIFY_OFFSET || "0");
const VERIFY_LIMIT = String(process.env.API_COMPANY_BACKTRACE_LIMIT || process.env.JUNIOR_LEADS_VERIFY_LIMIT || "25");
const VERIFY_REPORT =
  process.env.API_COMPANY_BACKTRACE_VERIFY_REPORT ||
  path.join(REPORTS_DIR, `junior-source-lead-verification-report-${DATE_KEY}-${VERIFY_OFFSET}-${VERIFY_LIMIT}.json`);
const REUSE_VERIFICATION = ["1", "true", "yes"].includes(
  String(process.env.API_COMPANY_BACKTRACE_REUSE_VERIFICATION || "").trim().toLowerCase(),
);
const REUSE_SCOUT = ["1", "true", "yes"].includes(
  String(process.env.API_COMPANY_BACKTRACE_REUSE_SCOUT || "").trim().toLowerCase(),
);

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function runNode(scriptPath, envPatch = {}) {
  const startedAt = Date.now();
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    env: { ...process.env, ...envPatch },
    stdio: "inherit",
  });

  return {
    script: path.relative(process.cwd(), scriptPath),
    exitCode: result.status ?? 1,
    durationMs: Date.now() - startedAt,
    error: result.error?.message || "",
  };
}

function candidateNames() {
  const rows = readJson(CANDIDATES_PATH, []);
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => safeText(row.name, 120))
    .filter(Boolean);
}

function buildReport(stages = []) {
  const verification = readJson(VERIFY_REPORT, { results: [], summary: {} });
  const candidates = readJson(CANDIDATES_PATH, []);
  const scout = readJson(path.join(REPORTS_DIR, "radar-scout", "latest.json"), {});
  const promotionCandidates = readJson(
    path.join(REPORTS_DIR, "radar-scout", "promotion-candidates.json"),
    [],
  );
  const verifiedRows = (verification.results || []).filter(
    (row) => Array.isArray(row.verifiedCandidates) && row.verifiedCandidates.length > 0,
  );

  return {
    generatedAt: new Date().toISOString(),
    rule:
      "API company backtrace is discovery-only. Adzuna/Jooble rows are never delivered directly; only official ATS scout passes can be promoted.",
    inputs: {
      juniorDiscoveryReport:
        process.env.JUNIOR_LEADS_INPUT ||
        path.join(REPORTS_DIR, "junior-source-discovery-leads.json"),
      verificationReport: VERIFY_REPORT,
      candidateSeedFile: CANDIDATES_PATH,
    },
    config: {
      offset: Number(VERIFY_OFFSET),
      limit: Number(VERIFY_LIMIT),
      allowAtsSlugGuesses: process.env.ALLOW_ATS_SLUG_GUESSES || "true",
      scoutTargets: process.env.RADAR_SCOUT_TARGETS || candidateNames().join(","),
    },
    stages,
    summary: {
      verificationResults: (verification.results || []).length,
      verifiedDirectSources: verifiedRows.length,
      verificationDecisions: verification.summary || {},
      candidateSeedRows: Array.isArray(candidates) ? candidates.length : 0,
      scoutChecked: scout.summary?.verificationCandidatesChecked || scout.summary?.candidatesChecked || 0,
      scoutPassed: scout.summary?.passed || 0,
      scoutFailed: scout.summary?.failed || 0,
      promotionCandidates: Array.isArray(promotionCandidates) ? promotionCandidates.length : 0,
    },
    verifiedDirectSources: verifiedRows.map((row) => ({
      company: row.company,
      decision: row.decision,
      directJobs: row.directJobs,
      strictIndiaEligible: row.strictIndiaEligible,
      freshStrictIndia: row.freshStrictIndia,
      zeroToFourMatches: row.zeroToFourMatches,
      bestAts: row.verifiedCandidates?.[0]
        ? `${row.verifiedCandidates[0].atsType}:${row.verifiedCandidates[0].atsSlug}`
        : "",
    })),
    promotionCandidates,
  };
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);

  const lines = [
    "# API Company Backtrace",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Verification results: ${report.summary.verificationResults}`,
    `- Verified direct sources: ${report.summary.verifiedDirectSources}`,
    `- Candidate seed rows: ${report.summary.candidateSeedRows}`,
    `- Scout checked: ${report.summary.scoutChecked}`,
    `- Scout passed: ${report.summary.scoutPassed}`,
    `- Scout failed: ${report.summary.scoutFailed}`,
    `- Promotion candidates: ${report.summary.promotionCandidates}`,
    "",
    "## Verified Direct Sources",
    "",
  ];

  if (!report.verifiedDirectSources.length) {
    lines.push("- None.");
  } else {
    for (const row of report.verifiedDirectSources) {
      lines.push(
        `- ${row.company} - ${row.bestAts} - ${row.decision} - direct=${row.directJobs}, strict=${row.strictIndiaEligible}, fresh=${row.freshStrictIndia}, zeroToFour=${row.zeroToFourMatches}`,
      );
    }
  }

  lines.push("", "## Promotion Candidates", "");
  if (!report.promotionCandidates.length) {
    lines.push("- None.");
  } else {
    for (const row of report.promotionCandidates) {
      const sample = row.queue?.applyToday?.[0] || row.queue?.goodBackup?.[0] || row.queue?.exploreOlder?.[0] || {};
      lines.push(`- ${row.company} - ${row.atsType}:${row.atsSlug} - ${sample.title || "qualified role"}`);
    }
  }

  lines.push("", "## Next Move", "");
  lines.push("- Promote only scout-passed sources after reviewing direct ATS proof.");
  lines.push("- Keep failed candidates in the seed file for re-scouting only if they are real official ATS producers.");
  lines.push("- Do not deliver Adzuna/Jooble URLs directly.");
  lines.push("");

  fs.writeFileSync(OUTPUT_MD, `${lines.join("\n")}\n`);
}

function main() {
  const stages = [];

  if (REUSE_VERIFICATION && fs.existsSync(VERIFY_REPORT)) {
    stages.push({
      script: "scripts/verify-junior-source-leads.js",
      exitCode: 0,
      durationMs: 0,
      reused: true,
      report: VERIFY_REPORT,
    });
  } else {
    stages.push(
      runNode(path.join(process.cwd(), "scripts", "verify-junior-source-leads.js"), {
        JUNIOR_LEADS_VERIFY_OFFSET: VERIFY_OFFSET,
        JUNIOR_LEADS_VERIFY_LIMIT: VERIFY_LIMIT,
        JUNIOR_LEADS_VERIFY_TIMEOUT: process.env.JUNIOR_LEADS_VERIFY_TIMEOUT || "45000",
        ALLOW_ATS_SLUG_GUESSES: process.env.ALLOW_ATS_SLUG_GUESSES || "true",
        JUNIOR_LEADS_VERIFY_REPORT: VERIFY_REPORT,
      }),
    );
    if (stages.at(-1).exitCode !== 0) throw new Error("junior source verification failed");
  }

  stages.push(
    runNode(path.join(process.cwd(), "scripts", "build-verified-web-radar-candidates.js"), {
      VERIFIED_WEB_DIRECT_ATS_REPORT: VERIFY_REPORT,
    }),
  );
  if (stages.at(-1).exitCode !== 0) throw new Error("verified web candidate build failed");

  if (REUSE_SCOUT && fs.existsSync(path.join(REPORTS_DIR, "radar-scout", "latest.json"))) {
    stages.push({
      script: "scripts/radar-scout.js",
      exitCode: 0,
      durationMs: 0,
      reused: true,
      report: path.join(REPORTS_DIR, "radar-scout", "latest.json"),
    });
  } else {
    const targets = process.env.RADAR_SCOUT_TARGETS || candidateNames().join(",");
    stages.push(
      runNode(path.join(process.cwd(), "scripts", "radar-scout.js"), {
        RADAR_SCOUT_TARGETS: targets,
        RADAR_SCOUT_INCLUDE_MANUAL_REMOTE: process.env.RADAR_SCOUT_INCLUDE_MANUAL_REMOTE || "0",
        RADAR_SCOUT_INCLUDE_REPO_ATS: process.env.RADAR_SCOUT_INCLUDE_REPO_ATS || "0",
        RADAR_SCOUT_APPROVED_LIMIT: process.env.RADAR_SCOUT_APPROVED_LIMIT || "0",
        RADAR_SCOUT_VERIFY_LIMIT: process.env.RADAR_SCOUT_VERIFY_LIMIT || VERIFY_LIMIT,
        RADAR_SCOUT_CONCURRENCY: process.env.RADAR_SCOUT_CONCURRENCY || "3",
        RADAR_SCOUT_COMPANY_TIMEOUT_MS: process.env.RADAR_SCOUT_COMPANY_TIMEOUT_MS || "60000",
      }),
    );
    if (stages.at(-1).exitCode !== 0) throw new Error("radar scout failed");
  }

  const report = buildReport(stages);
  writeReport(report);

  console.log("API Company Backtrace complete.");
  console.log(`Verified direct sources: ${report.summary.verifiedDirectSources}`);
  console.log(`Scout passed: ${report.summary.scoutPassed}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}
