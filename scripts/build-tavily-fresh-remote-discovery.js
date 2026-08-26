require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.WEB_DISCOVERY_REPORT_JSON ||
  path.join(REPORTS_DIR, "web-discovery-fresh-remote-latest.json");
const OUTPUT_MD =
  process.env.WEB_DISCOVERY_REPORT_MD ||
  path.join(REPORTS_DIR, "web-discovery-fresh-remote-latest.md");
const USAGE_LEDGER_JSON =
  process.env.WEB_DISCOVERY_USAGE_LEDGER_JSON ||
  path.join(REPORTS_DIR, "web-discovery-usage-ledger.json");

const PROVIDER = String(process.env.WEB_DISCOVERY_PROVIDER || "tavily").trim().toLowerCase();
const API_KEY = process.env.TAVILY_API_KEY || "";
const RECLASSIFY_EXISTING = ["1", "true", "yes", "on"].includes(
  String(process.env.WEB_DISCOVERY_RECLASSIFY_EXISTING || "").trim().toLowerCase(),
);
const DAILY_QUERY_LIMIT = Math.max(
  0,
  Math.min(
    1000,
    Number(
      process.env.WEB_DISCOVERY_DAILY_QUERY_LIMIT ||
        process.env.TAVILY_DAILY_QUERY_LIMIT ||
        process.env.SUPPLY_AGENT_TAVILY_QUERY_LIMIT ||
        20,
    ),
  ),
);
const MAX_RESULTS = Math.max(1, Math.min(10, Number(process.env.WEB_DISCOVERY_MAX_RESULTS || 5)));
const TIME_RANGE = safeText(process.env.WEB_DISCOVERY_TIME_RANGE || "", 20);
const START_DATE = safeText(process.env.WEB_DISCOVERY_START_DATE || "", 20);
const END_DATE = safeText(process.env.WEB_DISCOVERY_END_DATE || "", 20);
const COUNTRY = safeText(process.env.WEB_DISCOVERY_COUNTRY || "", 80);
const FORCE_RUN = ["1", "true", "yes"].includes(
  String(process.env.WEB_DISCOVERY_FORCE || "").trim().toLowerCase(),
);
const FETCH_TIMEOUT_MS = Math.max(
  5000,
  Number(process.env.WEB_DISCOVERY_FETCH_TIMEOUT_MS || 30000),
);

