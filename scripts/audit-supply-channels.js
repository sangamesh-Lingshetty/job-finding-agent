require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  dedupeJobs,
  getApplyWindow,
  getExperienceFit,
  getLocationFit,
  getProfileRejectionReason,
  isFreshActiveJob,
  normalizeTerm,
  safeText,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchProductCompanyJobs } = require("../frontend/lib/sources/productCompanyRadar");

const REPORT_DIR = path.join(process.cwd(), "reports");
const COMPANY_DISCOVERY_PATH = path.join(REPORT_DIR, "company-discovery-candidates.json");
const SUPPLY_REPORT_PATH = path.join(REPORT_DIR, "phase7-supply-channels.json");
const MIN_SCORE = Number(process.env.AUDIT_MIN_SCORE || CONFIG.MIN_SCORE);
const FETCH_TIMEOUT = Number(process.env.AUDIT_FETCH_TIMEOUT || CONFIG.FETCH_TIMEOUT);
const QUERY_LIMIT = Number(process.env.AUDIT_QUERY_LIMIT || 6);

const SOURCE_TRUST = {
  productCompanyRadar: "high",
  findWork: "medium",
  adzunaIndia: "medium",
  jooble: "medium",
  combined: "mixed",
};

const DEFAULT_CHANNELS = ["productCompanyRadar", "adzunaIndia", "jooble", "findWork"];
const CHANNELS = (process.env.AUDIT_CHANNELS || DEFAULT_CHANNELS.join(","))
  .split(",")
  .map((channel) => channel.trim())
  .filter(Boolean);
const API_CHANNELS = new Set(["adzunaIndia", "jooble", "findWork"]);
const API_SOURCE_PATTERN = /\b(adzunaindia|jooble|findwork)\b/i;

const BLOCKED_API_COMPANY_TERMS = [
  "accenture",
  "capgemini",
  "cgi",
  "cognizant",
  "consultant",
  "consultants",
  "consulting",
  "deloitte",
  "gig consultants",
  "hackajob",
  "hcl",
  "hexaware",
  "impetus technologies",
  "indovision services",
  "infosys",
  "kpit",
  "ltimindtree",
  "mphasis",
  "naresh it",
  "nareshit",
  "pricewaterhousecoopers",
  "pwc",
  "staffing",
  "trigent",
  "tata consultancy",
  "tcs",
  "tech mahindra",
  "virtusa",
  "wipro",
];

const BLOCKED_API_JOB_TERMS = [
  "bootcamp",
  "course",
  "faculty",
  "freelance",
  "instructor",
  "mentor",
  "recruiter",
  "recruitment",
  "teacher",
  "trainer",
  "training",
  "tutor",
];

const BLOCKED_API_COMPANY_PATTERN =
  /\b(soft\s+llc|staffing|services|solutions|consulting|consultants|consultancy|recruiters?)\b/i;

