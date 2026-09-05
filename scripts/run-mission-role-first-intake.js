const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const {
  isRoleFirstJuniorLead,
} = require("./build-role-first-junior-gold-pipeline");
const { safeText, writeJson } = require("./lib/supplyMemory");
const { slugify } = require("./lib/companySeeds");

const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const REPORTS_DIR = path.join(process.cwd(), "reports");

const OUTPUT_LEADS =
  process.env.MISSION_ROLE_FIRST_INTAKE_LEADS_JSON ||
  path.join(DATA_DIR, "mission-role-first-intake-leads.json");
const OUTPUT_JSON =
  process.env.MISSION_ROLE_FIRST_INTAKE_REPORT_JSON ||
  path.join(REPORTS_DIR, "mission-role-first-intake-latest.json");
const OUTPUT_MD =
  process.env.MISSION_ROLE_FIRST_INTAKE_REPORT_MD ||
  path.join(REPORTS_DIR, "mission-role-first-intake-latest.md");

const DEFAULT_INPUT_FILES = [
  path.join(DATA_DIR, "role-first-junior-role-leads.json"),
  path.join(DATA_DIR, "wellfound-remote-export-leads.json"),
  path.join(DATA_DIR, "cutshort-verified-role-leads.json"),
  path.join(DATA_DIR, "tavily-platform-role-leads.json"),
  path.join(DATA_DIR, "visible-winner-role-first-leads.json"),
];

const TODAY = process.env.MISSION_ROLE_FIRST_INTAKE_TODAY || new Date().toISOString().slice(0, 10);
const FRESH_DAYS = Number(process.env.MISSION_ROLE_FIRST_INTAKE_FRESH_DAYS || 7);
const BACKTRACE_LIMIT = Number(process.env.MISSION_ROLE_FIRST_INTAKE_BACKTRACE_LIMIT || 60);
const RUN_WEB_DISCOVERY =
  process.argv.includes("--discover") ||
  ["1", "true", "yes", "on"].includes(
    String(process.env.MISSION_ROLE_FIRST_INTAKE_RUN_WEB_DISCOVERY || "").trim().toLowerCase(),
  );
const RUN_INGESTS = !["0", "false", "no", "off"].includes(
  String(process.env.MISSION_ROLE_FIRST_INTAKE_RUN_INGESTS || "1").trim().toLowerCase(),
);
const RUN_RADAR_DISCOVERY = !["0", "false", "no", "off"].includes(
  String(process.env.MISSION_ROLE_FIRST_INTAKE_RUN_RADAR_DISCOVERY || "1").trim().toLowerCase(),
);
const RUN_BACKTRACE = !["0", "false", "no", "off"].includes(
  String(process.env.MISSION_ROLE_FIRST_INTAKE_RUN_BACKTRACE || "1").trim().toLowerCase(),
);

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function extractRows(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object" || data.error) return [];
  return [
    ...(Array.isArray(data.leads) ? data.leads : []),
    ...(Array.isArray(data.jobs) ? data.jobs : []),
    ...(Array.isArray(data.rows) ? data.rows : []),
    ...(Array.isArray(data.accepted) ? data.accepted : []),
    ...(Array.isArray(data.appended) ? data.appended : []),
    ...(Array.isArray(data.queue) ? data.queue : []),
    ...(Array.isArray(data.candidates) ? data.candidates : []),
  ];
}

function normalizeLead(row = {}, sourceFile = "") {
  const company = safeText(row.company || row.companyName || row.name || row.employer, 180);
  const title = safeText(row.title || row.jobTitle || row.position || row.role, 240);
  const url = safeText(row.url || row.jobUrl || row.job_url || row.applyUrl || row.roleUrl, 1000);
  if (!title || !url) return null;

  return {
    id: safeText(row.id || "", 260),
    title,
    company,
    location: safeText(row.location || row.workplace || row.locationsText || "", 260),
    posted: safeText(row.posted || row.postedAt || row.date || row.createdAt || "", 80),
    source: safeText(row.source || row.sourceType || row.channel || path.basename(sourceFile), 180),
    url,
    description: safeText(row.description || row.summary || row.content || row.notes || "", 2200),
    sourceFile: sourceFile ? path.relative(process.cwd(), sourceFile) : "manual",
  };
}

