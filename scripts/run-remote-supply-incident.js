require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.REMOTE_SUPPLY_INCIDENT_JSON ||
  path.join(REPORTS_DIR, "remote-supply-incident-latest.json");
const OUTPUT_MD =
  process.env.REMOTE_SUPPLY_INCIDENT_MD ||
  path.join(REPORTS_DIR, "remote-supply-incident-latest.md");

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function safeText(value = "", limit = 5000) {
  return String(value || "").replace(/\s+$/g, "").slice(0, limit);
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function rel(filePath) {
  return path.relative(process.cwd(), filePath);
}

function runStage(name, scriptPath, env = {}) {
  const startedAt = new Date();
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...env,
    },
    encoding: "utf8",
    maxBuffer: 30 * 1024 * 1024,
    windowsHide: true,
  });
  const finishedAt = new Date();

  return {
    name,
    command: `${process.execPath} ${scriptPath}`,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    exitCode: result.status ?? 0,
    signal: result.signal || "",
    ok: (result.status ?? 0) === 0,
    stdout: safeText(result.stdout, 5000),
    stderr: safeText(result.stderr, 5000),
  };
}

function getSafeGrowthSummary() {
  const report = readJson(path.join(REPORTS_DIR, "quality-producer-safe-growth-latest.json"));
  return {
    decision: report.decision || "missing",
    crawlTargetsSelected: Number(report.targets?.crawlTargetsSelected || 0),
    crawlLimit: Number(report.targets?.crawlLimit || 0),
    verifyTargetsSelected: Number(report.targets?.verificationTargetsSelected || 0),
    producerSurfacesChecked: Number(report.summary?.diff?.surfacesChecked || 0),
    producerJobsFetched: Number(report.summary?.diff?.jobsFetched || 0),
    producerStrongMatches: Number(report.summary?.diff?.strongMatches || 0),
    producerRemoteStrongMatches: Number(report.summary?.diff?.remoteStrongMatches || 0),
    verificationSelected: Number(report.summary?.verification?.selected || 0),
    verificationNewlyRemembered: Number(report.summary?.verification?.newlyRemembered || 0),
    verificationJobsFetched: Number(report.summary?.verification?.diffJobsFetched || 0),
    verificationStrongMatches: Number(report.summary?.verification?.diffStrongMatches || 0),
    verificationRemoteStrongMatches: Number(report.summary?.verification?.diffRemoteStrongMatches || 0),
    missionStatus: report.summary?.proof?.status || "missing",
    missionNewToday: Number(report.summary?.proof?.missionNewToday || 0),
    missionFreshWindow: Number(report.summary?.proof?.missionFreshWindow || 0),
    missionRemoteFirstStrong: Number(report.summary?.proof?.remoteFirstStrong || 0),
    missionExplicitRemoteStrong: Number(report.summary?.proof?.explicitRemoteIndiaStrong || 0),
    bottlenecks: Array.isArray(report.summary?.proof?.bottlenecks)
      ? report.summary.proof.bottlenecks
      : [],
  };
}

function getDiffSummary() {
  const report = readJson(path.join(REPORTS_DIR, "quality-producer-diff-latest.json"));
  const summary = report.summary || {};
  return {
    surfacesChecked: Number(summary.surfacesChecked || 0),
    jobsFetched: Number(summary.jobsFetched || 0),
    newFingerprints: Number(summary.newFingerprints || 0),
    indiaValidJobs: Number(summary.indiaValidJobs || 0),
    postedFreshJobs: Number(summary.postedFreshJobs || 0),
    firstSeenFreshJobs: Number(summary.firstSeenFreshJobs || 0),
    zeroToFourProfileFitJobs: Number(summary.zeroToFourProfileFitJobs || summary.profileFitJobs || 0),
    strongMatches: Number(summary.strongMatches || 0),
    remoteStrongMatches: Number(summary.remoteStrongMatches || 0),
    missionRemoteIndiaJobs: Number(summary.missionRemoteIndiaJobs || 0),
    explicitExperienceFitJobs: Number(summary.explicitExperienceFitJobs || 0),
    freshMissionJobs: Number(summary.fresh48hMissionJobs || 0),
    missionFreshWindowHours:
      Number(summary.missionFreshWindowHours || report.config?.missionSourcePostedWindowHours || 48),
    cacheSavedJobs: Number(summary.cacheSavedJobs || 0),
    rejectReasons: report.rejectReasons || {},
  };
}

