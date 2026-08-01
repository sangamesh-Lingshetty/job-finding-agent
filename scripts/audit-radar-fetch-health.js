require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  getProfileRejectionReason,
  isPreviewActiveJob,
  isStrictIndiaCacheJob,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const DEFAULT_COMPANIES = [
  "Airbnb",
  "BrowserStack",
  "Canonical",
  "Cloudflare",
  "CrowdStrike",
  "Datadog",
  "Elastic",
  "Five9",
  "Glance",
  "MongoDB",
  "Notion",
  "Okta",
  "Point72",
  "Postman",
  "Razorpay",
  "Rubrik",
  "Stripe",
  "Twilio",
  "Zscaler",
  "GitLab",
  "Hevo Data",
  "Paytm",
];

const OUTPUT_JSON =
  process.env.RADAR_FETCH_HEALTH_JSON ||
  path.join(process.cwd(), "reports", "radar-fetch-health-latest.json");
const OUTPUT_MD =
  process.env.RADAR_FETCH_HEALTH_MD ||
  path.join(process.cwd(), "reports", "radar-fetch-health-latest.md");
const FETCH_TIMEOUT_MS = Number(process.env.RADAR_FETCH_HEALTH_TIMEOUT_MS || 20000);
const COMPANY_TIMEOUT_MS = Number(process.env.RADAR_FETCH_HEALTH_COMPANY_TIMEOUT_MS || 45000);
const CONCURRENCY = Number(process.env.RADAR_FETCH_HEALTH_CONCURRENCY || 3);

const FULLSTACK_0_2_USER = {
  id: "fetch-health-fullstack-0-2",
  job_role: "Full Stack Engineer",
  keywords: "full stack, fullstack, react, node, nodejs, javascript, typescript, python, api",
  location: "India / Remote",
  experience_level: "0-2 years",
};

const SOFTWARE_0_4_USER = {
  id: "fetch-health-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, associate software engineer, sde 1, backend, frontend, full stack, java, python, javascript, react, node",
  location: "India / Remote",
  experience_level: "0-4 years",
};

function parseWorkdayBoard(atsSlug = "") {
  const raw = String(atsSlug || "").trim();
  if (!raw) return null;

  if (raw.includes("|")) {
    const [host, tenant, site] = raw.split("|").map((part) => part.trim()).filter(Boolean);
    if (host && tenant && site) return { host, tenant, site };
  }

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    const [tenant, site] = url.pathname.split("/").filter(Boolean);
    if (!tenant || !site) return null;
    return { host: url.host, tenant, site };
  } catch (_) {
    return null;
  }
}

function getProbe(company) {
  if (company.atsType === "greenhouse") {
    return {
      method: "GET",
      url: `https://boards-api.greenhouse.io/v1/boards/${company.atsSlug}/jobs`,
      body: null,
      count: (data) => data?.jobs?.length || 0,
    };
  }

  if (company.atsType === "ashby") {
    return {
      method: "GET",
      url: `https://api.ashbyhq.com/posting-api/job-board/${company.atsSlug}?includeCompensation=true`,
      body: null,
      count: (data) => data?.jobs?.length || 0,
    };
  }

  if (company.atsType === "lever") {
    return {
      method: "GET",
      url: `https://api.lever.co/v0/postings/${company.atsSlug}?mode=json`,
      body: null,
      count: (data) => (Array.isArray(data) ? data.length : 0),
    };
  }

  if (company.atsType === "workday") {
    const board = parseWorkdayBoard(company.atsSlug);
    if (!board) return null;
    return {
      method: "POST",
      url: `https://${board.host}/wday/cxs/${board.tenant}/${board.site}/jobs`,
      body: JSON.stringify({
        limit: 20,
        offset: 0,
        searchText: "software engineer",
      }),
      count: (data) => data?.jobPostings?.length || 0,
    };
  }

  if (company.atsType === "smartrecruiters") {
    return {
      method: "GET",
      url: `https://api.smartrecruiters.com/v1/companies/${company.atsSlug}/postings`,
      body: null,
      count: (data) => data?.content?.length || data?.postings?.length || 0,
    };
  }

  if (company.atsType === "rippling") {
    const raw = String(company.atsSlug || "").trim();
    let slug = raw.replace(/^\/+|\/+$/g, "");
    if (raw.startsWith("http")) {
      try {
        slug = new URL(raw).pathname.split("/").filter(Boolean)[0] || "";
      } catch (_) {
        slug = "";
      }
    }
    if (!slug) return null;
    return {
      method: "GET_HTML",
      url: `https://ats.rippling.com/${slug}/jobs`,
      body: null,
      count: (text) => (String(text || "").match(/\/jobs\/[0-9a-f-]{12,}/gi) || []).length,
    };
  }

  return {
    method: "FETCHER_ONLY",
    url: company.atsSlug || company.careersUrl || "",
    body: null,
    count: () => 0,
  };
}

