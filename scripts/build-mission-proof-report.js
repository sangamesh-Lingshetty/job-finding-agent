require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DATA_DIR = path.join(process.cwd(), "data");
const HISTORY_PATH =
  process.env.MISSION_PROOF_HISTORY_JSON ||
  path.join(DATA_DIR, "mission-proof-history.json");
const OUTPUT_JSON =
  process.env.MISSION_PROOF_JSON ||
  path.join(REPORTS_DIR, "mission-proof-latest.json");
const OUTPUT_MD =
  process.env.MISSION_PROOF_MD ||
  path.join(REPORTS_DIR, "mission-proof-latest.md");
const DIFF_REPORT_JSON =
  process.env.MISSION_PROOF_DIFF_JSON ||
  path.join(REPORTS_DIR, "fresh-diff-latest.json");
const FRESH_SIGNAL_REPORT_JSON =
  process.env.MISSION_PROOF_FRESH_SIGNAL_JSON ||
  path.join(REPORTS_DIR, "fresh-job-signal-engine-latest.json");
const DELIVERY_GATE_REPORT_JSON =
  process.env.MISSION_PROOF_DELIVERY_GATE_JSON ||
  path.join(REPORTS_DIR, "delivery-gate-audit-latest.json");

const DAILY_REMOTE_MIN = numberEnv("MISSION_PROOF_DAILY_REMOTE_MIN", 4);
const DAILY_REMOTE_TARGET = numberEnv("MISSION_PROOF_DAILY_REMOTE_TARGET", 5);
const REQUIRED_STREAK_DAYS = numberEnv("MISSION_PROOF_STREAK_DAYS", 7);
const NEW_ARRIVAL_WINDOW_HOURS = numberEnv("MISSION_PROOF_NEW_ARRIVAL_WINDOW_HOURS", 24);
const SOURCE_POSTED_WINDOW_HOURS = numberEnv("MISSION_PROOF_SOURCE_POSTED_WINDOW_HOURS", 48);
const SURFACE_CHECK_TARGET = numberEnv("MISSION_PROOF_SURFACE_CHECK_TARGET", 180);
const SOURCE_MAX_AGE_HOURS = numberEnv("MISSION_PROOF_SOURCE_MAX_AGE_HOURS", 24);
const MIN_MISSION_SCORE = numberEnv("MISSION_PROOF_MIN_SCORE", 80);

const MISSION_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "global_india_eligible",
]);

const BACKUP_REMOTE_LOCATION_STATUSES = new Set(["no_restriction_remote"]);

const MISSION_EXPERIENCE_LEVELS = new Set(["early", "mid"]);
const BACKUP_EXPERIENCE_LEVELS = new Set(["unknown"]);

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function envEnabled(name, fallback = true) {
  const value = process.env[name];
  if (value == null || value === "") return fallback;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}

function uniqueJobs(jobs = []) {
  const seen = new Set();
  const output = [];

  for (const job of jobs) {
    const key = String(job.url || `${job.company || ""}:${job.title || ""}:${job.location || ""}`)
      .trim()
      .toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(job);
  }

  return output;
}

function jobKey(job = {}) {
  return String(job.url || `${job.company || ""}:${job.title || ""}:${job.location || ""}`)
    .trim()
    .toLowerCase();
}

function hoursBetween(left, right) {
  const leftMs = Date.parse(left || "");
  const rightMs = Date.parse(right || "");
  if (!Number.isFinite(leftMs) || !Number.isFinite(rightMs)) return Number.POSITIVE_INFINITY;
  return Math.abs(rightMs - leftMs) / (60 * 60 * 1000);
}

