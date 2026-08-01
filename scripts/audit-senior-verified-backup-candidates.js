require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  dedupeJobs,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchAdzunaIndia,
  fetchHimalayasIndia,
  fetchJobicy,
  fetchRemotive,
} = require("../frontend/lib/jobSources");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SENIOR_BACKUP_JSON ||
  path.join(REPORTS_DIR, "senior-verified-backup-candidates-latest.json");
const OUTPUT_MD =
  process.env.SENIOR_BACKUP_MD ||
  path.join(REPORTS_DIR, "senior-verified-backup-candidates-latest.md");
const FETCH_TIMEOUT_MS = Number(process.env.SENIOR_BACKUP_FETCH_TIMEOUT_MS || 90000);
const MIN_SCORE = Number(process.env.SENIOR_BACKUP_MIN_SCORE || 75);
const WINDOW_DAYS = Number(process.env.SENIOR_BACKUP_WINDOW_DAYS || 7);

const SENIOR_USER = {
  id: "senior-verified-backup-audit",
  job_role: "Software Engineer",
  keywords:
    "senior software engineer, senior backend engineer, senior frontend engineer, platform engineer, distributed systems, cloud, api, java, python, node",
  location: "India / Remote",
  experience_level: "Senior / Manager",
};

const QUERIES = [
  "senior software engineer",
  "senior backend engineer",
  "senior frontend engineer",
  "staff software engineer",
  "principal software engineer",
  "platform engineer",
];
const HIMALAYAS_SENIORITIES = ["Senior"];
const SENIOR_BACKUP_SOURCE_MIN_SCORE = {
  AdzunaIndia: Number(process.env.SENIOR_BACKUP_ADZUNA_MIN_SCORE || 85),
  HimalayasIndia: Number(process.env.SENIOR_BACKUP_HIMALAYAS_MIN_SCORE || 80),
  Jobicy: Number(process.env.SENIOR_BACKUP_JOBICY_MIN_SCORE || 80),
  Remotive: Number(process.env.SENIOR_BACKUP_REMOTIVE_MIN_SCORE || 80),
};
const SENIOR_BACKUP_REJECT_COMPANY_PATTERNS = [
  /\bjobgether/i,
  /\bstaffnix/i,
  /\bstaffing\b/i,
  /\brecruit(?:er|ment|ing)?\b/i,
  /\btalent\s*(?:solutions|acquisition|group|pool|500)?\b/i,
  /\bhiring\s+(?:for|partner|agency)\b/i,
  /\bplacement\b/i,
  /\bconsult(?:ant|ing|ancy)?\b/i,
  /\bagency\b/i,
  /\bcareers?\b/i,
];
const SENIOR_BACKUP_REJECT_TITLE_PATTERNS = [
  /\bmanager\b/i,
  /\bdirector\b/i,
  /\bhead\s+of\b/i,
  /\bvp\b/i,
  /\bqa\b/i,
  /\bsdet\b/i,
  /\btest\s+automation\b/i,
  /\bquality\s+assurance\b/i,
  /\bsales\s+engineer\b/i,
  /\bsolutions?\s+(?:engineer|architect|consultant)\b/i,
  /\bimplementation\s+(?:engineer|consultant)\b/i,
  /\bfield\s+service\b/i,
  /\bsupport\s+engineer\b/i,
];

async function withTimeout(label, fetcher) {
  let timeoutId;
  try {
    const jobs = await Promise.race([
      fetcher(),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve({ timeout: true }), FETCH_TIMEOUT_MS);
      }),
    ]);

    if (jobs?.timeout) return { label, jobs: [], timedOut: true, error: "" };
    return { label, jobs: Array.isArray(jobs) ? jobs : [], timedOut: false, error: "" };
  } catch (error) {
    return { label, jobs: [], timedOut: false, error: error?.message || String(error) };
  } finally {
    clearTimeout(timeoutId);
  }
}

function getAgeDays(job = {}) {
  const freshness = getFreshnessInfo(job);
  if (typeof freshness.posted_age_days === "number") return freshness.posted_age_days;
  if (typeof freshness.first_seen_age_days === "number") return freshness.first_seen_age_days;
  return null;
}

function hasCleanSeniorBackupCompany(job = {}) {
  const company = String(job.company || "").trim();
  if (!company) return false;
  if (/(?:https?:?|www\.|\.com|\.in|\.io|\.ai|\.co)\b/i.test(company)) return false;
  return !SENIOR_BACKUP_REJECT_COMPANY_PATTERNS.some((pattern) => pattern.test(company));
}

