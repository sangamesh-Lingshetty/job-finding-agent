require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  classifyExperienceLevel,
  extractRequiredYears,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isVerifiedLocationEligibleForUser,
  safeText,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const {
  hasHardJuniorProof,
  isRoleFirstJuniorLead,
} = require("./build-role-first-junior-gold-pipeline");
const {
  companyKey,
  companyNameKey,
} = require("./lib/companySeeds");

const REPORT_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const OUTPUT_JSON =
  process.env.ROLE_FIRST_DISCOVERY_REPORT ||
  path.join(REPORT_DIR, "role-first-junior-lead-discovery-latest.json");
const OUTPUT_MD =
  process.env.ROLE_FIRST_DISCOVERY_REPORT_MD ||
  path.join(REPORT_DIR, "role-first-junior-lead-discovery-latest.md");
const ROLE_LEADS_OUTPUT =
  process.env.ROLE_FIRST_JUNIOR_ROLE_LEADS ||
  path.join(SEED_DIR, "role-first-junior-role-leads.json");

function readNumberEnv(primaryName, aliasName, defaultValue) {
  const primaryValue = process.env[primaryName];
  const aliasValue = aliasName ? process.env[aliasName] : undefined;
  const rawValue = primaryValue ?? aliasValue ?? defaultValue;
  const parsed = Number(rawValue);

  return Number.isFinite(parsed) ? parsed : defaultValue;
}

const COMPANY_LIMIT = readNumberEnv(
  "ROLE_FIRST_DISCOVERY_COMPANY_LIMIT",
  "ROLE_FIRST_DISCOVERY_LIMIT",
  20,
);
const COMPANY_OFFSET = readNumberEnv(
  "ROLE_FIRST_DISCOVERY_COMPANY_OFFSET",
  "ROLE_FIRST_DISCOVERY_OFFSET",
  0,
);
const CONCURRENCY = Number(process.env.ROLE_FIRST_DISCOVERY_CONCURRENCY || 3);
const COMPANY_TIMEOUT_MS = Number(process.env.ROLE_FIRST_DISCOVERY_COMPANY_TIMEOUT_MS || 30000);
const MAX_LEADS_PER_COMPANY = Number(process.env.ROLE_FIRST_DISCOVERY_MAX_PER_COMPANY || 3);
const DISCOVERY_SCOPE = String(process.env.ROLE_FIRST_DISCOVERY_SCOPE || "approved")
  .trim()
  .toLowerCase();