function leadKey(lead = {}) {
  return safeText(lead.url, 1000).toLowerCase() || slugify(`${lead.company}|${lead.title}`);
}

function getAgeDays(lead = {}, today = TODAY) {
  const posted = safeText(lead.posted, 80);
  if (!/^\d{4}-\d{2}-\d{2}/.test(posted)) return null;
  const postedTime = new Date(`${posted.slice(0, 10)}T00:00:00.000Z`).getTime();
  const todayTime = new Date(`${today}T00:00:00.000Z`).getTime();
  if (!Number.isFinite(postedTime) || !Number.isFinite(todayTime)) return null;
  return Math.floor((todayTime - postedTime) / 86400000);
}

function classifyMissionLead(lead = {}, { today = TODAY, freshDays = FRESH_DAYS } = {}) {
  const ageDays = getAgeDays(lead, today);
  const text = `${lead.location} ${lead.description}`;
  const roleFirst = isRoleFirstJuniorLead(lead);
  const remoteEvidence =
    /\b(remote|work\s+from\s+home|wfh)\b/i.test(text) ||
    /\b(worldwide|global|anywhere|asia|apac)\s+remote\b/i.test(text) ||
    /\bremote\s+(worldwide|global|anywhere|asia|apac)\b/i.test(text);
  const indiaEvidence = /india|bengaluru|bangalore|pune|hyderabad|gurugram|gurgaon|noida|mumbai|delhi/i.test(
    text,
  );

  if (!roleFirst) {
    return {
      lane: "rejected",
      reason: "not_role_first_junior_software",
      ageDays,
      roleFirst,
      remoteEvidence,
      indiaEvidence,
    };
  }
  if (ageDays === null) {
    return {
      lane: "needs_date",
      reason: "missing_posted_date",
      ageDays,
      roleFirst,
      remoteEvidence,
      indiaEvidence,
    };
  }
  if (ageDays < 0) {
    return {
      lane: "needs_date",
      reason: "future_posted_date",
      ageDays,
      roleFirst,
      remoteEvidence,
      indiaEvidence,
    };
  }
  if (ageDays > freshDays) {
    return {
      lane: "stale",
      reason: `older_than_${freshDays}_days`,
      ageDays,
      roleFirst,
      remoteEvidence,
      indiaEvidence,
    };
  }
  if (!remoteEvidence) {
    return {
      lane: "needs_remote_proof",
      reason: "missing_remote_evidence",
      ageDays,
      roleFirst,
      remoteEvidence,
      indiaEvidence,
    };
  }

  return {
    lane: "ready_for_backtrace",
    reason: "fresh_role_first_remote_junior_lead",
    ageDays,
    roleFirst,
    remoteEvidence,
    indiaEvidence,
  };
}

function loadLeadFiles(inputFiles = DEFAULT_INPUT_FILES) {
  const loaded = [];
  for (const filePath of inputFiles) {
    const data = readJson(filePath, []);
    const rows = extractRows(data);
    loaded.push({
      filePath,
      exists: fs.existsSync(filePath),
      rows: rows.length,
      leads: rows.map((row) => normalizeLead(row, filePath)).filter(Boolean),
    });
  }
  return loaded;
}