const ATS_QUERY_FAMILIES = [
  {
    site: "site:jobs.ashbyhq.com",
    locations: ['"Remote India"', '"India (Remote)"', '"Remote - India"', '"Remote US; Remote India"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE 1"',
      '"SDE I"',
      '"Graduate Software Engineer"',
      '"Software Engineer Intern"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
      '"Product Engineer"',
      '"Founding Engineer"',
      '"AI Engineer"',
      '"Applied AI Engineer"',
      '"Platform Engineer"',
    ],
  },
  {
    site: "site:jobs.lever.co",
    locations: ['"India" "Remote"', '"India (Remote)"', '"Remote India"', '"Bangalore" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"SDE 1"',
      '"Graduate Software Engineer"',
      '"Software Engineer Intern"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
      '"AI Software Engineer"',
      '"Platform Engineer"',
    ],
  },
  {
    site: "site:job-boards.greenhouse.io",
    locations: ['"India" "Remote"', '"India - Remote"', '"Remote India"', '"Bengaluru" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"Graduate Software Engineer"',
      '"Software Engineer Intern"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
      '"AI Engineer"',
      '"Data Engineer"',
    ],
  },
  {
    site: "site:boards.greenhouse.io",
    locations: ['"India" "Remote"', '"Remote India"', '"India - Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"Graduate Software Engineer"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
    ],
  },
  {
    site: "site:jobs.workable.com/view",
    locations: ['"Remote India"', '"remote-software-engineer-in-india"', '"India" "Remote"'],
    roles: [
      '"Junior Software Engineer"',
      '"Associate Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"Graduate Software Engineer"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Software Developer"',
      '"Backend Engineer"',
      '"Frontend Developer"',
      '"Full Stack"',
      '"AI Engineer"',
      '"SDE"',
    ],
  },
  {
    site: "site:jobs.pyjamahr.com",
    locations: ['"Remote" "India"', '"India - Remote"', '"Remote India"'],
    roles: [
      '"0 - 2 years"',
      '"1 - 3 years"',
      '"2 - 4 years"',
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
      '"AI Engineer"',
    ],
  },
  {
    site: "site:jobs.smartrecruiters.com",
    locations: ['"India" "Remote"', '"Remote India"', '"Bangalore" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"Graduate Software Engineer"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
      '"Full Stack Engineer"',
    ],
  },
  {
    site: "site:myworkdayjobs.com",
    locations: ['"India" "Remote"', '"India Remote"', '"Bangalore" "Remote"', '"Hyderabad" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Software Engineer I"',
      '"Junior Software Engineer"',
      '"Graduate Software Engineer"',
      '"SDE I"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Full Stack Engineer"',
    ],
  },
  {
    site: "site:oraclecloud.com",
    locations: ['"India" "Remote"', '"India Remote"', '"Bengaluru" "Remote"', '"Hyderabad" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Software Engineer I"',
      '"Junior Software Engineer"',
      '"Graduate Software Engineer"',
      '"SDE I"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Full Stack Engineer"',
    ],
  },
  {
    site: "site:careers.kula.ai",
    locations: ['"Remote India"', '"India" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Software Development Engineer I"',
      '"Junior Software Engineer"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"AI Engineer"',
      '"Full Stack Engineer"',
    ],
    suffix: '-"ats-test"',
  },
  {
    site: "site:ats.rippling.com",
    locations: ['"Remote India"', '"India" "Remote"', '"Remote (India)"'],
    roles: [
      '"Junior Software Engineer"',
      '"Associate Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Full Stack Engineer"',
    ],
  },
  {
    site: "site:keka.com",
    locations: ['"India" "Remote"', '"Bangalore" "Remote"', '"Hyderabad" "Remote"'],
    roles: [
      '"Associate Software Engineer"',
      '"Junior Software Engineer"',
      '"Software Engineer I"',
      '"SDE I"',
      '"1-3 years"',
      '"2-4 years"',
      '"Software Engineer"',
      '"Backend Engineer"',
      '"Frontend Engineer"',
    ],
  },
];

const OPEN_WEB_EXACT_QUERIES = [
  'site:jobs.ashbyhq.com "Remote India" "Associate Software Engineer"',
  'site:jobs.ashbyhq.com "Remote India" "Software Engineer I"',
  'site:jobs.ashbyhq.com "Remote India" "Junior Software Engineer"',
  'site:jobs.ashbyhq.com "Remote India" "1-3 years"',
  'site:jobs.lever.co "India" "Remote" "Associate Software Engineer"',
  'site:jobs.lever.co "India" "Remote" "Software Engineer I"',
  'site:job-boards.greenhouse.io "India" "Remote" "Associate Software Engineer"',
  'site:job-boards.greenhouse.io "India" "Remote" "SDE I"',
  'site:jobs.pyjamahr.com "Remote" "India" "0 - 2 years"',
  'site:jobs.workable.com/view "Remote India" "1-3 years"',
  'site:jobs.ashbyhq.com "Remote India" "RAG"',
  'site:jobs.ashbyhq.com "Remote India" "LLM"',
  'site:jobs.ashbyhq.com "Remote India" "agent"',
  'site:jobs.ashbyhq.com "Remote India" "MCP"',
  'site:jobs.ashbyhq.com "Remote India" "Python React"',
  'site:jobs.ashbyhq.com "Remote India" "TypeScript AI"',
  'site:jobs.lever.co "Remote India" "Node"',
  'site:job-boards.greenhouse.io "Remote India" "React"',
  'site:jobs.pyjamahr.com "Remote India" "Python"',
  'site:jobs.workable.com/view "Remote India" "Node"',
];

function buildDefaultQueries() {
  const familyQueries = ATS_QUERY_FAMILIES.map((family) => {
    const queries = [];
    for (const location of family.locations) {
      for (const role of family.roles) {
        queries.push([family.site, location, role, family.suffix || ""].filter(Boolean).join(" "));
      }
    }
    return queries;
  });
  familyQueries.push(OPEN_WEB_EXACT_QUERIES);

  const queries = [];
  const maxFamilyLength = Math.max(...familyQueries.map((rows) => rows.length));
  for (let index = 0; index < maxFamilyLength; index += 1) {
    for (const rows of familyQueries) {
      if (rows[index]) queries.push(rows[index]);
    }
  }

  return [...new Set(queries)];
}

