require("dotenv").config();

const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const {
  buildExpansionReport,
  hasSupportedAts,
  normalizeAtsType,
} = require("./build-verified-company-expansion-report");
const {
  buildManualVerificationQueue,
} = require("./build-quality-producer-expansion-plan");
const {
  DEFAULT_MEMORY_PATH,
  loadMemory,
  safeText,
  saveMemory,
  summarizeMemory,
  surfaceIdFor,
  upsertHiringSurface,
  writeJson,
} = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_VERIFY_BATCH_JSON ||
  path.join(REPORTS_DIR, "supply-verification-batch-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_VERIFY_BATCH_MD ||
  path.join(REPORTS_DIR, "supply-verification-batch-latest.md");
const DIFF_JSON =
  process.env.SUPPLY_VERIFY_BATCH_DIFF_JSON ||
  path.join(REPORTS_DIR, "supply-verification-batch-diff-latest.json");
const DIFF_MD =
  process.env.SUPPLY_VERIFY_BATCH_DIFF_MD ||
  path.join(REPORTS_DIR, "supply-verification-batch-diff-latest.md");
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;
const MANUAL_REMOTE_DISCOVERY_JSON =
  process.env.SUPPLY_VERIFY_BATCH_MANUAL_REMOTE_JSON ||
  path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.json");

const DEFAULT_LIMIT = 30;

function boolEnv(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function csvSetEnv(name) {
  return new Set(
    String(process.env[name] || "")
      .split(",")
      .map((item) => safeText(item, 120).toLowerCase())
      .filter(Boolean),
  );
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

function normalizeScope(value = "all") {
  const clean = safeText(value || "all", 80).toLowerCase().replace(/[-\s]+/g, "_");
  if (["queue", "verification_queue", "supported_queue"].includes(clean)) return "queue";
  if (["memory", "memory_verified", "memory_not_live"].includes(clean)) return "memory";
  return "all";
}

function normalizeExistingMode(value = "missing_first") {
  const clean = safeText(value || "missing_first", 80)
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  if (["missing_only", "new_only", "unremembered_only"].includes(clean)) return "missing_only";
  if (["existing_only", "remembered_only"].includes(clean)) return "existing_only";
  if (["existing_first", "remembered_first"].includes(clean)) return "existing_first";
  if (["source_order", "as_is", "none"].includes(clean)) return "source_order";
  return "missing_first";
}

function missionText(candidate = {}) {
  return [
    candidate.name,
    candidate.atsType,
    candidate.atsSlug,
    candidate.careersUrl,
    candidate.source,
    candidate.sourceKind,
    candidate.sourceAction,
    candidate.discoveryEvidence,
    ...(Array.isArray(candidate.sampleJobs)
      ? candidate.sampleJobs.flatMap((job) => [job.title, job.location, job.url, job.posted])
      : []),
  ]
    .map((item) => safeText(item, 1000).toLowerCase())
    .join(" ");
}

function candidateMissionSignals(candidate = {}) {
  const text = missionText(candidate);
  const atsType = normalizeAtsType(candidate.atsType);
  const source = safeText(candidate.source, 160).toLowerCase();
  const sourceKind = safeText(candidate.sourceKind, 160).toLowerCase();
  const sourceAction = safeText(candidate.sourceAction, 160).toLowerCase();
  const remoteConfidence = safeText(candidate.remoteIndiaConfidence, 80).toLowerCase();
  const remotePolicy = safeText(candidate.remotePolicy, 160).toLowerCase();
  const indiaHiring = safeText(candidate.indiaHiring, 160).toLowerCase();
  const reasons = [];
  let score = 0;

  function add(points, reason) {
    score += points;
    reasons.push(reason);
  }

  if (sourceAction.includes("junior") || sourceAction.includes("early")) add(45, "prior_junior_or_early_signal");
  if (sourceAction.includes("producer")) add(30, "prior_producer_signal");
  if (remoteConfidence === "high") add(40, "high_remote_india_confidence");
  else if (remoteConfidence === "medium") add(20, "medium_remote_india_confidence");

  if (remotePolicy === "india_or_global_ok") add(30, "india_or_global_remote_policy");
  if (indiaHiring === "verified") add(25, "verified_india_hiring");
  else if (indiaHiring === "possible") add(10, "possible_india_hiring");

  if (/\bremote\s*[-/( ]?\s*india\b|\bindia\s*[-/( ]?\s*remote\b/.test(text)) add(35, "explicit_remote_india_text");
  if (/\b(global|worldwide|anywhere)\s+remote\b|\bremote\s+(global|worldwide|anywhere)\b/.test(text)) {
    add(18, "global_remote_text");
  }
  if (/\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|gurugram|gurgaon|noida|delhi|chennai)\b/.test(text)) {
    add(18, "india_location_text");
  }

  if (/\b(0\s*-\s*4|0\s*to\s*4|0-4|1\s*-\s*3|1\s*to\s*3|2\s*-\s*4|2\s*to\s*4)\s*(years?|yrs?|yoe)\b/.test(text)) {
    add(45, "explicit_0_4_years_text");
  }
  if (/\b(associate|junior|graduate|new grad|sde\s*(i|1)|software engineer\s*(i|1)|intern|internship)\b/.test(text)) {
    add(35, "early_career_title_text");
  }
  if (/\b(backend|frontend|front-end|full stack|fullstack|software engineer|developer|sde|ai engineer|platform engineer)\b/.test(text)) {
    add(15, "software_role_text");
  }

  if (["keka", "freshteam", "pyjamahr"].includes(atsType)) add(25, "india_startup_ats");
  else if (["workday", "oracle_cloud"].includes(atsType)) add(15, "india_enterprise_ats");
  else if (["ashby", "lever", "greenhouse", "workable", "official_jsonld"].includes(atsType)) {
    add(12, "strong_supported_ats");
  }

  if (/remote-india|global-india|india-exact|junior-producer|platform-official/i.test(source)) {
    add(30, "mission_seed_source");
  }
  if (sourceKind === "exact_seed" || sourceKind === "official_jsonld_seed") add(15, "exact_seed_source");
  if (source === "companyregistry" && remoteConfidence === "unverified" && indiaHiring === "unverified") {
    score -= 25;
    reasons.push("generic_registry_without_india_remote_evidence");
  }
  if (/\b(senior|staff|principal|lead|manager|architect)\b/.test(text)) {
    score -= 25;
    reasons.push("senior_risk_text");
  }

  score += Math.min(25, Math.max(0, Number(candidate.producerScore || 0)) / 4);
  score += Math.min(18, Math.max(0, Number(candidate.remoteIndiaJobs30d || 0)) * 3);
  score += Math.min(18, Math.max(0, Number(candidate.juniorJobs || 0)) * 3);
  score += Math.min(12, Math.max(0, Number(candidate.freshJobs || 0)) * 2);

  return {
    score: Math.round(score),
    reasons: [...new Set(reasons)].slice(0, 6),
  };
}

function candidateSurfaceId(candidate = {}) {
  const atsType = normalizeAtsType(candidate.atsType);
  const atsSlug =
    candidate.atsSlug || (atsType === "official_jsonld" ? candidate.careersUrl || "" : "");
  return surfaceIdFor({
    atsType,
    atsSlug,
    url: candidate.careersUrl || "",
  });
}

function shouldIncludeCandidate(candidate = {}, options = {}) {
  if (!candidate?.name || !hasSupportedAts(candidate)) return false;

  const atsTypes = options.atsTypes || new Set();
  if (atsTypes.size && !atsTypes.has(normalizeAtsType(candidate.atsType))) return false;

  const sourceFilters = options.sources || new Set();
  if (sourceFilters.size) {
    const source = safeText(candidate.source, 120).toLowerCase();
    const sourceKind = safeText(candidate.sourceKind, 120).toLowerCase();
    if (!sourceFilters.has(source) && !sourceFilters.has(sourceKind)) return false;
  }

  const targetFilters = options.targets || new Set();
  if (targetFilters.size) {
    const haystack = [
      candidate.name,
      candidate.atsType,
      candidate.atsSlug,
      candidate.careersUrl,
      candidate.source,
      candidate.sourceKind,
    ]
      .map((item) => safeText(item, 1000).toLowerCase())
      .join(" ");
    if (![...targetFilters].some((target) => haystack.includes(target))) return false;
  }

  const minMissionScore = Number(options.minMissionScore || 0);
  if (minMissionScore > 0 && candidateMissionSignals(candidate).score < minMissionScore) return false;

  return true;
}

function buildCandidatePool(expansionReport = {}, options = {}) {
  const scope = normalizeScope(options.scope);
  const manualQueueRows = buildManualVerificationQueue(options.manualDiscovery || {});
  const queueRows = Array.isArray(expansionReport.queues?.needsNetworkVerification)
    ? [...manualQueueRows, ...expansionReport.queues.needsNetworkVerification]
    : manualQueueRows;

  return queueRows
    .filter((candidate) => {
      const isMemory = candidate.source === "supplyMemory";
      if (scope === "queue") return !isMemory;
      if (scope === "memory") return isMemory;
      return true;
    })
    .filter((candidate) => shouldIncludeCandidate(candidate, options));
}

function isCandidateRemembered(memory, candidate) {
  const id = candidateSurfaceId(candidate);
  return Boolean(id && memory.hiringSurfaces?.[id]);
}

function countCandidateMemoryState(memory, candidates = []) {
  return candidates.reduce(
    (counts, candidate) => {
      if (isCandidateRemembered(memory, candidate)) counts.remembered += 1;
      else counts.missing += 1;
      return counts;
    },
    { remembered: 0, missing: 0 },
  );
}

function prioritizeCandidatePool(memory, candidates = [], existingMode = "missing_first", options = {}) {
  const mode = normalizeExistingMode(existingMode);
  const missionFirst = options.missionFirst !== false;
  const annotated = candidates.map((candidate, index) => ({
    candidate,
    index,
    remembered: isCandidateRemembered(memory, candidate),
    mission: candidateMissionSignals(candidate),
  }));

  const filtered = annotated.filter((row) => {
    if (mode === "missing_only") return !row.remembered;
    if (mode === "existing_only") return row.remembered;
    return true;
  });

  if (mode === "missing_first") {
    filtered.sort((left, right) => {
      if (left.remembered !== right.remembered) return left.remembered ? 1 : -1;
      if (missionFirst && left.mission.score !== right.mission.score) {
        return right.mission.score - left.mission.score;
      }
      return left.index - right.index;
    });
  } else if (mode === "existing_first") {
    filtered.sort((left, right) => {
      if (left.remembered !== right.remembered) return left.remembered ? -1 : 1;
      if (missionFirst && left.mission.score !== right.mission.score) {
        return right.mission.score - left.mission.score;
      }
      return left.index - right.index;
    });
  } else if (mode !== "source_order" && missionFirst) {
    filtered.sort((left, right) => {
      if (left.mission.score !== right.mission.score) return right.mission.score - left.mission.score;
      return left.index - right.index;
    });
  }

  return filtered.map((row) => row.candidate);
}

function candidateNotes(candidate = {}) {
  return [
    `Verification queue: ${candidate.source || "unknown"}`,
    candidate.sourceKind ? `kind=${candidate.sourceKind}` : "",
    candidate.sourceAction ? `action=${candidate.sourceAction}` : "",
    candidate.reason ? `reason=${candidate.reason}` : "",
    candidate.discoveryEvidence || "",
  ]
    .filter(Boolean)
    .join(" | ");
}

function upsertCandidateSurface(memory, candidate, now) {
  const atsType = normalizeAtsType(candidate.atsType);
  const atsSlug =
    candidate.atsSlug || (atsType === "official_jsonld" ? candidate.careersUrl || "" : "");
  const beforeId = candidateSurfaceId(candidate);
  const existing = beforeId ? memory.hiringSurfaces?.[beforeId] : null;
  const priority = Number(candidate.priority || 3);
  const status =
    candidate.source === "supplyMemory"
      ? candidate.status === "verified"
        ? "verified"
        : "candidate"
      : priority <= 1
        ? "watch"
        : "candidate";

  const surface = upsertHiringSurface(
    memory,
    {
      company: candidate.name,
      atsType,
      atsSlug,
      url: candidate.careersUrl || "",
      status,
      priority,
      notes: candidateNotes(candidate),
    },
    { now, sourceType: "verified_company_expansion_queue" },
  );

  return {
    id: surface?.id || beforeId,
    existed: Boolean(existing),
    surface,
  };
}

function selectedToTarget(candidate = {}) {
  return safeText(candidate.atsSlug || candidate.name, 240);
}

function runDiffCrawler(selected, options = {}) {
  if (!selected.length) {
    return {
      attempted: false,
      exitCode: 0,
      reason: "no selected candidates",
      stdout: "",
      stderr: "",
      reportJson: path.relative(process.cwd(), DIFF_JSON),
      reportMd: path.relative(process.cwd(), DIFF_MD),
      summary: null,
    };
  }

  const env = {
    ...process.env,
    SUPPLY_MEMORY_PATH: options.memoryPath || MEMORY_PATH,
    SUPPLY_DIFF_TARGETS: (options.targets || selected.map(selectedToTarget)).filter(Boolean).join(","),
    SUPPLY_DIFF_SURFACE_LIMIT: String(selected.length),
    SUPPLY_DIFF_CONCURRENCY: String(options.concurrency || 4),
    SUPPLY_DIFF_TIERED: "0",
    SUPPLY_DIFF_WRITE_CACHE: options.writeCache ? "1" : "0",
    SUPPLY_DIFF_REPORT_JSON: DIFF_JSON,
    SUPPLY_DIFF_REPORT_MD: DIFF_MD,
  };

  const result = childProcess.spawnSync(
    process.execPath,
    [path.join(process.cwd(), "scripts", "run-supply-diff-crawler.js")],
    {
      cwd: process.cwd(),
      env,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  const diffReport = fs.existsSync(DIFF_JSON)
    ? JSON.parse(fs.readFileSync(DIFF_JSON, "utf8"))
    : null;

  return {
    attempted: true,
    exitCode: result.status ?? 0,
    reason: "",
    stdout: safeText(result.stdout || "", 4000),
    stderr: safeText(result.stderr || "", 4000),
    reportJson: path.relative(process.cwd(), DIFF_JSON),
    reportMd: path.relative(process.cwd(), DIFF_MD),
    summary: diffReport?.summary || null,
  };
}

function buildVerificationBatch(options = {}) {
  const now = new Date().toISOString();
  const limit = Math.max(0, Number(options.limit ?? numberEnv("SUPPLY_VERIFY_BATCH_LIMIT", DEFAULT_LIMIT)));
  const offset = Math.max(0, Number(options.offset ?? numberEnv("SUPPLY_VERIFY_BATCH_OFFSET", 0)));
  const memoryPath = options.memoryPath || MEMORY_PATH;
  const expansionReport = options.expansionReport || buildExpansionReport();
  const manualDiscovery =
    options.manualDiscovery || readJson(options.manualDiscoveryPath || MANUAL_REMOTE_DISCOVERY_JSON, {});
  const memory = loadMemory(memoryPath);
  const before = summarizeMemory(memory);
  const scope = normalizeScope(options.scope || process.env.SUPPLY_VERIFY_BATCH_SCOPE || "queue");
  const existingMode = normalizeExistingMode(
    options.existingMode || process.env.SUPPLY_VERIFY_BATCH_EXISTING_MODE || "missing_first",
  );
  const missionFirst = options.missionFirst ?? boolEnv("SUPPLY_VERIFY_BATCH_MISSION_FIRST", true);
  const candidatePool = buildCandidatePool(expansionReport, {
    scope,
    manualDiscovery,
    atsTypes: options.atsTypes || csvSetEnv("SUPPLY_VERIFY_BATCH_ATS_TYPES"),
    sources: options.sources || csvSetEnv("SUPPLY_VERIFY_BATCH_SOURCES"),
    targets: options.targets || csvSetEnv("SUPPLY_VERIFY_BATCH_TARGETS"),
    minMissionScore:
      options.minMissionScore ?? numberEnv("SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE", 0),
  });
  const poolMemoryState = countCandidateMemoryState(memory, candidatePool);
  const prioritizedPool = prioritizeCandidatePool(memory, candidatePool, existingMode, { missionFirst });
  const selected = prioritizedPool.slice(offset, offset + limit);

  const rows = selected.map((candidate) => {
    const upsert = upsertCandidateSurface(memory, candidate, now);
    const mission = candidateMissionSignals(candidate);
    return {
      name: candidate.name,
      atsType: normalizeAtsType(candidate.atsType),
      atsSlug: candidate.atsSlug || "",
      careersUrl: candidate.careersUrl || "",
      source: candidate.source || "",
      sourceKind: candidate.sourceKind || "",
      sourceAction: candidate.sourceAction || "",
      reason: candidate.reason || "",
      surfaceId: upsert.id || "",
      existed: upsert.existed,
      status: upsert.surface?.status || "",
      target: upsert.id || selectedToTarget(candidate),
      sourceTarget: selectedToTarget(candidate),
      missionScore: mission.score,
      missionReasons: mission.reasons,
    };
  });

  const saved = saveMemory(memory, memoryPath);
  const after = summarizeMemory(saved);
  const crawl = options.crawl ?? boolEnv("SUPPLY_VERIFY_BATCH_CRAWL", false);
  const diff = crawl
    ? runDiffCrawler(selected, {
        memoryPath,
        targets: rows.map((row) => row.surfaceId).filter(Boolean),
        concurrency: options.concurrency || numberEnv("SUPPLY_VERIFY_BATCH_CONCURRENCY", 4),
        writeCache: options.writeCache ?? boolEnv("SUPPLY_VERIFY_BATCH_WRITE_CACHE", false),
      })
    : {
        attempted: false,
        exitCode: 0,
        reason: "SUPPLY_VERIFY_BATCH_CRAWL is not enabled",
        stdout: "",
        stderr: "",
        reportJson: path.relative(process.cwd(), DIFF_JSON),
        reportMd: path.relative(process.cwd(), DIFF_MD),
        summary: null,
      };

  return {
    generatedAt: now,
    rule:
      "Controlled verification batch. It converts supported supply:500 queue rows and manual/API official ATS leads into supply-memory official surfaces, optionally crawls only that batch, and never sends Telegram.",
    config: {
      limit,
      offset,
      scope,
      existingMode,
      missionFirst,
      minMissionScore: options.minMissionScore ?? numberEnv("SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE", 0),
      crawl,
      writeCache: options.writeCache ?? boolEnv("SUPPLY_VERIFY_BATCH_WRITE_CACHE", false),
      memoryPath: path.relative(process.cwd(), memoryPath),
      manualRemoteDiscoveryPath: path.relative(process.cwd(), options.manualDiscoveryPath || MANUAL_REMOTE_DISCOVERY_JSON),
    },
    before,
    after,
    summary: {
      candidatePool: candidatePool.length,
      candidatePoolRemembered: poolMemoryState.remembered,
      candidatePoolMissing: poolMemoryState.missing,
      selected: selected.length,
      surfacesAdded: Math.max(0, after.surfaces - before.surfaces),
      companiesAdded: Math.max(0, after.companies - before.companies),
      alreadyRemembered: rows.filter((row) => row.existed).length,
      newlyRemembered: rows.filter((row) => !row.existed).length,
      diffStrongMatches: diff.summary?.strongMatches || 0,
      diffRemoteStrongMatches: diff.summary?.remoteStrongMatches || 0,
      diffCacheSaved: diff.summary?.cacheSavedJobs || 0,
      diffJobsFetched: diff.summary?.jobsFetched || 0,
      selectedMissionScoreAvg: rows.length
        ? Math.round(rows.reduce((sum, row) => sum + Number(row.missionScore || 0), 0) / rows.length)
        : 0,
      selectedMissionScoreMax: rows.reduce((max, row) => Math.max(max, Number(row.missionScore || 0)), 0),
    },
    selected: rows,
    diff,
    nextCommands: [
      "npm.cmd run supply:verify:batch",
      "SUPPLY_VERIFY_BATCH_CRAWL=1 npm.cmd run supply:verify:batch",
      "npm.cmd run supply:500",
    ],
  };
}

function table(headers, rows) {
  if (!rows.length) return "_None._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map((value) => String(value ?? "").replace(/\|/g, "\\|")).join(" | ")} |`),
  ].join("\n");
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Supply Verification Batch",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Candidate pool: ${s.candidatePool || 0}`,
    `- Candidate pool already remembered: ${s.candidatePoolRemembered || 0}`,
    `- Candidate pool missing from memory: ${s.candidatePoolMissing || 0}`,
    `- Selected this batch: ${s.selected || 0}`,
    `- Surfaces added to memory: ${s.surfacesAdded || 0}`,
    `- Companies added to memory: ${s.companiesAdded || 0}`,
    `- Already remembered: ${s.alreadyRemembered || 0}`,
    `- Newly remembered: ${s.newlyRemembered || 0}`,
    `- Diff jobs fetched: ${s.diffJobsFetched || 0}`,
    `- Diff strong matches: ${s.diffStrongMatches || 0}`,
    `- Diff remote strong matches: ${s.diffRemoteStrongMatches || 0}`,
    `- Diff cache saved: ${s.diffCacheSaved || 0}`,
    "",
    "## Selected",
    "",
    table(
      ["Company", "ATS", "Source", "Status", "Remembered"],
      (report.selected || []).slice(0, 50).map((row) => [
        row.name,
        row.atsType,
        row.source,
        row.status,
        row.existed ? "existing" : "new",
      ]),
    ),
    "",
    "## Mission Selection",
    "",
    `- Mission-first selection: ${report.config?.missionFirst ? "yes" : "no"}`,
    `- Selected mission score avg/max: ${s.selectedMissionScoreAvg || 0}/${s.selectedMissionScoreMax || 0}`,
    "",
    table(
      ["Company", "Score", "Reasons"],
      (report.selected || []).slice(0, 25).map((row) => [
        row.name,
        row.missionScore || 0,
        (row.missionReasons || []).join(", "),
      ]),
    ),
    "",
    "## Diff",
    "",
    `- Attempted: ${report.diff?.attempted ? "yes" : "no"}`,
    `- Exit code: ${report.diff?.exitCode ?? 0}`,
    `- Reason: ${report.diff?.reason || "none"}`,
    `- JSON: ${report.diff?.reportJson || ""}`,
    `- Markdown: ${report.diff?.reportMd || ""}`,
    "",
    "## Next Move",
    "",
    "- Run with crawl enabled for the selected batch when you want live verification.",
    "- Rerun `npm.cmd run supply:500` after crawls to surface only proven promotion candidates.",
    "- Promote only producers that survive official fetch, India, freshness, role, and 0-4 gates.",
  ];

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function main() {
  const report = buildVerificationBatch();
  writeReport(report);
  console.log("Supply verification batch ok.");
  console.log(`Selected: ${report.summary.selected}`);
  console.log(`Surfaces added: ${report.summary.surfacesAdded}`);
  console.log(`Diff strong: ${report.summary.diffStrongMatches}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildCandidatePool,
  buildMarkdown,
  buildVerificationBatch,
  candidateSurfaceId,
  candidateMissionSignals,
  countCandidateMemoryState,
  isCandidateRemembered,
  normalizeExistingMode,
  prioritizeCandidatePool,
  shouldIncludeCandidate,
};
