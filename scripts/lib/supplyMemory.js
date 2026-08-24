const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { slugify, titleizeSlug } = require("./companySeeds");

const SCHEMA_VERSION = 1;
const DEFAULT_MEMORY_PATH = path.join(process.cwd(), "data", "supply-memory", "state.json");

const OFFICIAL_ATS_TYPES = new Set([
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

const OFFICIAL_ATS_HOSTS = new Set([
  "jobs.ashbyhq.com",
  "jobs.lever.co",
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.workable.com",
  "apply.workable.com",
  "jobs.smartrecruiters.com",
  "careers.kula.ai",
  "ats.rippling.com",
  "jobs.pyjamahr.com",
]);

const PLATFORM_HOST_PATTERNS = [
  /(^|\.)wellfound\.com$/i,
  /(^|\.)cutshort\.io$/i,
  /(^|\.)naukri\.com$/i,
  /(^|\.)adzuna\./i,
  /(^|\.)jooble\./i,
  /(^|\.)indeed\./i,
  /(^|\.)linkedin\.com$/i,
  /(^|\.)glassdoor\./i,
];

const STATUS_RANK = {
  rejected: 0,
  failed: 0,
  dead: 0,
  pending: 1,
  pending_resolution: 2,
  candidate: 3,
  watch: 4,
  verified: 5,
  approved: 5,
};

const SURFACE_TIER_RANK = {
  C: 1,
  B: 2,
  A: 3,
};

const DEFAULT_TIER_INTERVAL_HOURS = {
  A: 4,
  B: 24,
  C: 72,
};

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = {}) {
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

function sha1(value = "") {
  return crypto.createHash("sha1").update(String(value)).digest("hex");
}

function parseUrl(value = "") {
  try {
    return new URL(value);
  } catch (_error) {
    return null;
  }
}

function getHost(value = "") {
  const parsed = parseUrl(value);
  return parsed ? parsed.hostname.toLowerCase().replace(/^www\./, "") : "";
}

function canonicalUrl(value = "") {
  const parsed = parseUrl(value);
  if (!parsed) return safeText(value, 1000);
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|igshid|ref|source)$/i.test(key)) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  return parsed.toString();
}

function normalizeDomain(value = "") {
  const clean = safeText(value, 240).toLowerCase().replace(/^www\./, "");
  if (!clean) return "";
  const parsed = parseUrl(clean.includes("://") ? clean : `https://${clean}`);
  const host = parsed ? parsed.hostname.toLowerCase().replace(/^www\./, "") : clean;
  return host.replace(/\/+$/, "");
}

function isOfficialAtsHost(host = "") {
  const clean = normalizeDomain(host);
  return (
    OFFICIAL_ATS_HOSTS.has(clean) ||
    /myworkdayjobs\.com$/i.test(clean) ||
    /oraclecloud\.com$/i.test(clean) ||
    /keka\.com$/i.test(clean)
  );
}

function isPlatformHost(host = "") {
  const clean = normalizeDomain(host);
  return PLATFORM_HOST_PATTERNS.some((pattern) => pattern.test(clean));
}

function companyDomainFromUrl(url = "") {
  const host = getHost(url);
  if (!host || isOfficialAtsHost(host) || isPlatformHost(host)) return "";
  return host;
}

function canonicalCompanyId({ company = "", domain = "", url = "", atsType = "", atsSlug = "" } = {}) {
  const normalizedDomain = normalizeDomain(domain) || companyDomainFromUrl(url);
  if (normalizedDomain) return `domain:${normalizedDomain}`;
  const nameKey = slugify(company);
  if (nameKey) return `name:${nameKey}`;
  const surfaceKey = surfaceIdFor({ atsType, atsSlug, url });
  return surfaceKey ? `surface-company:${surfaceKey.replace(/[^a-z0-9:.-]+/gi, "-")}` : "";
}

function surfaceIdFor({ atsType = "", atsSlug = "", url = "" } = {}) {
  const type = safeText(atsType, 80).toLowerCase();
  const slug = safeText(atsSlug, 1000);
  if (type && type !== "unknown" && slug) {
    return `ats:${type}:${sha1(`${type}:${canonicalUrl(slug)}`).slice(0, 16)}`;
  }
  const normalizedUrl = canonicalUrl(url);
  return normalizedUrl ? `page:${sha1(normalizedUrl).slice(0, 16)}` : "";
}

