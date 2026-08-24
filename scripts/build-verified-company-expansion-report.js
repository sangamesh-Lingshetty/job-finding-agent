const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyNameKey,
  loadRepoAtsCandidates,
  slugify,
} = require("./lib/companySeeds");
const {
  DEFAULT_MEMORY_PATH,
  computeSurfaceProducerScore,
  getSurfaceTier,
  loadMemory,
  surfaceIdFor,
  surfaceToCompany,
  summarizeMemory,
} = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const TODAY = new Date().toISOString().slice(0, 10);
const OUTPUT_JSON =
  process.env.SUPPLY_500_JSON ||
  path.join(REPORTS_DIR, "verified-company-expansion-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_500_MD ||
  path.join(REPORTS_DIR, "verified-company-expansion-latest.md");
const DATED_JSON =
  process.env.SUPPLY_500_DATED_JSON ||
  path.join(REPORTS_DIR, `verified-company-expansion-${TODAY}.json`);
const DATED_MD =
  process.env.SUPPLY_500_DATED_MD ||
  path.join(REPORTS_DIR, `verified-company-expansion-${TODAY}.md`);

const TARGET_APPROVED_FETCHABLE = Number(process.env.SUPPLY_500_TARGET || 500);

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

const EXACT_SEED_FILES = [
  "global-india-exact-ats-candidates.json",
  "india-exact-ats-candidates-batch-2.json",
  "india-exact-ats-candidates-batch-3.json",
  "junior-producer-direct-ats-candidates.json",
  "oracle-cloud-exact-ats-candidates.json",
  "platform-official-source-candidates.json",
  "remote-india-product-ats-candidates.json",
  "role-first-junior-direct-ats-candidates.json",
  "verified-web-direct-ats-candidates.json",
];

const OFFICIAL_JSONLD_SEED_FILE = "official-jsonld-candidates.json";
const ROLE_FIRST_REPORT = path.join(
  REPORTS_DIR,
  "role-first-junior-gold-pipeline-latest.json",
);
const EARLY_CAREER_REPORT = path.join(
  REPORTS_DIR,
  "early-career-producer-radar-latest.json",
);

const REQUIRED_PROMOTION_GATES = [
  "official direct ATS, official JSON-LD, or exact official company job page",
  "current fetch succeeds without timeout",
  "India eligibility is proven by location or JD",
  "freshness passes the preview window",
  "0-4 proof exists in title or JD",
  "senior/staff/lead/manager/noisy titles are rejected before scoring",
  "not already duplicated by an approved live source",
];

const MEMORY_PROMOTION_BLOCKED_COMPANY_KEYS = new Set([
  "smart-working-solutions",
]);

function ensureReportsDir() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function readJsonArray(filePath) {
  const data = readJson(filePath);
  return Array.isArray(data) ? data : [];
}

function normalizeAtsType(value = "") {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");

  if (normalized === "oracle" || normalized === "oraclecloud") {
    return "oracle_cloud";
  }
  if (normalized === "jsonld" || normalized === "official_json_ld") {
    return "official_jsonld";
  }
  return normalized;
}

function normalizedUrlKey(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function atsIdentity(company) {
  const atsType = normalizeAtsType(company.atsType);
  if (!atsType || atsType === "unknown") return "";

  if (atsType === "official_jsonld") {
    const key = normalizedUrlKey(company.atsSlug || company.careersUrl);
    return key ? `${atsType}:${key}` : "";
  }

  if (!company.atsSlug) return "";
  return `${atsType}:${String(company.atsSlug).trim().toLowerCase()}`;
}

function candidateIdentity(company) {
  return atsIdentity(company) || `name:${companyNameKey(company)}`;
}

function hasSupportedAts(company) {
  const atsType = normalizeAtsType(company.atsType);
  if (!SUPPORTED_ATS_TYPES.has(atsType)) return false;
  return Boolean(company.atsSlug || atsType === "official_jsonld");
}

function candidateSupplyMemorySurfaceId(candidate = {}) {
  const atsType = normalizeAtsType(candidate.atsType);
  const atsSlug =
    candidate.atsSlug || (atsType === "official_jsonld" ? candidate.careersUrl || "" : "");
  return surfaceIdFor({
    atsType,
    atsSlug,
    url: candidate.careersUrl || "",
  });
}

function asCandidate(row, source, sourceKind = "seed") {
  const name = String(row.name || row.company || row.companyName || "").trim();
  const inferredJsonLd =
    !row.atsType && row.careersUrl && Array.isArray(row.officialHosts);
  const atsType = normalizeAtsType(
    row.atsType || row.sourceAtsType || (inferredJsonLd ? "official_jsonld" : ""),
  );
  const atsSlug = String(
    row.atsSlug ||
      row.slug ||
      row.board ||
      (atsType === "official_jsonld" ? row.careersUrl || "" : ""),
  ).trim();

  return {
    name,
    atsType,
    atsSlug,
    careersUrl: row.careersUrl || "",
    priority: Number(row.priority || 3),
    remoteIndiaConfidence: row.remoteIndiaConfidence || "unverified",
    registryStatus: row.registryStatus || "candidate",
    indiaHiring: row.indiaHiring || "unverified",
    remotePolicy: row.remotePolicy || "india_only_until_verified",
    source,
    sourceKind,
    sourceAction: row.nextAction || row.action || "",
    discoveryEvidence: row.discoveryEvidence || row.reason || "",
    producerScore: Number(row.producerScore || 0),
    juniorJobs: Number(row.juniorJobs || row.trustedPreviewJunior || 0),
    freshJobs: Number(row.freshJobs || row.previewActiveStrictIndia || 0),
    sampleJobs: row.sampleJobs || row.visibleJuniorSamples || row.leadSamples || [],
  };
}

function loadSeedCandidates(seedDir = path.join(process.cwd(), "data", "company-seeds")) {
  const candidates = [];

  for (const fileName of EXACT_SEED_FILES) {
    for (const row of readJsonArray(path.join(seedDir, fileName))) {
      candidates.push(asCandidate(row, fileName, "exact_seed"));
    }
  }

  for (const row of readJsonArray(path.join(seedDir, OFFICIAL_JSONLD_SEED_FILE))) {
    candidates.push(asCandidate(row, OFFICIAL_JSONLD_SEED_FILE, "official_jsonld_seed"));
  }

  return candidates.filter((candidate) => candidate.name);
}

function roleFirstRowsToCandidates(report) {
  const rows = report?.juniorProducerScorecard?.rows || [];
  if (!Array.isArray(rows)) return [];

  return rows
    .filter((row) => row.company)
    .map((row) =>
      asCandidate(
        {
          name: row.company,
          atsType: row.atsType,
          atsSlug: row.atsSlug,
          nextAction: row.nextAction,
          producerScore: row.producerScore,
          trustedPreviewJunior: row.trustedPreviewJunior,
          previewActiveStrictIndia: row.previewActiveStrictIndia,
          visibleJuniorSamples: row.visibleJuniorSamples,
          leadSamples: row.leadSamples,
        },
        "role-first-junior-gold-pipeline",
        "network_report",
      ),
    );
}

function earlyCareerRowsToCandidates(report) {
  const rows = report?.directAtsVerificationQueue || [];
  if (!Array.isArray(rows)) return [];

  return rows
    .filter((row) => row.company)
    .map((row) =>
      asCandidate(
        {
          name: row.company,
          action: row.action,
          producerScore: row.producerScore,
          juniorJobs: row.juniorJobs,
          freshJobs: row.freshJobs,
          sampleJobs: row.sampleJobs,
        },
        "early-career-producer-radar",
        "raw_job_lead",
      ),
    );
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function sourceRank(candidate) {
  if (candidate.sourceAction === "keep_high_priority_junior_producer") return 0;
  if (candidate.sourceKind === "exact_seed") return 1;
  if (candidate.sourceKind === "network_report") return 2;
  if (candidate.sourceKind === "product_watchlist") return 3;
  if (candidate.sourceKind === "official_jsonld_seed") return 4;
  if (candidate.sourceKind === "repo_ats_candidate") return 5;
  if (candidate.sourceKind === "raw_job_lead") return 6;
  return 9;
}

function atsRank(atsType = "") {
  const index = TARGET_ATS_ORDER.indexOf(normalizeAtsType(atsType));
  return index === -1 ? TARGET_ATS_ORDER.length : index;
}

function candidateRank(candidate) {
  return (
    sourceRank(candidate) * 100000 +
    atsRank(candidate.atsType) * 1000 +
    (candidate.priority || 9) * 10 -
    Math.min(candidate.producerScore || 0, 999)
  );
}

function uniqueCandidates(candidates) {
  const seen = new Set();
  const output = [];

  for (const candidate of [...candidates].sort((left, right) => {
    const rankDiff = candidateRank(left) - candidateRank(right);
    if (rankDiff !== 0) return rankDiff;
    return left.name.localeCompare(right.name);
  })) {
    const identity = candidateIdentity(candidate);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    output.push(candidate);
  }

  return output;
}

function approvedCompanySummary(company) {
  return {
    name: company.name,
    atsType: normalizeAtsType(company.atsType),
    atsSlug: company.atsSlug || "",
    priority: company.priority || 3,
    registryStatus: company.registryStatus,
    indiaHiring: company.indiaHiring,
    remotePolicy: company.remotePolicy,
    remoteIndiaConfidence: company.remoteIndiaConfidence || "unverified",
  };
}

function candidateSummary(candidate, status, reason) {
  return {
    name: candidate.name,
    atsType: normalizeAtsType(candidate.atsType) || "unresolved",
    atsSlug: candidate.atsSlug || "",
    careersUrl: candidate.careersUrl || "",
    priority: candidate.priority,
    registryStatus: candidate.registryStatus,
    remotePolicy: candidate.remotePolicy,
    remoteIndiaConfidence: candidate.remoteIndiaConfidence || "unverified",
    source: candidate.source,
    sourceKind: candidate.sourceKind,
    sourceAction: candidate.sourceAction,
    discoveryEvidence: candidate.discoveryEvidence || "",
    producerScore: candidate.producerScore,
    surfaceTier: candidate.surfaceTier || "",
    checkCount: Number(candidate.checkCount || 0),
    jobsSeen30d: Number(candidate.jobsSeen30d || 0),
    qualifiedJobs30d: Number(candidate.qualifiedJobs30d || 0),
    remoteIndiaJobs30d: Number(candidate.remoteIndiaJobs30d || 0),
    newJobs30d: Number(candidate.newJobs30d || 0),
    juniorJobs: candidate.juniorJobs,
    freshJobs: candidate.freshJobs,
    status,
    reason,
    sampleJobs: candidate.sampleJobs.slice(0, 3),
  };
}

function jobSamplesForSurface(memory, surfaceId, limit = 3) {
  return Object.values(memory.jobFingerprints || {})
    .filter((job) => job.surfaceId === surfaceId)
    .sort((left, right) => {
      const leftStrong = left.lastVerdict?.strongMatch ? 1 : 0;
      const rightStrong = right.lastVerdict?.strongMatch ? 1 : 0;
      if (leftStrong !== rightStrong) return rightStrong - leftStrong;
      return String(right.lastSeenAt || "").localeCompare(String(left.lastSeenAt || ""));
    })
    .slice(0, limit)
    .map((job) => ({
      title: job.title || "",
      location: job.location || "",
      url: job.url || "",
      posted: job.posted || "",
      firstSeenAt: job.firstSeenAt || "",
      score: job.lastVerdict?.score || 0,
      strongMatch: Boolean(job.lastVerdict?.strongMatch),
    }));
}

function supplyMemoryRowsToCandidates(memory) {
  if (!memory || !memory.hiringSurfaces) return [];
  const now = new Date().toISOString();

  return Object.values(memory.hiringSurfaces)
    .filter((surface) => ["approved", "verified", "watch"].includes(surface.status))
    .filter(hasSupportedAts)
    .map((surface) => {
      const company = memory.companyEntities?.[surface.companyId] || {};
      const base = surfaceToCompany(surface, company);
      const producerScore = computeSurfaceProducerScore(surface, now);
      const surfaceTier = getSurfaceTier(surface, now);
      const qualifiedJobs30d = Number(surface.qualifiedJobs30d || 0);
      const remoteIndiaJobs30d = Number(surface.remoteIndiaJobs30d || 0);
      const cacheEligible = Number(surface.lastCacheEligibleCount || 0);
      const sourceAction =
        qualifiedJobs30d > 0 || remoteIndiaJobs30d > 0 || cacheEligible > 0
          ? "supply_memory_verified_producer"
          : "supply_memory_verified_source";

      return asCandidate(
        {
          ...base,
          remoteIndiaConfidence: remoteIndiaJobs30d > 0 ? "high" : "medium",
          registryStatus: surface.status === "verified" ? "keep_watch" : "candidate",
          indiaHiring: surface.status === "verified" ? "verified" : "unverified",
          remotePolicy: remoteIndiaJobs30d > 0 ? "india_or_global_ok" : "india_only_until_verified",
          nextAction: sourceAction,
          producerScore,
          juniorJobs: qualifiedJobs30d,
          freshJobs: Number(surface.newJobs30d || 0),
          sampleJobs: jobSamplesForSurface(memory, surface.id),
          discoveryEvidence:
            `Supply memory ${surface.status} ${surface.atsType} surface; ` +
            `tier ${surfaceTier}, score ${producerScore}, checks ${Number(surface.checkCount || 0)}, ` +
            `jobs30d ${Number(surface.jobsSeen30d || 0)}, strong30d ${qualifiedJobs30d}, ` +
            `remoteStrong30d ${remoteIndiaJobs30d}.`,
        },
        "supplyMemory",
        "supply_memory",
      );
    });
}

function buildApprovedSets(approvedLive) {
  return {
    names: new Set(approvedLive.map(companyNameKey).filter(Boolean)),
    ats: new Set(approvedLive.map(atsIdentity).filter(Boolean)),
  };
}

function isAlreadyLive(candidate, approvedSets) {
  const nameKey = companyNameKey(candidate);
  const atsKey = atsIdentity(candidate);
  return Boolean(
    (atsKey && approvedSets.ats.has(atsKey)) ||
      (nameKey && approvedSets.names.has(nameKey)),
  );
}

function classifyCandidate(candidate, approvedSets) {
  if (isAlreadyLive(candidate, approvedSets)) {
    return {
      status: "already_live",
      reason: "same company name or ATS board is already approved",
    };
  }

  if (
    candidate.registryStatus === "remove_mvp" ||
    candidate.registryStatus === "reject" ||
    candidate.remotePolicy === "reject_for_mvp"
  ) {
    return {
      status: "blocked_removed_or_rejected",
      reason: "source is marked rejected or removed for the MVP",
    };
  }

  if (
    candidate.source === "supplyMemory" &&
    MEMORY_PROMOTION_BLOCKED_COMPANY_KEYS.has(companyNameKey(candidate))
  ) {
    return {
      status: "blocked_removed_or_rejected",
      reason:
        "supply memory found jobs, but this source is staffing/client-delivery style and not a clean ProductCompanyRadar producer",
    };
  }

  if (!hasSupportedAts(candidate)) {
    return {
      status: "needs_ats_resolution",
      reason: "no supported direct ATS/official JSON-LD source is attached yet",
    };
  }

  if (
    [
      "inspect_jd_for_hard_0_4_proof_before_delivery",
      "repair_role_or_0_4_classifier_for_this_company",
      "repair_fetch_or_exact_ats_slug",
    ].includes(candidate.sourceAction)
  ) {
    return {
      status: "hold_for_manual_repair",
      reason: candidate.sourceAction,
    };
  }

  if (candidate.sourceAction === "keep_high_priority_junior_producer") {
    return {
      status: "ready_for_manual_promotion_review",
      reason: "prior network report found junior producer proof; rerun before live promotion",
    };
  }

  if (candidate.sourceAction === "supply_memory_verified_producer") {
    return {
      status: "ready_for_manual_promotion_review",
      reason:
        "supply memory already verified this official surface and found strong profile-fit jobs",
    };
  }

  if (candidate.sourceAction === "supply_memory_verified_source") {
    return {
      status: "needs_network_verification",
      reason:
        "official source is verified in supply memory, but needs repeat strong-job proof before ProductCompanyRadar promotion",
    };
  }

  return {
    status: "needs_network_verification",
    reason: "needs radar:scout proof for India freshness and 0-4 fit",
  };
}

function buildExpansionReport(options = {}) {
  const watchlist = options.watchlist || PRODUCT_COMPANY_WATCHLIST;
  const targetApprovedFetchable =
    options.targetApprovedFetchable || TARGET_APPROVED_FETCHABLE;
  const approvedLive = watchlist
    .filter(isApprovedRegistryCompany)
    .filter(hasSupportedAts)
    .map(approvedCompanySummary)
    .sort((left, right) => {
      const rankDiff = atsRank(left.atsType) - atsRank(right.atsType);
      if (rankDiff !== 0) return rankDiff;
      return left.name.localeCompare(right.name);
    });
  const approvedSets = buildApprovedSets(approvedLive);

  const productWatchCandidates = watchlist
    .filter((company) => !isApprovedRegistryCompany(company))
    .map((company) => asCandidate(company, "productCompanyRadar", "product_watchlist"));
  const repoAtsCandidates =
    options.repoAtsCandidates === undefined
      ? loadRepoAtsCandidates().map((company) =>
          asCandidate(company, "companyRegistry", "repo_ats_candidate"),
        )
      : options.repoAtsCandidates;
  const seedCandidates =
    options.seedCandidates === undefined ? loadSeedCandidates() : options.seedCandidates;
  const roleFirstCandidates =
    options.roleFirstRows === undefined
      ? roleFirstRowsToCandidates(readJson(ROLE_FIRST_REPORT))
      : options.roleFirstRows;
  const earlyCareerCandidates =
    options.earlyCareerRows === undefined
      ? earlyCareerRowsToCandidates(readJson(EARLY_CAREER_REPORT))
      : options.earlyCareerRows;
  const supplyMemory =
    options.includeSupplyMemory === false
      ? null
      : options.supplyMemory === undefined
        ? loadMemory(options.supplyMemoryPath || DEFAULT_MEMORY_PATH)
        : options.supplyMemory;
  const memorySummary = supplyMemory ? summarizeMemory(supplyMemory) : null;
  const supplyMemoryCandidates = supplyMemoryRowsToCandidates(supplyMemory);

  const rawCandidates = [
    ...productWatchCandidates,
    ...repoAtsCandidates.map((candidate) =>
      candidate.source ? candidate : asCandidate(candidate, "companyRegistry", "repo_ats_candidate"),
    ),
    ...seedCandidates,
    ...roleFirstCandidates,
    ...earlyCareerCandidates,
    ...supplyMemoryCandidates,
  ].filter((candidate) => candidate.name);

  const unique = uniqueCandidates(rawCandidates);
  const classified = unique.map((candidate) => {
    const { status, reason } = classifyCandidate(candidate, approvedSets);
    return candidateSummary(candidate, status, reason);
  });

  const queueByStatus = {
    readyForManualPromotionReview: classified.filter(
      (candidate) => candidate.status === "ready_for_manual_promotion_review",
    ),
    needsNetworkVerification: classified.filter(
      (candidate) => candidate.status === "needs_network_verification",
    ),
    needsAtsResolution: classified.filter(
      (candidate) => candidate.status === "needs_ats_resolution",
    ),
    blockedOrRejected: classified.filter(
      (candidate) => candidate.status === "blocked_removed_or_rejected",
    ),
    holdForManualRepair: classified.filter(
      (candidate) => candidate.status === "hold_for_manual_repair",
    ),
    alreadyLive: classified.filter((candidate) => candidate.status === "already_live"),
  };

  const supportedOpenQueue = [
    ...queueByStatus.readyForManualPromotionReview,
    ...queueByStatus.needsNetworkVerification,
  ];
  const memorySurfaceIds = new Set(Object.keys(supplyMemory?.hiringSurfaces || {}));
  const supportedQueueMemoryState = supportedOpenQueue.reduce(
    (counts, candidate) => {
      const surfaceId = candidateSupplyMemorySurfaceId(candidate);
      if (surfaceId && memorySurfaceIds.has(surfaceId)) counts.alreadyRemembered += 1;
      else counts.missingFromMemory += 1;
      return counts;
    },
    { alreadyRemembered: 0, missingFromMemory: 0 },
  );
  const memoryVerifiedNotLive = supplyMemoryCandidates.filter(
    (candidate) => !isAlreadyLive(candidate, approvedSets),
  );
  const memoryPromotionCandidates = queueByStatus.readyForManualPromotionReview.filter(
    (candidate) => candidate.source === "supplyMemory",
  );

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "500-company verified supply expansion control for the 0-4 India Software Engineer product lane.",
    target: {
      approvedFetchableCompanies: targetApprovedFetchable,
      promotionGates: REQUIRED_PROMOTION_GATES,
      rule:
        "Do not promote candidate sources into live preview until every gate passes in a network-backed scout or quality report.",
    },
    summary: {
      liveRegistryEntries: watchlist.length,
      approvedFetchableCompanies: approvedLive.length,
      gapToTarget: Math.max(0, targetApprovedFetchable - approvedLive.length),
      memoryVerifiedSurfaces: memorySummary?.verifiedSurfaces || 0,
      memoryProducingSurfaces: memorySummary?.producingSurfaces || 0,
      memoryVerifiedNotLive: memoryVerifiedNotLive.length,
      memoryPromotionCandidates: memoryPromotionCandidates.length,
      combinedApprovedOrMemoryVerifiedSources:
        approvedLive.length + memoryVerifiedNotLive.length,
      gapToTargetAfterMemoryPromotion: Math.max(
        0,
        targetApprovedFetchable - (approvedLive.length + memoryVerifiedNotLive.length),
      ),
      rawDiscoveryRows: rawCandidates.length,
      uniqueDiscoveryCandidates: unique.length,
      supportedCandidatesAwaitingVerification: supportedOpenQueue.length,
      supportedCandidatesAlreadyInMemory: supportedQueueMemoryState.alreadyRemembered,
      supportedCandidatesMissingFromMemory: supportedQueueMemoryState.missingFromMemory,
      promotionReviewCandidates: queueByStatus.readyForManualPromotionReview.length,
      needsNetworkVerification: queueByStatus.needsNetworkVerification.length,
      needsAtsResolution: queueByStatus.needsAtsResolution.length,
      blockedOrRejected: queueByStatus.blockedOrRejected.length,
      holdForManualRepair: queueByStatus.holdForManualRepair.length,
      alreadyLiveDuplicates: queueByStatus.alreadyLive.length,
    },
    supplyMemory: memorySummary
      ? {
          memoryPath: options.supplyMemoryPath || DEFAULT_MEMORY_PATH,
          summary: memorySummary,
          candidatesByAction: countBy(supplyMemoryCandidates, (candidate) => candidate.sourceAction),
          verifiedNotLive: memoryVerifiedNotLive.length,
          supportedQueueAlreadyRemembered: supportedQueueMemoryState.alreadyRemembered,
          supportedQueueMissingFromMemory: supportedQueueMemoryState.missingFromMemory,
          promotionCandidates: memoryPromotionCandidates,
        }
      : {
          memoryPath: "",
          summary: null,
          candidatesByAction: {},
          verifiedNotLive: 0,
          supportedQueueAlreadyRemembered: 0,
          supportedQueueMissingFromMemory: supportedQueueMemoryState.missingFromMemory,
          promotionCandidates: [],
        },
    approved: {
      byAts: countBy(approvedLive, (company) => company.atsType),
      companies: approvedLive,
    },
    discovery: {
      bySource: countBy(rawCandidates, (candidate) => candidate.source),
      bySourceKind: countBy(rawCandidates, (candidate) => candidate.sourceKind),
      uniqueByAts: countBy(
        unique.filter(hasSupportedAts),
        (candidate) => normalizeAtsType(candidate.atsType),
      ),
    },
    queues: {
      readyForManualPromotionReview: queueByStatus.readyForManualPromotionReview,
      needsNetworkVerification: queueByStatus.needsNetworkVerification,
      needsAtsResolution: queueByStatus.needsAtsResolution,
      blockedOrRejected: queueByStatus.blockedOrRejected,
      holdForManualRepair: queueByStatus.holdForManualRepair,
      alreadyLive: queueByStatus.alreadyLive,
    },
    nextCommands: [
      "npm run supply:500",
      "npm run radar:scout",
      "npm run quality:daily",
    ],
  };
}

function escapeCell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function rowsToTable(headers, rows) {
  if (rows.length === 0) return "_None._";
  return [
    `| ${headers.map(escapeCell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(escapeCell).join(" | ")} |`),
  ].join("\n");
}

function candidateTable(candidates, limit = 25) {
  return rowsToTable(
    ["Company", "ATS", "Source", "Action", "Reason"],
    candidates.slice(0, limit).map((candidate) => [
      candidate.name,
      candidate.atsType,
      candidate.source,
      candidate.sourceAction || candidate.status,
      candidate.reason,
    ]),
  );
}

function buildMarkdown(report) {
  const lines = [
    "# Verified Company Expansion Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Summary",
    "",
    `- Target approved fetchable companies: ${report.target.approvedFetchableCompanies}`,
    `- Current approved fetchable companies: ${report.summary.approvedFetchableCompanies}`,
    `- Gap to 500: ${report.summary.gapToTarget}`,
    `- Supply-memory verified surfaces: ${report.summary.memoryVerifiedSurfaces}`,
    `- Supply-memory producing surfaces: ${report.summary.memoryProducingSurfaces}`,
    `- Supply-memory verified not yet live: ${report.summary.memoryVerifiedNotLive}`,
    `- Supply-memory promotion candidates: ${report.summary.memoryPromotionCandidates}`,
    `- Combined approved or memory-verified sources: ${report.summary.combinedApprovedOrMemoryVerifiedSources}`,
    `- Gap after promoting memory-verified sources: ${report.summary.gapToTargetAfterMemoryPromotion}`,
    `- Raw discovery rows available offline: ${report.summary.rawDiscoveryRows}`,
    `- Unique discovery candidates: ${report.summary.uniqueDiscoveryCandidates}`,
    `- Supported candidates awaiting verification: ${report.summary.supportedCandidatesAwaitingVerification}`,
    `- Supported candidates already in supply memory: ${report.summary.supportedCandidatesAlreadyInMemory}`,
    `- Supported candidates missing from supply memory: ${report.summary.supportedCandidatesMissingFromMemory}`,
    `- Promotion-review candidates from prior network proof: ${report.summary.promotionReviewCandidates}`,
    `- Needs ATS resolution: ${report.summary.needsAtsResolution}`,
    `- Blocked/rejected sources kept out: ${report.summary.blockedOrRejected}`,
    `- Hold/manual repair: ${report.summary.holdForManualRepair}`,
    `- Already-live duplicates removed: ${report.summary.alreadyLiveDuplicates}`,
    "",
    "## Promotion Gates",
    "",
    ...report.target.promotionGates.map((gate) => `- ${gate}`),
    "",
    "## Approved Live Sources By ATS",
    "",
    rowsToTable(
      ["ATS", "Approved sources"],
      Object.entries(report.approved.byAts).map(([ats, count]) => [ats, count]),
    ),
    "",
    "## Supply Memory Promotion Candidates",
    "",
    candidateTable(report.supplyMemory.promotionCandidates, 50),
    "",
    "## Ready For Manual Promotion Review",
    "",
    candidateTable(report.queues.readyForManualPromotionReview, 25),
    "",
    "## Next Network Verification Queue",
    "",
    candidateTable(report.queues.needsNetworkVerification, 50),
    "",
    "## Needs ATS Resolution",
    "",
    candidateTable(report.queues.needsAtsResolution, 25),
    "",
    "## Blocked Or Rejected",
    "",
    candidateTable(report.queues.blockedOrRejected, 25),
    "",
    "## Hold For Manual Repair",
    "",
    candidateTable(report.queues.holdForManualRepair, 25),
    "",
    "## Brutal Decision",
    "",
    "- This report does not claim 500 verified companies exist today.",
    "- Supply memory is the live compounding layer; ProductCompanyRadar is still the explicit delivery registry.",
    "- Memory-verified producers are the first promotion batch because they already produced strong jobs from official surfaces.",
    "- It creates the controlled queue needed to reach 500 without breaking trust.",
    "- New companies stay out of the live preview until a network-backed scout proves India eligibility, freshness, and 0-4 fit.",
    "- The next move is to run `npm run radar:scout` with network access, promote only `pass_promotion_candidate_0_4`, then rerun `npm run quality:daily`.",
    "",
  ];

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  ensureReportsDir();
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const markdown = buildMarkdown(report);
  fs.writeFileSync(OUTPUT_JSON, json);
  fs.writeFileSync(DATED_JSON, json);
  fs.writeFileSync(OUTPUT_MD, markdown);
  fs.writeFileSync(DATED_MD, markdown);
}

function main() {
  const report = buildExpansionReport();
  writeReport(report);
  console.log(
    [
      `Approved fetchable: ${report.summary.approvedFetchableCompanies}/${report.target.approvedFetchableCompanies}`,
      `gap: ${report.summary.gapToTarget}`,
      `supported queue: ${report.summary.supportedCandidatesAwaitingVerification}`,
      `needs ATS resolution: ${report.summary.needsAtsResolution}`,
      `report: ${OUTPUT_MD}`,
    ].join("\n"),
  );
}

if (require.main === module) {
  main();
}

module.exports = {
  REQUIRED_PROMOTION_GATES,
  SUPPORTED_ATS_TYPES,
  asCandidate,
  atsIdentity,
  buildExpansionReport,
  buildMarkdown,
  candidateIdentity,
  classifyCandidate,
  hasSupportedAts,
  normalizeAtsType,
};
