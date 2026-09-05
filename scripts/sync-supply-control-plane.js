require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const {
  DEFAULT_MEMORY_PATH,
  canonicalUrl,
  readJson,
  safeText,
  summarizeMemory,
  writeJson,
} = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DEFAULT_JSON = path.join(REPORTS_DIR, "supply-control-plane-sync-latest.json");
const DEFAULT_MD = path.join(REPORTS_DIR, "supply-control-plane-sync-latest.md");

const MEMORY_PATH = process.env.SUPPLY_CONTROL_PLANE_MEMORY_PATH || DEFAULT_MEMORY_PATH;
const OUTPUT_JSON = process.env.SUPPLY_CONTROL_PLANE_SYNC_JSON || DEFAULT_JSON;
const OUTPUT_MD = process.env.SUPPLY_CONTROL_PLANE_SYNC_MD || DEFAULT_MD;
const BATCH_SIZE = Math.max(1, Number(process.env.SUPPLY_CONTROL_PLANE_SYNC_BATCH_SIZE || 200));
const FINGERPRINT_LIMIT = Math.max(
  0,
  Number(process.env.SUPPLY_CONTROL_PLANE_FINGERPRINT_LIMIT || 0),
);

function boolEnv(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

const WRITE_DB = boolEnv("SUPPLY_CONTROL_PLANE_SYNC_WRITE", false);

function getSupabaseConfig(env = process.env) {
  const url = env.SUPABASE_URL?.replace(/\/$/, "");
  const key = env.SUPABASE_KEY;
  return { url, key, configured: Boolean(url && key) };
}

function sha1(value = "") {
  return crypto.createHash("sha1").update(String(value || "")).digest("hex");
}

function arrayText(value = []) {
  return [...new Set((Array.isArray(value) ? value : [value]).map((item) => safeText(item, 240)).filter(Boolean))];
}

function isoOrNull(value = "") {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function dateOnly(value = new Date().toISOString()) {
  return (isoOrNull(value) || new Date().toISOString()).slice(0, 10);
}

function numberValue(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function jsonValue(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return value;
}

function domainFromUrl(url = "") {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch (_error) {
    return "";
  }
}

function normalizedUrl(value = "") {
  const clean = canonicalUrl(value);
  try {
    const parsed = new URL(clean);
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|igshid|ref|source)/i.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch (_error) {
    return clean;
  }
}

function companyRow(company = {}) {
  const companyKey = safeText(company.id || company.companyKey || company.companyId, 300);
  return {
    company_key: companyKey,
    memory_company_id: companyKey,
    name: safeText(company.name || company.company || company.companyName, 220) || companyKey,
    canonical_domain: safeText(company.canonicalDomain || company.domain, 240) || null,
    aliases: arrayText(company.aliases),
    status: safeText(company.status || "candidate", 80),
    source_types: arrayText(company.sourceTypes),
    first_seen_at: isoOrNull(company.firstSeenAt),
    last_seen_at: isoOrNull(company.lastSeenAt),
    last_checked_at: isoOrNull(company.lastCheckedAt),
    last_new_job_at: isoOrNull(company.lastNewJobAt),
    check_count: numberValue(company.checkCount),
    fail_reason: safeText(company.failReason, 500) || null,
    notes: safeText(company.notes, 2000) || null,
    metadata: {
      migratedFrom: "data/supply-memory/state.json",
    },
  };
}

function surfaceRow(surface = {}) {
  const surfaceKey = safeText(surface.id || surface.surfaceKey, 300);
  const url = safeText(surface.url, 1000);
  return {
    surface_key: surfaceKey,
    memory_surface_id: surfaceKey,
    company_key: safeText(surface.companyId || surface.companyKey, 300) || null,
    company_name: safeText(surface.companyName || surface.company || surface.name, 220) || "Unknown",
    ats_type: safeText(surface.atsType || "unknown", 80).toLowerCase(),
    ats_slug: safeText(surface.atsSlug, 1000) || null,
    url,
    normalized_url: url ? normalizedUrl(url) : null,
    status: safeText(surface.status || "candidate", 80),
    registry_status: safeText(surface.registryStatus, 80) || null,
    priority: numberValue(surface.priority, 3),
    source_types: arrayText(surface.sourceTypes),
    remote_policy: safeText(surface.remotePolicy, 200) || null,
    india_hiring: safeText(surface.indiaHiring, 200) || null,
    first_seen_at: isoOrNull(surface.firstSeenAt),
    last_seen_at: isoOrNull(surface.lastSeenAt),
    last_checked_at: isoOrNull(surface.lastCheckedAt),
    last_new_job_at: isoOrNull(surface.lastNewJobAt),
    last_qualified_job_at: isoOrNull(surface.lastQualifiedJobAt),
    last_mission_job_at: isoOrNull(surface.lastMissionJobAt),
    check_count: numberValue(surface.checkCount),
    fail_reason: safeText(surface.failReason, 500) || null,
    last_job_count: numberValue(surface.lastJobCount),
    last_strong_match_count: numberValue(surface.lastStrongMatchCount),
    last_remote_strong_match_count: numberValue(surface.lastRemoteStrongMatchCount),
    last_cache_eligible_count: numberValue(surface.lastCacheEligibleCount),
    last_remote_early_career_job_count: numberValue(surface.lastRemoteEarlyCareerJobCount),
    last_mission_remote_india_job_count: numberValue(surface.lastMissionRemoteIndiaJobCount),
    last_explicit_experience_fit_job_count: numberValue(surface.lastExplicitExperienceFitJobCount),
    last_fresh_48h_mission_job_count: numberValue(surface.lastFresh48hMissionJobCount),
    last_mission_strong_match_count: numberValue(surface.lastMissionStrongMatchCount),
    jobs_seen_30d: numberValue(surface.jobsSeen30d),
    qualified_jobs_30d: numberValue(surface.qualifiedJobs30d),
    remote_india_jobs_30d: numberValue(surface.remoteIndiaJobs30d),
    new_jobs_30d: numberValue(surface.newJobs30d),
    remote_early_career_jobs_30d: numberValue(surface.remoteEarlyCareerJobs30d),
    mission_remote_india_jobs_30d: numberValue(surface.missionRemoteIndiaJobs30d),
    explicit_experience_fit_jobs_30d: numberValue(surface.explicitExperienceFitJobs30d),
    fresh_48h_mission_jobs_30d: numberValue(surface.fresh48hMissionJobs30d),
    mission_strong_matches_30d: numberValue(surface.missionStrongMatches30d),
    producer_score: numberValue(surface.producerScore),
    mission_producer_score: numberValue(surface.missionProducerScore),
    tier: safeText(surface.tier || "C", 8),
    mission_tier: safeText(surface.missionTier || "C", 8),
    consecutive_empty_checks: numberValue(surface.consecutiveEmptyChecks),
    consecutive_mission_empty_checks: numberValue(surface.consecutiveMissionEmptyChecks),
    recent_crawls: Array.isArray(surface.recentCrawls) ? surface.recentCrawls : [],
    proof: {
      lastJobCount: numberValue(surface.lastJobCount),
      lastStrongMatchCount: numberValue(surface.lastStrongMatchCount),
      lastRemoteStrongMatchCount: numberValue(surface.lastRemoteStrongMatchCount),
      lastMissionStrongMatchCount: numberValue(surface.lastMissionStrongMatchCount),
    },
    notes: safeText(surface.notes, 2000) || null,
    metadata: {
      migratedFrom: "data/supply-memory/state.json",
    },
  };
}

function producerScoreRow(surface = {}, generatedAt = new Date().toISOString()) {
  return {
    surface_key: safeText(surface.id || surface.surfaceKey, 300),
    score_date: dateOnly(generatedAt),
    producer_score: numberValue(surface.producerScore),
    mission_producer_score: numberValue(surface.missionProducerScore),
    tier: safeText(surface.tier || "C", 8),
    mission_tier: safeText(surface.missionTier || "C", 8),
    jobs_seen_30d: numberValue(surface.jobsSeen30d),
    qualified_jobs_30d: numberValue(surface.qualifiedJobs30d),
    remote_india_jobs_30d: numberValue(surface.remoteIndiaJobs30d),
    new_jobs_30d: numberValue(surface.newJobs30d),
    mission_remote_india_jobs_30d: numberValue(surface.missionRemoteIndiaJobs30d),
    explicit_experience_fit_jobs_30d: numberValue(surface.explicitExperienceFitJobs30d),
    fresh_48h_mission_jobs_30d: numberValue(surface.fresh48hMissionJobs30d),
    mission_strong_matches_30d: numberValue(surface.missionStrongMatches30d),
    last_checked_at: isoOrNull(surface.lastCheckedAt),
    last_mission_job_at: isoOrNull(surface.lastMissionJobAt),
    evidence: {
      status: surface.status || "",
      lastQualifiedJobAt: surface.lastQualifiedJobAt || "",
      lastNewJobAt: surface.lastNewJobAt || "",
      sourceTypes: arrayText(surface.sourceTypes),
    },
  };
}

function fingerprintRow(job = {}) {
  const fingerprintKey = safeText(job.id || job.fingerprint || job.fingerprintKey, 300);
  return {
    fingerprint_key: fingerprintKey,
    fingerprint_basis: safeText(job.fingerprintBasis, 1000) || null,
    surface_key: safeText(job.surfaceId || job.surfaceKey, 300) || null,
    company: safeText(job.company, 220) || null,
    title: safeText(job.title, 320) || null,
    location: safeText(job.location, 320) || null,
    url: safeText(job.url, 1000),
    source: safeText(job.source, 180) || null,
    posted_at: isoOrNull(job.posted),
    first_seen_at: isoOrNull(job.firstSeenAt),
    last_seen_at: isoOrNull(job.lastSeenAt),
    last_run_key: safeText(job.lastRunId, 300) || null,
    status: safeText(job.status || "active", 80),
    times_seen: numberValue(job.timesSeen, 1),
    last_verdict: jsonValue(job.lastVerdict, {}),
    metadata: {
      migratedFrom: "data/supply-memory/state.json",
    },
  };
}

function discoveredJobRowFromSignal(signal = {}) {
  const key = safeText(signal.id || signal.signalId || `signal:${sha1(signal.url || signal.sourceUrl || signal.company)}`, 300);
  const url = safeText(signal.url || signal.sourceUrl, 1000);
  const decision = safeText(signal.decision || "discovered", 120);
  const surfaceKey = safeText(signal.surfaceId || signal.surfaceKey, 300);
  return {
    discovered_job_key: key,
    fingerprint_key: safeText(signal.fingerprint, 300) || null,
    surface_key: surfaceKey || null,
    company: safeText(signal.company || signal.companyName, 220) || null,
    title: safeText(signal.title, 320) || null,
    location: safeText(signal.location, 320) || null,
    url,
    source: safeText(signal.source, 180) || null,
    source_url: safeText(signal.sourceUrl, 1000) || null,
    source_query: safeText(signal.sourceQuery, 1000) || null,
    platform: safeText(signal.platform || signal.sourceType, 120) || null,
    ats_type: safeText(signal.atsType, 80) || null,
    ats_slug: safeText(signal.atsSlug, 1000) || null,
    posted_at: isoOrNull(signal.possiblePostedAt || signal.posted),
    first_seen_at: isoOrNull(signal.discoveredAt || signal.firstSeenAt),
    last_seen_at: isoOrNull(signal.lastSeenAt),
    discovery_status: decision,
    resolution_status: surfaceKey ? "resolved_official_source" : "needs_resolution",
    india_status: null,
    remote_scope: null,
    role_type: null,
    level: null,
    experience_min: null,
    experience_max: null,
    score: numberValue(signal.officialConfidence || signal.score || signal.missionScore),
    rejection_reason: safeText(signal.rejectReason, 500) || null,
    verdict: {
      decision,
      rejectReason: signal.rejectReason || "",
      officialConfidence: signal.officialConfidence || 0,
    },
    raw: {
      sourceKind: "raw_job_signal",
      notes: safeText(signal.notes, 3000),
    },
  };
}

function discoveredJobRowFromFingerprint(job = {}) {
  const fingerprintKey = safeText(job.id || job.fingerprint || job.fingerprintKey, 300);
  const verdict = job.lastVerdict && typeof job.lastVerdict === "object" ? job.lastVerdict : {};
  const rejectionReason = safeText(verdict.rejectionReason, 500);
  const sourcePostedAt = verdict.sourcePostedAt || job.posted;
  return {
    discovered_job_key: fingerprintKey,
    fingerprint_key: fingerprintKey,
    surface_key: safeText(job.surfaceId || job.surfaceKey, 300) || null,
    company: safeText(job.company, 220) || null,
    title: safeText(job.title, 320) || null,
    location: safeText(job.location, 320) || null,
    url: safeText(job.url, 1000),
    source: safeText(job.source, 180) || null,
    source_url: safeText(job.url, 1000) || null,
    source_query: null,
    platform: null,
    ats_type: null,
    ats_slug: null,
    posted_at: isoOrNull(sourcePostedAt),
    first_seen_at: isoOrNull(job.firstSeenAt),
    last_seen_at: isoOrNull(job.lastSeenAt),
    discovery_status: "fingerprinted",
    resolution_status: job.surfaceId ? "resolved_official_source" : "unknown_source",
    india_status: safeText(verdict.locationStatus, 120) || null,
    remote_scope: safeText(verdict.remoteScope, 120) || null,
    role_type: safeText(verdict.role || verdict.roleType, 120) || null,
    level: safeText(verdict.experience || verdict.experienceFitStatus, 120) || null,
    experience_min: null,
    experience_max: null,
    score: verdict.score === undefined ? null : numberValue(verdict.score),
    rejection_reason: rejectionReason || null,
    verdict,
    raw: {
      sourceKind: "job_fingerprint",
      fingerprintBasis: safeText(job.fingerprintBasis, 1000),
    },
  };
}

function jobVerdictRow(job = {}) {
  const fingerprintKey = safeText(job.id || job.fingerprint || job.fingerprintKey, 300);
  const verdict = job.lastVerdict && typeof job.lastVerdict === "object" ? job.lastVerdict : {};
  if (!fingerprintKey || !Object.keys(verdict).length) return null;
  const passed = Boolean(verdict.strongMatch || verdict.profileFit);
  const rejectionReason = safeText(verdict.rejectionReason, 500);
  return {
    verdict_key: `${fingerprintKey}:latest`,
    discovered_job_key: fingerprintKey,
    fingerprint_key: fingerprintKey,
    surface_key: safeText(job.surfaceId || job.surfaceKey, 300) || null,
    stage: "official_job_gate",
    passed,
    status: passed ? "passed" : "rejected",
    score: verdict.score === undefined ? null : numberValue(verdict.score),
    lane: safeText(verdict.tier || verdict.lane, 120) || null,
    rejection_reason: rejectionReason || null,
    evidence: verdict,
    evaluated_at: isoOrNull(job.lastSeenAt) || new Date().toISOString(),
  };
}

function crawlRunRow(run = {}) {
  const basis = run.id || `${run.startedAt || ""}|${run.finishedAt || ""}|${run.surfaceId || ""}`;
  return {
    run_key: safeText(run.id || `crawl:${sha1(basis).slice(0, 20)}`, 300),
    surface_key: safeText(run.surfaceId || run.surfaceKey, 300) || null,
    run_type: safeText(run.runType || run.type || "diff_crawl", 120),
    status: safeText(run.status || "ok", 80),
    started_at: isoOrNull(run.startedAt),
    finished_at: isoOrNull(run.finishedAt),
    selected_tier: safeText(run.selectedTier, 8) || null,
    selected_mission_tier: safeText(run.selectedMissionTier, 8) || null,
    mission_first: Boolean(run.missionFirst),
    surfaces_checked: numberValue(run.surfacesChecked),
    jobs_fetched: numberValue(run.jobsFetched),
    new_jobs: numberValue(run.newJobs),
    strong_matches: numberValue(run.strongMatches),
    remote_strong_matches: numberValue(run.remoteStrongMatches),
    mission_strong_matches: numberValue(run.missionStrongMatches),
    cache_jobs_saved: numberValue(run.cacheJobsSaved),
    error: safeText(run.error || run.failReason, 1000) || null,
    config: jsonValue(run.config, {}),
    counts: jsonValue(run.counts, {}),
    report_paths: jsonValue(run.reportPaths, {}),
  };
}

function sourceResolutionRow(signal = {}) {
  const url = safeText(signal.sourceUrl || signal.url, 1000);
  const decision = safeText(signal.decision, 120);
  return {
    queue_key: safeText(signal.id || signal.signalId || `signal:${sha1(url || signal.company)}`, 300),
    lead_company: safeText(signal.company || signal.companyName, 220) || "Unknown",
    lead_domain: domainFromUrl(url) || null,
    lead_url: url || null,
    lead_source: safeText(signal.source, 180) || null,
    platform: safeText(signal.platform || signal.sourceType, 120) || null,
    role_title: safeText(signal.title, 320) || null,
    location_hint: safeText(signal.location, 320) || null,
    status: decision === "official_ats_candidate" ? "official_candidate" : "candidate",
    action: signal.surfaceId ? "verify_resolved_surface" : "resolve_official_source",
    priority_score: numberValue(signal.officialConfidence),
    mission_score: numberValue(signal.missionScore || signal.priorityScore),
    resolved_surface_key: safeText(signal.surfaceId, 300) || null,
    reject_reason: safeText(signal.rejectReason, 500) || null,
    evidence: {
      sourceQuery: signal.sourceQuery || "",
      possiblePostedAt: signal.possiblePostedAt || "",
      atsType: signal.atsType || "",
      atsSlug: signal.atsSlug || "",
      notes: safeText(signal.notes, 3000),
    },
    attempts: numberValue(signal.attempts),
    last_attempt_at: isoOrNull(signal.lastAttemptAt),
    next_attempt_at: isoOrNull(signal.nextAttemptAt),
  };
}

function filterRows(rows = [], key) {
  const seen = new Set();
  return rows.filter((row) => {
    const value = safeText(row[key], 300);
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function buildSyncPayloads({ memory, generatedAt = new Date().toISOString(), fingerprintLimit = FINGERPRINT_LIMIT } = {}) {
  const companies = filterRows(Object.values(memory.companyEntities || {}).map(companyRow), "company_key");
  const surfaces = filterRows(Object.values(memory.hiringSurfaces || {}).map(surfaceRow), "surface_key");
  const producerScores = filterRows(
    Object.values(memory.hiringSurfaces || {}).map((surface) => producerScoreRow(surface, generatedAt)),
    "surface_key",
  );
  const fingerprintsSource = Object.values(memory.jobFingerprints || {});
  const fingerprints = filterRows(
    (fingerprintLimit ? fingerprintsSource.slice(0, fingerprintLimit) : fingerprintsSource).map(fingerprintRow),
    "fingerprint_key",
  );
  const discoveredJobs = filterRows(
    [
      ...Object.values(memory.rawJobSignals || {}).map(discoveredJobRowFromSignal),
      ...(fingerprintLimit ? fingerprintsSource.slice(0, fingerprintLimit) : fingerprintsSource).map(discoveredJobRowFromFingerprint),
    ],
    "discovered_job_key",
  );
  const jobVerdicts = filterRows(
    (fingerprintLimit ? fingerprintsSource.slice(0, fingerprintLimit) : fingerprintsSource)
      .map(jobVerdictRow)
      .filter(Boolean),
    "verdict_key",
  );
  const crawlRuns = filterRows((Array.isArray(memory.crawlRuns) ? memory.crawlRuns : []).map(crawlRunRow), "run_key");
  const sourceQueue = filterRows(Object.values(memory.rawJobSignals || {}).map(sourceResolutionRow), "queue_key");

  return {
    supply_companies: companies,
    supply_hiring_surfaces: surfaces,
    supply_producer_scores: producerScores,
    supply_job_fingerprints: fingerprints,
    supply_discovered_jobs: discoveredJobs,
    supply_job_verdicts: jobVerdicts,
    supply_crawl_runs: crawlRuns,
    supply_source_resolution_queue: sourceQueue,
  };
}

function supabaseHeaders(key, prefer) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function upsertRows(table, rows, conflict, config) {
  const result = { table, attempted: false, rows: rows.length, batches: 0, error: "" };
  if (!rows.length) return result;
  result.attempted = true;

  for (let index = 0; index < rows.length; index += BATCH_SIZE) {
    const batch = rows.slice(index, index + BATCH_SIZE);
    const response = await fetch(`${config.url}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflict)}`, {
      method: "POST",
      headers: supabaseHeaders(config.key, "resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify(batch),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(text || `Supabase upsert failed for ${table}`);
    }
    result.batches += 1;
  }

  return result;
}

async function syncPayloads(payloads, config = getSupabaseConfig()) {
  const results = [];
  results.push(await upsertRows("supply_companies", payloads.supply_companies, "company_key", config));
  results.push(await upsertRows("supply_hiring_surfaces", payloads.supply_hiring_surfaces, "surface_key", config));
  results.push(await upsertRows("supply_producer_scores", payloads.supply_producer_scores, "surface_key,score_date", config));
  results.push(await upsertRows("supply_job_fingerprints", payloads.supply_job_fingerprints, "fingerprint_key", config));
  results.push(await upsertRows("supply_discovered_jobs", payloads.supply_discovered_jobs, "discovered_job_key", config));
  results.push(await upsertRows("supply_job_verdicts", payloads.supply_job_verdicts, "verdict_key", config));
  results.push(await upsertRows("supply_crawl_runs", payloads.supply_crawl_runs, "run_key", config));
  results.push(await upsertRows("supply_source_resolution_queue", payloads.supply_source_resolution_queue, "queue_key", config));
  return results;
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Supply Control Plane Sync",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Mirrors existing supply memory into Supabase control-plane tables. It does not send Telegram, does not write raw platform jobs into job_cache, and does not change ProductCompanyRadar.",
    "",
    "## Summary",
    "",
    `- Write DB: ${report.config?.writeDb ? "yes" : "no"}`,
    `- Supabase configured: ${report.config?.supabaseConfigured ? "yes" : "no"}`,
    `- Memory companies/surfaces/fingerprints: ${report.memorySummary?.companies || 0}/${report.memorySummary?.surfaces || 0}/${report.memorySummary?.jobFingerprints || 0}`,
    `- Payload companies: ${report.payloadCounts?.supply_companies || 0}`,
    `- Payload surfaces: ${report.payloadCounts?.supply_hiring_surfaces || 0}`,
    `- Payload producer scores: ${report.payloadCounts?.supply_producer_scores || 0}`,
    `- Payload fingerprints: ${report.payloadCounts?.supply_job_fingerprints || 0}`,
    `- Payload discovered jobs: ${report.payloadCounts?.supply_discovered_jobs || 0}`,
    `- Payload job verdicts: ${report.payloadCounts?.supply_job_verdicts || 0}`,
    `- Payload crawl runs: ${report.payloadCounts?.supply_crawl_runs || 0}`,
    `- Payload resolution queue rows: ${report.payloadCounts?.supply_source_resolution_queue || 0}`,
    `- Skipped reason: ${report.skippedReason || "none"}`,
    "",
    "## Tables",
    "",
  ];

  for (const row of report.upserts || []) {
    lines.push(`- ${row.table}: rows=${row.rows}, batches=${row.batches}, attempted=${row.attempted ? "yes" : "no"}`);
  }

  lines.push(
    "",
    "## Next Move",
    "",
    "- Apply `SUPABASE_SUPPLY_CONTROL_PLANE_SCHEMA.sql` in Supabase.",
    "- Run this command in dry-run mode first.",
    "- Enable `SUPPLY_CONTROL_PLANE_SYNC_WRITE=1` only after the schema exists.",
    "- Keep delivery on the current path until DB mirror counts match the JSON/report counts.",
  );

  return `${lines.join("\n")}\n`;
}

async function buildReport({ memory = readJson(MEMORY_PATH, {}), writeDb = WRITE_DB, config = getSupabaseConfig() } = {}) {
  const generatedAt = new Date().toISOString();
  const payloads = buildSyncPayloads({ memory, generatedAt });
  const payloadCounts = Object.fromEntries(
    Object.entries(payloads).map(([table, rows]) => [table, rows.length]),
  );
  const report = {
    generatedAt,
    activeDeliveryChanged: false,
    config: {
      memoryPath: path.relative(process.cwd(), MEMORY_PATH),
      outputJson: path.relative(process.cwd(), OUTPUT_JSON),
      outputMd: path.relative(process.cwd(), OUTPUT_MD),
      writeDb,
      supabaseConfigured: config.configured,
      fingerprintLimit: FINGERPRINT_LIMIT || "all",
      batchSize: BATCH_SIZE,
    },
    memorySummary: summarizeMemory(memory),
    payloadCounts,
    upserts: [],
    skippedReason: "",
  };

  if (!writeDb) {
    report.skippedReason = "dry_run";
    return report;
  }

  if (!config.configured) {
    report.skippedReason = "missing_supabase_config";
    return report;
  }

  report.upserts = await syncPayloads(payloads, config);
  return report;
}

async function main() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const report = await buildReport();
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Supply control plane sync complete.");
  console.log(`Write DB: ${report.config.writeDb ? "yes" : "no"}`);
  console.log(`Skipped reason: ${report.skippedReason || "none"}`);
  console.log(`Surfaces payload: ${report.payloadCounts.supply_hiring_surfaces}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  buildReport,
  buildSyncPayloads,
  companyRow,
  crawlRunRow,
  discoveredJobRowFromFingerprint,
  discoveredJobRowFromSignal,
  fingerprintRow,
  jobVerdictRow,
  producerScoreRow,
  sourceResolutionRow,
  surfaceRow,
  syncPayloads,
};