const TARGETS = new Set(
  String(process.env.ROLE_FIRST_DISCOVERY_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const TARGET_USER = {
  id: "role-first-discovery-software-0-4",
  job_role: process.env.ROLE_FIRST_DISCOVERY_ROLE || "Software Engineer",
  keywords:
    process.env.ROLE_FIRST_DISCOVERY_KEYWORDS ||
    "software engineer, associate software engineer, software engineer i, sde i, sde 1, backend, frontend, full stack, fullstack, mobile, react native, java, python, javascript, react, node",
  location: process.env.ROLE_FIRST_DISCOVERY_LOCATION || "India / Remote",
  experience_level: process.env.ROLE_FIRST_DISCOVERY_EXPERIENCE || "0-4 years",
};

const SUPPORTED_ATS_TYPES = new Set([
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
const EXACT_SEED_FILES = [
  "global-india-exact-ats-candidates.json",
  "india-exact-ats-candidates-batch-2.json",
  "india-exact-ats-candidates-batch-3.json",
  "junior-producer-direct-ats-candidates.json",
  "oracle-cloud-exact-ats-candidates.json",
  "remote-india-product-ats-candidates.json",
  "role-first-junior-direct-ats-candidates.json",
  "startup-priority-ats-candidates.json",
  "verified-web-direct-ats-candidates.json",
  "yc-startup-radar-candidates.json",
];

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

function hasSupportedAts(company = {}) {
  return SUPPORTED_ATS_TYPES.has(company.atsType) && (company.atsSlug || company.atsType === "official_jsonld");
}

function asSeedCompany(company = {}, source = "seed") {
  return {
    priority: company.priority || 3,
    remoteIndiaConfidence: company.remoteIndiaConfidence || "unverified",
    registryStatus: company.registryStatus || "candidate",
    indiaHiring: company.indiaHiring || "unverified",
    remotePolicy: company.remotePolicy || "india_only_until_verified",
    ...company,
    scoutSource: source,
  };
}

function loadExactSeedCompanies() {
  const rows = [];

  for (const fileName of EXACT_SEED_FILES) {
    const filePath = path.join(SEED_DIR, fileName);
    const parsed = readJson(filePath, []);
    if (!Array.isArray(parsed)) continue;

    for (const row of parsed) {
      if (!row?.name || !row.atsType || !row.atsSlug) continue;
      rows.push(
        asSeedCompany(
          {
            name: row.name,
            atsType: row.atsType,
            atsSlug: row.atsSlug,
            careersUrl: row.careersUrl || "",
            priority: row.priority || 3,
            registryStatus: row.registryStatus || "candidate",
            indiaHiring: row.indiaHiring || "unverified",
            remotePolicy: row.remotePolicy || "india_only_until_verified",
            discoveryEvidence: row.discoveryEvidence || row.proofTitle || "",
          },
          fileName,
        ),
      );
    }
  }

  return rows;
}

function isRejectedRegistryCompany(company = {}) {
  return ["remove_mvp", "reject_for_mvp", "remove", "dead"].includes(
    String(company.registryStatus || "").toLowerCase(),
  );
}

function isCompanyInDiscoveryScope(company = {}, scope = DISCOVERY_SCOPE) {
  if (isRejectedRegistryCompany(company)) return false;
  const normalizedScope = String(scope || "approved").trim().toLowerCase();
  const approved = isApprovedRegistryCompany(company);

  if (normalizedScope === "approved") return approved;
  if (normalizedScope === "watch") return !approved;
  if (["all", "all-radar", "radar", "approved-plus-watch"].includes(normalizedScope)) {
    return true;
  }

  return approved;
}

function companyMatchesTargets(company = {}) {
  if (TARGETS.size === 0) return true;
  const keys = [
    company.name,
    companyNameKey(company),
    companyKey(company),
    `${company.atsType}:${company.atsSlug}`,
  ]
    .map((value) => String(value || "").toLowerCase())
    .filter(Boolean);
  return keys.some((key) => TARGETS.has(key));
}

function selectCompanies() {
  const normalizedScope = String(DISCOVERY_SCOPE || "approved").trim().toLowerCase();
  const radarCompanies = PRODUCT_COMPANY_WATCHLIST
    .filter((company) => isCompanyInDiscoveryScope(company) && hasSupportedAts(company))
    .map((company) => ({ ...company, scoutSource: "productCompanyRadar" }));
  const seedCompanies = normalizedScope.includes("seed") ? loadExactSeedCompanies() : [];
  const selected = [...radarCompanies, ...seedCompanies]
    .filter(hasSupportedAts)
    .filter((company) => !isRejectedRegistryCompany(company))
    .filter(companyMatchesTargets);
  const byKey = new Map();

  for (const company of selected) {
    const key = companyKey(company) || companyNameKey(company);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, company);
  }

  return [...byKey.values()]
    .sort((left, right) => {
      const leftApproved = isApprovedRegistryCompany(left) ? 0 : 1;
      const rightApproved = isApprovedRegistryCompany(right) ? 0 : 1;
      if (leftApproved !== rightApproved) return leftApproved - rightApproved;
      if ((left.priority || 9) !== (right.priority || 9)) {
        return (left.priority || 9) - (right.priority || 9);
      }
      const sourceDiff = String(left.scoutSource || "").localeCompare(String(right.scoutSource || ""));
      if (sourceDiff !== 0) return sourceDiff;
      return String(left.name || "").localeCompare(String(right.name || ""));
    })
    .slice(COMPANY_OFFSET, COMPANY_OFFSET + COMPANY_LIMIT);
}

function leadKey(lead = {}) {
  return String(lead.url || "").toLowerCase() || `${String(lead.company || "").toLowerCase()}:${String(lead.title || "").toLowerCase()}`;
}

function getDiscoveryDecision(job, profileRejection, strictIndia, previewActive, hardJuniorProof) {
  if (strictIndia && previewActive && !profileRejection && hardJuniorProof) {
    return "fresh_junior_gold_lead";
  }
  if (strictIndia && previewActive && hardJuniorProof) {
    return "fresh_junior_wrong_profile_watch";
  }
  if (strictIndia && !previewActive && hardJuniorProof) {
    return "stale_junior_watch";
  }
  if (strictIndia && previewActive && !profileRejection) {
    return "fresh_open_level_watch";
  }
  if (!strictIndia) return "reject_location";
  if (!previewActive) return "reject_stale";
  if (profileRejection) return `reject_${profileRejection}`;
  return "reject_low_signal";
}

function decisionRank(decision = "") {
  const ranks = {
    fresh_junior_gold_lead: 5,
    fresh_junior_wrong_profile_watch: 4,
    fresh_open_level_watch: 3,
    stale_junior_watch: 2,
  };
  return ranks[decision] || 0;
}

function summarizeJobAsLead(company, job) {
  const strictIndia = isVerifiedLocationEligibleForUser(job, TARGET_USER);
  const previewActive = isPreviewActiveJob(job);
  const profileRejection = getProfileRejectionReason(job, TARGET_USER, { skipFresh: true });
  const hardJuniorProof = hasHardJuniorProof(job);
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const requiredYears = extractRequiredYears(job);
  const decision = getDiscoveryDecision(
    job,
    profileRejection,
    strictIndia,
    previewActive,
    hardJuniorProof,
  );

  const reasons = [];
  if (strictIndia) reasons.push(location.status);
  if (previewActive) reasons.push(freshness.bucket);
  if (hardJuniorProof) reasons.push("hard-junior-proof");
  if (!profileRejection) reasons.push("software-0-4-profile-match");
  if (profileRejection) reasons.push(`profile-${profileRejection}`);

  return {
    title: safeText(job.title, 180),
    company: safeText(job.company || company.name, 120),
    location: safeText(job.location, 180),
    posted: safeText(job.posted || job.source_posted_at || "", 80),
    description: safeText(job.description || "", 3000),
    url: safeText(job.url, 500),
    source: "productCompanyRadar-live",
    sourceCompany: {
      name: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      registryStatus: company.registryStatus || "",
      priority: company.priority || 3,
      scoutSource: company.scoutSource || "",
    },
    discoveryDecision: decision,
    score:
      decisionRank(decision) * 100 +
      Math.round(preview.score || 0) +
      Math.max(0, 20 - Math.round(freshness.posted_age_days || 20)),
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    experience: classifyExperienceLevel(job),
    requiredYears,
    previewScore: preview.score,
    previewTier: preview.tier,
    profileRejection,
    hardJuniorProof,
    reasons,
  };
}

function dedupeLeads(leads = []) {
  const byKey = new Map();
  for (const lead of leads) {
    const key = leadKey(lead);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing || (lead.score || 0) > (existing.score || 0)) {
      byKey.set(key, lead);
    }
  }
  return [...byKey.values()].sort((left, right) => {
    if ((right.score || 0) !== (left.score || 0)) return (right.score || 0) - (left.score || 0);
    return String(right.posted || "").localeCompare(String(left.posted || ""));
  });
}

function roleFirstReadyLead(lead = {}) {
  return (
    lead.discoveryDecision === "fresh_junior_gold_lead" &&
    isRoleFirstJuniorLead(lead)
  );
}

function buildRoleLeadOutput(discoveredLeads = []) {
  return dedupeLeads(discoveredLeads)
    .filter(roleFirstReadyLead)
    .map((lead) => ({
      title: lead.title,
      company: lead.company,
      location: lead.location,
      posted: lead.posted,
      description: lead.description,
      url: lead.url,
      source: "productCompanyRadar-live",
      score: lead.score,
      discoveryDecision: lead.discoveryDecision,
      sourceCompany: lead.sourceCompany,
      reasons: lead.reasons,
    }));
}

function mergeRoleLeadOutput(existingLeads = [], newLeads = []) {
  return dedupeLeads([...existingLeads, ...newLeads]).filter(roleFirstReadyLead);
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

async function inspectCompany(company) {
  try {
    const directJobs = await fetchCompanyJobsWithTimeout(company);
    const radarJobs = directJobs.filter(isRadarCandidate);
    const leads = dedupeLeads(radarJobs.map((job) => summarizeJobAsLead(company, job)))
      .filter((lead) => decisionRank(lead.discoveryDecision) > 0)
      .slice(0, MAX_LEADS_PER_COMPANY);

    const decisions = leads.reduce((acc, lead) => {
      acc[lead.discoveryDecision] = (acc[lead.discoveryDecision] || 0) + 1;
      return acc;
    }, {});

    return {
      company: company.name,
      atsType: company.atsType,
    atsSlug: company.atsSlug,
    scoutSource: company.scoutSource || "productCompanyRadar",
    priority: company.priority || 3,
      directJobs: directJobs.length,
      radarJobs: radarJobs.length,
      decisions,
      leads,
    };
  } catch (error) {
    return {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      priority: company.priority || 3,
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

  async function worker(workerId) {
    while (cursor < companies.length) {
      const index = cursor;
      cursor += 1;
      const company = companies[index];
      console.log(`[${index + 1}/${companies.length}] Inspecting ${company.name}`);
      results[index] = await inspectCompany(company);
      onProgress(results.filter(Boolean));
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, CONCURRENCY) }, (_, index) => worker(index + 1)),
  );

  return results.filter(Boolean);
}

function buildReport(results, complete = true) {
  const usefulLeads = dedupeLeads(results.flatMap((result) => result.leads || []));
  const roleFirstReadyLeads = buildRoleLeadOutput(usefulLeads);

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Live ProductCompanyRadar -> exact junior role leads -> existing role-first verification input.",
    targetUser: TARGET_USER,
    complete,
    config: {
      companyLimit: COMPANY_LIMIT,
      companyOffset: COMPANY_OFFSET,
      targets: [...TARGETS],
      discoveryScope: DISCOVERY_SCOPE,
      concurrency: CONCURRENCY,
      companyTimeoutMs: COMPANY_TIMEOUT_MS,
      maxLeadsPerCompany: MAX_LEADS_PER_COMPANY,
      roleLeadsOutput: path.relative(process.cwd(), ROLE_LEADS_OUTPUT),
    },
    summary: buildSummary(results, usefulLeads, roleFirstReadyLeads),
    roleFirstReadyLeads,
    usefulLeads,
    companyResults: results,
  };
}

function writeReport(report) {
  const existingLeads = readJson(ROLE_LEADS_OUTPUT, []);
  const mergedLeads = mergeRoleLeadOutput(
    Array.isArray(existingLeads) ? existingLeads : [],
    report.roleFirstReadyLeads,
  );
  writeJson(ROLE_LEADS_OUTPUT, mergedLeads);
  writeJson(OUTPUT_JSON, report);
  writeMarkdown(report);
}

function writeMarkdown(report) {
  const lines = [
    "# Role-First Junior Lead Discovery",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Mine live ProductCompanyRadar direct ATS companies for exact junior-proof Software Engineer role URLs. These are leads only; role-first verification and radar-scout still decide final product supply.",
    "",
    "## Summary",
    "",
    `- Complete run: ${report.complete ? "yes" : "partial"}`,
    `- Companies inspected: ${report.summary.companiesInspected}`,
    `- Direct jobs read: ${report.summary.directJobs}`,
    `- Radar jobs read: ${report.summary.radarJobs}`,
    `- Useful role leads: ${report.summary.usefulLeads}`,
    `- Fresh junior gold leads written: ${report.summary.roleFirstReadyLeads}`,
    `- Role lead output: ${report.config.roleLeadsOutput}`,
    `- Discovery scope: ${report.config.discoveryScope}`,
    `- Decisions: ${JSON.stringify(report.summary.decisions)}`,
    "",
    "## Fresh Junior Gold Leads",
    "",
  ];

  if (!report.roleFirstReadyLeads.length) {
    lines.push("_No fresh junior gold leads found in this run._", "");
  } else {
    for (const lead of report.roleFirstReadyLeads) {
      lines.push(
        `- ${lead.title} | ${lead.company} | ${lead.location} | ${lead.posted || "unknown"} | ${lead.url}`,
      );
    }
    lines.push("");
  }

  lines.push("## Watch Leads", "");
  const watch = report.usefulLeads
    .filter((lead) => lead.discoveryDecision !== "fresh_junior_gold_lead")
    .slice(0, 15);

  if (!watch.length) {
    lines.push("_No watch leads in this run._", "");
  } else {
    for (const lead of watch) {
      lines.push(
        `- ${lead.discoveryDecision}: ${lead.title} | ${lead.company} | ${lead.location} | ${lead.freshnessLabel}`,
      );
    }
    lines.push("");
  }

  lines.push(
    "## Next Command",
    "",
    "Run `npm run junior:role-first` to re-verify these exact role URLs, then `npm run radar:scout` to measure the preview.",
    "",
  );

  fs.writeFileSync(OUTPUT_MD, `${lines.join("\n")}\n`);
}

function buildSummary(results, usefulLeads, roleFirstReadyLeads) {
  const decisions = usefulLeads.reduce((acc, lead) => {
    acc[lead.discoveryDecision] = (acc[lead.discoveryDecision] || 0) + 1;
    return acc;
  }, {});

  return {
    companiesInspected: results.length,
    directJobs: results.reduce((sum, row) => sum + Number(row.directJobs || 0), 0),
    radarJobs: results.reduce((sum, row) => sum + Number(row.radarJobs || 0), 0),
    usefulLeads: usefulLeads.length,
    roleFirstReadyLeads: roleFirstReadyLeads.length,
    decisions,
  };
}

async function runDiscovery() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.mkdirSync(SEED_DIR, { recursive: true });

  const companies = selectCompanies();
  const results = await inspectCompanies(companies, (partialResults) => {
    writeReport(buildReport(partialResults, false));
  });
  const report = buildReport(results, true);
  writeReport(report);

  console.log("Role-first junior lead discovery complete");
  console.log(`Companies inspected: ${report.summary.companiesInspected}`);
  console.log(`Useful leads: ${report.summary.usefulLeads}`);
  console.log(`Fresh junior gold leads written: ${report.summary.roleFirstReadyLeads}`);
  console.log(`Role leads: ${ROLE_LEADS_OUTPUT}`);
  console.log(`Report: ${OUTPUT_JSON}`);

  return report;
}

if (require.main === module) {
  runDiscovery().catch((error) => {
    console.error(`Role-first junior lead discovery failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildRoleLeadOutput,
  dedupeLeads,
  getDiscoveryDecision,
  isCompanyInDiscoveryScope,
  mergeRoleLeadOutput,
  readNumberEnv,
  roleFirstReadyLead,
  runDiscovery,
  summarizeJobAsLead,
};
