require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  dedupeJobs,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  hasVerifiedWebRemoteLocationLabel,
  isPreviewFreshnessEligible,
  isStrictIndiaCacheJob,
  isVerifiedJuniorBackupFreshnessEligible,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const {
  fetchAdzunaVerifiedIndia,
  fetchCutshortVerifiedIndia,
  fetchHimalayasIndia,
  fetchJobicyVerifiedIndia,
  fetchRemotiveIndia,
  fetchVerifiedJuniorResearchJobs,
} = require("../frontend/lib/jobSources");

const OUTPUT_JSON =
  process.env.VERIFIED_REMOTE_AUDIT_JSON ||
  path.join(process.cwd(), "reports", "verified-remote-backup-source-audit.json");
const OUTPUT_MD =
  process.env.VERIFIED_REMOTE_AUDIT_MD ||
  path.join(process.cwd(), "reports", "verified-remote-backup-source-audit.md");
const MIN_BACKUP_SCORE = Number(process.env.VERIFIED_REMOTE_AUDIT_MIN_SCORE || 80);
const QUERY_LIMIT = Number(process.env.VERIFIED_REMOTE_AUDIT_QUERY_LIMIT || 5);
const HIMALAYAS_PAGE_LIMIT = Number(process.env.HIMALAYAS_PAGE_LIMIT || 1);

const TARGET_USER = {
  id: "verified-remote-backup-software-0-4",
  job_role: process.env.VERIFIED_REMOTE_AUDIT_ROLE || "Software Engineer",
  keywords:
    process.env.VERIFIED_REMOTE_AUDIT_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, fullstack, react, node, nodejs, javascript, typescript, python, api",
  location: process.env.VERIFIED_REMOTE_AUDIT_LOCATION || "India / Remote",
  experience_level: process.env.VERIFIED_REMOTE_AUDIT_EXPERIENCE || "0-4 years",
};

const AUDIT_QUERIES = [
  "full stack engineer",
  "software engineer",
  "backend engineer",
  "frontend engineer",
  "react engineer",
  "node engineer",
  "javascript engineer",
  "typescript engineer",
  "python engineer",
  "software engineer i",
  "junior software engineer",
  "associate software engineer",
];

function getRequestedSources() {
  const arg = process.argv.find((item) => item.startsWith("--source="));
  const raw = arg ? arg.split("=")[1] : process.env.VERIFIED_REMOTE_AUDIT_SOURCES || "all";
  const selected = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (!selected.length || selected.includes("all")) {
    return ["wellfound_research", "jobicy", "adzuna", "cutshort", "himalayas", "remotive"];
  }

  return selected.filter((source) =>
    ["wellfound_research", "jobicy", "adzuna", "cutshort", "himalayas", "remotive"].includes(source),
  );
}

function summarizeJob(job) {
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source,
    posted: job.posted || "",
    freshness: freshness.label,
    locationStatus: location.status,
    score: preview.score,
    tier: preview.tier,
    url: job.url,
  };
}

function analyzeSource(name, rawJobs) {
  const uniqueJobs = dedupeJobs(rawJobs);
  const rejectionBreakdown = {
    freshness: 0,
    location: 0,
    role: 0,
    level: 0,
    stack: 0,
    blocked: 0,
    lowScore: 0,
    weakRemoteLabel: 0,
  };
  const strictIndiaJobs = [];
  const previewFreshJobs = [];
  const backupFreshJobs = [];
  const profileMatchedJobs = [];
  const backupCandidates = [];

  for (const job of uniqueJobs) {
    const strictIndia = isStrictIndiaCacheJob(job);
    if (!strictIndia) {
      rejectionBreakdown.location += 1;
      continue;
    }
    strictIndiaJobs.push(job);

    if (isPreviewFreshnessEligible(job)) {
      previewFreshJobs.push(job);
    }

    const profileReason = getProfileRejectionReason(job, TARGET_USER, {
      skipFresh: true,
    });
    if (profileReason) {
      rejectionBreakdown[profileReason] = (rejectionBreakdown[profileReason] || 0) + 1;
      continue;
    }
    profileMatchedJobs.push(job);

    const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
    if (preview.score < MIN_BACKUP_SCORE) {
      rejectionBreakdown.lowScore += 1;
      continue;
    }

    if (!isVerifiedJuniorBackupFreshnessEligible(job)) {
      rejectionBreakdown.freshness += 1;
      continue;
    }
    backupFreshJobs.push(job);

    if (!hasVerifiedWebRemoteLocationLabel(job)) {
      rejectionBreakdown.weakRemoteLabel += 1;
      continue;
    }

    backupCandidates.push(job);
  }

  const samples = backupCandidates
    .sort((left, right) => {
      const rightScore = scorePreviewOpportunity(right, TARGET_USER, { skipFresh: true }).score;
      const leftScore = scorePreviewOpportunity(left, TARGET_USER, { skipFresh: true }).score;
      return rightScore - leftScore;
    })
    .slice(0, 10)
    .map(summarizeJob);
  const nearMisses = profileMatchedJobs
    .map((job) => {
      const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
      const reasons = [];
      if (preview.score < MIN_BACKUP_SCORE) reasons.push("low_score");
      if (!isVerifiedJuniorBackupFreshnessEligible(job)) reasons.push("not_fresh_for_backup");
      if (!hasVerifiedWebRemoteLocationLabel(job)) reasons.push("weak_remote_label");

      return {
        ...summarizeJob(job),
        reasons,
      };
    })
    .filter((job) => job.reasons.length)
    .sort((left, right) => right.score - left.score)
    .slice(0, 10);

  const decision =
    backupCandidates.length >= 5
      ? "candidate_for_verified_remote_backup"
      : "keep_audit_only";

  return {
    name,
    decision,
    counts: {
      raw: rawJobs.length,
      unique: uniqueJobs.length,
      strictIndiaOrWorldwide: strictIndiaJobs.length,
      previewFresh: previewFreshJobs.length,
      backupFresh: backupFreshJobs.length,
      profileMatched: profileMatchedJobs.length,
      verifiedRemoteBackupCandidates: backupCandidates.length,
    },
    rejectionBreakdown,
    samples,
    nearMisses,
  };
}

