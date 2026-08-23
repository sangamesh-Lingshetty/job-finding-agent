require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  buildUserDecisionQueue,
  classifyExperienceLevel,
  extractRequiredYears,
  getEarlyCareerFit,
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  isPreviewActiveJob,
  isVerifiedLocationEligibleForUser,
  normalizeTerm,
  safeText,
  scorePreviewOpportunity,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyKey,
  companyNameKey,
  slugify,
  titleizeSlug,
} = require("./lib/companySeeds");

const REPORT_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const OUTPUT_JSON =
  process.env.ROLE_FIRST_JUNIOR_REPORT ||
  path.join(REPORT_DIR, "role-first-junior-gold-pipeline-latest.json");
const OUTPUT_MD =
  process.env.ROLE_FIRST_JUNIOR_REPORT_MD ||
  path.join(REPORT_DIR, "role-first-junior-gold-pipeline-latest.md");
const OFFICIAL_BACKTRACE_QUEUE_JSON =
  process.env.ROLE_FIRST_OFFICIAL_BACKTRACE_JSON ||
  path.join(REPORT_DIR, "role-first-official-backtrace-queue-latest.json");
const OFFICIAL_BACKTRACE_QUEUE_MD =
  process.env.ROLE_FIRST_OFFICIAL_BACKTRACE_MD ||
  path.join(REPORT_DIR, "role-first-official-backtrace-queue-latest.md");
const SEED_OUTPUT =
  process.env.ROLE_FIRST_JUNIOR_SEED_OUTPUT ||
  path.join(SEED_DIR, "role-first-junior-direct-ats-candidates.json");
const MANUAL_ROLE_LEADS =
  process.env.ROLE_FIRST_JUNIOR_ROLE_LEADS ||
  path.join(SEED_DIR, "role-first-junior-role-leads.json");

const ROLE_LIMIT = Number(process.env.ROLE_FIRST_JUNIOR_LIMIT || 20);
const ROLE_OFFSET = Number(process.env.ROLE_FIRST_JUNIOR_OFFSET || 0);
const FETCH_TIMEOUT_MS = Number(process.env.ROLE_FIRST_JUNIOR_FETCH_TIMEOUT_MS || 25000);
const COMPANY_TIMEOUT_MS = Number(process.env.ROLE_FIRST_JUNIOR_COMPANY_TIMEOUT_MS || 30000);
const RATE_LIMIT_MS = Number(process.env.ROLE_FIRST_JUNIOR_DELAY_MS || 600);
const MAX_REPORT_JOBS = Number(process.env.ROLE_FIRST_JUNIOR_MAX_REPORT_JOBS || 250);
const INCLUDE_REPORT_INPUTS = process.env.ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS !== "0";
const DISCOVERY_PAGE_LIMIT = Number(process.env.ROLE_FIRST_JUNIOR_DISCOVERY_PAGE_LIMIT || 2);

const TARGET_USER = {
  id: "role-first-junior-gold-software-0-4",
  job_role: process.env.ROLE_FIRST_JUNIOR_ROLE || "Software Engineer",
  keywords:
    process.env.ROLE_FIRST_JUNIOR_KEYWORDS ||
    "software engineer, associate software engineer, software engineer i, sde i, sde 1, backend, frontend, full stack, fullstack, mobile, react native, java, python, javascript, react, node",
  location: process.env.ROLE_FIRST_JUNIOR_LOCATION || "India / Remote",
  experience_level: process.env.ROLE_FIRST_JUNIOR_EXPERIENCE || "0-4 years",
};

const PREVIEW_QUEUE_OPTIONS = {
  freshnessWindow: "preview",
  applyTodayLimit: 5,
  goodBackupLimit: 5,
  exploreOlderLimit: 5,
};

const REPORT_INPUTS = [
  path.join(REPORT_DIR, "radar-scout", "latest.json"),
  path.join(REPORT_DIR, "daily-junior-supply-proof.json"),
  path.join(REPORT_DIR, "junior-public-ats-hunt-latest.json"),
  path.join(REPORT_DIR, "junior-source-discovery-leads.json"),
  path.join(REPORT_DIR, "global-remote-india-leads.json"),
  path.join(REPORT_DIR, "global-remote-india-leads-verification-latest.json"),
  path.join(REPORT_DIR, "junior-source-lead-verification-report.json"),
  path.join(REPORT_DIR, "junior-gold-registry.json"),
];

const SUPPORTED_ATS_TYPES = new Set([
  "ashby",
  "freshteam",
  "greenhouse",
  "keka",
  "kula",
  "lever",
  "oracle_cloud",
  "personio",
  "pyjamahr",
  "recruitee",
  "rippling",
  "smartrecruiters",
  "workable",
  "workday",
]);

const JUNIOR_PROOF_REGEXES = [
  /\bnew\s*grad(?:uate)?\b/i,
  /\bgraduate\s+(?:software\s+)?engineer\b/i,
  /\bassociate\s+(?:software\s+|application\s+)?engineer\b/i,
  /\bjunior\s+(?:software\s+|backend\s+|frontend\s+|full\s*stack\s+|mobile\s+)?(?:engineer|developer)\b/i,
  /\bsoftware\s+engineer\s*(?:i|1)\b/i,
  /\bengineer\s*(?:i|1)\b/i,
  /\bsde\s*-?\s*(?:i|1)\b/i,
  /\bsoftware\s+developer\s+intern(?:ship)?\b/i,
  /\bsoftware\s+engineer\s+intern(?:ship)?\b/i,
  /\b(?:backend|frontend|front\s*end|full\s*stack|fullstack|mobile|product)\s+engineer\s+intern(?:ship)?\b/i,
  /\b(?:software|engineering|developer)\s+intern(?:ship)?\b/i,
  /\btrainee\s+(?:software\s+)?engineer\b/i,
  /\bapprentice\s+(?:software\s+)?engineer\b/i,
  /\bfresher(?:s)?\b/i,
  /\bno\s+experience\s+required\b/i,
  /\b0\s*[-+]\s*1\s+years?\b/i,
  /\b0\s*[-+]\s*2\s+years?\b/i,
  /\b1\s*[-+]\s*3\s+years?\b/i,
  /\b2\s*[-+]\s*4\s+years?\b/i,
  /\b(?:0|1|2|3|4)\+?\s+years?\s+(?:of\s+)?experience\b/i,
  /\b\d{1,2}\+?\s+months?\s+(?:of\s+)?experience\b/i,
];

const SOFTWARE_ROLE_REGEXES = [
  /\bsoftware\s+engineer\b/i,
  /\bsoftware\s+engineering\s+intern(?:ship)?\b/i,
  /\bsoftware\s+engineering\b/i,
  /\bsoftware\s+developer\b/i,
  /\bsoftware\s+developer\s+intern(?:ship)?\b/i,
  /\bweb\s+developer\b/i,
  /\bpython\s+developer\b/i,
  /\bflutter\s+developer\b/i,
  /\bandroid\s+developer\b/i,
  /\breact\s+native\s+developer\b/i,
  /\bbackend\s+(?:engineer|developer)\b/i,
  /\bfront\s*end\s+(?:engineer|developer)\b/i,
  /\bfull\s*stack\s+(?:engineer|developer)\b/i,
  /\bfullstack\s+(?:engineer|developer)\b/i,
  /\bsde\b/i,
  /\bmobile\s+engineer\b/i,
  /\breact\s+native\s+engineer\b/i,
  /\bapplication\s+engineer\b/i,
  /\bproduct\s+engineer\b/i,
  /\bdevops\s+engineer\s*(?:i|1)?\b/i,
  /\bsdet\s*-?\s*(?:i|1)\b/i,
];

const OPEN_LEVEL_SOFTWARE_REGEXES = [
  /\bsoftware\s+engineer\b/i,
  /\bbackend\s+engineer\b/i,
  /\bfront\s*end\s+engineer\b/i,
  /\bfull\s*stack\s+engineer\b/i,
  /\bfullstack\s+engineer\b/i,
  /\bmobile\s+engineer\b/i,
  /\breact\s+native\s+engineer\b/i,
  /\bapplication\s+engineer\b/i,
  /\bproduct\s+engineer\b/i,
];

