const fs = require("node:fs");
const path = require("node:path");

const { getVerifiedBoardBackupRejectionReason } = require("../frontend/lib/jobSources");

const INPUT_TEXT_PATH =
  process.env.CUTSHORT_EXPORT_TEXT_PATH ||
  path.join(process.cwd(), "data", "company-seeds", "cutshort-remote-export.txt");
const VERIFIED_RESEARCH_PATH =
  process.env.CUTSHORT_VERIFIED_RESEARCH_JSON ||
  path.join(process.cwd(), "data", "verified-junior-backup-research.json");
const OUTPUT_LEADS_PATH =
  process.env.CUTSHORT_EXPORT_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "cutshort-verified-role-leads.json");
const REPORT_JSON =
  process.env.CUTSHORT_EXPORT_INGEST_REPORT_JSON ||
  path.join(process.cwd(), "reports", "cutshort-export-ingest-latest.json");
const REPORT_MD =
  process.env.CUTSHORT_EXPORT_INGEST_REPORT_MD ||
  path.join(process.cwd(), "reports", "cutshort-export-ingest-latest.md");

const TODAY = process.env.CUTSHORT_EXPORT_TODAY || new Date().toISOString().slice(0, 10);
const MAX_APPEND = Number(process.env.CUTSHORT_EXPORT_MAX_APPEND || 40);
const MIN_SCORE = Number(process.env.CUTSHORT_EXPORT_MIN_SCORE || 80);

const JUNIOR_USER = {
  id: "cutshort-export-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, backend, frontend, full stack, fullstack, java, python, react, node, next.js, typescript, flutter, mobile, ai engineer, ml engineer, sde 1, associate software engineer, intern",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const ROLE_PATTERN =
  /\b(software|sde|backend|back\s*end|frontend|front\s*end|full\s*stack|fullstack|developer|engineer|intern|flutter|android|ios|mobile|ai|ml|machine\s*learning|devops|sre|qa|sdet)\b/i;
const LOCATION_PATTERN = /\b(remote|india|hybrid|onsite|on-site|work from home|wfh|worldwide|global|asia|apac)\b/i;
const POSTED_PATTERN = /\b(posted|reposted|today|yesterday|\d+\s*(?:h|hour|hours|d|day|days|week|weeks|month|months)\s+ago)\b/i;
const URL_PATTERN = /https?:\/\/(?:www\.)?cutshort\.io\/[^\s)"']+/gi;

const META_LINE_PATTERNS = [
  /^save$/i,
  /^apply$/i,
  /^easy apply$/i,
  /^job$/i,
  /^jobs$/i,
  /^avatar for /i,
  /^company logo$/i,
  /^open to offers$/i,
  /^see all applied jobs$/i,
  /^followed startups$/i,
  /^discover startups$/i,
  /^remote jobs$/i,
  /^posted$/i,
  /^new$/i,
  /^recommended$/i,
  /^actively hiring$/i,
  /^\d+-\d+\s+employees$/i,
];

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8");
}

function readJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parsePostedDate(label = "", today = TODAY) {
  const text = safeText(label, 160).toLowerCase();
  if (!text) return "";
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  if (/\btoday\b/.test(text)) return today;
  if (/\byesterday\b/.test(text)) return addDays(today, -1);

  const hours = text.match(/\b(?:posted\s+)?(\d+)\s*(?:h|hours?)\s+ago\b/);
  if (hours) return today;
  const days = text.match(/\b(?:posted\s+)?(\d+)\s*(?:d|days?)\s+ago\b/);
  if (days) return addDays(today, -Number(days[1]));
  const weeks = text.match(/\b(?:posted\s+)?(\d+)\s*weeks?\s+ago\b/);
  if (weeks) return addDays(today, -Number(weeks[1]) * 7);
  const months = text.match(/\b(?:posted\s+)?(\d+)\s*months?\s+ago\b/);
  if (months) return addDays(today, -Number(months[1]) * 30);
  return "";
}

