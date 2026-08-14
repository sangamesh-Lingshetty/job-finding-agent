const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  safeText,
  uniqueTerms,
  getStackTerms,
  getRoleTerms,
  getUserExperienceLevel,
  isIndiaBasedUser,
  getProfileRejectionReason,
  getExperienceFit,
  getEarlyCareerFit,
  hasVerifiedWebRemoteLocationLabel,
  isPreviewFreshnessEligible,
  isVerifiedJuniorBackupFreshnessEligible,
  isStrictIndiaCacheJob,
  normalizeTerm,
  scoreOpportunityForUser,
} = require("./jobEngine");
const { fetchProductCompanyJobs } = require("./sources/productCompanyRadar");

const VERIFIED_JUNIOR_RESEARCH_PATH = path.join(
  process.cwd(),
  "data",
  "verified-junior-backup-research.json",
);

const VERIFIED_WEB_SOURCE_NAMES = new Set([
  "wellfoundverifiedresearch",
  "adzunaverifiedindia",
  "cutshortverifiedindia",
  "himalayasverifiedindia",
  "jobicyverifiedindia",
  "remotiveverifiedindia",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readNumberEnv(name, defaultValue) {
  const parsed = Number(process.env[name] ?? defaultValue);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function readCsvEnv(name, fallback = []) {
  const value = process.env[name];
  if (!value) return fallback;

  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length ? items : fallback;
}

function readBooleanEnv(name, defaultValue = false) {
  const value = process.env[name];
  if (value === undefined || value === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

async function readJsonResponse(response, sourceName) {
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }

  return text ? JSON.parse(text) : null;
}

async function readTextResponse(response, sourceName) {
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }

  return text;
}

async function runSource(name, fetcher) {
  try {
    const jobs = await fetcher();
    return Array.isArray(jobs) ? jobs : [];
  } catch (err) {
    console.error(`${name} preview scan failed:`, err.message);
    return [];
  }
}

function buildIndiaFirstSourceDefinitions(users = []) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const hasAdzunaKeys = Boolean(CONFIG.ADZUNA_APP_ID && CONFIG.ADZUNA_APP_KEY);
  const indiaUser = hasIndiaUsers(users);
  const earlyCareerSoftwareUser = hasEarlyCareerSoftwareUser(users);
  const includeDiscoverySources = readBooleanEnv("INDIA_FIRST_INCLUDE_DISCOVERY_SOURCES", false);
  const sourceHealthRadarLimit = readNumberEnv("SOURCE_HEALTH_RADAR_COMPANY_LIMIT", 30);
  const sourceHealthRadarOffset = readNumberEnv(
    "SOURCE_HEALTH_RADAR_COMPANY_OFFSET",
    (Math.floor(Date.now() / 86400000) * sourceHealthRadarLimit) % 120,
  );
  const sourceHealthRadarConcurrency = readNumberEnv("SOURCE_HEALTH_RADAR_CONCURRENCY", 2);
  const sourceHealthRadarCompanyTimeoutMs = readNumberEnv(
    "SOURCE_HEALTH_RADAR_COMPANY_TIMEOUT_MS",
    15000,
  );

  return [
    {
      name: "ProductCompanyRadar",
      enabled: true,
      disabledReason: "",
      healthTimeoutMs: readNumberEnv("SOURCE_HEALTH_RADAR_TIMEOUT_MS", 120000),
      fetcher: fetchProductCompanyJobs,
      healthFetcher: () =>
        fetchProductCompanyJobs({
          companyOffset: sourceHealthRadarOffset,
          companyLimit: sourceHealthRadarLimit,
          concurrency: sourceHealthRadarConcurrency,
          companyTimeoutMs: sourceHealthRadarCompanyTimeoutMs,
        }),
    },
    {
      name: "RemotiveIndia",
      enabled: includeDiscoverySources,
      disabledReason: includeDiscoverySources ? "" : "discovery_only_opt_in",
      fetcher: () => fetchRemotiveIndia(indiaSearchQueries),
    },
    {
      name: "TheMuseIndia",
      enabled: includeDiscoverySources,
      disabledReason: includeDiscoverySources ? "" : "discovery_only_opt_in",
      healthTimeoutMs: 90000,
      fetcher: () => fetchTheMuseIndia(indiaSearchQueries),
    },
    {
      name: "AdzunaIndia",
      enabled: includeDiscoverySources && hasAdzunaKeys,
      disabledReason: !hasAdzunaKeys
        ? "missing_adzuna_api_keys"
        : includeDiscoverySources
          ? ""
          : "discovery_only_opt_in",
      fetcher: () => fetchAdzunaIndia(indiaSearchQueries),
    },
    {
      name: "AdzunaVerifiedIndia",
      enabled: hasAdzunaKeys && indiaUser,
      disabledReason: !hasAdzunaKeys
        ? "missing_adzuna_api_keys"
        : indiaUser
          ? ""
          : "no_india_user",
      fetcher: () => fetchAdzunaVerifiedIndia(indiaSearchQueries, users),
    },
    {
      name: "WellfoundVerifiedResearch",
      enabled: indiaUser && earlyCareerSoftwareUser,
      disabledReason: !indiaUser
        ? "no_india_user"
        : earlyCareerSoftwareUser
          ? ""
          : "requires_early_career_software_user",
      fetcher: () => fetchVerifiedJuniorResearchJobs(users),
    },
    {
      name: "HimalayasVerifiedIndia",
      enabled: indiaUser && earlyCareerSoftwareUser,
      disabledReason: !indiaUser
        ? "no_india_user"
        : earlyCareerSoftwareUser
          ? ""
          : "requires_early_career_software_user",
      fetcher: () => fetchHimalayasVerifiedIndia(indiaSearchQueries, users),
    },
    {
      name: "JobicyVerifiedIndia",
      enabled: indiaUser && earlyCareerSoftwareUser,
      disabledReason: !indiaUser
        ? "no_india_user"
        : earlyCareerSoftwareUser
          ? ""
          : "requires_early_career_software_user",
      fetcher: () => fetchJobicyVerifiedIndia(indiaSearchQueries, users),
    },
    {
      name: "RemotiveVerifiedIndia",
      enabled: indiaUser && earlyCareerSoftwareUser,
      disabledReason: !indiaUser
        ? "no_india_user"
        : earlyCareerSoftwareUser
          ? ""
          : "requires_early_career_software_user",
      fetcher: () => fetchRemotiveVerifiedIndia(indiaSearchQueries, users),
    },
    {
      name: "CutshortVerifiedIndia",
      enabled: indiaUser && earlyCareerSoftwareUser,
      disabledReason: !indiaUser
        ? "no_india_user"
        : earlyCareerSoftwareUser
          ? ""
          : "requires_early_career_software_user",
      fetcher: () => fetchCutshortVerifiedIndia(users),
      diagnosticsFetcher: () => inspectCutshortVerifiedIndia(users),
    },
  ];
}

async function runSourceWithHealth(source, options = {}) {
  const startedAt = new Date();
  const timeoutMs = Number(
    source.healthTimeoutMs ||
      options.timeoutMs ||
      process.env.SOURCE_HEALTH_TIMEOUT_MS ||
      45000,
  );

  if (!source.enabled) {
    return {
      name: source.name,
      enabled: false,
      disabledReason: source.disabledReason || "disabled",
      startedAt: startedAt.toISOString(),
      finishedAt: startedAt.toISOString(),
      durationMs: 0,
      timedOut: false,
      error: "",
      jobs: [],
      diagnostics: null,
    };
  }

  let timeoutId;
  try {
    const jobs = await Promise.race([
      (source.healthFetcher || source.fetcher)(),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          const error = new Error(`timed out after ${timeoutMs}ms`);
          error.code = "SOURCE_TIMEOUT";
          reject(error);
        }, timeoutMs);
      }),
    ]);
    const diagnostics = source.diagnosticsFetcher
      ? await source.diagnosticsFetcher().catch((error) => ({ error: error.message }))
      : null;
    const finishedAt = new Date();

    return {
      name: source.name,
      enabled: true,
      disabledReason: "",
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      timedOut: false,
      error: "",
      jobs: Array.isArray(jobs) ? jobs : [],
      diagnostics,
    };
  } catch (error) {
    const finishedAt = new Date();
    return {
      name: source.name,
      enabled: true,
      disabledReason: "",
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      timedOut: error.code === "SOURCE_TIMEOUT",
      error: error.message,
      jobs: [],
      diagnostics: null,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseRemoteOkDate(value) {
  if (!value) return "";

  try {
    const date =
      typeof value === "number" || /^\d+$/.test(String(value))
        ? new Date(Number(value) * 1000)
        : new Date(value);

    if (Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  } catch (_) {
    return "";
  }
}

function parseBoardPostedDate(value) {
  if (!value) return "";

  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 10);

  return safeText(value, 40).slice(0, 10);
}

function normalizeRemoteBoardLocation(value = "") {
  const location = safeText(value || "Remote", 160);
  const normalized = normalizeTerm(location);

  if (/\bindia\b/.test(normalized)) return "Remote India";
  if (/\b(worldwide|anywhere|global|work from anywhere)\b/.test(normalized)) {
    return "Worldwide Remote";
  }
  if (/\bremote\b/.test(normalized)) return location;

  return `Remote ${location}`;
}

function formatCompanySlug(slug = "") {
  return String(slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getSearchQueries(users = []) {
  const baseQueries = [
    "software engineer",
    "backend",
    "frontend",
    "full stack",
    "ai engineer",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
  ];
  const userTerms = users
    .flatMap((user) => [...getStackTerms(user), ...getRoleTerms(user.job_role)])
    .slice(0, 40);
  const queries = uniqueTerms([...baseQueries, ...userTerms])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 14);

  return queries.length ? queries : baseQueries;
}

const JUNIOR_INDIA_SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "backend",
  "junior software engineer",
  "full stack",
  "software engineer i",
  "software development engineer i",
  "sde 1",
  "sde-1",
  "frontend",
  "new grad software engineer",
  "early career software engineer",
  "graduate engineer trainee",
  "trainee software engineer",
  "entry level software engineer",
  "product engineer",
  "founding engineer",
  "1-3 years software engineer",
  "implementation engineer",
  "qa engineer",
  "sales development representative",
  "business development representative",
  "growth associate",
  "marketing associate",
];

const VERIFIED_JUNIOR_BACKUP_SEARCH_QUERIES = [
  "associate software engineer",
  "software engineer i",
  "software development engineer i",
  "sde 1",
  "sde-1",
  "junior software engineer",
  "junior backend engineer",
  "junior frontend engineer",
  "junior full stack engineer",
  "graduate software engineer",
  "software graduate engineer trainee",
  "new grad software engineer",
  "entry level software engineer",
  "software engineering intern",
  "software developer intern",
  "product software engineer i",
];

const CUTSHORT_VERIFIED_INDIA_URLS = [
  "https://cutshort.io/jobs/remote-jobs",
  "https://cutshort.io/jobs/software-developer-jobs",
  "https://cutshort.io/jobs/software-engineer-jobs",
  "https://cutshort.io/jobs/backend-developer-jobs",
  "https://cutshort.io/jobs/fullstack-developer-jobs",
  "https://cutshort.io/jobs/frontend-developer-jobs",
];

const VERIFIED_JUNIOR_TITLE_PATTERNS = [
  /\bassociate\s+(?:product\s+)?software\s+engineer\b/i,
  /\bsoftware\s+(?:development\s+)?engineer\s*(?:i|1)\b/i,
  /\bsde\s*-?\s*(?:i|1)\b/i,
  /\bsde\s+intern(?:ship)?\b/i,
  /\bjunior\s+(?:software|backend|frontend|front\s*end|full\s*stack|fullstack)\s+(?:engineer|developer)\b/i,
  /\bgraduate\s+(?:software\s+)?engineer\b/i,
  /\b(?:software\s+)?graduate\s+software\s+engineer\b/i,
  /\bgraduate\s+engineer\s+trainee\b.*\bsoftware\b/i,
  /\bsoftware\b.*\bgraduate\s+engineer\s+trainee\b/i,
  /\bsoftware\s+graduate\s+engineer\s+trainee\b/i,
  /\bnew\s*grad(?:uate)?\s+software\s+engineer\b/i,
  /\bentry\s*level\s+software\s+engineer\b/i,
  /\bsoftware\s+engineering\s+intern(?:ship)?\b/i,
  /\bsoftware\s+engineer\s+intern(?:ship)?\b/i,
  /\b(?:backend|frontend|front\s*end|full\s*stack|fullstack|mobile|product)\s+engineer\s+intern(?:ship)?\b/i,
  /\bsoftware\s+developer\s+intern(?:ship)?\b/i,
  /\bproduct\s+software\s+engineer\s*(?:i|1)\b/i,
  /\bengineer\s*(?:i|1)\b.*\bsoftware\b/i,
];

const VERIFIED_JUNIOR_REJECT_TITLE_PATTERNS = [
  /\bsenior\b/i,
  /\bsr\.?\b/i,
  /\bstaff\b/i,
  /\bprincipal\b/i,
  /\blead\b/i,
  /\bmanager\b/i,
  /\barchitect\b/i,
  /\bintermediate\b/i,
  /\bmid\s*-?\s*level\b/i,
  /\bmidlevel\b/i,
  /\bcustomer\s+engineering\b/i,
  /\bpre\s*-?\s*sales\b/i,
  /\bpost\s*-?\s*sales\b/i,
  /\bsales\s+engineer\b/i,
  /\bsolutions?\s+(?:engineer|consultant)\b/i,
  /\bqa\b/i,
  /\bsdet\b/i,
  /\bquality\s+assurance\b/i,
  /\bautomation\s+testing\b/i,
  /\btest\s+automation\b/i,
  /\bpurchase\b/i,
  /\bprocurement\b/i,
  /\bsupply\s+chain\b/i,
  /\bmanufacturing\b/i,
  /\bmechanical\b/i,
  /\belectrical\b/i,
];

const CUTSHORT_ALLOWED_COMPANY_TYPES = new Set(["product", "products services"]);
const CUTSHORT_SERVICE_PRODUCT_SIGNAL_PATTERNS = [
  /\bproduct\b/i,
  /\bsaas\b/i,
  /\bplatform\b/i,
  /\bdeveloper\s+tools?\b/i,
  /\bfintech\b/i,
  /\bhealth\s*tech\b/i,
  /\bai\b/i,
  /\bmachine\s+learning\b/i,
  /\bengineering\s+team\b/i,
  /\btechnology\s*-?\s*first\b/i,
  /\bstartup\b/i,
];

const CUTSHORT_REJECT_COMPANY_PATTERNS = [
  /\bagency\b/i,
  /\bstaffing\b/i,
  /\brecruit(?:er|ment|ing)?\b/i,
  /\bconsult(?:ant|ing|ancy)?\b/i,
  /\bhiring\s+for\s+client\b/i,
  /\bcareers?\b/i,
  /\bjobdost\b/i,
  /\bqrata\b/i,
  /\btalentlo\b/i,
  /\brecro\b/i,
  /\bhashone\b/i,
  /\bhaparz\b/i,
  /\bhr\s*footprints\b/i,
  /\bpeak\s+hire\b/i,
  /\brecruit\s+square\b/i,
  /\bcutshort\s+lightning\b/i,
  /\bjobgether\b/i,
];

const CUTSHORT_SOFTWARE_TITLE_PATTERN =
  /\b(?:software|sde|backend|front\s*end|frontend|full\s*stack|fullstack|developer|engineer)\b/i;

function hasCleanVerifiedBackupCompanyName(company = "") {
  const value = safeText(company, 180);
  if (!value) return false;
  if (/(?:https?:?|www|\.com|\.in|\.io|\.ai|\.co)/i.test(value)) return false;
  if (/^[a-z0-9]{18,}$/i.test(value) && !/\s/.test(value)) return false;
  if (CUTSHORT_REJECT_COMPANY_PATTERNS.some((pattern) => pattern.test(value))) return false;
  return true;
}

function normalizeRemotiveJob(j = {}, source = "Remotive") {
  return {
    id: `${source.toLowerCase()}-${safeText(j.id || j.url || j.title, 180)}`,
    title: safeText(j.title),
    company: safeText(j.company_name),
    location: normalizeRemoteBoardLocation(j.candidate_required_location || "Worldwide"),
    salary: safeText(j.salary),
    url: j.url,
    source,
    description: safeText(
      [
        stripHtmlToText(j.description || ""),
        j.category ? `Category: ${j.category}` : "",
        j.job_type ? `Job type: ${j.job_type}` : "",
        j.candidate_required_location
          ? `Remote location: ${j.candidate_required_location}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
      900,
    ),
    posted: parseBoardPostedDate(j.publication_date),
    source_category: safeText(j.category),
    source_job_type: safeText(j.job_type),
  };
}

function parseRemotiveJobsFromApi(data, source = "Remotive") {
  return (data?.jobs || [])
    .map((job) => normalizeRemotiveJob(job, source))
    .filter((job) => job.id && job.title && job.url);
}

function hasEarlyCareerSoftwareUser(users = []) {
  const softwareFamilyRoles = new Set([
    "software engineer",
    "backend engineer",
    "frontend engineer",
    "full stack engineer",
    "fresher / associate engineer",
  ]);

  return users.some(
    (user) =>
      softwareFamilyRoles.has(normalizeTerm(user.job_role || "")) &&
      ["0_4", "2_4"].includes(getUserExperienceLevel(user)),
  );
}

function getEarlyCareerSoftwareRolePriorityQueries(users = []) {
  const queries = [];

  for (const user of users) {
    if (!hasEarlyCareerSoftwareUser([user])) continue;

    const role = normalizeTerm(user.job_role || "");
    const terms = uniqueTerms([
      role,
      ...getRoleTerms(user.job_role),
      ...getStackTerms(user),
    ]).join(" ");
    const isBroadSoftwareRole =
      role === "software engineer" || role === "remote india engineering";

    if (
      role === "full stack engineer" ||
      (isBroadSoftwareRole && /\bfull\s*stack\b|\bfullstack\b/.test(terms))
    ) {
      queries.push(
        "junior full stack engineer",
        "full stack engineer",
        "full stack developer",
        "fullstack engineer",
        "sde 1 full stack",
        "software engineer full stack",
      );
    }

    if (
      role === "backend engineer" ||
      (isBroadSoftwareRole && /\bbackend\b|\bapi\b|\bnode\b|\bjava\b|\bpython\b/.test(terms))
    ) {
      queries.push(
        "junior backend engineer",
        "backend engineer",
        "backend developer",
        "sde 1 backend",
        "software engineer backend",
        "api engineer",
      );
    }

    if (
      role === "frontend engineer" ||
      (isBroadSoftwareRole && /\bfrontend\b|\bfront\s*end\b|\breact\b|\bnext\.?js\b/.test(terms))
    ) {
      queries.push(
        "junior frontend engineer",
        "frontend engineer",
        "frontend developer",
        "sde 1 frontend",
        "software engineer frontend",
        "react developer",
      );
    }

    if (isBroadSoftwareRole) {
      queries.push(
        "software engineer i",
        "associate software engineer",
        "software development engineer i",
        "sde 1",
        "junior software engineer",
      );
    }

    if (role === "fresher / associate engineer") {
      queries.push(
        "associate software engineer",
        "software engineering intern",
        "software developer intern",
        "new grad software engineer",
        "graduate software engineer",
      );
    }
  }

  return uniqueTerms(queries).filter(Boolean);
}

function buildVerifiedJuniorBackupQueries(queries = [], users = []) {
  if (!hasEarlyCareerSoftwareUser(users)) {
    return uniqueTerms(queries).filter(Boolean);
  }

  const rolePriorityQueries = getEarlyCareerSoftwareRolePriorityQueries(users);

  return uniqueTerms([
    ...rolePriorityQueries,
    ...VERIFIED_JUNIOR_BACKUP_SEARCH_QUERIES,
    ...queries.filter((query) =>
      /associate|software engineer i|sde\s*-?1|junior|graduate|new grad|entry level|intern/i.test(query),
    ),
  ]);
}

function hasExperiencedUser(users = []) {
  return users.some((user) =>
    ["4_plus", "senior_manager"].includes(getUserExperienceLevel(user)),
  );
}

function getHimalayasVerifiedSeniorities(users = []) {
  const configured = readCsvEnv("HIMALAYAS_VERIFIED_SENIORITIES", []);
  if (configured.length) return configured;
  if (hasExperiencedUser(users)) return ["Mid-level", "Senior"];
  return ["Entry-level"];
}

function hasVerifiedJuniorBackupTitle(job = {}) {
  const title = safeText(job.title, 240);
  if (!title) return false;
  if (VERIFIED_JUNIOR_REJECT_TITLE_PATTERNS.some((pattern) => pattern.test(title))) {
    return false;
  }
  return VERIFIED_JUNIOR_TITLE_PATTERNS.some((pattern) => pattern.test(title));
}

function readVerifiedJuniorResearchJobs() {
  if (!fs.existsSync(VERIFIED_JUNIOR_RESEARCH_PATH)) return [];

  try {
    const rows = JSON.parse(fs.readFileSync(VERIFIED_JUNIOR_RESEARCH_PATH, "utf8"));
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.error("Verified junior research file failed:", err.message);
    return [];
  }
}

function normalizeVerifiedJuniorResearchJob(raw = {}) {
  return {
    id: safeText(raw.id || raw.url || raw.title, 180),
    title: safeText(raw.title, 240),
    company: safeText(raw.company, 160),
    location: safeText(raw.location || "India", 160),
    salary: safeText(raw.salary || "", 160),
    url: safeText(raw.url || "", 500),
    source: safeText(raw.source || "WellfoundVerifiedResearch", 80),
    description: safeText(raw.description || "", 1200),
    posted: safeText(raw.posted || "", 80),
    first_seen: safeText(raw.first_seen || raw.posted || "", 80),
    last_seen: safeText(raw.last_seen || new Date().toISOString(), 80),
  };
}

function isVerifiedWebSourceJobName(source = "") {
  return VERIFIED_WEB_SOURCE_NAMES.has(normalizeTerm(source));
}

function stripHtmlToText(value = "") {
  return safeText(
    decodeXmlEntities(
      String(value || "")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " "),
    ),
    1200,
  );
}

function extractCutshortNextData(html = "") {
  const marker = '<script id="__NEXT_DATA__" type="application/json">';
  const start = String(html).indexOf(marker);
  if (start < 0) return null;

  const contentStart = start + marker.length;
  const end = String(html).indexOf("</script>", contentStart);
  if (end < 0) return null;

  try {
    return JSON.parse(String(html).slice(contentStart, end));
  } catch (_) {
    return null;
  }
}

function getCutshortObjectIdDate(id = "") {
  const value = String(id || "");
  if (!/^[a-f0-9]{8}/i.test(value)) return "";

  const seconds = Number.parseInt(value.slice(0, 8), 16);
  if (!Number.isFinite(seconds) || seconds <= 0) return "";

  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "";

  return date.toISOString().slice(0, 10);
}

function getCutshortCompanyType(raw = {}) {
  return normalizeTerm(raw.companyDetails?.type || "");
}

function getCutshortCompanyName(raw = {}) {
  return safeText(
    raw.companyDetails?.name ||
      raw.companyId?.name ||
      raw.company?.name ||
      raw.companyName ||
      "",
    160,
  );
}

function getCutshortCompanyText(raw = {}) {
  return [
    getCutshortCompanyName(raw),
    raw.companyDetails?.type,
    raw.companyDetails?.description,
    raw.companyDetails?.sanitizedDescription,
    raw.headline,
  ]
    .map((value) => safeText(value, 300))
    .filter(Boolean)
    .join(" ");
}

function isCutshortAllowedCompanyType(raw = {}) {
  const companyType = getCutshortCompanyType(raw);
  const companyText = getCutshortCompanyText(raw);

  if (CUTSHORT_ALLOWED_COMPANY_TYPES.has(companyType)) return true;
  if (companyType !== "services") return false;

  return CUTSHORT_SERVICE_PRODUCT_SIGNAL_PATTERNS.some((pattern) => pattern.test(companyText));
}

function isCutshortVerifiedJuniorTitle(raw = {}) {
  const minYears = Number(raw.expRange?.min ?? 99);
  const maxYears = Number(raw.expRange?.max ?? raw.expRange?.maxInternal ?? 99);
  const title = safeText(raw.headline, 240);
  if (!title || VERIFIED_JUNIOR_REJECT_TITLE_PATTERNS.some((pattern) => pattern.test(title))) {
    return false;
  }

  if (hasVerifiedJuniorBackupTitle({ title })) return true;

  return (
    CUTSHORT_SOFTWARE_TITLE_PATTERN.test(title) &&
    Number.isFinite(minYears) &&
    Number.isFinite(maxYears) &&
    minYears <= 3 &&
    maxYears <= 4
  );
}

function isCutshortVerifiedJuniorIndiaJob(raw = {}) {
  const companyText = getCutshortCompanyText(raw);
  const title = safeText(raw.headline, 240);

  if (!raw?._id || !title || !raw.publicUrl) return false;
  if (raw.hiringForClient) return false;
  if (!isCutshortAllowedCompanyType(raw)) return false;
  if (CUTSHORT_REJECT_COMPANY_PATTERNS.some((pattern) => pattern.test(companyText))) return false;
  if (raw.remoteType !== "remote_only") return false;
  if (!isCutshortVerifiedJuniorTitle(raw)) return false;

  return true;
}

function formatCutshortSalary(raw = {}) {
  if (raw.salaryRangeText) return safeText(raw.salaryRangeText, 120);

  const range = raw.salaryRange || {};
  if (!range.minVanity && !range.maxVanity) return "";

  const currency = range.currency === "INR" ? "₹" : safeText(range.currency || "");
  const min = range.minVanity ? `${currency}${range.minVanity}` : "";
  const max = range.maxVanity ? `${currency}${range.maxVanity}` : "";
  return [min, max].filter(Boolean).join(" - ");
}

function normalizeCutshortJob(raw = {}, pageUrl = "") {
  const descriptionText = stripHtmlToText(raw.sanitizedComment || "");
  const skills = Array.isArray(raw.allSkills) ? raw.allSkills.filter(Boolean).join(", ") : "";
  const expRange = raw.expRange || {};
  const expText =
    Number.isFinite(Number(expRange.min)) && Number.isFinite(Number(expRange.max))
      ? `${expRange.min}-${expRange.max} years`
      : "";
  const location =
    raw.remoteType === "remote_only"
      ? "Remote India"
      : safeText(raw.locationsText || raw.locations?.join(", ") || "India");

  return {
    id: `cutshort-verified-in-${raw._id}`,
    title: safeText(raw.headline, 240),
    company: getCutshortCompanyName(raw),
    location,
    salary: formatCutshortSalary(raw),
    url: raw.publicUrl,
    source: "CutshortVerifiedIndia",
    description: safeText(
      [
        descriptionText,
        skills ? `Skills: ${skills}` : "",
        expText ? `Experience: ${expText}` : "",
        raw.companyDetails?.type ? `Company type: ${raw.companyDetails.type}` : "",
        pageUrl ? `Research source: ${pageUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      1200,
    ),
    posted: getCutshortObjectIdDate(raw._id),
  };
}

function extractCutshortJobRowsFromHtml(html = "") {
  const nextData = extractCutshortNextData(html);
  const pageProps = nextData?.props?.pageProps || {};
  const jobSets = [
    pageProps.pageData?.jobs,
    ...(Array.isArray(pageProps.dehydratedState?.queries)
      ? pageProps.dehydratedState.queries.map(
          (query) => query?.state?.data?.data?.pageData?.jobs,
        )
      : []),
  ];
  const seenIds = new Set();
  const jobs = [];

  for (const jobSet of jobSets) {
    if (!Array.isArray(jobSet)) continue;

    for (const job of jobSet) {
      if (!job?._id || seenIds.has(job._id)) continue;
      seenIds.add(job._id);
      jobs.push(job);
    }
  }

  return jobs;
}

function getCutshortRawRejectReason(raw = {}) {
  const companyText = getCutshortCompanyText(raw);

  if (!raw?._id || !raw.publicUrl || !safeText(raw.headline, 240)) {
    return "missing_required_fields";
  }
  if (!hasCleanVerifiedBackupCompanyName(getCutshortCompanyName(raw))) {
    return "company_name";
  }
  if (raw.hiringForClient) return "hiring_for_client";
  if (CUTSHORT_REJECT_COMPANY_PATTERNS.some((pattern) => pattern.test(companyText))) {
    return "company_pattern";
  }
  if (raw.remoteType !== "remote_only") return "not_remote_only";
  if (!isCutshortVerifiedJuniorTitle(raw)) return "title_or_experience";
  if (!isCutshortAllowedCompanyType(raw)) return "company_type";

  return "";
}

function parseCutshortVerifiedIndiaJobsFromHtml(html = "", pageUrl = "") {
  const jobs = extractCutshortJobRowsFromHtml(html);

  return jobs
    .filter(isCutshortVerifiedJuniorIndiaJob)
    .map((job) => normalizeCutshortJob(job, pageUrl));
}

function getCutshortVerifiedIndiaCandidateRejectReason(job = {}, users = []) {
  if (!job.id || !job.url || !job.title || !job.company) return "missing_required_fields";
  if (!hasCleanVerifiedBackupCompanyName(job.company)) return "company_name";
  if (!isVerifiedJuniorBackupFreshnessEligible(job)) return "freshness";
  if (!isStrictIndiaCacheJob(job)) return "location";
  if (getBestVerifiedIndiaProfileFit(job, users) < 80) return "low_score";
  return "";
}

async function inspectCutshortVerifiedIndia(users = []) {
  const candidates = [];
  const rejected = [];
  const errors = [];

  if (!hasIndiaUsers(users) || !hasEarlyCareerSoftwareUser(users)) {
    return {
      candidates,
      rejected,
      errors,
      disabledReason: "requires_india_early_career_software_user",
    };
  }

  const retryAttempts = readNumberEnv("VERIFIED_GROWTH_BOARD_RETRIES", 0);

  for (const url of CUTSHORT_VERIFIED_INDIA_URLS) {
    try {
      const res = await fetchWithRetry(
        url,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml",
          },
        },
        retryAttempts,
      );
      const html = await readTextResponse(res, `Cutshort Verified India diagnostics ${url}`);
      const rawJobs = extractCutshortJobRowsFromHtml(html);
      const parsedJobs = parseCutshortVerifiedIndiaJobsFromHtml(html, url);

      for (const rawJob of rawJobs) {
        const rawRejectReason = getCutshortRawRejectReason(rawJob);
        if (!rawRejectReason) continue;

        rejected.push({
          id: rawJob._id ? `cutshort-raw-${rawJob._id}` : "",
          title: safeText(rawJob.headline, 240),
          company: getCutshortCompanyName(rawJob),
          location:
            rawJob.remoteType === "remote_only"
              ? "Remote India"
              : safeText(rawJob.locationsText || "India"),
          posted: getCutshortObjectIdDate(rawJob._id),
          url: safeText(rawJob.publicUrl, 500),
          pageUrl: url,
          rejectReason: `raw_${rawRejectReason}`,
        });
      }

      for (const job of parsedJobs) {
        const rejectReason = getCutshortVerifiedIndiaCandidateRejectReason(job, users);
        const item = {
          id: job.id,
          title: job.title,
          company: job.company,
          location: job.location,
          posted: job.posted,
          url: job.url,
          pageUrl: url,
          rejectReason,
        };

        if (rejectReason) {
          rejected.push(item);
        } else {
          candidates.push(item);
        }
      }

      await sleep(250);
    } catch (error) {
      errors.push({
        url,
        error: error.message,
      });
    }
  }

  return {
    candidates,
    rejected,
    errors,
  };
}

function getIndiaSearchQueries(users = []) {
  const roleTerms = users.flatMap((user) => getRoleTerms(user.job_role));
  const stackTerms = users.flatMap((user) => getStackTerms(user));
  const rolePriorityQueries = getEarlyCareerSoftwareRolePriorityQueries(users);
  const queries = uniqueTerms([
    ...rolePriorityQueries,
    ...JUNIOR_INDIA_SEARCH_QUERIES,
    ...roleTerms,
    ...stackTerms,
    "software engineer",
    "remote india",
    "full stack",
    "backend",
    "frontend",
    "ai engineer",
    "machine learning",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
    "node",
    "react",
    "typescript",
  ])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 22);

  return queries.length
    ? queries
    : ["software engineer", "sales", "marketing", "ai engineer"];
}

function hasIndiaUsers(users = []) {
  return users.some((user) => isIndiaBasedUser(user));
}

async function fetchRemotive() {
  const jobs = [];
  const categories = ["software-dev", "sales", "marketing"];

  for (const category of categories) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}`,
      );
      const data = await readJsonResponse(res, `Remotive ${category}`);

      jobs.push(...parseRemotiveJobsFromApi(data, "Remotive"));
    } catch (err) {
      console.error(`Remotive ${category} failed:`, err.message);
    }

    await sleep(300);
  }

  return jobs;
}

async function fetchRemotiveIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(
          `${query} india`,
        )}`,
      );
      const data = await readJsonResponse(res, `Remotive India ${query}`);

      for (const job of parseRemotiveJobsFromApi(data, "RemotiveIndia")) {
        if (!job.id || seenIds.has(job.id)) continue;
        seenIds.add(job.id);
        jobs.push(job);
      }

      await sleep(400);
    } catch (err) {
      console.error(`Remotive India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchRemotiveVerifiedIndia(queries, users = []) {
  const jobs = [];
  const seenIds = new Set();
  const selectedQueries = buildVerifiedJuniorBackupQueries(queries, users);
  const queryLimit = readNumberEnv("REMOTIVE_VERIFIED_QUERY_LIMIT", 3);

  if (!hasIndiaUsers(users)) {
    return jobs;
  }

  for (const query of selectedQueries.slice(0, queryLimit)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?limit=50&search=${encodeURIComponent(
          `${query} india`,
        )}`,
      );
      const data = await readJsonResponse(res, `Remotive Verified India ${query}`);

      for (const job of parseRemotiveJobsFromApi(data, "RemotiveVerifiedIndia")) {
        if (!job.id || seenIds.has(job.id)) continue;
        if (!isStrictVerifiedBoardBackupJob(job, users)) continue;

        seenIds.add(job.id);
        jobs.push(job);
      }

      await sleep(600);
    } catch (err) {
      console.error(`Remotive Verified India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");
    const data = await readJsonResponse(res, "RemoteOK");

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];
      if (j.salary_min) salary.push(`$${j.salary_min}`);
      if (j.salary_max) salary.push(`$${j.salary_max}`);

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted: parseRemoteOkDate(j.date),
      });
    }
  } catch (err) {
    console.error("RemoteOK failed:", err.message);
  }

  return jobs;
}

async function fetchArbeitnow() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://www.arbeitnow.com/api/job-board-api",
    );
    const data = await readJsonResponse(res, "Arbeitnow");

    for (const j of data.data || []) {
      jobs.push({
        id: `arbeit-${j.slug}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.location || "Remote"),
        salary: "",
        url: j.url,
        source: "Arbeitnow",
        description: safeText(j.description, 500),
        posted: j.created_at
          ? new Date(j.created_at * 1000).toISOString().slice(0, 10)
          : "",
      });
    }
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