const SENIOR_OR_MID_REGEXES = [
  /\bsenior\b/i,
  /\bsr\.?\b/i,
  /\bstaff\b/i,
  /\bprincipal\b/i,
  /\blead\b/i,
  /\bmanager\b/i,
  /\bdirector\b/i,
  /\bhead\s+of\b/i,
  /\barchitect\b/i,
  /\bintermediate\b/i,
  /\bmid\s*-?\s*level\b/i,
  /\bmidlevel\b/i,
  /\bsde\s*-?\s*(?:ii|2|iii|3)\b/i,
  /\bsoftware\s+engineer\s*(?:ii|2|iii|3|iv|4)\b/i,
  /\bengineer\s*(?:ii|2|iii|3|iv|4)\b/i,
  /\b[5-9]\+?\s+years?\s+(?:of\s+)?experience\b/i,
  /\b1[0-9]\+?\s+years?\s+(?:of\s+)?experience\b/i,
];

const NON_SOFTWARE_ROLE_REGEXES = [
  /\baccount\s+(?:executive|manager)\b/i,
  /\bbusiness\s+development\b/i,
  /\bsales\b/i,
  /\bmarketing\b/i,
  /\bcustomer\s+(?:success|support|operations)\b/i,
  /\boperations\b/i,
  /\bproduct\s+manager\b/i,
  /\bprogram\s+manager\b/i,
  /\bdesigner\b/i,
  /\bdata\s+analyst\b/i,
  /\bfinancial\s+analyst\b/i,
  /\brisk\s+management\b/i,
  /\bqa\s+tester\b/i,
];

const DOMAIN_MISMATCH_REGEXES = [
  /\bequities\b/i,
  /\bmiddle\s+office\b/i,
  /\bback\s+office\b/i,
  /\binvestor\b/i,
  /\bfund\s+administration\b/i,
  /\bmacro\b/i,
  /\btrading\b/i,
  /\bquant(?:itative)?\b/i,
  /\brisk\s+technology\b/i,
  /\bfinancial\s+engineering\b/i,
  /\bbpm\b/i,
];