async function fetchSource(source) {
  if (source === "wellfound_research") {
    return fetchVerifiedJuniorResearchJobs([TARGET_USER]);
  }

  if (source === "jobicy") {
    return fetchJobicyVerifiedIndia(AUDIT_QUERIES, [TARGET_USER]);
  }

  if (source === "adzuna") {
    return fetchAdzunaVerifiedIndia(AUDIT_QUERIES, [TARGET_USER]);
  }

  if (source === "cutshort") {
    return fetchCutshortVerifiedIndia([TARGET_USER]);
  }

  if (source === "himalayas") {
    return fetchHimalayasIndia(AUDIT_QUERIES, {
      queryLimit: QUERY_LIMIT,
      pageLimit: HIMALAYAS_PAGE_LIMIT,
    });
  }

  if (source === "remotive") {
    return fetchRemotiveIndia(AUDIT_QUERIES.slice(0, QUERY_LIMIT));
  }

  return [];
}

function writeReports(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);

  const lines = [
    "# Verified Remote Source Audit",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only audit. This does not write to job_cache, ProductCompanyRadar, preview, or Telegram.",
    "",
    "## Target User",
    "",
    `- Role: ${report.targetUser.job_role}`,
    `- Experience: ${report.targetUser.experience_level}`,
    `- Location: ${report.targetUser.location}`,
    `- Min verified source score: ${report.config.minBackupScore}`,
    "",
    "## Source Summary",
    "",
    "| Source | Decision | Raw | Unique | India/Worldwide | Preview Fresh | Source Fresh | Profile Matched | Verified Source Candidates |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...report.sources.map(
      (source) =>
        `| ${source.name} | ${source.decision} | ${source.counts.raw} | ${source.counts.unique} | ${source.counts.strictIndiaOrWorldwide} | ${source.counts.previewFresh} | ${source.counts.backupFresh} | ${source.counts.profileMatched} | ${source.counts.verifiedRemoteBackupCandidates} |`,
    ),
    "",
  ];

  for (const source of report.sources) {
    lines.push(`## ${source.name} Samples`, "");
    if (!source.samples.length) {
      lines.push("No verified remote source candidate samples.", "");
      continue;
    }

    for (const job of source.samples) {
      lines.push(
        `- ${job.title} - ${job.company} - ${job.location} - ${job.freshness} - score ${job.score} - ${job.url}`,
      );
    }
    lines.push("");

    lines.push(`## ${source.name} Near Misses`, "");
    if (!source.nearMisses.length) {
      lines.push("No near misses.", "");
      continue;
    }

    for (const job of source.nearMisses) {
      lines.push(
        `- ${job.title} - ${job.company} - ${job.location} - ${job.freshness} - score ${job.score} - blocked by ${job.reasons.join(", ")} - ${job.url}`,
      );
    }
    lines.push("");
  }

  fs.writeFileSync(OUTPUT_MD, `${lines.join("\n")}\n`);
}

async function main() {
  const selectedSources = getRequestedSources();
  const sourceReports = [];

  for (const source of selectedSources) {
    console.log(`Auditing ${source}...`);
    const jobs = await fetchSource(source);
    const report = analyzeSource(source, jobs);
    sourceReports.push(report);
    console.log(
      `${source}: raw=${report.counts.raw} unique=${report.counts.unique} verifiedSource=${report.counts.verifiedRemoteBackupCandidates} decision=${report.decision}`,
    );
  }

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Measure verified remote sources without disturbing active direct ATS delivery.",
    activeDeliveryChanged: false,
    targetUser: TARGET_USER,
    config: {
      minBackupScore: MIN_BACKUP_SCORE,
      queryLimit: QUERY_LIMIT,
      himalayasPageLimit: HIMALAYAS_PAGE_LIMIT,
      selectedSources,
    },
    sources: sourceReports,
  };

  writeReports(report);
  console.table(
    sourceReports.map((source) => ({
      source: source.name,
      decision: source.decision,
      raw: source.counts.raw,
      unique: source.counts.unique,
      india_worldwide: source.counts.strictIndiaOrWorldwide,
      backup_fresh: source.counts.backupFresh,
      profile: source.counts.profileMatched,
      backup: source.counts.verifiedRemoteBackupCandidates,
    })),
  );
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
