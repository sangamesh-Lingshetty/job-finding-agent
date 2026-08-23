const fs = require("node:fs");
const path = require("node:path");

const INPUT_JSON =
  process.env.TAVILY_DISCOVERY_REPORT_JSON ||
  path.join(process.cwd(), "reports", "web-discovery-fresh-remote-latest.json");
const MANUAL_LEADS_JSON =
  process.env.MANUAL_REMOTE_SOURCE_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "manual-remote-source-leads.json");
const PLATFORM_LEADS_JSON =
  process.env.TAVILY_PLATFORM_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "tavily-verified-platform-leads.json");
const OUTPUT_JSON =
  process.env.TAVILY_HANDOFF_REPORT_JSON ||
  path.join(process.cwd(), "reports", "tavily-discovery-handoff-latest.json");
const OUTPUT_MD =
  process.env.TAVILY_HANDOFF_REPORT_MD ||
  path.join(process.cwd(), "reports", "tavily-discovery-handoff-latest.md");

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function normalizeKey(value = "") {
  return safeText(value, 500)
    .toLowerCase()
    .replace(/[#?].*$/, "")
    .replace(/\/$/, "");
}

function slugToCompanyName(value = "") {
  return safeText(value, 120)
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function looksLikeRoleTitle(value = "") {
  return /^(junior\s+|associate\s+|senior\s+|staff\s+|principal\s+|lead\s+|sr\.?\s+)?(software|full\s*stack|backend|frontend|sde|developer|engineer|ai|ml|data)\b/i.test(
    safeText(value, 160),
  );
}

function extractCompanyFromEvidence(row = {}) {
  const text = [row.content, row.title]
    .map((value) => safeText(value, 1200))
    .join(" ");
  const patterns = [
    /\bAbout\s+([A-Z][A-Za-z0-9&.' -]{2,90}?)(?:\s+\[|\s+##|\s+#|\s+Careers\b|$)/,
    /\bJoin us at\s+([A-Z][A-Za-z0-9&.' -]{2,90}?)(?:\.|\s+Apply\b|$)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return safeText(match[1], 120);
  }

  return "";
}

function parseCompany(row = {}) {
  const title = safeText(row.title, 200);
  const slug = safeText(row.classification?.atsSlug, 120);
  const cleanCompany = (value = "") =>
    safeText(value, 120)
      .replace(/\s+-\s+.*$/, "")
      .replace(/\s+Careers\b.*$/i, "")
      .replace(/\s+\|\s+.*$/, "")
      .trim();
  if (/\|\s*([^|]+)\s*\|?\s*Jobs By Workable/i.test(title)) {
    return cleanCompany(title.match(/\|\s*([^|]+)\s*\|?\s*Jobs By Workable/i)?.[1]);
  }
  if (title.includes("|")) {
    const parts = title
      .split("|")
      .map((part) => cleanCompany(part))
      .filter(Boolean);
    const parsed = /jobs\s+by\s+workable/i.test(parts.at(-1) || "")
      ? parts.at(-2)
      : parts.at(-1);
    if (parsed && !looksLikeRoleTitle(parsed)) return parsed;
  }
  if (/^Job Application for .+ at (.+)$/i.test(title)) {
    return cleanCompany(title.match(/^Job Application for .+ at (.+)$/i)?.[1]);
  }
  if (/\bCareers at\s+(.+)$/i.test(title)) {
    return cleanCompany(title.match(/\bCareers at\s+(.+)$/i)?.[1]);
  }
  if (/\s+-\s+(.+?)\s+Careers\b/i.test(title)) {
    return cleanCompany(title.match(/\s+-\s+(.+?)\s+Careers\b/i)?.[1]);
  }
  if (
    /^(senior\s+staff\s+|staff\s+|sr\.?\s+|senior\s+)?(associate\s+)?(software|full\s*stack|backend|frontend|sde|developer|engineer)\b/i.test(
      title,
    ) &&
    /^.+?\s+-\s+(.+)$/.test(title)
  ) {
    const parsed = cleanCompany(title.match(/^.+?\s+-\s+(.+)$/)?.[1]);
    if (parsed && !looksLikeRoleTitle(parsed)) return parsed;
  }
  if (/^(.+?)\s+-\s+/.test(title)) {
    const parsed = cleanCompany(title.match(/^(.+?)\s+-\s+/)?.[1]);
    if (parsed && !looksLikeRoleTitle(parsed)) return parsed;
  }
  return extractCompanyFromEvidence(row) || slugToCompanyName(slug);
}

function parseLocation(row = {}) {
  const text = [row.title, row.content, row.url].map((value) => safeText(value, 1000)).join(" ");
  if (/\b(remote\s*[-/ ]?\s*india|india\s*[-/ ]?\s*remote|india\s*\(remote\))\b/i.test(text)) {
    return "Remote India";
  }
  if (/\bworldwide|global|anywhere|apac|asia\b/i.test(text) && /\bindia\b/i.test(text)) {
    return "Worldwide / India eligible";
  }
  if (/\bindia\b/i.test(text)) return "India / Remote evidence from Tavily";
  return "Remote evidence from Tavily";
}

function parseLaneHint(row = {}) {
  const text = [row.title, row.content].map((value) => safeText(value, 1000)).join(" ");
  if (/\b(senior|staff|principal|lead|manager|director|sde\s*iii|engineer\s*iii|sr\.?)\b/i.test(text)) {
    return "senior_or_mid_review";
  }
  if (/\b(intern|associate|junior|sde\s*i|engineer\s*i|0-4|0-2|1\+|1-3)\b/i.test(text)) {
    return "junior_or_open_review";
  }
  return "open_level_review";
}

function isSuspiciousCandidate(row = {}) {
  const title = safeText(row.title, 240);
  const slug = safeText(row.classification?.atsSlug, 120);
  if (slug === "ats-test") return "suspicious_test_ats_slug";
  if (/usa?\s+remote|united states|us only/i.test(title)) return "country_scoped_remote";
  return "";
}

function toManualLead(row = {}) {
  const classification = row.classification || {};
  return {
    company: parseCompany(row),
    title: safeText(row.title, 180),
    location: parseLocation(row),
    url: safeText(row.url, 600),
    source: "tavily_web_discovery",
    posted: "",
    notes: safeText(
      [
        `Tavily query: ${row.query || ""}`,
        `Classification: ${classification.type || ""}`,
        `ATS: ${classification.atsType || ""}`,
        `ATS slug: ${classification.atsSlug || ""}`,
        `Lane hint: ${parseLaneHint(row)}`,
        `Snippet: ${row.content || ""}`,
        "Discovery-only. Do not promote until official fetch plus existing NextOffer gates pass.",
      ]
        .filter(Boolean)
        .join(" "),
      1200,
    ),
  };
}

function isPlatformJobLead(row = {}) {
  const type = row.classification?.type || "";
  const url = safeText(row.url, 600);
  if (type === "wellfound") return /wellfound\.com\/jobs\//i.test(url);
  if (type === "cutshort") return /cutshort\.io\/job\//i.test(url);
  return type === "yc";
}

function buildHandoff(report = readJson(INPUT_JSON, {}), existingManual = readJson(MANUAL_LEADS_JSON, [])) {
  const promoteCandidates = Array.isArray(report?.promoteCandidates) ? report.promoteCandidates : [];
  const platformLeads = Array.isArray(report?.verifiedPlatformLeads)
    ? report.verifiedPlatformLeads
    : [];
  const rejected = [];
  const manualRows = [];

  for (const row of promoteCandidates) {
    const reason = isSuspiciousCandidate(row);
    if (reason) {
      rejected.push({ title: row.title, url: row.url, reason });
      continue;
    }
    manualRows.push(toManualLead(row));
  }

  const existingRows = Array.isArray(existingManual) ? existingManual : [];
  const seen = new Set(existingRows.map((row) => normalizeKey(row.url)));
  const replacementByKey = new Map();
  const appended = [];
  const updated = [];

  for (const row of manualRows) {
    const key = normalizeKey(row.url);
    if (!key) continue;
    if (seen.has(key)) {
      replacementByKey.set(key, row);
      updated.push(row);
      continue;
    }
    seen.add(key);
    appended.push(row);
  }

  const mergedManualRows = existingRows.map((row) => {
    const key = normalizeKey(row.url);
    if (!key || !replacementByKey.has(key)) return row;
    return { ...row, ...replacementByKey.get(key) };
  });
  mergedManualRows.push(...appended);

  const platformRows = platformLeads
    .filter(isPlatformJobLead)
    .map((row) => ({
      title: safeText(row.title, 220),
      url: safeText(row.url, 600),
      source: `tavily_${row.classification?.type || "platform"}`,
      query: safeText(row.query, 300),
      notes: safeText(row.content, 1000),
      action: row.classification?.type === "cutshort" ? "review_for_cutshort_ingest" : "review_for_wellfound_or_yc_backtrace",
    }));

  return {
    generatedAt: new Date().toISOString(),
    inputPath: path.relative(process.cwd(), INPUT_JSON),
    manualLeadsPath: path.relative(process.cwd(), MANUAL_LEADS_JSON),
    platformLeadsPath: path.relative(process.cwd(), PLATFORM_LEADS_JSON),
    summary: {
      promoteCandidates: promoteCandidates.length,
      manualResolverRows: manualRows.length,
      appendedManualRows: appended.length,
      updatedManualRows: updated.length,
      duplicateManualRows: Math.max(0, manualRows.length - appended.length),
      rejectedCandidates: rejected.length,
      platformJobLeads: platformRows.length,
    },
    appendedManualRows: appended,
    updatedManualRows: updated,
    mergedManualRows,
    rejectedCandidates: rejected,
    platformJobLeads: platformRows,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Tavily Discovery Handoff",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only handoff. This does not promote sources, write cache, or send Telegram.",
    "",
    "## Summary",
    "",
    `- Promote candidates read: ${report.summary.promoteCandidates}`,
    `- Manual resolver rows prepared: ${report.summary.manualResolverRows}`,
    `- Appended manual rows: ${report.summary.appendedManualRows}`,
    `- Updated manual rows: ${report.summary.updatedManualRows || 0}`,
    `- Duplicate manual rows skipped: ${report.summary.duplicateManualRows}`,
    `- Rejected candidates: ${report.summary.rejectedCandidates}`,
    `- Platform job leads: ${report.summary.platformJobLeads}`,
    "",
    "## Appended Manual Resolver Rows",
    "",
  ];

  if (!report.appendedManualRows.length) {
    lines.push("- None.");
  } else {
    for (const row of report.appendedManualRows) {
      lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.url}`);
    }
  }

  lines.push("", "## Platform Job Leads", "");
  if (!report.platformJobLeads.length) {
    lines.push("- None.");
  } else {
    for (const row of report.platformJobLeads) {
      lines.push(`- ${row.title} - ${row.action} - ${row.url}`);
    }
  }

  lines.push("", "## Rejected", "");
  if (!report.rejectedCandidates.length) {
    lines.push("- None.");
  } else {
    for (const row of report.rejectedCandidates) {
      lines.push(`- ${row.title} - ${row.reason} - ${row.url}`);
    }
  }

  lines.push("", "## Next Move", "");
  lines.push("- Run `npm.cmd run web:remote-source-discovery` to classify appended manual resolver rows.");
  lines.push("- Work official ATS candidates with existing scout/resolver.");
  lines.push("- Review platform job leads for `wellfound:ingest` or `cutshort:ingest`.");

  return `${lines.join("\n")}\n`;
}

function main() {
  const existing = readJson(MANUAL_LEADS_JSON, []);
  const report = buildHandoff(readJson(INPUT_JSON, {}), existing);

  writeJson(MANUAL_LEADS_JSON, report.mergedManualRows || []);
  writeJson(PLATFORM_LEADS_JSON, report.platformJobLeads);
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Tavily Discovery Handoff");
  console.log(`Promote candidates read: ${report.summary.promoteCandidates}`);
  console.log(`Appended manual rows: ${report.summary.appendedManualRows}`);
  console.log(`Updated manual rows: ${report.summary.updatedManualRows || 0}`);
  console.log(`Platform job leads: ${report.summary.platformJobLeads}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildHandoff,
  isSuspiciousCandidate,
  parseCompany,
  toManualLead,
};
