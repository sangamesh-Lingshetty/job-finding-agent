require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  buildUserDecisionQueue,
  dedupeJobs,
  getExperienceFit,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchIndiaFirstJobsWithHealth } = require("../frontend/lib/jobSources");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SOURCE_HEALTH_JSON || path.join(REPORTS_DIR, "source-health-latest.json");
const OUTPUT_MD =
  process.env.SOURCE_HEALTH_MD || path.join(REPORTS_DIR, "source-health-latest.md");

const TARGET_USER = {
  id: "source-health-software-0-4",
  job_role: process.env.SOURCE_HEALTH_ROLE || "Software Engineer",
  keywords:
    process.env.SOURCE_HEALTH_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: process.env.SOURCE_HEALTH_LOCATION || "India / Remote",
  experience_level: process.env.SOURCE_HEALTH_EXPERIENCE || "0-4 years",
};
const SOURCE_HEALTH_CONFIG = {
  radarCompanyLimit: Number(process.env.SOURCE_HEALTH_RADAR_COMPANY_LIMIT || 30),
  radarCompanyOffset: process.env.SOURCE_HEALTH_RADAR_COMPANY_OFFSET || "rotating",
  radarConcurrency: Number(process.env.SOURCE_HEALTH_RADAR_CONCURRENCY || 2),
  radarCompanyTimeoutMs: Number(process.env.SOURCE_HEALTH_RADAR_COMPANY_TIMEOUT_MS || 15000),
};

