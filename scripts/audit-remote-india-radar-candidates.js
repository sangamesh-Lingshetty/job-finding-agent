require("dotenv").config();

// Report-only gate for adding a company to the live Product Company Radar.
// It never writes jobs, modifies registry decisions, or sends Telegram alerts.
const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  classifyExperienceLevel,
  getFreshnessInfo,
  getLocationFit,
  isFreshActiveJob,
} = require("../frontend/lib/jobEngine");

const REPORT_PATH =
  process.env.REMOTE_RADAR_AUDIT_REPORT_PATH ||
  path.join(process.cwd(), "reports", "remote-india-radar-candidate-audit.json");
const LIMIT = Number(process.env.REMOTE_RADAR_AUDIT_LIMIT || 20);
const CONCURRENCY = Number(process.env.REMOTE_RADAR_AUDIT_CONCURRENCY || 4);
const INSPECTION_TIMEOUT_MS = Number(process.env.REMOTE_RADAR_AUDIT_TIMEOUT_MS || 22000);
const TARGETS = new Set(
  String(process.env.REMOTE_RADAR_AUDIT_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);
const CANDIDATE_STATUSES = new Set(
  String(process.env.REMOTE_RADAR_AUDIT_STATUSES || "candidate,watch")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);
const SUPPORTED_ATS_TYPES = new Set([
  "greenhouse",
  "ashby",
  "lever",
  "workable",
  "keka",
  "kula",
  "freshteam",
  "workday",
  "rippling",
  "pyjamahr",
]);
const STRICT_REMOTE_INDIA_STATUSES = new Set([
  "india_remote_verified",
  "global_india_eligible",
]);
const ATS_HOSTS = {
  ashby: "ashbyhq.com",
  freshteam: "freshteam.com",
  greenhouse: "greenhouse.io",
  keka: "keka.com",
  kula: "careers.kula.ai",
  lever: "lever.co",
  pyjamahr: "jobs.pyjamahr.com",
  rippling: "ats.rippling.com",
  workable: "workable.com",
  workday: "myworkdayjobs.com",
};
const INDIA_REMOTE_PROFILE = {
  id: "remote-india-radar-audit",
  location: "India / Remote",
};

function boardKey(company) {
  return `${company.atsType}:${company.atsSlug}`.toLowerCase();
}

function candidateMatchesTarget(company) {
  if (TARGETS.size === 0) return true;
  return TARGETS.has(company.name.toLowerCase()) || TARGETS.has(boardKey(company));
}

function selectCandidates() {
  return PRODUCT_COMPANY_WATCHLIST
    .filter((company) =>
      CANDIDATE_STATUSES.has(company.registryStatus) &&
      SUPPORTED_ATS_TYPES.has(company.atsType) &&
      company.atsSlug &&
      candidateMatchesTarget(company),
    )
    .sort((left, right) => {
      const leftConfidence = left.remoteIndiaConfidence === "high" ? 0 : left.remoteIndiaConfidence === "medium" ? 1 : 2;
      const rightConfidence = right.remoteIndiaConfidence === "high" ? 0 : right.remoteIndiaConfidence === "medium" ? 1 : 2;
      if (leftConfidence !== rightConfidence) return leftConfidence - rightConfidence;
      return left.name.localeCompare(right.name);
    })
    .slice(0, LIMIT);
}

function normalizedSlug(company) {
  return String(company.atsSlug || "")
    .split("|")[0]
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "")
    .toLowerCase();
}