const HIMALAYAS_SEARCH_ENDPOINT = "https://himalayas.app/jobs/api/search";
const HIMALAYAS_REMOTE_BACKUP_SENIORITIES = ["Entry-level", "Mid-level"];
const HIMALAYAS_REMOTE_BACKUP_MODES = [
  { label: "India", country: "IN" },
  { label: "Worldwide", worldwide: "true" },
];

function getHimalayasJobId(job) {
  return safeText(
    job.guid ||
      job.id ||
      job.slug ||
      `${job.companySlug || job.companyName || "company"}-${job.title || "job"}-${
        job.pubDate || job.publicationDate || ""
      }`,
  );
}

function getHimalayasLocationRestrictions(job = {}) {
  if (!Array.isArray(job.locationRestrictions)) return [];

  return job.locationRestrictions
    .map((location) => {
      if (typeof location === "string") return location;
      if (!location || typeof location !== "object") return "";
      return location.name || location.alpha2 || location.slug || "";
    })
    .map((location) => safeText(location))
    .filter(Boolean);
}

function isHimalayasWorldwideJob(job = {}) {
  return Array.isArray(job.locationRestrictions) && job.locationRestrictions.length === 0;
}

function getHimalayasPostedDate(job = {}) {
  const value = job.pubDate || job.publicationDate || job.datePosted || "";
  if (!value) return "";

  const date =
    typeof value === "number" || /^\d+$/.test(String(value))
      ? new Date(Number(value))
      : new Date(value);

  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function getHimalayasApplyUrl(job = {}) {
  if (job.applicationLink) return job.applicationLink;
  if (job.url) return job.url;
  if (job.slug) return `https://himalayas.app/jobs/${job.slug}`;
  return "";
}

function isHimalayasIndiaEligible(job = {}) {
  if (isHimalayasWorldwideJob(job)) return true;

  const structuredIndiaRestriction = Array.isArray(job.locationRestrictions)
    ? job.locationRestrictions.some((location) => {
        if (typeof location === "string") return normalizeTerm(location) === "india";
        if (!location || typeof location !== "object") return false;
        return (
          normalizeTerm(location.alpha2) === "in" ||
          normalizeTerm(location.name) === "india" ||
          normalizeTerm(location.slug) === "india"
        );
      })
    : false;
  if (structuredIndiaRestriction) return true;

  const restrictions = getHimalayasLocationRestrictions(job).join(" ");
  const text = `${restrictions} ${job.title || ""} ${job.description || ""}`.toLowerCase();

  return /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram)\b/.test(
    text,
  );
}