const DEFAULT_QUERIES = buildDefaultQueries();

const OFFICIAL_ATS_HOSTS = [
  "jobs.lever.co",
  "jobs.ashbyhq.com",
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.workable.com",
  "jobs.smartrecruiters.com",
  "careers.kula.ai",
  "ats.rippling.com",
  "jobs.pyjamahr.com",
];

const PLATFORM_HOST_TYPES = [
  { pattern: /(^|\.)wellfound\.com$/i, type: "wellfound" },
  { pattern: /(^|\.)cutshort\.io$/i, type: "cutshort" },
  { pattern: /(^|\.)ycombinator\.com$/i, type: "yc" },
  { pattern: /(^|\.)workatastartup\.com$/i, type: "yc" },
  { pattern: /(^|\.)jooble\.org$/i, type: "jooble" },
  { pattern: /(^|\.)hirist\.tech$/i, type: "hirist" },
  { pattern: /(^|\.)instahyre\.com$/i, type: "instahyre" },
];

const SPAM_OR_AGGREGATOR_HOST_PATTERNS = [
  /linkedin\.com$/i,
  /indeed\.com$/i,
  /naukri\.com$/i,
  /glassdoor\./i,
  /ambitionbox\./i,
  /timesjobs\./i,
  /shine\.com$/i,
  /monster\./i,
  /foundit\./i,
  /jobgether\.com$/i,
  /remoteok\.com$/i,
  /remoterocketship\.com$/i,
  /remotive\.com$/i,
  /jobicy\.com$/i,
  /himalayas\.app$/i,
  /weworkremotely\.com$/i,
  /workingnomads\.com$/i,
  /dailyremote\.com$/i,
  /turing\.com$/i,
  /crossover\.com$/i,
  /simplyhired\./i,
  /talent\.com$/i,
  /ziprecruiter\./i,
];

const ATS_VENDOR_MARKETING_HOSTS = [
  "ashbyhq.com",
  "workday.com",
  "greenhouse.io",
  "lever.co",
  "smartrecruiters.com",
  "workable.com",
  "oracle.com",
  "pyjamahr.com",
];

const REMOTE_EXCLUDES_INDIA_PATTERNS = [
  /\busa?\s+remote\b/i,
  /\bremote\s+usa?\b/i,
  /\bunited\s+states\s+remote\b/i,
  /\bremote\s+united\s+states\b/i,
  /\bus\s*only\b/i,
  /\bcanada\s+only\b/i,
  /\beurope\s+only\b/i,
  /\bemea\s+only\b/i,
  /\buk\s+only\b/i,
  /\bmust\s+be\s+based\s+in\s+(?:the\s+)?(?:us|usa|united states|canada|europe|emea|uk)\b/i,
];

const SENIOR_OR_NOISY_ROLE_PATTERNS = [
  /\bsenior\b/i,
  /\bsr\.?\b/i,
  /\bstaff\b/i,
  /\bprincipal\b/i,
  /\blead\b/i,
  /\bmanager\b/i,
  /\barchitect\b/i,
  /\bsde\s*(?:iii|3)\b/i,
  /\bsoftware\s+development\s+engineer\s*(?:iii|3)\b/i,
  /\bhead\s+of\b/i,
  /\bdirector\b/i,
];

