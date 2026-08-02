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
  isDirectAtsJob,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
  isVerifiedJuniorBackupFreshnessEligible,
  isVerifiedWebSourceJob,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchAdzunaIndia,
  fetchAdzunaVerifiedIndia,
  fetchArbeitnow,
  fetchAshby,
  fetchCutshortVerifiedIndia,
  fetchFindWork,
  fetchGreenhouse,
  fetchHimalayas,
  fetchHimalayasIndia,
  fetchHimalayasVerifiedIndia,
  fetchJobicy,
  fetchJobicyVerifiedIndia,
  fetchJobsCollider,
  fetchLever,
  fetchProductCompanyJobs,
  fetchRemoteOK,
  fetchRemotive,
  fetchRemotiveIndia,
  fetchRemotiveVerifiedIndia,
  fetchTheMuse,
  fetchTheMuseIndia,
  fetchVerifiedJuniorResearchJobs,
  fetchWeWorkRemotely,
  fetchWorkable,
  getVerifiedBoardBackupRejectionReason,
} = require("../frontend/lib/jobSources");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.MIXED_SOURCE_GATE_JSON ||
  path.join(REPORTS_DIR, "mixed-source-gate-latest.json");
const OUTPUT_MD =
  process.env.MIXED_SOURCE_GATE_MD ||
  path.join(REPORTS_DIR, "mixed-source-gate-latest.md");
const RUN_NETWORK = process.env.MIXED_SOURCE_RUN_NETWORK === "1";
const FETCH_TIMEOUT_MS = Number(process.env.MIXED_SOURCE_FETCH_TIMEOUT_MS || 90000);
const QUERY_LIMIT = Number(process.env.MIXED_SOURCE_QUERY_LIMIT || 3);
const HIMALAYAS_PAGE_LIMIT = Number(process.env.MIXED_SOURCE_HIMALAYAS_PAGE_LIMIT || 1);

const TARGET_USER = {
  id: "mixed-source-software-0-4",
  job_role: process.env.MIXED_SOURCE_ROLE || "Software Engineer",
  keywords:
    process.env.MIXED_SOURCE_KEYWORDS ||
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, react, node, python, java, api",
  location: process.env.MIXED_SOURCE_LOCATION || "India / Remote",
  experience_level: process.env.MIXED_SOURCE_EXPERIENCE || "0-4 years",
};

const SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "software engineer i",
  "sde 1",
  "junior software engineer",
  "backend engineer",
  "frontend engineer",
  "full stack engineer",
  "react engineer",
  "node engineer",
  "python engineer",
  "java engineer",
];

