require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const COMPANY_REGISTRY = require("../frontend/lib/companyRegistry");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  classifyExperienceLevel,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isFreshActiveJob,
  normalizeTerm,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const REPORT_PATH =
  process.env.JUNIOR_ATS_HUNT_REPORT_PATH ||
  path.join(process.cwd(), "reports", "junior-public-ats-hunt.json");
const LIMIT = Number(process.env.JUNIOR_ATS_HUNT_LIMIT || 60);
const CONCURRENCY = Number(process.env.JUNIOR_ATS_HUNT_CONCURRENCY || 5);
const INSPECTION_TIMEOUT_MS = Number(process.env.JUNIOR_ATS_HUNT_TIMEOUT || 20000);
const TYPES = new Set(
  String(process.env.JUNIOR_ATS_HUNT_TYPES || "greenhouse,ashby,lever,workable,keka,kula,freshteam,workday,smartrecruiters,rippling")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);
const EXACT_INPUT_PATH = process.env.JUNIOR_ATS_HUNT_EXACT_FILE || "";
const TARGETS = new Set(
  String(process.env.JUNIOR_ATS_HUNT_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const LOCATION_STATUSES = new Set([
  "india_verified",
  "india_remote_verified",
  "india_hybrid_verified",
  "india_onsite_verified",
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
  smartrecruiters: "smartrecruiters.com",
  workable: "workable.com",
  workday: "myworkdayjobs.com",
};

const JUNIOR_TERMS = [
  "associate",
  "junior",
  "intern",
  "internship",
  "trainee",
  "graduate",
  "fresher",
  "entry level",
  "software engineer i",
  "sde i",
  "sde 1",
  "engineer i",
  "qa engineer i",
  "implementation engineer",
  "product support engineer",
  "sales development representative",
  "business development representative",
  "inside sales associate",
  "growth associate",
  "marketing associate",
];

const INDIA_OR_REMOTE_FIRST_SLUGS = new Set([
  "airmeet", "angelone", "appwrite", "blackbuck", "classplus", "clickpost",
  "clevertap", "curefit", "delhivery", "dhan", "digit", "doubtnut", "exotel",
  "fampay", "healthifyme", "hyperverge", "indmoney", "ixigo", "jar", "kaleyra",
  "karza", "khatabook", "kuvera", "leadsquared", "locus", "loophealth", "mfine",
  "multiplier", "navi", "ninjacart", "okcredit", "pharmeasy", "plane", "practo",
  "remofirst", "shadowfax", "shiprocket", "signzy", "slice", "smallcase", "springworks",
  "teachmint", "treebo", "turtlemint", "udaan", "upstox", "urbancompany", "yellow-ai",
  "yellowai", "zeta",
]);

const PROFILES = [
  {
    key: "engineering",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, node, react, qa",
  },
  {
    key: "sales_growth",
    job_role: "Sales / Business Development",
    keywords: "sales development representative, business development representative, inside sales, growth, marketing",
  },
].map((profile) => ({
  ...profile,
  id: `junior-ats-hunt-${profile.key}`,
  location: "India / Remote",
  experience_level: "0-4 years",
}));

function titleize(slug = "") {
  return String(slug)
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}

function registryRows() {
  return [
    ["greenhouse", COMPANY_REGISTRY.GREENHOUSE_BOARDS],
    ["ashby", COMPANY_REGISTRY.ASHBY_BOARDS],
    ["lever", COMPANY_REGISTRY.LEVER_BOARDS],
    ["workable", COMPANY_REGISTRY.WORKABLE_BOARDS],
    ["rippling", COMPANY_REGISTRY.RIPPLING_BOARDS],
  ].flatMap(([atsType, slugs]) =>
    (slugs || []).map((atsSlug) => ({ atsType, atsSlug: String(atsSlug) })),
  );
}

function readLeadText(value = "", maxLength = 500) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function loadExactCandidates() {
  if (!EXACT_INPUT_PATH) return [];
  if (!fs.existsSync(EXACT_INPUT_PATH)) {
    throw new Error(`Exact ATS input does not exist: ${EXACT_INPUT_PATH}`);
  }

  const parsed = JSON.parse(fs.readFileSync(EXACT_INPUT_PATH, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error("Exact ATS input must be a JSON array");
  }

  const seen = new Set();
  return parsed.flatMap((lead) => {
    const atsType = readLeadText(lead.atsType).toLowerCase();
    const atsSlug = readLeadText(lead.atsSlug);
    const name = readLeadText(lead.name);
    const key = `${atsType}:${atsSlug}`.toLowerCase();
    if (!name || !atsType || !atsSlug || !TYPES.has(atsType) || seen.has(key)) return [];
    seen.add(key);

    return [{
      name,
      priority: Number(lead.priority || 1),
      atsType,
      atsSlug,
      careersUrl: readLeadText(lead.careersUrl),
      discoveryEvidence: readLeadText(lead.discoveryEvidence, 240),
      registryStatus: "candidate",
      indiaHiring: "unverified",
      remotePolicy: "india_only_until_verified",
      remoteIndiaConfidence: "unverified",
    }];
  });
}

function knownBoards() {
  return new Set(
    PRODUCT_COMPANY_WATCHLIST
      .filter((company) => company.atsType && company.atsSlug)
      .map((company) => `${company.atsType}:${company.atsSlug}`.toLowerCase()),
  );
}

function selectCandidates() {
  const exactCandidates = loadExactCandidates();
  if (exactCandidates.length > 0) {
    return exactCandidates
      .filter((candidate) => TARGETS.size === 0 || TARGETS.has(`${candidate.atsType}:${candidate.atsSlug}`.toLowerCase()))
      .slice(0, LIMIT);
  }

  const known = knownBoards();
  const seen = new Set();
  const candidates = [];

  for (const row of registryRows()) {
    if (!TYPES.has(row.atsType)) continue;
    const key = `${row.atsType}:${row.atsSlug}`.toLowerCase();
    if (known.has(key) || seen.has(key)) continue;
    seen.add(key);
    candidates.push({
      name: titleize(row.atsSlug),
      priority: 3,
      atsType: row.atsType,
      atsSlug: row.atsSlug,
      careersUrl: "",
      registryStatus: "candidate",
      indiaHiring: "unverified",
      remotePolicy: "india_only_until_verified",
      remoteIndiaConfidence: "unverified",
    });
  }

  return candidates
    .sort((a, b) => {
      const aPriority = INDIA_OR_REMOTE_FIRST_SLUGS.has(a.atsSlug.toLowerCase()) ? 1 : 0;
      const bPriority = INDIA_OR_REMOTE_FIRST_SLUGS.has(b.atsSlug.toLowerCase()) ? 1 : 0;
      if (bPriority !== aPriority) return bPriority - aPriority;
      return a.atsSlug.localeCompare(b.atsSlug);
    })
    .filter((candidate) => TARGETS.size === 0 || TARGETS.has(`${candidate.atsType}:${candidate.atsSlug}`.toLowerCase()))
    .slice(0, LIMIT);
}

function isJuniorTitle(job) {
  const text = normalizeTerm(`${job.title || ""} ${job.description || ""}`);
  return JUNIOR_TERMS.some((term) => text.includes(term));
}

function matchJuniorProfiles(job) {
  const matches = [];

  for (const profile of PROFILES) {
    if (getProfileRejectionReason(job, profile, { skipFresh: true })) continue;
    const score = scoreOpportunityForUser(job, profile, { skipFresh: true });
    if (score < 70) continue;
    matches.push({ profile: profile.key, score });
  }

  return matches;
}

function summarizeJob(job, matches) {
  const location = getLocationFit(job, PROFILES[0]);
  const freshness = getFreshnessInfo(job);
  return {
    title: job.title,
    location: job.location,
    locationStatus: location.status,
    freshness: freshness.bucket,
    posted: job.posted || "",
    experience: classifyExperienceLevel(job),
    experienceEvidence: String(job.description || "")
      .replace(/\s+/g, " ")
      .match(/.{0,100}\b(?:experience|years?|graduate|entry.level|junior|associate|senior|staff|principal)\b.{0,180}/i)?.[0] || "",
    juniorTitle: isJuniorTitle(job),
    profiles: matches.map((match) => match.profile),
    url: job.url,
  };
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
      headers: { "User-Agent": "NextOfferBot/4.0 JuniorATSHunter" },
    });
    if (!response.ok) {
      return { checked: true, confirmed: false, reason: `official_careers_http_${response.status}` };
    }

    const html = await response.text();
    const haystack = `${company.careersUrl} ${html}`.toLowerCase();
    const expectedHost = ATS_HOSTS[company.atsType] || "";
    const expectedSlug = String(company.atsSlug || "").split("|")[0].toLowerCase();
    const hasAtsHost = Boolean(expectedHost && haystack.includes(expectedHost));
    const hasSlug = Boolean(expectedSlug && haystack.includes(expectedSlug));
    return {
      checked: true,
      confirmed: hasAtsHost && hasSlug,
      reason: hasAtsHost && hasSlug ? "official_page_references_expected_ats_board" : "official_page_does_not_expose_expected_ats_board",
    };
  } catch (error) {
    return { checked: true, confirmed: false, reason: `official_careers_fetch_failed:${error.name}` };
  } finally {
    clearTimeout(timeout);
  }
}

async function inspectCompany(company) {
  try {
    const [directJobs, officialCareers] = await Promise.all([
      fetchCompanyJobs(company),
      verifyOfficialCareersOwnership(company),
    ]);
    const radarJobs = directJobs.filter(isRadarCandidate);
    const strictIndiaJobs = radarJobs.filter((job) =>
      LOCATION_STATUSES.has(getLocationFit(job, PROFILES[0]).status),
    );
    const juniorMatches = strictIndiaJobs
      .map((job) => ({ job, matches: matchJuniorProfiles(job) }))
      .filter((item) => item.matches.length > 0);
    const freshJuniorMatches = juniorMatches.filter((item) => isFreshActiveJob(item.job));
    const freshExplicitJuniorMatches = freshJuniorMatches.filter((item) =>
      isJuniorTitle(item.job) || classifyExperienceLevel(item.job) === "early",
    );
    const freshIndiaJobs = strictIndiaJobs.filter(isFreshActiveJob);
    const freshExperiencedIndiaJobs = freshIndiaJobs.filter((job) => {
      const level = classifyExperienceLevel(job);
      return level === "mid" || level === "senior" || level === "manager";
    });

    const result = {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      careersUrl: company.careersUrl || "",
      discoveryEvidence: company.discoveryEvidence || "",
      officialCareers,
      directJobs: directJobs.length,
      radarJobs: radarJobs.length,
      strictIndiaJobs: strictIndiaJobs.length,
      juniorMatches: juniorMatches.length,
      freshJuniorMatches: freshJuniorMatches.length,
      freshExplicitJuniorMatches: freshExplicitJuniorMatches.length,
      freshIndiaJobs: freshIndiaJobs.length,
      freshExperiencedIndiaJobs: freshExperiencedIndiaJobs.length,
      sampleFreshJuniorJobs: freshJuniorMatches.slice(0, 5).map((item) => summarizeJob(item.job, item.matches)),
      sampleJuniorJobs: juniorMatches.slice(0, 5).map((item) => summarizeJob(item.job, item.matches)),
      sampleFreshIndiaJobs: freshIndiaJobs.slice(0, 5).map((job) => summarizeJob(job, [])),
      decision: "ignore",
      error: "",
    };

    if (result.freshExplicitJuniorMatches > 0 && officialCareers.confirmed) {
      result.decision = "promotion_candidate";
    } else if (result.freshJuniorMatches > 0) {
      result.decision = "manual_open_level_review";
    } else if (result.juniorMatches > 0) {
      result.decision = "watch_junior_history";
    } else if (result.freshExperiencedIndiaJobs > 0 && officialCareers.confirmed) {
      // Evidence only. A separate intentional review is required before live registry promotion.
      result.decision = "experienced_lane_review";
    } else if (result.freshIndiaJobs > 0) {
      result.decision = "manual_india_role_review";
    } else if (result.strictIndiaJobs > 0) {
      result.decision = "india_jobs_not_junior_fit";
    }

    return result;
  } catch (error) {
    return {
      company: company.name,
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      careersUrl: company.careersUrl || "",
      discoveryEvidence: company.discoveryEvidence || "",
      officialCareers: { checked: false, confirmed: false, reason: "direct_ats_fetch_failed" },
      directJobs: 0,
      radarJobs: 0,
      strictIndiaJobs: 0,
      juniorMatches: 0,
      freshJuniorMatches: 0,
      freshExplicitJuniorMatches: 0,
      freshIndiaJobs: 0,
      freshExperiencedIndiaJobs: 0,
      sampleFreshJuniorJobs: [],
      sampleJuniorJobs: [],
      sampleFreshIndiaJobs: [],
      decision: "error",
      error: error.message,
    };
  }
}

function timedOutResult(company) {
  return {
    company: company.name,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    careersUrl: company.careersUrl || "",
    discoveryEvidence: company.discoveryEvidence || "",
    officialCareers: { checked: false, confirmed: false, reason: "inspection_timeout" },
    directJobs: 0,
    radarJobs: 0,
    strictIndiaJobs: 0,
    juniorMatches: 0,
    freshJuniorMatches: 0,
    freshExplicitJuniorMatches: 0,
    freshIndiaJobs: 0,
    freshExperiencedIndiaJobs: 0,
    sampleFreshJuniorJobs: [],
    sampleJuniorJobs: [],
    sampleFreshIndiaJobs: [],
    decision: "error",
    error: `inspection_timeout_${INSPECTION_TIMEOUT_MS}ms`,
  };
}

async function inspectCompanyWithinTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      inspectCompany(company),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(timedOutResult(company)), INSPECTION_TIMEOUT_MS);
      }),
    ]);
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
      const result = await inspectCompanyWithinTimeout(candidates[index]);
      results.push(result);
      console.log(
        `${index + 1}/${candidates.length} ${result.atsType}:${result.atsSlug} direct=${result.directJobs} india=${result.strictIndiaJobs} freshIndia=${result.freshIndiaJobs} junior=${result.juniorMatches} freshJunior=${result.freshJuniorMatches} ${result.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, worker));
  results.sort((a, b) => {
    if (b.freshJuniorMatches !== a.freshJuniorMatches) return b.freshJuniorMatches - a.freshJuniorMatches;
    if (b.freshIndiaJobs !== a.freshIndiaJobs) return b.freshIndiaJobs - a.freshIndiaJobs;
    if (b.juniorMatches !== a.juniorMatches) return b.juniorMatches - a.juniorMatches;
    return b.strictIndiaJobs - a.strictIndiaJobs;
  });

  const summary = results.reduce((acc, row) => {
    acc[row.decision] = (acc[row.decision] || 0) + 1;
    return acc;
  }, {});
  const report = {
    generatedAt: new Date().toISOString(),
    purpose: "Report-only hunt across known public ATS boards. A positive row must still be confirmed from the official company careers page before registry promotion.",
    mode: EXACT_INPUT_PATH ? "exact_evidence_backed_leads" : "legacy_registry_slug_probe",
    exactInputPath: EXACT_INPUT_PATH || null,
    candidatesChecked: results.length,
    summary,
    verificationQueue: results.filter((row) =>
      [
        "promotion_candidate",
        "manual_open_level_review",
        "experienced_lane_review",
        "manual_india_role_review",
      ].includes(row.decision),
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