function getManualDiscoverySummary() {
  const report = readJson(path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.json"));
  return {
    activeRawLeads: Number(report.summary?.activeRawLeads || 0),
    officialAtsCandidates: Number(report.summary?.officialAtsCandidates || 0),
    rejected: Number(report.summary?.rejected || 0),
    remoteIndiaEvidence: Number(report.summary?.remoteIndiaEvidence || 0),
    globalIndiaPossible: Number(report.summary?.globalIndiaPossible || 0),
  };
}

function getExpansionSummary() {
  const report = readJson(path.join(REPORTS_DIR, "verified-company-expansion-latest.json"));
  return {
    approvedFetchableCompanies: Number(report.summary?.approvedFetchableCompanies || 0),
    targetApprovedFetchableCompanies: Number(report.target?.approvedFetchableCompanies || 500),
    supportedQueue: Number(report.summary?.supportedCandidatesAwaitingVerification || 0),
    needsAtsResolution: Number(report.summary?.needsAtsResolution || 0),
  };
}

function getControlPlaneSummary() {
  const report = readJson(path.join(REPORTS_DIR, "supply-control-plane-sync-latest.json"));
  const payloadCounts = report.payloadCounts || {};
  return {
    writeDb: Boolean(report.config?.writeDb),
    configured: Boolean(report.config?.supabaseConfigured),
    companies: Number(payloadCounts.supply_companies || 0),
    surfaces: Number(payloadCounts.supply_hiring_surfaces || 0),
    fingerprints: Number(payloadCounts.supply_job_fingerprints || 0),
    producerScores: Number(payloadCounts.supply_producer_scores || 0),
    discoveredJobs: Number(payloadCounts.supply_discovered_jobs || 0),
  };
}

function diagnose(summary = {}) {
  const diff = summary.diff;
  const safe = summary.safeGrowth;
  const expansion = summary.expansion;
  const reasons = [];
  const next = [];

  if (diff.remoteStrongMatches < 10) {
    reasons.push("remote_strong_supply_low");
    next.push("Keep wide official crawling on; grow only sources with proven Remote India/global India output.");
  }
  if (safe.missionFreshWindow === 0) {
    reasons.push("fresh_remote_0_4_proof_missing");
    next.push("Spend discovery/API credits role-first, then backtrace each winner to official ATS or verified startup source.");
  }
  if ((diff.rejectReasons?.level || 0) > diff.remoteStrongMatches) {
    reasons.push("experience_gate_blocks_many_jobs");
    next.push("Do not lower the experience gate; add explicit YOE extraction/proof so open-level roles stop being ambiguous.");
  }
  if ((diff.rejectReasons?.not_india_valid || 0) > diff.remoteStrongMatches) {
    reasons.push("india_remote_mismatch");
    next.push("Prioritize sources whose location text is explicitly Remote India, India Remote, or global remote India eligible.");
  }
  if (expansion.supportedQueue > 500 && safe.verificationRemoteStrongMatches < 5) {
    reasons.push("verification_queue_large_but_low_yield");
    next.push("Rank candidates by current role evidence and demote boards after repeated zero strong remote output.");
  }
  if (safe.bottlenecks.includes("already_sent_replacement_gap")) {
    reasons.push("already_sent_replacement_gap");
    next.push("Track replacement supply separately: new arrivals for already-sent users must be generated before promising daily freshness.");
  }
  if (!reasons.length) {
    reasons.push("supply_on_track");
    next.push("Review promotion candidates and keep cache writes disabled until the proof report passes.");
  }

  return {
    reasons: [...new Set(reasons)],
    next: [...new Set(next)],
  };
}

function buildMarkdown(report = {}) {
  const s = report.summary;
  const d = s.diff;
  const g = s.safeGrowth;
  const e = s.expansion;
  const m = s.manualDiscovery;
  const c = s.controlPlane;

  return [
    "# Remote Supply Incident",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Rule",
    "",
    "Non-live incident command. It refreshes reports and supply memory only. It does not send Telegram and forces quality-producer cache writes off.",
    "",
    "## Decision",
    "",
    `- Safe-growth decision: ${g.decision}`,
    `- Diagnosis: ${report.diagnosis.reasons.join(", ")}`,
    "",
    "## Proof",
    "",
    `- Official surfaces checked: ${d.surfacesChecked}`,
    `- Jobs fetched: ${d.jobsFetched}`,
    `- New fingerprints: ${d.newFingerprints}`,
    `- India-valid jobs: ${d.indiaValidJobs}`,
    `- 0-4 profile-fit jobs: ${d.zeroToFourProfileFitJobs}`,
    `- Strong matches: ${d.strongMatches}`,
    `- Remote strong matches: ${d.remoteStrongMatches}`,
    `- Mission fresh <=${d.missionFreshWindowHours}h jobs: ${d.freshMissionJobs}`,
    `- Cache jobs saved: ${d.cacheSavedJobs}`,
    "",
    "## Manual/API Queue",
    "",
    `- Active raw leads: ${m.activeRawLeads}`,
    `- Official ATS candidates: ${m.officialAtsCandidates}`,
    `- Remote India evidence: ${m.remoteIndiaEvidence}`,
    `- Global India possible: ${m.globalIndiaPossible}`,
    `- Rejected: ${m.rejected}`,
    "",
    "## Expansion Queue",
    "",
    `- Approved fetchable companies: ${e.approvedFetchableCompanies}/${e.targetApprovedFetchableCompanies}`,
    `- Supported candidates awaiting verification: ${e.supportedQueue}`,
    `- Needs ATS resolution: ${e.needsAtsResolution}`,
    "",
    "## Supabase Control Plane",
    "",
    `- DB write enabled: ${c.writeDb ? "yes" : "no"}`,
    `- Supabase configured: ${c.configured ? "yes" : "no"}`,
    `- Companies staged: ${c.companies}`,
    `- Hiring surfaces staged: ${c.surfaces}`,
    `- Job fingerprints staged: ${c.fingerprints}`,
    `- Producer scores staged: ${c.producerScores}`,
    `- Discovered jobs staged: ${c.discoveredJobs}`,
    "",
    "## Stage Status",
    "",
    report.summaryOnly
      ? "_Summary-only refresh from existing reports._"
      : "",
    report.summaryOnly ? "" : "| Stage | Status | Duration |",
    report.summaryOnly ? "" : "| --- | --- | ---: |",
    ...(report.summaryOnly
      ? []
      : report.stages.map((stage) =>
          `| ${stage.name} | ${stage.ok ? "ok" : "failed"} | ${Math.round(stage.durationMs / 1000)}s |`,
        )),
    "",
    "## Next Move",
    "",
    ...report.diagnosis.next.map((item) => `- ${item}`),
    "",
    "## Reports",
    "",
    "- reports\\quality-producer-safe-growth-latest.md",
    "- reports\\quality-producer-diff-latest.md",
    "- reports\\quality-producer-proof-latest.md",
    "- reports\\verified-company-expansion-latest.md",
    "- reports\\supply-control-plane-sync-latest.md",
    "",
  ].join("\n");
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, `${buildMarkdown(report)}\n`);
}