const SOURCE_CATALOG = [
  {
    id: "product_company_radar",
    label: "ProductCompanyRadar",
    kind: "direct_ats",
    status: "live_direct_ats",
    lane: "Apply Today / Strong Match / Explore Older",
    fetchMode: "default",
    reason: "Approved company registry and direct ATS adapters.",
  },
  {
    id: "wellfound_verified_research",
    label: "WellfoundVerifiedResearch",
    kind: "job_board_research",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    reason: "Manual research-backed rows already pass strict verified source gates before display.",
  },
  {
    id: "adzuna_verified_india",
    label: "AdzunaVerifiedIndia",
    kind: "job_board_api",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    requiresEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
    reason: "Credential-gated India API rows pass strict verified source gates before display.",
  },
  {
    id: "cutshort_verified_india",
    label: "CutshortVerifiedIndia",
    kind: "job_board_scrape",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    reason: "India product/startup rows are filtered for remote-only junior software supply.",
  },
  {
    id: "jobicy_verified_india",
    label: "JobicyVerifiedIndia",
    kind: "job_board_api",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    reason: "Remote jobs API with strict junior/India/no-restriction gate.",
  },
  {
    id: "remotive_verified_india",
    label: "RemotiveVerifiedIndia",
    kind: "job_board_api",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    reason: "Remote API search rows are allowed only after strict verified source gate.",
  },
  {
    id: "himalayas_verified_india",
    label: "HimalayasVerifiedIndia",
    kind: "job_board_api",
    status: "live_verified_source",
    lane: "Verified Source",
    fetchMode: "default",
    reason: "Public remote API supports country/worldwide/seniority filters.",
  },
  {
    id: "remotive_india",
    label: "RemotiveIndia",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until promoted into verified source",
    fetchMode: "default",
    reason: "Useful source, but generic rows should not display without verified source label.",
  },
  {
    id: "the_muse_india",
    label: "TheMuseIndia",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "Useful India search source, but not yet promoted to verified source.",
  },
  {
    id: "adzuna_india",
    label: "AdzunaIndia",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None; use AdzunaVerifiedIndia for display",
    fetchMode: "default",
    requiresEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
    reason: "Raw Adzuna rows are discovery input; verified variant is the display path.",
  },
  {
    id: "himalayas_india",
    label: "HimalayasIndia",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None; use HimalayasVerifiedIndia for display",
    fetchMode: "default",
    reason: "Raw source for measuring supply before verified source promotion.",
  },
  {
    id: "jobicy",
    label: "Jobicy",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None; use JobicyVerifiedIndia for display",
    fetchMode: "default",
    reason: "Generic global rows can discover companies but should not display directly.",
  },
  {
    id: "remotive",
    label: "Remotive",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None; use RemotiveVerifiedIndia for display",
    fetchMode: "default",
    reason: "Generic global rows can discover companies but should not display directly.",
  },
  {
    id: "himalayas",
    label: "Himalayas",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None; use HimalayasVerifiedIndia for display",
    fetchMode: "default",
    reason: "Generic global rows can discover companies but should not display directly.",
  },
  {
    id: "remoteok",
    label: "RemoteOK",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "Broad remote feed; too noisy for direct display without strict source-specific proof.",
  },
  {
    id: "arbeitnow",
    label: "Arbeitnow",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "Broad job feed; measure only before any promotion.",
  },
  {
    id: "findwork",
    label: "FindWork",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    requiresEnv: ["FINDWORK_API_KEY"],
    reason: "API-key source; potentially useful but not verified source yet.",
  },
  {
    id: "weworkremotely",
    label: "WeWorkRemotely",
    kind: "job_board_rss",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "Remote RSS feed; likely senior/global-heavy until measured.",
  },
  {
    id: "jobscollider",
    label: "JobsCollider",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "Broad remote API; keep report-only until quality is proven.",
  },
  {
    id: "themuse",
    label: "TheMuse",
    kind: "job_board_api",
    status: "discovery_only",
    lane: "None until source-specific verified gate exists",
    fetchMode: "default",
    reason: "General board API; India-specific variant remains report-only.",
  },
  {
    id: "greenhouse_legacy",
    label: "Greenhouse legacy boards",
    kind: "direct_ats_legacy",
    status: "discovery_only",
    lane: "None; ProductCompanyRadar owns approved ATS display",
    fetchMode: "default",
    reason: "Legacy slug list is not the approved registry path.",
  },
  {
    id: "ashby_legacy",
    label: "Ashby legacy boards",
    kind: "direct_ats_legacy",
    status: "discovery_only",
    lane: "None; ProductCompanyRadar owns approved ATS display",
    fetchMode: "default",
    reason: "Legacy slug list is not the approved registry path.",
  },
  {
    id: "lever_legacy",
    label: "Lever legacy boards",
    kind: "direct_ats_legacy",
    status: "discovery_only",
    lane: "None; ProductCompanyRadar owns approved ATS display",
    fetchMode: "default",
    reason: "Legacy slug list is not the approved registry path.",
  },
  {
    id: "workable_legacy",
    label: "Workable legacy boards",
    kind: "direct_ats_legacy",
    status: "discovery_only",
    lane: "None; ProductCompanyRadar owns approved ATS display",
    fetchMode: "default",
    reason: "Legacy slug list is not the approved registry path.",
  },
  {
    id: "jooble",
    label: "Jooble",
    kind: "job_board_api",
    status: "disabled",
    lane: "None",
    fetchMode: "unsupported_in_preview_engine",
    reason: "Discovery script only; broad aggregator risk is too high for display.",
  },
  {
    id: "yc_work_at_startup",
    label: "YC Work at a Startup",
    kind: "startup_board",
    status: "discovery_only",
    lane: "Role-first discovery and official ATS backtrace only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "Good for YC/product startup leads. Display only after official company/ATS proof or strict verified-source admission.",
  },
  {
    id: "arc_dev_remote_india",
    label: "Arc.dev Remote India",
    kind: "remote_startup_platform",
    status: "discovery_only",
    lane: "Role-first discovery and official ATS backtrace only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "Remote India-focused public source. Use to find strong companies and roles first, then backtrace to official company/ATS before direct promotion.",
  },
  {
    id: "crossover_india",
    label: "Crossover India",
    kind: "remote_company_platform",
    status: "discovery_only",
    lane: "Senior verified-source candidate only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "Useful for remote India senior/4+ profiles, but should not pad 0-4 delivery.",
  },
  {
    id: "remote_rocketship",
    label: "Remote Rocketship",
    kind: "remote_job_board",
    status: "discovery_only",
    lane: "Company discovery only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "Potential remote-company discovery source. Keep report-only until source quality and official links are proven.",
  },
  {
    id: "instahyre",
    label: "Instahyre",
    kind: "india_startup_platform",
    status: "blocked_report_only",
    lane: "Official URL extraction only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "India-startup signal can be useful, but no stable public API is approved for live display.",
  },
  {
    id: "naukri_apify",
    label: "Naukri Apify",
    kind: "job_board_scraper",
    status: "blocked_report_only",
    lane: "Market signal and official URL extraction only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "Huge volume but high noise and board-scraper risk. Never display raw rows in NextOffer.",
  },
  {
    id: "linkedin_easy_apply",
    label: "LinkedIn Easy Apply",
    kind: "job_board_scraper",
    status: "blocked_report_only",
    lane: "Market signal and official URL extraction only",
    fetchMode: "unsupported_in_preview_engine",
    reason:
      "High-volume source, but login/bot-protection risk makes it unsuitable for live supply.",
  },
  {
    id: "hn_who_is_hiring",
    label: "HN Who Is Hiring",
    kind: "community_thread",
    status: "discovery_only",
    lane: "Company discovery only",
    fetchMode: "unsupported_in_preview_engine",
    reason: "Useful lead source but not structured enough for direct display.",
  },
  {
    id: "hirebase",
    label: "Hirebase",
    kind: "job_board_discovery",
    status: "discovery_only",
    lane: "Company discovery only",
    fetchMode: "unsupported_in_preview_engine",
    reason: "Discovery audit exists; do not display directly.",
  },
];