function slugify(value = "") {
  return safeText(value, 160)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeLocation(value = "") {
  const text = safeText(value, 260);
  if (!text) return "";
  if (/remote/i.test(text) && /india/i.test(text)) return "Remote India";
  if (/remote/i.test(text) && /(worldwide|global|everywhere|asia|apac)/i.test(text)) {
    return "Remote Worldwide";
  }
  if (/work from home|wfh/i.test(text) && /india/i.test(text)) return "Remote India";
  if (/hybrid/i.test(text) && /india/i.test(text)) return text;
  if (/onsite|on-site/i.test(text) && /india/i.test(text)) return text;
  if (/india/i.test(text)) return text;
  return text;
}

function isMetaLine(line = "") {
  const text = safeText(line, 220);
  if (!text) return true;
  if (URL_PATTERN.test(text)) {
    URL_PATTERN.lastIndex = 0;
    return true;
  }
  URL_PATTERN.lastIndex = 0;
  return META_LINE_PATTERNS.some((pattern) => pattern.test(text));
}

function getExplicitValue(lines, label) {
  const pattern = new RegExp(`^${label}\\s*:\\s*(.+)$`, "i");
  const line = lines.find((item) => pattern.test(item));
  return line ? safeText(line.replace(pattern, "$1"), 220) : "";
}

function guessTitleCompany(lines = []) {
  const explicitTitle = getExplicitValue(lines, "title");
  const explicitCompany = getExplicitValue(lines, "company");
  if (explicitTitle && explicitCompany) {
    return { title: explicitTitle, company: explicitCompany };
  }

  const titleIndex = lines.findIndex((line) => ROLE_PATTERN.test(line) && !isMetaLine(line));
  const title = explicitTitle || (titleIndex >= 0 ? safeText(lines[titleIndex], 240) : "");
  let company = explicitCompany;

  if (!company && titleIndex >= 0) {
    for (let index = titleIndex + 1; index < Math.min(lines.length, titleIndex + 6); index += 1) {
      const line = safeText(lines[index], 180);
      if (isMetaLine(line) || ROLE_PATTERN.test(line) || LOCATION_PATTERN.test(line) || POSTED_PATTERN.test(line)) {
        continue;
      }
      company = line;
      break;
    }
  }

  if (!company && titleIndex >= 0) {
    for (let index = titleIndex - 1; index >= Math.max(0, titleIndex - 5); index -= 1) {
      const line = safeText(lines[index], 180);
      if (isMetaLine(line) || ROLE_PATTERN.test(line) || LOCATION_PATTERN.test(line) || POSTED_PATTERN.test(line)) {
        continue;
      }
      company = line;
      break;
    }
  }

  return { title, company };
}

function parseJsonRows(text = "") {
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.jobs)) return parsed.jobs;
    if (Array.isArray(parsed.results)) return parsed.results;
    if (Array.isArray(parsed.data)) return parsed.data;
  } catch (_error) {
    return [];
  }
  return [];
}

function normalizeJsonRow(row = {}, today = TODAY) {
  const url = safeText(row.url || row.publicUrl || row.applyUrl || row.link, 500);
  const title = safeText(row.title || row.headline || row.role, 240);
  const company = safeText(row.company || row.companyName || row.company_name, 180);
  const location = normalizeLocation(row.location || row.locationsText || row.workMode || row.remoteType);
  const posted = parsePostedDate(row.posted || row.postedAt || row.createdAt || row.freshness, today);
  const description = safeText(
    [
      row.description || row.sanitizedComment || row.summary || "",
      row.skills ? `Skills: ${Array.isArray(row.skills) ? row.skills.join(", ") : row.skills}` : "",
      row.experience ? `Experience: ${row.experience}` : "",
      "Cutshort verified manual export. Apply on Cutshort unless official ATS backtrace later proves a company careers source.",
    ]
      .filter(Boolean)
      .join(" "),
    1200,
  );

  return { title, company, location, posted, url, description };
}

function parseTextBlock(block = "", today = TODAY) {
  const lines = block
    .split(/\r?\n/)
    .map((line) => safeText(line, 500))
    .filter(Boolean);
  const url = safeText((block.match(URL_PATTERN) || [])[0] || "", 500);
  URL_PATTERN.lastIndex = 0;
  const { title, company } = guessTitleCompany(lines);
  const locationLine =
    getExplicitValue(lines, "location") ||
    lines.find((line) => LOCATION_PATTERN.test(line) && !POSTED_PATTERN.test(line)) ||
    "";
  const postedLine =
    getExplicitValue(lines, "posted") || lines.find((line) => POSTED_PATTERN.test(line)) || "";
  const description = safeText(
    [
      lines.join(" "),
      "Cutshort verified manual export. Apply on Cutshort unless official ATS backtrace later proves a company careers source.",
    ].join(" "),
    1200,
  );

  return {
    title,
    company,
    location: normalizeLocation(locationLine),
    posted: parsePostedDate(postedLine, today),
    url,
    description,
  };
}

function parseCutshortExportRowsFromText(text = "", today = TODAY) {
  const jsonRows = parseJsonRows(text);
  if (jsonRows.length) {
    return jsonRows.map((row) => normalizeJsonRow(row, today));
  }

  const blocks = text
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);
  const parsedBlocks = blocks.map((block) => parseTextBlock(block, today)).filter((row) => row.url);

  if (parsedBlocks.length) return parsedBlocks;

  const lines = text.split(/\r?\n/);
  const urlIndexes = [];
  lines.forEach((line, index) => {
    if (/https?:\/\/(?:www\.)?cutshort\.io\//i.test(line)) urlIndexes.push(index);
  });

  return urlIndexes.map((index) => {
    const block = lines.slice(Math.max(0, index - 10), Math.min(lines.length, index + 5)).join("\n");
    return parseTextBlock(block, today);
  });
}

function toResearchRow(row = {}) {
  return {
    id: `cutshort-export-${slugify(row.company)}-${slugify(row.title)}-${row.posted}`,
    title: safeText(row.title, 240),
    company: safeText(row.company, 180),
    location: safeText(row.location, 260),
    salary: safeText(row.salary || "", 120),
    url: safeText(row.url, 500),
    source: "CutshortVerifiedIndia",
    posted: row.posted,
    description: safeText(row.description, 1200),
  };
}

