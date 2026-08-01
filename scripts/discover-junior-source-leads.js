require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const { CONFIG, safeText } = require("../frontend/lib/jobEngine");

const REPORT_PATH =
  process.env.JUNIOR_LEADS_REPORT_PATH ||
  path.join(process.cwd(), "reports", "junior-source-discovery-leads.json");
const QUERY_LIMIT = Number(process.env.JUNIOR_LEADS_QUERY_LIMIT || 12);
const RESULT_LIMIT = Number(process.env.JUNIOR_LEADS_RESULT_LIMIT || 50);
const FETCH_TIMEOUT = Number(process.env.JUNIOR_LEADS_FETCH_TIMEOUT || CONFIG.FETCH_TIMEOUT || 25000);
const CHANNELS = (process.env.JUNIOR_LEADS_CHANNELS || "adzunaIndia,jooble,ycIndia,workAtStartupJson,hnWhoIsHiring")
  .split(",")
  .map((channel) => channel.trim())
  .filter(Boolean);

const JUNIOR_QUERIES = [
  "associate software engineer",
  "junior software engineer",
  "software engineer i",
  "sde intern",
  "software engineer intern",
  "frontend intern",
  "backend intern",
  "graduate engineer trainee",
  "trainee software engineer",
  "qa engineer i",
  "implementation engineer",
  "product support engineer",
  "sales development representative",
  "business development representative",
  "inside sales associate",
  "growth associate",
  "marketing associate",
];

const BLOCKED_COMPANY_TERMS = [
  "2coms",
  "accenture",
  "adecco",
  "allegis",
  "capgemini",
  "career",
  "cgi",
  "cognizant",
  "consultancy",
  "consultant",
  "consultants",
  "consulting",
  "deloitte",
  "hire",
  "hiring",
  "hcl",
  "hexaware",
  "infosys",
  "job",
  "jobs",
  "ltimindtree",
  "mphasis",
  "naukri",
  "placement",
  "recruit",
  "recruiter",
  "recruitment",
  "services",
  "staffing",
  "tata consultancy",
  "tcs",
  "tech mahindra",
  "wipro",
];

const BLOCKED_TITLE_TERMS = [
  "trainer",
  "faculty",
  "teacher",
  "mentor",
  "course",
  "bootcamp",
  "walk-in",
  "walkin",
  "hiring drive",
];

const JUNIOR_TITLE_TERMS = [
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

const SENIOR_TITLE_TERMS = [
  "senior",
  "sr.",
  "staff",
  "principal",
  "lead",
  "manager",
  "director",
  "head of",
  "sde-3",
  "sde 3",
  "engineer iii",
  "software engineer iii",
  "5+ years",
  "6+ years",
  "7+ years",
  "8+ years",
];

const RESTRICTED_ELIGIBILITY_TERMS = [
  "us citizen/visa only",
  "us citizen",
  "u.s. citizen",
  "authorized to work in the us",
];

const INDIA_TERMS = [
  "india",
  "bengaluru",
  "bangalore",
  "hyderabad",
  "pune",
  "chennai",
  "mumbai",
  "delhi",
  "noida",
  "gurgaon",
  "gurugram",
  "remote",
  "worldwide",
  "global",
];

const GLOBAL_REMOTE_ALLOW_TERMS = [
  "worldwide",
  "anywhere",
  "global",
  "work from anywhere",
  "remote - anywhere",
  "remote anywhere",
  "international",
  "apac",
  "asia",
  "india",
  "no restriction",
  "no restrictions",
  "not restricted",
  "remote",
];

const GLOBAL_REMOTE_REJECT_TERMS = [
  "united states only",
  "us only",
  "u.s. only",
  "usa only",
  "canada only",
  "uk only",
  "united kingdom only",
  "europe only",
  "eu only",
  "australia only",
  "new zealand only",
  "latin america only",
  "latam only",
  "philippines only",
  "mexico only",
  "brazil only",
  "germany only",
  "france only",
  "spain only",
  "portugal only",
  "netherlands only",
  "poland only",
  "colombia only",
  "must be located in the united states",
  "must be based in the united states",
  "must be authorized to work in the united states",
  "must be authorized to work in the us",
  "requires us work authorization",
  "visa sponsorship is not available",
  "we cannot sponsor visas",
];

const GLOBAL_REMOTE_COUNTRY_REJECT_RE = /\b(united states|usa|u\.s\.|us|canada|united kingdom|uk|europe|eu|australia|new zealand|latin america|latam|philippines|mexico|brazil|germany|france|spain|portugal|netherlands|poland|colombia)\b/i;

const INDIA_OR_OPEN_LOCATION_RE =
  /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram|worldwide|anywhere|global|international|apac|asia)\b/i;