async function verifyOfficialCareersOwnership(company) {
  if (!company.careersUrl) {
    return { checked: false, confirmed: false, reason: "no_official_careers_url" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(company.careersUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "NextOfferBot/4.0 RemoteIndiaSourceAudit" },
    });
    if (!response.ok) {
      return { checked: true, confirmed: false, reason: `official_careers_http_${response.status}` };
    }

    const html = await response.text();
    const page = `${company.careersUrl} ${html}`.toLowerCase();
    const expectedHost = ATS_HOSTS[company.atsType] || "";
    const expectedSlug = normalizedSlug(company);
    const hasAtsHost = Boolean(expectedHost && page.includes(expectedHost));
    const hasSlug = Boolean(expectedSlug && page.includes(expectedSlug));
    return {
      checked: true,
      confirmed: hasAtsHost && hasSlug,
      reason:
        hasAtsHost && hasSlug
          ? "official_page_references_expected_ats_board"
          : "official_page_does_not_expose_expected_ats_board",
    };
  } catch (error) {
    return {
      checked: true,
      confirmed: false,
      reason: `official_careers_fetch_failed:${error.name}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isJuniorOrOpen(job) {
  const level = classifyExperienceLevel(job);
  return level === "early" || level === "unknown";
}

function summarizeJob(job) {
  const location = getLocationFit(job, INDIA_REMOTE_PROFILE);
  const freshness = getFreshnessInfo(job);
  return {
    title: job.title,
    location: job.location,
    locationStatus: location.status,
    locationReason: location.reason,
    sourcePostedAt: freshness.source_posted_at,
    firstSeenAt: freshness.first_seen_at,
    freshness: freshness.bucket,
    experience: classifyExperienceLevel(job),
    url: job.url,
  };
}

async function inspectCompany(company) {
  const [officialCareers, fetched] = await Promise.all([
    verifyOfficialCareersOwnership(company),
    fetchCompanyJobs(company),
  ]);
  const radarJobs = fetched.filter(isRadarCandidate);
  const strictRemoteIndiaJobs = radarJobs.filter((job) =>
    STRICT_REMOTE_INDIA_STATUSES.has(getLocationFit(job, INDIA_REMOTE_PROFILE).status),
  );
  const freshRemoteIndiaJobs = strictRemoteIndiaJobs.filter(isFreshActiveJob);
  const freshJuniorOrOpenJobs = freshRemoteIndiaJobs.filter(isJuniorOrOpen);
  const result = {
    company: company.name,
    registryStatus: company.registryStatus,
    remoteIndiaConfidence: company.remoteIndiaConfidence,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    careersUrl: company.careersUrl,
    officialCareers,
    directJobs: fetched.length,
    radarJobs: radarJobs.length,
    strictRemoteIndiaJobs: strictRemoteIndiaJobs.length,
    freshRemoteIndiaJobs: freshRemoteIndiaJobs.length,
    freshJuniorOrOpenJobs: freshJuniorOrOpenJobs.length,
    sampleFreshRemoteIndiaJobs: freshRemoteIndiaJobs.slice(0, 5).map(summarizeJob),
    sampleFreshJuniorOrOpenJobs: freshJuniorOrOpenJobs.slice(0, 5).map(summarizeJob),
    decision: "reject_no_remote_india_supply",
  };

  if (fetched.length === 0 && !officialCareers.confirmed) {
    result.decision = "needs_board_reverification";
  } else if (fetched.length === 0) {
    result.decision = "watch_empty_public_board";
  } else if (officialCareers.confirmed && freshJuniorOrOpenJobs.length > 0) {
    result.decision = "promotion_candidate_junior";
  } else if (officialCareers.confirmed && freshRemoteIndiaJobs.length > 0) {
    result.decision = "promotion_candidate_general";
  } else if (strictRemoteIndiaJobs.length > 0) {
    result.decision = "watch_remote_india_history";
  } else if (!officialCareers.confirmed) {
    result.decision = "needs_official_careers_proof";
  }

  return result;
}

function timedOutResult(company) {
  return {
    company: company.name,
    registryStatus: company.registryStatus,
    remoteIndiaConfidence: company.remoteIndiaConfidence,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    careersUrl: company.careersUrl,
    officialCareers: { checked: false, confirmed: false, reason: "inspection_timeout" },
    directJobs: 0,
    radarJobs: 0,
    strictRemoteIndiaJobs: 0,
    freshRemoteIndiaJobs: 0,
    freshJuniorOrOpenJobs: 0,
    sampleFreshRemoteIndiaJobs: [],
    sampleFreshJuniorOrOpenJobs: [],
    decision: "inspection_timeout",
  };
}

async function inspectWithinTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      inspectCompany(company),
      new Promise((resolve) => {
        timeoutId = setTimeout(
          () => resolve(timedOutResult(company)),
          INSPECTION_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    return {
      ...timedOutResult(company),
      decision: "inspection_error",
      error: error.message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function main() {
  const candidates = selectCandidates();
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < candidates.length) {
      const index = cursor;
      cursor += 1;
      const result = await inspectWithinTimeout(candidates[index]);
      results.push(result);
      console.log(
        `${index + 1}/${candidates.length} ${result.company}: direct=${result.directJobs} remoteIndia=${result.strictRemoteIndiaJobs} fresh=${result.freshRemoteIndiaJobs} juniorOpen=${result.freshJuniorOrOpenJobs} ${result.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, worker));
  results.sort((left, right) => {
    if (right.freshJuniorOrOpenJobs !== left.freshJuniorOrOpenJobs) {
      return right.freshJuniorOrOpenJobs - left.freshJuniorOrOpenJobs;
    }
    if (right.freshRemoteIndiaJobs !== left.freshRemoteIndiaJobs) {
      return right.freshRemoteIndiaJobs - left.freshRemoteIndiaJobs;
    }
    return right.strictRemoteIndiaJobs - left.strictRemoteIndiaJobs;
  });

  const summary = results.reduce((totals, result) => {
    totals[result.decision] = (totals[result.decision] || 0) + 1;
    return totals;
  }, {});
  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Report-only promotion gate. A company enters the live Remote India radar only after an intentional registry edit following official-careers, strict Remote India, direct-ATS, and 48-hour freshness proof.",
    scope: {
      allowedRegistryStatuses: [...CANDIDATE_STATUSES],
      strictRemoteIndiaStatuses: [...STRICT_REMOTE_INDIA_STATUSES],
      maxJobAgeHours: 48,
      candidateCount: candidates.length,
    },
    summary,
    promotionQueue: results.filter((result) =>
      ["promotion_candidate_junior", "promotion_candidate_general"].includes(result.decision),
    ),
    results,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
