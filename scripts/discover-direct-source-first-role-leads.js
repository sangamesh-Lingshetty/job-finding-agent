require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const { safeText } = require("../frontend/lib/jobEngine");
const {
  buildExpansionReport,
  hasSupportedAts,
  normalizeAtsType,
} = require("./build-verified-company-expansion-report");
const {
  buildRoleLeadOutput,
  dedupeLeads,
  summarizeJobAsLead,
} = require("./discover-role-first-junior-leads");

const REPORT_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const OUTPUT_JSON =
  process.env.DIRECT_SOURCE_FIRST_REPORT ||
  path.join(REPORT_DIR, "direct-source-first-role-leads-latest.json");
const OUTPUT_MD =
  process.env.DIRECT_SOURCE_FIRST_REPORT_MD ||
  path.join(REPORT_DIR, "direct-source-first-role-leads-latest.md");
const ROLE_LEADS_OUTPUT =
  process.env.DIRECT_SOURCE_FIRST_ROLE_LEADS ||
  path.join(SEED_DIR, "direct-source-first-role-leads.json");

const DEFAULT_ATS_ORDER = [
  "greenhouse",
  "lever",
  "ashby",
  "kula",
  "keka",
  "rippling",
  "workable",
  "smartrecruiters",
  "official_jsonld",
  "oracle_cloud",
  "workday",
  "freshteam",
  "personio",
  "recruitee",
];

const USEFUL_DECISIONS = new Set([
  "fresh_junior_gold_lead",
  "fresh_junior_wrong_profile_watch",
  "fresh_open_level_watch",
  "stale_junior_watch",
]);
const REMOTE_FIRST_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "global_india_eligible",
  "no_restriction_remote",
]);
const REMOTE_STRICT_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "global_india_eligible",
]);
const REMOTE_FIRST_POLICIES = new Set([
  "india_or_global_ok",
  "global_remote_ok",
  "remote_india_ok",
]);
const REMOTE_FIRST_CONFIDENCE = new Set(["high", "medium"]);
const REMOTE_FIRST_TEXT_PATTERNS = [
  /\bremote\s*-\s*india\b/i,
  /\bremote india\b/i,
  /\bindia\s*remote\b/i,
  /\bremote[,/ ]+india\b/i,
  /\bindia[,/ ]+remote\b/i,
  /\bglobal remote\b/i,
  /\bremote global\b/i,
  /\bremote worldwide\b/i,
  /\bworldwide remote\b/i,
  /\bwork from anywhere\b/i,
  /\banywhere in the world\b/i,
  /\bfully remote\b/i,
];

