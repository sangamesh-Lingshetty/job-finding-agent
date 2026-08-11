const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPORT_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON = path.join(REPORT_DIR, "wellfound-batch-backtrace-latest.json");
const OUTPUT_MD = path.join(REPORT_DIR, "wellfound-batch-backtrace-latest.md");
const DEFAULT_LEADS = path.join(process.cwd(), "data", "company-seeds", "wellfound-remote-export-leads.json");

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function runStage(name, args, env = {}) {
  const startedAt = new Date();
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    encoding: "utf8",
    windowsHide: true,
  });
  const finishedAt = new Date();

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  return {
    name,
    command: [process.execPath, ...args].join(" "),
    ok: result.status === 0,
    exitCode: result.status,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    stdout: String(result.stdout || "").slice(-3000),
    stderr: String(result.stderr || "").slice(-3000),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Wellfound Batch Backtrace",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Wellfound is allowed as Verified Startup Source. ProductCompanyRadar promotion still requires official company/ATS proof.",
    "",
    "## Summary",
    "",
    `- Company blocks parsed: ${report.ingest.summary?.companyBlocks || 0}`,
    `- Raw remote candidates: ${report.ingest.summary?.rawCandidates || 0}`,
    `- Accepted fresh junior remote roles: ${report.ingest.summary?.accepted || 0}`,
    `- New verified source rows appended: ${report.ingest.summary?.appended || 0}`,
    `- Duplicates skipped: ${report.ingest.summary?.duplicates || 0}`,
    `- Official leads inspected: ${report.roleFirst.summary?.roleLeadsInspected || 0}`,
    `- Direct ATS resolved: ${report.roleFirst.summary?.directAtsResolved || 0}`,
    `- Gold direct producers found: ${report.roleFirst.summary?.goldRoleProducers || 0}`,
    `- New direct seed candidates added: ${report.roleFirst.summary?.seedCandidatesAdded || 0}`,
    `- Official backtrace queue: ${report.roleFirst.officialBacktraceQueue?.length || 0}`,
    "",
    "## Accepted Verified Source Leads",
    "",
  ];

  for (const row of (report.ingest.accepted || []).slice(0, 20)) {
    lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.posted}`);
  }

  lines.push("", "## Official Backtrace Queue", "");
  for (const row of (report.roleFirst.officialBacktraceQueue || []).slice(0, 20)) {
    lines.push(
      `- ${row.company} - ${row.title} - ${row.location} - ${row.posted || "date_unknown"} - ${row.nextAction}`,
    );
  }

  lines.push("", "## Rejection Mix", "");
  for (const [reason, count] of Object.entries(report.ingest.rejectionMix || {})) {
    lines.push(`- ${reason}: ${count}`);
  }

  return `${lines.join("\n")}\n`;
}

function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });

  const ingest = runStage("wellfound_export_ingest", [
    "scripts/ingest-wellfound-remote-export.js",
  ]);
  if (!ingest.ok) {
    process.exitCode = ingest.exitCode || 1;
  }

  const roleFirst = runStage(
    "wellfound_official_backtrace",
    ["scripts/build-role-first-junior-gold-pipeline.js"],
    {
      ROLE_FIRST_JUNIOR_ROLE_LEADS: DEFAULT_LEADS,
      ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS: "0",
      ROLE_FIRST_JUNIOR_LIMIT: process.env.WELLFOUND_BATCH_BACKTRACE_LIMIT || "50",
    },
  );
  if (!roleFirst.ok && !process.exitCode) {
    process.exitCode = roleFirst.exitCode || 1;
  }

  const report = {
    generatedAt: new Date().toISOString(),
    stages: [ingest, roleFirst],
    ingest: readJson(path.join(REPORT_DIR, "wellfound-export-ingest-latest.json"), {}),
    roleFirst: readJson(path.join(REPORT_DIR, "role-first-junior-gold-pipeline-latest.json"), {}),
  };

  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(`Wellfound batch report: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main();
}