function classifyError(error = {}) {
  const message = String(error.message || error.name || error || "");
  if (/abort|timeout/i.test(message)) return "timeout";
  if (/403/.test(message)) return "403";
  if (/404/.test(message)) return "404";
  if (/429|rate/i.test(message)) return "rate_limit";
  if (/parse|json/i.test(message)) return "parse_error";
  if (/fetch failed|econn|enotfound|network/i.test(message)) return "network_error";
  return "fetch_error";
}

async function fetchJsonProbe(probe) {
  if (!probe || probe.method === "FETCHER_ONLY") {
    return {
      ok: false,
      status: "",
      errorType: "fetcher_only",
      error: "",
      rawJobs: 0,
      elapsedMs: 0,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const started = Date.now();

  try {
    const res = await fetch(probe.url, {
      method: probe.method === "GET_HTML" ? "GET" : probe.method,
      body: probe.body,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0 RadarFetchHealth",
        Accept: probe.method === "GET_HTML" ? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" : "application/json",
        ...(probe.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    const elapsedMs = Date.now() - started;
    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        errorType: res.status === 429 ? "rate_limit" : `http_${res.status}`,
        error: text.slice(0, 220),
        rawJobs: 0,
        elapsedMs,
      };
    }

    if (probe.method === "GET_HTML") {
      return {
        ok: true,
        status: res.status,
        errorType: "",
        error: "",
        rawJobs: probe.count(text),
        elapsedMs,
      };
    }

    try {
      const data = text ? JSON.parse(text) : null;
      return {
        ok: true,
        status: res.status,
        errorType: "",
        error: "",
        rawJobs: probe.count(data),
        elapsedMs,
      };
    } catch (error) {
      return {
        ok: false,
        status: res.status,
        errorType: "parse_error",
        error: error.message,
        rawJobs: 0,
        elapsedMs,
      };
    }
  } catch (error) {
    return {
      ok: false,
      status: "",
      errorType: classifyError(error),
      error: error.message,
      rawJobs: 0,
      elapsedMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchCompanyWithinTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve({ timeout: true }), COMPANY_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    return { error };
  } finally {
    clearTimeout(timeoutId);
  }
}

function summarizeJobs(jobs) {
  const directJobs = Array.isArray(jobs) ? jobs : [];
  const radarJobs = directJobs.filter(isRadarCandidate);
  const strictIndiaJobs = radarJobs.filter(isStrictIndiaCacheJob);
  const previewActiveJobs = strictIndiaJobs.filter(isPreviewActiveJob);
  const software04Jobs = previewActiveJobs.filter(
    (job) => !getProfileRejectionReason(job, SOFTWARE_0_4_USER, { skipFresh: true }),
  );
  const fullstack02Jobs = previewActiveJobs.filter(
    (job) => !getProfileRejectionReason(job, FULLSTACK_0_2_USER, { skipFresh: true }),
  );

  return {
    directJobs: directJobs.length,
    radarJobs: radarJobs.length,
    strictIndiaJobs: strictIndiaJobs.length,
    previewActiveJobs: previewActiveJobs.length,
    software04Qualified: software04Jobs.length,
    fullstack02Qualified: fullstack02Jobs.length,
    fullstack02Samples: fullstack02Jobs.slice(0, 5).map((job) => ({
      title: job.title,
      company: job.company,
      location: job.location,
      posted: job.posted || "",
      url: job.url,
    })),
    software04Samples: software04Jobs.slice(0, 5).map((job) => ({
      title: job.title,
      company: job.company,
      location: job.location,
      posted: job.posted || "",
      url: job.url,
    })),
  };
}

async function auditCompany(company) {
  const probe = getProbe(company);
  const probeResult = await fetchJsonProbe(probe);
  const fetched = await fetchCompanyWithinTimeout(company);
  const fetcherTimedOut = fetched?.timeout === true;
  const fetcherError = fetched?.error;
  const jobs = Array.isArray(fetched) ? fetched : [];
  const jobSummary = summarizeJobs(jobs);

  return {
    company: company.name,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    registryStatus: company.registryStatus,
    probeUrl: probe?.url || "",
    probeMethod: probe?.method || "",
    probeStatus: probeResult.status,
    probeOk: probeResult.ok,
    probeErrorType: probeResult.errorType,
    probeError: probeResult.error,
    probeElapsedMs: probeResult.elapsedMs,
    rawProbeJobs: probeResult.rawJobs,
    fetcherOk: Array.isArray(fetched),
    fetcherErrorType: fetcherTimedOut
      ? "timeout"
      : fetcherError
        ? classifyError(fetcherError)
        : "",
    fetcherError: fetcherError?.message || "",
    ...jobSummary,
  };
}

async function mapWithConcurrency(items, concurrency, iteratee) {
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await iteratee(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker),
  );

  return results;
}

function selectCompanies() {
  const scope = process.env.RADAR_FETCH_HEALTH_SCOPE || "timeout-list";
  const names = (process.env.RADAR_FETCH_HEALTH_COMPANIES || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  if (names.length) {
    const wanted = new Set(names.map((name) => name.toLowerCase()));
    return PRODUCT_COMPANY_WATCHLIST.filter((company) => wanted.has(company.name.toLowerCase()));
  }

  if (scope === "approved") {
    return PRODUCT_COMPANY_WATCHLIST
      .filter(isApprovedRegistryCompany)
      .filter((company) => company.atsType && company.atsType !== "unknown");
  }

  const wanted = new Set(DEFAULT_COMPANIES.map((name) => name.toLowerCase()));
  return PRODUCT_COMPANY_WATCHLIST.filter((company) => wanted.has(company.name.toLowerCase()));
}

function buildMarkdown(report) {
  const lines = [
    "# Radar Fetch Health",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Summary",
    "",
    `- Companies checked: ${report.summary.companiesChecked}`,
    `- Probe reachable: ${report.summary.probeReachable}`,
    `- Fetcher reachable: ${report.summary.fetcherReachable}`,
    `- Raw probe jobs: ${report.summary.rawProbeJobs}`,
    `- Product radar jobs: ${report.summary.directJobs}`,
    `- Strict India jobs: ${report.summary.strictIndiaJobs}`,
    `- Full Stack 0-2 qualified jobs: ${report.summary.fullstack02Qualified}`,
    `- Software 0-4 qualified jobs: ${report.summary.software04Qualified}`,
    "",
    "## Company Health",
    "",
    "| Company | ATS | Probe | Raw | Direct | Strict India | FS 0-2 | SWE 0-4 | Error |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];

  for (const row of report.companies) {
    const error = row.fetcherErrorType || row.probeErrorType || "";
    lines.push(
      `| ${row.company} | ${row.atsType} | ${row.probeOk ? "ok" : "fail"} | ${row.rawProbeJobs} | ${row.directJobs} | ${row.strictIndiaJobs} | ${row.fullstack02Qualified} | ${row.software04Qualified} | ${error} |`,
    );
  }

  lines.push("", "## Full Stack 0-2 Samples", "");
  const samples = report.companies.flatMap((row) => row.fullstack02Samples || []);
  if (!samples.length) {
    lines.push("_No Full Stack 0-2 samples found in this audit._", "");
  } else {
    samples.slice(0, 20).forEach((job, index) => {
      lines.push(
        `${index + 1}. ${job.title} - ${job.company}`,
        `   - Location: ${job.location}`,
        `   - Posted: ${job.posted || "unknown"}`,
        `   - URL: ${job.url}`,
        "",
      );
    });
  }

  return `${lines.join("\n")}\n`;
}

function writeReports(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

async function main() {
  const companies = selectCompanies();
  console.log(`Radar Fetch Health: checking ${companies.length} companies`);

  const rows = await mapWithConcurrency(companies, CONCURRENCY, async (company, index) => {
    const result = await auditCompany(company);
    console.log(
      `${index + 1}/${companies.length} ${company.name}: probe=${result.probeOk ? "ok" : result.probeErrorType} raw=${result.rawProbeJobs} direct=${result.directJobs} strict=${result.strictIndiaJobs} fs02=${result.fullstack02Qualified} swe04=${result.software04Qualified}`,
    );
    return result;
  });

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Read-only health audit for ProductCompanyRadar fetch reliability and junior/full-stack supply.",
    targets: {
      fullstack02: FULLSTACK_0_2_USER,
      software04: SOFTWARE_0_4_USER,
    },
    summary: {
      companiesChecked: rows.length,
      probeReachable: rows.filter((row) => row.probeOk).length,
      fetcherReachable: rows.filter((row) => row.fetcherOk).length,
      rawProbeJobs: rows.reduce((sum, row) => sum + row.rawProbeJobs, 0),
      directJobs: rows.reduce((sum, row) => sum + row.directJobs, 0),
      radarJobs: rows.reduce((sum, row) => sum + row.radarJobs, 0),
      strictIndiaJobs: rows.reduce((sum, row) => sum + row.strictIndiaJobs, 0),
      previewActiveJobs: rows.reduce((sum, row) => sum + row.previewActiveJobs, 0),
      fullstack02Qualified: rows.reduce((sum, row) => sum + row.fullstack02Qualified, 0),
      software04Qualified: rows.reduce((sum, row) => sum + row.software04Qualified, 0),
    },
    companies: rows.sort((left, right) => {
      if (right.fullstack02Qualified !== left.fullstack02Qualified) {
        return right.fullstack02Qualified - left.fullstack02Qualified;
      }
      if (right.software04Qualified !== left.software04Qualified) {
        return right.software04Qualified - left.software04Qualified;
      }
      if (right.strictIndiaJobs !== left.strictIndiaJobs) return right.strictIndiaJobs - left.strictIndiaJobs;
      return left.company.localeCompare(right.company);
    }),
  };

  writeReports(report);
  console.log("\nRadar Fetch Health Summary");
  console.table(report.summary);
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  DEFAULT_COMPANIES,
  getProbe,
  parseWorkdayBoard,
  summarizeJobs,
};
