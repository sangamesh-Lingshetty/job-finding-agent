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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
];

const CUTSHORT_SOFTWARE_TITLE_PATTERN =
  /\b(?:software|sde|backend|front\s*end|frontend|full\s*stack|fullstack|developer|engineer)\b/i;

function hasEarlyCareerSoftwareUser(users = []) {
  return users.some(
    (user) =>
      normalizeTerm(user.job_role || "") === "software engineer" &&
      ["0_4", "2_4"].includes(getUserExperienceLevel(user)),
  );
}

function buildVerifiedJuniorBackupQueries(queries = [], users = []) {
  if (!hasEarlyCareerSoftwareUser(users)) {
    return uniqueTerms(queries).filter(Boolean);
  }

  return uniqueTerms([
    ...VERIFIED_JUNIOR_BACKUP_SEARCH_QUERIES,
    ...queries.filter((query) =>
      /associate|software engineer i|sde\s*-?1|junior|graduate|new grad|entry level|intern/i.test(query),
    ),
  ]);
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
  return ["wellfoundverifiedresearch", "adzunaverifiedindia", "cutshortverifiedindia"].includes(
    normalizeTerm(source),
  );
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

function getCutshortCompanyText(raw = {}) {
  return [
    raw.companyDetails?.name,
    raw.companyDetails?.type,
    raw.companyDetails?.description,
    raw.companyDetails?.sanitizedDescription,
    raw.companyId?.name,
    raw.headline,
  ]
    .map((value) => safeText(value, 300))
    .filter(Boolean)
    .join(" ");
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
  const companyType = getCutshortCompanyType(raw);
  const companyText = getCutshortCompanyText(raw);
  const title = safeText(raw.headline, 240);

  if (!raw?._id || !title || !raw.publicUrl) return false;
  if (raw.hiringForClient) return false;
  if (!CUTSHORT_ALLOWED_COMPANY_TYPES.has(companyType)) return false;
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
    company: safeText(raw.companyDetails?.name || raw.companyId?.name || ""),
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

function parseCutshortVerifiedIndiaJobsFromHtml(html = "", pageUrl = "") {
  const nextData = extractCutshortNextData(html);
  const jobs =
    nextData?.props?.pageProps?.dehydratedState?.queries?.[0]?.state?.data?.data?.pageData?.jobs;

  if (!Array.isArray(jobs)) return [];

  return jobs.filter(isCutshortVerifiedJuniorIndiaJob).map((job) => normalizeCutshortJob(job, pageUrl));
}

function getIndiaSearchQueries(users = []) {
  const roleTerms = users.flatMap((user) => getRoleTerms(user.job_role));
  const stackTerms = users.flatMap((user) => getStackTerms(user));
  const queries = uniqueTerms([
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

      for (const j of data.jobs || []) {
        jobs.push({
          id: `remotive-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company_name),
          location: safeText(j.candidate_required_location || "Remote"),
          salary: safeText(j.salary),
          url: j.url,
          source: "Remotive",
          description: safeText(j.description, 500),
          posted: j.publication_date?.slice(0, 10),
        });
      }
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

      for (const j of data.jobs || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        jobs.push({
          id: `remotive-india-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company_name),
          location: safeText(j.candidate_required_location || "Remote India"),
          salary: safeText(j.salary),
          url: j.url,
          source: "RemotiveIndia",
          description: safeText(j.description, 500),
          posted: j.publication_date?.slice(0, 10),
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Remotive India ${query} failed:`, err.message);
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

function isHimalayasEntryOrMidLevel(job = {}) {
  const seniority = Array.isArray(job.seniority) ? job.seniority : [];
  if (!seniority.length) return false;

  const normalized = seniority.map((level) => normalizeTerm(level));
  const hasAllowedLevel = normalized.some((level) =>
    ["entry level", "mid level"].includes(level),
  );
  const hasBlockedLevel = normalized.some((level) =>
    ["senior", "manager", "director", "executive"].includes(level),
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

  return {
    id: `${source.toLowerCase()}-${id}`,
    title: safeText(job.title),
    company: safeText(job.companyName),
    location: safeText(locations.join(", ") || "Worldwide"),
    salary,
    url: getHimalayasApplyUrl(job),
    source,
    description: safeText(`${job.excerpt || ""}\n${job.description || ""}`, 900),
    posted: getHimalayasPostedDate(job),
    source_seniority: Array.isArray(job.seniority) ? job.seniority.join(", ") : "",
    source_employment_type: safeText(job.employmentType),
  };
}

function parseHimalayasJobsFromApi(data, source = "HimalayasIndia") {
  const jobs = [];

  for (const job of data?.jobs || []) {
    const id = getHimalayasJobId(job);
    if (!id) continue;
    if (!isHimalayasIndiaEligible(job)) continue;
    if (!isHimalayasFullTimeJob(job)) continue;
    if (!isHimalayasEntryOrMidLevel(job)) continue;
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

  for (const query of queries.slice(0, queryLimit)) {
    for (const mode of HIMALAYAS_REMOTE_BACKUP_MODES) {
      for (const seniority of HIMALAYAS_REMOTE_BACKUP_SENIORITIES) {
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
            const parsed = parseHimalayasJobsFromApi(data, "HimalayasIndia");

            for (const job of parsed) {
              if (!job.id || seenIds.has(job.id)) continue;
              seenIds.add(job.id);
              jobs.push(job);
            }

            await sleep(450);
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

async function fetchJobicy(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(query)}`;
      const res = await fetchWithRetry(url);
      const data = await readJsonResponse(res, `Jobicy ${query}`);

      for (const j of data.jobs || []) {
        const salary =
          j.annualSalaryMin && j.annualSalaryMax
            ? `${j.salaryCurrency || "$"}${j.annualSalaryMin} - ${j.annualSalaryMax}`
            : "";

        jobs.push({
          id: `jobicy-${j.id}`,
          title: safeText(j.jobTitle),
          company: safeText(j.companyName),
          location: safeText(j.jobGeo || "Remote"),
          salary,
          url: j.url,
          source: "Jobicy",
          description: safeText(j.jobDescription, 500),
          posted: j.pubDate ? j.pubDate.slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`Jobicy ${query} failed:`, err.message);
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
  const locations = [
    "India",
    "Bengaluru, India",
    "Hyderabad, India",
    "Pune, India",
    "Mumbai, India",
    "Chennai, India",
    "Delhi, India",
    "Remote",
  ];
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const query of queries.slice(0, 4)) {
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

async function fetchAdzunaVerifiedIndia(queries, users = []) {
  const jobs = [];
  const seenIds = new Set();
  const queryLimit = Number(process.env.ADZUNA_VERIFIED_QUERY_LIMIT || 14);
  const minScore = Number(process.env.ADZUNA_VERIFIED_MIN_SCORE || 80);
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

  if (!hasIndiaUsers(users) || !hasEarlyCareerSoftwareUser(users)) {
    return jobs;
  }

  for (const url of CUTSHORT_VERIFIED_INDIA_URLS) {
    try {
      const res = await fetchWithRetry(url, {
        headers: {
          Accept: "text/html,application/xhtml+xml",
        },
      });
      const html = await readTextResponse(res, `Cutshort Verified India ${url}`);
      const parsedJobs = parseCutshortVerifiedIndiaJobsFromHtml(html, url);

      for (const job of parsedJobs) {
        if (!job.id || seenIds.has(job.id)) continue;
        if (!isVerifiedJuniorBackupFreshnessEligible(job)) continue;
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

async function fetchVerifiedJuniorResearchJobs(users = []) {
  const jobs = [];
  const seenIds = new Set();

  if (!hasIndiaUsers(users) || !hasEarlyCareerSoftwareUser(users)) {
    return jobs;
  }

  for (const raw of readVerifiedJuniorResearchJobs()) {
    const job = normalizeVerifiedJuniorResearchJob(raw);
    if (!job.id || seenIds.has(job.id)) continue;
    if (!isVerifiedWebSourceJobName(job.source)) continue;
    if (!isVerifiedJuniorBackupFreshnessEligible(job)) continue;
    if (!isStrictIndiaCacheJob(job)) continue;
    if (getBestVerifiedIndiaProfileFit(job, users) < 80) continue;

    seenIds.add(job.id);
    jobs.push(job);
  }

  return jobs;
}

async function fetchVerifiedIndiaGrowthJobs(users = []) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const results = await Promise.all([
    runSource("WellfoundVerifiedResearch", () => fetchVerifiedJuniorResearchJobs(users)),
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
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const results = await Promise.all([
    runSource("ProductCompanyRadar", fetchProductCompanyJobs),
    runSource("RemotiveIndia", () => fetchRemotiveIndia(indiaSearchQueries)),
    runSource("TheMuseIndia", () => fetchTheMuseIndia(indiaSearchQueries)),
    runSource("AdzunaIndia", () => fetchAdzunaIndia(indiaSearchQueries)),
    runSource("AdzunaVerifiedIndia", () =>
      fetchAdzunaVerifiedIndia(indiaSearchQueries, users),
    ),
    runSource("WellfoundVerifiedResearch", () => fetchVerifiedJuniorResearchJobs(users)),
    runSource("CutshortVerifiedIndia", () => fetchCutshortVerifiedIndia(users)),
  ]);

  return results.flat();
}

module.exports = {
  fetchAllJobs,
  fetchHimalayasIndia,
  fetchIndiaFirstJobs,
  fetchRemotiveIndia,
  fetchCutshortVerifiedIndia,
  fetchProductCompanyJobs,
  fetchVerifiedIndiaGrowthJobs,
  fetchVerifiedJuniorResearchJobs,
  buildHimalayasSearchUrl,
  parseHimalayasJobsFromApi,
  parseCutshortVerifiedIndiaJobsFromHtml,
};