function countBy(items = [], mapper) {
  const counts = {};
  for (const item of items) {
    const key = mapper(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function topCounts(counts = {}, limit = 5) {
  return Object.entries(counts)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));
}

function getWorkMode(locationStatus = "") {
  if (
    [
      "india_remote_verified",
      "india_verified",
      "global_india_eligible",
      "no_restriction_remote",
    ].includes(locationStatus)
  ) {
    return "remote";
  }
  if (locationStatus === "india_hybrid_verified") return "hybrid";
  if (locationStatus === "india_onsite_verified") return "onsite";
  return "other";
}

function summarizeSource(sourceResult) {
  const uniqueJobs = dedupeJobs(sourceResult.jobs || []);
  const diagnostics = sourceResult.diagnostics || null;
  const diagnosticCandidates = Array.isArray(diagnostics?.candidates)
    ? diagnostics.candidates
    : [];
  const diagnosticRejected = Array.isArray(diagnostics?.rejected) ? diagnostics.rejected : [];
  const diagnosticErrors = Array.isArray(diagnostics?.errors) ? diagnostics.errors : [];
  const inspected = uniqueJobs.map((job) => {
    const locationFit = getLocationFit(job, TARGET_USER);
    const freshness = getFreshnessInfo(job);
    const experienceFit = getExperienceFit(job, TARGET_USER);
    const profileRejectReason = getProfileRejectionReason(job, TARGET_USER, {
      skipFresh: true,
    });
    const indiaPassed = isVerifiedLocationEligibleForUser(job, TARGET_USER);
    const freshPassed = isPreviewActiveJob(job);
    const profilePassed = indiaPassed && freshPassed && !profileRejectReason;
    const score = profilePassed
      ? scoreOpportunityForUser(job, TARGET_USER, { skipFresh: true })
      : 0;

    return {
      job,
      indiaPassed,
      freshPassed,
      profilePassed,
      score,
      locationFit,
      freshness,
      experienceFit,
      profileRejectReason,
      workMode: getWorkMode(locationFit.status),
    };
  });
  const queue = buildUserDecisionQueue(uniqueJobs, TARGET_USER, {
    applyTodayLimit: 10,
    goodBackupLimit: 10,
    exploreOlderLimit: 0,
    verifiedWebLimit: 10,
    maxPerCompany: 1,
    freshnessWindow: "preview",
  });
  const passedJobs = inspected.filter((item) => item.profilePassed);
  const rejected = inspected.filter((item) => !item.profilePassed);

  return {
    source: sourceResult.name,
    enabled: sourceResult.enabled,
    disabledReason: sourceResult.disabledReason || "",
    startedAt: sourceResult.startedAt,
    durationMs: sourceResult.durationMs,
    timedOut: sourceResult.timedOut,
    error: sourceResult.error || "",
    rawCount: (sourceResult.jobs || []).length,
    uniqueCount: uniqueJobs.length,
    passedIndiaCount: inspected.filter((item) => item.indiaPassed).length,
    passedFreshCount: inspected.filter((item) => item.freshPassed).length,
    passedIndiaFreshCount: inspected.filter((item) => item.indiaPassed && item.freshPassed).length,
    passedProfileCount: passedJobs.length,
    remoteCount: passedJobs.filter((item) => item.workMode === "remote").length,
    hybridCount: passedJobs.filter((item) => item.workMode === "hybrid").length,
    onsiteCount: passedJobs.filter((item) => item.workMode === "onsite").length,
    rejectedCount: rejected.length,
    topRejectReasons: topCounts(
      countBy(rejected, (item) => {
        if (!item.indiaPassed) return "india";
        if (!item.freshPassed) return "freshness";
        return item.profileRejectReason || "profile";
      }),
    ),
    locationStatusCounts: countBy(inspected, (item) => item.locationFit.status),
    freshnessCounts: countBy(inspected, (item) => item.freshness.bucket),
    queueQualified: queue.totalQualified || 0,
    queueBreakdown: queue.breakdown || {},
    diagnostics: diagnostics
      ? {
          candidateCount: diagnosticCandidates.length,
          rejectedCandidateCount: diagnosticRejected.length,
          errorCount: diagnosticErrors.length,
          topCandidateRejectReasons: topCounts(
            countBy(diagnosticRejected, (item) => item.rejectReason || "unknown"),
          ),
          sampleRejectedCandidates: diagnosticRejected.slice(0, 5),
          sampleAcceptedCandidates: diagnosticCandidates.slice(0, 5),
          errors: diagnosticErrors.slice(0, 5),
        }
      : null,
    samplePassedJobs: passedJobs.slice(0, 5).map((item) => ({
      title: item.job.title,
      company: item.job.company,
      location: item.job.location,
      posted: item.job.posted || item.job.first_seen || "",
      score: item.score,
      workMode: item.workMode,
      locationStatus: item.locationFit.status,
      experience: item.experienceFit.label,
      url: item.job.url,
    })),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Source Health Report",
    "",
    `Generated: ${report.generatedAt}`,
    `Target: ${report.targetUser.job_role}, ${report.targetUser.experience_level}, ${report.targetUser.location}`,
    `Radar health sample: offset=${report.config.radarCompanyOffset}, limit=${report.config.radarCompanyLimit}, concurrency=${report.config.radarConcurrency}, company timeout=${report.config.radarCompanyTimeoutMs}ms`,
    "",
    "## Rule",
    "",
    "This is report-only. No cache writes, no Telegram sends, no gate relaxation.",
    "",
    "## Summary",
    "",
    `- Sources configured: ${report.summary.sourcesConfigured}`,
    `- Sources enabled: ${report.summary.sourcesEnabled}`,
    `- Sources with jobs: ${report.summary.sourcesWithJobs}`,
    `- Sources with 0 jobs: ${report.summary.sourcesWithZeroJobs}`,
    `- Sources failed/timed out: ${report.summary.sourcesFailed}`,
    `- Raw jobs: ${report.summary.rawJobs}`,
    `- Unique jobs: ${report.summary.uniqueJobs}`,
    `- Passed India: ${report.summary.passedIndia}`,
    `- Passed freshness: ${report.summary.passedFresh}`,
    `- Passed India + freshness: ${report.summary.passedIndiaFresh}`,
    `- Passed 0-4/profile: ${report.summary.passedProfile}`,
    `- Passed work modes: remote=${report.summary.remote}, hybrid=${report.summary.hybrid}, onsite=${report.summary.onsite}`,
    "",
    "## Sources",
    "",
    "| Source | Status | Raw | Unique | India | Fresh | India+Fresh | 0-4/Profile | Remote | Hybrid | Onsite | Top Rejects | Duration |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |",
  ];

  for (const source of report.sources) {
    const status = !source.enabled
      ? `disabled:${source.disabledReason}`
      : source.timedOut
        ? "timeout"
        : source.error
          ? "error"
          : source.rawCount > 0
            ? "healthy"
            : "zero";
    const rejects = source.topRejectReasons
      .map((item) => `${item.key}=${item.count}`)
      .join(", ");
    lines.push(
      `| ${source.source} | ${status} | ${source.rawCount} | ${source.uniqueCount} | ${source.passedIndiaCount} | ${source.passedFreshCount} | ${source.passedIndiaFreshCount} | ${source.passedProfileCount} | ${source.remoteCount} | ${source.hybridCount} | ${source.onsiteCount} | ${rejects || "-"} | ${source.durationMs}ms |`,
    );
  }

  lines.push("", "## Passed Samples", "");
  for (const source of report.sources) {
    if (!source.samplePassedJobs.length) continue;
    lines.push(`### ${source.source}`, "");
    for (const job of source.samplePassedJobs) {
      lines.push(
        `- ${job.title} - ${job.company} (${job.workMode}, ${job.locationStatus}, ${job.experience}, score=${job.score})`,
      );
    }
    lines.push("");
  }

  const diagnosticSources = report.sources.filter((source) => source.diagnostics);
  if (diagnosticSources.length) {
    lines.push("## Source Diagnostics", "");
    for (const source of diagnosticSources) {
      const diagnostics = source.diagnostics;
      const rejects = diagnostics.topCandidateRejectReasons
        .map((item) => `${item.key}=${item.count}`)
        .join(", ");
      lines.push(
        `### ${source.source}`,
        "",
        `- Parsed pass candidates: ${diagnostics.candidateCount}`,
        `- Parsed rejected candidates: ${diagnostics.rejectedCandidateCount}`,
        `- Diagnostic errors: ${diagnostics.errorCount}`,
        `- Top candidate rejects: ${rejects || "-"}`,
        "",
      );

      for (const candidate of diagnostics.sampleRejectedCandidates) {
        lines.push(
          `- Rejected: ${candidate.title} - ${candidate.company} (${candidate.location}, ${candidate.posted || "no date"}) -> ${candidate.rejectReason}`,
        );
      }
      if (diagnostics.sampleRejectedCandidates.length) lines.push("");
    }
  }

  lines.push(
    "## Brutal Read",
    "",
    "- Fix sources that are enabled but always return zero.",
    "- Treat platform sources as discovery/verified source lanes, not Direct ATS.",
    "- Promote only official-source conversions that already passed India, freshness, role, and experience gates.",
  );

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  const startedAt = new Date();
  const result = await fetchIndiaFirstJobsWithHealth([TARGET_USER], {
    timeoutMs: Number(process.env.SOURCE_HEALTH_TIMEOUT_MS || 60000),
  });
  const sources = result.sources.map(summarizeSource);
  const summary = {
    sourcesConfigured: sources.length,
    sourcesEnabled: sources.filter((source) => source.enabled).length,
    sourcesWithJobs: sources.filter((source) => source.rawCount > 0).length,
    sourcesWithZeroJobs: sources.filter((source) => source.enabled && source.rawCount === 0 && !source.error).length,
    sourcesFailed: sources.filter((source) => source.error || source.timedOut).length,
    rawJobs: sources.reduce((sum, source) => sum + source.rawCount, 0),
    uniqueJobs: dedupeJobs(result.jobs).length,
    passedIndia: sources.reduce((sum, source) => sum + source.passedIndiaCount, 0),
    passedFresh: sources.reduce((sum, source) => sum + source.passedFreshCount, 0),
    passedIndiaFresh: sources.reduce((sum, source) => sum + source.passedIndiaFreshCount, 0),
    passedProfile: sources.reduce((sum, source) => sum + source.passedProfileCount, 0),
    remote: sources.reduce((sum, source) => sum + source.remoteCount, 0),
    hybrid: sources.reduce((sum, source) => sum + source.hybridCount, 0),
    onsite: sources.reduce((sum, source) => sum + source.onsiteCount, 0),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    targetUser: TARGET_USER,
    config: SOURCE_HEALTH_CONFIG,
    summary,
    sources,
  };

  writeReport(report);
  console.log(`Source health report: ${OUTPUT_MD}`);
  console.log(
    `Sources=${summary.sourcesConfigured}, raw=${summary.rawJobs}, profile=${summary.passedProfile}, remote=${summary.remote}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