const FETCHERS = {
  product_company_radar: () => fetchProductCompanyJobs(),
  wellfound_verified_research: () => fetchVerifiedJuniorResearchJobs([TARGET_USER]),
  adzuna_verified_india: (queries) => fetchAdzunaVerifiedIndia(queries, [TARGET_USER]),
  cutshort_verified_india: () => fetchCutshortVerifiedIndia([TARGET_USER]),
  jobicy_verified_india: (queries) => fetchJobicyVerifiedIndia(queries, [TARGET_USER]),
  remotive_verified_india: (queries) => fetchRemotiveVerifiedIndia(queries, [TARGET_USER]),
  himalayas_verified_india: (queries) => fetchHimalayasVerifiedIndia(queries, [TARGET_USER]),
  remotive_india: (queries) => fetchRemotiveIndia(queries),
  the_muse_india: (queries) => fetchTheMuseIndia(queries),
  adzuna_india: (queries) => fetchAdzunaIndia(queries),
  himalayas_india: (queries) =>
    fetchHimalayasIndia(queries, { queryLimit: QUERY_LIMIT, pageLimit: HIMALAYAS_PAGE_LIMIT }),
  jobicy: (queries) => fetchJobicy(queries),
  remotive: () => fetchRemotive(),
  himalayas: (queries) => fetchHimalayas(queries.slice(0, QUERY_LIMIT)),
  remoteok: () => fetchRemoteOK(),
  arbeitnow: () => fetchArbeitnow(),
  findwork: () => fetchFindWork(),
  weworkremotely: () => fetchWeWorkRemotely(),
  jobscollider: (queries) => fetchJobsCollider(queries.slice(0, QUERY_LIMIT)),
  themuse: () => fetchTheMuse(),
  greenhouse_legacy: () => fetchGreenhouse(),
  ashby_legacy: () => fetchAshby(),
  lever_legacy: () => fetchLever(),
  workable_legacy: () => fetchWorkable(),
};

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function getSourceCatalog() {
  return SOURCE_CATALOG.map((source) => ({ ...source }));
}