const PRODUCT_LANE_TERMS = [
  "software",
  "developer",
  "engineer",
  "frontend",
  "backend",
  "full stack",
  "fullstack",
  "data scientist",
  "data engineer",
  "machine learning",
  "ai engineer",
  "ml engineer",
  "qa",
  "sdet",
  "implementation engineer",
  "product support",
  "technical support",
  "sales",
  "account executive",
  "business development",
  "sdr",
  "bdr",
  "growth",
  "marketing",
  "product marketing",
];

const GLOBAL_NOISE_TITLE_TERMS = [
  "tutor",
  "teacher",
  "writer",
  "copywriter",
  "office assistant",
  "virtual assistant",
  "data entry",
  "apply here",
  "application",
  "the role",
  "designer",
  "creative strategist",
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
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
        "User-Agent": "NextOfferBot/4.0 JuniorSourceDiscovery",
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

function normalizeText(value = "") {
  return safeText(value)
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9+#.\s/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(value = "") {
  return safeText(value, 4000)
    .replace(/<p>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function includesAny(text, terms) {
  const haystack = normalizeText(text);
  return terms.some((term) => haystack.includes(term));
}

function getAgeDays(posted = "") {
  if (!posted) return null;
  const time = new Date(posted).getTime();
  if (!time || Number.isNaN(time)) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86400000));
}

function companyKey(value = "") {
  return normalizeText(value)
    .replace(/\b(private|limited|pvt|ltd|inc|llc|technologies|technology|software|solutions)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isBlockedCompany(company = "") {
  const text = normalizeText(company);
  if (!text || text.length < 2) return true;
  return BLOCKED_COMPANY_TERMS.some((term) => text.includes(term));
}

function isBlockedJob(job) {
  const title = normalizeText(job.title);
  const text = normalizeText(`${job.title} ${job.description}`);
  if (includesAny(title, BLOCKED_TITLE_TERMS)) return true;
  if (includesAny(text, SENIOR_TITLE_TERMS)) return true;
  if (includesAny(text, RESTRICTED_ELIGIBILITY_TERMS)) return true;
  return isBlockedCompany(job.company);
}

function isRestrictedRemoteText(text = "") {
  const value = normalizeText(text);
  return (
    /\bremote\s*\(?\s*(us|usa|u\.s\.|united states|canada|uk|europe|eu)\s*(only)?\)?\b/.test(value) ||
    /\b(us|usa|u\.s\.|united states|canada|uk|europe|eu)\s+only\b/.test(value) ||
    includesAny(value, GLOBAL_REMOTE_REJECT_TERMS) ||
    includesAny(value, RESTRICTED_ELIGIBILITY_TERMS)
  );
}

function hasIndiaOrOpenLocationSignal(text = "") {
  return INDIA_OR_OPEN_LOCATION_RE.test(String(text || ""));
}

function hasProductLaneSignal(job) {
  const title = normalizeText(job.title || "");
  const text = normalizeText(`${job.title} ${job.description}`);
  if (includesAny(title, GLOBAL_NOISE_TITLE_TERMS)) return false;
  return includesAny(text, PRODUCT_LANE_TERMS);
}

function isGlobalRemoteIndiaEligibleLead(job) {
  const location = normalizeText(job.location || "");
  const text = normalizeText(`${job.title} ${job.location} ${job.description}`);

  if (!location && !text) return false;
  if (!hasProductLaneSignal(job)) return false;
  if (isRestrictedRemoteText(`${location} ${text}`)) return false;

  const hasRemoteSignal =
    includesAny(`${location} ${text}`, GLOBAL_REMOTE_ALLOW_TERMS) ||
    /\bremote\b/.test(`${location} ${text}`);

  if (!hasRemoteSignal) return false;

  if (GLOBAL_REMOTE_COUNTRY_REJECT_RE.test(location) && !hasIndiaOrOpenLocationSignal(location)) {
    return false;
  }

  const hasHardCountryScope =
    /\b(remote|located|based)\s+(in\s+)?(united states|usa|us|canada|uk|europe|eu|australia|new zealand|latin america|latam)\b/.test(
      `${location} ${text}`,
    );
  const hasIndiaOrOpenScope =
    hasIndiaOrOpenLocationSignal(`${location} ${text}`) || /\bremote\b/.test(location);

  return !hasHardCountryScope || hasIndiaOrOpenScope;
}

function parseDateToIsoDay(value = "") {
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

function scoreJob(job) {
  const title = `${job.title} ${job.description}`;
  const location = `${job.location} ${job.description}`;
  const ageDays = getAgeDays(job.posted);
  let score = 0;
  const reasons = [];

  if (includesAny(title, JUNIOR_TITLE_TERMS)) {
    score += 35;
    reasons.push("junior-title+35");
  }

  if (hasIndiaOrOpenLocationSignal(location) || /\bremote\b/i.test(location)) {
    score += 25;
    reasons.push("india-location+25");
  }

  if (ageDays !== null && ageDays <= 3) {
    score += 25;
    reasons.push("fresh-3d+25");
  } else if (ageDays !== null && ageDays <= 14) {
    score += 12;
    reasons.push("fresh-14d+12");
  }

  if (/direct|greenhouse|ashby|lever|workable|freshteam|keka|rippling/i.test(job.url || "")) {
    score += 12;
    reasons.push("direct-url-hint+12");
  }

  if (isBlockedJob(job)) {
    score -= 80;
    reasons.push("blocked-noise-80");
  }

  return {
    score,
    reasons,
    ageDays,
  };
}

function normalizeJob(raw) {
  return {
    id: safeText(raw.id || raw.url || `${raw.source}:${raw.company}:${raw.title}`),
    title: safeText(raw.title),
    company: safeText(raw.company),
    location: safeText(raw.location),
    url: safeText(raw.url),
    source: safeText(raw.source),
    query: safeText(raw.query),
    description: safeText(raw.description || "", 700),
    posted: safeText(raw.posted),
  };
}

async function fetchAdzunaIndia() {
  const jobs = [];
  const seen = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    return { skipped: true, reason: "ADZUNA_APP_ID/ADZUNA_APP_KEY missing", jobs };
  }

  for (const query of JUNIOR_QUERIES.slice(0, QUERY_LIMIT)) {
    const params = new URLSearchParams({
      app_id: CONFIG.ADZUNA_APP_ID,
      app_key: CONFIG.ADZUNA_APP_KEY,
      results_per_page: String(RESULT_LIMIT),
      what: query,
      where: "India",
      sort_by: "date",
      "content-type": "application/json",
    });

    try {
      const res = await fetchWithTimeout(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
      );
      const data = await readJsonResponse(res, `AdzunaIndia ${query}`);

      for (const item of data?.results || []) {
        const id = `adzuna:${item.id}`;
        if (!item.id || seen.has(id)) continue;
        seen.add(id);
        jobs.push(
          normalizeJob({
            id,
            title: item.title,
            company: item.company?.display_name || "",
            location: item.location?.display_name || "India",
            url: item.redirect_url,
            source: "AdzunaIndia",
            query,
            description: item.description,
            posted: item.created ? item.created.slice(0, 10) : "",
          }),
        );
      }
    } catch (err) {
      console.error(`AdzunaIndia ${query} failed: ${err.message}`);
    }

    await sleep(300);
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

  for (const query of JUNIOR_QUERIES.slice(0, QUERY_LIMIT)) {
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
        const id = `jooble:${item.id || item.link || `${item.company}:${item.title}`}`;
        if (seen.has(id)) continue;
        seen.add(id);
        jobs.push(
          normalizeJob({
            id,
            title: item.title,
            company: item.company,
            location: item.location || "India",
            url: item.link,
            source: "Jooble",
            query,
            description: item.snippet || item.description || "",
            posted: item.updated ? new Date(item.updated).toISOString().slice(0, 10) : "",
          }),
        );
      }
    } catch (err) {
      console.error(`Jooble ${query} failed: ${err.message}`);
    }

    await sleep(300);
  }

  return { skipped: false, jobs };
}

function decodeHtmlAttr(value = "") {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function relativeAgeToPosted(createdAt = "") {
  const text = normalizeText(createdAt);
  const match = text.match(/(?:about\s+)?(\d+)\s+(hour|day|week|month|year)/);
  if (!match) return "";

  const amount = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(amount)) return "";

  const days =
    unit === "hour"
      ? 0
      : unit === "day"
        ? amount
        : unit === "week"
          ? amount * 7
          : unit === "month"
            ? amount * 30
            : amount * 365;

  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function extractYcJobPostings(html = "") {
  const match = String(html).match(/data-page="([\s\S]*?)"/);
  if (!match) return [];

  try {
    const page = JSON.parse(decodeHtmlAttr(match[1]));
    return Array.isArray(page?.props?.jobPostings) ? page.props.jobPostings : [];
  } catch (_) {
    return [];
  }
}

async function fetchYcIndia() {
  const jobs = [];
  const seen = new Set();

  try {
    const res = await fetchWithTimeout("https://www.ycombinator.com/jobs/location/india", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36",
        Accept: "text/html",
      },
    });
    const html = await res.text();

    if (!res.ok) {
      throw new Error(`YCIndia HTTP ${res.status}: ${safeText(html, 160)}`);
    }

    for (const item of extractYcJobPostings(html)) {
      const id = `yc:${item.id || item.url || `${item.companyName}:${item.title}`}`;
      if (seen.has(id)) continue;
      seen.add(id);

      const location = safeText(item.location || "");
      const description = [
        item.companyOneLiner,
        item.prettyRole,
        item.roleSpecificType,
        item.salaryRange,
        item.minExperience ? `Experience: ${item.minExperience}` : "",
        item.visa ? `Eligibility: ${item.visa}` : "",
        item.companyBatchName ? `YC batch: ${item.companyBatchName}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      jobs.push(
        normalizeJob({
          id,
          title: item.title,
          company: item.companyName,
          location,
          url: item.url ? new URL(item.url, "https://www.ycombinator.com").toString() : "",
          source: "YCIndia",
          query: "yc-india",
          description,
          posted: relativeAgeToPosted(item.createdAt),
        }),
      );
    }
  } catch (err) {
    console.error(`YCIndia failed: ${err.message}`);
  }

  return { skipped: false, jobs };
}

function normalizeWorkAtStartupItem(item = {}) {
  const company =
    item.companyName ||
    item.company_name ||
    item.company?.name ||
    item.startup?.name ||
    item.company ||
    "";
  const title = item.title || item.role || item.name || item.position || "";
  const location =
    item.location ||
    item.locations?.join?.(", ") ||
    item.company?.location ||
    item.startup?.location ||
    "";
  const description = [
    item.description,
    item.descriptionPlain,
    item.companyOneLiner,
    item.company?.one_liner,
    item.startup?.one_liner,
    item.roleType,
    item.roleSpecificType,
    item.jobType,
    item.minExperience ? `Experience: ${item.minExperience}` : "",
    item.experience ? `Experience: ${item.experience}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  const url =
    item.url ||
    item.applyUrl ||
    item.apply_url ||
    item.path ||
    "";

  return normalizeJob({
    id: `workatastartup:${item.id || item.uuid || url || `${company}:${title}`}`,
    title,
    company,
    location,
    url: url ? new URL(url, "https://www.workatastartup.com").toString() : "",
    source: "WorkAtAStartup",
    query: "workatastartup-json",
    description,
    posted: safeText(item.createdAt || item.created_at || item.postedAt || item.updatedAt || "").slice(0, 10),
  });
}

function extractWorkAtStartupJobs(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.jobs)) return data.jobs;
  if (Array.isArray(data?.jobPostings)) return data.jobPostings;
  if (Array.isArray(data?.props?.jobPostings)) return data.props.jobPostings;
  return [];
}

async function fetchWorkAtStartupJson() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://www.workatastartup.com/jobs.json", {
      headers: {
        Accept: "application/json",
      },
    });
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("json")) {
      const body = await res.text();
      return {
        skipped: true,
        reason: `workatastartup jobs.json did not return JSON: HTTP ${res.status}, content-type=${contentType || "unknown"}, body=${safeText(body, 120)}`,
        jobs,
      };
    }

    const data = await readJsonResponse(res, "WorkAtAStartup jobs.json");
    for (const item of extractWorkAtStartupJobs(data)) {
      const job = normalizeWorkAtStartupItem(item);
      if (!job.title || !job.company) continue;
      const text = `${job.title} ${job.location} ${job.description}`;
      if (!includesAny(text, INDIA_TERMS)) continue;
      if (isRestrictedRemoteText(text)) continue;
      jobs.push(job);
    }
  } catch (err) {
    return {
      skipped: true,
      reason: `workatastartup jobs.json failed: ${err.message}`,
      jobs,
    };
  }

  return { skipped: false, jobs };
}