function isHimalayasFullTimeJob(job = {}) {
  return normalizeTerm(job.employmentType || job.type || "") === "full time";
}

function isHimalayasAllowedSeniority(
  job = {},
  allowedSeniorities = HIMALAYAS_REMOTE_BACKUP_SENIORITIES,
) {
  const seniority = Array.isArray(job.seniority) ? job.seniority : [];
  if (!seniority.length) return false;

  const normalized = seniority.map((level) => normalizeTerm(level));
  const allowed = allowedSeniorities.map((level) => normalizeTerm(level));
  const hasAllowedLevel = normalized.some((level) => allowed.includes(level));
  const seniorAllowed = allowed.some((level) =>
    ["senior", "lead", "staff", "principal"].includes(level),
  );
  const blockedLevels = seniorAllowed
    ? ["manager", "director", "executive"]
    : ["senior", "lead", "staff", "principal", "manager", "director", "executive"];
  const hasBlockedLevel = normalized.some((level) =>
    blockedLevels.includes(level),
  );

  return hasAllowedLevel && !hasBlockedLevel;
}

function hasHimalayasEngineeringSignal(job = {}) {
  const text = `${job.title || ""} ${(job.categories || []).join(" ")} ${(
    job.parentCategories || []
  ).join(" ")}`.toLowerCase();

  return /\b(engineering|software|developer|frontend|front end|backend|back end|full stack|fullstack|react|node|python|java|typescript|javascript|data engineer|devops|sre|platform)\b/.test(
    text,
  );
}