function rowKey(row = {}) {
  return [slugify(row.source || "CutshortVerifiedIndia"), slugify(row.company), slugify(row.title), row.posted || ""].join("|");
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Cutshort Remote Export Ingest",
    "",
    `Generated: ${report.generatedAt}`,
    `Input: ${report.inputPath}`,
    "",
    "## Rule",
    "",
    "Cutshort manual rows are allowed only as verified startup source rows after the same freshness, Remote India, junior proof, company-name, and profile-score gates pass. This is not broad Cutshort scraping.",
    "",
    "## Summary",
    "",
    `- Raw candidates parsed: ${report.summary.rawCandidates}`,
    `- Accepted fresh junior remote roles: ${report.summary.accepted}`,
    `- Rejected candidates: ${report.summary.rejected}`,
    `- New rows appended: ${report.summary.appended}`,
    `- Existing duplicates skipped: ${report.summary.duplicates}`,
    "",
    "## Accepted",
    "",
  ];

  for (const row of report.accepted.slice(0, 30)) {
    lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.posted}`);
  }

  lines.push("", "## Rejection Mix", "");
  for (const [reason, count] of Object.entries(report.rejectionMix || {})) {
    lines.push(`- ${reason}: ${count}`);
  }

  lines.push("", "## Next Move", "");
  lines.push("- Backtrace accepted Cutshort companies to official company careers/ATS.");
  lines.push("- Promote to ProductCompanyRadar only after official source proof passes.");

  return `${lines.join("\n")}\n`;
}

function buildCutshortIngestReport({
  text = "",
  existingResearch = [],
  today = TODAY,
  maxAppend = MAX_APPEND,
} = {}) {
  const rawRows = parseCutshortExportRowsFromText(text, today);
  const accepted = [];
  const rejected = [];
  const rejectionMix = {};

  for (const raw of rawRows) {
    const row = toResearchRow(raw);
    const reason = getVerifiedBoardBackupRejectionReason(row, [JUNIOR_USER], {
      minScore: MIN_SCORE,
    });
    if (reason) {
      rejected.push({ ...row, reason });
      rejectionMix[reason] = (rejectionMix[reason] || 0) + 1;
    } else {
      accepted.push(row);
    }
  }

  const seen = new Set(existingResearch.map(rowKey));
  const appendRows = [];
  let duplicates = 0;

  for (const row of accepted) {
    const key = rowKey(row);
    if (!key || seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    appendRows.push(row);
    if (appendRows.length >= maxAppend) break;
  }

  return {
    generatedAt: new Date().toISOString(),
    inputPath: INPUT_TEXT_PATH,
    outputLeadsPath: OUTPUT_LEADS_PATH,
    verifiedResearchPath: VERIFIED_RESEARCH_PATH,
    summary: {
      rawCandidates: rawRows.length,
      accepted: accepted.length,
      rejected: rejected.length,
      appended: appendRows.length,
      duplicates,
      maxAppend,
    },
    rejectionMix,
    accepted,
    appended: appendRows,
    rejected: rejected.slice(0, 80),
  };
}

function writeSkippedReport() {
  const report = {
    generatedAt: new Date().toISOString(),
    inputPath: INPUT_TEXT_PATH,
    outputLeadsPath: OUTPUT_LEADS_PATH,
    verifiedResearchPath: VERIFIED_RESEARCH_PATH,
    skipped: true,
    reason: "input_text_not_found_or_empty",
    summary: {
      rawCandidates: 0,
      accepted: 0,
      rejected: 0,
      appended: 0,
      duplicates: 0,
      maxAppend: MAX_APPEND,
    },
    rejectionMix: {},
    accepted: [],
    appended: [],
    rejected: [],
  };
  writeJson(REPORT_JSON, report);
  fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
  fs.writeFileSync(REPORT_MD, buildMarkdown(report));
  return report;
}

function main() {
  const text = readText(INPUT_TEXT_PATH);
  if (!text.trim()) {
    const report = writeSkippedReport();
    console.log("Cutshort Remote Export Ingest");
    console.log("Skipped: input text not found or empty");
    console.log(`Input: ${report.inputPath}`);
    console.log(`Report: ${REPORT_MD}`);
    return;
  }

  const existing = readJson(VERIFIED_RESEARCH_PATH, []);
  const report = buildCutshortIngestReport({ text, existingResearch: existing });
  const merged = [...existing, ...report.appended];

  writeJson(VERIFIED_RESEARCH_PATH, merged);
  writeJson(OUTPUT_LEADS_PATH, report.accepted);
  writeJson(REPORT_JSON, report);
  fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
  fs.writeFileSync(REPORT_MD, buildMarkdown(report));

  console.log("Cutshort Remote Export Ingest");
  console.log(`Raw candidates: ${report.summary.rawCandidates}`);
  console.log(`Accepted: ${report.summary.accepted}`);
  console.log(`Appended: ${report.summary.appended}`);
  console.log(`Duplicates: ${report.summary.duplicates}`);
  console.log(`Report: ${REPORT_MD}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  parseCutshortExportRowsFromText,
  buildCutshortIngestReport,
  parsePostedDate,
};