function getSeniorBackupHygieneReason(job = {}, sourceLabel = "") {
  const source = sourceLabel || job.source || "";
  const sourceMinScore = SENIOR_BACKUP_SOURCE_MIN_SCORE[source] || MIN_SCORE;
  const title = String(job.title || "");
  const locationStatus = getLocationFit(job, SENIOR_USER).status;

  if (!job.id || !job.url || !job.title || !job.company) return "missing_required_fields";
  if (!hasCleanSeniorBackupCompany(job)) return "company_hygiene";
  if (SENIOR_BACKUP_REJECT_TITLE_PATTERNS.some((pattern) => pattern.test(title))) {
    return "title_hygiene";
  }
  if (source === "AdzunaIndia" && scoreOpportunityForUser(job, SENIOR_USER, { skipFresh: true }) < sourceMinScore) {
    return "adzuna_low_score";
  }
  if (source !== "AdzunaIndia" && scoreOpportunityForUser(job, SENIOR_USER, { skipFresh: true }) < sourceMinScore) {
    return "source_low_score";
  }

  return "";
}

function countBy(rows, keyFor) {
  return rows.reduce((counts, row) => {
    const key = keyFor(row) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function inspectJob(job, sourceLabel) {
  const ageDays = getAgeDays(job);
  const freshnessPassed = typeof ageDays === "number" && ageDays <= WINDOW_DAYS && ageDays >= -1;
  const indiaPassed = isVerifiedLocationEligibleForUser(job, SENIOR_USER);
  const rejectionReason =
    freshnessPassed && indiaPassed
      ? getProfileRejectionReason(job, SENIOR_USER, { skipFresh: true })
      : "";
  const score =
    freshnessPassed && indiaPassed && !rejectionReason
      ? scoreOpportunityForUser(job, SENIOR_USER, { skipFresh: true })
      : 0;
  const locationFit = getLocationFit(job, SENIOR_USER);
  const seniorHygieneReason =
    freshnessPassed && indiaPassed && !rejectionReason
      ? getSeniorBackupHygieneReason(job, sourceLabel)
      : "";
  const seniorHygienePassed = !seniorHygieneReason;

  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.source || sourceLabel,
    sourceLabel,
    posted: job.posted || "",
    url: job.url,
    ageDays,
    freshnessPassed,
    indiaPassed,
    rejectionReason,
    seniorHygieneReason,
    seniorHygienePassed,
    score,
    locationStatus: locationFit.status,
    passed: freshnessPassed && indiaPassed && !rejectionReason && seniorHygienePassed && score >= MIN_SCORE,
  };
}

async function buildReport() {
  const sources = [
    ["AdzunaIndia", () => fetchAdzunaIndia(QUERIES)],
    ["HimalayasIndia", () =>
      fetchHimalayasIndia(QUERIES, {
        seniorities: HIMALAYAS_SENIORITIES,
        queryLimit: Number(process.env.SENIOR_BACKUP_HIMALAYAS_QUERY_LIMIT || 4),
        pageLimit: Number(process.env.SENIOR_BACKUP_HIMALAYAS_PAGE_LIMIT || 1),
        requestDelayMs: Number(process.env.SENIOR_BACKUP_HIMALAYAS_DELAY_MS || 150),
      })],
    ["Jobicy", () => fetchJobicy(QUERIES)],
    ["Remotive", () => fetchRemotive(QUERIES)],
  ];
  const sourceResults = [];

  for (const [label, fetcher] of sources) {
    const result = await withTimeout(label, fetcher);
    sourceResults.push(result);
    console.log(`${label}: raw=${result.jobs.length}${result.timedOut ? " timeout" : result.error ? ` error=${result.error}` : ""}`);
  }

  const inspected = sourceResults.flatMap((source) =>
    dedupeJobs(source.jobs).map((job) => inspectJob(job, source.label)),
  );
  const unique = dedupeJobs(inspected);
  const passed = unique.filter((job) => job.passed);
  const seniorProfilePassed = unique.filter(
    (job) => job.indiaPassed && job.freshnessPassed && !job.rejectionReason,
  );

  return {
    generatedAt: new Date().toISOString(),
    reportOnly: true,
    liveDeliveryChanged: false,
    targetUser: SENIOR_USER,
    rules: {
      windowDays: WINDOW_DAYS,
      minScore: MIN_SCORE,
      note:
        "These are senior verified source candidates only. They now include report-only source hygiene, but still do not write cache, preview, Telegram, or source registry.",
      sourceMinScores: SENIOR_BACKUP_SOURCE_MIN_SCORE,
    },
    sources: sourceResults.map((source) => ({
      label: source.label,
      raw: source.jobs.length,
      timedOut: source.timedOut,
      error: source.error,
    })),
    summary: {
      raw: sourceResults.reduce((sum, source) => sum + source.jobs.length, 0),
      unique: unique.length,
      indiaPassed: unique.filter((job) => job.indiaPassed).length,
      freshnessPassed: unique.filter((job) => job.freshnessPassed).length,
      seniorProfilePassed: seniorProfilePassed.length,
      seniorHygienePassed: seniorProfilePassed.filter((job) => job.seniorHygienePassed).length,
      rejectedSeniorHygiene: unique.filter((job) => job.seniorHygieneReason).length,
      finalCandidates: passed.length,
      companies: new Set(passed.map((job) => job.company).filter(Boolean)).size,
    },
    hygieneRejections: countBy(
      seniorProfilePassed.filter((job) => job.seniorHygieneReason),
      (job) => job.seniorHygieneReason,
    ),
    finalBySource: countBy(passed, (job) => job.sourceLabel),
    candidates: passed
      .sort((left, right) => right.score - left.score)
      .slice(0, 50),
  };
}

function buildMarkdown(report) {
  const lines = [];
  lines.push(`# Senior Verified Source Candidate Audit - ${report.generatedAt.slice(0, 10)}`);
  lines.push("");
  lines.push("Report-only. This does not write cache, preview, Telegram, or source registry.");
  lines.push("");
  lines.push(`- Raw jobs: ${report.summary.raw}`);
  lines.push(`- Unique jobs: ${report.summary.unique}`);
  lines.push(`- India passed: ${report.summary.indiaPassed}`);
  lines.push(`- Freshness passed: ${report.summary.freshnessPassed}`);
  lines.push(`- Senior profile passed: ${report.summary.seniorProfilePassed}`);
  lines.push(`- Senior hygiene passed: ${report.summary.seniorHygienePassed}`);
  lines.push(`- Rejected by senior hygiene: ${report.summary.rejectedSeniorHygiene}`);
  lines.push(`- Final candidates: ${report.summary.finalCandidates}`);
  lines.push(`- Companies: ${report.summary.companies}`);
  lines.push("");
  lines.push("## Sources");
  lines.push("");
  lines.push("| Source | Raw | Status |");
  lines.push("| --- | ---: | --- |");
  for (const source of report.sources) {
    const status = source.timedOut ? "timeout" : source.error ? `error: ${source.error}` : "ok";
    lines.push(`| ${source.label} | ${source.raw} | ${status} |`);
  }
  lines.push("");
  lines.push("## Final By Source");
  lines.push("");
  const sourceEntries = Object.entries(report.finalBySource || {});
  if (!sourceEntries.length) {
    lines.push("_No source produced final senior candidates after hygiene._");
  } else {
    lines.push("| Source | Final |");
    lines.push("| --- | ---: |");
    for (const [source, count] of sourceEntries) {
      lines.push(`| ${source} | ${count} |`);
    }
  }
  lines.push("");
  lines.push("## Hygiene Rejections");
  lines.push("");
  const hygieneEntries = Object.entries(report.hygieneRejections || {});
  if (!hygieneEntries.length) {
    lines.push("_No senior hygiene rejections._");
  } else {
    lines.push("| Reason | Count |");
    lines.push("| --- | ---: |");
    for (const [reason, count] of hygieneEntries) {
      lines.push(`| ${reason} | ${count} |`);
    }
  }
  lines.push("");
  lines.push("## Candidates");
  lines.push("");
  if (!report.candidates.length) {
    lines.push("_No senior verified source candidates passed this run._");
  } else {
    for (const job of report.candidates.slice(0, 20)) {
      lines.push(`- ${job.company}: ${job.title} (${job.sourceLabel}, ${job.location}, score ${job.score}, posted ${job.posted || "unknown"})`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function main() {
  const report = await buildReport();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(JSON.stringify(report.summary, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildReport,
  getSeniorBackupHygieneReason,
  inspectJob,
};
