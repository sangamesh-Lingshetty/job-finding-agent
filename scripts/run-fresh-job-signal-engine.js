require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const { readJson, writeJson } = require("./lib/supplyMemory");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.FRESH_SIGNAL_ENGINE_REPORT_JSON ||
  path.join(REPORTS_DIR, "fresh-job-signal-engine-latest.json");
const OUTPUT_MD =
  process.env.FRESH_SIGNAL_ENGINE_REPORT_MD ||
  path.join(REPORTS_DIR, "fresh-job-signal-engine-latest.md");

function numberEnv(name, fallback) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function truthyValue(value, fallback = false) {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function stage(name, args, options = {}) {
  return {
    name,
    command: process.execPath,
    args,
    timeoutMs: Number(options.timeoutMs || numberEnv("FRESH_SIGNAL_STAGE_TIMEOUT_MS", 10 * 60 * 1000)),
    required: options.required !== false,
    skip: Boolean(options.skip),
    skipReason: options.skipReason || "",
    env: options.env || {},
  };
}

function buildStages(env = process.env) {
  const runTavily = env.FRESH_SIGNAL_RUN_TAVILY !== "0";
  const runJobsPipe = truthyValue(env.FRESH_SIGNAL_RUN_JOBSPIPE, false);
  const writeCache =
    env.FRESH_SIGNAL_WRITE_CACHE ||
    env.SUPPLY_DIFF_WRITE_CACHE ||
    "1";

  return [
    stage("wide_open_web_radar", ["scripts/build-tavily-fresh-remote-discovery.js"], {
      required: false,
      skip: !runTavily,
      skipReason: "FRESH_SIGNAL_RUN_TAVILY=0",
      timeoutMs: numberEnv("FRESH_SIGNAL_TAVILY_TIMEOUT_MS", 8 * 60 * 1000),
      env: {
        WEB_DISCOVERY_DAILY_QUERY_LIMIT:
          env.FRESH_SIGNAL_TAVILY_QUERY_LIMIT ||
          env.WEB_DISCOVERY_DAILY_QUERY_LIMIT ||
          "12",
        WEB_DISCOVERY_MAX_RESULTS:
          env.FRESH_SIGNAL_TAVILY_MAX_RESULTS ||
          env.WEB_DISCOVERY_MAX_RESULTS ||
          "5",
      },
    }),
    stage("jobspipe_probe_optional", ["scripts/run-jobspipe-discovery.js", "--probe"], {
      required: false,
      skip: !runJobsPipe,
      skipReason: "FRESH_SIGNAL_RUN_JOBSPIPE is not enabled",
      timeoutMs: numberEnv("FRESH_SIGNAL_JOBSPIPE_TIMEOUT_MS", 5 * 60 * 1000),
      env: {
        JOBSPIPE_DAILY_CREDIT_LIMIT:
          env.FRESH_SIGNAL_JOBSPIPE_DAILY_CREDIT_LIMIT ||
          env.JOBSPIPE_DAILY_CREDIT_LIMIT ||
          "10",
        JOBSPIPE_PROBE_RESULT_LIMIT:
          env.FRESH_SIGNAL_JOBSPIPE_RESULT_LIMIT ||
          env.JOBSPIPE_PROBE_RESULT_LIMIT ||
          "10",
      },
    }),
    stage("supply_memory_ingest", ["scripts/build-supply-memory-ingest.js"], {
      timeoutMs: numberEnv("FRESH_SIGNAL_MEMORY_TIMEOUT_MS", 90 * 1000),
    }),
    stage("mission_queue_verification_batch", ["scripts/run-supply-verification-batch.js"], {
      required: false,
      skip: env.FRESH_SIGNAL_RUN_VERIFY_BATCH === "0",
      skipReason: "FRESH_SIGNAL_RUN_VERIFY_BATCH=0",
      timeoutMs: numberEnv("FRESH_SIGNAL_VERIFY_BATCH_TIMEOUT_MS", 15 * 60 * 1000),
      env: {
        SUPPLY_VERIFY_BATCH_JSON:
          env.FRESH_SIGNAL_VERIFY_QUEUE_JSON ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-queue-latest.json"),
        SUPPLY_VERIFY_BATCH_MD:
          env.FRESH_SIGNAL_VERIFY_QUEUE_MD ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-queue-latest.md"),
        SUPPLY_VERIFY_BATCH_DIFF_JSON:
          env.FRESH_SIGNAL_VERIFY_QUEUE_DIFF_JSON ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-queue-diff-latest.json"),
        SUPPLY_VERIFY_BATCH_DIFF_MD:
          env.FRESH_SIGNAL_VERIFY_QUEUE_DIFF_MD ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-queue-diff-latest.md"),
        SUPPLY_VERIFY_BATCH_SCOPE: "queue",
        SUPPLY_VERIFY_BATCH_EXISTING_MODE: "missing_first",
        SUPPLY_VERIFY_BATCH_MISSION_FIRST: "1",
        SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE:
          env.FRESH_SIGNAL_VERIFY_MIN_MISSION_SCORE ||
          env.SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE ||
          "80",
        SUPPLY_VERIFY_BATCH_LIMIT:
          env.FRESH_SIGNAL_VERIFY_BATCH_LIMIT ||
          env.SUPPLY_VERIFY_BATCH_LIMIT ||
          "30",
        SUPPLY_VERIFY_BATCH_CRAWL:
          env.FRESH_SIGNAL_VERIFY_BATCH_CRAWL ||
          env.SUPPLY_VERIFY_BATCH_CRAWL ||
          "1",
        SUPPLY_VERIFY_BATCH_WRITE_CACHE:
          env.FRESH_SIGNAL_VERIFY_BATCH_WRITE_CACHE ||
          env.SUPPLY_VERIFY_BATCH_WRITE_CACHE ||
          writeCache,
        SUPPLY_VERIFY_BATCH_CONCURRENCY:
          env.FRESH_SIGNAL_VERIFY_BATCH_CONCURRENCY ||
          env.SUPPLY_VERIFY_BATCH_CONCURRENCY ||
          "4",
      },
    }),
    stage("mission_memory_verification_batch", ["scripts/run-supply-verification-batch.js"], {
      required: false,
      skip: env.FRESH_SIGNAL_RUN_MEMORY_VERIFY_BATCH === "0",
      skipReason: "FRESH_SIGNAL_RUN_MEMORY_VERIFY_BATCH=0",
      timeoutMs: numberEnv("FRESH_SIGNAL_MEMORY_VERIFY_BATCH_TIMEOUT_MS", 12 * 60 * 1000),
      env: {
        SUPPLY_VERIFY_BATCH_JSON:
          env.FRESH_SIGNAL_VERIFY_MEMORY_JSON ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-memory-latest.json"),
        SUPPLY_VERIFY_BATCH_MD:
          env.FRESH_SIGNAL_VERIFY_MEMORY_MD ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-memory-latest.md"),
        SUPPLY_VERIFY_BATCH_DIFF_JSON:
          env.FRESH_SIGNAL_VERIFY_MEMORY_DIFF_JSON ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-memory-diff-latest.json"),
        SUPPLY_VERIFY_BATCH_DIFF_MD:
          env.FRESH_SIGNAL_VERIFY_MEMORY_DIFF_MD ||
          path.join(REPORTS_DIR, "supply-verification-batch-mission-memory-diff-latest.md"),
        SUPPLY_VERIFY_BATCH_SCOPE: "memory",
        SUPPLY_VERIFY_BATCH_EXISTING_MODE: "existing_first",
        SUPPLY_VERIFY_BATCH_MISSION_FIRST: "1",
        SUPPLY_VERIFY_BATCH_MIN_MISSION_SCORE:
          env.FRESH_SIGNAL_MEMORY_VERIFY_MIN_MISSION_SCORE ||
          env.SUPPLY_VERIFY_MEMORY_BATCH_MIN_MISSION_SCORE ||
          "50",
        SUPPLY_VERIFY_BATCH_LIMIT:
          env.FRESH_SIGNAL_MEMORY_VERIFY_BATCH_LIMIT ||
          env.SUPPLY_VERIFY_MEMORY_BATCH_LIMIT ||
          "20",
        SUPPLY_VERIFY_BATCH_CRAWL:
          env.FRESH_SIGNAL_MEMORY_VERIFY_BATCH_CRAWL ||
          env.SUPPLY_VERIFY_MEMORY_BATCH_CRAWL ||
          "1",
        SUPPLY_VERIFY_BATCH_WRITE_CACHE:
          env.FRESH_SIGNAL_MEMORY_VERIFY_BATCH_WRITE_CACHE ||
          env.SUPPLY_VERIFY_MEMORY_BATCH_WRITE_CACHE ||
          writeCache,
        SUPPLY_VERIFY_BATCH_CONCURRENCY:
          env.FRESH_SIGNAL_MEMORY_VERIFY_BATCH_CONCURRENCY ||
          env.SUPPLY_VERIFY_MEMORY_BATCH_CONCURRENCY ||
          "4",
      },
    }),
    stage("mission_producer_watchlist", ["scripts/build-mission-producer-watchlist.js"], {
      timeoutMs: numberEnv("FRESH_SIGNAL_PRODUCER_TIMEOUT_MS", 90 * 1000),
    }),
    stage("supply_memory_diff_crawl", ["scripts/run-supply-diff-crawler.js"], {
      required: false,
      timeoutMs: numberEnv("FRESH_SIGNAL_DIFF_TIMEOUT_MS", 15 * 60 * 1000),
      env: {
        SUPPLY_DIFF_WRITE_CACHE: writeCache,
        SUPPLY_DIFF_CACHE_REPORT_ONLY:
          env.FRESH_SIGNAL_CACHE_REPORT_ONLY ||
          env.SUPPLY_DIFF_CACHE_REPORT_ONLY ||
          "0",
        SUPPLY_DIFF_SURFACE_LIMIT:
          env.FRESH_SIGNAL_DIFF_SURFACE_LIMIT ||
          env.SUPPLY_DIFF_SURFACE_LIMIT ||
          "180",
        SUPPLY_DIFF_CONCURRENCY:
          env.FRESH_SIGNAL_DIFF_CONCURRENCY ||
          env.SUPPLY_DIFF_CONCURRENCY ||
          "4",
        SUPPLY_DIFF_TIERED:
          env.FRESH_SIGNAL_DIFF_TIERED ||
          env.SUPPLY_DIFF_TIERED ||
          "1",
        SUPPLY_DIFF_MISSION_FIRST:
          env.FRESH_SIGNAL_DIFF_MISSION_FIRST ||
          env.SUPPLY_DIFF_MISSION_FIRST ||
          "1",
        SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS:
          env.FRESH_SIGNAL_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS ||
          env.SUPPLY_DIFF_MISSION_SOURCE_POSTED_WINDOW_HOURS ||
          "48",
        SUPPLY_DIFF_TIER_A_INTERVAL_HOURS:
          env.FRESH_SIGNAL_DIFF_TIER_A_INTERVAL_HOURS ||
          env.SUPPLY_DIFF_TIER_A_INTERVAL_HOURS ||
          "4",
        SUPPLY_DIFF_TIER_B_INTERVAL_HOURS:
          env.FRESH_SIGNAL_DIFF_TIER_B_INTERVAL_HOURS ||
          env.SUPPLY_DIFF_TIER_B_INTERVAL_HOURS ||
          "24",
        SUPPLY_DIFF_TIER_C_INTERVAL_HOURS:
          env.FRESH_SIGNAL_DIFF_TIER_C_INTERVAL_HOURS ||
          env.SUPPLY_DIFF_TIER_C_INTERVAL_HOURS ||
          "72",
      },
    }),
  ];
}

function truncate(value = "", maxLength = 3500) {
  const text = String(value || "");
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}\n... truncated ${text.length - maxLength} chars`;
}

function runStage(stageConfig) {
  if (stageConfig.skip) {
    return Promise.resolve({
      name: stageConfig.name,
      required: stageConfig.required,
      skipped: true,
      skipReason: stageConfig.skipReason,
      command: [stageConfig.command, ...stageConfig.args].join(" "),
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: 0,
      exitCode: 0,
      signal: null,
      timedOut: false,
      ok: true,
      stdout: "",
      stderr: "",
    });
  }

  return new Promise((resolve) => {
    const startedAt = new Date();
    const child = spawn(stageConfig.command, stageConfig.args, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        ...stageConfig.env,
      },
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 5000);
    }, stageConfig.timeoutMs);

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeout);
      const finishedAt = new Date();
      resolve({
        name: stageConfig.name,
        required: stageConfig.required,
        skipped: false,
        command: [stageConfig.command, ...stageConfig.args].join(" "),
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        exitCode: code,
        signal,
        timedOut,
        ok: code === 0 && !timedOut,
        stdout: truncate(stdout),
        stderr: truncate(stderr),
      });
    });
  });
}

function buildSummary(stages = []) {
  const webStage = stages.find((stage) => stage.name === "wide_open_web_radar");
  const memoryStage = stages.find((stage) => stage.name === "supply_memory_ingest");
  const queueVerifyStage = stages.find((stage) => stage.name === "mission_queue_verification_batch");
  const memoryVerifyStage = stages.find((stage) => stage.name === "mission_memory_verification_batch");
  const producerStage = stages.find((stage) => stage.name === "mission_producer_watchlist");
  const diffStage = stages.find((stage) => stage.name === "supply_memory_diff_crawl");
  const jobspipeStage = stages.find((stage) => stage.name === "jobspipe_probe_optional");
  const webRan = Boolean(webStage && !webStage.skipped && webStage.ok);
  const memoryRan = Boolean(memoryStage && !memoryStage.skipped && memoryStage.ok);
  const queueVerifyRan = Boolean(queueVerifyStage && !queueVerifyStage.skipped && queueVerifyStage.ok);
  const memoryVerifyRan = Boolean(memoryVerifyStage && !memoryVerifyStage.skipped && memoryVerifyStage.ok);
  const producerRan = Boolean(producerStage && !producerStage.skipped && producerStage.ok);
  const diffRan = Boolean(diffStage && !diffStage.skipped && diffStage.ok);
  const jobspipeRan = Boolean(jobspipeStage && !jobspipeStage.skipped && jobspipeStage.ok);
  const web = webRan
    ? readJson(path.join(REPORTS_DIR, "web-discovery-fresh-remote-latest.json"), {})
    : {};
  const jobspipeProbe = jobspipeRan
    ? readJson(path.join(REPORTS_DIR, "jobspipe-probe-latest.json"), {})
    : {};
  const memory = memoryRan
    ? readJson(path.join(REPORTS_DIR, "supply-memory-latest.json"), {})
    : {};
  const queueVerify = queueVerifyRan
    ? readJson(path.join(REPORTS_DIR, "supply-verification-batch-mission-queue-latest.json"), {})
    : {};
  const memoryVerify = memoryVerifyRan
    ? readJson(path.join(REPORTS_DIR, "supply-verification-batch-mission-memory-latest.json"), {})
    : {};
  const producers = producerRan
    ? readJson(path.join(REPORTS_DIR, "mission-producer-watchlist-latest.json"), {})
    : {};
  const diff = diffRan
    ? readJson(path.join(REPORTS_DIR, "fresh-diff-latest.json"), {})
    : {};

  return {
    webRadar: {
      generatedAt: web.generatedAt || "",
      skipped: !webRan || Boolean(web.skipped),
      queriesRun: Number(web.summary?.queriesRun || 0),
      rawResults: Number(web.summary?.rawResults || 0),
      officialAtsLeads: Number(web.summary?.officialAtsLeads || 0),
      companyCareerLeads: Number(web.summary?.companyCareerLeads || 0),
      promoteCandidates: Number(web.summary?.promoteCandidates || 0),
      errors: Number(web.summary?.errors || 0),
    },
    jobsPipeProbe: {
      generatedAt: jobspipeProbe.generatedAt || "",
      skipped: !jobspipeRan || Boolean(jobspipeProbe.skipped),
      creditsUsed: Number(jobspipeProbe.usage?.creditsUsed || 0),
      rawJobs: Number(jobspipeProbe.summary?.rawJobs || 0),
      officialSourceCandidates: Number(jobspipeProbe.summary?.officialSourceCandidates || 0),
      trustedSupplyLeads: Number(jobspipeProbe.summary?.trustedSupplyLeads || 0),
    },
    memory: {
      companies: Number(memory.after?.companies || 0),
      surfaces: Number(memory.after?.surfaces || 0),
      verifiedSurfaces: Number(memory.after?.verifiedSurfaces || 0),
      candidateSurfaces: Number(memory.after?.candidateSurfaces || 0),
      checkedSurfaces: Number(memory.after?.checkedSurfaces || 0),
      neverCheckedSurfaces: Number(memory.after?.neverCheckedSurfaces || 0),
      tierA: Number(memory.after?.tierA || 0),
      tierB: Number(memory.after?.tierB || 0),
      tierC: Number(memory.after?.tierC || 0),
      producingSurfaces: Number(memory.after?.producingSurfaces || 0),
      rawJobSignals: Number(memory.after?.rawJobSignals || 0),
      addedSignals: Number(memory.delta?.rawJobSignals?.added || 0),
    },
    verification: {
      queue: summarizeVerificationBatch(queueVerify, queueVerifyRan),
      memory: summarizeVerificationBatch(memoryVerify, memoryVerifyRan),
    },
    producers: {
      generatedAt: producers.generatedAt || "",
      skipped: !producerRan,
      officialSurfaces: Number(producers.summary?.officialSurfaces || 0),
      watchlistRows: Number(producers.summary?.watchlistRows || 0),
      strictProducerRows: Number(producers.summary?.strictProducerRows || 0),
      strictTargets: Number(producers.summary?.strictTargets || 0),
      missionProducers: Number(producers.summary?.missionProducers || 0),
      remoteStrongProducers: Number(producers.summary?.remoteStrongProducers || 0),
      missionStrongProducers: Number(producers.summary?.missionStrongProducers || 0),
    },
    diff: {
      surfacesChecked: Number(diff.summary?.surfacesChecked || 0),
      jobsFetched: Number(diff.summary?.jobsFetched || 0),
      newFingerprints: Number(diff.summary?.newFingerprints || 0),
      indiaValidJobs: Number(diff.summary?.indiaValidJobs || 0),
      profileFitJobs: Number(diff.summary?.profileFitJobs || 0),
      strongMatches: Number(diff.summary?.strongMatches || 0),
      remoteStrongMatches: Number(diff.summary?.remoteStrongMatches || 0),
      remoteEarlyCareerJobs: Number(diff.summary?.remoteEarlyCareerJobs || 0),
      missionRemoteIndiaJobs: Number(diff.summary?.missionRemoteIndiaJobs || 0),
      explicitExperienceFitJobs: Number(diff.summary?.explicitExperienceFitJobs || 0),
      fresh48hMissionJobs: Number(diff.summary?.fresh48hMissionJobs || 0),
      cacheWriteEligibleJobs: Number(diff.summary?.cacheWriteEligibleJobs || 0),
      cacheSavedJobs: Number(diff.summary?.cacheSavedJobs || 0),
      selectedNeverChecked: Number(diff.summary?.selectedNeverChecked || 0),
      selectedKnownProducers: Number(diff.summary?.selectedKnownProducers || 0),
      selectedMissionProducers: Number(diff.summary?.selectedMissionProducers || 0),
      selectedTierA: Number(diff.summary?.bySelectedTier?.A || 0),
      selectedTierB: Number(diff.summary?.bySelectedTier?.B || 0),
      selectedTierC: Number(diff.summary?.bySelectedTier?.C || 0),
      cacheWriteSkipped: Boolean(diff.cacheWrite?.skipped),
      cacheWriteSkippedReason: diff.cacheWrite?.skippedReason || "",
    },
  };
}

function summarizeVerificationBatch(report = {}, ran = false) {
  const summary = report.summary || {};
  return {
    generatedAt: report.generatedAt || "",
    skipped: !ran,
    candidatePool: Number(summary.candidatePool || 0),
    candidatePoolMissing: Number(summary.candidatePoolMissing || 0),
    selected: Number(summary.selected || 0),
    newlyRemembered: Number(summary.newlyRemembered || 0),
    alreadyRemembered: Number(summary.alreadyRemembered || 0),
    diffJobsFetched: Number(summary.diffJobsFetched || 0),
    diffStrongMatches: Number(summary.diffStrongMatches || 0),
    diffRemoteStrongMatches: Number(summary.diffRemoteStrongMatches || 0),
    diffCacheSaved: Number(summary.diffCacheSaved || 0),
    selectedMissionScoreAvg: Number(summary.selectedMissionScoreAvg || 0),
    selectedMissionScoreMax: Number(summary.selectedMissionScoreMax || 0),
  };
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Fresh Job Signal Engine",
    "",
    `Generated: ${report.generatedAt}`,
    `Status: ${report.status}`,
    "",
    "## Rule",
    "",
    "Agent supply engine, not a job board. Discovery APIs/search are fuel only; official source verification, diff freshness, and existing NextOffer gates decide what can later become user-visible.",
    "",
    "## Stages",
    "",
    "| Stage | Status | Duration |",
    "| --- | --- | ---: |",
  ];

  for (const item of report.stages || []) {
    lines.push(
      `| ${item.name} | ${item.skipped ? `skipped: ${item.skipReason}` : item.ok ? "ok" : item.timedOut ? "timeout" : "failed"} | ${Math.round(
        item.durationMs / 1000,
      )}s |`,
    );
  }

  lines.push(
    "",
    "## Web Radar",
    "",
    `- Queries run: ${s.webRadar?.queriesRun || 0}`,
    `- Raw results: ${s.webRadar?.rawResults || 0}`,
    `- Official ATS leads: ${s.webRadar?.officialAtsLeads || 0}`,
    `- Company career leads: ${s.webRadar?.companyCareerLeads || 0}`,
    `- Promote candidates: ${s.webRadar?.promoteCandidates || 0}`,
    "",
    "## Supply Memory",
    "",
    `- Companies remembered: ${s.memory?.companies || 0}`,
    `- Hiring surfaces remembered: ${s.memory?.surfaces || 0}`,
    `- Verified surfaces: ${s.memory?.verifiedSurfaces || 0}`,
    `- Candidate surfaces: ${s.memory?.candidateSurfaces || 0}`,
    `- Checked/never-checked surfaces: ${s.memory?.checkedSurfaces || 0}/${s.memory?.neverCheckedSurfaces || 0}`,
    `- Surface tiers A/B/C: ${s.memory?.tierA || 0}/${s.memory?.tierB || 0}/${s.memory?.tierC || 0}`,
    `- Producing surfaces: ${s.memory?.producingSurfaces || 0}`,
    `- Raw job signals remembered: ${s.memory?.rawJobSignals || 0}`,
    `- New signals this ingest: ${s.memory?.addedSignals || 0}`,
    "",
    "## Mission Verification",
    "",
    `- Queue batch selected/new surfaces: ${s.verification?.queue?.selected || 0}/${s.verification?.queue?.newlyRemembered || 0}`,
    `- Queue mission score avg/max: ${s.verification?.queue?.selectedMissionScoreAvg || 0}/${s.verification?.queue?.selectedMissionScoreMax || 0}`,
    `- Queue diff fetched/strong/remote/cache: ${s.verification?.queue?.diffJobsFetched || 0}/${s.verification?.queue?.diffStrongMatches || 0}/${s.verification?.queue?.diffRemoteStrongMatches || 0}/${s.verification?.queue?.diffCacheSaved || 0}`,
    `- Memory batch selected/already remembered: ${s.verification?.memory?.selected || 0}/${s.verification?.memory?.alreadyRemembered || 0}`,
    `- Memory mission score avg/max: ${s.verification?.memory?.selectedMissionScoreAvg || 0}/${s.verification?.memory?.selectedMissionScoreMax || 0}`,
    `- Memory diff fetched/strong/remote/cache: ${s.verification?.memory?.diffJobsFetched || 0}/${s.verification?.memory?.diffStrongMatches || 0}/${s.verification?.memory?.diffRemoteStrongMatches || 0}/${s.verification?.memory?.diffCacheSaved || 0}`,
    "",
    "## Mission Producer Watchlist",
    "",
    `- Official crawlable surfaces: ${s.producers?.officialSurfaces || 0}`,
    `- Watchlist rows: ${s.producers?.watchlistRows || 0}`,
    `- Strict producer rows: ${s.producers?.strictProducerRows || 0}`,
    `- Strict producer targets: ${s.producers?.strictTargets || 0}`,
    `- Mission producers score>=50: ${s.producers?.missionProducers || 0}`,
    `- Remote strong producers: ${s.producers?.remoteStrongProducers || 0}`,
    `- Mission strong producers: ${s.producers?.missionStrongProducers || 0}`,
    "",
    "## Diff Freshness",
    "",
    `- Surfaces checked: ${s.diff?.surfacesChecked || 0}`,
    `- Selected tiers A/B/C: ${s.diff?.selectedTierA || 0}/${s.diff?.selectedTierB || 0}/${s.diff?.selectedTierC || 0}`,
    `- Selected never checked: ${s.diff?.selectedNeverChecked || 0}`,
    `- Selected known producers: ${s.diff?.selectedKnownProducers || 0}`,
    `- Selected mission producers: ${s.diff?.selectedMissionProducers || 0}`,
    `- Jobs fetched: ${s.diff?.jobsFetched || 0}`,
    `- New fingerprints: ${s.diff?.newFingerprints || 0}`,
    `- India-valid jobs: ${s.diff?.indiaValidJobs || 0}`,
    `- 0-4 profile-fit jobs: ${s.diff?.profileFitJobs || 0}`,
    `- Strong matches: ${s.diff?.strongMatches || 0}`,
    `- Remote strong matches: ${s.diff?.remoteStrongMatches || 0}`,
    `- Remote early-career jobs: ${s.diff?.remoteEarlyCareerJobs || 0}`,
    `- Mission Remote India/global India jobs: ${s.diff?.missionRemoteIndiaJobs || 0}`,
    `- Explicit experience-fit jobs: ${s.diff?.explicitExperienceFitJobs || 0}`,
    `- Fresh <=${s.diff?.missionFreshWindowHours || 48}h mission jobs: ${s.diff?.fresh48hMissionJobs || 0}`,
    `- Cache-write eligible jobs: ${s.diff?.cacheWriteEligibleJobs || 0}`,
    `- Cache jobs saved: ${s.diff?.cacheSavedJobs || 0}`,
    `- Cache write skipped: ${s.diff?.cacheWriteSkipped ? "yes" : "no"}`,
    `- Cache skip reason: ${s.diff?.cacheWriteSkippedReason || "none"}`,
    "",
    "## Next Move",
    "",
    "- If strong matches are low, widen Tavily query budget before adding random company lists.",
    "- If raw signals are high but strong matches are low, work official-source resolution and reject memory instead of re-searching the same leads.",
    "- If remote strong matches appear, promote only the producing surfaces after reviewing `reports/fresh-diff-latest.md`.",
    "- Diff cache writes are intentionally strong-match-only for the configured target lane; broad fresh India rows stay as memory, not product cache.",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  const startedAt = new Date();
  const stages = buildStages(process.env);
  const results = [];

  console.log("Fresh job signal engine started.");

  for (const stageConfig of stages) {
    console.log(`\n=== ${stageConfig.name} ===`);
    const result = await runStage(stageConfig);
    results.push(result);
    if (!result.ok && result.required) {
      console.error(`Required stage failed: ${stageConfig.name}`);
      break;
    }
  }

  const finishedAt = new Date();
  const requiredFailed = results.some((item) => item.required && !item.ok);
  const report = {
    generatedAt: finishedAt.toISOString(),
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    status: requiredFailed ? "failed" : "ok",
    stages: results,
    summary: buildSummary(results),
  };

  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(`Fresh job signal engine ${report.status}.`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  if (requiredFailed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    const report = {
      generatedAt: new Date().toISOString(),
      status: "failed",
      error: error.message,
      stages: [],
      summary: buildSummary([]),
    };
    writeJson(OUTPUT_JSON, report);
    fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
    console.error(`Fresh job signal engine failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildMarkdown,
  buildStages,
  buildSummary,
  runStage,
};
