require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  dedupeJobs,
  getFreshnessInfo,
  getIndiaEligibility,
  getProfileRejectionReason,
  isPreviewGoodBackupFreshnessEligible,
  isVerifiedLocationEligibleForUser,
  scoreJobForUser,
} = require("../frontend/lib/jobEngine");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const USAGE_LEDGER_JSON =
  process.env.JOBSPIPE_USAGE_LEDGER_JSON ||
  path.join(REPORTS_DIR, "jobspipe-usage-ledger.json");

const API_BASE = "https://api.jobspipe.dev";
const TARGET_USER = {
  job_role: "Software Engineer",
  experience_level: "0-4 years",
  keywords: ["javascript", "typescript", "react", "node", "backend", "frontend"],
  location: "India / Remote",
};

const OFFICIAL_SOURCE_HOSTS = [
  "jobs.lever.co",
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.ashbyhq.com",
  "jobs.workable.com",
  "jobs.smartrecruiters.com",
  "ats.rippling.com",
  "jobs.pyjamahr.com",
];

const OFFICIAL_SOURCES = new Set([
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "workable",
  "smartrecruiters",
  "pyjamahr",
  "ycombinator",
  "paylocity",
]);

const NON_BACKTRACE_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "sample.com",
  "test.com",
  "localhost",
]);

