const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const SCOREBOARD_JSON =
  process.env.VISIBLE_WINNER_SCOREBOARD_JSON ||
  path.join(REPORTS_DIR, "role-first-production-scoreboard-latest.json");
const VERIFIED_BACKUP_RESEARCH_JSON =
  process.env.VISIBLE_WINNER_BACKUP_RESEARCH_JSON ||
  path.join(process.cwd(), "data", "verified-junior-backup-research.json");
const OUTPUT_LEADS_JSON =
  process.env.VISIBLE_WINNER_ROLE_LEADS_JSON ||
  path.join(SEED_DIR, "visible-winner-role-first-leads.json");
const OUTPUT_REPORT_JSON =
  process.env.VISIBLE_WINNER_BACKTRACE_REPORT_JSON ||
  path.join(REPORTS_DIR, "visible-winner-backtrace-leads-latest.json");
const OUTPUT_REPORT_MD =
  process.env.VISIBLE_WINNER_BACKTRACE_REPORT_MD ||
  path.join(REPORTS_DIR, "visible-winner-backtrace-leads-latest.md");

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function safeText(value = "", maxLength = 1200) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalize(value = "") {
  return safeText(value, 500)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function leadKey(company = "", title = "", url = "") {
  const cleanUrl = safeText(url, 500).toLowerCase().replace(/[?#].*$/, "");
  if (cleanUrl) return cleanUrl;
  return `${normalize(company)}:${normalize(title)}`;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function getVisibleTargets(scoreboard = {}) {
  return asArray(
    scoreboard.verifiedSource?.visibleBacktraceTargets ||
      scoreboard.verifiedBackup?.visibleBacktraceTargets,
  );
}

function buildResearchIndex(researchRows = []) {
  const index = new Map();

  for (const row of asArray(researchRows)) {
    const keys = [
      leadKey(row.company, row.title, row.url),
      `${normalize(row.company)}:${normalize(row.title)}`,
      normalize(row.company),
    ].filter(Boolean);

    for (const key of keys) {
      if (!index.has(key)) index.set(key, row);
    }
  }

  return index;
}

function findResearchEvidence(target = {}, researchIndex = new Map()) {
  return (
    researchIndex.get(leadKey(target.company, target.title, target.url)) ||
    researchIndex.get(`${normalize(target.company)}:${normalize(target.title)}`) ||
    researchIndex.get(normalize(target.company)) ||
    null
  );
}

function buildLeadFromTarget(target = {}, evidence = null) {
  const description =
    evidence?.description ||
    [
      "Visible verified source winner from the production preview.",
      "Needs official company/ATS backtrace before direct ProductCompanyRadar promotion.",
      target.experience ? `Experience evidence: ${target.experience}.` : "",
      target.workMode ? `Work mode: ${target.workMode}.` : "",
    ]
      .filter(Boolean)
      .join(" ");

  return {
    title: safeText(target.title || evidence?.title, 180),
    company: safeText(target.company || evidence?.company, 120),
    location: safeText(target.location || evidence?.location, 180),
    posted: safeText(target.posted || evidence?.posted, 80),
    description: safeText(description, 1800),
    url: safeText(target.url || evidence?.url, 500),
    source: safeText(target.source || evidence?.source || "VisibleWinnerBacktrace", 120),
    score: Number(target.priorityScore || target.score || evidence?.score || 0),
    previewScore: Number(evidence?.previewScore || target.score || 100),
    freshness: safeText(evidence?.freshness || "", 80),
    freshnessLabel: safeText(evidence?.freshnessLabel || target.posted || "", 80),
    roleFirstSource: "visible-production-backtrace",
    reasons: [
      "visible-preview-winner",
      "verified-source-gate-passed",
      "strict-india-or-remote-india",
      "needs-direct-ats-backtrace",
    ],
  };
}

function buildVisibleWinnerBacktraceLeads(options = {}) {
  const scoreboard = options.scoreboard || readJson(SCOREBOARD_JSON, {});
  const researchRows = options.researchRows || readJson(VERIFIED_BACKUP_RESEARCH_JSON, []);
  const researchIndex = buildResearchIndex(researchRows);
  const targets = getVisibleTargets(scoreboard);
  const byKey = new Map();

  for (const target of targets) {
    if (!target?.company || !target?.title || !target?.url) continue;
    const evidence = findResearchEvidence(target, researchIndex);
    const lead = buildLeadFromTarget(target, evidence);
    const key = leadKey(lead.company, lead.title, lead.url);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, lead);
  }

  const leads = [...byKey.values()].sort((left, right) => {
    if (Number(right.score || 0) !== Number(left.score || 0)) {
      return Number(right.score || 0) - Number(left.score || 0);
    }
    return safeText(right.posted, 80).localeCompare(safeText(left.posted, 80));
  });

  return {
    generatedAt: options.generatedAt || new Date().toISOString(),
    purpose:
      "Target the exact visible verified-backup preview winners for official company/ATS backtrace.",
    activeDeliveryChanged: false,
    outputLeadsPath: path.relative(process.cwd(), OUTPUT_LEADS_JSON),
    summary: {
      visibleTargets: targets.length,
      leadsWritten: leads.length,
      alreadyQueued: targets.filter((target) => target.inOfficialBacktraceQueue).length,
      missingFromOfficialQueue: targets.filter((target) => !target.inOfficialBacktraceQueue).length,
      withResearchEvidence: leads.filter((lead) => /Wellfound verified research|Cutshort/i.test(lead.description)).length,
    },
    leads,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Visible Winner Backtrace Leads",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "This is report-only targeting. It does not promote a source or change delivery.",
    "",
    "## Summary",
    "",
    `- Visible targets: ${report.summary.visibleTargets}`,
    `- Leads written: ${report.summary.leadsWritten}`,
    `- Already in official queue: ${report.summary.alreadyQueued}`,
    `- Missing from official queue: ${report.summary.missingFromOfficialQueue}`,
    `- Leads with research evidence: ${report.summary.withResearchEvidence}`,
    `- Output: ${report.outputLeadsPath}`,
    "",
    "## Leads",
    "",
  ];

  for (const lead of report.leads) {
    lines.push(
      `- ${lead.company} - ${lead.title} - ${lead.location} - ${lead.posted || "date_unknown"} - ${lead.source}`,
    );
  }

  lines.push(
    "",
    "## Next Command",
    "",
    "`npm run junior:visible-backtrace`",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function writeVisibleWinnerBacktraceLeads(options = {}) {
  const report = buildVisibleWinnerBacktraceLeads(options);
  writeJson(OUTPUT_LEADS_JSON, report.leads);
  writeJson(OUTPUT_REPORT_JSON, report);
  fs.writeFileSync(OUTPUT_REPORT_MD, buildMarkdown(report));
  return report;
}

function main() {
  const report = writeVisibleWinnerBacktraceLeads();
  console.log(`Visible targets: ${report.summary.visibleTargets}`);
  console.log(`Leads written: ${report.summary.leadsWritten}`);
  console.log(`Output: ${report.outputLeadsPath}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_REPORT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildLeadFromTarget,
  buildResearchIndex,
  buildVisibleWinnerBacktraceLeads,
  writeVisibleWinnerBacktraceLeads,
};