function readNumberEnv(name, defaultValue) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function listFromEnv(name, fallback = []) {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

const DISCOVERY_SCOPE = String(process.env.DIRECT_SOURCE_FIRST_SCOPE || "queue")
  .trim()
  .toLowerCase();
const COMPANY_LIMIT = readNumberEnv("DIRECT_SOURCE_FIRST_LIMIT", 25);
const COMPANY_OFFSET = readNumberEnv("DIRECT_SOURCE_FIRST_OFFSET", 0);
const CONCURRENCY = readNumberEnv("DIRECT_SOURCE_FIRST_CONCURRENCY", 3);
const COMPANY_TIMEOUT_MS = readNumberEnv("DIRECT_SOURCE_FIRST_COMPANY_TIMEOUT_MS", 30000);
const RUN_TIMEOUT_MS = readNumberEnv("DIRECT_SOURCE_FIRST_RUN_TIMEOUT_MS", 120000);
const MAX_LEADS_PER_COMPANY = readNumberEnv("DIRECT_SOURCE_FIRST_MAX_PER_COMPANY", 4);
const ATS_TYPES = listFromEnv("DIRECT_SOURCE_FIRST_ATS_TYPES", DEFAULT_ATS_ORDER).map(
  normalizeAtsType,
);
const REMOTE_FOCUS = String(process.env.DIRECT_SOURCE_FIRST_REMOTE_FOCUS || "remote_first")
  .trim()
  .toLowerCase();
const TARGETS = new Set(
  listFromEnv("DIRECT_SOURCE_FIRST_TARGETS", []).map((value) => value.toLowerCase()),
);
const ALLOW_EMPTY_ROLE_LEADS = process.env.ALLOW_EMPTY_ROLE_LEADS === "1";

function ensureDirs() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.mkdirSync(SEED_DIR, { recursive: true });
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function companyKey(company = {}) {
  const atsType = normalizeAtsType(company.atsType);
  const atsSlug = String(company.atsSlug || "").trim().toLowerCase();
  if (atsType && atsSlug) return `${atsType}:${atsSlug}`;
  return String(company.name || company.company || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeCompany(row = {}, sourceBucket = "unknown") {
  return {
    name: safeText(row.name || row.company, 140),
    atsType: normalizeAtsType(row.atsType),
    atsSlug: safeText(row.atsSlug, 500),
    careersUrl: safeText(row.careersUrl, 500),
    priority: Number(row.priority || 3),
    registryStatus: row.registryStatus || "candidate",
    indiaHiring: row.indiaHiring || "unverified",
    remotePolicy: row.remotePolicy || "india_only_until_verified",
    remoteIndiaConfidence: row.remoteIndiaConfidence || "unverified",
    source: row.source || sourceBucket,
    sourceKind: row.sourceKind || sourceBucket,
    sourceAction: row.sourceAction || "",
    discoveryEvidence: row.discoveryEvidence || row.reason || "",
    sourceBucket,
    producerScore: Number(row.producerScore || 0),
    juniorJobs: Number(row.juniorJobs || 0),
    freshJobs: Number(row.freshJobs || 0),
    sampleJobs: Array.isArray(row.sampleJobs) ? row.sampleJobs.slice(0, 3) : [],
  };
}

function hasRemoteFirstText(value = "") {
  return REMOTE_FIRST_TEXT_PATTERNS.some((pattern) => pattern.test(String(value || "")));
}

function companyRemoteEvidenceText(company = {}) {
  return [
    company.name,
    company.careersUrl,
    company.discoveryEvidence,
    company.reason,
    company.sourceAction,
    company.remotePolicy,
    company.remoteIndiaConfidence,
    ...(Array.isArray(company.sampleJobs)
      ? company.sampleJobs.map((job) =>
          [
            job.title,
            job.location,
            job.url,
            job.description,
            job.freshness,
            job.posted,
          ].join(" "),
        )
      : []),
  ].join(" ");
}

function companyHasRemoteFirstEvidence(company = {}, remoteFocus = REMOTE_FOCUS) {
  if (remoteFocus === "any" || remoteFocus === "none") return true;

  const remotePolicy = String(company.remotePolicy || "").toLowerCase();
  const remoteConfidence = String(company.remoteIndiaConfidence || "").toLowerCase();
  const text = companyRemoteEvidenceText(company);

  if (REMOTE_FIRST_POLICIES.has(remotePolicy)) return true;
  if (remoteFocus === "remote_first" && REMOTE_FIRST_CONFIDENCE.has(remoteConfidence)) {
    return true;
  }
  return hasRemoteFirstText(text);
}

function isRemoteFirstLead(lead = {}, remoteFocus = REMOTE_FOCUS) {
  if (remoteFocus === "any" || remoteFocus === "none") return true;
  if (remoteFocus === "remote_strict") {
    return REMOTE_STRICT_LOCATION_STATUSES.has(lead.locationStatus);
  }
  return REMOTE_FIRST_LOCATION_STATUSES.has(lead.locationStatus);
}

function scopeRows(expansionReport = {}, scope = DISCOVERY_SCOPE) {
  const queues = expansionReport.queues || {};
  const queueRows = [
    ...(queues.readyForManualPromotionReview || []).map((row) =>
      normalizeCompany(row, "promotion_review_queue"),
    ),
    ...(queues.needsNetworkVerification || []).map((row) =>
      normalizeCompany(row, "network_verification_queue"),
    ),
  ];
  const approvedRows = (expansionReport.approved?.companies || []).map((row) =>
    normalizeCompany(row, "approved_live_registry"),
  );

  if (scope === "approved") return approvedRows;
  if (scope === "approved_plus_queue" || scope === "all") {
    return [...queueRows, ...approvedRows];
  }
  return queueRows;
}

function sourceBucketRank(sourceBucket = "") {
  const ranks = {
    promotion_review_queue: 0,
    network_verification_queue: 1,
    approved_live_registry: 2,
  };
  return ranks[sourceBucket] ?? 9;
}

function atsRank(atsType = "", atsOrder = ATS_TYPES) {
  const index = atsOrder.indexOf(normalizeAtsType(atsType));
  return index === -1 ? atsOrder.length : index;
}

function targetMatches(company = {}, targets = TARGETS) {
  if (!targets.size) return true;
  const keys = [
    company.name,
    companyKey(company),
    `${normalizeAtsType(company.atsType)}:${String(company.atsSlug || "").toLowerCase()}`,
  ]
    .map((value) => String(value || "").toLowerCase())
    .filter(Boolean);
  return keys.some((key) => targets.has(key));
}

function selectDirectSourceFirstCompanies(expansionReport = {}, options = {}) {
  const scope = options.scope || DISCOVERY_SCOPE;
  const atsTypes = (options.atsTypes || ATS_TYPES).map(normalizeAtsType);
  const atsSet = new Set(atsTypes);
  const targets = options.targets ? new Set(options.targets.map((value) => value.toLowerCase())) : TARGETS;
  const remoteFocus = options.remoteFocus || REMOTE_FOCUS;
  const offset = Number.isFinite(options.offset) ? options.offset : COMPANY_OFFSET;
  const limit = Number.isFinite(options.limit) ? options.limit : COMPANY_LIMIT;
  const seen = new Set();

  return scopeRows(expansionReport, scope)
    .filter((company) => company.name)
    .filter(hasSupportedAts)
    .filter((company) => atsSet.has(normalizeAtsType(company.atsType)))
    .filter((company) => companyHasRemoteFirstEvidence(company, remoteFocus))
    .filter((company) => targetMatches(company, targets))
    .sort((left, right) => {
      const sourceDiff = sourceBucketRank(left.sourceBucket) - sourceBucketRank(right.sourceBucket);
      if (sourceDiff !== 0) return sourceDiff;

      const atsDiff = atsRank(left.atsType, atsTypes) - atsRank(right.atsType, atsTypes);
      if (atsDiff !== 0) return atsDiff;

      if (Number(right.producerScore || 0) !== Number(left.producerScore || 0)) {
        return Number(right.producerScore || 0) - Number(left.producerScore || 0);
      }

      if (Number(right.juniorJobs || 0) !== Number(left.juniorJobs || 0)) {
        return Number(right.juniorJobs || 0) - Number(left.juniorJobs || 0);
      }

      if (Number(left.priority || 9) !== Number(right.priority || 9)) {
        return Number(left.priority || 9) - Number(right.priority || 9);
      }

      return String(left.name || "").localeCompare(String(right.name || ""));
    })
    .filter((company) => {
      const key = companyKey(company);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(offset, offset + limit);
}

async function fetchCompanyJobsWithTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company),
      new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(`company_fetch_timeout_${COMPANY_TIMEOUT_MS}ms`)),
          COMPANY_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function summarizeDirectSourceJob(company, job) {
  return {
    ...summarizeJobAsLead(company, job),
    source: "direct-source-first",
    sourceCompany: {
      name: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      registryStatus: company.registryStatus || "",
      priority: company.priority || 3,
      scoutSource: company.source || "",
      sourceBucket: company.sourceBucket || "",
    },
  };
}

async function inspectCompany(company) {
  try {
    const directJobs = await fetchCompanyJobsWithTimeout(company);
    const radarJobs = directJobs.filter(isRadarCandidate);
    const leads = dedupeLeads(radarJobs.map((job) => summarizeDirectSourceJob(company, job)))
      .filter((lead) => USEFUL_DECISIONS.has(lead.discoveryDecision))
      .filter((lead) => isRemoteFirstLead(lead))
      .slice(0, MAX_LEADS_PER_COMPANY);

    return {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      sourceBucket: company.sourceBucket,
      priority: company.priority,
      directJobs: directJobs.length,
      radarJobs: radarJobs.length,
      decisions: countBy(leads, (lead) => lead.discoveryDecision),
      leads,
    };
  } catch (error) {
    return {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      sourceBucket: company.sourceBucket,
      priority: company.priority,
      directJobs: 0,
      radarJobs: 0,
      decisions: { reject_fetch_error: 1 },
      leads: [],
      error: error.message,
    };
  }
}

async function inspectCompanies(companies, onProgress = () => {}) {
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < companies.length) {
      const index = cursor;
      cursor += 1;
      const company = companies[index];
      console.log(
        `[${index + 1}/${companies.length}] Inspecting ${company.name} (${company.atsType})`,
      );
      results[index] = await inspectCompany(company);
      onProgress(results.filter(Boolean));
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, CONCURRENCY) }, () => worker()),
  );

  return results.filter(Boolean);
}