function main() {
  const crawlLimit = String(numberEnv("REMOTE_SUPPLY_INCIDENT_CRAWL_LIMIT", 180));
  const verifyLimit = String(numberEnv("REMOTE_SUPPLY_INCIDENT_VERIFY_LIMIT", 40));
  const summaryOnly = ["1", "true", "yes", "on"].includes(
    String(process.env.REMOTE_SUPPLY_INCIDENT_SUMMARY_ONLY || "").toLowerCase(),
  );
  const stages = summaryOnly
    ? []
    : [
        runStage("manual_remote_source_discovery", "scripts/build-manual-remote-source-discovery.js"),
        runStage("quality_producer_plan", "scripts/build-quality-producer-expansion-plan.js"),
        runStage("quality_producer_safe_growth", "scripts/run-quality-producer-safe-growth.js", {
          QUALITY_PRODUCER_CRAWL_LIMIT: crawlLimit,
          QUALITY_PRODUCER_VERIFY_LIMIT: verifyLimit,
          SUPPLY_DIFF_WRITE_CACHE: "0",
          SUPPLY_VERIFY_BATCH_WRITE_CACHE: "0",
        }),
        runStage("verified_company_expansion", "scripts/build-verified-company-expansion-report.js"),
        runStage("supply_control_plane_sync_report", "scripts/sync-supply-control-plane.js", {
          SUPPLY_CONTROL_PLANE_SYNC_WRITE: "0",
        }),
      ];
  const summary = {
    safeGrowth: getSafeGrowthSummary(),
    diff: getDiffSummary(),
    manualDiscovery: getManualDiscoverySummary(),
    expansion: getExpansionSummary(),
    controlPlane: getControlPlaneSummary(),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    status: stages.every((stage) => stage.ok) ? "ok" : "failed",
    activeDeliveryChanged: false,
    cacheWritesForcedOff: true,
    summaryOnly,
    stages,
    summary,
    diagnosis: diagnose(summary),
  };

  writeReport(report);
  console.log(`Remote supply incident ${report.status}.`);
  console.log(`Decision: ${summary.safeGrowth.decision}`);
  console.log(`Remote strong: ${summary.diff.remoteStrongMatches}`);
  console.log(`Mission fresh window: ${summary.diff.freshMissionJobs}`);
  console.log(`Report: ${rel(OUTPUT_MD)}`);

  if (report.status !== "ok") process.exitCode = 1;
}

main();
