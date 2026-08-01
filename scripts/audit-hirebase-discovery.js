require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const API_URL = "https://api.hirebase.org/v2/jobs/search";
const REPORT_PATH =
  process.env.HIREBASE_AUDIT_REPORT_PATH ||
  path.join(process.cwd(), "reports", "hirebase-remote-india-discovery-audit.json");
const FETCH_TIMEOUT_MS = Number(process.env.HIREBASE_AUDIT_TIMEOUT || 20000);
const MAX_JOB_AGE_HOURS = 48;

// Hirebase is discovery only. These queries never write to job_cache or Telegram.
const QUERY_LANES = [
  {
    lane: "engineering",
    job_titles: ["Software Engineer", "Backend Engineer", "Full Stack Engineer", "Frontend Engineer"],
  },
  {
    lane: "ai_ml",
    job_titles: ["AI Engineer", "Machine Learning Engineer", "Data Engineer"],
  },
  {
    lane: "sales_marketing",
    job_titles: ["Sales Development Representative", "Account Executive", "Growth Associate", "Marketing Associate"],
  },
];

const DIRECT_ATS_TYPES = new Set([
  "ashby",
  "freshteam",
  "greenhouse",
  "keka",
  "lever",
  "personio",
  "recruitee",
  "rippling",
  "smartrecruiters",
  "workable",
  "workday",
]);

const AGGREGATOR_COMPANIES = new Set([
  "jobgether",
  "himalayas",
  "jobicy",
  "remote ok",
  "remoteok",
  "remotive",
  "we work remotely",
]);

const ATS_HOST_HINTS = {
  ashby: ["ashbyhq.com"],
  freshteam: ["freshteam.com"],
  greenhouse: ["greenhouse.io"],
  keka: ["keka.com"],
  lever: ["lever.co"],
  personio: ["personio.de"],
  recruitee: ["recruitee.com"],
  rippling: ["ats.rippling.com"],
  smartrecruiters: ["smartrecruiters.com"],
  workable: ["workable.com"],
  workday: ["myworkdayjobs.com"],
};

function normalize(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getHost(value = "") {
  try {
    const raw = String(value || "").trim();
    if (!raw) return "";
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch (_) {
    return "";
  }
}

function getAgeHours(value = "") {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return null;
  return (Date.now() - time) / (60 * 60 * 1000);
}

function matchesExpectedAtsHost(job) {
  const atsType = String(job.job_board || "").toLowerCase();
  const hosts = [getHost(job.application_link), getHost(job.job_board_link)];
  return (ATS_HOST_HINTS[atsType] || []).some((hint) =>
    hosts.some((host) => host.includes(hint)),
  );
}

function summarize(job, lane) {
  const ageHours = getAgeHours(job.date_posted);
  const atsType = String(job.job_board || "").toLowerCase();
  const company = String(job.company_name || "").trim();

  return {
    lane,
    company,
    companyDomain: getHost(job.company_link),
    title: String(job.job_title || job.job_title_raw || "").trim(),
    location: String(job.location_raw || "").trim(),
    locationType: String(job.location_type || "").trim(),
    posted: String(job.date_posted || ""),
    ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
    experienceLevel: String(job.experience_level || "").trim(),
    yearsOfExperience: job.yoe_range || null,
    recruiterAgency: Boolean(
      job.recruiter_agency ||
      job.company_data?.is_recruiting_agency ||
      job.company_data?.is_3rd_party_agency,
    ),
    atsType,
    applicationUrl: String(job.application_link || "").trim(),
    boardUrl: String(job.job_board_link || "").trim(),
    directAtsHostMatch: matchesExpectedAtsHost(job),
  };
}

function classify(job, lane) {
  const item = summarize(job, lane);

  if (!item.company || !item.applicationUrl) {
    return { decision: "reject_missing_identity", item };
  }
  if (AGGREGATOR_COMPANIES.has(item.company.toLowerCase())) {
    return { decision: "reject_aggregator", item };
  }
  if (item.recruiterAgency) {
    return { decision: "reject_recruiting_agency", item };
  }
  if (!DIRECT_ATS_TYPES.has(item.atsType) || !item.directAtsHostMatch) {
    return { decision: "reject_not_direct_ats", item };
  }
  if (item.ageHours === null || item.ageHours < 0 || item.ageHours > MAX_JOB_AGE_HOURS) {
    return { decision: "reject_stale_or_unknown_timestamp", item };
  }
  if (item.locationType.toLowerCase() !== "remote" || !/india/i.test(item.location)) {
    return { decision: "reject_not_explicit_remote_india", item };
  }

  const companyName = normalize(item.company);
  const companyDomain = normalize(item.companyDomain.split(".")[0]);
  const applicationHost = normalize(getHost(item.applicationUrl));
  const workdayTenant = applicationHost.split(".myworkdayjobs.com")[0];
  if (
    item.atsType === "workday" &&
    workdayTenant &&
    !workdayTenant.includes(companyName) &&
    !workdayTenant.includes(companyDomain)
  ) {
    return { decision: "reject_company_identity_mismatch", item };
  }

  return { decision: "official_careers_verification_required", item };
}

async function fetchLane(lane) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(process.env.HIREBASE_API_KEY ? { "x-api-key": process.env.HIREBASE_API_KEY } : {}),
      },
      body: JSON.stringify({
        job_titles: lane.job_titles,
        location_types: ["Remote"],
        geo_locations: [{ country: "India" }],
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(body?.message || `Hirebase HTTP ${response.status}`);
    }
    return Array.isArray(body?.jobs) ? body.jobs : [];
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const results = [];
  const errors = [];

  for (const lane of QUERY_LANES) {
    try {
      const jobs = await fetchLane(lane);
      for (const job of jobs) results.push(classify(job, lane.lane));
      console.log(`Hirebase ${lane.lane}: raw=${jobs.length}`);
    } catch (error) {
      errors.push({ lane: lane.lane, error: error.message });
      console.log(`Hirebase ${lane.lane}: error=${error.message}`);
    }
  }

  const summary = results.reduce((counts, result) => {
    counts[result.decision] = (counts[result.decision] || 0) + 1;
    return counts;
  }, {});
  const verificationQueue = results
    .filter((result) => result.decision === "official_careers_verification_required")
    .map((result) => result.item);
  const report = {
    generatedAt: new Date().toISOString(),
    purpose: "Discovery-only Hirebase audit. This report never writes jobs to job_cache or delivers Telegram alerts.",
    promotionRule:
      "A lead must be verified from the company's official careers page and exact public ATS board before any registry promotion.",
    configuration: {
      source: "Hirebase first-page search",
      maxJobAgeHours: MAX_JOB_AGE_HOURS,
      apiKeyUsed: Boolean(process.env.HIREBASE_API_KEY),
    },
    errors,
    summary,
    verificationQueue,
    results,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Verification queue: ${verificationQueue.length}`);
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