function normalizeHimalayasJob(job, source = "HimalayasIndia") {
  const id = getHimalayasJobId(job);
  const locations = getHimalayasLocationRestrictions(job);
  const salary =
    job.minSalary && job.maxSalary
      ? `${job.currency || "$"} ${job.minSalary} - ${job.maxSalary}`
      : "";
  const location = normalizeRemoteBoardLocation(locations.join(", ") || "Worldwide");

  return {
    id: `${source.toLowerCase()}-${id}`,
    title: safeText(job.title),
    company: safeText(job.companyName),
    location,
    salary,
    url: getHimalayasApplyUrl(job),
    source,
    description: safeText(`${job.excerpt || ""}\n${job.description || ""}`, 900),
    posted: getHimalayasPostedDate(job),
    source_seniority: Array.isArray(job.seniority) ? job.seniority.join(", ") : "",
    source_employment_type: safeText(job.employmentType),
  };
}

function parseHimalayasJobsFromApi(data, source = "HimalayasIndia", options = {}) {
  const jobs = [];
  const allowedSeniorities =
    Array.isArray(options.allowedSeniorities) && options.allowedSeniorities.length
      ? options.allowedSeniorities
      : HIMALAYAS_REMOTE_BACKUP_SENIORITIES;

  for (const job of data?.jobs || []) {
    const id = getHimalayasJobId(job);
    if (!id) continue;
    if (!isHimalayasIndiaEligible(job)) continue;
    if (!isHimalayasFullTimeJob(job)) continue;
    if (!isHimalayasAllowedSeniority(job, allowedSeniorities)) continue;
    if (!hasHimalayasEngineeringSignal(job)) continue;

    jobs.push(normalizeHimalayasJob(job, source));
  }

  return jobs;
}