function readBooleanEnv(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function readNumberEnv(name, fallback, options = {}) {
  const parsed = Number(process.env[name]);
  const min = Number.isFinite(options.min) ? options.min : Number.NEGATIVE_INFINITY;
  const max = Number.isFinite(options.max) ? options.max : Number.POSITIVE_INFINITY;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function safeText(value = "", limit = 2000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getTodayUsage(ledger = readJson(USAGE_LEDGER_JSON, {}), date = todayKey()) {
  const row = ledger?.[date] || {};
  return {
    date,
    creditsUsed: Math.max(0, Number(row.creditsUsed || 0)),
    requestsRun: Math.max(0, Number(row.requestsRun || 0)),
    rawJobs: Math.max(0, Number(row.rawJobs || 0)),
    lastRunAt: row.lastRunAt || "",
  };
}

function recordUsage({ creditsUsed = 0, requestsRun = 0, rawJobs = 0, generatedAt = "" }) {
  if (!creditsUsed && !requestsRun && !rawJobs) return;
  const date = todayKey();
  const ledger = readJson(USAGE_LEDGER_JSON, {});
  const current = getTodayUsage(ledger, date);
  ledger[date] = {
    creditsUsed: current.creditsUsed + Math.max(0, Number(creditsUsed || 0)),
    requestsRun: current.requestsRun + Math.max(0, Number(requestsRun || 0)),
    rawJobs: current.rawJobs + Math.max(0, Number(rawJobs || 0)),
    lastRunAt: generatedAt || new Date().toISOString(),
  };
  writeJson(USAGE_LEDGER_JSON, ledger);
}

function getMode() {
  const mode = String(process.env.JOBSPIPE_MODE || "").trim().toLowerCase();
  if (mode === "sandbox" || mode === "live") return mode;
  return process.env.JOBSPIPE_API_KEY ? "live" : "sandbox";
}

function getOutputPaths({ smoke = false, probe = false } = {}) {
  const prefix = smoke ? "jobspipe-smoke" : probe ? "jobspipe-probe" : "jobspipe-supply";
  const jsonEnv = smoke
    ? "JOBSPIPE_SMOKE_REPORT_JSON"
    : probe
      ? "JOBSPIPE_PROBE_REPORT_JSON"
      : "JOBSPIPE_SUPPLY_REPORT_JSON";
  const mdEnv = smoke
    ? "JOBSPIPE_SMOKE_REPORT_MD"
    : probe
      ? "JOBSPIPE_PROBE_REPORT_MD"
      : "JOBSPIPE_SUPPLY_REPORT_MD";
  return {
    json: process.env[jsonEnv] || path.join(REPORTS_DIR, `${prefix}-latest.json`),
    md: process.env[mdEnv] || path.join(REPORTS_DIR, `${prefix}-latest.md`),
  };
}

function getSearchEndpoint(mode = getMode()) {
  return `${API_BASE}/v1/${mode === "sandbox" ? "sandbox/" : ""}jobs/search`;
}

function parseArgs(argv = process.argv.slice(2)) {
  return {
    smoke: argv.includes("--smoke"),
    probe: argv.includes("--probe"),
  };
}

function readCsvEnv(name) {
  return String(process.env[name] || "")
    .split(",")
    .map((value) => safeText(value, 100).toLowerCase())
    .filter(Boolean);
}

function buildSearchRequests({ smoke = false, probe = false, remainingCredits = Infinity } = {}) {
  const defaultLimit = smoke ? 5 : 25;
  const configuredLimit = readNumberEnv(
    smoke ? "JOBSPIPE_SMOKE_RESULT_LIMIT" : "JOBSPIPE_RESULT_LIMIT",
    defaultLimit,
    { min: 1, max: 25 },
  );
  const limit = Math.max(0, configuredLimit);
  if (!limit) return [];

  const common = {
    occupation_code_or: ["2512"],
    job_title_or: [
      "software engineer",
      "backend engineer",
      "frontend engineer",
      "full stack engineer",
      "sde",
    ],
    job_title_not: ["senior", "staff", "principal", "lead", "manager", "architect"],
    job_seniority_or: ["entry", "mid"],
    include_unlabeled_seniority: true,
    employment_type_or: ["full-time", "internship"],
    posted_at_max_age_days: readNumberEnv("JOBSPIPE_MAX_AGE_DAYS", 7, { min: 1, max: 30 }),
    limit,
    include_total_results: true,
  };
  const officialSourceFilter = readCsvEnv("JOBSPIPE_SOURCE_OR");
  const defaultOfficialSources = officialSourceFilter.length
    ? officialSourceFilter
    : ["greenhouse", "lever", "ashby", "workday", "workable", "smartrecruiters", "pyjamahr"];

  if (smoke) {
    return [
      {
        name: "smoke_remote_india_software",
        body: {
          ...common,
          job_country_code_or: ["IN"],
          work_arrangement_or: ["remote"],
          remote: true,
          source_or: defaultOfficialSources,
        },
      },
    ];
  }

  if (probe) {
    const probeSources = readCsvEnv("JOBSPIPE_PROBE_SOURCE_OR");
    const sources = probeSources.length
      ? probeSources
      : ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "workday", "pyjamahr"];
    const requestBudget = Math.max(0, Math.min(sources.length, Number(remainingCredits || 0)));
    return sources.slice(0, requestBudget).map((source) => ({
      name: `probe_${source}_remote_india_software`,
      body: {
        ...common,
        limit: readNumberEnv("JOBSPIPE_PROBE_RESULT_LIMIT", 10, { min: 1, max: 25 }),
        job_country_code_or: ["IN"],
        work_arrangement_or: ["remote"],
        remote: true,
        source_or: [source],
      },
    }));
  }

  const perRequestLimit = Math.max(1, Math.floor(limit / 2));
  return [
    {
      name: "remote_india_official_ats",
      body: {
        ...common,
        limit: perRequestLimit,
        job_country_code_or: ["IN"],
        work_arrangement_or: ["remote"],
        remote: true,
        source_or: defaultOfficialSources,
      },
    },
    {
      name: "global_india_remote_official_ats",
      body: {
        ...common,
        limit: limit - perRequestLimit,
        description_or: ["Remote India", "India remote", "anywhere in India", "Worldwide India"],
        work_arrangement_or: ["remote"],
        remote: true,
        source_or: defaultOfficialSources,
      },
    },
  ].filter((request) => request.body.limit > 0);
}

function normalizeJobsPipeJob(row = {}) {
  const title = safeText(row.title || row.job_title || row.name, 300);
  const company = safeText(row.company || row.company_name || row.company_object?.name, 200);
  const location = safeText(row.location || row.short_location || row.long_location, 300);
  const countryText = [
    row.country,
    row.country_code,
    ...(Array.isArray(row.countries) ? row.countries : []),
    ...(Array.isArray(row.country_codes) ? row.country_codes : []),
  ]
    .filter(Boolean)
    .join(" ");
  const source = safeText(row.source || "jobspipe", 100);
  const url = safeText(row.apply_url || row.final_url || row.url, 1000);
  const description = [
    row.description,
    row.seniority || row.job_seniority,
    row.work_arrangement,
    row.employment_type,
    ...(Array.isArray(row.employment_statuses) ? row.employment_statuses : []),
    ...(Array.isArray(row.technology_slugs) ? row.technology_slugs : []),
    row.occupation_label,
    row.isic_division_label,
    countryText ? `Country: ${countryText}` : "",
    row.remote ? "Remote" : "",
    row.company_domain ? `Company domain: ${row.company_domain}` : "",
  ]
    .map((value) => safeText(value, 2000))
    .filter(Boolean)
    .join("\n");

  return {
    id: `jobspipe-${safeText(row.id || url || `${company}-${title}`, 300)}`,
    title,
    company,
    location,
    description,
    url,
    source: `JobsPipe:${source}`,
    posted: row.posted_at || row.date_posted || row.discovered_at || "",
    first_seen: row.discovered_at || "",
    jobsPipe: {
      id: row.id || "",
      source,
      tenant: row.tenant || "",
      companyDomain: row.company_domain || row.company_object?.domain || "",
      countryCode: row.country_code || "",
      remote: row.remote,
      seniority: row.seniority || row.job_seniority || "",
      workArrangement: row.work_arrangement || "",
      applyUrl: url,
    },
  };
}

function getHost(value = "") {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch (_error) {
    return "";
  }
}

function isBacktraceWorthyDomain(value = "") {
  const domain = safeText(value, 200).toLowerCase().replace(/^www\./, "");
  if (!domain || NON_BACKTRACE_DOMAINS.has(domain)) return false;
  if (!domain.includes(".")) return false;
  return true;
}

function isOfficialSourceCandidate(job = {}) {
  const source = String(job.jobsPipe?.source || "").toLowerCase();
  const host = getHost(job.url);
  if (OFFICIAL_SOURCES.has(source)) return true;
  if (OFFICIAL_SOURCE_HOSTS.includes(host)) return true;
  if (host.includes("myworkdayjobs.com")) return true;
  if (host.includes("oraclecloud.com")) return true;
  return false;
}

function getRejectBucket({ job, profileRejectionReason, freshness, locationEligible }) {
  const seniorText = [
    job.title,
    job.description,
    job.jobsPipe?.seniority,
  ]
    .map((value) => safeText(value, 500))
    .join(" ");

  if (!locationEligible) return "non_india_or_unverified_location";
  if (!freshness.previewGoodBackupEligible) return "stale_or_missing_freshness";
  if (/\b(senior|staff|principal|lead|manager|architect)\b/i.test(seniorText)) {
    return "senior_or_lead_reject";
  }
  if (profileRejectionReason) return `profile_${profileRejectionReason}`;
  return "";
}

function evaluateJobs(jobs = [], user = TARGET_USER) {
  const uniqueJobs = dedupeJobs(jobs);
  const rows = uniqueJobs.map((job) => {
    const indiaEligibility = getIndiaEligibility(job);
    const locationEligible = isVerifiedLocationEligibleForUser(job, user);
    const freshness = getFreshnessInfo(job);
    const previewGoodBackupEligible = isPreviewGoodBackupFreshnessEligible(job);
    const profileRejectionReason = getProfileRejectionReason(job, user, {
      requireEarlyCareerProof: true,
    });
    const score = scoreJobForUser(job, user);
    const officialSourceCandidate = isOfficialSourceCandidate(job);
    const backtraceWorthyDomain = isBacktraceWorthyDomain(job.jobsPipe?.companyDomain || "");
    const rejectBucket = getRejectBucket({
      job,
      profileRejectionReason,
      freshness: { ...freshness, previewGoodBackupEligible },
      locationEligible,
    });
    const profilePassed =
      locationEligible &&
      previewGoodBackupEligible &&
      !profileRejectionReason &&
      score >= 65;
    const trustedSupplyLead = officialSourceCandidate || backtraceWorthyDomain;
    const passed = profilePassed && trustedSupplyLead;

    return {
      job,
      passed,
      profilePassed,
      score,
      rejectBucket: rejectBucket || (profilePassed && !trustedSupplyLead ? "untrusted_jobs_pipe_source" : ""),
      officialSourceCandidate,
      backtraceWorthyDomain,
      indiaEligibility,
      freshness: {
        bucket: freshness.bucket,
        ageDays: freshness.ageDays,
        source: freshness.source,
        previewGoodBackupEligible,
      },
      checks: {
        locationEligible,
        profileRejectionReason,
      },
    };
  });

  const rejectBuckets = {};
  for (const row of rows) {
    if (!row.rejectBucket) continue;
    rejectBuckets[row.rejectBucket] = (rejectBuckets[row.rejectBucket] || 0) + 1;
  }

  return {
    uniqueJobs,
    rows,
    rejectBuckets,
  };
}

function publicJob(row = {}) {
  const job = row.job || {};
  return {
    title: job.title,
    company: job.company,
    location: job.location,
    source: job.jobsPipe?.source || "",
    tenant: job.jobsPipe?.tenant || "",
    companyDomain: job.jobsPipe?.companyDomain || "",
    countryCode: job.jobsPipe?.countryCode || "",
    remote: job.jobsPipe?.remote,
    seniority: job.jobsPipe?.seniority || "",
    workArrangement: job.jobsPipe?.workArrangement || "",
    posted: job.posted || "",
    url: job.url || "",
    score: row.score,
    locationStatus: row.indiaEligibility?.status || "",
    freshnessBucket: row.freshness?.bucket || "",
    officialSourceCandidate: Boolean(row.officialSourceCandidate),
    backtraceWorthyDomain: Boolean(row.backtraceWorthyDomain),
  };
}

function buildReport({
  smoke = false,
  probe = false,
  mode = getMode(),
  requests = [],
  responses = [],
  error = "",
  skipped = false,
  skipReason = "",
  startedAt = new Date().toISOString(),
  finishedAt = new Date().toISOString(),
  usageBefore = getTodayUsage(),
} = {}) {
  const rawJobs = responses.flatMap((response) =>
    Array.isArray(response.body?.data) ? response.body.data : [],
  );
  const normalizedJobs = rawJobs.map(normalizeJobsPipeJob);
  const evaluated = evaluateJobs(normalizedJobs);
  const profilePassedRows = evaluated.rows.filter((row) => row.profilePassed);
  const acceptedRows = evaluated.rows.filter((row) => row.passed);
  const officialRows = evaluated.rows.filter((row) => row.officialSourceCandidate);
  const promoteRows = evaluated.rows.filter(
    (row) => row.passed && row.officialSourceCandidate,
  );
  const domainSet = new Set(
    evaluated.rows
      .map((row) => row.job.jobsPipe?.companyDomain)
      .filter(Boolean)
      .map((value) => value.toLowerCase()),
  );
  const backtraceDomainSet = new Set(
    evaluated.rows
      .map((row) => row.job.jobsPipe?.companyDomain)
      .filter(isBacktraceWorthyDomain)
      .map((value) => value.toLowerCase().replace(/^www\./, "")),
  );
  const creditsUsed = mode === "live" && !skipped ? responses.length : 0;

  return {
    generatedAt: finishedAt,
    startedAt,
    finishedAt,
    mode,
    smoke,
    probe,
    skipped,
    skipReason,
    error,
    endpoint: getSearchEndpoint(mode),
    noNoiseRules: [
      "Report-only: no Telegram sends.",
      "No raw JobsPipe jobs are written to job_cache.",
      "No ProductCompanyRadar edits or auto-promotion.",
      "JobsPipe rows must pass existing India, freshness, role, and experience gates before being treated as useful.",
    ],
    usage: {
      ledgerDate: usageBefore.date,
      dailyCreditLimit: readNumberEnv("JOBSPIPE_DAILY_CREDIT_LIMIT", 10, {
        min: 1,
        max: 1000,
      }),
      creditsUsed,
      creditsUsedBefore: usageBefore.creditsUsed,
      creditsUsedAfter: usageBefore.creditsUsed + creditsUsed,
      requestsRun: responses.length,
      potentialCreditsRequested: requests.length,
    },
    requests: requests.map((request) => ({
      name: request.name,
      body: request.body,
    })),
    metadata: responses.map((response) => ({
      name: response.name,
      status: response.status,
      totalResults: response.body?.metadata?.total_results ?? null,
      truncatedResults: response.body?.metadata?.truncated_results ?? null,
      nextCursor: response.body?.metadata?.next_cursor || null,
    })),
    summary: {
      rawJobs: rawJobs.length,
      uniqueJobs: evaluated.uniqueJobs.length,
      indiaValidJobs: evaluated.rows.filter((row) => row.checks.locationEligible).length,
      remoteJobs: evaluated.rows.filter((row) => row.job.jobsPipe?.remote === true).length,
      freshSevenDayJobs: evaluated.rows.filter(
        (row) => row.freshness.previewGoodBackupEligible,
      ).length,
      zeroToFourProfileFitJobs: profilePassedRows.length,
      zeroToFourFitJobs: acceptedRows.length,
      trustedSupplyLeads: acceptedRows.length,
      seniorOnlyRejects: evaluated.rejectBuckets.senior_or_lead_reject || 0,
      nonIndiaRejects: evaluated.rejectBuckets.non_india_or_unverified_location || 0,
      staleRejects: evaluated.rejectBuckets.stale_or_missing_freshness || 0,
      untrustedSourceRejects: evaluated.rejectBuckets.untrusted_jobs_pipe_source || 0,
      officialSourceCandidates: officialRows.length,
      companyDomainsDiscovered: domainSet.size,
      backtraceCompanyDomains: backtraceDomainSet.size,
      promoteCandidates: promoteRows.length,
      rejectBuckets: evaluated.rejectBuckets,
    },
    accepted: acceptedRows.map(publicJob),
    officialSourceCandidates: officialRows.map(publicJob),
    promoteCandidates: promoteRows.map(publicJob),
    rejected: evaluated.rows
      .filter((row) => !row.passed)
      .slice(0, 50)
      .map((row) => ({
        ...publicJob(row),
        reason: row.rejectBucket || row.checks.profileRejectionReason || "not_profile_fit",
      })),
  };
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const u = report.usage || {};
  const lines = [
    `# JobsPipe ${report.smoke ? "Smoke" : report.probe ? "Probe" : "Supply"} Report`,
    "",
    `Generated: ${report.generatedAt}`,
    `Mode: ${report.mode}`,
    `Status: ${report.skipped ? "skipped" : report.error ? "failed" : "ok"}`,
    report.skipReason ? `Skip reason: ${report.skipReason}` : "",
    report.error ? `Error: ${report.error}` : "",
    "",
    "## No-Noise Rules",
    "",
    "- Report-only: no Telegram sends.",
    "- No raw JobsPipe jobs are written to `job_cache`.",
    "- No ProductCompanyRadar edits or auto-promotion.",
    "- JobsPipe is fuel; NextOffer gates decide what is useful.",
    "",
    "## Credit Guard",
    "",
    `- Daily credit limit: ${u.dailyCreditLimit}`,
    `- Credits used before: ${u.creditsUsedBefore}`,
    `- Credits used this run: ${u.creditsUsed}`,
    `- Credits used after: ${u.creditsUsedAfter}`,
    `- Potential credits requested: ${u.potentialCreditsRequested}`,
    `- Requests run: ${u.requestsRun}`,
    "",
    "## Summary",
    "",
    `- Raw jobs returned: ${s.rawJobs || 0}`,
    `- Unique jobs: ${s.uniqueJobs || 0}`,
    `- India-valid jobs: ${s.indiaValidJobs || 0}`,
    `- Remote jobs: ${s.remoteJobs || 0}`,
    `- Fresh <=7d jobs: ${s.freshSevenDayJobs || 0}`,
    `- 0-4 profile-fit jobs: ${s.zeroToFourProfileFitJobs || 0}`,
    `- Trusted supply leads: ${s.trustedSupplyLeads || 0}`,
    `- Senior-only rejects: ${s.seniorOnlyRejects || 0}`,
    `- Non-India rejects: ${s.nonIndiaRejects || 0}`,
    `- Stale rejects: ${s.staleRejects || 0}`,
    `- Untrusted source rejects: ${s.untrustedSourceRejects || 0}`,
    `- Official source candidates: ${s.officialSourceCandidates || 0}`,
    `- Company domains discovered: ${s.companyDomainsDiscovered || 0}`,
    `- Backtrace-worthy company domains: ${s.backtraceCompanyDomains || 0}`,
    `- Promote candidates: ${s.promoteCandidates || 0}`,
    "",
    "## Decision",
    "",
  ].filter((line) => line !== "");

  if ((s.trustedSupplyLeads || 0) >= 2 || (s.backtraceCompanyDomains || 0) >= 2 || (s.promoteCandidates || 0) >= 1) {
    lines.push("- JobsPipe produced useful leads. Run the full 10-credit report, then backtrace official sources before promotion.");
  } else {
    lines.push("- Do not spend more credits yet. Tighten the query or inspect rejected rows first.");
  }

  lines.push("", "## Accepted Jobs", "");
  if (!report.accepted?.length) {
    lines.push("_None._");
  } else {
    for (const job of report.accepted.slice(0, 20)) {
      lines.push(`- ${job.company} - ${job.title} - ${job.location} - score ${job.score} - ${job.url}`);
    }
  }

  lines.push("", "## Official Source Candidates", "");
  if (!report.officialSourceCandidates?.length) {
    lines.push("_None._");
  } else {
    for (const job of report.officialSourceCandidates.slice(0, 30)) {
      lines.push(`- [${job.source}] ${job.company} - ${job.title} - ${job.location} - ${job.url}`);
    }
  }

  lines.push("", "## Reject Buckets", "");
  const rejectBuckets = s.rejectBuckets || {};
  if (!Object.keys(rejectBuckets).length) {
    lines.push("_None._");
  } else {
    for (const [bucket, count] of Object.entries(rejectBuckets)) {
      lines.push(`- ${bucket}: ${count}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

async function postJobsPipeSearch(request, { mode = getMode(), apiKey = process.env.JOBSPIPE_API_KEY || "" } = {}) {
  const headers = {
    "Content-Type": "application/json",
    "Idempotency-Key": `nextoffer-jobspipe-${todayKey()}-${request.name}`,
  };
  if (mode === "live") {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    readNumberEnv("JOBSPIPE_FETCH_TIMEOUT_MS", 30000, { min: 5000, max: 120000 }),
  );

  try {
    const response = await fetch(getSearchEndpoint(mode), {
      method: "POST",
      headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = body?.message || body?.error || `HTTP ${response.status}`;
      throw new Error(`${request.name}: ${message}`);
    }
    return {
      name: request.name,
      status: response.status,
      body,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function canSpendCredits({ requests = [], mode = getMode(), usage = getTodayUsage() } = {}) {
  const dailyLimit = readNumberEnv("JOBSPIPE_DAILY_CREDIT_LIMIT", 10, { min: 1, max: 1000 });
  const potential = requests.length;
  const remaining = Math.max(0, dailyLimit - usage.creditsUsed);
  return {
    ok: mode !== "live" || potential <= remaining,
    dailyLimit,
    potential,
    remaining,
    usage,
    reason: "daily_credit_limit_would_be_exceeded",
  };
}

async function run(options = {}) {
  const startedAt = new Date().toISOString();
  const smoke = Boolean(options.smoke);
  const probe = Boolean(options.probe);
  const mode = options.mode || getMode();
  const usage = getTodayUsage();
  const apiKey = process.env.JOBSPIPE_API_KEY || "";
  const remainingCredits = Math.max(
    0,
    readNumberEnv("JOBSPIPE_DAILY_CREDIT_LIMIT", 10, { min: 1, max: 1000 }) - usage.creditsUsed,
  );
  const requests = buildSearchRequests({ smoke, probe, remainingCredits });
  const paths = getOutputPaths({ smoke, probe });

  if (mode === "live" && !apiKey) {
    const report = buildReport({
      smoke,
      probe,
      mode,
      requests,
      skipped: true,
      skipReason: "missing_jobspipe_api_key",
      startedAt,
      finishedAt: new Date().toISOString(),
      usageBefore: usage,
    });
    writeJson(paths.json, report);
    fs.writeFileSync(paths.md, buildMarkdown(report));
    return report;
  }

  const creditGuard = canSpendCredits({ requests, mode, usage });
  if (!creditGuard.ok) {
    const report = buildReport({
      smoke,
      probe,
      mode,
      requests,
      skipped: true,
      skipReason: creditGuard.reason,
      startedAt,
      finishedAt: new Date().toISOString(),
      usageBefore: usage,
    });
    writeJson(paths.json, report);
    fs.writeFileSync(paths.md, buildMarkdown(report));
    return report;
  }

  const responses = [];
  let error = "";
  try {
    for (const request of requests) {
      responses.push(await postJobsPipeSearch(request, { mode, apiKey }));
    }
  } catch (fetchError) {
    error = [
      fetchError.message,
      fetchError.cause?.code,
      fetchError.cause?.message,
    ]
      .filter(Boolean)
      .join(" - ");
  }

  const report = buildReport({
    smoke,
    probe,
    mode,
    requests,
    responses,
    error,
    startedAt,
    finishedAt: new Date().toISOString(),
    usageBefore: usage,
  });
  writeJson(paths.json, report);
  fs.writeFileSync(paths.md, buildMarkdown(report));

  if (mode === "live" && !report.skipped && !report.error) {
    recordUsage({
      creditsUsed: report.usage.creditsUsed,
      requestsRun: report.usage.requestsRun,
      rawJobs: report.summary.rawJobs,
      generatedAt: report.generatedAt,
    });
  }

  return report;
}

async function main() {
  const options = parseArgs();
  const report = await run(options);
  console.log(`JobsPipe ${options.smoke ? "smoke" : options.probe ? "probe" : "supply"} ${report.skipped ? "skipped" : report.error ? "failed" : "ok"}.`);
  console.log(`Report: ${path.relative(process.cwd(), getOutputPaths(options).md)}`);
  console.log(
    `KPI: raw=${report.summary.rawJobs}, indiaValid=${report.summary.indiaValidJobs}, profileFit=${report.summary.zeroToFourProfileFitJobs}, trusted=${report.summary.trustedSupplyLeads}, official=${report.summary.officialSourceCandidates}, credits=${report.usage.creditsUsed}`,
  );
  if (report.error) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`JobsPipe discovery failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  TARGET_USER,
  buildMarkdown,
  buildReport,
  buildSearchRequests,
  canSpendCredits,
  evaluateJobs,
  getMode,
  getTodayUsage,
  isBacktraceWorthyDomain,
  isOfficialSourceCandidate,
  normalizeJobsPipeJob,
  readBooleanEnv,
  readNumberEnv,
  run,
};
