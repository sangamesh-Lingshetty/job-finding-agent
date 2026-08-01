require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  getFreshnessInfo,
  getProfileRejectionReason,
  isStrictIndiaCacheJob,
  isVerifiedJuniorBackupFreshnessEligible,
  scorePreviewOpportunity,
  safeText,
} = require("../frontend/lib/jobEngine");
const {
  fetchAdzunaVerifiedIndia,
  fetchCutshortVerifiedIndia,
  fetchHimalayasVerifiedIndia,
  fetchJobicyVerifiedIndia,
  fetchRemotiveVerifiedIndia,
  fetchVerifiedJuniorResearchJobs,
  getVerifiedBoardBackupRejectionReason,
} = require("../frontend/lib/jobSources");

const REPORT_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const OUTPUT_JSON =
  process.env.BOARD_ROLE_FIRST_REPORT_JSON ||
  path.join(REPORT_DIR, "board-role-first-junior-leads-latest.json");
const OUTPUT_MD =
  process.env.BOARD_ROLE_FIRST_REPORT_MD ||
  path.join(REPORT_DIR, "board-role-first-junior-leads-latest.md");
const ROLE_LEADS_OUTPUT =
  process.env.ROLE_FIRST_JUNIOR_ROLE_LEADS ||
  path.join(SEED_DIR, "role-first-junior-role-leads.json");

const TARGET_USER = {
  id: "board-role-first-software-0-4",
  job_role: process.env.BOARD_ROLE_FIRST_ROLE || "Software Engineer",
  keywords:
    process.env.BOARD_ROLE_FIRST_KEYWORDS ||
    "software engineer, associate software engineer, software engineer i, sde i, sde 1, backend, frontend, full stack, fullstack, react, node, javascript, typescript, python",
  location: process.env.BOARD_ROLE_FIRST_LOCATION || "India / Remote",
  experience_level: process.env.BOARD_ROLE_FIRST_EXPERIENCE || "0-4 years",
};

const DEFAULT_QUERIES = [
  "associate software engineer",
  "software engineer i",
  "software development engineer i",
  "sde 1",
  "sde-1",
  "junior software engineer",
  "junior backend engineer",
  "junior frontend engineer",
  "junior full stack engineer",
  "graduate software engineer",
  "new grad software engineer",
  "entry level software engineer",
  "software engineering intern",
  "software developer intern",
  "backend engineer",
  "frontend engineer",
  "full stack engineer",
];

const SOURCE_FETCHERS = {
  wellfound_research: () => fetchVerifiedJuniorResearchJobs([TARGET_USER]),
  cutshort: () => fetchCutshortVerifiedIndia([TARGET_USER]),
  jobicy: (queries) => fetchJobicyVerifiedIndia(queries, [TARGET_USER]),
  adzuna: (queries) => fetchAdzunaVerifiedIndia(queries, [TARGET_USER]),
  himalayas: (queries) => fetchHimalayasVerifiedIndia(queries, [TARGET_USER]),
  remotive: (queries) => fetchRemotiveVerifiedIndia(queries, [TARGET_USER]),
};

function uniqueTerms(items = []) {
  const seen = new Set();
  const output = [];
  for (const item of items) {
    const value = safeText(item, 120).toLowerCase();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    output.push(item);
  }
  return output;
}