function buildHimalayasSearchUrl(query, options = {}) {
  const params = new URLSearchParams({
    q: query,
    sort: "recent",
    employment_type: "Full Time",
    page: String(options.page || 1),
  });

  if (options.country) params.set("country", options.country);
  if (options.worldwide) params.set("worldwide", options.worldwide);
  if (options.seniority) params.set("seniority", options.seniority);

  return `${HIMALAYAS_SEARCH_ENDPOINT}?${params.toString()}`;
}

async function fetchHimalayas(queries) {
  const jobs = [];

  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        buildHimalayasSearchUrl(query, { page: 1 }),
      );
      const data = await readJsonResponse(res, `Himalayas ${query}`);

      jobs.push(...parseHimalayasJobsFromApi(data, "Himalayas"));
    } catch (err) {
      console.error(`Himalayas ${query} failed:`, err.message);
    }
  }

  return jobs;
}

function hasHimalayasIndiaSignal(job) {
  return isHimalayasIndiaEligible(job);
}

async function fetchHimalayasIndia(queries, options = {}) {
  const jobs = [];
  const seenIds = new Set();
  const queryLimit = Number(options.queryLimit || process.env.HIMALAYAS_QUERY_LIMIT || 5);
  const pageLimit = Number(options.pageLimit || process.env.HIMALAYAS_PAGE_LIMIT || 1);
  const source = options.source || "HimalayasIndia";
  const seniorities =
    Array.isArray(options.seniorities) && options.seniorities.length
      ? options.seniorities
      : HIMALAYAS_REMOTE_BACKUP_SENIORITIES;
  const requestDelayMs = Number(options.requestDelayMs || process.env.HIMALAYAS_REQUEST_DELAY_MS || 450);

  for (const query of queries.slice(0, queryLimit)) {
    for (const mode of HIMALAYAS_REMOTE_BACKUP_MODES) {
      for (const seniority of seniorities) {
        for (let page = 1; page <= pageLimit; page += 1) {
          try {
            const res = await fetchWithTimeout(
              buildHimalayasSearchUrl(query, {
                ...mode,
                seniority,
                page,
              }),
            );
            const data = await readJsonResponse(
              res,
              `Himalayas India ${query} ${mode.label} ${seniority}`,
            );
            const parsed = parseHimalayasJobsFromApi(data, source, {
              allowedSeniorities: seniorities,
            });

            for (const job of parsed) {
              if (!job.id || seenIds.has(job.id)) continue;
              seenIds.add(job.id);
              jobs.push(job);
            }

            await sleep(requestDelayMs);
          } catch (err) {
            console.error(
              `Himalayas India ${query} ${mode.label} ${seniority} failed:`,
              err.message,
            );
          }
        }
      }
    }
  }

  return jobs;
}