function buildSummary(results = [], usefulLeads = [], roleFirstReadyLeads = []) {
  return {
    companiesSelected: results.length,
    directJobs: results.reduce((sum, row) => sum + Number(row.directJobs || 0), 0),
    radarJobs: results.reduce((sum, row) => sum + Number(row.radarJobs || 0), 0),
    usefulLeads: usefulLeads.length,
    roleFirstReadyLeads: roleFirstReadyLeads.length,
    byAts: countBy(results, (row) => row.atsType),
    bySourceBucket: countBy(results, (row) => row.sourceBucket),
    decisions: countBy(usefulLeads, (lead) => lead.discoveryDecision),
    fetchErrors: results.filter((row) => row.error).length,
  };
}

function buildReport(results = [], selectedCompanies = [], options = {}) {
  const remoteFocus = options.remoteFocus || REMOTE_FOCUS;
  const usefulLeads = dedupeLeads(results.flatMap((result) => result.leads || []))
    .filter((lead) => isRemoteFirstLead(lead, remoteFocus));
  const roleFirstReadyLeads = buildRoleLeadOutput(usefulLeads);

  return {
    generatedAt: options.generatedAt || new Date().toISOString(),
    purpose:
      "Direct-source-first discovery: inspect official ATS/company sources before board backtrace, then pass exact jobs into the existing role-first gates.",
    activeProductPathChanged: false,
    complete: options.complete !== false,
    timedOut: Boolean(options.timedOut),
    rule:
      "Report-only. Do not promote or deliver anything from this lane until the existing role-first, radar, and daily quality gates pass.",
    config: {
      scope: options.scope || DISCOVERY_SCOPE,
      companyLimit: options.companyLimit ?? COMPANY_LIMIT,
      companyOffset: options.companyOffset ?? COMPANY_OFFSET,
      concurrency: options.concurrency ?? CONCURRENCY,
      companyTimeoutMs: options.companyTimeoutMs ?? COMPANY_TIMEOUT_MS,
      runTimeoutMs: options.runTimeoutMs ?? RUN_TIMEOUT_MS,
      maxLeadsPerCompany: options.maxLeadsPerCompany ?? MAX_LEADS_PER_COMPANY,
      atsTypes: options.atsTypes || ATS_TYPES,
      remoteFocus,
      remoteLocationStatuses: [...REMOTE_FIRST_LOCATION_STATUSES],
      roleLeadsOutput: path.relative(process.cwd(), ROLE_LEADS_OUTPUT),
    },
    summary: buildSummary(results, usefulLeads, roleFirstReadyLeads),
    selectedCompanies,
    roleFirstReadyLeads,
    usefulLeads,
    companyResults: results,
    nextCommands: [
      "npm run junior:direct-source-first",
      `ROLE_FIRST_JUNIOR_ROLE_LEADS=${path.relative(process.cwd(), ROLE_LEADS_OUTPUT)} ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS=0 npm run junior:role-first`,
      "npm run radar:scout",
      "DAILY_QUALITY_CONCURRENCY=4 DAILY_QUALITY_COMPANY_TIMEOUT_MS=30000 DAILY_QUALITY_SLOW_ATS_COMPANY_TIMEOUT_MS=45000 DAILY_QUALITY_CHILD_FETCH_TIMEOUT_MS=16000 npm run quality:daily",
      "npm run production:scoreboard",
    ],
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Direct-Source-First Role Lead Discovery",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Active product path changed: ${report.activeProductPathChanged ? "yes" : "no"}`,
    `- Complete run: ${report.complete ? "yes" : "no"}`,
    `- Timed out: ${report.timedOut ? "yes" : "no"}`,
    `- Scope: ${report.config.scope}`,
    `- Remote focus: ${report.config.remoteFocus}`,
    `- Remote lead statuses: ${report.config.remoteLocationStatuses.join(", ")}`,
    `- Companies selected: ${report.summary.companiesSelected}`,
    `- Direct jobs read: ${report.summary.directJobs}`,
    `- Radar jobs read: ${report.summary.radarJobs}`,
    `- Useful official-source leads: ${report.summary.usefulLeads}`,
    `- Fresh junior role-first leads written: ${report.summary.roleFirstReadyLeads}`,
    `- Fetch errors: ${report.summary.fetchErrors}`,
    `- Role lead output: ${report.config.roleLeadsOutput}`,
    `- Decisions: ${JSON.stringify(report.summary.decisions)}`,
    "",
    "## ATS Mix",
    "",
  ];

  for (const [atsType, count] of Object.entries(report.summary.byAts || {})) {
    lines.push(`- ${atsType}: ${count}`);
  }
  if (!Object.keys(report.summary.byAts || {}).length) {
    lines.push("_No ATS sources selected._");
  }

  lines.push("", "## Fresh Junior Role-First Leads", "");
  if (!report.roleFirstReadyLeads.length) {
    lines.push("_No fresh junior official-source leads found in this run._", "");
  } else {
    for (const lead of report.roleFirstReadyLeads.slice(0, 20)) {
      lines.push(
        `- ${lead.company} - ${lead.title} - ${lead.location} - ${lead.posted || "date_unknown"} - ${lead.url}`,
      );
    }
    lines.push("");
  }

  lines.push("## Watch Leads", "");
  const watch = report.usefulLeads
    .filter((lead) => lead.discoveryDecision !== "fresh_junior_gold_lead")
    .slice(0, 20);
  if (!watch.length) {
    lines.push("_No watch leads._", "");
  } else {
    for (const lead of watch) {
      lines.push(
        `- ${lead.discoveryDecision}: ${lead.company} - ${lead.title} - ${lead.location} - ${lead.freshnessLabel}`,
      );
    }
    lines.push("");
  }

  lines.push("## Selected Sources", "");
  for (const company of report.selectedCompanies.slice(0, 30)) {
    lines.push(
      `- ${company.name} - ${company.atsType} - ${company.sourceBucket || "unknown"} - priority=${company.priority || 3}`,
    );
  }
  if (!report.selectedCompanies.length) {
    lines.push("_No companies selected._");
  }

  lines.push("", "## Next Commands", "");
  for (const command of report.nextCommands || []) {
    lines.push(`- \`${command}\``);
  }
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  ensureDirs();
  if (shouldWriteRoleLeads(report.roleFirstReadyLeads || [])) {
    writeJson(ROLE_LEADS_OUTPUT, report.roleFirstReadyLeads || []);
  }
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function shouldWriteRoleLeads(roleFirstReadyLeads = [], options = {}) {
  const allowEmpty = options.allowEmpty ?? ALLOW_EMPTY_ROLE_LEADS;
  return Boolean(allowEmpty) || roleFirstReadyLeads.length > 0;
}

async function runDiscovery() {
  ensureDirs();
  const expansionReport = buildExpansionReport();
  const selectedCompanies = selectDirectSourceFirstCompanies(expansionReport);
  let latestResults = [];
  const hardStop = setTimeout(() => {
    const partialReport = buildReport(latestResults, selectedCompanies, {
      complete: false,
      timedOut: true,
    });
    writeReport(partialReport);
    console.error(
      `Direct-source-first role discovery stopped after ${RUN_TIMEOUT_MS}ms; partial report written.`,
    );
    process.exit(124);
  }, RUN_TIMEOUT_MS);

  const results = await inspectCompanies(selectedCompanies, (partialResults) => {
    latestResults = partialResults;
    writeReport(buildReport(partialResults, selectedCompanies, { complete: false }));
  });
  clearTimeout(hardStop);
  const report = buildReport(results, selectedCompanies, { complete: true });
  writeReport(report);

  console.log("Direct-source-first role discovery complete");
  console.log(`Companies selected: ${report.summary.companiesSelected}`);
  console.log(`Direct jobs read: ${report.summary.directJobs}`);
  console.log(`Useful leads: ${report.summary.usefulLeads}`);
  console.log(`Fresh junior leads written: ${report.summary.roleFirstReadyLeads}`);
  console.log(`Role leads: ${ROLE_LEADS_OUTPUT}`);
  console.log(`Report: ${OUTPUT_MD}`);

  return report;
}

if (require.main === module) {
  runDiscovery().catch((error) => {
    console.error(`Direct-source-first role discovery failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildMarkdown,
  buildReport,
  buildSummary,
  companyKey,
  companyHasRemoteFirstEvidence,
  inspectCompany,
  isRemoteFirstLead,
  normalizeCompany,
  scopeRows,
  selectDirectSourceFirstCompanies,
  shouldWriteRoleLeads,
  targetMatches,
};