function getSourceInventory(catalog = SOURCE_CATALOG) {
  const byStatus = countBy(catalog, (source) => source.status);
  const byKind = countBy(catalog, (source) => source.kind);

  return {
    totalSources: catalog.length,
    liveDirectAts: byStatus.live_direct_ats || 0,
    liveVerifiedBackup: (byStatus.live_verified_source || 0) + (byStatus.live_verified_backup || 0),
    discoveryOnly: byStatus.discovery_only || 0,
    blockedReportOnly: byStatus.blocked_report_only || 0,
    disabled: byStatus.disabled || 0,
    byStatus,
    byKind,
  };
}

function hasMissingEnv(source) {
  return (source.requiresEnv || []).filter((name) => !process.env[name]);
}

function isRunnableSource(source) {
  return Boolean(FETCHERS[source.id]) && source.fetchMode !== "unsupported_in_preview_engine";
}

function selectedSourceIds() {
  const raw = process.env.MIXED_SOURCE_IDS || "";
  if (!raw.trim()) return null;

  return new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

async function runWithTimeout(source, queries) {
  const fetcher = FETCHERS[source.id];
  if (!fetcher) return { skipped: true, reason: "no_fetcher", jobs: [] };

  const missingEnv = hasMissingEnv(source);
  if (missingEnv.length) {
    return {
      skipped: true,
      reason: `missing_env:${missingEnv.join(",")}`,
      jobs: [],
    };
  }

  let timeoutId;
  try {
    const result = await Promise.race([
      fetcher(queries, [TARGET_USER]),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve({ timeout: true }), FETCH_TIMEOUT_MS);
      }),
    ]);

    if (Array.isArray(result)) return { jobs: dedupeJobs(result) };
    return { timeout: Boolean(result?.timeout), jobs: [] };
  } catch (error) {
    return { error, jobs: [] };
  } finally {
    clearTimeout(timeoutId);
  }
}

function inspectJob(job, source) {
  const freshness = getFreshnessInfo(job);
  const locationFit = getLocationFit(job, TARGET_USER);
  const experienceFit = getExperienceFit(job, TARGET_USER);
  const indiaPassed = isStrictIndiaCacheJob(job);
  const previewActive = isPreviewActiveJob(job);
  const backupFresh = isVerifiedJuniorBackupFreshnessEligible(job);
  const rejectionReason = indiaPassed
    ? getProfileRejectionReason(job, TARGET_USER, { skipFresh: true })
    : "location";
  const score = rejectionReason
    ? 0
    : scoreOpportunityForUser(job, TARGET_USER, { skipFresh: true });
  const isLiveVerifiedSource =
    source.status === "live_verified_source" || source.status === "live_verified_backup";
  const verifiedBackupReject = isLiveVerifiedSource
    ? getVerifiedBoardBackupRejectionReason(job, [TARGET_USER])
    : "";

  return {
    id: job.id || "",
    title: job.title || "",
    company: job.company || "",
    location: job.location || "",
    source: job.source || source.label,
    url: job.url || "",
    posted: job.posted || "",
    freshnessLabel: freshness.label,
    freshnessBucket: freshness.bucket,
    locationStatus: locationFit.status,
    experienceLabel: experienceFit.label,
    experienceStatus: experienceFit.status,
    indiaPassed,
    previewActive,
    backupFresh,
    profilePassed: indiaPassed && previewActive && !rejectionReason && score >= 65,
    score,
    directAts: isDirectAtsJob(job),
    verifiedWeb: isVerifiedWebSourceJob(job),
    rejectionReason,
    verifiedBackupReject,
  };
}

function getSourceDecision(source, metrics) {
  if (source.status === "disabled") return "keep_disabled";
  if (source.status === "blocked_report_only") return "keep_blocked_report_only";
  if (source.status === "live_direct_ats") return "keep_primary_direct_ats";
  if (source.status === "live_verified_source" || source.status === "live_verified_backup") {
    return metrics.visibleVerifiedBackup > 0
      ? "keep_live_verified_source"
      : "live_verified_source_no_visible_rows_in_this_run";
  }

  if (metrics.verifiedBackupCandidates >= 5 && metrics.companies >= 3) {
    return "candidate_for_verified_source_promotion";
  }

  if (metrics.profilePassed > 0 || metrics.indiaFreshnessPassed > 0) {
    return "keep_discovery_measure_again";
  }

  return "keep_discovery_only";
}