async function fetchRemoteOkGlobal() {
  const jobs = [];
  const seen = new Set();

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api", {
      headers: {
        Accept: "application/json",
      },
    });
    const data = await readJsonResponse(res, "RemoteOK global");

    for (const item of Array.isArray(data) ? data.slice(1) : []) {
      const id = `remoteok-global:${item.id || item.url || `${item.company}:${item.position}`}`;
      if (!item.position || !item.company || seen.has(id)) continue;

      const job = normalizeJob({
        id,
        title: item.position,
        company: item.company,
        location: item.location || "Remote",
        url: item.url || item.apply_url || "",
        source: "RemoteOKGlobal",
        query: "global-remote-india-eligible",
        description: stripHtml([item.tags?.join?.(", "), item.description].filter(Boolean).join(" | ")),
        posted: parseDateToIsoDay(item.date),
      });

      if (!isGlobalRemoteIndiaEligibleLead(job)) continue;
      seen.add(id);
      jobs.push(job);
    }
  } catch (err) {
    return {
      skipped: true,
      reason: `RemoteOK global failed: ${err.message}`,
      jobs,
    };
  }

  return { skipped: false, jobs };
}

async function fetchHimalayasGlobal() {
  const jobs = [];
  const seen = new Set();

  for (const query of JUNIOR_QUERIES.slice(0, QUERY_LIMIT)) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(query)}`,
        {
          headers: {
            Accept: "application/json",
          },
        },
      );
      const data = await readJsonResponse(res, `Himalayas global ${query}`);

      for (const item of data?.jobs || []) {
        const id = `himalayas-global:${item.id || item.slug || `${item.companyName}:${item.title}`}`;
        if (!item.title || !item.companyName || seen.has(id)) continue;

        const location = [
          ...(Array.isArray(item.locationRestrictions) ? item.locationRestrictions : []),
          ...(Array.isArray(item.timezoneRestrictions) ? item.timezoneRestrictions : []),
        ]
          .filter(Boolean)
          .join(", ");

        const job = normalizeJob({
          id,
          title: item.title,
          company: item.companyName,
          location: location || "Remote",
          url: item.applicationLink || (item.slug ? `https://himalayas.app/jobs/${item.slug}` : ""),
          source: "HimalayasGlobal",
          query,
          description: stripHtml(
            [
              item.seniority,
              item.jobType,
              item.categories?.join?.(", "),
              item.description,
            ]
              .filter(Boolean)
              .join(" | "),
          ),
          posted: parseDateToIsoDay(item.publicationDate || item.pubDate),
        });

        if (!isGlobalRemoteIndiaEligibleLead(job)) continue;
        seen.add(id);
        jobs.push(job);
      }
    } catch (err) {
      console.error(`Himalayas global ${query} failed: ${err.message}`);
    }

    await sleep(250);
  }

  return { skipped: false, jobs };
}