const DOMAIN_MISMATCH_COMPANIES = new Set(["point72"]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function normalize(value = "") {
  return normalizeTerm(value).replace(/\s+/g, " ").trim();
}

function cleanSlug(value = "") {
  return String(value || "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "")
    .trim();
}

function candidateIdentity(candidate = {}) {
  if (!candidate?.atsType || !candidate?.atsSlug) return "";
  return `${candidate.atsType}:${candidate.atsSlug}`.toLowerCase();
}

function normalizeAtsSlugForCompare(value = "") {
  return safeText(value)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "")
    .trim();
}

function atsSlugHost(value = "") {
  const raw = normalizeAtsSlugForCompare(value);
  if (!raw) return "";
  const firstPart = raw.split("|")[0];
  return firstPart.replace(/\/.*$/, "");
}

function candidateMatchesKnownCompany(candidate = {}, company = {}) {
  if (!candidate?.atsType || !candidate?.atsSlug || candidate.atsType !== company.atsType) {
    return false;
  }

  const candidateSlug = normalizeAtsSlugForCompare(candidate.atsSlug);
  const companySlug = normalizeAtsSlugForCompare(company.atsSlug);
  if (!candidateSlug || !companySlug) return false;
  if (candidateSlug === companySlug) return true;

  const candidateHost = atsSlugHost(candidateSlug);
  const companyHost = atsSlugHost(companySlug);
  return Boolean(candidateHost && companyHost && candidateHost === companyHost);
}

function leadMatchesKnownCompany(lead = {}, company = {}) {
  const leadName = companyNameKey({ name: lead.company || "" });
  const companyName = companyNameKey(company);
  if (leadName && companyName && leadName === companyName) return true;

  const leadUrlHost = atsSlugHost(lead.url || "");
  const companyHost = atsSlugHost(company.atsSlug || company.careersUrl || "");
  return Boolean(leadUrlHost && companyHost && leadUrlHost === companyHost);
}

function findKnownRadarCompanyForCandidate(lead = {}, candidate = {}) {
  const companies = PRODUCT_COMPANY_WATCHLIST.filter(
    (company) => company.atsType && company.atsType !== "unknown" && company.atsSlug,
  );

  return (
    companies.find(
      (company) =>
        candidateMatchesKnownCompany(candidate, company) &&
        leadMatchesKnownCompany(lead, company),
    ) ||
    companies.find((company) => candidateMatchesKnownCompany(candidate, company)) ||
    companies.find((company) => leadMatchesKnownCompany(lead, company)) ||
    null
  );
}

function findKnownRadarCompanyForLead(lead = {}) {
  return PRODUCT_COMPANY_WATCHLIST.find((company) => leadMatchesKnownCompany(lead, company)) || null;
}

function addCandidate(map, atsType, atsSlug, evidence, source) {
  const type = safeText(atsType);
  const slug = safeText(atsSlug).replace(/\/$/, "");
  if (!SUPPORTED_ATS_TYPES.has(type) || !slug) return;
  if (["embed", "job_board", "jobs", "careers", "application"].includes(slug.toLowerCase())) return;
  if (isInfrastructureHost(atsSlugHost(slug))) return;

  const candidate = {
    atsType: type,
    atsSlug: cleanSlug(slug),
    evidence: safeText(evidence, 240),
    source,
  };
  const key = candidateIdentity(candidate);
  if (!map.has(key)) map.set(key, candidate);
}

function detectAtsCandidatesFromText(text = "", source = "text") {
  const candidates = new Map();
  const haystack = String(text || "");
  const patterns = [
    { atsType: "greenhouse", regex: /boards-api\.greenhouse\.io\/v1\/boards\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /job-boards\.greenhouse\.io\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /boards\.greenhouse\.io\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /greenhouse\.io\/embed\/job_board\?for=([^&"'\s]+)/gi },
    { atsType: "ashby", regex: /api\.ashbyhq\.com\/posting-api\/job-board\/([^/\s"'?&]+)/gi },
    { atsType: "ashby", regex: /jobs\.ashbyhq\.com\/([^/\s"'?&]+)/gi },
    { atsType: "lever", regex: /api\.lever\.co\/v0\/postings\/([^/\s"'?&]+)/gi },
    { atsType: "lever", regex: /jobs\.lever\.co\/([^/\s"'?&]+)/gi },
    { atsType: "workable", regex: /apply\.workable\.com\/([^/\s"'?&]+)/gi },
    { atsType: "recruitee", regex: /https?:\/\/([^.\s"'/?]+)\.recruitee\.com/gi },
    { atsType: "smartrecruiters", regex: /api\.smartrecruiters\.com\/v1\/companies\/([^/\s"'?&]+)\/postings/gi },
    { atsType: "smartrecruiters", regex: /jobs\.smartrecruiters\.com\/([^/\s"'?&]+)/gi },
    { atsType: "personio", regex: /https?:\/\/([^/\s"']+\.jobs\.personio\.de)(?:\/xml|\/job\/[^"'\s<>]*)?/gi },
    { atsType: "freshteam", regex: /https?:\/\/([^/\s"']+\.freshteam\.com)\/jobs(?:[/?#][^"'\s<>]*)?/gi },
    { atsType: "keka", regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers(?:[/?#][^"'\s<>]*)?/gi },
    { atsType: "kula", regex: /https?:\/\/careers\.kula\.ai\/([a-z0-9-]+)(?:\/\d+)?(?:[/?#][^\s"']*)?/gi },
    { atsType: "rippling", regex: /https?:\/\/ats\.rippling\.com\/([^/\s"'?#]+)\/jobs(?:\/[0-9a-f-]+)?(?:[?#][^\s"']*)?/gi },
    { atsType: "workday", regex: /https?:\/\/([^/\s"']*myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/\s"'?#]+)/gi },
    { atsType: "oracle_cloud", regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[^/\s"']+\/sites\/([^/\s"'?#]+)/gi },
    { atsType: "oracle_cloud", regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmRestApi\/resources\/[^"'\s<>]+?siteNumber(?:=|%3D)([^,&"'\s<>%]+)/gi },
  ];

  for (const pattern of patterns) {
    for (const match of haystack.matchAll(pattern.regex)) {
      if (pattern.atsType === "workday") {
        const host = decodeURIComponent(match[1]).replace(/^https?:\/\//, "");
        const tenant = host.split(".")[0];
        const site = decodeURIComponent(match[2] || "External");
        addCandidate(candidates, "workday", `${host}|${tenant}|${site}`, match[0], source);
      } else if (pattern.atsType === "oracle_cloud") {
        const host = decodeURIComponent(match[1]).replace(/^https?:\/\//, "");
        const site = decodeURIComponent(match[2] || "CX");
        addCandidate(candidates, "oracle_cloud", `${host}|${site}`, match[0], source);
      } else {
        addCandidate(candidates, pattern.atsType, decodeURIComponent(match[1]), match[0], source);
      }
    }
  }

  return [...candidates.values()];
}

function isDirectAtsUrl(url = "") {
  return detectAtsCandidatesFromText(url, "url").length > 0;
}

function decodeHtmlEntities(value = "") {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function canonicalHttpUrl(value = "", baseUrl = "") {
  const decoded = decodeHtmlEntities(value).trim();
  if (!decoded || /^(?:mailto|tel|javascript):/i.test(decoded)) return "";

  try {
    const url = new URL(decoded, baseUrl || undefined);
    if (!/^https?:$/i.test(url.protocol)) return "";
    url.hash = "";

    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ["ref", "source", "trk", "via"].includes(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }

    return url.toString();
  } catch (_) {
    return "";
  }
}

function urlHost(value = "") {
  try {
    return new URL(value).host.replace(/^www\./i, "").toLowerCase();
  } catch (_) {
    return "";
  }
}

function isBoardOrSocialHost(host = "") {
  return [
    /(?:^|\.)wellfound\.com$/i,
    /(?:^|\.)angel\.co$/i,
    /(?:^|\.)cutshort\.io$/i,
    /(?:^|\.)adzuna\./i,
    /(?:^|\.)remoteok\.com$/i,
    /(?:^|\.)remotive\.com$/i,
    /(?:^|\.)himalayas\.app$/i,
    /(?:^|\.)linkedin\.com$/i,
    /(?:^|\.)twitter\.com$/i,
    /(?:^|\.)x\.com$/i,
    /(?:^|\.)facebook\.com$/i,
    /(?:^|\.)instagram\.com$/i,
    /(?:^|\.)youtube\.com$/i,
    /(?:^|\.)github\.com$/i,
    /(?:^|\.)google\./i,
    /(?:^|\.)crunchbase\.com$/i,
  ].some((regex) => regex.test(host));
}

function isInfrastructureHost(host = "") {
  return /^(?:cdn|static|assets|images|img|media|files|storage)\./i.test(host);
}

function looksLikeAssetUrl(url = "") {
  return /\.(?:css|js|mjs|png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|webm|woff2?|ttf)(?:[?#]|$)/i.test(
    url,
  );
}

function extractHrefUrls(html = "", baseUrl = "") {
  const urls = new Set();
  const text = String(html || "");
  const patterns = [
    /\bhref\s*=\s*["']([^"']+)["']/gi,
    /\b(?:url|href|applyUrl|applicationUrl|absolute_url)["']?\s*[:=]\s*["'](https?:\/\/[^"']+)["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const url = canonicalHttpUrl(match[1], baseUrl);
      if (!url || looksLikeAssetUrl(url)) continue;
      urls.add(url);
    }
  }

  return [...urls];
}

function extractWellfoundCompanyPages(html = "", baseUrl = "") {
  const urls = new Set();

  for (const href of extractHrefUrls(html, baseUrl)) {
    let url;
    try {
      url = new URL(href);
    } catch (_) {
      continue;
    }

    if (!/(?:^|\.)wellfound\.com$/i.test(url.host)) continue;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "company" || !parts[1]) continue;

    urls.add(`https://wellfound.com/company/${parts[1]}/jobs`);
  }

  return [...urls].slice(0, 4);
}

function extractOfficialDiscoveryUrls(html = "", baseUrl = "", lead = {}) {
  const urls = new Set();
  const sourceHost = urlHost(baseUrl);
  const companyKeyPart = companyNameKey({ name: lead.company || "" }).replace(/-/g, "");

  for (const href of extractHrefUrls(html, baseUrl)) {
    const host = urlHost(href);
    if (!host || host === sourceHost || isBoardOrSocialHost(host) || isInfrastructureHost(host)) {
      continue;
    }

    const pathname = new URL(href).pathname.toLowerCase();
    const hostKey = host.replace(/[^a-z0-9]/g, "");
    const isCareerLike = /careers?|jobs?|join-us|work-with-us|open-roles|openings|positions/.test(
      pathname,
    );
    const isLikelyCompanyHost = companyKeyPart && hostKey.includes(companyKeyPart.slice(0, 8));
    if (!isCareerLike && !isLikelyCompanyHost && !isDirectAtsUrl(href)) continue;

    urls.add(href);
  }

  return [...urls].slice(0, 8);
}

function buildOfficialSearchQueries(lead = {}) {
  const company = safeText(lead.company, 120);
  const title = safeText(lead.title, 160);
  if (!company) return [];

  const queries = [
    `"${company}" careers "${title}"`,
    `"${company}" jobs "${title}"`,
    `"${company}" "${title}" "India"`,
    `"${company}" software engineer careers India remote`,
    `"${company}" Greenhouse jobs`,
    `"${company}" Lever jobs`,
    `"${company}" Ashby jobs`,
    `"${company}" Workable jobs`,
  ];

  return [...new Set(queries.filter((query) => !query.includes('""')))].slice(0, 8);
}

function includesAny(text, regexes) {
  return regexes.some((regex) => regex.test(text));
}

function hasSoftwareRoleSignal(lead = {}) {
  const title = safeText(lead.title);
  const company = normalize(lead.company);
  const text = `${title} ${safeText(lead.description, 500)}`;
  if (DOMAIN_MISMATCH_COMPANIES.has(company)) return false;
  if (includesAny(title, DOMAIN_MISMATCH_REGEXES)) return false;
  if (includesAny(title, NON_SOFTWARE_ROLE_REGEXES) && !includesAny(title, SOFTWARE_ROLE_REGEXES)) {
    return false;
  }
  return includesAny(text, SOFTWARE_ROLE_REGEXES);
}

function hasInputJuniorProof(lead = {}) {
  const text = `${safeText(lead.title)} ${safeText(lead.description, 1200)}`;
  return includesAny(text, JUNIOR_PROOF_REGEXES);
}

function hasSeniorOrMidSignal(lead = {}) {
  const text = `${safeText(lead.title)} ${safeText(lead.description, 1200)}`;
  return includesAny(text, SENIOR_OR_MID_REGEXES);
}

function hasVerifiedPlatformJuniorDeveloperTitle(lead = {}) {
  const title = safeText(lead.title);
  return includesAny(title, [
    /\bsde\s*-?\s*(?:i|1)?\s*intern(?:ship)?\b/i,
    /\bfull\s*stack\s+sde\s+intern(?:ship)?\b/i,
    /\binternship\s+full\s*stack\s+engineer\b/i,
    /\b(?:web|python|flutter|android|react\s+native)\s+developer\s+intern(?:ship)?\b/i,
  ]);
}

function hasJuniorMonthsProof(text = "") {
  for (const match of String(text || "").matchAll(/\b(\d{1,2})\+?\s+months?\s+(?:of\s+)?experience\b/gi)) {
    const months = Number(match[1]);
    if (Number.isFinite(months) && months <= 48) return true;
  }
  return false;
}

function isOpenLevelDirectSoftwareLead(lead = {}) {
  const title = safeText(lead.title);
  return isDirectAtsUrl(lead.url) && includesAny(title, OPEN_LEVEL_SOFTWARE_REGEXES);
}

function isRoleFirstJuniorLead(lead = {}) {
  if (!lead?.title || !lead?.url) return false;
  if (hasSeniorOrMidSignal(lead)) return false;
  if (hasVerifiedPlatformJuniorDeveloperTitle(lead)) return true;
  if (!hasSoftwareRoleSignal(lead)) return false;
  if (hasInputJuniorProof(lead)) return true;
  return isOpenLevelDirectSoftwareLead(lead);
}

function hasHardJuniorProof(job = {}) {
  const title = safeText(job.title);
  const text = `${title} ${safeText(job.description, 5000)}`;
  const years = extractRequiredYears(job);
  const level = classifyExperienceLevel(job);
  const earlyFit = getEarlyCareerFit(job, TARGET_USER);

  if (includesAny(title, SENIOR_OR_MID_REGEXES)) return false;
  if (hasJuniorMonthsProof(text)) return true;
  if (["senior", "manager", "lead", "mid"].includes(level)) return false;
  if (years.min !== null && years.min >= 5) return false;
  if (level === "early" || earlyFit?.matched) return true;
  if (includesAny(text, JUNIOR_PROOF_REGEXES)) return true;
  if (years.min !== null && years.min <= 4) {
    if (years.max === null) return years.min <= 3;
    return years.max <= 4;
  }
  return false;
}

function normalizeLead(raw = {}, sourceFile = "", sourcePath = "") {
  const title = safeText(raw.title || raw.jobTitle || raw.position || raw.name, 180);
  const company = safeText(
    raw.company || raw.companyName || raw.organization || raw.employer || raw.company_name,
    120,
  );
  const url = safeText(
    raw.url || raw.applyUrl || raw.apply_url || raw.jobUrl || raw.job_url || raw.absolute_url,
    500,
  );
  if (!title || !url) return null;

  return {
    title,
    company,
    location: safeText(raw.location || raw.locations || raw.workplace || "", 180),
    posted: safeText(raw.posted || raw.postedAt || raw.created_at || raw.first_published || "", 80),
    description: safeText(raw.description || raw.summary || raw.content || raw.why || "", 2000),
    score: Number(raw.score || raw.previewScore || 0),
    source: safeText(raw.source || raw.channel || path.basename(sourceFile), 120),
    sourceFile: sourceFile ? path.relative(process.cwd(), sourceFile) : "manual",
    sourcePath,
    url,
  };
}

function collectJobLikeObjects(node, sourceFile, output, sourcePath = "$", depth = 0) {
  if (!node || depth > 8 || output.length >= MAX_REPORT_JOBS) return;

  if (Array.isArray(node)) {
    node.forEach((item, index) =>
      collectJobLikeObjects(item, sourceFile, output, `${sourcePath}[${index}]`, depth + 1),
    );
    return;
  }

  if (typeof node !== "object") return;

  const lead = normalizeLead(node, sourceFile, sourcePath);
  if (lead) output.push(lead);

  for (const [key, value] of Object.entries(node)) {
    if (["description", "content", "html"].includes(key)) continue;
    collectJobLikeObjects(value, sourceFile, output, `${sourcePath}.${key}`, depth + 1);
  }
}

function leadKey(lead = {}) {
  return normalize(lead.url) || `${normalize(lead.company)}:${normalize(lead.title)}`;
}

function getLeadAgeDays(lead = {}) {
  if (Number.isFinite(Number(lead.ageDays))) return Number(lead.ageDays);
  const posted = safeText(lead.posted);
  if (!/^\d{4}-\d{2}-\d{2}/.test(posted)) return null;
  const postedTime = new Date(`${posted.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(postedTime)) return null;
  return Math.floor((Date.now() - postedTime) / 86400000);
}

function scoreLeadForInspection(lead = {}) {
  let score = 0;
  const ageDays = getLeadAgeDays(lead);
  if (hasInputJuniorProof(lead)) score += 60;
  if (isDirectAtsUrl(lead.url)) score += 35;
  if (/india|bengaluru|bangalore|pune|hyderabad|gurugram|gurgaon|noida|remote/i.test(lead.location)) {
    score += 20;
  }
  if (lead.score) score += Math.min(20, Math.round(Number(lead.score) / 5));
  if (ageDays !== null && ageDays <= 2) score += 40;
  else if (ageDays !== null && ageDays <= 7) score += 30;
  else if (ageDays !== null && ageDays <= 20) score += 15;
  else if (ageDays !== null && ageDays <= 45) score += 5;
  else if (ageDays !== null && ageDays > 120) score -= 90;
  else if (ageDays !== null && ageDays > 45) score -= 35;
  if (/remoteok|remotive|wellfound|yc|himalayas/i.test(`${lead.source} ${lead.sourceFile}`)) {
    score += 5;
  }
  return score;
}

function loadManualRoleLeads() {
  const data = readJson(MANUAL_ROLE_LEADS);
  if (!data) return [];
  const rows = Array.isArray(data) ? data : data.leads || data.jobs || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => normalizeLead(row, MANUAL_ROLE_LEADS, "$")).filter(Boolean);
}

function loadRoleLeads() {
  const leads = [...loadManualRoleLeads()];

  if (INCLUDE_REPORT_INPUTS) {
    for (const filePath of REPORT_INPUTS) {
      const data = readJson(filePath);
      if (!data || data.error) continue;
      collectJobLikeObjects(data, filePath, leads);
    }
  }

  const byKey = new Map();
  for (const lead of leads) {
    if (!isRoleFirstJuniorLead(lead)) continue;
    const key = leadKey(lead);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, {
      ...lead,
      inspectionScore: scoreLeadForInspection(lead),
    });
  }

  return [...byKey.values()].sort((left, right) => {
    if (right.inspectionScore !== left.inspectionScore) {
      return right.inspectionScore - left.inspectionScore;
    }
    return String(right.posted || "").localeCompare(String(left.posted || ""));
  });
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "NextOfferBot/5.0 RoleFirstJuniorGoldPipeline",
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchCompanyJobsWithTimeout(company) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company),
      new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(`company_fetch_timeout_${COMPANY_TIMEOUT_MS}ms`)),
          COMPANY_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractApplyLinks(html = "", baseUrl = "") {
  const urls = new Set();
  const patterns = [
    /href=["']([^"']+)["'][^>]*(?:apply|application|job)/gi,
    /(?:applyUrl|applicationUrl|absolute_url)["']?\s*[:=]\s*["']([^"']+)["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of String(html || "").matchAll(pattern)) {
      try {
        const url = new URL(match[1], baseUrl).toString();
        if (isDirectAtsUrl(url)) urls.add(url);
      } catch (_) {
        continue;
      }
    }
  }

  return [...urls].slice(0, 4);
}

function addDetectedCandidates(candidates, detected = []) {
  for (const candidate of detected) {
    candidates.set(candidateIdentity(candidate), candidate);
  }
}

async function inspectDiscoveryPage({
  candidates,
  evidence,
  companyPages,
  officialDiscoveryUrls,
  inputUrl,
  lead,
  source,
}) {
  try {
    const response = await fetchWithTimeout(inputUrl);
    const finalUrl = response.url || inputUrl;
    const contentType = response.headers.get("content-type") || "";
    const html = /text|html|json/i.test(contentType) ? await response.text() : "";

    evidence.push({
      inputUrl,
      finalUrl,
      status: response.status,
      source,
    });

    addDetectedCandidates(candidates, [
      ...detectAtsCandidatesFromText(finalUrl, `${source}-final-url`),
      ...detectAtsCandidatesFromText(html, `${source}-html`),
    ]);

    for (const applyUrl of extractApplyLinks(html, finalUrl)) {
      addDetectedCandidates(
        candidates,
        detectAtsCandidatesFromText(applyUrl, `${source}-apply-link`),
      );
    }

    for (const companyPage of extractWellfoundCompanyPages(html, finalUrl)) {
      companyPages.add(companyPage);
    }

    for (const url of extractOfficialDiscoveryUrls(html, finalUrl, lead)) {
      officialDiscoveryUrls.add(url);
    }
  } catch (error) {
    evidence.push({
      inputUrl,
      finalUrl: "",
      status: 0,
      source,
      error: error.message,
    });
  }
}

async function collectCandidatesFromRoleUrl(lead) {
  const candidates = new Map();
  const evidence = [];
  const companyPages = new Set();
  const officialDiscoveryUrls = new Set();

  addDetectedCandidates(candidates, detectAtsCandidatesFromText(lead.url, "role-input-url"));

  await inspectDiscoveryPage({
    candidates,
    evidence,
    companyPages,
    officialDiscoveryUrls,
    inputUrl: lead.url,
    lead,
    source: "role-url",
  });

  for (const companyPage of [...companyPages].slice(0, DISCOVERY_PAGE_LIMIT)) {
    await inspectDiscoveryPage({
      candidates,
      evidence,
      companyPages,
      officialDiscoveryUrls,
      inputUrl: companyPage,
      lead,
      source: "company-board-page",
    });
  }

  let discoveryIndex = 0;
  while (
    discoveryIndex < DISCOVERY_PAGE_LIMIT &&
    discoveryIndex < officialDiscoveryUrls.size
  ) {
    const inputUrl = [...officialDiscoveryUrls][discoveryIndex];
    discoveryIndex += 1;
    await inspectDiscoveryPage({
      candidates,
      evidence,
      companyPages,
      officialDiscoveryUrls,
      inputUrl,
      lead,
      source: "official-discovery-page",
    });
  }

  return {
    candidates: [...candidates.values()],
    evidence,
    companyPages: [...companyPages],
    officialDiscoveryUrls: [...officialDiscoveryUrls],
  };
}

function summarizeJob(job) {
  const freshness = getFreshnessInfo(job);
  const location = getLocationFit(job, TARGET_USER);
  const preview = scorePreviewOpportunity(job, TARGET_USER, { skipFresh: true });
  const years = extractRequiredYears(job);
  const profileRejection = getProfileRejectionReason(job, TARGET_USER, { skipFresh: true });
  const deliveryRejection = getProfileRejectionReason(job, TARGET_USER);

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    posted: job.posted || "",
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    locationStatus: location.status,
    experience: classifyExperienceLevel(job),
    requiredYears: years,
    hardJuniorProof: hasHardJuniorProof(job),
    previewScore: preview.score,
    previewTier: preview.tier,
    rejectionReason: isPreviewActiveJob(job) ? profileRejection : "stale",
    deliveryRejectionReason: deliveryRejection,
    url: job.url,
  };
}

function summarizeQueue(queue) {
  const pick = (items = []) =>
    items.map((item) => ({
      title: item.job.title,
      company: item.job.company,
      location: item.job.location,
      posted: item.job.posted || "",
      score: item.score,
      roleMatch: item.roleMatch,
      locationStatus: item.locationStatus,
      hardJuniorProof: hasHardJuniorProof(item.job),
      url: item.job.url,
    }));

  return {
    totalQualified: queue.totalQualified || 0,
    applyToday: pick(queue.applyToday),
    goodBackup: pick(queue.goodBackup),
    exploreOlder: pick(queue.exploreOlder),
    verifiedWeb: pick(queue.verifiedWeb),
    rejects: queue.rejects || {},
  };
}

function decideCandidate(stats) {
  if (stats.trustedPreviewJunior > 0) return "gold_role_producer";
  if (stats.previewProfileMatches > 0) return "watch_open_level_profile_match";
  if (stats.staleTrustedJunior > 0) return "watch_stale_junior_producer";
  if (stats.previewActiveStrictIndia > 0) return "reject_no_0_4_profile_match";
  if (stats.strictIndia > 0) return "reject_stale_or_outside_preview_window";
  if (stats.radarJobs > 0) return "reject_no_strict_india";
  if (stats.directJobs > 0) return "reject_no_relevant_radar_roles";
  return "reject_empty_or_dead_ats";
}

function roleUrlLooksLikeJob(lead = {}, job = {}) {
  const leadUrl = normalize(lead.url);
  const jobUrl = normalize(job.url);
  const leadTitle = normalize(lead.title);
  const jobTitle = normalize(job.title);

  if (leadUrl && jobUrl && (leadUrl === jobUrl || leadUrl.includes(jobUrl) || jobUrl.includes(leadUrl))) {
    return true;
  }
  return Boolean(leadTitle && jobTitle && (leadTitle === jobTitle || jobTitle.includes(leadTitle)));
}

async function inspectAtsCandidate(lead, candidate) {
  const knownCompany = findKnownRadarCompanyForCandidate(lead, candidate);
  const company = {
    ...(knownCompany || {}),
    name: knownCompany?.name || lead.company || titleizeSlug(candidate.atsSlug.split("|")[0]),
    atsType: knownCompany?.atsType || candidate.atsType,
    atsSlug: knownCompany?.atsSlug || candidate.atsSlug,
    careersUrl: knownCompany?.careersUrl || "",
    priority: knownCompany?.priority || 1,
    registryStatus: knownCompany?.registryStatus || "candidate",
    indiaHiring: knownCompany?.indiaHiring || "verified",
    remoteIndiaConfidence: knownCompany?.remoteIndiaConfidence || "medium",
    remotePolicy: knownCompany?.remotePolicy || "india_only_until_verified",
  };

  try {
    const directJobs = await fetchCompanyJobsWithTimeout(company);
    const radarJobs = directJobs.filter(isRadarCandidate);
    const strictIndiaJobs = radarJobs.filter((job) =>
      isVerifiedLocationEligibleForUser(job, TARGET_USER),
    );
    const previewActiveStrictIndia = strictIndiaJobs.filter(isPreviewActiveJob);
    const previewProfileMatches = previewActiveStrictIndia.filter(
      (job) => !getProfileRejectionReason(job, TARGET_USER, { skipFresh: true }),
    );
    const trustedPreviewJunior = previewProfileMatches.filter(hasHardJuniorProof);
    const staleTrustedJunior = strictIndiaJobs.filter(
      (job) =>
        !isPreviewActiveJob(job) &&
        !getProfileRejectionReason(job, TARGET_USER, { skipFresh: true }) &&
        hasHardJuniorProof(job),
    );
    const exactRoleMatches = strictIndiaJobs.filter((job) => roleUrlLooksLikeJob(lead, job));
    const queue = buildUserDecisionQueue(radarJobs, TARGET_USER, PREVIEW_QUEUE_OPTIONS);

    const stats = {
      directJobs: directJobs.length,
      radarJobs: radarJobs.length,
      strictIndia: strictIndiaJobs.length,
      previewActiveStrictIndia: previewActiveStrictIndia.length,
      previewProfileMatches: previewProfileMatches.length,
      trustedPreviewJunior: trustedPreviewJunior.length,
      staleTrustedJunior: staleTrustedJunior.length,
      exactRoleMatches: exactRoleMatches.length,
      queueQualified: queue.totalQualified || 0,
    };

    return {
      company: company.name,
      atsType: candidate.atsType,
      atsSlug: company.atsSlug,
      candidate: {
        ...candidate,
        resolvedAtsSlug: company.atsSlug,
        resolvedFromRadar: Boolean(knownCompany),
      },
      stats,
      decision: decideCandidate(stats),
      queue: summarizeQueue(queue),
      trustedVisibleJobs: trustedPreviewJunior
        .map(summarizeJob)
        .sort((left, right) => right.previewScore - left.previewScore)
        .slice(0, 8),
      staleJuniorJobs: staleTrustedJunior.map(summarizeJob).slice(0, 5),
      exactRoleMatches: exactRoleMatches.map(summarizeJob).slice(0, 5),
      samplePreviewProfileMatches: previewProfileMatches.map(summarizeJob).slice(0, 8),
    };
  } catch (error) {
    return {
      company: company.name,
      atsType: candidate.atsType,
      atsSlug: company.atsSlug,
      candidate: {
        ...candidate,
        resolvedAtsSlug: company.atsSlug,
        resolvedFromRadar: Boolean(knownCompany),
      },
      stats: {
        directJobs: 0,
        radarJobs: 0,
        strictIndia: 0,
        previewActiveStrictIndia: 0,
        previewProfileMatches: 0,
        trustedPreviewJunior: 0,
        staleTrustedJunior: 0,
        exactRoleMatches: 0,
        queueQualified: 0,
      },
      decision: "reject_fetch_error",
      error: error.message,
      queue: summarizeQueue({}),
      trustedVisibleJobs: [],
      staleJuniorJobs: [],
      exactRoleMatches: [],
      samplePreviewProfileMatches: [],
    };
  }
}

function pickBestInspection(inspections = []) {
  return inspections.sort((left, right) => {
    if (right.stats.trustedPreviewJunior !== left.stats.trustedPreviewJunior) {
      return right.stats.trustedPreviewJunior - left.stats.trustedPreviewJunior;
    }
    if (right.stats.previewProfileMatches !== left.stats.previewProfileMatches) {
      return right.stats.previewProfileMatches - left.stats.previewProfileMatches;
    }
    if (right.stats.strictIndia !== left.stats.strictIndia) {
      return right.stats.strictIndia - left.stats.strictIndia;
    }
    return right.stats.directJobs - left.stats.directJobs;
  })[0] || null;
}

async function inspectRoleLead(lead) {
  const { candidates, evidence, companyPages, officialDiscoveryUrls } =
    await collectCandidatesFromRoleUrl(lead);
  if (!candidates.length) {
    return {
      lead,
      evidence,
      companyPages,
      officialDiscoveryUrls,
      candidates: [],
      inspections: [],
      best: null,
      decision: "reject_no_direct_ats_from_role_url",
    };
  }

  const inspections = [];
  for (const candidate of candidates.slice(0, 4)) {
    inspections.push(await inspectAtsCandidate(lead, candidate));
    await sleep(Math.max(150, Math.floor(RATE_LIMIT_MS / 2)));
  }

  const best = pickBestInspection(inspections);
  return {
    lead,
    evidence,
    companyPages,
    officialDiscoveryUrls,
    candidates,
    inspections,
    best,
    decision: best?.decision || "reject_no_verified_direct_source",
  };
}

function loadKnownProducerKeys(excludeFile = "") {
  const keys = new Set();

  for (const company of PRODUCT_COMPANY_WATCHLIST) {
    keys.add(companyNameKey(company));
    keys.add(companyKey(company));
  }

  if (!fs.existsSync(SEED_DIR)) return keys;

  for (const fileName of fs.readdirSync(SEED_DIR)) {
    if (!fileName.endsWith(".json")) continue;
    const filePath = path.join(SEED_DIR, fileName);
    if (path.resolve(filePath) === path.resolve(excludeFile)) continue;
    const rows = readJson(filePath);
    if (!Array.isArray(rows)) continue;

    for (const row of rows) {
      keys.add(companyNameKey(row));
      keys.add(companyKey(row));
    }
  }

  return new Set([...keys].filter(Boolean));
}

function buildSeedCandidatesFromResults(results = [], knownKeys = new Set()) {
  const rows = [];
  const seen = new Set();

  for (const result of results) {
    const best = result.best || result;
    if (best.decision !== "gold_role_producer") continue;

    const row = {
      name: best.company || result.lead?.company || titleizeSlug(best.atsSlug || ""),
      atsType: best.atsType,
      atsSlug: best.atsSlug,
      careersUrl: "",
      priority: 1,
      remoteIndiaConfidence: "medium",
      registryStatus: "candidate",
      indiaHiring: "verified",
      remotePolicy: "india_only_until_verified",
      seedSource: "role-first-junior-gold-pipeline",
      discoveryEvidence:
        result.lead?.url ||
        best.trustedVisibleJobs?.[0]?.url ||
        best.exactRoleMatches?.[0]?.url ||
        "",
      proofTitle:
        best.trustedVisibleJobs?.[0]?.title ||
        best.exactRoleMatches?.[0]?.title ||
        result.lead?.title ||
        "",
      proofPosted:
        best.trustedVisibleJobs?.[0]?.posted ||
        best.exactRoleMatches?.[0]?.posted ||
        result.lead?.posted ||
        "",
      candidateSlug: slugify(best.company || result.lead?.company || best.atsSlug || ""),
    };
    const key = companyKey(row) || candidateIdentity(row);
    const nameKey = companyNameKey(row);
    if (!key || seen.has(key) || knownKeys.has(key) || knownKeys.has(nameKey)) continue;
    seen.add(key);
    rows.push(row);
  }

  return rows;
}

function mergeSeedRows(existingRows = [], newRows = []) {
  const byKey = new Map();
  for (const row of [...existingRows, ...newRows]) {
    const key = companyKey(row) || candidateIdentity(row);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, row);
  }
  return [...byKey.values()].sort((left, right) => {
    if ((left.priority || 9) !== (right.priority || 9)) {
      return (left.priority || 9) - (right.priority || 9);
    }
    return String(left.name || "").localeCompare(String(right.name || ""));
  });
}

function buildSummary(roleLeads, inspectedResults, seedRows, newSeedRows) {
  const decisions = inspectedResults.reduce((acc, result) => {
    acc[result.decision] = (acc[result.decision] || 0) + 1;
    return acc;
  }, {});

  return {
    roleLeadsFound: roleLeads.length,
    roleLeadsInspected: inspectedResults.length,
    directAtsResolved: inspectedResults.filter((result) => result.candidates.length > 0).length,
    goldRoleProducers: inspectedResults.filter((result) => result.decision === "gold_role_producer").length,
    seedCandidatesTotal: seedRows.length,
    seedCandidatesAdded: newSeedRows.length,
    decisions,
  };
}

function isVerifiedBackupLead(lead = {}) {
  const text = `${lead.source || ""} ${lead.sourceFile || ""} ${lead.url || ""}`;
  return /wellfound|cutshort|verified|adzuna|remoteok|remotive|himalayas|jobicy/i.test(text);
}

function hasMeaningfulCompanyName(value = "") {
  const text = safeText(value, 120).trim();
  return Boolean(text && !/^unknown company$/i.test(text) && !/^adzunaindia$/i.test(text));
}

function isAggregatorCompanyName(value = "") {
  return /^(?:weekday(?:\s+ai)?|adzuna|wellfound|cutshort|remotive|remoteok|himalayas|jobicy)$/i.test(
    safeText(value, 120).trim(),
  );
}

function officialBacktraceReason(result = {}) {
  if (result.decision === "reject_no_direct_ats_from_role_url") {
    return "board_or_backup_role_did_not_expose_supported_direct_ats";
  }
  if (result.decision === "reject_fetch_error") {
    return "official_candidate_fetch_failed_before_promotion";
  }
  if (result.decision === "reject_no_0_4_profile_match") {
    return "official_source_has_india_jobs_but_no_hard_0_4_match_today";
  }
  if (result.decision === "watch_open_level_profile_match") {
    return "official_source_has_open_level_match_but_needs_hard_0_4_jd_proof";
  }
  if (result.decision === "watch_stale_junior_producer") {
    return "official_source_has_junior_proof_but_not_inside_fresh_preview_window";
  }
  return "not_ready_for_product_radar_promotion";
}

function scoreOfficialBacktraceRow(result = {}) {
  const lead = result.lead || {};
  const ageDays = getLeadAgeDays(lead);
  let score = Number(lead.inspectionScore || scoreLeadForInspection(lead) || 0);
  if (hasInputJuniorProof(lead)) score += 40;
  if (isVerifiedBackupLead(lead)) score += 20;
  if (result.officialDiscoveryUrls?.length) score += 20;
  if (result.companyPages?.length) score += 10;
  if (result.candidates?.length) score += 15;
  if (ageDays !== null && ageDays <= 2) score += 25;
  else if (ageDays !== null && ageDays <= 7) score += 15;
  else if (ageDays !== null && ageDays > 14) score -= 30;
  return score;
}

function buildOfficialBacktraceQueue(results = []) {
  const byKey = new Map();

  for (const result of results) {
    if (!result?.lead || result.decision === "gold_role_producer") continue;
    const company = result.lead.company || result.best?.company || "";
    if (!hasMeaningfulCompanyName(company)) continue;
    if (isAggregatorCompanyName(company) && isVerifiedBackupLead(result.lead)) continue;
    if (!isVerifiedBackupLead(result.lead) && result.decision !== "reject_no_direct_ats_from_role_url") {
      continue;
    }

    const knownCompany = findKnownRadarCompanyForLead(result.lead);
    const best = result.best || {};
    const key =
      companyNameKey({ name: result.lead.company || best.company || "" }) ||
      normalize(result.lead.url);
    if (!key || byKey.has(key)) continue;

    const row = {
      company,
      title: result.lead.title || "",
      location: result.lead.location || "",
      posted: result.lead.posted || "",
      source: result.lead.source || "",
      sourceFile: result.lead.sourceFile || "",
      roleUrl: result.lead.url || "",
      decision: result.decision,
      reason: officialBacktraceReason(result),
      priorityScore: scoreOfficialBacktraceRow(result),
      directAtsCandidates: (result.candidates || []).map((candidate) => ({
        atsType: candidate.atsType,
        atsSlug: candidate.atsSlug,
        evidence: candidate.evidence,
        source: candidate.source,
      })),
      knownRadarCompany: knownCompany
        ? {
            name: knownCompany.name,
            atsType: knownCompany.atsType,
            atsSlug: knownCompany.atsSlug,
            careersUrl: knownCompany.careersUrl || "",
            registryStatus: knownCompany.registryStatus || "",
            indiaHiring: knownCompany.indiaHiring || "",
            remotePolicy: knownCompany.remotePolicy || "",
          }
        : null,
      companyPages: (result.companyPages || []).slice(0, 5),
      officialDiscoveryUrls: (result.officialDiscoveryUrls || []).slice(0, 8),
      searchQueries: buildOfficialSearchQueries(result.lead),
      nextAction: knownCompany
        ? "repair_or_recheck_existing_radar_company"
        : result.candidates?.length
          ? "inspect_resolved_ats_and_promote_only_if_gate_passes"
          : result.officialDiscoveryUrls?.length
            ? "inspect_discovered_official_url_for_supported_ats"
            : "find_official_careers_url_or_supported_ats",
    };

    byKey.set(key, row);
  }

  return [...byKey.values()].sort((left, right) => {
    if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
    return String(right.posted || "").localeCompare(String(left.posted || ""));
  });
}

function createProducerScorecardRow(result = {}, best = {}) {
  const stats = best.stats || {};
  return {
    company: best.company || result.lead?.company || "Unknown company",
    atsType: best.atsType || "",
    atsSlug: best.atsSlug || "",
    decisionCounts: {},
    roleLeadsInspected: 0,
    directJobs: 0,
    radarJobs: 0,
    strictIndia: 0,
    previewActiveStrictIndia: 0,
    previewProfileMatches: 0,
    trustedPreviewJunior: 0,
    staleTrustedJunior: 0,
    exactRoleMatches: 0,
    queueQualified: 0,
    producerScore: 0,
    nextAction: "",
    leadSamples: [],
    visibleJuniorSamples: [],
    staleJuniorSamples: [],
    openLevelSamples: [],
    repairNotes: [],
    _sampleUrls: new Set(),
  };
}

function addSample(row, key, sample = {}) {
  const url = safeText(sample.url || `${sample.company || row.company}:${sample.title || ""}`);
  if (!url || row._sampleUrls.has(url)) return;
  row._sampleUrls.add(url);
  row[key].push(sample);
}

function nextProducerAction(row = {}) {
  if (row.trustedPreviewJunior > 0) {
    return "keep_high_priority_junior_producer";
  }
  if (row.staleTrustedJunior > 0) {
    return "watch_daily_for_fresh_junior_reopen";
  }
  if (row.previewProfileMatches > 0) {
    return "inspect_jd_for_hard_0_4_proof_before_delivery";
  }
  if (row.previewActiveStrictIndia > 0) {
    return "repair_role_or_0_4_classifier_for_this_company";
  }
  if (row.strictIndia > 0) {
    return "not_fresh_today_keep_slow_watch";
  }
  if (row.directJobs > 0) {
    return "not_junior_india_supply_today";
  }
  return "repair_fetch_or_exact_ats_slug";
}

function scoreJuniorProducer(row = {}) {
  return (
    Number(row.trustedPreviewJunior || 0) * 120 +
    Number(row.staleTrustedJunior || 0) * 45 +
    Number(row.previewProfileMatches || 0) * 30 +
    Number(row.exactRoleMatches || 0) * 20 +
    Math.min(30, Number(row.strictIndia || 0)) +
    Math.min(15, Number(row.directJobs || 0))
  );
}

function finalizeProducerScorecardRow(row = {}) {
  const output = {
    ...row,
    producerScore: scoreJuniorProducer(row),
    nextAction: nextProducerAction(row),
    leadSamples: row.leadSamples.slice(0, 5),
    visibleJuniorSamples: row.visibleJuniorSamples.slice(0, 6),
    staleJuniorSamples: row.staleJuniorSamples.slice(0, 6),
    openLevelSamples: row.openLevelSamples.slice(0, 6),
    repairNotes: row.repairNotes.slice(0, 6),
  };
  delete output._sampleUrls;
  return output;
}

function buildJuniorProducerScorecard(results = []) {
  const rows = new Map();

  for (const result of results) {
    const best = result.best || {};
    const key = candidateIdentity(best) || companyNameKey({ name: best.company || result.lead?.company });
    if (!key) continue;

    const row = rows.get(key) || createProducerScorecardRow(result, best);
    rows.set(key, row);

    const stats = best.stats || {};
    row.decisionCounts[result.decision] = (row.decisionCounts[result.decision] || 0) + 1;
    row.roleLeadsInspected += 1;
    row.directJobs = Math.max(row.directJobs, Number(stats.directJobs || 0));
    row.radarJobs = Math.max(row.radarJobs, Number(stats.radarJobs || 0));
    row.strictIndia = Math.max(row.strictIndia, Number(stats.strictIndia || 0));
    row.previewActiveStrictIndia = Math.max(
      row.previewActiveStrictIndia,
      Number(stats.previewActiveStrictIndia || 0),
    );
    row.previewProfileMatches = Math.max(
      row.previewProfileMatches,
      Number(stats.previewProfileMatches || 0),
    );
    row.trustedPreviewJunior = Math.max(
      row.trustedPreviewJunior,
      Number(stats.trustedPreviewJunior || 0),
    );
    row.staleTrustedJunior = Math.max(
      row.staleTrustedJunior,
      Number(stats.staleTrustedJunior || 0),
    );
    row.exactRoleMatches = Math.max(row.exactRoleMatches, Number(stats.exactRoleMatches || 0));
    row.queueQualified = Math.max(row.queueQualified, Number(stats.queueQualified || 0));

    addSample(row, "leadSamples", {
      title: result.lead?.title || "",
      location: result.lead?.location || "",
      posted: result.lead?.posted || "",
      url: result.lead?.url || "",
    });

    for (const job of best.trustedVisibleJobs || []) addSample(row, "visibleJuniorSamples", job);
    for (const job of best.staleJuniorJobs || []) addSample(row, "staleJuniorSamples", job);
    for (const job of best.samplePreviewProfileMatches || []) addSample(row, "openLevelSamples", job);

    if (result.decision !== "gold_role_producer") {
      row.repairNotes.push({
        decision: result.decision,
        lead: result.lead?.title || "",
        reason:
          best.error ||
          (stats.strictIndia > 0
            ? "direct ATS has India jobs but no visible hard 0-4 junior job today"
            : "direct ATS did not produce strict India junior supply"),
      });
    }
  }

  const rowsList = [...rows.values()]
    .map(finalizeProducerScorecardRow)
    .sort((left, right) => {
      if (right.producerScore !== left.producerScore) return right.producerScore - left.producerScore;
      return left.company.localeCompare(right.company);
    });

  return {
    rows: rowsList,
    activeJuniorProducers: rowsList.filter((row) => row.trustedPreviewJunior > 0),
    staleJuniorProducers: rowsList.filter(
      (row) => row.trustedPreviewJunior === 0 && row.staleTrustedJunior > 0,
    ),
    classifierRepairQueue: rowsList.filter(
      (row) =>
        row.trustedPreviewJunior === 0 &&
        row.staleTrustedJunior === 0 &&
        row.previewActiveStrictIndia > 0,
    ),
    fetchRepairQueue: rowsList.filter((row) => row.directJobs === 0),
  };
}

function writeOfficialBacktraceQueue(report, queue = []) {
  const payload = {
    generatedAt: report.generatedAt,
    purpose:
      "Convert verified board winners into official company/ATS sources before ProductCompanyRadar promotion.",
    rule:
      "No board-only promotion. Promote only after a supported official ATS/company source passes India, freshness, role, and 0-4 gates.",
    targetUser: report.targetUser,
    summary: {
      roleLeadsInspected: report.summary.roleLeadsInspected,
      queueCompanies: queue.length,
      directAtsResolved: report.summary.directAtsResolved,
      goldRoleProducers: report.summary.goldRoleProducers,
    },
    queue,
  };

  writeJson(OFFICIAL_BACKTRACE_QUEUE_JSON, payload);

  const lines = [
    "# Role-First Official Backtrace Queue",
    "",
    `Generated: ${payload.generatedAt}`,
    "",
    "## Rule",
    "",
    payload.rule,
    "",
    "## Summary",
    "",
    `- Role leads inspected: ${payload.summary.roleLeadsInspected}`,
    `- Companies needing official backtrace: ${payload.summary.queueCompanies}`,
    `- Direct ATS resolved in this run: ${payload.summary.directAtsResolved}`,
    `- Gold role producers promoted: ${payload.summary.goldRoleProducers}`,
    "",
    "## Queue",
    "",
  ];

  if (!queue.length) {
    lines.push("_No verified board winners need official backtrace in this run._", "");
  } else {
    for (const row of queue.slice(0, 20)) {
      lines.push(
        `- ${row.company}: ${row.title} | ${row.location} | ${row.posted || "date_unknown"} | score=${row.priorityScore} | ${row.nextAction}`,
      );
      lines.push(`  - Source: ${row.source || "unknown"} | ${row.roleUrl}`);
      if (row.knownRadarCompany) {
        lines.push(
          `  - Known radar: ${row.knownRadarCompany.name} (${row.knownRadarCompany.atsType}:${row.knownRadarCompany.atsSlug})`,
        );
      }
      for (const url of row.companyPages.slice(0, 2)) {
        lines.push(`  - Company board clue: ${url}`);
      }
      for (const url of row.officialDiscoveryUrls.slice(0, 2)) {
        lines.push(`  - Official clue: ${url}`);
      }
      for (const query of row.searchQueries.slice(0, 2)) {
        lines.push(`  - Search: ${query}`);
      }
    }
    lines.push("");
  }

  lines.push(
    "## Next Command",
    "",
    "For the top queue rows, verify the official careers/ATS URL, add only supported direct sources as seed candidates, then run `npm run junior:role-first` and `npm run radar:scout`.",
    "",
  );

  fs.writeFileSync(OFFICIAL_BACKTRACE_QUEUE_MD, `${lines.join("\n")}\n`);
}

function writeMarkdown(report) {
  const lines = [
    "# Role-First Junior Gold Pipeline",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Start from exact junior/open-level software role URLs, resolve direct ATS, then promote only companies whose direct feed proves preview-active India-valid 0-4 jobs with hard junior evidence.",
    "",
    "## Summary",
    "",
    `- Role leads found: ${report.summary.roleLeadsFound}`,
    `- Role leads inspected: ${report.summary.roleLeadsInspected}`,
    `- Direct ATS resolved: ${report.summary.directAtsResolved}`,
    `- Gold role producers: ${report.summary.goldRoleProducers}`,
    `- New seed candidates added: ${report.summary.seedCandidatesAdded}`,
    `- Seed candidates total: ${report.summary.seedCandidatesTotal}`,
    `- Active junior producer companies: ${report.juniorProducerScorecard.activeJuniorProducers.length}`,
    `- Stale junior producer companies: ${report.juniorProducerScorecard.staleJuniorProducers.length}`,
    `- Classifier repair companies: ${report.juniorProducerScorecard.classifierRepairQueue.length}`,
    `- Fetch/ATS repair companies: ${report.juniorProducerScorecard.fetchRepairQueue.length}`,
    `- Official backtrace queue: ${report.officialBacktraceQueue.length}`,
    `- Decisions: ${JSON.stringify(report.summary.decisions)}`,
    "",
    "## Gold Producers",
    "",
  ];

  const gold = report.results.filter((result) => result.decision === "gold_role_producer");
  if (!gold.length) {
    lines.push("_No new role-first gold producers in this run._", "");
  } else {
    for (const result of gold) {
      lines.push(
        `- ${result.best.company} (${result.best.atsType}:${result.best.atsSlug}) from ${result.lead.title}`,
      );
      for (const job of result.best.trustedVisibleJobs.slice(0, 3)) {
        lines.push(
          `  - ${job.title} | ${job.location} | ${job.freshnessLabel} | ${job.url}`,
        );
      }
    }
    lines.push("");
  }

  lines.push("## Junior Producer Scorecard", "");
  const scoreRows = report.juniorProducerScorecard.rows.slice(0, 12);
  if (!scoreRows.length) {
    lines.push("_No producer scorecard rows in this run._", "");
  } else {
    for (const row of scoreRows) {
      lines.push(
        `- ${row.company}: score=${row.producerScore}, visibleJunior=${row.trustedPreviewJunior}, staleJunior=${row.staleTrustedJunior}, profile=${row.previewProfileMatches}, strictIndia=${row.strictIndia}, action=${row.nextAction}`,
      );
    }
    lines.push("");
  }

  lines.push("## Official Backtrace Queue", "");
  const officialQueue = report.officialBacktraceQueue.slice(0, 10);
  if (!officialQueue.length) {
    lines.push("_No verified board winners need official backtrace in this run._", "");
  } else {
    for (const row of officialQueue) {
      lines.push(
        `- ${row.company}: ${row.title} | ${row.posted || "date_unknown"} | action=${row.nextAction}`,
      );
    }
    lines.push(
      "",
      `Full queue: ${path.relative(process.cwd(), OFFICIAL_BACKTRACE_QUEUE_MD)}`,
      "",
    );
  }

  lines.push("## Repair Queue", "");
  const repairRows = [
    ...report.juniorProducerScorecard.classifierRepairQueue,
    ...report.juniorProducerScorecard.fetchRepairQueue,
  ].slice(0, 12);
  if (!repairRows.length) {
    lines.push("_No immediate repair queue from this run._", "");
  } else {
    for (const row of repairRows) {
      const note = row.repairNotes[0];
      const sourceLabel =
        row.atsType && row.atsSlug ? ` (${row.atsType}:${row.atsSlug})` : "";
      lines.push(
        `- ${row.nextAction}: ${row.company}${sourceLabel} ${note?.lead ? `from ${note.lead}` : ""}`,
      );
    }
    lines.push("");
  }

  lines.push("## Rejected/Watch Signals", "");
  for (const result of report.results.filter((item) => item.decision !== "gold_role_producer").slice(0, 12)) {
    const label = result.best
      ? `${result.best.company} (${result.best.atsType}:${result.best.atsSlug})`
      : result.lead.company || result.lead.source;
    lines.push(`- ${result.decision}: ${result.lead.title} at ${label}`);
  }
  lines.push(
    "",
    "## Next Command",
    "",
    "Run `npm run radar:scout` after this command. The scout now reads `data/company-seeds/role-first-junior-direct-ats-candidates.json` and applies the normal direct ATS, India, freshness, and 0-4 gates.",
    "",
  );

  fs.writeFileSync(OUTPUT_MD, `${lines.join("\n")}\n`);
}

async function runPipeline() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.mkdirSync(SEED_DIR, { recursive: true });

  const roleLeads = loadRoleLeads();
  const selectedLeads = roleLeads.slice(ROLE_OFFSET, ROLE_OFFSET + ROLE_LIMIT);
  const results = [];

  for (const [index, lead] of selectedLeads.entries()) {
    console.log(
      `[${index + 1}/${selectedLeads.length}] Inspecting ${lead.title} at ${lead.company || lead.source}`,
    );
    results.push(await inspectRoleLead(lead));
    await sleep(RATE_LIMIT_MS);
  }

  const existingSeedRows = readJson(SEED_OUTPUT);
  const existingRows = Array.isArray(existingSeedRows) ? existingSeedRows : [];
  const knownKeys = loadKnownProducerKeys(SEED_OUTPUT);
  const newSeedRows = buildSeedCandidatesFromResults(results, knownKeys);
  const seedRows = mergeSeedRows(existingRows, newSeedRows);
  const officialBacktraceQueue = buildOfficialBacktraceQueue(results);

  writeJson(SEED_OUTPUT, seedRows);

  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Role-first junior supply: exact role URLs -> direct ATS proof -> trusted 0-4 India Software Engineer producer seeds.",
    targetUser: TARGET_USER,
    config: {
      roleLimit: ROLE_LIMIT,
      roleOffset: ROLE_OFFSET,
      fetchTimeoutMs: FETCH_TIMEOUT_MS,
      companyTimeoutMs: COMPANY_TIMEOUT_MS,
      rateLimitMs: RATE_LIMIT_MS,
      discoveryPageLimit: DISCOVERY_PAGE_LIMIT,
      manualRoleLeads: path.relative(process.cwd(), MANUAL_ROLE_LEADS),
      seedOutput: path.relative(process.cwd(), SEED_OUTPUT),
      officialBacktraceQueueJson: path.relative(process.cwd(), OFFICIAL_BACKTRACE_QUEUE_JSON),
      officialBacktraceQueueMd: path.relative(process.cwd(), OFFICIAL_BACKTRACE_QUEUE_MD),
    },
    summary: buildSummary(roleLeads, results, seedRows, newSeedRows),
    juniorProducerScorecard: buildJuniorProducerScorecard(results),
    officialBacktraceQueue,
    seedCandidatesAdded: newSeedRows,
    seedCandidates: seedRows,
    results,
  };

  writeJson(OUTPUT_JSON, report);
  writeMarkdown(report);
  writeOfficialBacktraceQueue(report, officialBacktraceQueue);

  console.log("Role-first junior gold pipeline complete");
  console.log(`Role leads found: ${report.summary.roleLeadsFound}`);
  console.log(`Role leads inspected: ${report.summary.roleLeadsInspected}`);
  console.log(`Gold role producers: ${report.summary.goldRoleProducers}`);
  console.log(`New seed candidates added: ${report.summary.seedCandidatesAdded}`);
  console.log(`Official backtrace queue: ${officialBacktraceQueue.length}`);
  console.log(`Seed output: ${SEED_OUTPUT}`);
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Official queue: ${OFFICIAL_BACKTRACE_QUEUE_JSON}`);

  return report;
}

if (require.main === module) {
  runPipeline().catch((error) => {
    console.error(`Role-first junior gold pipeline failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildJuniorProducerScorecard,
  buildOfficialBacktraceQueue,
  buildOfficialSearchQueries,
  buildSeedCandidatesFromResults,
  candidateMatchesKnownCompany,
  detectAtsCandidatesFromText,
  extractOfficialDiscoveryUrls,
  extractWellfoundCompanyPages,
  findKnownRadarCompanyForLead,
  findKnownRadarCompanyForCandidate,
  hasHardJuniorProof,
  isRoleFirstJuniorLead,
  loadRoleLeads,
  runPipeline,
};