function readJson(filePath, fallback = null) {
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

function getRequestedSources() {
  const raw = process.env.BOARD_ROLE_FIRST_SOURCES || "wellfound_research,cutshort,jobicy,adzuna,himalayas,remotive";
  const selected = raw
    .split(",")
    .map((source) => source.trim().toLowerCase())
    .filter(Boolean);

  if (!selected.length || selected.includes("all")) return Object.keys(SOURCE_FETCHERS);
  return selected.filter((source) => SOURCE_FETCHERS[source]);
}

function getQueries() {
  const raw = process.env.BOARD_ROLE_FIRST_QUERIES || "";
  return uniqueTerms([
    ...DEFAULT_QUERIES,
    ...raw
      .split(",")
      .map((query) => query.trim())
      .filter(Boolean),
  ]);
}

function normalizeJobKey(job = {}) {
  const url = safeText(job.url, 500).toLowerCase();
  if (url) return url.replace(/[?#].*$/, "");
  return `${safeText(job.company, 120).toLowerCase()}:${safeText(job.title, 180).toLowerCase()}`;
}

function hasRoleFirstSignal(job = {}) {
  const rejection = getVerifiedBoardBackupRejectionReason(job, [TARGET_USER]);
  if (rejection) return false;
  if (getProfileRejectionReason(job, TARGET_USER, { skipFresh: true })) return false;
  if (!isStrictIndiaCacheJob(job)) return false;
  if (!isVerifiedJuniorBackupFreshnessEligible(job)) return false;
  return true;
}

function boardLeadScore(job = {}) {
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const freshness = getFreshnessInfo(job);
  const ageDays = Number(freshness.posted_age_days);
  let score = Math.round(preview.score || 0);

  if (Number.isFinite(ageDays)) {
    if (ageDays <= 1) score += 35;
    else if (ageDays <= 3) score += 25;
    else if (ageDays <= 7) score += 15;
    else score += 5;
  }

  if (/wellfound/i.test(job.source || "")) score += 10;
  if (/cutshort/i.test(job.source || "")) score += 8;
  if (/intern|associate|sde\s*-?\s*(?:i|1)|software\s+engineer\s*(?:i|1)|junior/i.test(job.title || "")) {
    score += 25;
  }
  if (/remote\s+india|india\s+remote/i.test(`${job.location} ${job.description}`)) score += 15;
  if (/direct|ats|greenhouse|lever|ashby|keka|workday|freshteam|wellfound verified/i.test(job.description || "")) {
    score += 5;
  }

  return score;
}

function summarizeForRoleFirst(job = {}) {
  const freshness = getFreshnessInfo(job);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const rejection = getVerifiedBoardBackupRejectionReason(job, [TARGET_USER]);

  return {
    title: safeText(job.title, 180),
    company: safeText(job.company, 120),
    location: safeText(job.location, 180),
    posted: safeText(job.posted || job.first_seen || "", 80),
    description: safeText(job.description || "", 1800),
    url: safeText(job.url, 500),
    source: safeText(job.source || "BoardRoleFirst", 120),
    score: boardLeadScore(job),
    previewScore: preview.score,
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    roleFirstSource: "verified-board-role-first",
    rejection,
    reasons: [
      "verified-board-junior-gate",
      "strict-india-or-remote-india",
      "fresh-7-day-backup-window",
      "needs-direct-ats-backtrace",
    ],
  };
}

function dedupeLeads(leads = []) {
  const byKey = new Map();
  for (const lead of leads) {
    const key = normalizeJobKey(lead);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing || Number(lead.score || 0) > Number(existing.score || 0)) {
      byKey.set(key, lead);
    }
  }
  return [...byKey.values()].sort((left, right) => {
    if (Number(right.score || 0) !== Number(left.score || 0)) {
      return Number(right.score || 0) - Number(left.score || 0);
    }
    return safeText(right.posted, 80).localeCompare(safeText(left.posted, 80));
  });
}

function normalizeExistingLead(raw = {}) {
  if (!raw?.title || !raw?.url) return null;
  return {
    title: safeText(raw.title, 180),
    company: safeText(raw.company, 120),
    location: safeText(raw.location, 180),
    posted: safeText(raw.posted || "", 80),
    description: safeText(raw.description || "", 1800),
    url: safeText(raw.url, 500),
    source: safeText(raw.source || "existing-role-first", 120),
    score: Number(raw.score || 0),
    previewScore: Number(raw.previewScore || 0),
    freshness: safeText(raw.freshness || "", 60),
    freshnessLabel: safeText(raw.freshnessLabel || "", 80),
    roleFirstSource: safeText(raw.roleFirstSource || raw.source || "existing", 120),
    reasons: Array.isArray(raw.reasons) ? raw.reasons : [],
  };
}

function mergeWithExisting(newLeads = []) {
  const replace = process.env.BOARD_ROLE_FIRST_REPLACE === "1";
  if (replace) return dedupeLeads(newLeads);

  const existing = readJson(ROLE_LEADS_OUTPUT, []);
  const existingRows = Array.isArray(existing) ? existing : existing?.leads || [];
  const normalizedExisting = Array.isArray(existingRows)
    ? existingRows.map(normalizeExistingLead).filter(Boolean)
    : [];

  return dedupeLeads([...newLeads, ...normalizedExisting]);
}

async function fetchSource(source, queries) {
  const startedAt = Date.now();
  try {
    const jobs = await SOURCE_FETCHERS[source](queries);
    return {
      source,
      ok: true,
      elapsedMs: Date.now() - startedAt,
      error: "",
      rawJobs: Array.isArray(jobs) ? jobs : [],
    };
  } catch (error) {
    return {
      source,
      ok: false,
      elapsedMs: Date.now() - startedAt,
      error: error.message,
      rawJobs: [],
    };
  }
}

function analyzeSource(result = {}) {
  const rawJobs = Array.isArray(result.rawJobs) ? result.rawJobs : [];
  const accepted = [];
  const rejects = {};

  for (const job of rawJobs) {
    const reason = getVerifiedBoardBackupRejectionReason(job, [TARGET_USER]) || "";
    if (reason || !hasRoleFirstSignal(job)) {
      const key = reason || "role_first_gate";
      rejects[key] = (rejects[key] || 0) + 1;
      continue;
    }
    accepted.push(summarizeForRoleFirst(job));
  }

  return {
    source: result.source,
    ok: result.ok,
    elapsedMs: result.elapsedMs,
    error: result.error,
    counts: {
      raw: rawJobs.length,
      accepted: accepted.length,
    },
    rejects,
    accepted: dedupeLeads(accepted),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Board Role-First Junior Leads",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only discovery. These leads still require direct ATS backtrace through `npm run junior:role-first` before ProductCompanyRadar promotion.",
    "",
    "## Summary",
    "",
    `- Sources requested: ${report.config.sources.join(", ")}`,
    `- Queries used: ${report.config.queries.length}`,
    `- Raw jobs fetched: ${report.summary.rawJobs}`,
    `- Accepted role-first leads: ${report.summary.acceptedLeads}`,
    `- Role lead file total after merge: ${report.summary.roleLeadFileTotal}`,
    `- Role lead output: ${path.relative(process.cwd(), ROLE_LEADS_OUTPUT)}`,
    "",
    "## Source Counts",
    "",
    "| Source | OK | Raw | Accepted | Error |",
    "| --- | --- | ---: | ---: | --- |",
    ...report.sources.map(
      (source) =>
        `| ${source.source} | ${source.ok ? "yes" : "no"} | ${source.counts.raw} | ${source.counts.accepted} | ${source.error || ""} |`,
    ),
    "",
    "## Top Leads",
    "",
  ];

  if (!report.newLeads.length) {
    lines.push("_No new role-first leads passed the verified board gate._", "");
  } else {
    for (const lead of report.newLeads.slice(0, 20)) {
      lines.push(
        `- ${lead.title} - ${lead.company} - ${lead.location} - ${lead.freshnessLabel || lead.posted || "unknown"} - score ${lead.score} - ${lead.source} - ${lead.url}`,
      );
    }
    lines.push("");
  }

  lines.push("## Next Command", "");
  lines.push("Run `npm run junior:role-first`, then `npm run radar:scout` for any generated direct ATS candidates.", "");

  return `${lines.join("\n")}\n`;
}

function writeReports(report, mergedLeads) {
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  writeJson(ROLE_LEADS_OUTPUT, mergedLeads);
}

async function main() {
  const queries = getQueries();
  const sources = getRequestedSources();
  const sourceReports = [];

  for (const source of sources) {
    console.log(`Discovering ${source}...`);
    const result = await fetchSource(source, queries);
    const analyzed = analyzeSource(result);
    sourceReports.push(analyzed);
    console.log(
      `${source}: raw=${analyzed.counts.raw} accepted=${analyzed.counts.accepted} ok=${analyzed.ok}`,
    );
  }

  const newLeads = dedupeLeads(sourceReports.flatMap((source) => source.accepted));
  const mergedLeads = mergeWithExisting(newLeads);
  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Find current junior India software role leads from verified board sources for direct ATS backtrace.",
    activeDeliveryChanged: false,
    targetUser: TARGET_USER,
    config: {
      sources,
      queries,
      roleLeadsOutput: path.relative(process.cwd(), ROLE_LEADS_OUTPUT),
      mergeMode: process.env.BOARD_ROLE_FIRST_REPLACE === "1" ? "replace" : "merge",
    },
    summary: {
      rawJobs: sourceReports.reduce((sum, source) => sum + source.counts.raw, 0),
      acceptedLeads: newLeads.length,
      roleLeadFileTotal: mergedLeads.length,
    },
    sources: sourceReports.map((source) => ({
      source: source.source,
      ok: source.ok,
      elapsedMs: source.elapsedMs,
      error: source.error,
      counts: source.counts,
      rejects: source.rejects,
      accepted: source.accepted.slice(0, 25),
    })),
    newLeads,
    mergedLeads: mergedLeads.slice(0, 80),
  };

  writeReports(report, mergedLeads);
  console.table(
    sourceReports.map((source) => ({
      source: source.source,
      ok: source.ok,
      raw: source.counts.raw,
      accepted: source.counts.accepted,
      error: source.error,
    })),
  );
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(`Wrote ${path.relative(process.cwd(), ROLE_LEADS_OUTPUT)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  analyzeSource,
  boardLeadScore,
  dedupeLeads,
  getQueries,
  hasRoleFirstSignal,
  summarizeForRoleFirst,
};