async function fetchHimalayasVerifiedIndia(queries, users = []) {
  const jobs = await fetchHimalayasIndia(queries, {
    source: "HimalayasVerifiedIndia",
    queryLimit: readNumberEnv("HIMALAYAS_VERIFIED_QUERY_LIMIT", 1),
    pageLimit: readNumberEnv("HIMALAYAS_VERIFIED_PAGE_LIMIT", 1),
    seniorities: getHimalayasVerifiedSeniorities(users),
    requestDelayMs: readNumberEnv("HIMALAYAS_VERIFIED_REQUEST_DELAY_MS", 100),
  });

  return jobs.filter((job) => isStrictVerifiedBoardBackupJob(job, users));
}

async function fetchJobicy(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(query)}`;
      const res = await fetchWithRetry(url);
      const data = await readJsonResponse(res, `Jobicy ${query}`);

      jobs.push(...parseJobicyJobsFromApi(data, "Jobicy"));

      await sleep(500);
    } catch (err) {
      console.error(`Jobicy ${query} failed:`, err.message);
    }
  }

  return jobs;
}

function formatJobicySalary(j = {}) {
  const min = j.salaryMin || j.annualSalaryMin;
  const max = j.salaryMax || j.annualSalaryMax;
  if (!min && !max) return "";

  const currency = j.salaryCurrency || "$";
  return [min ? `${currency}${min}` : "", max ? `${currency}${max}` : ""]
    .filter(Boolean)
    .join(" - ");
}

function normalizeJobicyJob(j = {}, source = "Jobicy") {
  return {
    id: `${source.toLowerCase()}-${safeText(j.id || j.url || j.jobTitle, 180)}`,
    title: safeText(j.jobTitle),
    company: safeText(j.companyName),
    location: normalizeRemoteBoardLocation(j.jobGeo || "Worldwide"),
    salary: formatJobicySalary(j),
    url: j.url,
    source,
    description: safeText(
      [
        stripHtmlToText(j.jobDescription || j.jobExcerpt || ""),
        j.jobIndustry ? `Industry: ${j.jobIndustry}` : "",
        j.jobType ? `Job type: ${j.jobType}` : "",
        j.jobLevel ? `Level: ${j.jobLevel}` : "",
        j.jobGeo ? `Remote location: ${j.jobGeo}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      900,
    ),
    posted: parseBoardPostedDate(j.pubDate),
    source_industry: safeText(j.jobIndustry),
    source_job_type: safeText(j.jobType),
    source_level: safeText(j.jobLevel),
  };
}

function parseJobicyJobsFromApi(data, source = "Jobicy") {
  return (data?.jobs || [])
    .map((job) => normalizeJobicyJob(job, source))
    .filter((job) => job.id && job.title && job.url);
}

async function fetchJobicyVerifiedIndia(queries, users = []) {
  const jobs = [];
  const seenIds = new Set();
  const selectedQueries = buildVerifiedJuniorBackupQueries(queries, users);
  const queryLimit = readNumberEnv("JOBICY_VERIFIED_QUERY_LIMIT", 3);
  const retryAttempts = readNumberEnv("VERIFIED_GROWTH_BOARD_RETRIES", 0);
  const geoModes = ["", "apac"];

  if (!hasIndiaUsers(users)) {
    return jobs;
  }

  for (const query of selectedQueries.slice(0, queryLimit)) {
    for (const geo of geoModes) {
      try {
        const params = new URLSearchParams({
          count: "50",
          industry: "dev",
          tag: query,
        });
        if (geo) params.set("geo", geo);

        const res = await fetchWithRetry(
          `https://jobicy.com/api/v2/remote-jobs?${params.toString()}`,
          {},
          retryAttempts,
        );
        const data = await readJsonResponse(
          res,
          `Jobicy Verified India ${query}${geo ? ` ${geo}` : ""}`,
        );

        for (const job of parseJobicyJobsFromApi(data, "JobicyVerifiedIndia")) {
          if (!job.id || seenIds.has(job.id)) continue;
          if (!isStrictVerifiedBoardBackupJob(job, users)) continue;

          seenIds.add(job.id);
          jobs.push(job);
        }

        await sleep(700);
      } catch (err) {
        console.error(
          `Jobicy Verified India ${query}${geo ? ` ${geo}` : ""} failed:`,
          err.message,
        );
      }
    }
  }

  return jobs;
}

