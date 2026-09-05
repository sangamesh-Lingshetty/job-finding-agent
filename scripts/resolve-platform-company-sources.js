require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  classifySearchResult,
  collectTavilyResults,
} = require("./build-tavily-fresh-remote-discovery");
const { detectOfficialSource } = require("./build-manual-remote-source-discovery");
const {
  canonicalUrl,
  readJson,
  safeText,
  writeJson,
} = require("./lib/supplyMemory");
const { slugify } = require("./lib/companySeeds");

const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const REPORTS_DIR = path.join(process.cwd(), "reports");

const DEFAULT_INPUTS = [
  path.join(DATA_DIR, "wellfound-startup-source-leads.json"),
  path.join(REPORTS_DIR, "wellfound-startup-source-discovery-latest.json"),
  path.join(REPORTS_DIR, "role-first-official-backtrace-queue-latest.json"),
  path.join(REPORTS_DIR, "mission-role-first-official-backtrace-queue-latest.json"),
  path.join(REPORTS_DIR, "cutshort-role-first-official-backtrace-queue-latest.json"),
];

const OUTPUT_SEEDS =
  process.env.PLATFORM_SOURCE_RESOLVE_SEEDS_JSON ||
  path.join(DATA_DIR, "platform-official-source-candidates.json");
const OUTPUT_JSON =
  process.env.PLATFORM_SOURCE_RESOLVE_REPORT_JSON ||
  path.join(REPORTS_DIR, "platform-source-resolver-latest.json");
const OUTPUT_MD =
  process.env.PLATFORM_SOURCE_RESOLVE_REPORT_MD ||
  path.join(REPORTS_DIR, "platform-source-resolver-latest.md");

const LIMIT = Math.max(0, Number(process.env.PLATFORM_SOURCE_RESOLVE_LIMIT || 10));
const OFFSET = Math.max(0, Number(process.env.PLATFORM_SOURCE_RESOLVE_OFFSET || 0));
const MAX_RESULTS = Math.max(1, Number(process.env.PLATFORM_SOURCE_RESOLVE_MAX_RESULTS || 5));
const WRITE_SEEDS = !["0", "false", "no", "off"].includes(
  String(process.env.PLATFORM_SOURCE_RESOLVE_WRITE_SEEDS || "1").trim().toLowerCase(),
);

function inputPathsFromEnv() {
  const raw = safeText(process.env.PLATFORM_SOURCE_RESOLVE_INPUTS || "", 4000);
  if (!raw) return DEFAULT_INPUTS;
  return raw
    .split(/;;|\r?\n/)
    .map((value) => safeText(value, 1000))
    .filter(Boolean)
    .map((value) => path.resolve(process.cwd(), value));
}

const SUPPORTED_DIRECT_TYPES = new Set([
  "ashby",
  "freshteam",
  "greenhouse",
  "keka",
  "kula",
  "lever",
  "official_jsonld",
  "oracle_cloud",
  "personio",
  "pyjamahr",
  "recruitee",
  "rippling",
  "smartrecruiters",
  "workable",
  "workday",
]);

function normalizeLead(row = {}, sourcePath = "") {
  const company = safeText(row.company || row.name || row.companyName, 180);
  if (!company) return null;

  return {
    company,
    title: safeText(row.title || `${company} software engineering careers`, 260),
    location: safeText(row.location || "Remote India / Global India possible", 220),
    url: safeText(row.url || row.roleUrl || row.careersUrl || "", 1000),
    source: safeText(row.source || row.sourceType || path.basename(sourcePath), 180),
    posted: safeText(row.posted || row.date || "", 80),
    notes: safeText(row.notes || row.reason || row.discoveryEvidence || "", 1800),
    priorityScore: Number(row.priorityScore || row.score || 0),
  };
}

function extractRows(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  return [
    ...(Array.isArray(data.nextCareersResolutions) ? data.nextCareersResolutions : []),
    ...(Array.isArray(data.queue) ? data.queue : []),
    ...(Array.isArray(data.rows) ? data.rows : []),
    ...(Array.isArray(data.candidates) ? data.candidates : []),
    ...(Array.isArray(data.discovery?.nextCareersResolutions)
      ? data.discovery.nextCareersResolutions
      : []),
  ];
}

