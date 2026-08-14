const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const SOURCE_LEADS_JSON = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "wellfound-startup-source-leads.json",
);
const DISCOVERY_JSON = path.join(REPORTS_DIR, "wellfound-startup-source-discovery-latest.json");
const DISCOVERY_MD = path.join(REPORTS_DIR, "wellfound-startup-source-discovery-latest.md");
const OUTPUT_JSON = path.join(REPORTS_DIR, "wellfound-startup-source-pipeline-latest.json");
const OUTPUT_MD = path.join(REPORTS_DIR, "wellfound-startup-source-pipeline-latest.md");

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
    env: {
      ...process.env,
      ...env,
    },
    encoding: "utf8",
    windowsHide: true,
  });
  const finishedAt = new Date();

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  return {
    name,
    ok: result.status === 0,
    exitCode: result.status,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    stdout: String(result.stdout || "").slice(-2500),
    stderr: String(result.stderr || "").slice(-2500),
  };
}

function buildMarkdown(report = {}) {
  const radar = report.radar.summary || {};
  const discovery = report.discovery.summary || {};
  const lines = [
    "# Wellfound Startup Source Pipeline",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Wellfound Discover companies are discovery fuel only. They must resolve to official company careers/ATS and pass existing gates before promotion.",
    "",
    "## Summary",
    "",
    `- Parsed Wellfound companies: ${radar.parsedCompanies || 0}`,
    `- Backtrace now: ${radar.backtraceNow || 0}`,
    `- Check next: ${radar.checkNext || 0}`,
    `- Source leads written: ${report.sourceLeadCount || 0}`,
    `- Official ATS candidates: ${discovery.officialAtsCandidates || 0}`,
    `- Company careers resolutions needed: ${discovery.resolveCompanyCareers || 0}`,
    `- Rejected: ${discovery.rejected || 0}`,
    "",
    "## Next Careers Resolutions",
    "",
  ];

  for (const lead of (report.discovery.nextCareersResolutions || []).slice(0, 20)) {
    lines.push(`- ${lead.company} - ${lead.location} - ${lead.remoteEvidence?.status || "unknown"} - ${lead.url}`);
  }

  lines.push(
    "",
    "## Reports",
    "",
    `- Startup radar: ${path.relative(process.cwd(), report.paths.radarMd)}`,
    `- Source discovery: ${path.relative(process.cwd(), report.paths.discoveryMd)}`,
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const radarStage = runStage("wellfound_startup_radar", [
    "scripts/build-wellfound-startup-radar-report.js",
  ]);
  const discoveryStage = runStage(
    "wellfound_startup_source_discovery",
    ["scripts/build-manual-remote-source-discovery.js"],
    {
      MANUAL_REMOTE_SOURCE_LEADS_JSON: SOURCE_LEADS_JSON,
      MANUAL_REMOTE_SOURCE_DISCOVERY_JSON: DISCOVERY_JSON,
      MANUAL_REMOTE_SOURCE_DISCOVERY_MD: DISCOVERY_MD,
    },
  );

  const sourceLeads = readJson(SOURCE_LEADS_JSON, []);
  const report = {
    generatedAt: new Date().toISOString(),
    activeDeliveryChanged: false,
    stages: [radarStage, discoveryStage],
    sourceLeadCount: Array.isArray(sourceLeads) ? sourceLeads.length : 0,
    radar: readJson(path.join(REPORTS_DIR, "wellfound-startup-radar-latest.json"), {}),
    discovery: readJson(DISCOVERY_JSON, {}),
    paths: {
      sourceLeads: SOURCE_LEADS_JSON,
      radarMd: path.join(REPORTS_DIR, "wellfound-startup-radar-latest.md"),
      discoveryMd: DISCOVERY_MD,
    },
  };

  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(`Wellfound startup source pipeline: ${path.relative(process.cwd(), OUTPUT_MD)}`);

  if (!radarStage.ok || !discoveryStage.ok) {
    process.exitCode = radarStage.exitCode || discoveryStage.exitCode || 1;
  }
}

if (require.main === module) {
  main();
}
