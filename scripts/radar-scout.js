require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const { classifyLead } = require("./build-manual-remote-source-discovery");
const {
  buildUserDecisionQueue,
  classifyExperienceLevel,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const {
  companyKey,
  companyNameKey,
  loadRepoAtsCandidates,
  slugify,
} = require("./lib/companySeeds");

const REPORT_DIR = path.join(process.cwd(), "reports", "radar-scout");
const LATEST_PATH = path.join(REPORT_DIR, "latest.json");
const PASSED_PATH = path.join(REPORT_DIR, "passed.json");
const FAILED_PATH = path.join(REPORT_DIR, "failed.json");
const PROMOTION_PATH = path.join(REPORT_DIR, "promotion-candidates.json");
const MD_PATH = path.join(REPORT_DIR, "latest.md");

const TARGET_USER = {
  id: "radar-scout-software-0-4",
  job_role: process.env.RADAR_SCOUT_ROLE || "Software Engineer",
  keywords:
    process.env.RADAR_SCOUT_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: process.env.RADAR_SCOUT_LOCATION || "India / Remote",
  experience_level: process.env.RADAR_SCOUT_EXPERIENCE || "0-4 years",
};

const VERIFY_LIMIT = Number(process.env.RADAR_SCOUT_VERIFY_LIMIT || 25);
const VERIFY_OFFSET = Number(process.env.RADAR_SCOUT_VERIFY_OFFSET || 0);
const APPROVED_LIMIT = Number(process.env.RADAR_SCOUT_APPROVED_LIMIT || 80);
const CONCURRENCY = Number(process.env.RADAR_SCOUT_CONCURRENCY || 4);
const COMPANY_TIMEOUT_MS = Number(process.env.RADAR_SCOUT_COMPANY_TIMEOUT_MS || 30000);
const INCLUDE_REPO_ATS_CANDIDATES = process.env.RADAR_SCOUT_INCLUDE_REPO_ATS !== "0";
const INCLUDE_MANUAL_REMOTE_LEADS = process.env.RADAR_SCOUT_INCLUDE_MANUAL_REMOTE !== "0";
const TARGETS = new Set(
  String(process.env.RADAR_SCOUT_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);
const TARGET_ATS_TYPES = parseAtsTypesFilter(process.env.RADAR_SCOUT_ATS_TYPES || "");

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

const TARGET_ATS_ORDER = [
  "workday",
  "oracle_cloud",
  "keka",
  "smartrecruiters",
  "ashby",
  "lever",
  "greenhouse",
  "kula",
  "workable",
  "recruitee",
  "personio",
  "pyjamahr",
  "rippling",
  "official_jsonld",
  "freshteam",
];

function normalizeAtsType(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
}

function parseAtsTypesFilter(value = "") {
  return new Set(
    String(value || "")
      .split(",")
      .map(normalizeAtsType)
      .filter(Boolean),
  );
}

const PREVIEW_QUEUE_OPTIONS = {
  freshnessWindow: "preview",
  applyTodayLimit: 5,
  goodBackupLimit: 5,
  exploreOlderLimit: 5,
};

const EXACT_SEED_FILES = [
  "global-india-exact-ats-candidates.json",
  "india-exact-ats-candidates-batch-2.json",
  "india-exact-ats-candidates-batch-3.json",
  "junior-producer-direct-ats-candidates.json",
  "official-jsonld-candidates.json",
  "oracle-cloud-exact-ats-candidates.json",
  "remote-india-product-ats-candidates.json",
  "role-first-junior-direct-ats-candidates.json",
  "startup-priority-ats-candidates.json",
  "verified-web-direct-ats-candidates.json",
  "yc-startup-radar-candidates.json",
];
const MANUAL_REMOTE_SOURCE_LEADS_FILE = "manual-remote-source-leads.json";

function uniqueBy(items, keyFor) {
  const seen = new Set();
  const output = [];

  for (const item of items) {
    const key = keyFor(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }

  return output;
}

function asCandidateCompany(company, source = "repo") {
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

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function loadExactSeedCompanies() {
  const seedDir = path.join(process.cwd(), "data", "company-seeds");
  const companies = [];

  for (const fileName of EXACT_SEED_FILES) {
    const fullPath = path.join(seedDir, fileName);
    const rows = readJson(fullPath);
    if (!Array.isArray(rows)) continue;

    for (const row of rows) {
      const atsType =
        row.atsType ||
        (row.careersUrl && Array.isArray(row.officialHosts) ? "official_jsonld" : "");
      const atsSlug =
        row.atsSlug ||
        (atsType === "official_jsonld" ? row.careersUrl || "" : "");
      if (!row?.name || !atsType || !atsSlug) continue;
      companies.push(
        asCandidateCompany(
          {
            name: row.name,
            atsType,
            atsSlug,
            careersUrl: row.careersUrl || "",
            officialHosts: row.officialHosts || [],
            officialJobUrls: row.officialJobUrls || [],
            officialStaticJobs: row.officialStaticJobs || [],
            priority: row.priority || 3,
            discoveryEvidence: row.discoveryEvidence || "",
          },
          fileName,
        ),
      );
    }
  }

  return companies;
}

function loadManualRemoteSourceCompanies() {
  const fullPath = path.join(process.cwd(), "data", "company-seeds", MANUAL_REMOTE_SOURCE_LEADS_FILE);
  const rows = readJson(fullPath);
  if (!Array.isArray(rows)) return [];

  return rows
    .filter((row) => row && !row.disabled)
    .map(classifyLead)
    .filter((lead) => lead.decision === "official_ats_candidate")
    .filter((lead) => lead.officialSource?.isOfficialCandidate)
    .map((lead) =>
      asCandidateCompany(
        {
          name: lead.company,
          atsType: lead.officialSource.atsType,
          atsSlug: lead.officialSource.atsSlug,
          careersUrl: lead.url || "",
          workableJobIds:
            lead.officialSource.atsType === "workable" && lead.officialSource.roleId
              ? [lead.officialSource.roleId]
              : [],
          workableSearchTerms:
            lead.officialSource.atsType === "workable" && lead.title ? [lead.title] : [],
          pyjamaHrJobSlugs:
            lead.officialSource.atsType === "pyjamahr" && lead.officialSource.roleId
              ? [lead.officialSource.roleId]
              : [],
          priority: 1,
          remoteIndiaConfidence:
            lead.remoteEvidence?.status === "remote_india" ? "verified" : "possible",
          registryStatus: "candidate",
          indiaHiring: lead.remoteEvidence?.status === "remote_india" ? "verified" : "unverified",
          remotePolicy:
            lead.remoteEvidence?.status === "remote_india"
              ? "remote_india_verified"
              : "india_only_until_verified",
          discoveryEvidence: [
            lead.title,
            lead.location,
            lead.remoteEvidence?.reason,
            "Manual/API discovery lead. Scout-only until official fetch plus gates pass.",
          ]
            .filter(Boolean)
            .join(" | "),
        },
        MANUAL_REMOTE_SOURCE_LEADS_FILE,
      ),
    );
}

function companyMatchesTargets(company) {
  if (TARGETS.size === 0) return true;
  const keys = [
    company.name,
    companyKey(company),
    companyNameKey(company),
    `${company.atsType}:${company.atsSlug}`,
  ]
    .map((value) => String(value || "").toLowerCase())
    .filter(Boolean);
  return keys.some((key) => TARGETS.has(key));
}

function companyMatchesAtsFilter(company, atsTypes = TARGET_ATS_TYPES) {
  if (!atsTypes || atsTypes.size === 0) return true;
  return atsTypes.has(normalizeAtsType(company.atsType));
}

function hasSupportedAts(company) {
  const atsType = normalizeAtsType(company.atsType);
  return SUPPORTED_ATS_TYPES.has(atsType) && (company.atsSlug || atsType === "official_jsonld");
}

function isBlockedForMvpSource(company) {
  return (
    company.registryStatus === "remove_mvp" ||
    company.registryStatus === "reject" ||
    company.remotePolicy === "reject_for_mvp"
  );
}

function atsRank(atsType = "") {
  const index = TARGET_ATS_ORDER.indexOf(normalizeAtsType(atsType));
  return index === -1 ? TARGET_ATS_ORDER.length : index;
}

function scoutSourceRank(company) {
  if (company.scoutSource === MANUAL_REMOTE_SOURCE_LEADS_FILE) {
    return -1;
  }
  if (
    company.scoutSource === "startup-priority-ats-candidates.json" ||
    company.scoutSource === "yc-startup-radar-candidates.json"
  ) {
    return 3;
  }
  if (EXACT_SEED_FILES.includes(company.scoutSource)) {
    return 0;
  }
  if (company.registryStatus === "watch" && company.indiaHiring === "verified") {
    return 1;
  }
  if (company.registryStatus === "watch") {
    return 2;
  }
  if (company.scoutSource === "repo-company-registry") {
    return 4;
  }
  return 3;
}

function compareVerificationCandidates(left, right) {
  const sourceDiff = scoutSourceRank(left) - scoutSourceRank(right);
  if (sourceDiff !== 0) return sourceDiff;

  const atsDiff = atsRank(left.atsType) - atsRank(right.atsType);
  if (atsDiff !== 0) return atsDiff;

  if ((left.priority || 9) !== (right.priority || 9)) {
    return (left.priority || 9) - (right.priority || 9);
  }

  return left.name.localeCompare(right.name);
}

function selectApprovedCompanies(options = {}) {
  const atsTypes = options.atsTypes || TARGET_ATS_TYPES;
  return PRODUCT_COMPANY_WATCHLIST
    .filter((company) => isApprovedRegistryCompany(company) && hasSupportedAts(company))
    .filter(companyMatchesTargets)
    .filter((company) => companyMatchesAtsFilter(company, atsTypes))
    .slice(0, APPROVED_LIMIT);
}

function selectVerificationCandidates(options = {}) {
  const verifyLimit = Number(options.limit ?? VERIFY_LIMIT);
  const verifyOffset = Number(options.offset ?? VERIFY_OFFSET);
  const atsTypes = options.atsTypes || TARGET_ATS_TYPES;
  const approvedNames = new Set(
    PRODUCT_COMPANY_WATCHLIST
      .filter(isApprovedRegistryCompany)
      .map(companyNameKey),
  );
  const approvedBoards = new Set(
    PRODUCT_COMPANY_WATCHLIST
      .filter(isApprovedRegistryCompany)
      .map(companyKey)
      .filter(Boolean),
  );
  const configuredWatch = PRODUCT_COMPANY_WATCHLIST
    .filter((company) => !isApprovedRegistryCompany(company))
    .filter((company) => !isBlockedForMvpSource(company))
    .filter(hasSupportedAts)
    .map((company) => asCandidateCompany(company, "productCompanyRadar"));
  const repoAtsCandidates = INCLUDE_REPO_ATS_CANDIDATES
    ? loadRepoAtsCandidates()
        .filter(hasSupportedAts)
        .map((company) =>
          asCandidateCompany(company, company.seedSource || "repo-company-registry"),
        )
    : [];
  const manualRemoteCandidates = INCLUDE_MANUAL_REMOTE_LEADS
    ? loadManualRemoteSourceCompanies().filter(hasSupportedAts)
    : [];

  const candidates = uniqueBy(
    [
      ...manualRemoteCandidates,
      ...configuredWatch,
      ...loadExactSeedCompanies(),
      ...repoAtsCandidates,
    ].sort(
      compareVerificationCandidates,
    ),
    (company) => companyKey(company) || slugify(company.name),
  )
    .filter((company) => {
      const nameKey = companyNameKey(company);
      const boardKey = companyKey(company);
      return (
        !isBlockedForMvpSource(company) &&
        !approvedNames.has(nameKey) &&
        !approvedBoards.has(boardKey)
      );
    })
    .filter(companyMatchesTargets)
    .filter((company) => companyMatchesAtsFilter(company, atsTypes))
    .sort(compareVerificationCandidates);

  return candidates.slice(verifyOffset, verifyOffset + verifyLimit);
}

function summarizeJob(job) {
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    posted: job.posted || "",
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    experience: classifyExperienceLevel(job),
    previewScore: preview.score,
    previewTier: preview.tier,
    rejectionReason: getProfileRejectionReason(job, TARGET_USER, { freshnessWindow: "preview" }),
    url: job.url,
  };
}

function summarizeQueue(queue) {
  const pick = (items) =>
    items.map((item) => ({
      title: item.job.title,
      company: item.job.company,
      location: item.job.location,
      posted: item.job.posted || "",
      score: item.score,
      roleMatch: item.roleMatch,
      locationStatus: item.locationStatus,
      url: item.job.url,
    }));
  const visibleQualified =
    (queue.applyToday || []).length +
    (queue.goodBackup || []).length +
    (queue.exploreOlder || []).length +
    (queue.verifiedWeb || []).length;

  return {
    totalQualified: queue.totalQualified || 0,
    visibleQualified,
    applyToday: pick(queue.applyToday || []),
    goodBackup: pick(queue.goodBackup || []),
    exploreOlder: pick(queue.exploreOlder || []),
    verifiedWeb: pick(queue.verifiedWeb || []),
    rejects: queue.rejects || {},
  };
}

function decideInspection(stats) {
  if (stats.previewVisible > 0) return "pass_promotion_candidate_0_4";
  if (stats.previewQualified > 0) return "fail_open_level_without_early_career_proof";
  if (stats.previewActiveStrictIndia > 0) return "fail_no_0_4_profile_match";
  if (stats.strictIndia > 0) return "fail_stale_or_outside_preview_window";
  if (stats.radarJobs > 0) return "fail_no_strict_india_jobs";
  if (stats.directJobs > 0) return "fail_no_relevant_radar_roles";
  return "fail_empty_or_dead_ats";
}

function inspectJobs(company, directJobs) {
  const radarJobs = directJobs.filter(isRadarCandidate);
  const strictIndiaJobs = radarJobs.filter(isStrictIndiaCacheJob);
  const previewActiveStrictIndiaJobs = strictIndiaJobs.filter(isPreviewActiveJob);
  const queue = buildUserDecisionQueue(radarJobs, TARGET_USER, PREVIEW_QUEUE_OPTIONS);
  const profileJobs = previewActiveStrictIndiaJobs
    .filter((job) => !getProfileRejectionReason(job, TARGET_USER, { skipFresh: true }))
    .map(summarizeJob)
    .sort((left, right) => right.previewScore - left.previewScore)
    .slice(0, 8);

  const stats = {
    directJobs: directJobs.length,
    radarJobs: radarJobs.length,
    strictIndia: strictIndiaJobs.length,
    previewActiveStrictIndia: previewActiveStrictIndiaJobs.length,
    previewQualified: queue.totalQualified || 0,
    previewVisible:
      (queue.applyToday || []).length +
      (queue.goodBackup || []).length +
      (queue.exploreOlder || []).length +
      (queue.verifiedWeb || []).length,
  };

  return {
    company: company.name,
    scoutSource: company.scoutSource || "productCompanyRadar",
    registryStatus: company.registryStatus || "candidate",
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    careersUrl: company.careersUrl || "",
    indiaHiring: company.indiaHiring || "unverified",
    remotePolicy: company.remotePolicy || "india_only_until_verified",
    discoveryEvidence: company.discoveryEvidence || "",
    stats,
    decision: decideInspection(stats),
    queue: summarizeQueue(queue),
    sampleQualifiedJobs: profileJobs,
    samplePreviewActiveStrictIndiaJobs: previewActiveStrictIndiaJobs.slice(0, 8).map(summarizeJob),
  };
}

function timedOutInspection(company) {
  return {
    company: company.name,
    scoutSource: company.scoutSource || "productCompanyRadar",
    registryStatus: company.registryStatus || "candidate",
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    careersUrl: company.careersUrl || "",
    indiaHiring: company.indiaHiring || "unverified",
    remotePolicy: company.remotePolicy || "india_only_until_verified",
    stats: {
      directJobs: 0,
      radarJobs: 0,
      strictIndia: 0,
      previewActiveStrictIndia: 0,
      previewQualified: 0,
      previewVisible: 0,
    },
    decision: "fail_inspection_timeout",
    queue: summarizeQueue({}),
    sampleQualifiedJobs: [],
    samplePreviewActiveStrictIndiaJobs: [],
  };
}

async function inspectCompany(company) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company).then((jobs) => inspectJobs(company, jobs)),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(timedOutInspection(company)), COMPANY_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    return {
      ...timedOutInspection(company),
      decision: "fail_inspection_error",
      error: error.message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function inspectCompanies(companies, label) {
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < companies.length) {
      const index = cursor;
      cursor += 1;
      const company = companies[index];
      const result = await inspectCompany(company);
      if (label === "approved" && result.decision === "pass_promotion_candidate_0_4") {
        result.decision = "approved_current_0_4_supply";
      }
      results.push(result);
      console.log(
        `${label} ${index + 1}/${companies.length} ${result.company}: direct=${result.stats.directJobs} strict=${result.stats.strictIndia} preview=${result.stats.previewQualified} ${result.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));
  return results.sort((left, right) => {
    if (right.stats.previewQualified !== left.stats.previewQualified) {
      return right.stats.previewQualified - left.stats.previewQualified;
    }
    if (right.stats.previewActiveStrictIndia !== left.stats.previewActiveStrictIndia) {
      return right.stats.previewActiveStrictIndia - left.stats.previewActiveStrictIndia;
    }
    if (right.stats.strictIndia !== left.stats.strictIndia) {
      return right.stats.strictIndia - left.stats.strictIndia;
    }
    return left.company.localeCompare(right.company);
  });
}

function flattenInspectionJobs(results, kind) {
  const jobs = [];
  for (const result of results) {
    const queues =
      kind === "queue"
        ? [
            ...(result.queue.applyToday || []),
            ...(result.queue.goodBackup || []),
            ...(result.queue.exploreOlder || []),
          ]
        : result.sampleQualifiedJobs || [];
    for (const job of queues) jobs.push(job);
  }
  return jobs;
}

function mergeInspectionQueues(results) {
  const merged = {
    totalQualified: 0,
    applyToday: [],
    goodBackup: [],
    exploreOlder: [],
    verifiedWeb: [],
    rejects: {},
  };

  for (const result of results) {
    const queue = result.queue || {};
    merged.totalQualified += Number(queue.visibleQualified ?? queue.totalQualified ?? 0);
    merged.applyToday.push(...(queue.applyToday || []));
    merged.goodBackup.push(...(queue.goodBackup || []));
    merged.exploreOlder.push(...(queue.exploreOlder || []));
    merged.verifiedWeb.push(...(queue.verifiedWeb || []));

    for (const [reason, count] of Object.entries(queue.rejects || {})) {
      merged.rejects[reason] = (merged.rejects[reason] || 0) + Number(count || 0);
    }
  }

  return merged;
}

function buildMarkdown(report) {
  const lines = [
    "# Radar Scout",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Target Profile",
    "",
    `- Role: ${report.targetUser.job_role}`,
    `- Experience: ${report.targetUser.experience_level}`,
    `- Location: ${report.targetUser.location}`,
    "",
    "## Summary",
    "",
    `- Approved companies measured: ${report.summary.approvedCompaniesMeasured}`,
    `- Verification candidates checked: ${report.summary.verificationCandidatesChecked}`,
    `- Verification offset: ${report.config.verifyOffset}`,
    `- Passed promotion candidates: ${report.summary.passed}`,
    `- Failed candidates: ${report.summary.failed}`,
    `- Current approved preview qualified: ${report.currentApprovedPreview.totalQualified}`,
    `- Potential preview qualified with passed candidates: ${report.potentialPreviewWithPassed.totalQualified}`,
    "",
    "## Passed Candidates",
    "",
  ];

  if (report.passed.length === 0) {
    lines.push("_No promotion candidates passed this run._", "");
  } else {
    for (const row of report.passed.slice(0, 20)) {
      lines.push(
        `- ${row.company}: ${row.atsType}:${row.atsSlug} | visible=${row.stats.previewVisible} | qualified=${row.stats.previewQualified} | strictIndia=${row.stats.strictIndia}`,
      );
      for (const job of row.sampleQualifiedJobs.slice(0, 3)) {
        lines.push(`  - ${job.title} | ${job.location} | ${job.posted} | score=${job.previewScore}`);
      }
    }
    lines.push("");
  }

  lines.push("## Failure Reasons", "");
  for (const [decision, count] of Object.entries(report.summary.failedByDecision)) {
    lines.push(`- ${decision}: ${count}`);
  }

  lines.push(
    "",
    "## Rule",
    "",
    "This command is report-only. It does not edit the ProductCompanyRadar registry, write cache rows, or send Telegram jobs. Promote a company only after reviewing the direct ATS proof in `promotion-candidates.json`.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function writeReports(report) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(LATEST_PATH, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(PASSED_PATH, `${JSON.stringify(report.passed, null, 2)}\n`);
  fs.writeFileSync(FAILED_PATH, `${JSON.stringify(report.failed, null, 2)}\n`);
  fs.writeFileSync(PROMOTION_PATH, `${JSON.stringify(report.promotionCandidates, null, 2)}\n`);
  fs.writeFileSync(MD_PATH, buildMarkdown(report));
}

function summarizeFailures(rows) {
  return rows.reduce((acc, row) => {
    acc[row.decision] = (acc[row.decision] || 0) + 1;
    return acc;
  }, {});
}

async function main() {
  const approvedCompanies = selectApprovedCompanies({ atsTypes: TARGET_ATS_TYPES });
  const verificationCandidates = selectVerificationCandidates({ atsTypes: TARGET_ATS_TYPES });

  console.log("Radar Scout");
  console.log(
    `Target: ${TARGET_USER.job_role} | ${TARGET_USER.experience_level} | ${TARGET_USER.location}`,
  );
  if (TARGET_ATS_TYPES.size) {
    console.log(`ATS filter: ${[...TARGET_ATS_TYPES].join(", ")}`);
  }
  console.log(`Approved measure: ${approvedCompanies.length}`);
  console.log(`Candidate verification: ${verificationCandidates.length}`);

  const [approvedResults, candidateResults] = await Promise.all([
    inspectCompanies(approvedCompanies, "approved"),
    inspectCompanies(verificationCandidates, "candidate"),
  ]);

  const passed = candidateResults.filter((row) => row.decision === "pass_promotion_candidate_0_4");
  const failed = candidateResults.filter((row) => row.decision !== "pass_promotion_candidate_0_4");

  const currentApprovedPreview = mergeInspectionQueues(approvedResults);
  const potentialPreviewWithPassed = mergeInspectionQueues([...approvedResults, ...passed]);

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Scout -> Verify -> Promote -> Measure for the 0-4 India Software Engineer lane. Report-only; no registry edits, cache writes, or Telegram sends.",
    targetUser: TARGET_USER,
    config: {
      verifyLimit: VERIFY_LIMIT,
      verifyOffset: VERIFY_OFFSET,
      includeRepoAtsCandidates: INCLUDE_REPO_ATS_CANDIDATES,
      includeManualRemoteLeads: INCLUDE_MANUAL_REMOTE_LEADS,
      approvedLimit: APPROVED_LIMIT,
      concurrency: CONCURRENCY,
      companyTimeoutMs: COMPANY_TIMEOUT_MS,
      targets: [...TARGETS],
      atsTypes: [...TARGET_ATS_TYPES],
    },
    summary: {
      approvedCompaniesMeasured: approvedCompanies.length,
      verificationCandidatesChecked: verificationCandidates.length,
      passed: passed.length,
      failed: failed.length,
      failedByDecision: summarizeFailures(failed),
    },
    currentApprovedPreview,
    potentialPreviewWithPassed,
    promotionCandidates: passed,
    passed,
    failed,
    approvedResults,
  };

  writeReports(report);

  console.log("\nRadar Scout Summary");
  console.table({
    approvedMeasured: report.summary.approvedCompaniesMeasured,
    candidatesChecked: report.summary.verificationCandidatesChecked,
    passed: report.summary.passed,
    failed: report.summary.failed,
    currentPreviewQualified: report.currentApprovedPreview.totalQualified,
    potentialPreviewQualified: report.potentialPreviewWithPassed.totalQualified,
  });
  console.log(`Report: ${LATEST_PATH}`);
  console.log(`Passed: ${PASSED_PATH}`);
  console.log(`Failed: ${FAILED_PATH}`);
  console.log(`Promotion candidates: ${PROMOTION_PATH}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  companyMatchesAtsFilter,
  compareVerificationCandidates,
  decideInspection,
  isBlockedForMvpSource,
  normalizeAtsType,
  parseAtsTypesFilter,
  selectVerificationCandidates,
  summarizeQueue,
};