function loadPlatformLeads(inputPaths = inputPathsFromEnv()) {
  const leads = [];
  const seen = new Set();

  for (const inputPath of inputPaths) {
    const rows = extractRows(readJson(inputPath, []));
    for (const row of rows) {
      const lead = normalizeLead(row, inputPath);
      if (!lead) continue;
      const key = slugify(`${lead.company}|${lead.url || lead.title}`);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      leads.push(lead);
    }
  }

  return leads.sort((left, right) => {
    const scoreDiff = Number(right.priorityScore || 0) - Number(left.priorityScore || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const remoteDiff = Number(/remote\s*india/i.test(right.location)) - Number(/remote\s*india/i.test(left.location));
    if (remoteDiff !== 0) return remoteDiff;
    return left.company.localeCompare(right.company);
  });
}

function quoted(value = "") {
  return `"${String(value || "").replace(/"/g, "").trim()}"`;
}

function domainFromLead(lead = {}) {
  if (lead.domain) return safeText(lead.domain, 220).toLowerCase();
  try {
    return new URL(lead.url || "").hostname.replace(/^www\./i, "").toLowerCase();
  } catch (_error) {
    return "";
  }
}

function buildCompanyQuery(lead = {}) {
  const company = quoted(lead.company);
  const domain = domainFromLead(lead);
  const roleHint = /\b(intern|associate|junior|software|backend|frontend|full stack|developer|sde|engineer)\b/i.test(
    lead.title || "",
  )
    ? quoted(lead.title.replace(/\s+remote.*$/i, "").slice(0, 80))
    : '"Software Engineer"';

  return [
    company,
    domain ? quoted(domain) : "",
    "(careers OR jobs OR hiring)",
    roleHint,
    '("Remote India" OR "India Remote" OR "India" OR "worldwide remote")',
    "(Ashby OR Lever OR Greenhouse OR Workable OR Workday OR Keka OR Freshteam OR PyjamaHR)",
  ]
    .filter(Boolean)
    .join(" ");
}

function resultCompanyEvidence(result = {}, lead = {}) {
  const company = lead.company || "";
  const text = `${result.title || ""} ${result.url || ""} ${result.content || ""}`.toLowerCase();
  const textSlug = slugify(text);
  const companySlug = slugify(company);
  if (!companySlug) return false;
  if (textSlug.includes(companySlug)) return true;

  const domain = domainFromLead(lead);
  const domainRoot = slugify(domain.split(".")[0] || "");
  if (domainRoot && textSlug.includes(domainRoot)) return true;
  if (domain) return false;

  const genericTokens = new Set([
    "ai",
    "app",
    "apps",
    "data",
    "digital",
    "global",
    "group",
    "labs",
    "solutions",
    "studio",
    "systems",
    "tech",
    "technologies",
    "lead",
    "school",
  ]);
  const tokens = companySlug
    .split("-")
    .filter((token) => token.length >= 4 && !genericTokens.has(token));
  if (!tokens.length) return false;
  return tokens.some((token) => textSlug.split("-").includes(token));
}

function classifyResolvedResult(result = {}, lead = {}) {
  const classification = classifySearchResult(result);
  const official = detectOfficialSource(result.url || "");
  const atsType = official.atsType || classification.atsType || "";
  const atsSlug = official.atsSlug || classification.atsSlug || "";
  const supported = official.isOfficialCandidate && SUPPORTED_DIRECT_TYPES.has(atsType);
  const companyEvidence = resultCompanyEvidence(result, lead);

  return {
    ...result,
    classification,
    official,
    supported,
    companyEvidence,
    accept: Boolean(supported && atsSlug && companyEvidence),
    rejectReason: !official.isOfficialCandidate
      ? official.reason || classification.rejectReason || "not_official_source"
      : !SUPPORTED_DIRECT_TYPES.has(atsType)
        ? "unsupported_official_source"
        : !atsSlug
          ? "missing_ats_slug"
          : !companyEvidence
            ? "company_name_not_evident"
            : "",
  };
}

function seedIdentity(seed = {}) {
  return [
    safeText(seed.atsType, 80).toLowerCase(),
    safeText(seed.atsSlug || seed.careersUrl, 1000).toLowerCase(),
  ].join(":");
}

function toSeedCandidate(row = {}, lead = {}) {
  const url = canonicalUrl(row.url || "");
  return {
    name: lead.company,
    priority: /remote\s*india/i.test(`${lead.location} ${row.title} ${row.content}`) ? 2 : 3,
    atsType: row.official.atsType,
    atsSlug: row.official.atsSlug,
    careersUrl: url,
    remoteIndiaConfidence: /remote\s*india|india\s*remote|hires remotely in india/i.test(
      `${lead.location} ${row.title} ${row.content}`,
    )
      ? "high"
      : "medium",
    registryStatus: "candidate",
    indiaHiring: /india/i.test(`${lead.location} ${row.title} ${row.content}`) ? "possible" : "unverified",
    remotePolicy: "india_only_until_verified",
    source: "platform_company_source_resolver",
    sourcePlatform: lead.source,
    sourcePlatformUrl: lead.url,
    discoveryEvidence:
      `Resolved platform company lead from ${lead.source}. Official ${row.official.atsType}:${row.official.atsSlug} found via Tavily query. ` +
      `Do not promote until official fetch produces fresh India 0-4 jobs. Result: ${safeText(row.title, 180)} ${url}`,
  };
}

function mergeSeedCandidates(existing = [], incoming = []) {
  const output = [];
  const seen = new Set();
  for (const seed of [...existing, ...incoming]) {
    const identity = seedIdentity(seed);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    output.push(seed);
  }
  return output;
}

async function resolvePlatformSources({
  leads = loadPlatformLeads(),
  search,
  limit = LIMIT,
  offset = OFFSET,
  maxResults = MAX_RESULTS,
} = {}) {
  const selected = leads.slice(offset, limit ? offset + limit : undefined);
  const resolved = [];
  const rejected = [];
  const errors = [];
  const queries = [];

  for (const lead of selected) {
    const query = buildCompanyQuery(lead);
    queries.push(query);
    const { results, errors: searchErrors } = await collectTavilyResults([query], {
      search,
      maxResults,
    });
    for (const error of searchErrors) {
      errors.push({ ...error, company: lead.company });
    }

    const classified = results.map((result) => classifyResolvedResult(result, lead));
    const accepted = classified.filter((row) => row.accept);
    if (!accepted.length) {
      rejected.push({
        company: lead.company,
        query,
        reason: classified[0]?.rejectReason || searchErrors[0]?.error || "no_results",
        sampleUrl: classified[0]?.url || "",
      });
      continue;
    }

    for (const row of accepted) {
      resolved.push({
        lead,
        query,
        row,
        seed: toSeedCandidate(row, lead),
      });
    }
  }

  const seedCandidates = mergeSeedCandidates([], resolved.map((item) => item.seed));
  return {
    generatedAt: new Date().toISOString(),
    activeDeliveryChanged: false,
    rule: "Platform leads are discovery fuel only. This resolver writes only supported official ATS/direct candidates; job_cache and Telegram are untouched.",
    config: {
      limit,
      offset,
      maxResults,
      writeSeeds: WRITE_SEEDS,
    },
    summary: {
      platformLeadsLoaded: leads.length,
      platformLeadsSearched: selected.length,
      queriesRun: queries.length,
      officialResolvedRows: resolved.length,
      uniqueSeedCandidates: seedCandidates.length,
      rejectedCompanies: rejected.length,
      errors: errors.length,
    },
    seedCandidates,
    resolved: resolved.map((item) => ({
      company: item.lead.company,
      source: item.lead.source,
      platformUrl: item.lead.url,
      query: item.query,
      title: item.row.title,
      url: item.row.url,
      atsType: item.seed.atsType,
      atsSlug: item.seed.atsSlug,
      remoteIndiaConfidence: item.seed.remoteIndiaConfidence,
    })),
    rejected,
    errors,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Platform Company Source Resolver",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Platform leads loaded: ${report.summary?.platformLeadsLoaded || 0}`,
    `- Platform leads searched: ${report.summary?.platformLeadsSearched || 0}`,
    `- Queries run: ${report.summary?.queriesRun || 0}`,
    `- Official resolved rows: ${report.summary?.officialResolvedRows || 0}`,
    `- Unique seed candidates: ${report.summary?.uniqueSeedCandidates || 0}`,
    `- Rejected companies: ${report.summary?.rejectedCompanies || 0}`,
    `- Errors: ${report.summary?.errors || 0}`,
    `- Seeds written: ${report.config?.writeSeeds ? "yes" : "no"}`,
    "",
    "## Seed Candidates",
    "",
  ];

  if (!report.seedCandidates?.length) {
    lines.push("_None. These companies still need official careers/ATS resolution._");
  } else {
    for (const seed of report.seedCandidates) {
      lines.push(`- [${seed.atsType}] ${seed.name} - ${seed.remoteIndiaConfidence} - ${seed.careersUrl}`);
    }
  }

  lines.push("", "## Rejected / Still Pending", "");
  if (!report.rejected?.length) {
    lines.push("_None._");
  } else {
    for (const row of report.rejected.slice(0, 30)) {
      lines.push(`- ${row.company} - ${row.reason}${row.sampleUrl ? ` - ${row.sampleUrl}` : ""}`);
    }
  }

  lines.push(
    "",
    "## Next Step",
    "",
    "Run `npm.cmd run supply:memory:ingest` and `npm.cmd run supply:500`; then let the diff crawler verify whether any new official candidates produce fresh India 0-4 jobs.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  if (!process.env.TAVILY_API_KEY) {
    const report = {
      generatedAt: new Date().toISOString(),
      activeDeliveryChanged: false,
      rule: "Skipped: TAVILY_API_KEY is required to resolve platform company sources.",
      config: { limit: LIMIT, offset: OFFSET, maxResults: MAX_RESULTS, writeSeeds: WRITE_SEEDS },
      summary: {
        platformLeadsLoaded: loadPlatformLeads().length,
        platformLeadsSearched: 0,
        queriesRun: 0,
        officialResolvedRows: 0,
        uniqueSeedCandidates: 0,
        rejectedCompanies: 0,
        errors: 1,
      },
      seedCandidates: [],
      resolved: [],
      rejected: [],
      errors: [{ error: "missing_tavily_api_key" }],
    };
    writeJson(OUTPUT_JSON, report);
    fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
    console.log("Platform source resolver skipped: missing TAVILY_API_KEY");
    console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
    return;
  }

  const report = await resolvePlatformSources();

  if (WRITE_SEEDS && report.seedCandidates.length) {
    const existing = readJson(OUTPUT_SEEDS, []);
    const merged = mergeSeedCandidates(Array.isArray(existing) ? existing : [], report.seedCandidates);
    writeJson(OUTPUT_SEEDS, merged);
    report.summary.seedFileRowsBefore = Array.isArray(existing) ? existing.length : 0;
    report.summary.seedFileRowsAfter = merged.length;
  }

  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Platform Company Source Resolver");
  console.log(`Platform leads searched: ${report.summary.platformLeadsSearched}`);
  console.log(`Official resolved rows: ${report.summary.officialResolvedRows}`);
  console.log(`Unique seed candidates: ${report.summary.uniqueSeedCandidates}`);
  console.log(`Seed file: ${path.relative(process.cwd(), OUTPUT_SEEDS)}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  buildCompanyQuery,
  buildMarkdown,
  classifyResolvedResult,
  loadPlatformLeads,
  mergeSeedCandidates,
  resolvePlatformSources,
  toSeedCandidate,
};