function safeText(value = "", limit = 1000) {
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

function getTodayUsage(ledger = readJson(USAGE_LEDGER_JSON, {}), dateKey = todayKey()) {
  const row = ledger?.[dateKey] || {};
  return {
    date: dateKey,
    queriesRun: Math.max(0, Number(row.queriesRun || 0)),
    rawResults: Math.max(0, Number(row.rawResults || 0)),
    runs: Math.max(0, Number(row.runs || 0)),
    lastRunAt: row.lastRunAt || "",
  };
}

function canRunDiscovery(queriesToRun, ledger = readJson(USAGE_LEDGER_JSON, {})) {
  const usage = getTodayUsage(ledger);
  const requested = Math.max(0, Number(queriesToRun || 0));
  const remaining = Math.max(0, DAILY_QUERY_LIMIT - usage.queriesRun);
  return {
    ok: FORCE_RUN || requested <= remaining,
    usage,
    requested,
    remaining,
    reason: FORCE_RUN ? "" : "daily_query_limit_would_be_exceeded",
  };
}

function recordUsage(report = {}) {
  if (report.skipped) return;
  const date = todayKey();
  const ledger = readJson(USAGE_LEDGER_JSON, {});
  const current = getTodayUsage(ledger, date);
  ledger[date] = {
    queriesRun: current.queriesRun + Number(report.summary?.queriesRun || 0),
    rawResults: current.rawResults + Number(report.summary?.rawResults || 0),
    runs: current.runs + 1,
    lastRunAt: report.generatedAt,
  };
  writeJson(USAGE_LEDGER_JSON, ledger);
}

function readQueryList() {
  const raw = process.env.WEB_DISCOVERY_QUERIES || "";
  const custom = raw
    .split(/\r?\n|;;/)
    .map((query) => safeText(query, 300))
    .filter(Boolean);
  return custom.length ? custom : DEFAULT_QUERIES;
}

function dayOfYear(date = new Date()) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const current = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((current - start) / 86400000);
}

function rotateQueries(queries = [], offset = 0) {
  if (!queries.length) return [];
  const normalizedOffset = ((Number(offset || 0) % queries.length) + queries.length) % queries.length;
  return [...queries.slice(normalizedOffset), ...queries.slice(0, normalizedOffset)];
}

function shouldRotateDefaultQueries() {
  if (process.env.WEB_DISCOVERY_QUERIES) return false;
  return !["0", "false", "no", "off"].includes(
    String(process.env.WEB_DISCOVERY_ROTATE_DEFAULTS || "1").trim().toLowerCase(),
  );
}

function selectQueries(queries = readQueryList(), limit = DAILY_QUERY_LIMIT, options = {}) {
  const cappedLimit = Math.max(0, Number(limit || 0));
  const offset =
    options.offset !== undefined
      ? Number(options.offset || 0)
      : dayOfYear() * Math.max(1, cappedLimit);
  const selected = options.rotate ? rotateQueries(queries, offset) : queries;
  return selected.slice(0, cappedLimit);
}

function parseUrl(value = "") {
  try {
    return new URL(value);
  } catch (_error) {
    return null;
  }
}

function getHost(value = "") {
  const url = parseUrl(value);
  return url ? url.hostname.toLowerCase().replace(/^www\./, "") : "";
}

