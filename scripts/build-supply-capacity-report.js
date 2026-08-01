require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const {
  dedupeJobs,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isVerifiedLocationEligibleForUser,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchAdzunaVerifiedIndia,
  fetchCutshortVerifiedIndia,
  fetchHimalayasVerifiedIndia,
  fetchJobicyVerifiedIndia,
  fetchRemotiveVerifiedIndia,
  fetchVerifiedJuniorResearchJobs,
} = require("../frontend/lib/jobSources");
const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
  isStartupRadarCompany,
} = require("../frontend/lib/sources/productCompanyRadar");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_CAPACITY_JSON ||
  path.join(REPORTS_DIR, "supply-capacity-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_CAPACITY_MD ||
  path.join(REPORTS_DIR, "supply-capacity-latest.md");

const SOURCE_TIMEOUT_MS = Number(process.env.SUPPLY_CAPACITY_SOURCE_TIMEOUT_MS || 180000);
const MIN_SCORE = Number(process.env.SUPPLY_CAPACITY_MIN_SCORE || 65);
const PRODUCT_COMPANY_TIMEOUT_MS = Number(
  process.env.SUPPLY_CAPACITY_COMPANY_TIMEOUT_MS || 20000,
);
const PRODUCT_COMPANY_CONCURRENCY = Number(process.env.SUPPLY_CAPACITY_RADAR_CONCURRENCY || 4);
const SELECTED_SOURCE_IDS = new Set(
  String(process.env.SUPPLY_CAPACITY_SOURCE_IDS || "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean),
);

const SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "software engineer i",
  "sde 1",
  "junior software engineer",
  "backend engineer",
  "frontend engineer",
  "full stack engineer",
  "senior software engineer",
  "senior backend engineer",
  "senior frontend engineer",
];

const USERS = [
  {
    id: "software-0-4",
    label: "Software Engineer 0-4",
    job_role: "Software Engineer",
    keywords:
      "software engineer, associate software engineer, sde 1, backend, frontend, full stack, react, node, python, java, api",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "software-senior",
    label: "Software Engineer Senior",
    job_role: "Software Engineer",
    keywords:
      "senior software engineer, backend, frontend, full stack, distributed systems, platform, cloud, api, java, python, node",
    location: "India / Remote",
    experience_level: "Senior / Manager",
  },
];

function ensureReportsDir() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function getJobKey(job = {}) {
  return String(job.url || job.id || `${job.company}:${job.title}:${job.location}`).toLowerCase();
}

async function withTimeout(label, fetcher) {
  let timeoutId;
  try {
    const result = await Promise.race([
      fetcher(),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve({ timeout: true }), SOURCE_TIMEOUT_MS);
      }),
    ]);

    if (result?.timeout) {
      return { label, jobs: [], timedOut: true, error: "" };
    }

    return { label, jobs: Array.isArray(result) ? result : [], timedOut: false, error: "" };
  } catch (error) {
    return { label, jobs: [], timedOut: false, error: error?.message || String(error) };
  } finally {
    clearTimeout(timeoutId);
  }
}

function selectProductCompanies() {
  const priorityLimit = Number(process.env.SUPPLY_CAPACITY_RADAR_PRIORITY_LIMIT || 3);
  const offset = Number(process.env.SUPPLY_CAPACITY_RADAR_COMPANY_OFFSET || 0);
  const legacyOffset = Number(process.env.RADAR_COMPANY_OFFSET || 0);
  const finalOffset = Number.isFinite(offset) && offset > 0 ? offset : legacyOffset;
  const rawLimit = process.env.SUPPLY_CAPACITY_RADAR_COMPANY_LIMIT;
  const limit = rawLimit ? Number(rawLimit) : null;
  const companies = PRODUCT_COMPANY_WATCHLIST
    .filter(isApprovedRegistryCompany)
    .filter((company) => company.atsType && company.atsType !== "unknown")
    .filter((company) => Number(company.priority || 99) <= priorityLimit);

  return limit === null
    ? companies.slice(finalOffset)
    : companies.slice(finalOffset, finalOffset + limit);
}