function getRunDate(generatedAt) {
  const parsed = new Date(generatedAt || Date.now());
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function topCounts(counts, limit = 10) {
  return Object.entries(counts || {})
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function isRemoteFirst(job = {}) {
  return MISSION_LOCATION_STATUSES.has(job.locationStatus) ||
    BACKUP_REMOTE_LOCATION_STATUSES.has(job.locationStatus);
}

function isExplicitRemoteIndia(job = {}) {
  return MISSION_LOCATION_STATUSES.has(job.locationStatus);
}

function hasMissionExperienceProof(job = {}) {
  return (
    MISSION_EXPERIENCE_LEVELS.has(String(job.experience || "").toLowerCase()) &&
    (!job.experienceFitStatus || job.experienceFitStatus === "experience_verified") &&
    !hasInternshipSignal(job)
  );
}

function hasBackupExperienceRisk(job = {}) {
  return BACKUP_EXPERIENCE_LEVELS.has(String(job.experience || "").toLowerCase());
}

function isNewArrival(job = {}, generatedAt) {
  if (!job.firstSeenAt) return false;
  return hoursBetween(job.firstSeenAt, generatedAt) <= NEW_ARRIVAL_WINDOW_HOURS;
}

function sourcePostedAt(job = {}) {
  return job.sourcePostedAt || job.source_posted_at || job.posted || "";
}

function isSourcePostedFresh(job = {}, generatedAt) {
  const postedAt = sourcePostedAt(job);
  if (!postedAt) return false;
  return hoursBetween(postedAt, generatedAt) <= SOURCE_POSTED_WINDOW_HOURS;
}

function hasMissionFreshnessProof(job = {}, generatedAt) {
  if (sourcePostedAt(job)) return isSourcePostedFresh(job, generatedAt);
  return isNewArrival(job, generatedAt);
}

function hasMissionScore(job = {}) {
  return Number(job.score || 0) >= MIN_MISSION_SCORE;
}

function jobEvidenceText(job = {}) {
  return [
    job.title,
    job.company,
    job.location,
    job.experience,
    job.experienceFitStatus,
    job.experienceFitLabel,
  ]
    .filter(Boolean)
    .join(" ");
}

function jobExperienceReasonText(job = {}) {
  return String(job.experienceFitReason || "");
}

function hasInternshipSignal(job = {}) {
  return /\bintern(ship)?\b/i.test(jobEvidenceText(job));
}

function hasSeniorSignal(job = {}) {
  return /\b(senior|sr\.?|staff|lead|principal|manager)\b/i.test(jobEvidenceText(job));
}

function hasFourPlusSignal(job = {}) {
  return /\b(4\+|4\s*\+\s*years|minimum\s+4|5\+|6\+|7\+|8\+|five\s+years|six\s+years)\b/i.test(
    `${jobEvidenceText(job)} ${jobExperienceReasonText(job)}`,
  );
}

function experienceLane(job = {}) {
  if (hasInternshipSignal(job) || hasSeniorSignal(job) || hasFourPlusSignal(job)) return "REJECT";
  if (hasMissionExperienceProof(job)) return "VERIFIED_EARLY_CAREER";
  if (hasBackupExperienceRisk(job)) return "OPEN_LEVEL_BACKUP";
  return "REJECT";
}

function missionMissReason(job = {}, generatedAt) {
  if (!isRemoteFirst(job)) return "REMOTE_NOT_VERIFIED";
  if (!isExplicitRemoteIndia(job)) return "INDIA_NOT_VERIFIED";
  if (hasInternshipSignal(job)) return "INTERNSHIP";
  if (hasSeniorSignal(job)) return "SENIOR";
  if (hasFourPlusSignal(job)) return "EXPERIENCE_TOO_HIGH";
  if (hasBackupExperienceRisk(job)) return "OPEN_LEVEL_ONLY";
  if (!hasMissionExperienceProof(job)) return "NO_EXPLICIT_EARLY_CAREER_PROOF";
  if (sourcePostedAt(job) && !isSourcePostedFresh(job, generatedAt)) return "STALE";
  if (!sourcePostedAt(job) && !isNewArrival(job, generatedAt)) return "SOURCE_DATE_UNKNOWN";
  if (!hasMissionScore(job)) return "OTHER";
  return "OTHER";
}

function yieldPer100(count, surfacesChecked) {
  const denominator = Number(surfacesChecked || 0);
  if (!denominator) return 0;
  return Number(((Number(count || 0) / denominator) * 100).toFixed(2));
}

function compactJob(job = {}) {
  return {
    title: job.title || "",
    company: job.company || "",
    location: job.location || "",
    locationStatus: job.locationStatus || "",
    experience: job.experience || "",
    score: Number(job.score || 0),
    freshnessProof: job.freshnessProof || "",
    freshnessBucket: job.freshnessBucket || "",
    posted: job.posted || "",
    sourcePostedAt: job.sourcePostedAt || "",
    firstSeenAt: job.firstSeenAt || "",
    experienceFitStatus: job.experienceFitStatus || "",
    experienceFitLabel: job.experienceFitLabel || "",
    experienceFitReason: job.experienceFitReason || "",
    url: job.url || "",
  };
}

function classifyMissionJobs(strongMatches = [], generatedAt) {
  const uniqueStrong = uniqueJobs(strongMatches).map(compactJob);
  const remoteFirst = uniqueStrong.filter(isRemoteFirst);
  const explicitRemoteIndia = uniqueStrong.filter(isExplicitRemoteIndia);
  const backupNoRestrictionRemote = uniqueStrong.filter((job) =>
    BACKUP_REMOTE_LOCATION_STATUSES.has(job.locationStatus),
  );
  const provenExperience = explicitRemoteIndia.filter(hasMissionExperienceProof);
  const openExperienceRisk = remoteFirst.filter(hasBackupExperienceRisk);
  const missionFreshWindow = provenExperience.filter((job) =>
    hasMissionFreshnessProof(job, generatedAt),
  );
  const missionNewToday = missionFreshWindow.filter(hasMissionScore);
  const explicitMissionNewToday = missionNewToday.filter(isExplicitRemoteIndia);
  const backupRemoteOpenLevel = openExperienceRisk.filter((job) => isNewArrival(job, generatedAt));
  const missionKeys = new Set(missionNewToday.map(jobKey));
  const remoteStrongMissionMisses = remoteFirst
    .filter((job) => !missionKeys.has(jobKey(job)))
    .map((job) => ({
      ...job,
      experienceLane: experienceLane(job),
      missReason: missionMissReason(job, generatedAt),
    }));
  const stalePostedMissionRejects = provenExperience.filter(
    (job) => sourcePostedAt(job) && !isSourcePostedFresh(job, generatedAt),
  );
  const lowScoreMissionRejects = missionFreshWindow.filter((job) => !hasMissionScore(job));

  return {
    uniqueStrong,
    remoteFirst,
    explicitRemoteIndia,
    backupNoRestrictionRemote,
    provenExperience,
    openExperienceRisk,
    missionFreshWindow,
    missionNewToday,
    explicitMissionNewToday,
    backupRemoteOpenLevel,
    remoteStrongMissionMisses,
    stalePostedMissionRejects,
    lowScoreMissionRejects,
  };
}

function diagnose({ diff = {}, mission = {}, deliveryGate = {} }) {
  const summary = diff.summary || {};
  const delivery = deliveryGate.delivery || {};
  const reasons = [];

  if (Number(diff.sourceRunAgeHours || 0) > SOURCE_MAX_AGE_HOURS) {
    reasons.push("source_run_stale");
  }
  if (Number(summary.surfacesChecked || 0) < SURFACE_CHECK_TARGET) {
    reasons.push("crawl_throughput");
  }
  if (Number(summary.remoteStrongMatches || 0) < DAILY_REMOTE_MIN) {
    reasons.push("remote_source_mix");
  }
  if ((mission.missionNewToday || []).length < DAILY_REMOTE_MIN) {
    reasons.push("new_remote_mission_supply");
  }
  if ((mission.openExperienceRisk || []).length > 0) {
    reasons.push("experience_proof_risk");
  }
  if ((mission.stalePostedMissionRejects || []).length > 0) {
    reasons.push("mission_source_freshness");
  }
  if ((mission.lowScoreMissionRejects || []).length > 0) {
    reasons.push("mission_score_floor");
  }
  if (
    Number(delivery.totalAlreadySentRejected || 0) > Number(delivery.totalSendableNow || 0) &&
    Number(delivery.totalAlreadySentRejected || 0) > 0
  ) {
    reasons.push("already_sent_replacement_gap");
  }

  if (!reasons.length) reasons.push("mission_on_track");
  return reasons;
}

function updateHistory(history, entry) {
  const days = Array.isArray(history.days) ? history.days : [];
  const withoutToday = days.filter((day) => day.date !== entry.date);
  const nextDays = [...withoutToday, entry].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const recentDays = nextDays.slice(-30);
  const streak = [...recentDays]
    .reverse()
    .reduce((count, day) => (count === -1 || !day.passed ? -1 : count + 1), 0);

  return {
    updatedAt: entry.generatedAt,
    requiredStreakDays: REQUIRED_STREAK_DAYS,
    currentPassStreakDays: Math.max(0, streak),
    days: recentDays,
  };
}

function buildReportFromInputs({ diff = {}, freshSignal = {}, deliveryGate = {}, history = {} }) {
  const generatedAt = new Date().toISOString();
  const diffGeneratedAt = diff.generatedAt || "";
  const runGeneratedAt = diffGeneratedAt || generatedAt;
  const runDate = getRunDate(runGeneratedAt);
  const sourceRunAgeHours = Number(hoursBetween(runGeneratedAt, generatedAt).toFixed(1));
  const diffWithAge = {
    ...diff,
    sourceRunAgeHours,
  };
  const mission = classifyMissionJobs(diff.strongMatches || [], runGeneratedAt);
  const bottlenecks = diagnose({ diff: diffWithAge, mission, deliveryGate });
  const passed = mission.missionNewToday.length >= DAILY_REMOTE_MIN;
  const excellent = mission.missionNewToday.length >= DAILY_REMOTE_TARGET;
  const historyEntry = {
    date: runDate,
    generatedAt,
    sourceGeneratedAt: runGeneratedAt,
    passed,
    excellent,
    missionNewToday: mission.missionNewToday.length,
    missionFreshWindow: mission.missionFreshWindow.length,
    remoteFirstStrong: mission.remoteFirst.length,
    explicitRemoteIndiaStrong: mission.explicitRemoteIndia.length,
    openExperienceRisk: mission.openExperienceRisk.length,
    surfacesChecked: Number(diff.summary?.surfacesChecked || 0),
    cacheSavedJobs: Number(diff.summary?.cacheSavedJobs || 0),
    bottlenecks,
  };
  const nextHistory = updateHistory(history, historyEntry);
  const experienceMix = countBy(mission.remoteFirst, (job) => job.experience);
  const locationMix = countBy(mission.uniqueStrong, (job) => job.locationStatus);
  const laneMix = countBy(mission.remoteFirst, experienceLane);
  const missionMissReasonMix = countBy(mission.remoteStrongMissionMisses, (job) => job.missReason);
  const surfacesChecked = Number(diff.summary?.surfacesChecked || 0);
  const remoteIndiaJobs =
    Number(diff.summary?.missionRemoteIndiaJobs || 0) || mission.explicitRemoteIndia.length;
  const verifiedEarlyCareerJobs =
    Number(diff.summary?.verifiedEarlyCareerJobs || diff.summary?.remoteEarlyCareerJobs || 0) ||
    mission.provenExperience.length;
  const newMissionProducerCandidates = Array.isArray(diff.surfaceResults)
    ? diff.surfaceResults.filter((surface) => Number(surface.missionStrongMatches || 0) > 0).length
    : Number(diff.summary?.newMissionProducerCandidates || 0);

  return {
    generatedAt,
    sourceGeneratedAt: runGeneratedAt,
    date: runDate,
    status: passed ? "pass" : "blocked",
    target: {
      dailyRemoteMin: DAILY_REMOTE_MIN,
      dailyRemoteTarget: DAILY_REMOTE_TARGET,
      requiredStreakDays: REQUIRED_STREAK_DAYS,
      newArrivalWindowHours: NEW_ARRIVAL_WINDOW_HOURS,
      sourcePostedWindowHours: SOURCE_POSTED_WINDOW_HOURS,
      surfaceCheckTarget: SURFACE_CHECK_TARGET,
      sourceMaxAgeHours: SOURCE_MAX_AGE_HOURS,
      minMissionScore: MIN_MISSION_SCORE,
    },
    summary: {
      sourceRunAgeHours,
      missionNewToday: mission.missionNewToday.length,
      missionFreshWindow: mission.missionFreshWindow.length,
      remoteFirstStrong: mission.remoteFirst.length,
      explicitRemoteIndiaStrong: mission.explicitRemoteIndia.length,
      backupNoRestrictionRemoteStrong: mission.backupNoRestrictionRemote.length,
      backupRemoteOpenLevel: mission.backupRemoteOpenLevel.length,
      openExperienceRisk: mission.openExperienceRisk.length,
      verifiedEarlyCareerJobs,
      openLevelBackupJobs:
        Number(diff.summary?.openLevelBackupJobs || 0) || mission.openExperienceRisk.length,
      strictMissionJobs: mission.missionNewToday.length,
      newMissionProducerCandidates,
      missionYieldPer100Surfaces: yieldPer100(mission.missionNewToday.length, surfacesChecked),
      remoteYieldPer100Surfaces: yieldPer100(remoteIndiaJobs, surfacesChecked),
      earlyCareerYieldPer100Surfaces: yieldPer100(verifiedEarlyCareerJobs, surfacesChecked),
      freshSevenDayJobs: Number(diff.summary?.freshSevenDayJobs || diff.summary?.postedFreshJobs || 0),
      fresh48hJobs: Number(diff.summary?.fresh48hJobs || 0),
      indiaValidJobs: Number(diff.summary?.indiaValidJobs || 0),
      remoteIndiaGlobalIndiaJobs: remoteIndiaJobs,
      softwareFamilyJobs: Number(diff.summary?.softwareFamilyJobs || 0),
      fourPlusRejectedJobs: Number(diff.summary?.fourPlusRejectedJobs || 0),
      seniorRejectedJobs: Number(diff.summary?.seniorRejectedJobs || 0),
      internshipRejectedJobs: Number(diff.summary?.internshipRejectedJobs || 0),
      stalePostedMissionRejects: mission.stalePostedMissionRejects.length,
      lowScoreMissionRejects: mission.lowScoreMissionRejects.length,
      allStrongMatches: mission.uniqueStrong.length,
      surfacesRequested: Number(diff.summary?.surfacesSelected || diff.config?.surfaceLimit || 0),
      surfacesAttempted: surfacesChecked,
      surfacesSucceeded: Number(diff.summary?.surfacesOk || 0),
      surfacesTimedOut: Number(diff.summary?.surfacesTimedOut || 0),
      surfacesChecked,
      jobsFetched: Number(diff.summary?.jobsFetched || 0),
      newFingerprints: Number(diff.summary?.newFingerprints || 0),
      cacheSavedJobs: Number(diff.summary?.cacheSavedJobs || 0),
      deliveryUsersWithSendableNow: Number(deliveryGate.delivery?.usersWithSendableNow || 0),
      deliveryIndiaTelegramUsers: Number(deliveryGate.delivery?.indiaTelegramUsers || 0),
      deliveryTotalSendableNow: Number(deliveryGate.delivery?.totalSendableNow || 0),
      deliveryAlreadySentRejected: Number(deliveryGate.delivery?.totalAlreadySentRejected || 0),
      webQueriesRun: Number(freshSignal.summary?.webRadar?.queriesRun || 0),
      webPromoteCandidates: Number(freshSignal.summary?.webRadar?.promoteCandidates || 0),
      currentPassStreakDays: nextHistory.currentPassStreakDays,
    },
    bottlenecks,
    mixes: {
      remoteExperience: topCounts(experienceMix),
      strongLocation: topCounts(locationMix),
      experienceLane: topCounts(laneMix),
      missionMissReasons: topCounts(missionMissReasonMix),
    },
    missionJobs: mission.missionNewToday.slice(0, 25),
    missionFreshWindowJobs: mission.missionFreshWindow.slice(0, 25),
    backupRemoteOpenLevelJobs: mission.backupRemoteOpenLevel.slice(0, 15),
    backupNoRestrictionRemoteJobs: mission.backupNoRestrictionRemote.slice(0, 15),
    remoteStrongMissionMisses: mission.remoteStrongMissionMisses.slice(0, 50),
    stalePostedMissionRejectJobs: mission.stalePostedMissionRejects.slice(0, 15),
    lowScoreMissionRejectJobs: mission.lowScoreMissionRejects.slice(0, 15),
    history: nextHistory,
  };
}

function buildNextMove(report = {}) {
  const bottlenecks = new Set(report.bottlenecks || []);

  if (bottlenecks.has("source_run_stale")) {
    return "Run the official diff loop now; do not judge today's product health from a stale source run.";
  }
  if (bottlenecks.has("crawl_throughput")) {
    return "Increase official diff crawl coverage first: run 180+ due verified surfaces before spending API credits.";
  }
  if (bottlenecks.has("new_remote_mission_supply")) {
    return "Prioritize producer expansion toward Remote India Ashby/Lever/Greenhouse/Keka/Freshteam sources with explicit 0-4/2-4 proof.";
  }
  if (bottlenecks.has("experience_proof_risk")) {
    return "Keep open-level remote jobs as backup only; do not count them toward mission proof until explicit YOE/title evidence is captured.";
  }
  if (bottlenecks.has("mission_source_freshness")) {
    return `Do not count stale source-posted jobs as mission wins; crawl mission producers and targeted web radar for <=${SOURCE_POSTED_WINDOW_HOURS}h official postings.`;
  }
  if (bottlenecks.has("mission_score_floor")) {
    return "Keep low-score fresh remote jobs as backups; increase source quality instead of lowering the score floor.";
  }
  if (bottlenecks.has("already_sent_replacement_gap")) {
    return "Feed fresh official-source replacements; do not relax gates or resend old cache.";
  }
  return "Keep the loop running every 3-4 hours and promote repeated remote 0-4/2-4 producers.";
}

function formatJob(job) {
  return `- ${job.company} - ${job.title} - ${job.location} - ${job.experienceFitLabel || job.experience || "unknown"} - ${job.freshnessProof || "fresh"} - ${job.url}`;
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const t = report.target || {};
  const lines = [
    "# Mission Proof",
    "",
    `Generated: ${report.generatedAt}`,
    `Source run: ${report.sourceGeneratedAt}`,
    `Status: ${report.status}`,
    `Diff report: ${report.sourceReports?.diff || "reports/fresh-diff-latest.json"}`,
    "",
    "## Mission",
    "",
    `Prove ${t.dailyRemoteMin || 4}-${t.dailyRemoteTarget || 5} real fresh remote-first 0-4/2-4 jobs/day for ${t.requiredStreakDays || 7} consecutive days, with 0 filler.`,
    "",
    "## Scoreboard",
    "",
    `- Mission new today: ${s.missionNewToday || 0}/${t.dailyRemoteMin || 4}`,
    `- Source run age: ${s.sourceRunAgeHours || 0}h/${t.sourceMaxAgeHours || 24}h`,
    `- Official surfaces requested: ${s.surfacesRequested || 0}`,
    `- Official surfaces attempted: ${s.surfacesAttempted || s.surfacesChecked || 0}`,
    `- Official surfaces succeeded: ${s.surfacesSucceeded || 0}`,
    `- Official surfaces timed out: ${s.surfacesTimedOut || 0}`,
    `- Jobs fetched: ${s.jobsFetched || 0}`,
    `- Fresh <=7d jobs: ${s.freshSevenDayJobs || 0}`,
    `- Fresh <=48h jobs: ${s.fresh48hJobs || 0}`,
    `- India eligible jobs: ${s.indiaValidJobs || 0}`,
    `- Remote India/global-India jobs: ${s.remoteIndiaGlobalIndiaJobs || s.explicitRemoteIndiaStrong || 0}`,
    `- Software-family jobs: ${s.softwareFamilyJobs || 0}`,
    `- Verified early-career jobs: ${s.verifiedEarlyCareerJobs || 0}`,
    `- Open-level backup jobs: ${s.openLevelBackupJobs || 0}`,
    `- 4+ rejected jobs: ${s.fourPlusRejectedJobs || 0}`,
    `- Senior rejected jobs: ${s.seniorRejectedJobs || 0}`,
    `- Internship rejected jobs: ${s.internshipRejectedJobs || 0}`,
    `- Strict mission jobs <=${t.sourcePostedWindowHours || 48}h/source-first-seen window: ${s.strictMissionJobs || s.missionFreshWindow || 0}`,
    `- New mission-producer candidates: ${s.newMissionProducerCandidates || 0}`,
    `- Mission yield per 100 surfaces: ${s.missionYieldPer100Surfaces || 0}`,
    `- Remote yield per 100 surfaces: ${s.remoteYieldPer100Surfaces || 0}`,
    `- Early-career yield per 100 surfaces: ${s.earlyCareerYieldPer100Surfaces || 0}`,
    `- Remote-first strong matches: ${s.remoteFirstStrong || 0}`,
    `- Explicit Remote India/global India strong: ${s.explicitRemoteIndiaStrong || 0}`,
    `- Backup no-restriction remote strong: ${s.backupNoRestrictionRemoteStrong || 0}`,
    `- Backup remote open-level jobs: ${s.backupRemoteOpenLevel || 0}`,
    `- Open experience risk: ${s.openExperienceRisk || 0}`,
    `- Stale source-posted mission rejects: ${s.stalePostedMissionRejects || 0}`,
    `- Low-score mission rejects: ${s.lowScoreMissionRejects || 0}`,
    `- All strong matches: ${s.allStrongMatches || 0}`,
    `- Surfaces checked: ${s.surfacesChecked || 0}/${t.surfaceCheckTarget || 180}`,
    `- Jobs fetched/new fingerprints/cache saved: ${s.jobsFetched || 0}/${s.newFingerprints || 0}/${s.cacheSavedJobs || 0}`,
    `- Delivery users sendable: ${s.deliveryUsersWithSendableNow || 0}/${s.deliveryIndiaTelegramUsers || 0}`,
    `- Delivery sendable/already-sent rejects: ${s.deliveryTotalSendableNow || 0}/${s.deliveryAlreadySentRejected || 0}`,
    `- Web queries/promote candidates: ${s.webQueriesRun || 0}/${s.webPromoteCandidates || 0}`,
    `- Current pass streak: ${s.currentPassStreakDays || 0}/${t.requiredStreakDays || 7}`,
    "",
    "## Bottleneck",
    "",
    ...(report.bottlenecks || []).map((item) => `- ${item}`),
    "",
    "## Next Move",
    "",
    `- ${buildNextMove(report)}`,
    "",
    "## Mission Jobs",
    "",
  ];

  if (!report.missionJobs?.length) {
    lines.push("- None reached mission-new-today proof in this run.");
  } else {
    lines.push(...report.missionJobs.map(formatJob));
  }

  lines.push("", "## Fresh Window Mission Candidates", "");
  if (!report.missionFreshWindowJobs?.length) {
    lines.push("- None.");
  } else {
    lines.push(...report.missionFreshWindowJobs.slice(0, 15).map(formatJob));
  }

  lines.push("", "## Backup Remote Open-Level", "");
  if (!report.backupRemoteOpenLevelJobs?.length) {
    lines.push("- None.");
  } else {
    lines.push(...report.backupRemoteOpenLevelJobs.map(formatJob));
  }

  lines.push("", "## Backup No-Restriction Remote", "");
  if (!report.backupNoRestrictionRemoteJobs?.length) {
    lines.push("- None.");
  } else {
    lines.push(...report.backupNoRestrictionRemoteJobs.map(formatJob));
  }

  lines.push("", "## Remote Strong Mission Misses", "");
  if (!report.remoteStrongMissionMisses?.length) {
    lines.push("- None.");
  } else {
    for (const job of report.remoteStrongMissionMisses.slice(0, 30)) {
      lines.push(
        `- ${job.missReason} - ${job.company} - ${job.title} - ${job.location} - ${job.experienceFitLabel || job.experience || "unknown"} - ${job.freshnessProof || "fresh"} - ${job.url}`,
      );
    }
  }

  lines.push("", "## Mission Freshness Rejects", "");
  if (!report.stalePostedMissionRejectJobs?.length) {
    lines.push("- None.");
  } else {
    lines.push(...report.stalePostedMissionRejectJobs.map(formatJob));
  }

  lines.push("", "## Mixes", "");
  lines.push("- Remote experience: " + JSON.stringify(report.mixes?.remoteExperience || []));
  lines.push("- Strong location: " + JSON.stringify(report.mixes?.strongLocation || []));
  lines.push("- Experience lanes: " + JSON.stringify(report.mixes?.experienceLane || []));
  lines.push("- Mission miss reasons: " + JSON.stringify(report.mixes?.missionMissReasons || []));

  return `${lines.join("\n")}\n`;
}

function buildReport() {
  const diff = readJson(DIFF_REPORT_JSON);
  const freshSignal = readJson(FRESH_SIGNAL_REPORT_JSON);
  const deliveryGate = readJson(DELIVERY_GATE_REPORT_JSON);
  const history = readJson(HISTORY_PATH, { days: [] });
  return {
    ...buildReportFromInputs({ diff, freshSignal, deliveryGate, history }),
    sourceReports: {
      diff: path.relative(process.cwd(), DIFF_REPORT_JSON),
      freshSignal: path.relative(process.cwd(), FRESH_SIGNAL_REPORT_JSON),
      deliveryGate: path.relative(process.cwd(), DELIVERY_GATE_REPORT_JSON),
    },
  };
}

function writeReport(report) {
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  writeJson(HISTORY_PATH, report.history || { days: [] });

  if (!envEnabled("MISSION_PROOF_WRITE_DATED", true)) return;

  const datedJson = path.join(REPORTS_DIR, `mission-proof-${report.date}.json`);
  const datedMd = path.join(REPORTS_DIR, `mission-proof-${report.date}.md`);
  writeJson(datedJson, report);
  fs.writeFileSync(datedMd, buildMarkdown(report));
}

function main() {
  const report = buildReport();
  writeReport(report);
  console.log(`Mission proof ${report.status}.`);
  console.log(`Mission new today: ${report.summary.missionNewToday}/${report.target.dailyRemoteMin}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  if (process.env.MISSION_PROOF_REQUIRE_PASS === "1" && report.status !== "pass") {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMarkdown,
  buildReportFromInputs,
  classifyMissionJobs,
  diagnose,
};