function analyzeSource(source, fetchResult = { jobs: [] }) {
  const jobs = Array.isArray(fetchResult.jobs) ? fetchResult.jobs : [];
  const inspected = jobs.map((job) => inspectJob(job, source));
  const rejectionBreakdown = countBy(
    inspected.filter((job) => job.rejectionReason),
    (job) => job.rejectionReason,
  );
  const verifiedBackupRejectBreakdown = countBy(
    inspected.filter((job) => job.verifiedBackupReject),
    (job) => job.verifiedBackupReject,
  );
  const queue = buildUserDecisionQueue(jobs, TARGET_USER, {
    applyTodayLimit: 5,
    goodBackupLimit: 10,
    exploreOlderLimit: 5,
    verifiedWebLimit: 10,
    maxPerCompany: 1,
    freshnessWindow: "preview",
  });
  const visibleVerifiedBackup = queue.verifiedWeb.length;
  const visibleDirect =
    queue.applyToday.length + queue.goodBackup.length + queue.exploreOlder.length;
  const verifiedBackupCandidates =
    source.status === "live_verified_source" || source.status === "live_verified_backup"
      ? inspected.filter((job) => !job.verifiedBackupReject).length
      : inspected.filter(
          (job) =>
            job.indiaPassed &&
            job.backupFresh &&
            !job.rejectionReason &&
            job.score >= 80,
        ).length;
  const metrics = {
    raw: jobs.length,
    unique: jobs.length,
    companies: new Set(inspected.map((job) => job.company).filter(Boolean)).size,
    indiaPassed: inspected.filter((job) => job.indiaPassed).length,
    previewActive: inspected.filter((job) => job.previewActive).length,
    backupFresh: inspected.filter((job) => job.backupFresh).length,
    indiaFreshnessPassed: inspected.filter((job) => job.indiaPassed && job.previewActive).length,
    profilePassed: inspected.filter((job) => job.profilePassed).length,
    verifiedBackupCandidates,
    visibleDirect,
    visibleVerifiedBackup,
  };

  return {
    ...source,
    runnable: isRunnableSource(source),
    skipped: Boolean(fetchResult.skipped),
    skipReason: fetchResult.reason || "",
    timedOut: Boolean(fetchResult.timeout),
    error: fetchResult.error?.message || "",
    missingEnv: hasMissingEnv(source),
    decision: getSourceDecision(source, metrics),
    metrics,
    rejectionBreakdown,
    verifiedBackupRejectBreakdown,
    samples: inspected
      .filter(
        (job) =>
          job.profilePassed ||
          (!job.verifiedBackupReject &&
            (source.status === "live_verified_source" ||
              source.status === "live_verified_backup")),
      )
      .sort((left, right) => right.score - left.score)
      .slice(0, 8),
  };
}