async function fetchRemotiveGlobal() {
  const jobs = [];
  const seen = new Set();
  const categories = ["software-dev", "sales", "marketing", "customer-support"];

  for (const category of categories) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}`,
        {
          headers: {
            Accept: "application/json",
          },
        },
      );
      const data = await readJsonResponse(res, `Remotive global ${category}`);

      for (const item of data?.jobs || []) {
        const id = `remotive-global:${item.id || item.url || `${item.company_name}:${item.title}`}`;
        if (!item.title || !item.company_name || seen.has(id)) continue;

        const job = normalizeJob({
          id,
          title: item.title,
          company: item.company_name,
          location: item.candidate_required_location || "Remote",
          url: item.url,
          source: "RemotiveGlobal",
          query: category,
          description: stripHtml([item.tags?.join?.(", "), item.description].filter(Boolean).join(" | ")),
          posted: parseDateToIsoDay(item.publication_date),
        });

        if (!isGlobalRemoteIndiaEligibleLead(job)) continue;
        seen.add(id);
        jobs.push(job);
      }
    } catch (err) {
      console.error(`Remotive global ${category} failed: ${err.message}`);
    }

    await sleep(300);
  }

  return { skipped: false, jobs };
}

function currentHnHiringQuery() {
  const now = new Date();
  return `Ask HN: Who is hiring? (${MONTH_NAMES[now.getUTCMonth()]} ${now.getUTCFullYear()})`;
}

function walkHnComments(node, output = []) {
  for (const child of node?.children || []) {
    output.push(child);
    walkHnComments(child, output);
  }
  return output;
}

function extractHnCompany(text = "") {
  const cleaned = stripHtml(text);
  const firstLine = cleaned.split(/\n| {2,}/).find(Boolean) || cleaned;
  if (!firstLine.includes("|") && !firstLine.includes(" - ")) return "";
  const firstPipe = firstLine.split("|")[0] || "";
  const firstDash = firstLine.split(" - ")[0] || "";
  const candidate = safeText(firstPipe.length <= 80 ? firstPipe : firstDash, 80);
  const cleanedCandidate = candidate
    .replace(/\b(we'?re|hiring|remote|onsite|hybrid|junior|senior)\b/gi, "")
    .trim();

  if (/^(opportunity|looking|role|roles|job|jobs)\b/i.test(cleanedCandidate)) return "";
  return cleanedCandidate;
}

function extractHnTitle(text = "") {
  const cleaned = stripHtml(text);
  const roleMatch = cleaned.match(
    /\b(associate software engineer|junior software engineer|software engineer i|software engineer|backend engineer|frontend engineer|full.?stack engineer|qa engineer|sdet|implementation engineer|product support engineer|sales development representative|business development representative|growth associate|marketing associate)\b/i,
  );
  return roleMatch ? roleMatch[1] : "Startup hiring roles";
}

function extractLinksFromHtml(value = "") {
  const links = new Set();
  for (const match of String(value || "").matchAll(/href=["']([^"']+)["']/gi)) {
    links.add(
      decodeHtmlAttr(match[1])
        .replace(/^https?:\/\/news\.ycombinator\.com\/from\?site=/, "https://"),
    );
  }
  for (const match of String(value || "").matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    links.add(decodeHtmlAttr(match[0]));
  }
  return [...links].filter((url) => /^https?:\/\//i.test(url));
}

function pickHnEvidenceUrl(comment = {}) {
  const links = extractLinksFromHtml(comment.text || "");
  return (
    links.find((url) =>
      /\b(careers?|jobs?|greenhouse|ashby|lever|workable|freshteam|keka|workday|smartrecruiters|recruitee|rippling)\b/i.test(
        url,
      ),
    ) ||
    links[0] ||
    `https://news.ycombinator.com/item?id=${comment.id}`
  );
}