async function fetchGreenhouse() {
  const jobs = [];

  for (const board of CONFIG.GREENHOUSE_BOARDS) {
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Greenhouse ${board}`);

      for (const j of data.jobs || []) {
        const location =
          j.location?.name ||
          j.offices?.map((office) => office.name).join(", ") ||
          "Remote";

        jobs.push({
          id: `greenhouse-${j.id}`,
          title: safeText(j.title),
          company: board.charAt(0).toUpperCase() + board.slice(1),
          location: safeText(location),
          salary: "",
          url: j.absolute_url,
          source: "Greenhouse",
          description: safeText(j.content, 500),
          posted: j.updated_at ? j.updated_at.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchAshby() {
  const jobs = [];

  for (const slug of CONFIG.ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Ashby ${slug}`);

      for (const j of data.jobs || []) {
        const comp = j.compensation;
        const salary =
          comp?.min && comp?.max
            ? `${comp.currency || "$"}${comp.min} - ${comp.max}`
            : "";

        jobs.push({
          id: `ashby-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName || slug),
          location: safeText(j.isRemote ? "Remote" : j.location || "Remote"),
          salary,
          url: j.jobUrl,
          source: "Ashby",
          description: safeText(j.descriptionPlain || j.description, 500),
          posted: j.publishedAt ? j.publishedAt.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchLever() {
  const jobs = [];

  for (const company of CONFIG.LEVER_BOARDS) {
    try {
      const url = `https://api.lever.co/v0/postings/${company}?mode=json`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Lever ${company}`);

      for (const posting of Array.isArray(data) ? data : []) {
        const salary = posting.salaryRange
          ? `${posting.salaryRange.currency || "$"}${posting.salaryRange.min} - ${
              posting.salaryRange.max
            }`
          : "";

        jobs.push({
          id: `lever-${posting.id}`,
          title: safeText(posting.text),
          company: formatCompanySlug(company),
          location: safeText(
            posting.categories?.location || posting.workplaceType || "Remote",
          ),
          salary,
          url: posting.hostedUrl,
          source: "Lever",
          description: safeText(
            posting.description || posting.descriptionPlain || "",
            500,
          ),
          posted: posting.createdAt
            ? new Date(posting.createdAt).toISOString().slice(0, 10)
            : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchWorkable() {
  const jobs = [];
  const requestBody = {
    query: "",
    location: [],
    workplace: ["remote"],
    department: [],
  };

  for (const company of [...new Set(CONFIG.WORKABLE_BOARDS)]) {
    try {
      const url = `https://apply.workable.com/api/v3/accounts/${company}/jobs`;
      const res = await fetchWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Workable ${company}`);

      for (const job of data?.results || []) {
        jobs.push({
          id: `workable-${job.shortcode}`,
          title: safeText(job.title),
          company: safeText(job.account?.name || company),
          location: safeText(job.location?.city || job.location?.country || "Remote"),
          salary: "",
          url: `https://apply.workable.com/${company}/j/${job.shortcode}`,
          source: "Workable",
          description: safeText(job.description || "", 500),
          posted: job.published_on ? job.published_on.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchFindWork() {
  const jobs = [];
  const seenJobIds = new Set();
  const searchTerms = ["node.js", "typescript", "backend", "fullstack", "python", "react"];

  if (!CONFIG.FINDWORK_API_KEY) {
    return jobs;
  }

  for (const term of searchTerms) {
    try {
      const res = await fetchWithRetry(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(term)}&remote=true&sort_by=date_posted`,
        { headers: { Authorization: `Token ${CONFIG.FINDWORK_API_KEY}` } },
      );
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `FindWork ${term}`);

      for (const job of data?.results || []) {
        if (!job.id || seenJobIds.has(job.id)) continue;

        seenJobIds.add(job.id);
        jobs.push({
          id: `findwork-${job.id}`,
          title: safeText(job.role),
          company: safeText(job.company_name),
          location: safeText(job.location || "Remote"),
          salary: "",
          url: job.url || `https://findwork.dev/jobs/${job.id}`,
          source: "FindWork",
          description: safeText(job.text || job.keywords?.join(", ") || "", 500),
          posted: job.date_posted ? job.date_posted.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(1000);
    }
  }

  return jobs;
}

function decodeXmlEntities(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readXmlTag(item, tag) {
  const match = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return decodeXmlEntities(match?.[1] || "").trim();
}

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-sales-and-marketing-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await readTextResponse(res, "WeWorkRemotely");
      const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

      for (const item of items) {
        const title = safeText(readXmlTag(item, "title"));
        const link = readXmlTag(item, "link") || readXmlTag(item, "guid");
        const desc = safeText(readXmlTag(item, "description"), 500);
        const pubDate = readXmlTag(item, "pubDate");
        const colonIdx = title.indexOf(": ");
        const company = colonIdx > -1 ? title.slice(0, colonIdx) : "Unknown";
        const jobTitle = colonIdx > -1 ? title.slice(colonIdx + 2) : title;

        if (!link) continue;

        jobs.push({
          id: `wwr-${Buffer.from(link).toString("base64").slice(0, 24)}`,
          title: jobTitle,
          company,
          location: "Remote",
          salary: "",
          url: link,
          source: "WeWorkRemotely",
          description: desc,
          posted: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error("WeWorkRemotely failed:", err.message);
    }
  }

  return jobs;
}

async function fetchJobsCollider(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobscollider.com/api/jobs?search=${encodeURIComponent(query)}&remote=true&page=1`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `JobsCollider ${query}`);

      for (const j of data.jobs || data.data || []) {
        jobs.push({
          id: `jobscollider-${j.id || j.slug}`,
          title: safeText(j.title || j.job_title || ""),
          company: safeText(j.company?.name || j.company_name || ""),
          location: safeText(j.location || "Remote"),
          salary: j.salary_range ? safeText(j.salary_range) : "",
          url: j.url || j.job_url || `https://jobscollider.com/jobs/${j.slug}`,
          source: "JobsCollider",
          description: safeText(j.description || j.job_description || "", 500),
          posted: j.published_at
            ? new Date(j.published_at).toISOString().slice(0, 10)
            : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`JobsCollider ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchTheMuse() {
  const jobs = [];
  const pages = [1, 2, 3];
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const category of categories) {
    for (const page of pages) {
      try {
        const url = `https://www.themuse.com/api/public/jobs?page=${page}&category=${encodeURIComponent(
          category,
        )}`;
        const res = await fetchWithRetry(url);
        const data = await readJsonResponse(res, `TheMuse ${category} page ${page}`);

        for (const j of data?.results || []) {
          const location =
            j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
            "Remote";

          jobs.push({
            id: `themuse-${j.id}`,
            title: safeText(j.name),
            company: safeText(j.company?.name || ""),
            location: safeText(location),
            salary: "",
            url: j.refs?.landing_page || j.refs?.landingPage || "",
            source: "TheMuse",
            description: safeText(j.contents, 500),
            posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
          });
        }

        await sleep(300);
      } catch (err) {
        console.error(`TheMuse ${category} page ${page} failed:`, err.message);
      }
    }
  }

  return jobs;
}

async function fetchTheMuseIndia(queries) {
  const jobs = [];
  const seenIds = new Set();
  const queryLimit = readNumberEnv("THEMUSE_INDIA_QUERY_LIMIT", 1);
  const locations = readCsvEnv("THEMUSE_INDIA_LOCATIONS", [
    "India",
    "Remote",
    "Bengaluru, India",
    "Hyderabad, India",
    "Pune, India",
  ]);
  const categories = readCsvEnv("THEMUSE_INDIA_CATEGORIES", ["Software Engineering"]);

  for (const query of queries.slice(0, queryLimit)) {
    for (const category of categories) {
      for (const location of locations) {
        try {
          const url = `https://www.themuse.com/api/public/jobs?page=1&category=${encodeURIComponent(
            category,
          )}&location=${encodeURIComponent(location)}&q=${encodeURIComponent(query)}`;
          const res = await fetchWithRetry(url);
          const data = await readJsonResponse(res, `TheMuse India ${category} ${query}`);

          for (const j of data?.results || []) {
            if (!j.id || seenIds.has(j.id)) continue;

            seenIds.add(j.id);
            const jobLocation =
              j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
              location;

            jobs.push({
              id: `themuse-india-${j.id}`,
              title: safeText(j.name),
              company: safeText(j.company?.name || ""),
              location: safeText(jobLocation),
              salary: "",
              url: j.refs?.landing_page || j.refs?.landingPage || "",
              source: "TheMuseIndia",
              description: safeText(j.contents, 500),
              posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
            });
          }

          await sleep(250);
        } catch (err) {
          console.error(`TheMuse India ${category} ${query}/${location} failed:`, err.message);
        }
      }
    }
  }

  return jobs;
}

async function fetchAdzunaIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    return jobs;
  }

  for (const query of queries.slice(0, 6)) {
    try {
      const params = new URLSearchParams({
        app_id: CONFIG.ADZUNA_APP_ID,
        app_key: CONFIG.ADZUNA_APP_KEY,
        results_per_page: "50",
        what: query,
        where: "India",
        sort_by: "date",
        "content-type": "application/json",
      });
      const res = await fetchWithRetry(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
      );
      const data = await readJsonResponse(res, `Adzuna India ${query}`);

      for (const j of data?.results || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        const salary =
          j.salary_min && j.salary_max
            ? `${j.salary_min} - ${j.salary_max} ${j.salary_is_predicted ? "estimated" : ""}`.trim()
            : "";

        jobs.push({
          id: `adzuna-in-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company?.display_name || ""),
          location: safeText(j.location?.display_name || "India"),
          salary,
          url: j.redirect_url,
          source: "AdzunaIndia",
          description: safeText(j.description, 500),
          posted: j.created ? j.created.slice(0, 10) : "",
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Adzuna India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

function getBestVerifiedIndiaProfileFit(job, users = []) {
  let bestScore = 0;

  for (const user of users) {
    if (getProfileRejectionReason(job, user, { skipFresh: true })) continue;

    const score = scoreOpportunityForUser(job, user, { skipFresh: true });
    if (score > bestScore) bestScore = score;
  }

  return bestScore;
}

function hasStrictJuniorSoftwareProof(job, users = []) {
  if (hasVerifiedJuniorBackupTitle(job)) return true;

  return users.some((user) => {
    if (!hasEarlyCareerSoftwareUser([user])) return false;
    if (getProfileRejectionReason(job, user, { skipFresh: true })) return false;

    const experienceFit = getExperienceFit(job, user);
    const earlyCareerFit = getEarlyCareerFit(job, user);

    return experienceFit.status === "experience_verified" && earlyCareerFit.matched;
  });
}

function getVerifiedBoardBackupRejectionReason(job, users = [], options = {}) {
  const minScore = Number(options.minScore || 80);
  const strictJuniorSoftware = hasEarlyCareerSoftwareUser(users);

  if (!hasIndiaUsers(users)) return "user_location";
  if (!job.id || !job.url || !job.title || !job.company) return "missing_required_fields";
  if (!hasCleanVerifiedBackupCompanyName(job.company)) return "company_name";
  if (!isVerifiedWebSourceJobName(job.source)) return "unverified_source";
  if (!isVerifiedJuniorBackupFreshnessEligible(job)) return "freshness";
  if (!hasVerifiedWebRemoteLocationLabel(job)) return "remote_label";
  if (!isStrictIndiaCacheJob(job)) return "location";
  if (strictJuniorSoftware && !hasStrictJuniorSoftwareProof(job, users)) {
    return "junior_proof";
  }
  if (getBestVerifiedIndiaProfileFit(job, users) < minScore) return "low_score";

  return "";
}

function isStrictVerifiedBoardBackupJob(job, users = [], options = {}) {
  return !getVerifiedBoardBackupRejectionReason(job, users, options);
}

async function fetchAdzunaVerifiedIndia(queries, users = []) {
  const jobs = [];
  const seenIds = new Set();
  const queryLimit = readNumberEnv("ADZUNA_VERIFIED_QUERY_LIMIT", 4);
  const minScore = Number(process.env.ADZUNA_VERIFIED_MIN_SCORE || 80);
  const retryAttempts = readNumberEnv("VERIFIED_GROWTH_BOARD_RETRIES", 0);
  const strictJuniorSoftware = hasEarlyCareerSoftwareUser(users);
  const selectedQueries = buildVerifiedJuniorBackupQueries(queries, users);

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY || !hasIndiaUsers(users)) {
    return jobs;
  }

  for (const query of selectedQueries.slice(0, queryLimit)) {
    try {
      const params = new URLSearchParams({
        app_id: CONFIG.ADZUNA_APP_ID,
        app_key: CONFIG.ADZUNA_APP_KEY,
        results_per_page: "50",
        what: query,
        where: "India",
        sort_by: "date",
        "content-type": "application/json",
      });
      const res = await fetchWithRetry(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
        {},
        retryAttempts,
      );
      const data = await readJsonResponse(res, `Adzuna Verified India ${query}`);

      for (const j of data?.results || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        const salary =
          j.salary_min && j.salary_max
            ? `${j.salary_min} - ${j.salary_max} ${j.salary_is_predicted ? "estimated" : ""}`.trim()
            : "";
        const job = {
          id: `adzuna-verified-in-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company?.display_name || ""),
          location: safeText(j.location?.display_name || "India"),
          salary,
          url: j.redirect_url,
          source: "AdzunaVerifiedIndia",
          description: safeText(j.description, 900),
          posted: j.created ? j.created.slice(0, 10) : "",
        };

        if (strictJuniorSoftware && !hasVerifiedJuniorBackupTitle(job)) continue;
        if (strictJuniorSoftware && !isVerifiedJuniorBackupFreshnessEligible(job)) continue;
        if (!strictJuniorSoftware && !isPreviewFreshnessEligible(job)) continue;
        if (!hasCleanVerifiedBackupCompanyName(job.company)) continue;
        if (!isStrictIndiaCacheJob(job)) continue;
        if (getBestVerifiedIndiaProfileFit(job, users) < minScore) continue;

        seenIds.add(j.id);
        jobs.push(job);
      }

      await sleep(300);
    } catch (err) {
      console.error(`Adzuna Verified India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchCutshortVerifiedIndia(users = []) {
  const jobs = [];
  const seenIds = new Set();
  const retryAttempts = readNumberEnv("VERIFIED_GROWTH_BOARD_RETRIES", 0);

  if (!hasIndiaUsers(users) || !hasEarlyCareerSoftwareUser(users)) {
    return jobs;
  }

  for (const url of CUTSHORT_VERIFIED_INDIA_URLS) {
    try {
      const res = await fetchWithRetry(
        url,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml",
          },
        },
        retryAttempts,
      );
      const html = await readTextResponse(res, `Cutshort Verified India ${url}`);
      const parsedJobs = parseCutshortVerifiedIndiaJobsFromHtml(html, url);

      for (const job of parsedJobs) {
        if (!job.id || seenIds.has(job.id)) continue;
        if (!isVerifiedJuniorBackupFreshnessEligible(job)) continue;
        if (!hasCleanVerifiedBackupCompanyName(job.company)) continue;
        if (!isStrictIndiaCacheJob(job)) continue;
        if (getBestVerifiedIndiaProfileFit(job, users) < 80) continue;

        seenIds.add(job.id);
        jobs.push(job);
      }

      await sleep(700);
    } catch (err) {
      console.error(`Cutshort Verified India ${url} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchVerifiedJuniorResearchJobs(users = [], options = {}) {
  const jobs = [];
  const seenIds = new Set();
  const freshnessEligible =
    options.freshnessWindow === "preview"
      ? isPreviewFreshnessEligible
      : isVerifiedJuniorBackupFreshnessEligible;

  if (!hasIndiaUsers(users) || !hasEarlyCareerSoftwareUser(users)) {
    return jobs;
  }

  for (const raw of readVerifiedJuniorResearchJobs()) {
    const job = normalizeVerifiedJuniorResearchJob(raw);
    if (!job.id || seenIds.has(job.id)) continue;
    if (!isVerifiedWebSourceJobName(job.source)) continue;
    if (!freshnessEligible(job)) continue;
    if (!hasCleanVerifiedBackupCompanyName(job.company)) continue;
    if (!isStrictIndiaCacheJob(job)) continue;
    if (getBestVerifiedIndiaProfileFit(job, users) < 80) continue;

    seenIds.add(job.id);
    jobs.push(job);
  }

  return jobs;
}

async function fetchVerifiedIndiaGrowthJobs(users = [], options = {}) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const fastOnly =
    Boolean(options.fastOnly) || process.env.VERIFIED_GROWTH_FAST_ONLY === "1";

  if (fastOnly) {
    const strictJobs = await runSource("WellfoundVerifiedResearch", () =>
      fetchVerifiedJuniorResearchJobs(users),
    );

    if (strictJobs.length >= Number(options.minFastJobs || 10)) return strictJobs;

    const previewWindowJobs = await runSource("WellfoundVerifiedResearchPreviewWindow", () =>
      fetchVerifiedJuniorResearchJobs(users, { freshnessWindow: "preview" }),
    );

    const byId = new Map();
    for (const job of [...strictJobs, ...previewWindowJobs]) {
      if (job?.id && !byId.has(job.id)) byId.set(job.id, job);
    }

    return [...byId.values()];
  }

  const results = await Promise.all([
    runSource("WellfoundVerifiedResearch", () => fetchVerifiedJuniorResearchJobs(users)),
    runSource("HimalayasVerifiedIndia", () =>
      fetchHimalayasVerifiedIndia(indiaSearchQueries, users),
    ),
    runSource("JobicyVerifiedIndia", () =>
      fetchJobicyVerifiedIndia(indiaSearchQueries, users),
    ),
    runSource("RemotiveVerifiedIndia", () =>
      fetchRemotiveVerifiedIndia(indiaSearchQueries, users),
    ),
    runSource("AdzunaVerifiedIndia", () =>
      fetchAdzunaVerifiedIndia(indiaSearchQueries, users),
    ),
    runSource("CutshortVerifiedIndia", () => fetchCutshortVerifiedIndia(users)),
  ]);

  return results.flat();
}

async function fetchAllJobs(users = []) {
  return fetchIndiaFirstJobs(users);
}

async function fetchIndiaFirstJobs(users = []) {
  const results = await Promise.all(
    buildIndiaFirstSourceDefinitions(users)
      .filter((source) => source.enabled)
      .map((source) => runSource(source.name, source.fetcher)),
  );

  return results.flat();
}

async function fetchIndiaFirstJobsWithHealth(users = [], options = {}) {
  const sourceResults = await Promise.all(
    buildIndiaFirstSourceDefinitions(users).map((source) => runSourceWithHealth(source, options)),
  );

  return {
    sources: sourceResults,
    jobs: sourceResults.flatMap((source) => source.jobs),
  };
}

module.exports = {
  buildIndiaFirstSourceDefinitions,
  fetchAllJobs,
  fetchAdzunaIndia,
  fetchAdzunaVerifiedIndia,
  fetchArbeitnow,
  fetchAshby,
  fetchFindWork,
  fetchGreenhouse,
  fetchHimalayasIndia,
  fetchHimalayasVerifiedIndia,
  fetchHimalayas,
  fetchIndiaFirstJobsWithHealth,
  fetchIndiaFirstJobs,
  inspectCutshortVerifiedIndia,
  fetchJobicy,
  fetchJobicyVerifiedIndia,
  fetchJobsCollider,
  fetchLever,
  fetchRemoteOK,
  fetchRemotive,
  fetchRemotiveVerifiedIndia,
  fetchRemotiveIndia,
  fetchCutshortVerifiedIndia,
  fetchProductCompanyJobs,
  fetchTheMuse,
  fetchTheMuseIndia,
  fetchVerifiedIndiaGrowthJobs,
  fetchVerifiedJuniorResearchJobs,
  fetchWeWorkRemotely,
  fetchWorkable,
  buildHimalayasSearchUrl,
  buildVerifiedJuniorBackupQueries,
  getVerifiedBoardBackupRejectionReason,
  parseJobicyJobsFromApi,
  parseHimalayasJobsFromApi,
  parseRemotiveJobsFromApi,
  parseCutshortVerifiedIndiaJobsFromHtml,
};