function summarizeBy(rows = [], keyFn) {
  return rows.reduce((acc, row) => {
    const key = keyFn(row) || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function readCurrentSupplySnapshot() {
  const incident = readJson(path.join(REPORTS_DIR, "remote-supply-incident-latest.json"), {});
  const quality = readJson(path.join(REPORTS_DIR, "daily-quality-gate-latest.json"), {});
  return {
    dailyCompaniesScanned: quality.registry?.companiesScanned || 0,
    approvedFetchableCompanies:
      quality.registry?.approvedFetchableCompanies ||
      incident.summary?.expansion?.approvedFetchableCompanies ||
      0,
    incidentSurfacesChecked: incident.summary?.diff?.surfacesChecked || 0,
    incidentJobsFetched: incident.summary?.diff?.jobsFetched || 0,
    incidentRemoteStrongMatches: incident.summary?.diff?.remoteStrongMatches || 0,
    incidentFreshMissionJobs: incident.summary?.diff?.freshMissionJobs || 0,
    controlPlaneSurfaces: incident.summary?.controlPlane?.surfaces || 0,
  };
}

function buildMissionRoleFirstIntakeReport({
  loaded = loadLeadFiles(),
  today = TODAY,
  freshDays = FRESH_DAYS,
} = {}) {
  const byKey = new Map();
  for (const file of loaded) {
    for (const lead of file.leads) {
      const key = leadKey(lead);
      if (!key || byKey.has(key)) continue;
      byKey.set(key, lead);
    }
  }

  const allLeads = [...byKey.values()];
  const classified = allLeads.map((lead) => ({
    ...lead,
    mission: classifyMissionLead(lead, { today, freshDays }),
  }));
  const ready = classified
    .filter((lead) => lead.mission.lane === "ready_for_backtrace")
    .sort((left, right) => {
      if (left.mission.ageDays !== right.mission.ageDays) {
        return left.mission.ageDays - right.mission.ageDays;
      }
      return String(left.company || "").localeCompare(String(right.company || ""));
    });
  const needsDateBacktrace = classified
    .filter((lead) => lead.mission.lane === "needs_date" && lead.mission.remoteEvidence)
    .sort((left, right) => String(left.company || "").localeCompare(String(right.company || "")));
  const backtraceCandidates = [...ready, ...needsDateBacktrace];

  const lanes = summarizeBy(classified, (lead) => lead.mission.lane);
  const reasons = summarizeBy(classified, (lead) => lead.mission.reason);

  return {
    generatedAt: new Date().toISOString(),
    activeDeliveryChanged: false,
    rule:
      "Role-first intake creates only backtrace/producer candidates. It does not write job_cache and does not send Telegram.",
    config: {
      today,
      freshDays,
      runWebDiscovery: RUN_WEB_DISCOVERY,
      runRadarDiscovery: RUN_RADAR_DISCOVERY,
      runIngests: RUN_INGESTS,
      runBacktrace: RUN_BACKTRACE,
      backtraceLimit: BACKTRACE_LIMIT,
      outputLeads: path.relative(process.cwd(), OUTPUT_LEADS),
    },
    supplySnapshot: readCurrentSupplySnapshot(),
    inputFiles: loaded.map((file) => ({
      path: path.relative(process.cwd(), file.filePath),
      exists: file.exists,
      rows: file.rows,
      normalizedLeads: file.leads.length,
    })),
    summary: {
      rawLeads: loaded.reduce((sum, file) => sum + file.rows, 0),
      uniqueLeads: classified.length,
      uniqueCompanies: new Set(classified.map((lead) => slugify(lead.company)).filter(Boolean)).size,
      readyForBacktrace: ready.length,
      dateRepairBacktrace: needsDateBacktrace.length,
      backtraceCandidates: backtraceCandidates.length,
      stale: lanes.stale || 0,
      needsDate: lanes.needs_date || 0,
      needsRemoteProof: lanes.needs_remote_proof || 0,
      rejected: lanes.rejected || 0,
      lanes,
      reasons,
    },
    readyForBacktrace: ready,
    needsDateBacktrace,
    backtraceCandidates,
    needsDate: classified.filter((lead) => lead.mission.lane === "needs_date").slice(0, 80),
    stale: classified.filter((lead) => lead.mission.lane === "stale").slice(0, 80),
    rejected: classified.filter((lead) => lead.mission.lane === "rejected").slice(0, 80),
    stages: [],
  };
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

function buildMarkdown(report = {}) {
  const lines = [
    "# Mission Role-First Intake",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Current Supply Snapshot",
    "",
    `- Daily quality companies scanned: ${report.supplySnapshot.dailyCompaniesScanned}`,
    `- Approved fetchable companies: ${report.supplySnapshot.approvedFetchableCompanies}`,
    `- Latest incident official surfaces checked: ${report.supplySnapshot.incidentSurfacesChecked}`,
    `- Latest incident jobs fetched: ${report.supplySnapshot.incidentJobsFetched}`,
    `- Latest incident remote strong matches: ${report.supplySnapshot.incidentRemoteStrongMatches}`,
    `- Latest incident fresh mission jobs: ${report.supplySnapshot.incidentFreshMissionJobs}`,
    `- Supabase staged hiring surfaces: ${report.supplySnapshot.controlPlaneSurfaces}`,
    "",
    "## Intake Summary",
    "",
    `- Raw role leads: ${report.summary.rawLeads}`,
    `- Unique role leads: ${report.summary.uniqueLeads}`,
    `- Unique companies: ${report.summary.uniqueCompanies}`,
    `- Fresh ready for official backtrace: ${report.summary.readyForBacktrace}`,
    `- Date-repair official backtrace: ${report.summary.dateRepairBacktrace}`,
    `- Total official backtrace candidates: ${report.summary.backtraceCandidates}`,
    `- Needs posted date: ${report.summary.needsDate}`,
    `- Needs remote proof: ${report.summary.needsRemoteProof}`,
    `- Stale beyond ${report.config.freshDays}d: ${report.summary.stale}`,
    `- Rejected: ${report.summary.rejected}`,
    "",
    "## Input Files",
    "",
  ];

  for (const file of report.inputFiles) {
    lines.push(
      `- ${file.path}: ${file.exists ? "exists" : "missing"}, rows=${file.rows}, normalized=${file.normalizedLeads}`,
    );
  }

  lines.push("", "## Ready For Backtrace", "");
  if (!report.readyForBacktrace?.length) {
    lines.push("_None._");
  } else {
    for (const lead of report.readyForBacktrace.slice(0, 30)) {
      lines.push(
        `- ${lead.company || "Unknown"} - ${lead.title} - ${lead.location || "location_unknown"} - ${lead.posted || "date_unknown"} - ${lead.source}`,
      );
    }
  }

  lines.push("", "## Date-Repair Backtrace", "");
  if (!report.needsDateBacktrace?.length) {
    lines.push("_None._");
  } else {
    for (const lead of report.needsDateBacktrace.slice(0, 30)) {
      lines.push(
        `- ${lead.company || "Unknown"} - ${lead.title} - ${lead.location || "location_unknown"} - ${lead.source} - ${lead.url}`,
      );
    }
  }

  lines.push("", "## Stage Results", "");
  if (!report.stages?.length) {
    lines.push("_No stages executed._");
  } else {
    for (const stage of report.stages) {
      lines.push(`- ${stage.name}: ${stage.ok ? "ok" : "failed"} (${stage.durationMs}ms)`);
    }
  }

  lines.push(
    "",
    "## Paste Format",
    "",
    "Use `data/company-seeds/role-first-junior-role-leads.json` for manual rows:",
    "",
    "```json",
    "[",
    "  {",
    '    "title": "Software Engineer Intern",',
    '    "company": "Example AI",',
    '    "location": "Remote India",',
    '    "posted": "2026-09-03",',
    '    "url": "https://wellfound.com/jobs/...",',
    '    "source": "wellfound_manual",',
    '    "description": "0-1 years, Node.js, React, backend APIs"',
    "  }",
    "]",
    "```",
    "",
    "## Next Move",
    "",
    "Feed this command fresh role rows daily. Promote a company only after official ATS/company backtrace proves fresh Remote India 0-4 output.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const stages = [];
  if (RUN_INGESTS) {
    stages.push(runStage("wellfound_export_ingest", ["scripts/ingest-wellfound-remote-export.js"]));
    stages.push(runStage("cutshort_export_ingest", ["scripts/ingest-cutshort-remote-export.js"]));
  }

  if (RUN_WEB_DISCOVERY) {
    stages.push(runStage("web_fresh_remote_discovery", ["scripts/build-tavily-fresh-remote-discovery.js"]));
    stages.push(runStage("web_discovery_handoff", ["scripts/handoff-tavily-discovery-leads.js"]));
    stages.push(runStage("web_platform_leads_ingest", ["scripts/ingest-tavily-platform-leads.js"]));
  }

  if (RUN_RADAR_DISCOVERY) {
    stages.push(
      runStage("radar_role_first_discovery", ["scripts/discover-role-first-junior-leads.js"], {
        ROLE_FIRST_DISCOVERY_COMPANY_LIMIT:
          process.env.MISSION_ROLE_FIRST_INTAKE_DISCOVERY_LIMIT ||
          process.env.ROLE_FIRST_DISCOVERY_COMPANY_LIMIT ||
          "80",
        ROLE_FIRST_DISCOVERY_CONCURRENCY:
          process.env.MISSION_ROLE_FIRST_INTAKE_DISCOVERY_CONCURRENCY ||
          process.env.ROLE_FIRST_DISCOVERY_CONCURRENCY ||
          "4",
      }),
    );
  }

  const report = buildMissionRoleFirstIntakeReport();
  report.stages = stages;
  writeJson(OUTPUT_LEADS, report.backtraceCandidates);

  if (RUN_BACKTRACE && report.backtraceCandidates.length > 0) {
    const stage = runStage(
      "role_first_official_backtrace",
      ["scripts/build-role-first-junior-gold-pipeline.js"],
      {
        ROLE_FIRST_JUNIOR_ROLE_LEADS: OUTPUT_LEADS,
        ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS: "0",
        ROLE_FIRST_JUNIOR_LIMIT: String(BACKTRACE_LIMIT),
        ROLE_FIRST_JUNIOR_REPORT: path.join(REPORTS_DIR, "mission-role-first-gold-pipeline-latest.json"),
        ROLE_FIRST_JUNIOR_REPORT_MD: path.join(REPORTS_DIR, "mission-role-first-gold-pipeline-latest.md"),
        ROLE_FIRST_OFFICIAL_BACKTRACE_JSON: path.join(
          REPORTS_DIR,
          "mission-role-first-official-backtrace-queue-latest.json",
        ),
        ROLE_FIRST_OFFICIAL_BACKTRACE_MD: path.join(
          REPORTS_DIR,
          "mission-role-first-official-backtrace-queue-latest.md",
        ),
      },
    );
    report.stages.push(stage);
    report.backtrace = readJson(path.join(REPORTS_DIR, "mission-role-first-gold-pipeline-latest.json"), {});
    if (!stage.ok) process.exitCode = stage.exitCode || 1;
  }

  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Mission role-first intake complete");
  console.log(`Fresh ready for backtrace: ${report.summary.readyForBacktrace}`);
  console.log(`Date-repair backtrace: ${report.summary.dateRepairBacktrace}`);
  console.log(`Total backtrace candidates: ${report.summary.backtraceCandidates}`);
  console.log(`Unique companies: ${report.summary.uniqueCompanies}`);
  console.log(`Output leads: ${path.relative(process.cwd(), OUTPUT_LEADS)}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMissionRoleFirstIntakeReport,
  classifyMissionLead,
  getAgeDays,
  loadLeadFiles,
  normalizeLead,
};