async function fetchHnWhoIsHiring() {
  const jobs = [];
  const query = currentHnHiringQuery();

  try {
    const searchParams = new URLSearchParams({
      tags: "story",
      query,
    });
    const searchRes = await fetchWithTimeout(
      `https://hn.algolia.com/api/v1/search_by_date?${searchParams.toString()}`,
    );
    const searchData = await readJsonResponse(searchRes, "HN WhoIsHiring search");
    const story =
      (searchData.hits || []).find((hit) => normalizeText(hit.title) === normalizeText(query)) ||
      (searchData.hits || []).find((hit) => /ask hn:\s*who is hiring/i.test(hit.title || ""));

    if (!story?.objectID) return { skipped: false, jobs };

    const itemRes = await fetchWithTimeout(`https://hn.algolia.com/api/v1/items/${story.objectID}`);
    const item = await readJsonResponse(itemRes, "HN WhoIsHiring item");

    for (const comment of walkHnComments(item)) {
      const text = stripHtml(comment.text || "");
      const normalized = normalizeText(text);
      if (!text || text.length < 80) continue;
      if (!/\b(remote|india|bengaluru|bangalore|hyderabad|pune|worldwide|global)\b/i.test(text)) {
        continue;
      }
      if (isRestrictedRemoteText(text)) continue;
      if (!/\b(hiring|role|roles|engineer|developer|sales|marketing|growth|support)\b/i.test(text)) {
        continue;
      }

      const company = extractHnCompany(text);
      if (!company || isBlockedCompany(company)) continue;

      jobs.push(
        normalizeJob({
          id: `hn-whoishiring:${comment.id}`,
          title: extractHnTitle(text),
          company,
          location: /\bindia|bengaluru|bangalore|hyderabad|pune/i.test(text)
            ? "India / Remote"
            : "Remote Worldwide",
          url: pickHnEvidenceUrl(comment),
          source: "HNWhoIsHiring",
          query,
          description: text,
          posted: comment.created_at ? comment.created_at.slice(0, 10) : item.created_at?.slice(0, 10),
        }),
      );
    }
  } catch (err) {
    console.error(`HNWhoIsHiring failed: ${err.message}`);
  }

  return { skipped: false, jobs };
}