function fetchCompanyInChild(company) {
  return new Promise((resolve) => {
    const safeName = String(company.name || "company").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 80);
    const outputPath = path.join(
      process.cwd(),
      "reports",
      ".tmp",
      `supply-capacity-${safeName}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
    );
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", "fetch-product-company-once.js")], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PRODUCT_COMPANY_JSON: JSON.stringify(company),
        PRODUCT_COMPANY_OUTPUT_JSON: outputPath,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (process.platform === "win32" && child.pid) {
        const killer = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          stdio: "ignore",
          windowsHide: true,
        });
        killer.unref();
      } else {
        child.kill("SIGKILL");
      }
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
      try {
        fs.rmSync(outputPath, { force: true });
      } catch (_) {
        // ignore temp cleanup errors
      }
      resolve({ company, jobs: [], timedOut: true, error: "" });
    }, PRODUCT_COMPANY_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("close", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        const parsed = JSON.parse(fs.readFileSync(outputPath, "utf8") || "{}");
        fs.rmSync(outputPath, { force: true });
        resolve({
          company,
          jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
          timedOut: false,
          error: parsed.error || "",
        });
      } catch (error) {
        resolve({
          company,
          jobs: [],
          timedOut: false,
          error: error?.message || stderr.trim() || "parse_error",
        });
      }
    });
  });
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

  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker));
  return results;
}

async function fetchProductCompanyJobsRobust() {
  const companies = selectProductCompanies();
  const rows = await mapWithConcurrency(
    companies,
    PRODUCT_COMPANY_CONCURRENCY,
    async (company, index) => {
      const row = await fetchCompanyInChild(company);
      console.log(
        `ProductCompanyRadar ${index + 1}/${companies.length} ${company.name}: jobs=${row.jobs.length}${row.timedOut ? " timeout" : row.error ? ` error=${row.error}` : ""}`,
      );
      return row;
    },
  );

  return {
    jobs: rows.flatMap((row) => row.jobs),
    meta: rows.map((row) => ({
      company: row.company.name,
      atsType: row.company.atsType,
      jobs: row.jobs.length,
      timedOut: row.timedOut,
      error: row.error,
    })),
  };
}

async function fetchSources() {
  const juniorUsers = [USERS[0]];
  const shouldRun = (label) =>
    SELECTED_SOURCE_IDS.size === 0 || SELECTED_SOURCE_IDS.has(label.toLowerCase());

  const sourceResults = [];
  if (shouldRun("ProductCompanyRadar")) {
    sourceResults.push({
      label: "ProductCompanyRadar",
      jobs: [],
      timedOut: false,
      error: "Use npm run supply:capacity:targets for direct ProductCompanyRadar measurement.",
      meta: [],
    });
  }

  const boardFetches = [
    ["WellfoundVerifiedResearch", () => fetchVerifiedJuniorResearchJobs(juniorUsers)],
    ["AdzunaVerifiedIndia", () => fetchAdzunaVerifiedIndia(SEARCH_QUERIES, juniorUsers)],
    ["CutshortVerifiedIndia", () => fetchCutshortVerifiedIndia(juniorUsers)],
    ["HimalayasVerifiedIndia", () => fetchHimalayasVerifiedIndia(SEARCH_QUERIES, juniorUsers)],
    ["JobicyVerifiedIndia", () => fetchJobicyVerifiedIndia(SEARCH_QUERIES, juniorUsers)],
    ["RemotiveVerifiedIndia", () => fetchRemotiveVerifiedIndia(SEARCH_QUERIES, juniorUsers)],
  ];

  for (const [label, fetcher] of boardFetches) {
    if (!shouldRun(label)) continue;
    sourceResults.push(await withTimeout(label, fetcher));
  }

  return sourceResults;
}

function getAgeDays(job = {}) {
  const freshness = getFreshnessInfo(job);
  if (typeof freshness.posted_age_days === "number") return freshness.posted_age_days;
  if (typeof freshness.first_seen_age_days === "number") return freshness.first_seen_age_days;
  if (typeof freshness.last_seen_age_days === "number") return freshness.last_seen_age_days;
  return null;
}

function getSourceBucket(job = {}) {
  const source = String(job.source || "");
  if (source === "ProductCompanyRadar") {
    return isStartupRadarCompany(job.company) ? "StartupRadar" : "ProductCompanyRadar";
  }
  if (source === "WellfoundVerifiedResearch") return "WellfoundVerifiedResearch";
  if (/verifiedindia/i.test(source)) return "VerifiedJobBoards";
  return source || "Unknown";
}

function inspectForUser(job, user, windowDays) {
  const ageDays = getAgeDays(job);
  const freshnessPassed = typeof ageDays === "number" && ageDays <= windowDays && ageDays >= -1;
  const indiaPassed = isVerifiedLocationEligibleForUser(job, user);
  const rejectionReason =
    indiaPassed && freshnessPassed
      ? getProfileRejectionReason(job, user, { skipFresh: true })
      : "";
  const score =
    indiaPassed && freshnessPassed && !rejectionReason
      ? scoreOpportunityForUser(job, user, { skipFresh: true })
      : 0;
  const scorePassed = score >= MIN_SCORE;
  const locationFit = getLocationFit(job, user);

  return {
    ageDays,
    freshnessPassed,
    indiaPassed,
    rejectionReason,
    score,
    scorePassed,
    passed: freshnessPassed && indiaPassed && !rejectionReason && scorePassed,
    locationStatus: locationFit.status,
  };
}

function summarizeJobs(jobs, user, windowDays) {
  const inspected = jobs.map((job) => ({
    job,
    bucket: getSourceBucket(job),
    gates: inspectForUser(job, user, windowDays),
  }));
  const passed = inspected.filter((item) => item.gates.passed);
  const uniqueCompanies = new Set(passed.map((item) => item.job.company).filter(Boolean));
  const countsByBucket = {};
  const countsByLocation = {};
  const rejected = {
    stale: 0,
    location: 0,
    role: 0,
    level: 0,
    stack: 0,
    blocked: 0,
    lowScore: 0,
    unknownFreshness: 0,
  };

  for (const item of inspected) {
    if (item.gates.passed) {
      countsByBucket[item.bucket] = (countsByBucket[item.bucket] || 0) + 1;
      countsByLocation[item.gates.locationStatus] =
        (countsByLocation[item.gates.locationStatus] || 0) + 1;
      continue;
    }

    if (typeof item.gates.ageDays !== "number") rejected.unknownFreshness += 1;
    else if (!item.gates.freshnessPassed) rejected.stale += 1;
    else if (!item.gates.indiaPassed) rejected.location += 1;
    else if (item.gates.rejectionReason) {
      rejected[item.gates.rejectionReason] = (rejected[item.gates.rejectionReason] || 0) + 1;
    } else if (!item.gates.scorePassed) {
      rejected.lowScore += 1;
    }
  }

  return {
    totalFetched: jobs.length,
    eligible: passed.length,
    companies: uniqueCompanies.size,
    countsByBucket,
    countsByLocation,
    rejected,
    samples: passed
      .sort((left, right) => {
        if (right.gates.score !== left.gates.score) return right.gates.score - left.gates.score;
        return (left.gates.ageDays ?? 999) - (right.gates.ageDays ?? 999);
      })
      .slice(0, 15)
      .map((item) => ({
        title: item.job.title,
        company: item.job.company,
        source: item.job.source,
        bucket: item.bucket,
        location: item.job.location,
        posted: item.job.posted || item.job.source_posted_at || "",
        ageDays: typeof item.gates.ageDays === "number" ? Number(item.gates.ageDays.toFixed(1)) : null,
        score: item.gates.score,
        url: item.job.url,
      })),
  };
}

async function buildReport() {
  const sourceResults = await fetchSources();
  const allJobs = dedupeJobs(
    sourceResults.flatMap((source) =>
      source.jobs.map((job) => ({ ...job, source: job.source || source.label })),
    ),
  );

  const byKey = new Map();
  for (const job of allJobs) byKey.set(getJobKey(job), job);
  const jobs = [...byKey.values()];

  const profiles = {};
  for (const user of USERS) {
    profiles[user.id] = {
      label: user.label,
      window7d: summarizeJobs(jobs, user, 7),
      window14d: summarizeJobs(jobs, user, 14),
    };
  }

  return {
    generatedAt: new Date().toISOString(),
    reportOnly: true,
    minScore: MIN_SCORE,
    windows: ["7d", "14d"],
    sources: sourceResults.map((source) => ({
      label: source.label,
      raw: source.jobs.length,
      timedOut: source.timedOut,
      error: source.error,
    })),
    totalUniqueFetched: jobs.length,
    profiles,
  };
}

function buildMarkdown(report) {
  const lines = [];
  lines.push(`# Supply Capacity Report - ${report.generatedAt.slice(0, 10)}`);
  lines.push("");
  lines.push("Report-only. This does not write cache, preview, Telegram, or source registry.");
  lines.push("");
  lines.push(`- Unique jobs fetched: ${report.totalUniqueFetched}`);
  lines.push(`- Minimum score gate: ${report.minScore}`);
  lines.push("");
  lines.push("## Source Fetch");
  lines.push("");
  lines.push("| Source | Raw | Status |");
  lines.push("| --- | ---: | --- |");
  for (const source of report.sources) {
    const status = source.timedOut ? "timeout" : source.error ? `error: ${source.error}` : "ok";
    lines.push(`| ${source.label} | ${source.raw} | ${status} |`);
  }
  lines.push("");
  lines.push("## Capacity");
  lines.push("");
  lines.push("| Profile | Window | Eligible Jobs | Companies | Product Radar | Startup Radar | Wellfound | Verified Boards |");
  lines.push("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const profile of Object.values(report.profiles)) {
    for (const [label, summary] of [
      ["7d", profile.window7d],
      ["14d", profile.window14d],
    ]) {
      lines.push(
        `| ${profile.label} | ${label} | ${summary.eligible} | ${summary.companies} | ${summary.countsByBucket.ProductCompanyRadar || 0} | ${summary.countsByBucket.StartupRadar || 0} | ${summary.countsByBucket.WellfoundVerifiedResearch || 0} | ${summary.countsByBucket.VerifiedJobBoards || 0} |`,
      );
    }
  }
  lines.push("");
  lines.push("## Top Samples");
  for (const profile of Object.values(report.profiles)) {
    lines.push("");
    lines.push(`### ${profile.label} - 7d`);
    for (const job of profile.window7d.samples.slice(0, 10)) {
      lines.push(`- ${job.company}: ${job.title} (${job.bucket}, ${job.location}, score ${job.score}, posted ${job.posted || "unknown"})`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function main() {
  ensureReportsDir();
  const report = await buildReport();
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_JSON)}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(JSON.stringify({
    totalUniqueFetched: report.totalUniqueFetched,
    software04_7d: report.profiles["software-0-4"].window7d.eligible,
    software04_14d: report.profiles["software-0-4"].window14d.eligible,
    senior_7d: report.profiles["software-senior"].window7d.eligible,
    senior_14d: report.profiles["software-senior"].window14d.eligible,
  }, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildReport,
  summarizeJobs,
};