function hasRemoteIndiaEvidence(result = {}) {
  const text = [result.title, result.content, result.snippet, result.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  if (/\bremote\s+type\s+onsite\b/i.test(text)) return false;
  return /\b(remote\s*[-/ ]?\s*india|india\s*[-/ ]?\s*remote|india\s*\(\s*remote\s*\)|anywhere\s+in\s+india|work\s+from\s+home|wfh)\b/i.test(
    text,
  ) ||
    /\bremote\b[\s\S]{0,100}\bindia\b/i.test(text) ||
    /\bindia[-\s]+based\b[\s\S]{0,160}\bremote\b/i.test(text) ||
    /\bremote\b[\s\S]{0,160}\bindia[-\s]+based\b/i.test(text);
}

function hasGlobalIndiaEvidence(result = {}) {
  const text = [result.title, result.content, result.snippet, result.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  return /\b(worldwide|global|anywhere|apac|asia)\b/i.test(text) && /\bindia\b/i.test(text);
}

function hasRoleEvidence(result = {}) {
  const text = [result.title, result.content, result.snippet, result.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  return /\b(software|sde|backend|front\s*end|frontend|full[-\s]*stack|fullstack|developer|engineer|intern|associate|ai|ml|data engineer|devops|sre|qa|sdet|mobile|android|ios)\b/i.test(
    text,
  );
}

function hasSeniorOrNoisyRoleEvidence(result = {}) {
  const text = [result.title, result.content, result.snippet, result.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  return SENIOR_OR_NOISY_ROLE_PATTERNS.some((pattern) => pattern.test(text));
}

function excludesIndiaRemote(result = {}) {
  const text = [result.title, result.content, result.snippet, result.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  return REMOTE_EXCLUDES_INDIA_PATTERNS.some((pattern) => pattern.test(text));
}

function isCompanyCareersUrl(url = "") {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  return /\b(careers?|jobs?|join-us|work-with-us|open-roles|current-openings|hiring)\b/i.test(
    `${parsed.hostname} ${parsed.pathname}`,
  );
}

function getOfficialAtsInfo(url = "") {
  const parsed = parseUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);

  if (host === "jobs.lever.co" && parts[0]) {
    return { atsType: "lever", atsSlug: parts[0], reason: "official_lever_url" };
  }
  if ((host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") && parts[0]) {
    return { atsType: "greenhouse", atsSlug: parts[0], reason: "official_greenhouse_url" };
  }
  if (host === "jobs.ashbyhq.com" && parts[0]) {
    return { atsType: "ashby", atsSlug: decodeURIComponent(parts[0]), reason: "official_ashby_url" };
  }
  if (host === "jobs.workable.com" && parts[0]) {
    if (parts[0] === "search") return null;
    if (parts[0] === "view" && parts[1]) {
      return {
        atsType: "official_jsonld",
        atsSlug: url,
        reason: "official_workable_public_job_url",
      };
    }
    return { atsType: "workable", atsSlug: parts[0], reason: "official_workable_url" };
  }
  if (host === "jobs.smartrecruiters.com" && parts[0]) {
    return { atsType: "smartrecruiters", atsSlug: parts[0], reason: "official_smartrecruiters_url" };
  }
  if (host === "careers.kula.ai" && parts[0]) {
    return { atsType: "kula", atsSlug: parts[0], reason: "official_kula_url" };
  }
  if (host === "ats.rippling.com" && parts[0]) {
    return { atsType: "rippling", atsSlug: parts[0], reason: "official_rippling_url" };
  }
  if (host === "jobs.pyjamahr.com" && parts[0]) {
    return { atsType: "pyjamahr", atsSlug: parts[0], reason: "official_pyjamahr_url" };
  }
  if (/myworkdayjobs\.com$/i.test(host)) {
    return { atsType: "workday", atsSlug: host, reason: "official_workday_url" };
  }
  if (/oraclecloud\.com$/i.test(host)) {
    return { atsType: "oracle_cloud", atsSlug: host, reason: "official_oracle_cloud_url" };
  }
  if (/keka\.com$/i.test(host)) {
    return { atsType: "keka", atsSlug: host, reason: "official_keka_url" };
  }

  return OFFICIAL_ATS_HOSTS.includes(host)
    ? { atsType: "official_ats", atsSlug: host, reason: "official_ats_host" }
    : null;
}

function classifySearchResult(result = {}) {
  const url = safeText(result.url, 1000);
  const host = getHost(url);
  const official = getOfficialAtsInfo(url);
  const roleEvidence = hasRoleEvidence(result);
  const remoteIndiaEvidence = hasRemoteIndiaEvidence(result);
  const globalIndiaEvidence = hasGlobalIndiaEvidence(result);
  const remoteEvidence = remoteIndiaEvidence || globalIndiaEvidence;
  const countryScopedRemoteReject = excludesIndiaRemote(result);
  const seniorOrNoisyRole = hasSeniorOrNoisyRoleEvidence(result);

  if (!host) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "invalid_url",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (countryScopedRemoteReject) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "remote_excludes_india",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (SPAM_OR_AGGREGATOR_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return {
      type: "aggregator",
      decision: "reject",
      rejectReason: "broad_aggregator_or_noisy_board",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (ATS_VENDOR_MARKETING_HOSTS.includes(host)) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "ats_vendor_marketing_or_own_careers_page",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (/\/ats-test(?:\/|$)/i.test(parseUrl(url)?.pathname || "")) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "test_ats_page",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (seniorOrNoisyRole) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "senior_or_noisy_role",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (host === "jobs.workable.com" && parseUrl(url)?.pathname.startsWith("/search/")) {
    return {
      type: "spam",
      decision: "reject",
      rejectReason: "search_results_page_not_job",
      atsType: "",
      atsSlug: "",
      roleEvidence,
      remoteEvidence,
    };
  }

  if (official) {
    return {
      type: "official_ats",
      decision: roleEvidence && remoteEvidence ? "promote_candidate" : "review",
      rejectReason: "",
      ...official,
      roleEvidence,
      remoteEvidence,
      remoteIndiaEvidence,
      globalIndiaEvidence,
    };
  }

  for (const item of PLATFORM_HOST_TYPES) {
    if (item.pattern.test(host)) {
      return {
        type: item.type,
        decision: roleEvidence && remoteEvidence ? "verified_platform_lead" : "review",
        rejectReason: "",
        atsType: "",
        atsSlug: "",
        roleEvidence,
        remoteEvidence,
        remoteIndiaEvidence,
        globalIndiaEvidence,
      };
    }
  }

  if (isCompanyCareersUrl(url)) {
    return {
      type: "company_careers",
      decision: roleEvidence && remoteEvidence ? "promote_candidate" : "review",
      rejectReason: "",
      atsType: "official_page",
      atsSlug: host,
      roleEvidence,
      remoteEvidence,
      remoteIndiaEvidence,
      globalIndiaEvidence,
    };
  }

  return {
    type: "spam",
    decision: "reject",
    rejectReason: "not_job_or_careers_url",
    atsType: "",
    atsSlug: "",
    roleEvidence,
    remoteEvidence,
  };
}

function dedupeResults(results = []) {
  const seen = new Set();
  const unique = [];
  for (const result of results) {
    const url = safeText(result.url, 1000);
    const key = url.toLowerCase().replace(/[?#].*$/, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(result);
  }
  return unique;
}

async function tavilySearch(query, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || FETCH_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: options.apiKey || API_KEY,
        query,
        search_depth: "basic",
        max_results: options.maxResults || MAX_RESULTS,
        ...(TIME_RANGE ? { time_range: TIME_RANGE } : {}),
        ...(START_DATE ? { start_date: START_DATE } : {}),
        ...(END_DATE ? { end_date: END_DATE } : {}),
        ...(COUNTRY ? { country: COUNTRY } : {}),
        include_answer: false,
        include_images: false,
        include_raw_content: false,
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Tavily HTTP ${response.status}: ${safeText(text, 220)}`);
    }

    return text ? JSON.parse(text) : {};
  } finally {
    clearTimeout(timeout);
  }
}

async function collectTavilyResults(queries, options = {}) {
  const results = [];
  const errors = [];
  const search = options.search || tavilySearch;

  for (const query of queries) {
    try {
      const data = await search(query, {
        apiKey: options.apiKey || API_KEY,
        maxResults: options.maxResults || MAX_RESULTS,
        timeoutMs: options.timeoutMs || FETCH_TIMEOUT_MS,
      });
      for (const row of data?.results || []) {
        results.push({
          query,
          title: safeText(row.title, 300),
          url: safeText(row.url, 1000),
          content: safeText(row.content || row.snippet || "", 1200),
          score: row.score ?? null,
        });
      }
    } catch (error) {
      errors.push({ query, error: error?.message || String(error) });
    }
  }

  return { results, errors };
}

function countBy(rows = [], mapper) {
  const counts = {};
  for (const row of rows) {
    const key = mapper(row) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function buildDiscoveryReport({
  provider = PROVIDER,
  queries = [],
  rawResults = [],
  errors = [],
  skipped = false,
  reason = "",
} = {}) {
  const uniqueResults = dedupeResults(rawResults);
  const classified = uniqueResults.map((result) => ({
    ...result,
    host: getHost(result.url),
    classification: classifySearchResult(result),
  }));
  const officialAtsLeads = classified.filter((row) => row.classification.type === "official_ats");
  const companyCareerLeads = classified.filter((row) => row.classification.type === "company_careers");
  const verifiedPlatformLeads = classified.filter((row) =>
    ["wellfound", "cutshort", "yc"].includes(row.classification.type),
  );
  const rejectedLeads = classified.filter((row) => row.classification.decision === "reject");
  const promoteCandidates = classified.filter(
    (row) => row.classification.decision === "promote_candidate",
  );

  return {
    generatedAt: new Date().toISOString(),
    provider,
    skipped,
    reason,
    queryLimit: DAILY_QUERY_LIMIT,
    maxResults: MAX_RESULTS,
    queries,
    summary: {
      queriesRun: queries.length,
      rawResults: rawResults.length,
      uniqueUrls: uniqueResults.length,
      officialAtsLeads: officialAtsLeads.length,
      companyCareerLeads: companyCareerLeads.length,
      verifiedPlatformLeads: verifiedPlatformLeads.length,
      rejectedLeads: rejectedLeads.length,
      promoteCandidates: promoteCandidates.length,
      errors: errors.length,
    },
    typeCounts: countBy(classified, (row) => row.classification.type),
    decisionCounts: countBy(classified, (row) => row.classification.decision),
    rejectReasons: countBy(rejectedLeads, (row) => row.classification.rejectReason),
    officialAtsLeads,
    companyCareerLeads,
    verifiedPlatformLeads,
    promoteCandidates,
    rejectedLeads: rejectedLeads.slice(0, 80),
    errors,
  };
}

function rowsFromExistingReport(report = {}) {
  return [
    ...(Array.isArray(report.officialAtsLeads) ? report.officialAtsLeads : []),
    ...(Array.isArray(report.companyCareerLeads) ? report.companyCareerLeads : []),
    ...(Array.isArray(report.verifiedPlatformLeads) ? report.verifiedPlatformLeads : []),
    ...(Array.isArray(report.promoteCandidates) ? report.promoteCandidates : []),
    ...(Array.isArray(report.rejectedLeads) ? report.rejectedLeads : []),
  ].map((row) => ({
    query: row.query || "",
    title: row.title || "",
    url: row.url || "",
    content: row.content || "",
    score: row.score || 0,
  }));
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Open Web Radar Fresh Remote",
    "",
    `Generated: ${report.generatedAt}`,
    `Provider: ${report.provider}`,
    "",
    "## Rule",
    "",
    "Report-only. Open-web search results are raw discovery leads only. They are not shown to users, not sent to Telegram, and not auto-promoted.",
    "",
    "## Summary",
    "",
    `- Skipped: ${report.skipped ? "yes" : "no"}`,
    report.reason ? `- Reason: ${report.reason}` : "",
    `- Queries run: ${report.summary.queriesRun}`,
    `- Raw results: ${report.summary.rawResults}`,
    `- Unique URLs: ${report.summary.uniqueUrls}`,
    `- Official ATS leads: ${report.summary.officialAtsLeads}`,
    `- Company career leads: ${report.summary.companyCareerLeads}`,
    `- Verified platform leads: ${report.summary.verifiedPlatformLeads}`,
    `- Rejected leads: ${report.summary.rejectedLeads}`,
    `- Promote candidates: ${report.summary.promoteCandidates}`,
    `- Errors: ${report.summary.errors}`,
    "",
    "## Queries",
    "",
  ].filter((line) => line !== "");

  for (const query of report.queries || []) {
    lines.push(`- ${query}`);
  }

  lines.push("", "## Promote Candidates", "");
  if (!report.promoteCandidates?.length) {
    lines.push("- None yet.");
  } else {
    for (const row of report.promoteCandidates.slice(0, 30)) {
      lines.push(
        `- ${row.title || "Untitled"} - ${row.host} - ${row.classification.type} - ${row.url}`,
      );
    }
  }

  lines.push("", "## Verified Platform Leads", "");
  if (!report.verifiedPlatformLeads?.length) {
    lines.push("- None yet.");
  } else {
    for (const row of report.verifiedPlatformLeads.slice(0, 30)) {
      lines.push(
        `- ${row.title || "Untitled"} - ${row.classification.type} - ${row.url}`,
      );
    }
  }

  lines.push("", "## Reject Reasons", "");
  for (const [reason, count] of Object.entries(report.rejectReasons || {})) {
    lines.push(`- ${reason}: ${count}`);
  }

  lines.push("", "## Next Move", "");
  lines.push("- Review `promote_candidate` rows manually.");
  lines.push("- For official ATS leads, run the existing official source resolver/scout.");
  lines.push("- For Wellfound/Cutshort/YC leads, ingest/backtrace through the existing verified platform lane.");
  lines.push("- Save proven unknown ATS boards as monitored company sources only after direct-source verification passes.");
  lines.push("- Do not connect this report directly to preview or Telegram.");

  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function selectRunQueries() {
  return selectQueries(readQueryList(), DAILY_QUERY_LIMIT, {
    rotate: shouldRotateDefaultQueries(),
  });
}

async function main() {
  if (RECLASSIFY_EXISTING) {
    const existing = readJson(OUTPUT_JSON, {});
    const rawResults = rowsFromExistingReport(existing);
    const report = buildDiscoveryReport({
      provider: PROVIDER,
      queries: Array.isArray(existing.queries) ? existing.queries : [],
      rawResults,
      errors: [],
    });
    report.reclassifiedFromExisting = true;
    writeReport(report);
    console.log("Web discovery reclassified existing report without API calls.");
    console.log(`Raw rows reused: ${rawResults.length}`);
    console.log(`Promote candidates: ${report.summary.promoteCandidates}`);
    console.log(`Report: ${OUTPUT_MD}`);
    return;
  }

  if (PROVIDER !== "tavily") {
    const report = buildDiscoveryReport({
      provider: PROVIDER,
      skipped: true,
      reason: "unsupported_provider",
      queries: [],
      rawResults: [],
      errors: [],
    });
    writeReport(report);
    console.log("Web discovery skipped: unsupported provider");
    console.log(`Report: ${OUTPUT_MD}`);
    return;
  }

  if (!API_KEY) {
    const queries = selectRunQueries();
    const report = buildDiscoveryReport({
      provider: PROVIDER,
      skipped: true,
      reason: "missing_tavily_api_key",
      queries,
      rawResults: [],
      errors: [],
    });
    writeReport(report);
    console.log("Web discovery skipped: missing TAVILY_API_KEY");
    console.log(`Report: ${OUTPUT_MD}`);
    return;
  }

  const queries = selectRunQueries();
  const runGuard = canRunDiscovery(queries.length);
  if (!runGuard.ok) {
    const report = buildDiscoveryReport({
      provider: PROVIDER,
      skipped: true,
      reason: `${runGuard.reason}: requested=${runGuard.requested}, remaining=${runGuard.remaining}, used_today=${runGuard.usage.queriesRun}`,
      queries,
      rawResults: [],
      errors: [],
    });
    writeReport(report);
    console.log("Web discovery skipped: daily query limit would be exceeded");
    console.log(`Used today: ${runGuard.usage.queriesRun}`);
    console.log(`Requested: ${runGuard.requested}`);
    console.log(`Remaining: ${runGuard.remaining}`);
    console.log("Set WEB_DISCOVERY_FORCE=1 only when you intentionally want another paid/credit-consuming run.");
    console.log(`Report: ${OUTPUT_MD}`);
    return;
  }

  const { results, errors } = await collectTavilyResults(queries);
  const report = buildDiscoveryReport({
    provider: PROVIDER,
    queries,
    rawResults: results,
    errors,
  });
  writeReport(report);
  recordUsage(report);

  console.log("Web Discovery Fresh Remote");
  console.log(`Queries run: ${report.summary.queriesRun}`);
  console.log(`Raw results: ${report.summary.rawResults}`);
  console.log(`Unique URLs: ${report.summary.uniqueUrls}`);
  console.log(`Official ATS leads: ${report.summary.officialAtsLeads}`);
  console.log(`Company career leads: ${report.summary.companyCareerLeads}`);
  console.log(`Verified platform leads: ${report.summary.verifiedPlatformLeads}`);
  console.log(`Promote candidates: ${report.summary.promoteCandidates}`);
  console.log(`Report: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main().catch((error) => {
    const report = buildDiscoveryReport({
      provider: PROVIDER,
      skipped: true,
      reason: error?.message || String(error),
      queries: selectRunQueries(),
      rawResults: [],
      errors: [{ query: "main", error: error?.message || String(error) }],
    });
    writeReport(report);
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  DEFAULT_QUERIES,
  buildDefaultQueries,
  buildDiscoveryReport,
  classifySearchResult,
  canRunDiscovery,
  collectTavilyResults,
  dayOfYear,
  getTodayUsage,
  rotateQueries,
  rowsFromExistingReport,
  selectQueries,
  selectRunQueries,
  shouldRotateDefaultQueries,
};