async function fetchChannels() {
  const channelFetchers = {
    adzunaIndia: fetchAdzunaIndia,
    jooble: fetchJooble,
    ycIndia: fetchYcIndia,
    workAtStartupJson: fetchWorkAtStartupJson,
    hnWhoIsHiring: fetchHnWhoIsHiring,
    remoteOkGlobal: fetchRemoteOkGlobal,
    himalayasGlobal: fetchHimalayasGlobal,
    remotiveGlobal: fetchRemotiveGlobal,
  };
  const output = {};

  for (const channel of CHANNELS) {
    const fetcher = channelFetchers[channel];
    if (!fetcher) continue;
    output[channel] = await fetcher();
  }

  return output;
}

function buildCompanyLeads(jobs) {
  const byCompany = new Map();

  for (const job of jobs) {
    const scored = scoreJob(job);
    if (scored.score < 25) continue;
    const key = companyKey(job.company);
    if (!key) continue;

    const existing =
      byCompany.get(key) || {
        company: job.company,
        key,
        score: 0,
        jobs: 0,
        freshJobs: 0,
        juniorJobs: 0,
        sources: new Set(),
        queries: new Set(),
        sampleJobs: [],
        reasons: new Set(),
      };

    existing.jobs += 1;
    existing.score += Math.max(0, scored.score);
    if (scored.ageDays !== null && scored.ageDays <= 14) existing.freshJobs += 1;
    if (includesAny(`${job.title} ${job.description}`, JUNIOR_TITLE_TERMS)) {
      existing.juniorJobs += 1;
    }
    existing.sources.add(job.source);
    existing.queries.add(job.query);
    for (const reason of scored.reasons) existing.reasons.add(reason);
    existing.sampleJobs.push({
      title: job.title,
      location: job.location,
      source: job.source,
      query: job.query,
      posted: job.posted,
      ageDays: scored.ageDays,
      score: scored.score,
      url: job.url,
    });

    byCompany.set(key, existing);
  }

  return [...byCompany.values()]
    .map((lead) => ({
      ...lead,
      score: Math.round(lead.score + Math.min(35, lead.jobs * 4) + Math.min(35, lead.freshJobs * 8)),
      sources: [...lead.sources],
      queries: [...lead.queries].slice(0, 8),
      reasons: [...lead.reasons].slice(0, 10),
      sampleJobs: lead.sampleJobs
        .sort((a, b) => b.score - a.score)
        .slice(0, 6),
      recommendedAction:
        lead.freshJobs > 0 && lead.juniorJobs > 0
          ? "verify_direct_ats_now"
          : "watch_company_only",
    }))
    .sort((a, b) => {
      if (b.freshJobs !== a.freshJobs) return b.freshJobs - a.freshJobs;
      if (b.juniorJobs !== a.juniorJobs) return b.juniorJobs - a.juniorJobs;
      return b.score - a.score;
    });
}

