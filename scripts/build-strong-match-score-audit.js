require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const engine = require("../frontend/lib/jobEngine");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const INPUT_JSON =
  process.env.STRONG_MATCH_SCORE_AUDIT_INPUT_JSON ||
  path.join(REPORTS_DIR, "producer-growth-crawl-diff-latest.json");
const OUTPUT_JSON =
  process.env.STRONG_MATCH_SCORE_AUDIT_JSON ||
  path.join(REPORTS_DIR, "strong-match-score-audit-latest.json");
const OUTPUT_MD =
  process.env.STRONG_MATCH_SCORE_AUDIT_MD ||
  path.join(REPORTS_DIR, "strong-match-score-audit-latest.md");

const TARGET_USER_FALLBACK = {
  id: "score-audit-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, typescript, react, node, ai engineer",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const MAX_COMPONENTS = {
  opportunity: 62,
  profile: 83,
  raw: 145,
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function writeText(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text);
}

function inferSourceFromUrl(url = "") {
  const text = String(url || "").toLowerCase();
  if (text.includes("ashbyhq.com")) return "Ashby";
  if (text.includes("greenhouse.io")) return "Greenhouse";
  if (text.includes("jobs.lever.co")) return "Lever";
  if (text.includes("workable.com")) return "Workable";
  if (text.includes("myworkdayjobs.com") || text.includes("workdayjobs.com")) {
    return "Workday";
  }
  if (text.includes("oraclecloud.com") || text.includes(".fa.")) return "Oracle Cloud";
  if (text.includes("smartrecruiters.com")) return "SmartRecruiters";
  if (text.includes("freshteam.com")) return "Freshteam";
  if (text.includes("keka.com")) return "Keka";
  if (text.includes("jobicy.com")) return "JobicyVerifiedIndia";
  if (text.includes("wellfound.com")) return "WellfoundVerifiedResearch";
  if (text.includes("cutshort.io")) return "CutshortVerifiedIndia";
  return "";
}

function normalizeAuditJob(job = {}) {
  const source = job.source || inferSourceFromUrl(job.url);
  return {
    ...job,
    source,
    source_posted_at: job.source_posted_at || job.sourcePostedAt || job.posted || "",
    first_seen: job.first_seen || job.firstSeenAt || "",
    last_seen: job.last_seen || job.lastSeenAt || "",
    description: job.description || "",
  };
}

function freshnessScoreForBucket(bucket = "") {
  if (bucket === "hot") return 20;
  if (bucket === "fresh") return 16;
  if (bucket === "newly_discovered") return 14;
  if (bucket === "recent") return 8;
  if (bucket === "unknown") return 4;
  return 0;
}

function locationScoreForStatus(status = "") {
  if (["india_remote_verified", "india_verified"].includes(status)) return 24;
  if (status === "global_india_eligible") return 22;
  if (status === "no_restriction_remote") return 20;
  if (status === "india_hybrid_verified") return 18;
  if (status === "india_onsite_verified") return 16;
  if (status === "india_possible") return 8;
  return 12;
}

function roleScoreForJob(job, user) {
  const roleMatch = engine.getDecisionRoleMatch(job, user);
  const classification = engine.classifyJob(job);
  const roleTerms = engine.getRoleTerms(user.job_role);
  const title = engine.normalizeTerm(job.title || "");
  const text = engine.getJobText(job);
  const hasRoleTerm =
    roleTerms.some((term) => engine.includesTerm(title, term)) ||
    roleTerms.some((term) => engine.includesTerm(text, term));

  if (roleMatch === "exact") return { score: 28, roleMatch, classification };
  if (roleMatch === "adjacent") return { score: 24, roleMatch, classification };
  if (classification.role === "software") return { score: 20, roleMatch, classification };
  if (classification.role === "unknown") {
    return { score: hasRoleTerm ? 14 : 6, roleMatch, classification };
  }
  return { score: 0, roleMatch, classification };
}

function skillScoreForJob(job, user) {
  const title = engine.normalizeTerm(job.title || "");
  const text = engine.getJobText(job);
  const stackTerms = engine.getStackTerms(user);
  const titleSkillHits = stackTerms.filter((term) => engine.includesTerm(title, term));
  const textSkillHits = stackTerms.filter((term) => engine.includesTerm(text, term));

  return {
    score: Math.min(25, titleSkillHits.length * 8 + textSkillHits.length * 4),
    titleSkillHits,
    textSkillHits,
  };
}

function experienceScoreForFit(experienceFit = {}) {
  if (experienceFit.status === "experience_verified" && experienceFit.label === "0-2 fit") {
    return 8;
  }
  if (experienceFit.status === "experience_verified" && experienceFit.label === "0-4 fit") {
    return 6;
  }
  if (experienceFit.status === "experience_verified" && experienceFit.label === "4+ fit") {
    return 6;
  }
  if (experienceFit.status === "experience_verified") return 4;
  if (experienceFit.status === "open_level") return 2;
  if (experienceFit.status === "stretch") return -14;
  return 0;
}

function applyKnownVerdict(job, user) {
  const computedLocationFit = engine.getLocationFit(job, user);
  const computedFreshness = engine.getFreshnessInfo(job);
  const computedExperienceFit = engine.getExperienceFit(job, user);
  const locationStatus = job.locationStatus || computedLocationFit.status;
  const freshnessBucket = job.freshnessBucket || computedFreshness.bucket;
  const experienceFit = {
    ...computedExperienceFit,
    status: job.experienceFitStatus || computedExperienceFit.status,
    label: job.experienceFitLabel || computedExperienceFit.label,
    reason: job.experienceFitReason || computedExperienceFit.reason,
  };

  return {
    locationFit: {
      ...computedLocationFit,
      status: locationStatus,
    },
    freshness: {
      ...computedFreshness,
      bucket: freshnessBucket,
      source_posted_at: job.sourcePostedAt || computedFreshness.source_posted_at,
    },
    experienceFit,
  };
}

function percent(score, max) {
  return Math.max(0, Math.min(100, Math.round((score / max) * 100)));
}

function profileLabel(score) {
  if (score >= 80) return "great_profile_fit";
  if (score >= 65) return "moderate_profile_fit";
  return "weak_profile_fit";
}

function decisionLabel({ profileFitScore, opportunityQualityScore, reportedScore, skip }) {
  if (skip) return "SKIP";
  if (profileFitScore >= 80 && opportunityQualityScore >= 80 && reportedScore >= 80) {
    return "APPLY_TODAY";
  }
  if (opportunityQualityScore >= 65 && profileFitScore >= 65 && reportedScore >= 65) {
    return "GOOD_BACKUP";
  }
  return "WATCH";
}

function decisionReason({ decision, profileFitScore, opportunityQualityScore, rejectionReason, flags }) {
  if (decision === "SKIP") {
    return rejectionReason || "clear mismatch for this user profile";
  }
  if (decision === "APPLY_TODAY") {
    return "great opportunity quality and strong profile fit";
  }
  if (decision === "GOOD_BACKUP") {
    return profileFitScore >= 80
      ? "strong profile fit but not enough apply-today proof"
      : "useful opportunity with moderate profile fit";
  }
  if ((flags || []).includes("OVERALL_80_PROFILE_WEAK")) {
    return "high overall score is carried by opportunity quality, not profile fit";
  }
  if (opportunityQualityScore < 75) return "opportunity quality is not strong enough";
  return "watch only until profile or freshness proof improves";
}

function hasClearSkipRejection(rejectionReason = "") {
  return [
    "role",
    "level",
    "location",
    "not_engineering_radar_candidate",
    "not_india_valid",
  ].includes(rejectionReason);
}

function explainStrongMatch(jobInput = {}, user = TARGET_USER_FALLBACK) {
  const job = normalizeAuditJob(jobInput);
  const known = applyKnownVerdict(job, user);
  const role = roleScoreForJob(job, user);
  const skill = skillScoreForJob(job, user);
  const sourceScore = engine.isDirectAtsJob(job)
    ? 18
    : engine.isVerifiedWebSourceJob(job)
      ? 10
      : 6;
  const locationScore = locationScoreForStatus(known.locationFit.status);
  const freshnessScore = freshnessScoreForBucket(known.freshness.bucket);
  const experienceScore = experienceScoreForFit(known.experienceFit);
  const earlyCareerFit = engine.getEarlyCareerFit(job, user);
  const earlyCareerScore =
    known.experienceFit.status === "open_level" && earlyCareerFit.score <= 4
      ? 4
      : earlyCareerFit.score;
  const exactDirectAtsRoleBoost =
    engine.isDirectAtsJob(job) &&
    skill.score < 8 &&
    ["exact", "adjacent"].includes(role.roleMatch) &&
    ["experience_verified", "open_level"].includes(known.experienceFit.status)
      ? 4
      : 0;

  const opportunityQualityRaw = freshnessScore + sourceScore + locationScore;
  const profileFitRaw =
    role.score + skill.score + experienceScore + earlyCareerScore + exactDirectAtsRoleBoost;
  const reconstructedRaw = opportunityQualityRaw + profileFitRaw;
  const reportedScore = Number(job.score || job.reportedScore || 0);
  const opportunityQualityScore = percent(opportunityQualityRaw, MAX_COMPONENTS.opportunity);
  const profileFitScore = percent(profileFitRaw, MAX_COMPONENTS.profile);
  const profileRejectionNoFresh =
    job.profileRejectionNoFresh ||
    job.rejectionReason ||
    engine.getProfileRejectionReason(job, user, { skipFresh: true }) ||
    "";
  const skip = hasClearSkipRejection(profileRejectionNoFresh);
  const flags = [];

  if (reportedScore >= 80 && profileFitScore < 75) flags.push("OVERALL_80_PROFILE_WEAK");
  if (known.experienceFit.status === "open_level" || experienceScore <= 2) {
    flags.push("EXPERIENCE_OPEN_LEVEL_OR_WEAK");
  }
  if (earlyCareerScore <= 4) flags.push("LOW_EARLY_CAREER_EVIDENCE");
  if (["india_hybrid_verified", "india_onsite_verified"].includes(known.locationFit.status)) {
    flags.push("NOT_REMOTE_PRIMARY");
  }
  if (!job.description) flags.push("COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT");
  if (skip) flags.push("PROFILE_REJECT");

  const decision = decisionLabel({
    profileFitScore,
    opportunityQualityScore,
    reportedScore,
    skip,
  });

  return {
    company: job.company || "",
    title: job.title || "",
    location: job.location || "",
    url: job.url || "",
    reportedScore,
    reconstructedRaw,
    reconstructedClamped: Math.min(100, reconstructedRaw),
    opportunityQualityScore,
    profileFitScore,
    profileLabel: profileLabel(profileFitScore),
    decision,
    decisionReason: decisionReason({
      decision,
      profileFitScore,
      opportunityQualityScore,
      rejectionReason: profileRejectionNoFresh,
      flags,
    }),
    tier: job.tier || "",
    source: job.source || "",
    locationStatus: known.locationFit.status,
    freshnessBucket: known.freshness.bucket,
    experienceFitStatus: known.experienceFit.status,
    experienceFitLabel: known.experienceFit.label,
    components: {
      opportunityQuality: {
        freshness: freshnessScore,
        source: sourceScore,
        location: locationScore,
        raw: opportunityQualityRaw,
      },
      profileFit: {
        role: role.score,
        skills: skill.score,
        experience: experienceScore,
        earlyCareer: earlyCareerScore,
        exactDirectAtsRoleBoost,
        raw: profileFitRaw,
      },
    },
    evidence: {
      roleMatch: role.roleMatch,
      classifiedRole: role.classification.role,
      titleSkillHits: skill.titleSkillHits,
      textSkillHits: skill.textSkillHits,
      earlyCareerSignals: earlyCareerFit.signals || [],
      experienceReason: known.experienceFit.reason || "",
    },
    flags,
  };
}

function normalizeCrawlerDecisionJob(row = {}) {
  const raw = row.rawJob || row.job || row;
  const verdict = row.verdict || {};
  const fingerprint = row.fingerprintRow || {};

  return normalizeAuditJob({
    ...raw,
    score: verdict.score ?? raw.score,
    reportedScore: verdict.score ?? raw.reportedScore ?? raw.score,
    tier: verdict.tier || raw.tier || "",
    locationStatus: verdict.locationStatus || raw.locationStatus || "",
    freshnessBucket: verdict.freshnessBucket || raw.freshnessBucket || "",
    sourcePostedAt: verdict.sourcePostedAt || raw.sourcePostedAt || raw.source_posted_at || "",
    source_posted_at: verdict.sourcePostedAt || raw.source_posted_at || raw.sourcePostedAt || "",
    experienceFitStatus: verdict.experienceFitStatus || raw.experienceFitStatus || "",
    experienceFitLabel: verdict.experienceFitLabel || raw.experienceFitLabel || "",
    experienceFitReason: verdict.experienceFitReason || raw.experienceFitReason || "",
    rejectionReason: verdict.rejectionReason || raw.rejectionReason || "",
    first_seen: fingerprint.firstSeenAt || raw.first_seen || raw.firstSeenAt || "",
    last_seen: fingerprint.lastSeenAt || raw.last_seen || raw.lastSeenAt || "",
  });
}

function summarizeDecisionShadowRows(rows = []) {
  const counts = countBy(rows, (row) => row.decision);
  const overall80 = rows.filter((row) => row.reportedScore >= 80);

  return {
    auditedJobs: rows.length,
    applyToday: counts.APPLY_TODAY || 0,
    goodBackup: counts.GOOD_BACKUP || 0,
    watch: counts.WATCH || 0,
    skip: counts.SKIP || 0,
    overall80Plus: overall80.length,
    overall80ProfileWeak: overall80.filter((row) =>
      row.flags.includes("OVERALL_80_PROFILE_WEAK"),
    ).length,
    weakExperience80Plus: overall80.filter((row) =>
      row.flags.includes("EXPERIENCE_OPEN_LEVEL_OR_WEAK"),
    ).length,
    weakEarlyCareer80Plus: overall80.filter((row) =>
      row.flags.includes("LOW_EARLY_CAREER_EVIDENCE"),
    ).length,
  };
}

function countBy(rows = [], mapper) {
  const counts = {};
  for (const row of rows) {
    const key = mapper(row) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function buildDecisionShadowReport({
  rows = [],
  user = TARGET_USER_FALLBACK,
  generatedAt = new Date().toISOString(),
  maxRows = 100,
} = {}) {
  const decisionRank = {
    APPLY_TODAY: 0,
    GOOD_BACKUP: 1,
    WATCH: 2,
    SKIP: 3,
  };
  const auditedRows = rows
    .map((row) => explainStrongMatch(normalizeCrawlerDecisionJob(row), user))
    .sort((left, right) => {
      const rankDiff = decisionRank[left.decision] - decisionRank[right.decision];
      if (rankDiff !== 0) return rankDiff;
      const profileDiff = right.profileFitScore - left.profileFitScore;
      if (profileDiff !== 0) return profileDiff;
      const qualityDiff = right.opportunityQualityScore - left.opportunityQualityScore;
      if (qualityDiff !== 0) return qualityDiff;
      return right.reportedScore - left.reportedScore;
    });

  return {
    generatedAt,
    rule:
      "Report-only Decision Engine shadow. It classifies job+user fit as APPLY_TODAY, GOOD_BACKUP, WATCH, or SKIP and does not change production delivery, scoring, cache writes, Telegram, or producer promotion.",
    targetUser: user,
    summary: summarizeDecisionShadowRows(auditedRows),
    rows: auditedRows.filter((row) => row.decision !== "SKIP").slice(0, maxRows),
    skipSample: auditedRows.filter((row) => row.decision === "SKIP").slice(0, 25),
  };
}

function summarizeRows(rows = []) {
  const overall80 = rows.filter((row) => row.reportedScore >= 80);
  const qualityCarried = overall80.filter((row) =>
    row.flags.includes("OVERALL_80_PROFILE_WEAK"),
  );

  return {
    auditedStrongMatches: rows.length,
    overall80Plus: overall80.length,
    greatProfileFit: rows.filter((row) => row.profileFitScore >= 80).length,
    moderateProfileFit: rows.filter(
      (row) => row.profileFitScore >= 65 && row.profileFitScore < 80,
    ).length,
    weakProfileFit: rows.filter((row) => row.profileFitScore < 65).length,
    qualityCarried80Plus: qualityCarried.length,
    weakExperience80Plus: overall80.filter((row) =>
      row.flags.includes("EXPERIENCE_OPEN_LEVEL_OR_WEAK"),
    ).length,
    weakEarlyCareer80Plus: overall80.filter((row) =>
      row.flags.includes("LOW_EARLY_CAREER_EVIDENCE"),
    ).length,
  };
}

function buildStrongMatchScoreAudit({ input = readJson(INPUT_JSON) } = {}) {
  const user = input.targetUser || TARGET_USER_FALLBACK;
  const rows = (input.strongMatches || [])
    .filter((job) => Number(job.score || 0) >= 80)
    .map((job) => explainStrongMatch(job, user))
    .sort((a, b) => {
      const weakDiff = Number(b.flags.includes("OVERALL_80_PROFILE_WEAK")) -
        Number(a.flags.includes("OVERALL_80_PROFILE_WEAK"));
      if (weakDiff !== 0) return weakDiff;
      const profileDiff = a.profileFitScore - b.profileFitScore;
      if (profileDiff !== 0) return profileDiff;
      return b.reportedScore - a.reportedScore;
    });

  return {
    generatedAt: new Date().toISOString(),
    inputReport: path.relative(process.cwd(), INPUT_JSON),
    rule:
      "Report-only score audit. It does not change scoring, preview delivery, job_cache, Telegram, or producer promotion.",
    note:
      "When the input report has compact rows without descriptions, skill score can be undercounted; experience/location/freshness/source flags remain reliable.",
    maxPossible: MAX_COMPONENTS,
    summary: summarizeRows(rows),
    targetUser: user,
    rows,
  };
}

function renderMarkdown(report) {
  const s = report.summary;
  const lines = [
    "# Strong Match Score Audit",
    "",
    report.rule,
    "",
    `Generated: ${report.generatedAt}`,
    `Input: ${report.inputReport}`,
    "",
    "## Meaning",
    "",
    "`score >= 80` is an internal ranking score, not an 80% placement chance.",
    "",
    "This report splits current `>=80` strong matches into:",
    "",
    "- Opportunity Quality: freshness + source + location",
    "- Profile Fit: role + skills + experience + early-career evidence",
    "",
    "## Summary",
    "",
    `- Audited strong matches: ${s.auditedStrongMatches}`,
    `- Overall >=80: ${s.overall80Plus}`,
    `- Great profile fit: ${s.greatProfileFit}`,
    `- Moderate profile fit: ${s.moderateProfileFit}`,
    `- Weak profile fit: ${s.weakProfileFit}`,
    `- Quality-carried >=80: ${s.qualityCarried80Plus}`,
    `- >=80 with weak/open experience: ${s.weakExperience80Plus}`,
    `- >=80 with weak early-career evidence: ${s.weakEarlyCareer80Plus}`,
    "",
    "## Max Raw Points",
    "",
    "```text",
    "Opportunity Quality max: 62",
    "Profile Fit max:          83",
    "Raw total max:           145",
    "Displayed final:         clamp/cap to 100, then location caps may apply",
    "```",
    "",
    "## Audited Jobs",
    "",
    "| Decision | Company | Title | Reported | Opportunity | Profile | Experience | Flags |",
    "| --- | --- | --- | ---: | ---: | ---: | --- | --- |",
  ];

  for (const row of report.rows) {
    lines.push(
      `| ${row.decision} | ${row.company} | ${row.title} | ${row.reportedScore} | ${row.opportunityQualityScore} | ${row.profileFitScore} | ${row.experienceFitLabel} | ${row.flags.join(", ")} |`,
    );
  }

  lines.push(
    "",
    "## Brutal Read",
    "",
    s.qualityCarried80Plus > 0
      ? "- Some `>=80` jobs are being carried by source/location/freshness quality more than personal fit."
      : "- Current `>=80` jobs are not obviously quality-carried by this audit.",
    "- Do not change delivery from this report alone; use it to decide the next scoring refactor.",
    "- The next product wording should move toward `Great opportunity + profile fit`, not a single magic score.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildStrongMatchScoreAudit();
  writeJson(OUTPUT_JSON, report);
  writeText(OUTPUT_MD, renderMarkdown(report));
  console.log(`Strong match score audit written: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(JSON.stringify(report.summary, null, 2));
}

if (require.main === module) {
  main();
}

module.exports = {
  buildDecisionShadowReport,
  buildStrongMatchScoreAudit,
  explainStrongMatch,
  inferSourceFromUrl,
  normalizeCrawlerDecisionJob,
  summarizeRows,
};