async function buildReport(options = {}) {
  const catalog = getSourceCatalog();
  const selected = selectedSourceIds();
  const queries = SEARCH_QUERIES.slice(0, QUERY_LIMIT);
  const sourceReports = [];

  for (const source of catalog) {
    if (selected && !selected.has(source.id)) {
      sourceReports.push(analyzeSource(source, { skipped: true, reason: "not_selected", jobs: [] }));
      continue;
    }

    if (!options.runNetwork) {
      sourceReports.push(analyzeSource(source, { skipped: true, reason: "network_disabled", jobs: [] }));
      continue;
    }

    if (!isRunnableSource(source)) {
      sourceReports.push(analyzeSource(source, { skipped: true, reason: "unsupported_fetch_mode", jobs: [] }));
      continue;
    }

    console.log(`Auditing ${source.id}...`);
    const fetchResult = await runWithTimeout(source, queries);
    const report = analyzeSource(source, fetchResult);
    sourceReports.push(report);
    console.log(
      `${source.id}: raw=${report.metrics.raw} profile=${report.metrics.profilePassed} verifiedSource=${report.metrics.verifiedBackupCandidates} decision=${report.decision}`,
    );
  }

  const totals = sourceReports.reduce(
    (acc, source) => {
      acc.raw += source.metrics.raw;
      acc.indiaPassed += source.metrics.indiaPassed;
      acc.profilePassed += source.metrics.profilePassed;
      acc.verifiedBackupCandidates += source.metrics.verifiedBackupCandidates;
      acc.visibleDirect += source.metrics.visibleDirect;
      acc.visibleVerifiedBackup += source.metrics.visibleVerifiedBackup;
      return acc;
    },
    {
      raw: 0,
      indiaPassed: 0,
      profilePassed: 0,
      verifiedBackupCandidates: 0,
      visibleDirect: 0,
      visibleVerifiedBackup: 0,
    },
  );

  return {
    generatedAt: new Date().toISOString(),
    activeProductChanged: false,
    networkRun: Boolean(options.runNetwork),
    targetUser: TARGET_USER,
    config: {
      queryLimit: QUERY_LIMIT,
      himalayasPageLimit: HIMALAYAS_PAGE_LIMIT,
      fetchTimeoutMs: FETCH_TIMEOUT_MS,
      selectedSourceIds: selected ? [...selected] : "all",
    },
    inventory: getSourceInventory(catalog),
    weekTarget: {
      approvedDirectAtsCompanies: "70-100",
      watchVerificationCandidates: "500+",
      verifiedBackupSourcesWired: "5-10",
      dailyReportMustSeparate: [
        "direct ATS visible",
        "verified source visible",
        "rejected senior/noisy",
        "rejected location",
        "rejected stale",
        "final visible jobs",
      ],
    },
    totals,
    sources: sourceReports,
  };
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function buildMarkdown(report) {
  const lines = [];
  lines.push(`# Mixed Source Gate Report - ${report.generatedAt.slice(0, 10)}`);
  lines.push("");
  lines.push("Report-only. This does not write to preview, Telegram, job_cache, or ProductCompanyRadar.");
  lines.push("");
  lines.push("## Inventory");
  lines.push("");
  lines.push(`- Total sources tracked: ${report.inventory.totalSources}`);
  lines.push(`- Live direct ATS: ${report.inventory.liveDirectAts}`);
  lines.push(`- Live verified source: ${report.inventory.liveVerifiedBackup}`);
  lines.push(`- Discovery only: ${report.inventory.discoveryOnly}`);
  lines.push(`- Blocked/report-only: ${report.inventory.blockedReportOnly}`);
  lines.push(`- Disabled/hold: ${report.inventory.disabled}`);
  lines.push("");
  lines.push("## Week Target");
  lines.push("");
  lines.push(`- Approved direct ATS companies: ${report.weekTarget.approvedDirectAtsCompanies}`);
  lines.push(`- Watch/verification candidates: ${report.weekTarget.watchVerificationCandidates}`);
  lines.push(`- Verified source platforms wired: ${report.weekTarget.verifiedBackupSourcesWired}`);
  lines.push("- Daily report must separate direct ATS visible from verified source visible.");
  lines.push("");
  lines.push("## Totals");
  lines.push("");
  lines.push(`- Network run: ${report.networkRun ? "yes" : "no"}`);
  lines.push(`- Raw jobs scanned: ${report.totals.raw}`);
  lines.push(`- India passed: ${report.totals.indiaPassed}`);
  lines.push(`- 0-4 profile passed: ${report.totals.profilePassed}`);
  lines.push(`- Verified source candidates: ${report.totals.verifiedBackupCandidates}`);
  lines.push(`- Visible direct ATS if queued alone: ${report.totals.visibleDirect}`);
  lines.push(`- Visible verified source if queued alone: ${report.totals.visibleVerifiedBackup}`);
  lines.push("");
  lines.push("## Source Decisions");
  lines.push("");
  lines.push("| Source | Status | Decision | Raw | India | Profile | Verified Source Candidates | Visible Direct | Visible Source |");
  lines.push("| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const source of report.sources) {
    lines.push(
      `| ${source.label} | ${source.status} | ${source.decision} | ${source.metrics.raw} | ${source.metrics.indiaPassed} | ${source.metrics.profilePassed} | ${source.metrics.verifiedBackupCandidates} | ${source.metrics.visibleDirect} | ${source.metrics.visibleVerifiedBackup} |`,
    );
  }
  lines.push("");
  lines.push("## Rules");
  lines.push("");
  lines.push("- Direct ATS stays primary.");
  lines.push("- Board/API rows display only through verified source labels.");
  lines.push("- Discovery-only rows can find companies, but they cannot show jobs.");
  lines.push("- Blocked/report-only rows cannot be promoted automatically.");
  lines.push("- Promote a discovery source only after repeated fresh 0-4 India-valid visible supply.");
  lines.push("");

  return `${lines.join("\n")}\n`;
}

async function main() {
  const report = await buildReport({ runNetwork: RUN_NETWORK });
  writeReport(report);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  SOURCE_CATALOG,
  analyzeSource,
  buildReport,
  getSourceCatalog,
  getSourceDecision,
  getSourceInventory,
};