function buildVerificationQueue(companyLeads) {
  return companyLeads
    .filter((lead) => lead.recommendedAction === "verify_direct_ats_now")
    .slice(0, 80)
    .map((lead) => ({
      company: lead.company,
      score: lead.score,
      freshJobs: lead.freshJobs,
      juniorJobs: lead.juniorJobs,
      sources: lead.sources,
      sampleTitles: lead.sampleJobs.map((job) => job.title).slice(0, 5),
      verifyQueries: [
        `${lead.company} careers`,
        `${lead.company} jobs India`,
        `${lead.company} software engineer I India careers`,
        `${lead.company} associate software engineer careers`,
        `${lead.company} greenhouse ashby lever workday rippling jobs`,
      ],
      nextStep:
        "Find official careers page and ATS slug. Promote nowhere until direct ATS fetch proves fresh India-valid 0-4/open-level roles.",
    }));
}

function writeVerificationQueueText(queue) {
  const outputPath = REPORT_PATH.replace(/\.json$/i, "-verification-queue.txt");
  const lines = [
    "Junior Source Verification Queue",
    "Discovery-only. Do not send these jobs directly.",
    "",
  ];

  for (const [index, item] of queue.entries()) {
    lines.push(
      `${index + 1}. ${item.company} | score=${item.score} | fresh=${item.freshJobs} | junior=${item.juniorJobs} | sources=${item.sources.join(", ")}`,
    );
    lines.push(`   sample: ${item.sampleTitles.join(" | ")}`);
    for (const query of item.verifyQueries.slice(0, 3)) {
      lines.push(`   search: ${query}`);
    }
    lines.push("");
  }

  fs.writeFileSync(outputPath, `${lines.join("\n")}\n`);
  return outputPath;
}

