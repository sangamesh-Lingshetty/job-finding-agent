const fs = require("node:fs");
const path = require("node:path");

const INPUT_JSON = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "tavily-verified-platform-leads.json",
);
const OUTPUT_JSON = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "tavily-platform-role-leads.json",
);
const REPORT_JSON = path.join(process.cwd(), "reports", "tavily-platform-leads-ingest-latest.json");
const REPORT_MD = path.join(process.cwd(), "reports", "tavily-platform-leads-ingest-latest.md");

const TODAY = process.env.TAVILY_PLATFORM_INGEST_TODAY || new Date().toISOString().slice(0, 10);

const ROLE_PATTERN =
  /\b(software|sde|backend|frontend|front\s*end|full\s*stack|fullstack|developer|engineer|intern|ai|ml|mobile|flutter|python|golang|go)\b/i;
const SENIOR_PATTERN = /\b(senior|sr\.?|staff|principal|lead|manager|director|architect|5\s*years?|6\s*years?|7\s*years?|8\s*years?|10\s*\+)\b/i;

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parsePostedDate(text = "", today = TODAY) {
  const value = safeText(text, 3000).toLowerCase();
  if (/\bposted:\s*(today|just now)|\bposted\s+today\b|\breposted:\s*today\b/.test(value)) {
    return today;
  }
  if (/\bposted:\s*yesterday\b|\bposted\s+yesterday\b|\breposted:\s*yesterday\b/.test(value)) {
    return addDays(today, -1);
  }
  const days = value.match(/\b(?:posted|reposted):?\s*(\d+)\s+days?\s+ago\b/);
  if (days) return addDays(today, -Number(days[1]));
  const weeks = value.match(/\b(?:posted|reposted):?\s*(\d+)\s+weeks?\s+ago\b/);
  if (weeks) return addDays(today, -Number(weeks[1]) * 7);
  const months = value.match(/\b(?:posted|reposted):?\s*(\d+)\s+months?\s+ago\b/);
  if (months) return addDays(today, -Number(months[1]) * 30);
  const years = value.match(/\b(?:posted|reposted):?\s*(\d+)\s+years?\s+ago\b/);
  if (years) return addDays(today, -Number(years[1]) * 365);
  return "";
}