const CORE_PROFILES = [
  {
    key: "remote_india_engineering_any",
    name: "Remote India Engineering",
    job_role: "Remote India Engineering",
    keywords: ["software engineer", "backend", "frontend", "ai", "data", "devops"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "software_engineer_any",
    name: "Software Engineer",
    job_role: "Software Engineer",
    keywords: ["node", "typescript", "java", "python", "react", "api", "aws"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "ai_ml_any",
    name: "AI / ML",
    job_role: "AI / ML Engineer",
    keywords: ["ai", "ml", "machine learning", "llm", "python"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "sales_any",
    name: "Sales / BD",
    job_role: "Sales / Business Development",
    keywords: ["sales", "account executive", "business development", "saas"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
  {
    key: "marketing_any",
    name: "Marketing / Growth",
    job_role: "Marketing / Growth",
    keywords: ["marketing", "growth", "seo", "product marketing", "content marketing"],
    location: "India / Remote",
    experience_level: "Any experience",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0 SupplyChannelAudit",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function readJsonResponse(response, sourceName) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }
  return text ? JSON.parse(text) : null;
}

function getAgeHours(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!time || Number.isNaN(time)) return null;
  return (Date.now() - time) / 3600000;
}

function isFirstSeenWithin24h(job) {
  const age = getAgeHours(job.first_seen || job.cached_at || job.posted);
  return age !== null && age <= 24;
}

function normalizeJob(job) {
  return {
    ...job,
    title: safeText(job.title || ""),
    company: safeText(job.company || ""),
    location: safeText(job.location || ""),
    salary: safeText(job.salary || ""),
    description: safeText(job.description || "", 700),
    source: job.source || "Unknown",
    posted: job.posted || "",
  };
}

function getSearchQueries() {
  return [
    "software engineer",
    "backend engineer",
    "frontend engineer",
    "full stack engineer",
    "ai engineer",
    "machine learning engineer",
    "data engineer",
    "account executive",
    "sales development representative",
    "business development",
    "growth marketing",
    "product marketing",
    "performance marketing",
  ];
}

async function fetchAdzunaIndia() {
  const jobs = [];
  const seen = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    return { skipped: true, reason: "ADZUNA_APP_ID/ADZUNA_APP_KEY missing", jobs };
  }

  for (const query of getSearchQueries().slice(0, QUERY_LIMIT)) {
    const params = new URLSearchParams({
      app_id: CONFIG.ADZUNA_APP_ID,
      app_key: CONFIG.ADZUNA_APP_KEY,
      results_per_page: "50",
      what: query,
      where: "India",
      sort_by: "date",
      "content-type": "application/json",
    });

    try {
      const res = await fetchWithTimeout(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
      );
      const data = await readJsonResponse(res, `Adzuna India ${query}`);

      for (const item of data?.results || []) {
        if (!item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        jobs.push(
          normalizeJob({
            id: `audit-adzuna-in-${item.id}`,
            title: item.title,
            company: item.company?.display_name || "",
            location: item.location?.display_name || "India",
            salary:
              item.salary_min && item.salary_max
                ? `${item.salary_min} - ${item.salary_max}`
                : "",
            url: item.redirect_url,
            source: "AdzunaIndia",
            description: item.description,
            posted: item.created ? item.created.slice(0, 10) : "",
          }),
        );
      }
    } catch (err) {
      console.error(`Adzuna India ${query} failed:`, err.message);
    }

    await sleep(350);
  }

  return { skipped: false, jobs };
}

async function fetchJooble() {
  const jobs = [];
  const seen = new Set();
  const apiKey = process.env.JOOBLE_API_KEY;

  if (!apiKey) {
    return { skipped: true, reason: "JOOBLE_API_KEY missing", jobs };
  }

  for (const query of getSearchQueries().slice(0, QUERY_LIMIT)) {
    try {
      const res = await fetchWithTimeout(`https://jooble.org/api/${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywords: query,
          location: "India",
          page: 1,
        }),
      });
      const data = await readJsonResponse(res, `Jooble ${query}`);

      for (const item of data?.jobs || []) {
        const id = item.id || item.link || `${item.company}-${item.title}`;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        jobs.push(
          normalizeJob({
            id: `audit-jooble-${Buffer.from(String(id)).toString("base64").slice(0, 24)}`,
            title: item.title,
            company: item.company,
            location: item.location || "India",
            salary: item.salary,
            url: item.link,
            source: "Jooble",
            description: item.snippet || item.description || "",
            posted: item.updated ? new Date(item.updated).toISOString().slice(0, 10) : "",
          }),
        );
      }
    } catch (err) {
      console.error(`Jooble ${query} failed:`, err.message);
    }

    await sleep(350);
  }

  return { skipped: false, jobs };
}

async function fetchFindWork() {
  const jobs = [];
  const seen = new Set();

  if (!CONFIG.FINDWORK_API_KEY) {
    return { skipped: true, reason: "FINDWORK_API_KEY missing", jobs };
  }

  for (const query of getSearchQueries().slice(0, QUERY_LIMIT)) {
    try {
      const res = await fetchWithTimeout(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(
          query,
        )}&remote=true&sort_by=date_posted`,
        { headers: { Authorization: `Token ${CONFIG.FINDWORK_API_KEY}` } },
      );
      const data = await readJsonResponse(res, `FindWork ${query}`);

      for (const item of data?.results || []) {
        if (!item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        jobs.push(
          normalizeJob({
            id: `audit-findwork-${item.id}`,
            title: item.role,
            company: item.company_name,
            location: item.location || "Remote",
            salary: "",
            url: item.url || `https://findwork.dev/jobs/${item.id}`,
            source: "FindWork",
            description: item.text || item.keywords?.join(", ") || "",
            posted: item.date_posted ? item.date_posted.slice(0, 10) : "",
          }),
        );
      }
    } catch (err) {
      console.error(`FindWork ${query} failed:`, err.message);
    }

    await sleep(900);
  }

  return { skipped: false, jobs };
}

async function fetchChannel(channel) {
  if (channel === "productCompanyRadar") {
    const jobs = await fetchProductCompanyJobs();
    return { skipped: false, jobs: jobs.map(normalizeJob) };
  }

  if (channel === "adzunaIndia") return fetchAdzunaIndia();
  if (channel === "jooble") return fetchJooble();
  if (channel === "findWork") return fetchFindWork();

  throw new Error(`Unknown channel: ${channel}`);
}

function emptyProfileCounts() {
  return CORE_PROFILES.reduce((acc, profile) => {
    acc[`${profile.key}_strong`] = 0;
    return acc;
  }, {});
}

function includesAny(text, terms) {
  const normalized = normalizeTerm(text);
  return terms.some((term) => normalized.includes(normalizeTerm(term)));
}

function isExternalApiJob(job, channel) {
  return API_CHANNELS.has(channel) || API_SOURCE_PATTERN.test(job.source || "");
}

function getExternalApiQualityRejection(job, channel) {
  if (!isExternalApiJob(job, channel)) return null;

  const company = safeText(job.company || "");
  const title = safeText(job.title || "");
  const combined = `${title} ${company} ${safeText(job.description || "", 300)}`;

  if (includesAny(company, BLOCKED_API_COMPANY_TERMS)) {
    return "blocked API company type";
  }

  if (BLOCKED_API_COMPANY_PATTERN.test(company)) {
    return "blocked API company pattern";
  }

  if (includesAny(combined, BLOCKED_API_JOB_TERMS)) {
    return "blocked API job type";
  }

  return null;
}

function isCompanyDiscoverable(job, bestProfile) {
  if (!bestProfile) return false;
  if (!job.company || !job.url) return false;
  const locationFit = getLocationFit(job, { location: "India / Remote" });
  const experienceFit = getExperienceFit(job, { experience_level: "0-4 years" });

  if (
    ![
      "india_verified",
      "india_remote_verified",
      "india_hybrid_verified",
      "india_onsite_verified",
      "global_india_eligible",
    ].includes(locationFit.status)
  ) {
    return false;
  }
  if (experienceFit.status === "experience_rejected") return false;
  if (bestProfile.applyWindow.label === "Weak") return false;

  return bestProfile.score >= Math.max(55, MIN_SCORE - 10);
}

function discoveryCandidate(job, source, bestProfile) {
  const locationFit = getLocationFit(job, { location: "India / Remote" });
  const experienceFit = getExperienceFit(job, { experience_level: "0-4 years" });

  return {
    company_name: job.company,
    source,
    title: job.title,
    location: job.location,
    url: job.url,
    india_signal: locationFit.reason,
    india_status: locationFit.status,
    experience_signal: experienceFit.reason,
    experience_status: experienceFit.status,
    best_profile: bestProfile.profile,
    best_score: bestProfile.score,
    apply_window: bestProfile.applyWindow.label,
    discovered_at: new Date().toISOString(),
  };
}

function auditChannel(channel, rawJobs) {
  const deduped = dedupeJobs(rawJobs.filter((job) => job.url));
  const profileCounts = emptyProfileCounts();
  const discoveries = [];
  let indiaVerified = 0;
  let noRestrictionRemote = 0;
  let sendableRemote = 0;
  let indiaLikely = 0;
  let firstSeen24h = 0;
  let rejectedSenior = 0;
  let rejectedLocation = 0;
  let rejectedOld = 0;
  let rejectedApiQuality = 0;
  let aPlusJobs = 0;
  let aJobs = 0;

  for (const job of deduped) {
    const locationFit = getLocationFit(job, { location: "India / Remote" });
    if (
      [
        "india_verified",
        "india_remote_verified",
        "india_hybrid_verified",
        "india_onsite_verified",
        "global_india_eligible",
      ].includes(locationFit.status)
    ) {
      indiaVerified += 1;
    }
    if (locationFit.status === "no_restriction_remote") noRestrictionRemote += 1;
    if (
      [
        "india_verified",
        "india_remote_verified",
        "india_hybrid_verified",
        "india_onsite_verified",
        "global_india_eligible",
      ].includes(locationFit.status) ||
      locationFit.status === "no_restriction_remote"
    ) {
      sendableRemote += 1;
    }
    if (locationFit.status === "india_possible") indiaLikely += 1;
    if (isFirstSeenWithin24h(job)) firstSeen24h += 1;
    if (!isFreshActiveJob(job)) rejectedOld += 1;

    const juniorFit = getExperienceFit(job, { experience_level: "0-4 years" });
    if (juniorFit.status === "experience_rejected") rejectedSenior += 1;
    if (locationFit.status === "india_rejected") rejectedLocation += 1;

    const apiQualityRejection = getExternalApiQualityRejection(job, channel);
    if (apiQualityRejection) {
      rejectedApiQuality += 1;
      continue;
    }

    let bestProfile = null;

    for (const profile of CORE_PROFILES) {
      const user = { id: `audit-${channel}-${profile.key}`, ...profile };
      const reason = getProfileRejectionReason(job, user, { skipFresh: true });
      if (reason) continue;

      const score = scoreOpportunityForUser(job, user, { skipFresh: true });
      const applyWindow = getApplyWindow(job, user, score, { skipFresh: true });

      if (!bestProfile || score > bestProfile.score) {
        bestProfile = {
          profile: profile.name,
          score,
          applyWindow,
        };
      }

      if (score >= MIN_SCORE) {
        profileCounts[`${profile.key}_strong`] += 1;
      }
    }

    if (bestProfile) {
      if (bestProfile.applyWindow.label === "Strong" && bestProfile.score >= MIN_SCORE) {
        aPlusJobs += 1;
      } else if (
        bestProfile.applyWindow.label === "Strong" ||
        bestProfile.applyWindow.label === "Okay"
      ) {
        aJobs += 1;
      }
    }

    if (channel !== "productCompanyRadar" && isCompanyDiscoverable(job, bestProfile)) {
      discoveries.push(discoveryCandidate(job, channel, bestProfile));
    }
  }

  return {
    channel,
    sourceTrust: SOURCE_TRUST[channel],
    total_raw_jobs: rawJobs.length,
    deduped_jobs: deduped.length,
    india_verified: indiaVerified,
    no_restriction_remote: noRestrictionRemote,
    sendable_remote: sendableRemote,
    india_likely: indiaLikely,
    first_seen_24h: firstSeen24h,
    ...profileCounts,
    rejected_senior: rejectedSenior,
    rejected_location: rejectedLocation,
    rejected_old: rejectedOld,
    rejected_api_quality: rejectedApiQuality,
    a_plus_jobs: aPlusJobs,
    a_jobs: aJobs,
    discoveries,
  };
}

function combineReports(channelJobs) {
  const combinedJobs = Object.values(channelJobs).flat();
  const report = auditChannel("combined", combinedJobs);
  report.sourceTrust = SOURCE_TRUST.combined;
  return report;
}

function uniqueDiscoveries(discoveries) {
  const seen = new Set();
  const output = [];

  for (const item of discoveries) {
    const key = normalizeTerm(`${item.company_name} ${item.source} ${item.title}`);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }

  return output.sort((a, b) => b.best_score - a.best_score).slice(0, 200);
}

function printSummary(reports, skipped) {
  console.log("\nPhase 7 Supply Channel Audit\n");
  if (skipped.length) {
    console.log("Skipped channels:");
    for (const item of skipped) console.log(`  ${item.channel}: ${item.reason}`);
    console.log("");
  }

  for (const report of reports) {
    console.log(
      `${report.channel.padEnd(20)} raw=${String(report.total_raw_jobs).padStart(
        4,
      )} deduped=${String(report.deduped_jobs).padStart(4)} india=${String(
        report.india_verified,
      ).padStart(4)} noRestrict=${String(report.no_restriction_remote).padStart(
        4,
      )} sendable=${String(report.sendable_remote).padStart(4)} likely=${String(
        report.india_likely,
      ).padStart(4)} A+=${String(
        report.a_plus_jobs,
      ).padStart(3)} A=${String(report.a_jobs).padStart(3)} eng=${String(
        report.remote_india_engineering_any_strong,
      ).padStart(3)} software=${String(report.software_engineer_any_strong).padStart(
        3,
      )} ai=${String(report.ai_ml_any_strong).padStart(3)} sales=${String(
        report.sales_any_strong,
      ).padStart(3)} marketing=${String(report.marketing_any_strong).padStart(3)}`,
    );
  }

  const combined = reports.find((report) => report.channel === "combined");
  if (combined) {
    console.log("\nDecision:");
    console.log(
      `  Engineering supply proven: ${
        combined.remote_india_engineering_any_strong >= 8 ? "yes" : "no"
      }`,
    );
    console.log(
      `  Software supply proven: ${combined.software_engineer_any_strong >= 5 ? "yes" : "no"}`,
    );
    console.log(
      `  AI/ML supply proven: ${combined.ai_ml_any_strong >= 3 ? "yes" : "no"}`,
    );
    console.log(
      `  Sales supply proven: ${combined.sales_any_strong >= 3 ? "yes" : "no"}`,
    );
    console.log(
      `  Marketing supply proven: ${combined.marketing_any_strong >= 3 ? "yes" : "no"}`,
    );
  }
}

function writeReports(reports, discoveries, skipped) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(
    SUPPLY_REPORT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        minScore: MIN_SCORE,
        skipped,
        reports: reports.map(({ discoveries: _discoveries, ...report }) => report),
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(COMPANY_DISCOVERY_PATH, JSON.stringify(discoveries, null, 2));
}

async function main() {
  const channelJobs = {};
  const reports = [];
  const skipped = [];
  const allDiscoveries = [];

  for (const channel of CHANNELS) {
    console.log(`Fetching ${channel}...`);
    const result = await fetchChannel(channel);
    channelJobs[channel] = result.jobs;

    if (result.skipped) {
      skipped.push({ channel, reason: result.reason });
    }

    const report = auditChannel(channel, result.jobs);
    reports.push(report);
    allDiscoveries.push(...report.discoveries);
  }

  reports.push(combineReports(channelJobs));
  const discoveries = uniqueDiscoveries(allDiscoveries);

  printSummary(reports, skipped);
  writeReports(reports, discoveries, skipped);

  console.log(`\nSupply report written: ${SUPPLY_REPORT_PATH}`);
  console.log(`Company discovery written: ${COMPANY_DISCOVERY_PATH}`);
  console.log("\nTop discovered companies:");
  for (const item of discoveries.slice(0, 20)) {
    console.log(
      `  - [${item.best_score}] ${item.company_name} | ${item.title} | ${item.source}`,
    );
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