async function main() {
  const channelResults = await fetchChannels();
  const jobs = Object.values(channelResults).flatMap((result) => result.jobs || []);
  const scoredJobs = jobs
    .map((job) => ({ ...job, ...scoreJob(job) }))
    .filter((job) => job.score >= 25)
    .sort((a, b) => b.score - a.score);
  const companyLeads = buildCompanyLeads(jobs);
  const verificationQueue = buildVerificationQueue(companyLeads);
  const verificationQueueTextPath = writeVerificationQueueText(verificationQueue);

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Discovery-only: use API results to find companies to verify via direct careers/ATS. Do not send these jobs directly.",
    channels: CHANNELS,
    queryLimit: QUERY_LIMIT,
    rawJobs: jobs.length,
    scoredJobs: scoredJobs.length,
    channelSummary: Object.fromEntries(
      Object.entries(channelResults).map(([channel, result]) => [
        channel,
        {
          skipped: Boolean(result.skipped),
          reason: result.reason || "",
          jobs: result.jobs?.length || 0,
        },
      ]),
    ),
    topCompanyLeads: companyLeads.slice(0, 50),
    verificationQueue,
    verificationQueueTextPath,
    topJobs: scoredJobs.slice(0, 80),
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  console.log("Junior Source Discovery Leads");
  console.log(`Raw jobs: ${jobs.length}`);
  console.log(`Scored jobs: ${scoredJobs.length}`);
  console.log(`Company leads: ${companyLeads.length}`);
  console.log(`Report: ${REPORT_PATH}`);
  console.log(`Verifier queue: ${verificationQueueTextPath}`);
  console.log("\nTop companies to verify:");
  for (const lead of companyLeads.slice(0, 12)) {
    console.log(
      `- ${lead.company} | ${lead.recommendedAction} | score=${lead.score} | fresh=${lead.freshJobs} | junior=${lead.juniorJobs} | sources=${lead.sources.join(",")}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