function slugify(value = "") {
  return safeText(value, 160)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseWellfoundTitle(title = "") {
  const text = safeText(title, 300);
  const match = text.match(/^(.+?)\s+at\s+(.+?)(?:\s+[•\u2022]\s+|\s+\|\s+Wellfound|$)/i);
  if (!match) return null;
  return {
    roleTitle: safeText(match[1], 180),
    company: safeText(match[2], 120),
  };
}

function parseCutshortTitle(title = "") {
  const text = safeText(title, 300);
  const match = text.match(/^(.+?)\s+is hiring\s+(.+?)\s+job\b/i);
  if (!match) return null;
  return {
    company: safeText(match[1], 120),
    roleTitle: safeText(match[2], 180),
  };
}

function locationFromLead(lead = {}) {
  const text = [lead.title, lead.notes].map((value) => safeText(value, 3000)).join(" ");
  if (/remote\s*\(\s*india\s*\)|remote\s+india|hires\s+remotely\s+in\s+india/i.test(text)) {
    return "Remote India";
  }
  if (/remote\s+only/i.test(text)) return "Remote India";
  if (/european union or india|eu or india/i.test(text)) return "Remote India / EU";
  if (/remote/i.test(text) && /india/i.test(text)) return "Remote India";
  return "Remote evidence needs review";
}

function normalizedExperienceEvidence(lead = {}) {
  const text = [lead.title, lead.notes].map((value) => safeText(value, 3000)).join(" ");
  const match = text.match(/\b([0-4])\s+years?\s+of\s+exp\b/i);
  if (!match) return "";
  return `${match[1]} years of experience`;
}

function sourceName(lead = {}) {
  if (/cutshort/i.test(lead.source || lead.url || "")) return "CutshortPlatformDiscovery";
  if (/ycombinator|yc/i.test(lead.source || lead.url || "")) return "YCPlatformDiscovery";
  return "WellfoundPlatformDiscovery";
}

function rejectReason(lead = {}, parsed = {}) {
  const text = [lead.title, lead.notes].map((value) => safeText(value, 3000)).join(" ");
  if (!parsed.company || !parsed.roleTitle) return "parse_failed";
  if (!ROLE_PATTERN.test(parsed.roleTitle) && !ROLE_PATTERN.test(text)) return "role_mismatch";
  if (SENIOR_PATTERN.test(parsed.roleTitle) || /\|\s*5\s+years?\s+of\s+exp/i.test(text)) {
    return "senior_lane_not_for_0_4";
  }
  if (!/remote/i.test(text)) return "not_remote";
  return "";
}

function leadToRoleLead(lead = {}) {
  const parsed = /cutshort/i.test(lead.source || lead.url || "")
    ? parseCutshortTitle(lead.title)
    : parseWellfoundTitle(lead.title);
  const reason = rejectReason(lead, parsed || {});
  if (reason) return { rejected: true, reason, lead };

  const posted = parsePostedDate(lead.notes || lead.title || "");
  const location = locationFromLead(lead);
  const company = parsed.company;
  const title = parsed.roleTitle;

  return {
    id: `${sourceName(lead).toLowerCase()}-${slugify(company)}-${slugify(title)}-${posted || "date-unknown"}`,
    title,
    company,
    location,
    salary: "",
    url: safeText(lead.url, 600),
    source: sourceName(lead),
    posted,
    description: [
      `${sourceName(lead)} candidate from saved Tavily report.`,
      "Discovery-only role candidate. Do not show to users unless it separately enters a verified source lane.",
      "Use this to backtrace official company careers/ATS proof before ProductCompanyRadar promotion.",
      normalizedExperienceEvidence(lead)
        ? `Experience evidence: ${normalizedExperienceEvidence(lead)}.`
        : "",
      `Original title: ${safeText(lead.title, 260)}.`,
      lead.notes ? `Evidence: ${safeText(lead.notes, 1200)}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function buildReport() {
  const input = readJson(INPUT_JSON, []);
  const accepted = [];
  const rejected = [];

  for (const lead of Array.isArray(input) ? input : []) {
    const result = leadToRoleLead(lead);
    if (result.rejected) {
      rejected.push({
        title: lead.title,
        url: lead.url,
        reason: result.reason,
      });
    } else {
      accepted.push(result);
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const lead of accepted) {
    const key = `${lead.url}|${lead.company}|${lead.title}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(lead);
  }

  return {
    generatedAt: new Date().toISOString(),
    inputPath: path.relative(process.cwd(), INPUT_JSON),
    outputPath: path.relative(process.cwd(), OUTPUT_JSON),
    userVisible: false,
    summary: {
      rawLeads: Array.isArray(input) ? input.length : 0,
      accepted: deduped.length,
      rejected: rejected.length,
      missingPostedDate: deduped.filter((lead) => !lead.posted).length,
      remoteIndiaLeads: deduped.filter((lead) => /remote/i.test(lead.location) && /india/i.test(lead.location)).length,
    },
    accepted: deduped,
    rejected,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Tavily Platform Leads Ingest",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only bridge. These leads feed official-source backtrace only; they are not user-visible jobs.",
    "",
    "## Summary",
    "",
    `- Raw leads: ${report.summary.rawLeads}`,
    `- Accepted role leads: ${report.summary.accepted}`,
    `- Rejected: ${report.summary.rejected}`,
    `- Missing posted date: ${report.summary.missingPostedDate}`,
    `- Remote India leads: ${report.summary.remoteIndiaLeads}`,
    "",
    "## Accepted",
    "",
  ];

  for (const row of report.accepted) {
    lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.posted || "date_unknown"} - ${row.url}`);
  }

  lines.push("", "## Rejected", "");
  for (const row of report.rejected) {
    lines.push(`- ${row.title} - ${row.reason} - ${row.url}`);
  }

  lines.push(
    "",
    "## Next",
    "",
    "Run `ROLE_FIRST_JUNIOR_ROLE_LEADS=data/company-seeds/tavily-platform-role-leads.json npm.cmd run junior:role-first` to backtrace official sources.",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  writeJson(OUTPUT_JSON, report.accepted);
  writeJson(REPORT_JSON, report);
  fs.writeFileSync(REPORT_MD, buildMarkdown(report));

  console.log("Tavily platform leads ingest");
  console.log(`Raw leads: ${report.summary.rawLeads}`);
  console.log(`Accepted: ${report.summary.accepted}`);
  console.log(`Rejected: ${report.summary.rejected}`);
  console.log(`Output: ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Report: ${path.relative(process.cwd(), REPORT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  leadToRoleLead,
  parsePostedDate,
  parseWellfoundTitle,
  parseCutshortTitle,
};