function inferSurfaceUrl({ atsType = "", atsSlug = "", url = "", careersUrl = "" } = {}) {
  if (url) return canonicalUrl(url);
  if (careersUrl) return canonicalUrl(careersUrl);
  const slug = safeText(atsSlug, 1000);
  if (!atsType || !slug) return "";

  if (atsType === "ashby") return `https://jobs.ashbyhq.com/${encodeURIComponent(slug)}`;
  if (atsType === "lever") return `https://jobs.lever.co/${slug}`;
  if (atsType === "greenhouse") return `https://job-boards.greenhouse.io/${slug}`;
  if (atsType === "workable") return `https://apply.workable.com/${slug}`;
  if (atsType === "smartrecruiters") return `https://jobs.smartrecruiters.com/${slug}`;
  if (atsType === "pyjamahr") return `https://jobs.pyjamahr.com/${slug}`;
  if (atsType === "kula") return `https://careers.kula.ai/${slug}`;
  if (atsType === "rippling") return `https://ats.rippling.com/${slug}`;
  if (atsType === "official_jsonld" && /^https?:\/\//i.test(slug)) return canonicalUrl(slug);
  if (atsType === "workday" && slug.includes("|")) return `https://${slug.split("|")[0]}`;
  if (atsType === "oracle_cloud" && slug.includes("|")) return `https://${slug.split("|")[0]}`;
  return "";
}

function mergeUnique(left = [], right = []) {
  return [...new Set([...(left || []), ...(right || [])].map((item) => safeText(item, 300)).filter(Boolean))];
}

function strongerStatus(left = "pending", right = "pending") {
  return (STATUS_RANK[right] || 0) > (STATUS_RANK[left] || 0) ? right : left;
}

function parseTime(value = "") {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function sumRecentCrawls(surface = {}, now = new Date().toISOString(), days = 30) {
  const nowMs = parseTime(now) || Date.now();
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
  const recentCrawls = Array.isArray(surface.recentCrawls) ? surface.recentCrawls : [];
  const rows = recentCrawls.filter((row) => {
    const time = parseTime(row.at || row.checkedAt || row.finishedAt || "");
    return !time || time >= cutoffMs;
  });

  return rows.reduce(
    (totals, row) => ({
      checks: totals.checks + 1,
      jobsSeen: totals.jobsSeen + Number(row.jobCount || 0),
      newJobs: totals.newJobs + Number(row.newJobCount || 0),
      strongMatches: totals.strongMatches + Number(row.strongMatchCount || 0),
      remoteStrongMatches: totals.remoteStrongMatches + Number(row.remoteStrongMatchCount || 0),
      cacheEligible: totals.cacheEligible + Number(row.cacheEligibleCount || 0),
      remoteEarlyCareerJobs: totals.remoteEarlyCareerJobs + Number(row.remoteEarlyCareerJobCount || 0),
      missionRemoteIndiaJobs: totals.missionRemoteIndiaJobs + Number(row.missionRemoteIndiaJobCount || 0),
      explicitExperienceFitJobs:
        totals.explicitExperienceFitJobs + Number(row.explicitExperienceFitJobCount || 0),
      fresh48hMissionJobs: totals.fresh48hMissionJobs + Number(row.fresh48hMissionJobCount || 0),
      missionStrongMatches: totals.missionStrongMatches + Number(row.missionStrongMatchCount || 0),
      failures: totals.failures + (row.status && !["ok", "verified"].includes(row.status) ? 1 : 0),
    }),
    {
      checks: 0,
      jobsSeen: 0,
      newJobs: 0,
      strongMatches: 0,
      remoteStrongMatches: 0,
      cacheEligible: 0,
      remoteEarlyCareerJobs: 0,
      missionRemoteIndiaJobs: 0,
      explicitExperienceFitJobs: 0,
      fresh48hMissionJobs: 0,
      missionStrongMatches: 0,
      failures: 0,
    },
  );
}

function computeSurfaceProducerScore(surface = {}, now = new Date().toISOString()) {
  const recent = sumRecentCrawls(surface, now);
  const statusScore =
    surface.status === "verified" || surface.status === "approved"
      ? 30
      : surface.status === "watch"
        ? 16
        : surface.status === "candidate"
          ? 6
          : 0;
  const priority = Number(surface.priority || 0);
  const priorityScore = priority > 0 ? Math.max(0, 24 - priority * 6) : 0;
  const lastJobScore = Math.min(12, Number(surface.lastJobCount || 0) * 0.5);
  const lastStrongScore = Math.min(30, Number(surface.lastStrongMatchCount || 0) * 10);
  const freshnessScore = Math.min(20, recent.newJobs * 3);
  const qualityScore =
    recent.remoteStrongMatches * 24 +
    recent.cacheEligible * 18 +
    recent.strongMatches * 12;
  const volumeScore = Math.min(18, recent.jobsSeen * 0.2);
  const emptyPenalty = Math.min(24, Number(surface.consecutiveEmptyChecks || 0) * 4);
  const failPenalty = surface.failReason ? 8 : 0;

  return Math.max(
    0,
    Math.round(
      statusScore +
        priorityScore +
        lastJobScore +
        lastStrongScore +
        freshnessScore +
        qualityScore +
        volumeScore -
        emptyPenalty -
        failPenalty,
    ),
  );
}

function computeSurfaceMissionProducerScore(surface = {}, now = new Date().toISOString()) {
  const recent = sumRecentCrawls(surface, now);
  const statusScore =
    surface.status === "verified" || surface.status === "approved"
      ? 18
      : surface.status === "watch"
        ? 10
        : surface.status === "candidate"
          ? 4
          : 0;
  const missionQualityScore =
    recent.fresh48hMissionJobs * 34 +
    recent.missionStrongMatches * 26 +
    recent.missionRemoteIndiaJobs * 20 +
    recent.remoteEarlyCareerJobs * 12 +
    recent.explicitExperienceFitJobs * 8;
  const lastMissionScore =
    Number(surface.lastFresh48hMissionJobCount || 0) * 34 +
    Number(surface.lastMissionStrongMatchCount || 0) * 24 +
    Number(surface.lastMissionRemoteIndiaJobCount || 0) * 18;
  const recentNewScore = Math.min(12, recent.newJobs * 2);
  const genericLeakScore = Math.min(12, recent.remoteStrongMatches * 3 + recent.cacheEligible * 2);
  const emptyPenalty = Math.min(30, Number(surface.consecutiveMissionEmptyChecks || 0) * 6);
  const failPenalty = surface.failReason ? 8 : 0;

  return Math.max(
    0,
    Math.round(
      statusScore +
        missionQualityScore +
        lastMissionScore +
        recentNewScore +
        genericLeakScore -
        emptyPenalty -
        failPenalty,
    ),
  );
}

function getSurfaceTier(surface = {}, now = new Date().toISOString()) {
  const recent = sumRecentCrawls(surface, now);
  const lastStrong = Number(surface.lastStrongMatchCount || 0);
  const lastRemoteStrong = Number(surface.lastRemoteStrongMatchCount || 0);
  const lastCacheEligible = Number(surface.lastCacheEligibleCount || 0);
  const lastJobs = Number(surface.lastJobCount || 0);

  if (
    recent.remoteStrongMatches > 0 ||
    recent.cacheEligible > 0 ||
    lastRemoteStrong > 0 ||
    lastCacheEligible > 0
  ) {
    return "A";
  }

  if (
    recent.strongMatches > 1 ||
    lastStrong > 1 ||
    (recent.newJobs >= 3 && recent.jobsSeen > 0) ||
    (["verified", "approved"].includes(surface.status) && lastJobs > 0)
  ) {
    return "A";
  }

  if (
    ["verified", "approved", "watch"].includes(surface.status) ||
    recent.jobsSeen > 0 ||
    lastJobs > 0
  ) {
    return "B";
  }

  return "C";
}

function getMissionSurfaceTier(surface = {}, now = new Date().toISOString()) {
  const recent = sumRecentCrawls(surface, now);
  const lastFreshMission = Number(surface.lastFresh48hMissionJobCount || 0);
  const lastMissionStrong = Number(surface.lastMissionStrongMatchCount || 0);
  const lastRemoteEarly = Number(surface.lastRemoteEarlyCareerJobCount || 0);

  if (
    recent.fresh48hMissionJobs > 0 ||
    recent.missionStrongMatches > 0 ||
    lastFreshMission > 0 ||
    lastMissionStrong > 0
  ) {
    return "A";
  }

  if (
    recent.missionRemoteIndiaJobs > 0 ||
    recent.remoteEarlyCareerJobs > 0 ||
    lastRemoteEarly > 0 ||
    Number(surface.missionProducerScore || 0) >= 45
  ) {
    return "B";
  }

  if (["verified", "approved", "watch"].includes(surface.status)) {
    return "C";
  }

  return getSurfaceTier(surface, now);
}

function surfaceTierRank(surfaceOrTier = {}, now = new Date().toISOString()) {
  const tier =
    typeof surfaceOrTier === "string" ? surfaceOrTier : getSurfaceTier(surfaceOrTier, now);
  return SURFACE_TIER_RANK[tier] || SURFACE_TIER_RANK.C;
}

function missionSurfaceTierRank(surfaceOrTier = {}, now = new Date().toISOString()) {
  const tier =
    typeof surfaceOrTier === "string" ? surfaceOrTier : getMissionSurfaceTier(surfaceOrTier, now);
  return SURFACE_TIER_RANK[tier] || SURFACE_TIER_RANK.C;
}

function surfaceTierIntervalHours(surface = {}, options = {}) {
  const now = options.now || new Date().toISOString();
  const tier = options.missionFirst ? getMissionSurfaceTier(surface, now) : getSurfaceTier(surface, now);
  const intervals = {
    ...DEFAULT_TIER_INTERVAL_HOURS,
    ...(options.tierIntervals || {}),
  };
  return Math.max(0, Number(intervals[tier] ?? options.minIntervalHours ?? 0));
}

function annotateSurface(surface = {}, now = new Date().toISOString()) {
  const tier = getSurfaceTier(surface, now);
  const missionTier = getMissionSurfaceTier(surface, now);
  const producerScore = computeSurfaceProducerScore(surface, now);
  const missionProducerScore = computeSurfaceMissionProducerScore(surface, now);
  return {
    ...surface,
    tier,
    missionTier,
    producerScore,
    missionProducerScore,
  };
}

function createEmptyMemory(now = new Date().toISOString()) {
  return {
    version: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    companyEntities: {},
    hiringSurfaces: {},
    rawJobSignals: {},
    jobFingerprints: {},
    crawlRuns: [],
  };
}

function normalizeMemory(memory = {}) {
  const now = new Date().toISOString();
  return {
    ...createEmptyMemory(now),
    ...memory,
    version: SCHEMA_VERSION,
    companyEntities: memory.companyEntities || {},
    hiringSurfaces: memory.hiringSurfaces || {},
    rawJobSignals: memory.rawJobSignals || {},
    jobFingerprints: memory.jobFingerprints || {},
    crawlRuns: Array.isArray(memory.crawlRuns) ? memory.crawlRuns : [],
  };
}

function loadMemory(filePath = DEFAULT_MEMORY_PATH) {
  return normalizeMemory(readJson(filePath, createEmptyMemory()));
}

function saveMemory(memory, filePath = DEFAULT_MEMORY_PATH) {
  const next = normalizeMemory(memory);
  next.updatedAt = new Date().toISOString();
  writeJson(filePath, next);
  return next;
}

function upsertCompany(memory, company = {}, meta = {}) {
  const now = meta.now || new Date().toISOString();
  const id = canonicalCompanyId(company);
  if (!id) return null;

  const existing = memory.companyEntities[id] || {};
  const name = safeText(company.company || company.name || existing.name || titleizeSlug(id.split(":").at(-1)), 160);
  const domain = normalizeDomain(company.domain || company.companyDomain || existing.canonicalDomain || "");
  const status = strongerStatus(existing.status || "pending", company.status || meta.status || "pending");

  memory.companyEntities[id] = {
    id,
    name,
    canonicalDomain: domain,
    aliases: mergeUnique(existing.aliases, [company.alias, company.company, company.name, name]),
    sourceTypes: mergeUnique(existing.sourceTypes, [meta.sourceType || company.sourceType || company.source]),
    status,
    firstSeenAt: existing.firstSeenAt || now,
    lastSeenAt: now,
    lastCheckedAt: existing.lastCheckedAt || "",
    lastNewJobAt: existing.lastNewJobAt || "",
    checkCount: Number(existing.checkCount || 0),
    failReason: existing.failReason || "",
    notes: safeText(company.notes || existing.notes || "", 1600),
  };

  return memory.companyEntities[id];
}

function upsertHiringSurface(memory, surface = {}, meta = {}) {
  const now = meta.now || new Date().toISOString();
  const atsType = safeText(surface.atsType, 80).toLowerCase();
  const atsSlug = safeText(surface.atsSlug, 1000);
  const url = inferSurfaceUrl({ ...surface, atsType, atsSlug });
  const company = upsertCompany(
    memory,
    {
      company: surface.company || surface.name,
      domain: surface.domain || surface.companyDomain || companyDomainFromUrl(surface.companyUrl || ""),
      url: surface.companyUrl || "",
      atsType,
      atsSlug,
      status: surface.companyStatus || surface.status,
      notes: surface.notes,
    },
    meta,
  );
  const id = surfaceIdFor({ atsType, atsSlug, url });
  if (!id) return null;

  const existing = memory.hiringSurfaces[id] || {};
  const status = strongerStatus(existing.status || "pending", surface.status || meta.status || "candidate");
  const incomingCompanyName = safeText(surface.company || surface.name, 160);
  const nextCompanyId = incomingCompanyName && company?.id
    ? company.id
    : existing.companyId || company?.id || "";
  const nextCompanyName = incomingCompanyName || existing.companyName || company?.name || "";

  memory.hiringSurfaces[id] = {
    id,
    companyId: nextCompanyId,
    companyName: safeText(nextCompanyName, 160),
    atsType,
    atsSlug,
    url,
    status,
    priority: Number(surface.priority || existing.priority || 0),
    sourceTypes: mergeUnique(existing.sourceTypes, [meta.sourceType || surface.sourceType || surface.source]),
    firstSeenAt: existing.firstSeenAt || now,
    lastSeenAt: now,
    lastCheckedAt: existing.lastCheckedAt || "",
    lastNewJobAt: existing.lastNewJobAt || "",
    checkCount: Number(existing.checkCount || 0),
    failReason: existing.failReason || "",
    lastJobCount: Number(existing.lastJobCount || 0),
    lastStrongMatchCount: Number(existing.lastStrongMatchCount || 0),
    lastRemoteStrongMatchCount: Number(existing.lastRemoteStrongMatchCount || 0),
    lastCacheEligibleCount: Number(existing.lastCacheEligibleCount || 0),
    lastRemoteEarlyCareerJobCount: Number(existing.lastRemoteEarlyCareerJobCount || 0),
    lastMissionRemoteIndiaJobCount: Number(existing.lastMissionRemoteIndiaJobCount || 0),
    lastExplicitExperienceFitJobCount: Number(existing.lastExplicitExperienceFitJobCount || 0),
    lastFresh48hMissionJobCount: Number(existing.lastFresh48hMissionJobCount || 0),
    lastMissionStrongMatchCount: Number(existing.lastMissionStrongMatchCount || 0),
    jobsSeen30d: Number(existing.jobsSeen30d || 0),
    qualifiedJobs30d: Number(existing.qualifiedJobs30d || 0),
    remoteIndiaJobs30d: Number(existing.remoteIndiaJobs30d || 0),
    newJobs30d: Number(existing.newJobs30d || 0),
    remoteEarlyCareerJobs30d: Number(existing.remoteEarlyCareerJobs30d || 0),
    missionRemoteIndiaJobs30d: Number(existing.missionRemoteIndiaJobs30d || 0),
    explicitExperienceFitJobs30d: Number(existing.explicitExperienceFitJobs30d || 0),
    fresh48hMissionJobs30d: Number(existing.fresh48hMissionJobs30d || 0),
    missionStrongMatches30d: Number(existing.missionStrongMatches30d || 0),
    producerScore: Number(existing.producerScore || 0),
    missionProducerScore: Number(existing.missionProducerScore || 0),
    tier: existing.tier || "",
    missionTier: existing.missionTier || "",
    consecutiveEmptyChecks: Number(existing.consecutiveEmptyChecks || 0),
    consecutiveMissionEmptyChecks: Number(existing.consecutiveMissionEmptyChecks || 0),
    recentCrawls: Array.isArray(existing.recentCrawls) ? existing.recentCrawls : [],
    lastQualifiedJobAt: existing.lastQualifiedJobAt || "",
    lastMissionJobAt: existing.lastMissionJobAt || "",
    notes: safeText(surface.notes || existing.notes || "", 1600),
  };

  return memory.hiringSurfaces[id];
}

function jobFingerprint(job = {}) {
  const basis = [
    safeText(job.company, 180).toLowerCase(),
    safeText(job.title, 240).toLowerCase(),
    safeText(job.location, 240).toLowerCase(),
    canonicalUrl(job.url || ""),
  ]
    .map((part) => part.replace(/\s+/g, " ").trim())
    .join("|");
  return `job:${sha1(basis).slice(0, 20)}`;
}

function signalIdFor(signal = {}) {
  const url = canonicalUrl(signal.url || signal.source_url || "");
  const basis = url || [signal.company, signal.title, signal.location, signal.source].join("|");
  return `signal:${sha1(basis).slice(0, 20)}`;
}

function upsertRawJobSignal(memory, signal = {}, meta = {}) {
  const now = meta.now || new Date().toISOString();
  const id = signalIdFor(signal);
  const existing = memory.rawJobSignals[id] || {};
  const officialConfidence = Number(signal.officialConfidence ?? existing.officialConfidence ?? 0);
  const atsType = safeText(signal.atsType || signal.officialSource?.atsType || "", 80).toLowerCase();
  const atsSlug = safeText(signal.atsSlug || signal.officialSource?.atsSlug || "", 1000);
  let surfaceId = existing.surfaceId || "";

  const company = upsertCompany(
    memory,
    {
      company: signal.company,
      domain: signal.companyDomain,
      url: signal.companyUrl || signal.url,
      atsType,
      atsSlug,
      status: signal.companyStatus || "candidate",
      notes: signal.notes || signal.description,
    },
    meta,
  );

  if (atsType && atsSlug && OFFICIAL_ATS_TYPES.has(atsType)) {
    const surface = upsertHiringSurface(
      memory,
      {
        company: signal.company,
        companyDomain: signal.companyDomain,
        atsType,
        atsSlug,
        url: signal.url,
        status: signal.surfaceStatus || "candidate",
        notes: signal.notes || signal.description,
      },
      meta,
    );
    surfaceId = surface?.id || surfaceId;
  }

  memory.rawJobSignals[id] = {
    id,
    fingerprint: jobFingerprint(signal),
    companyId: company?.id || existing.companyId || "",
    surfaceId,
    title: safeText(signal.title, 240),
    company: safeText(signal.company, 160),
    location: safeText(signal.location, 240),
    url: canonicalUrl(signal.url || ""),
    source: safeText(signal.source || meta.sourceType || "", 140),
    sourceUrl: canonicalUrl(signal.sourceUrl || signal.source_url || signal.url || ""),
    sourceQuery: safeText(signal.query || signal.sourceQuery || "", 400),
    possiblePostedAt: safeText(signal.posted || signal.possiblePostedAt || "", 80),
    discoveredAt: existing.discoveredAt || signal.discoveredAt || now,
    lastSeenAt: now,
    atsType,
    atsSlug,
    decision: safeText(signal.decision || existing.decision || "", 120),
    rejectReason: safeText(signal.rejectReason || existing.rejectReason || "", 180),
    officialConfidence,
    notes: safeText(signal.notes || signal.description || existing.notes || "", 1600),
  };

  return memory.rawJobSignals[id];
}

function upsertJobFingerprint(memory, job = {}, meta = {}) {
  const now = meta.now || new Date().toISOString();
  const id = jobFingerprint(job);
  const existing = memory.jobFingerprints[id] || {};
  const isNew = !existing.id;
  const surfaceId = meta.surfaceId || existing.surfaceId || "";

  memory.jobFingerprints[id] = {
    id,
    fingerprintBasis: [
      safeText(job.company, 180),
      safeText(job.title, 240),
      safeText(job.location, 240),
      canonicalUrl(job.url || ""),
    ].join(" | "),
    surfaceId,
    company: safeText(job.company, 160),
    title: safeText(job.title, 240),
    location: safeText(job.location, 240),
    url: canonicalUrl(job.url || ""),
    source: safeText(job.source || "", 140),
    posted: safeText(job.posted || job.source_posted_at || "", 80),
    firstSeenAt: existing.firstSeenAt || now,
    lastSeenAt: now,
    lastRunId: meta.runId || existing.lastRunId || "",
    status: meta.status || existing.status || "active",
    timesSeen: Number(existing.timesSeen || 0) + 1,
    lastVerdict: meta.verdict || existing.lastVerdict || {},
  };

  return { isNew, row: memory.jobFingerprints[id] };
}

function surfaceToCompany(surface = {}, company = {}) {
  return {
    name: company.name || surface.companyName || titleizeSlug(surface.atsSlug || surface.id),
    atsType: surface.atsType,
    atsSlug: surface.atsSlug,
    careersUrl: surface.url,
    registryStatus: surface.status === "verified" ? "keep_watch" : "candidate",
    indiaHiring: "unverified",
    remotePolicy: "india_only_until_verified",
    priority: surface.status === "verified" ? 1 : 3,
    discoveryEvidence: `Supply memory surface ${surface.id}`,
  };
}

function selectDueSurfaces(memory, options = {}) {
  const now = options.now || new Date().toISOString();
  const nowMs = parseTime(now) || Date.now();
  const limit = Math.max(0, Number(options.limit ?? 40));
  const offset = Math.max(0, Number(options.offset ?? 0));
  const minIntervalHours = Math.max(0, Number(options.minIntervalHours ?? 0));
  const tiered = Boolean(options.tiered);
  const missionFirst = !["0", "false", "no", "off"].includes(
    String(options.missionFirst ?? process.env.SUPPLY_DIFF_MISSION_FIRST ?? "0").trim().toLowerCase(),
  );
  const atsTypes = new Set((options.atsTypes || []).map((type) => safeText(type, 80).toLowerCase()).filter(Boolean));
  const targets = new Set((options.targets || []).map((target) => safeText(target, 240).toLowerCase()).filter(Boolean));

  const rows = Object.values(memory.hiringSurfaces || {})
    .map((surface) => annotateSurface(surface, now))
    .filter((surface) => OFFICIAL_ATS_TYPES.has(surface.atsType))
    .filter((surface) => !atsTypes.size || atsTypes.has(surface.atsType))
    .filter((surface) => !["rejected", "dead"].includes(surface.status))
    .filter((surface) => {
      if (!targets.size) return true;
      const haystack = [
        surface.id,
        surface.companyName,
        surface.atsType,
        surface.atsSlug,
        surface.url,
      ]
        .map((value) => safeText(value, 1000).toLowerCase())
        .join(" ");
      return [...targets].some((target) => haystack.includes(target));
    })
    .filter((surface) => {
      if (targets.size || !surface.lastCheckedAt) return true;
      const requiredIntervalHours = tiered
        ? surfaceTierIntervalHours(surface, {
            now,
            minIntervalHours,
            tierIntervals: options.tierIntervals,
            missionFirst,
          })
        : minIntervalHours;
      if (requiredIntervalHours === 0) return true;
      const lastChecked = new Date(surface.lastCheckedAt).getTime();
      if (!Number.isFinite(lastChecked)) return true;
      return nowMs - lastChecked >= requiredIntervalHours * 60 * 60 * 1000;
    })
    .sort((left, right) => {
      if (missionFirst) {
        const missionTierDelta = missionSurfaceTierRank(right, now) - missionSurfaceTierRank(left, now);
        if (missionTierDelta !== 0) return missionTierDelta;
        const missionScoreDelta =
          Number(right.missionProducerScore || 0) - Number(left.missionProducerScore || 0);
        if (missionScoreDelta !== 0) return missionScoreDelta;
      }
      const tierDelta = surfaceTierRank(right, now) - surfaceTierRank(left, now);
      if (tierDelta !== 0) return tierDelta;
      const leftNeverChecked = left.lastCheckedAt ? 0 : 1;
      const rightNeverChecked = right.lastCheckedAt ? 0 : 1;
      if (leftNeverChecked !== rightNeverChecked) return rightNeverChecked - leftNeverChecked;
      const scoreDelta = Number(right.producerScore || 0) - Number(left.producerScore || 0);
      if (scoreDelta !== 0) return scoreDelta;
      const statusDelta = (STATUS_RANK[right.status] || 0) - (STATUS_RANK[left.status] || 0);
      if (statusDelta !== 0) return statusDelta;
      const leftChecked = left.lastCheckedAt ? new Date(left.lastCheckedAt).getTime() : 0;
      const rightChecked = right.lastCheckedAt ? new Date(right.lastCheckedAt).getTime() : 0;
      if (leftChecked !== rightChecked) return leftChecked - rightChecked;
      return safeText(left.companyName).localeCompare(safeText(right.companyName));
    });

  return rows.slice(offset, offset + limit);
}

function markSurfaceCrawl(memory, surfaceId, patch = {}) {
  const surface = memory.hiringSurfaces?.[surfaceId];
  if (!surface) return null;
  const now = patch.now || new Date().toISOString();
  const jobCount = Number(patch.jobCount || 0);
  const newJobCount = Number(patch.newJobCount || 0);
  const strongMatchCount = Number(patch.strongMatchCount || 0);
  const remoteStrongMatchCount = Number(patch.remoteStrongMatchCount || 0);
  const cacheEligibleCount = Number(patch.cacheEligibleCount || 0);
  const remoteEarlyCareerJobCount = Number(patch.remoteEarlyCareerJobCount || 0);
  const missionRemoteIndiaJobCount = Number(patch.missionRemoteIndiaJobCount || 0);
  const explicitExperienceFitJobCount = Number(patch.explicitExperienceFitJobCount || 0);
  const fresh48hMissionJobCount = Number(patch.fresh48hMissionJobCount || 0);
  const missionStrongMatchCount = Number(patch.missionStrongMatchCount || 0);

  surface.lastCheckedAt = now;
  surface.lastSeenAt = now;
  surface.checkCount = Number(surface.checkCount || 0) + 1;
  surface.failReason = safeText(patch.failReason || "", 240);
  surface.lastJobCount = jobCount;
  surface.lastStrongMatchCount = strongMatchCount;
  surface.lastRemoteStrongMatchCount = remoteStrongMatchCount;
  surface.lastCacheEligibleCount = cacheEligibleCount;
  surface.lastRemoteEarlyCareerJobCount = remoteEarlyCareerJobCount;
  surface.lastMissionRemoteIndiaJobCount = missionRemoteIndiaJobCount;
  surface.lastExplicitExperienceFitJobCount = explicitExperienceFitJobCount;
  surface.lastFresh48hMissionJobCount = fresh48hMissionJobCount;
  surface.lastMissionStrongMatchCount = missionStrongMatchCount;
  surface.consecutiveEmptyChecks =
    jobCount > 0 || strongMatchCount > 0 || cacheEligibleCount > 0
      ? 0
      : Number(surface.consecutiveEmptyChecks || 0) + 1;
  surface.consecutiveMissionEmptyChecks =
    remoteEarlyCareerJobCount > 0 || missionRemoteIndiaJobCount > 0 || missionStrongMatchCount > 0
      ? 0
      : Number(surface.consecutiveMissionEmptyChecks || 0) + 1;

  if (newJobCount || strongMatchCount) {
    surface.lastNewJobAt = now;
  }
  if (strongMatchCount || remoteStrongMatchCount || cacheEligibleCount) {
    surface.lastQualifiedJobAt = now;
  }
  if (fresh48hMissionJobCount || missionStrongMatchCount) {
    surface.lastMissionJobAt = now;
  }

  surface.recentCrawls = Array.isArray(surface.recentCrawls) ? surface.recentCrawls : [];
  surface.recentCrawls.push({
    at: now,
    status: patch.status || (patch.failReason ? "failed" : "ok"),
    jobCount,
    newJobCount,
    strongMatchCount,
    remoteStrongMatchCount,
    cacheEligibleCount,
    remoteEarlyCareerJobCount,
    missionRemoteIndiaJobCount,
    explicitExperienceFitJobCount,
    fresh48hMissionJobCount,
    missionStrongMatchCount,
    failReason: surface.failReason,
  });
  const nowMs = parseTime(now) || Date.now();
  const cutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  surface.recentCrawls = surface.recentCrawls
    .filter((row) => {
      const time = parseTime(row.at || "");
      return !time || time >= cutoffMs;
    })
    .slice(-40);

  const recent = sumRecentCrawls(surface, now);
  surface.jobsSeen30d = recent.jobsSeen;
  surface.qualifiedJobs30d = recent.strongMatches;
  surface.remoteIndiaJobs30d = recent.remoteStrongMatches;
  surface.newJobs30d = recent.newJobs;
  surface.remoteEarlyCareerJobs30d = recent.remoteEarlyCareerJobs;
  surface.missionRemoteIndiaJobs30d = recent.missionRemoteIndiaJobs;
  surface.explicitExperienceFitJobs30d = recent.explicitExperienceFitJobs;
  surface.fresh48hMissionJobs30d = recent.fresh48hMissionJobs;
  surface.missionStrongMatches30d = recent.missionStrongMatches;
  surface.producerScore = computeSurfaceProducerScore(surface, now);
  surface.missionProducerScore = computeSurfaceMissionProducerScore(surface, now);
  surface.tier = getSurfaceTier(surface, now);
  surface.missionTier = getMissionSurfaceTier(surface, now);

  if (patch.status) {
    surface.status = strongerStatus(surface.status || "candidate", patch.status);
    surface.tier = getSurfaceTier(surface, now);
    surface.producerScore = computeSurfaceProducerScore(surface, now);
    surface.missionTier = getMissionSurfaceTier(surface, now);
    surface.missionProducerScore = computeSurfaceMissionProducerScore(surface, now);
  }
  return surface;
}

function recordCrawlRun(memory, run = {}) {
  memory.crawlRuns = Array.isArray(memory.crawlRuns) ? memory.crawlRuns : [];
  memory.crawlRuns.push(run);
  memory.crawlRuns = memory.crawlRuns.slice(-120);
  return run;
}

function summarizeMemory(memory = {}) {
  const companies = Object.values(memory.companyEntities || {});
  const now = new Date().toISOString();
  const surfaces = Object.values(memory.hiringSurfaces || {}).map((surface) => annotateSurface(surface, now));
  const signals = Object.values(memory.rawJobSignals || {});
  const fingerprints = Object.values(memory.jobFingerprints || {});
  const tierCounts = surfaces.reduce((counts, surface) => {
    counts[surface.tier] = (counts[surface.tier] || 0) + 1;
    return counts;
  }, {});
  const neverCheckedSurfaces = surfaces.filter((surface) => !surface.lastCheckedAt).length;

  return {
    companies: companies.length,
    surfaces: surfaces.length,
    verifiedSurfaces: surfaces.filter((surface) => surface.status === "verified").length,
    candidateSurfaces: surfaces.filter((surface) => surface.status === "candidate").length,
    pendingResolutionCompanies: companies.filter((company) =>
      ["pending", "pending_resolution", "candidate"].includes(company.status),
    ).length,
    rawJobSignals: signals.length,
    jobFingerprints: fingerprints.length,
    activeJobFingerprints: fingerprints.filter((job) => job.status === "active").length,
    neverCheckedSurfaces,
    checkedSurfaces: surfaces.length - neverCheckedSurfaces,
    tierA: tierCounts.A || 0,
    tierB: tierCounts.B || 0,
    tierC: tierCounts.C || 0,
    producingSurfaces: surfaces.filter((surface) => Number(surface.producerScore || 0) >= 50).length,
    missionProducingSurfaces: surfaces.filter((surface) => Number(surface.missionProducerScore || 0) >= 50).length,
    lastCrawlRuns: Array.isArray(memory.crawlRuns) ? memory.crawlRuns.length : 0,
  };
}

module.exports = {
  DEFAULT_MEMORY_PATH,
  DEFAULT_TIER_INTERVAL_HOURS,
  OFFICIAL_ATS_TYPES,
  canonicalCompanyId,
  canonicalUrl,
  companyDomainFromUrl,
  computeSurfaceProducerScore,
  computeSurfaceMissionProducerScore,
  createEmptyMemory,
  getSurfaceTier,
  getMissionSurfaceTier,
  getHost,
  inferSurfaceUrl,
  isOfficialAtsHost,
  isPlatformHost,
  jobFingerprint,
  loadMemory,
  markSurfaceCrawl,
  normalizeDomain,
  readJson,
  recordCrawlRun,
  safeText,
  saveMemory,
  selectDueSurfaces,
  signalIdFor,
  sumRecentCrawls,
  summarizeMemory,
  surfaceIdFor,
  surfaceTierIntervalHours,
  surfaceTierRank,
  surfaceToCompany,
  upsertCompany,
  upsertHiringSurface,
  upsertJobFingerprint,
  upsertRawJobSignal,
  writeJson,
};
