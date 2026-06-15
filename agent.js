"use strict";

require("dotenv").config();

const cron = require("node-cron");
const xml2js = require("xml2js");

const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,

  MAX_JOBS_PER_USER: 12,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: "0 9 * * *",
  MAX_JOB_AGE_DAYS: 14,
  MIN_SCORE: 10,
  SOURCE_COUNT: 9,
  SENT_JOB_TTL_DAYS: 2,

  DEFAULT_KEYWORDS: [
    "node",
    "node.js",
    "nodejs",
    "backend",
    "backend engineer",
    "typescript",
    "javascript",
    "api",
    "software engineer",
    "full stack",
    "fullstack",
    "express",
    "nestjs",
    "microservices",
  ],

  GREENHOUSE_BOARDS: [
    "stripe",
    "notion",
    "linear",
    "figma",
    "vercel",
    "planetscale",
    "supabase",
    "railway",
    "render",
    "loom",
    "mercury",
    "ramp",
  ],

  ASHBY_BOARDS: [
    "posthog",
    "resend",
    "dub",
    "mintlify",
    "cal.com",
    "trigger.dev",
    "airbyte",
    "clerk",
  ],

  BLOCKLIST: [
    "wordpress",
    "shopify",
    "sales",
    "marketing",
    "ios",
    "android",
    ".net",
    "php",
    "customer support",
    "graphic designer",
    "content writer",
    "seo specialist",
    "data entry",
  ],

  REMOTE_KEYWORDS: [
    "remote",
    "worldwide",
    "anywhere",
    "distributed",
    "work from home",
    "remote-first",
    "remote friendly",
    "global",
  ],

  TERM_ALIASES: {
    node: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    "node.js": ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodejs: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodjs: ["node", "node.js", "nodejs", "express", "nestjs"],
    javascript: ["javascript", "js", "ecmascript", "react", "next.js"],
    js: ["javascript", "js", "react", "next.js"],
    typescript: ["typescript", "ts", "javascript"],
    ts: ["typescript", "ts", "javascript"],
    aws: ["aws", "amazon web services", "lambda", "ecs", "s3", "cloud"],
    llm: ["llm", "large language model", "ai", "ml", "machine learning", "openai"],
    ai: ["ai", "ml", "machine learning", "llm", "openai"],
    react: ["react", "react.js", "next.js", "frontend"],
    nextjs: ["nextjs", "next.js", "react", "full stack"],
    backend: ["backend", "back end", "api", "server", "node"],
    frontend: ["frontend", "front end", "react", "javascript"],
    fullstack: ["fullstack", "full stack", "frontend", "backend"],
    "full stack": ["full stack", "fullstack", "frontend", "backend"],
    devops: ["devops", "sre", "aws", "cloud", "kubernetes", "docker"],
  },

  ROLE_ALIASES: {
    "Backend Engineer": ["backend", "back end", "api", "server", "software engineer"],
    "Full Stack Engineer": [
      "full stack",
      "fullstack",
      "software engineer",
      "frontend",
      "backend",
      "react",
      "node",
    ],
    "Frontend Engineer": ["frontend", "front end", "react", "javascript"],
    "DevOps / SRE": ["devops", "sre", "cloud", "infrastructure", "platform"],
    "Data Engineer": ["data engineer", "etl", "pipeline", "sql", "python"],
    "Mobile Developer": ["mobile", "react native", "android", "ios"],
    "Software Engineer": ["software engineer", "software developer", "engineer"],
  },
};

function requireConfig() {
  const missing = [
    ["TELEGRAM_TOKEN", CONFIG.TELEGRAM_TOKEN],
    ["SUPABASE_URL", CONFIG.SUPABASE_URL],
    ["SUPABASE_KEY", CONFIG.SUPABASE_KEY],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }
}

function supabaseHeaders(prefer) {
  return {
    apikey: CONFIG.SUPABASE_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders(options.prefer),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${path}`);
  }

  return data;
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeXml(xml) {
  return xml.replace(
    /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-fA-F]+;)/g,
    "&amp;",
  );
}

async function parseXml(xml) {
  return xml2js.parseStringPromise(sanitizeXml(xml), {
    explicitArray: false,
    strict: false,
  });
}

function safeText(str = "", max = 300) {
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeTerm(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/\bnode\s*js\b/g, "nodejs")
    .replace(/\bnext\s*js\b/g, "nextjs")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueTerms(terms) {
  return [...new Set(terms.map(normalizeTerm).filter(Boolean))];
}

function expandTerm(term) {
  const normalized = normalizeTerm(term);
  const compact = normalized.replace(/\s+/g, "");
  const aliases = [
    normalized,
    compact,
    ...(CONFIG.TERM_ALIASES[normalized] || []),
    ...(CONFIG.TERM_ALIASES[compact] || []),
  ];

  return uniqueTerms(aliases);
}

function getRoleTerms(role) {
  const roleText = String(role || "").trim();
  const configured = CONFIG.ROLE_ALIASES[roleText] || [];
  return uniqueTerms([roleText, ...configured].flatMap(expandTerm));
}

function getUserKeywords(user) {
  const explicitKeywords = normalizeList(user.keywords);
  const role = String(user.job_role || "").trim();
  const terms = explicitKeywords.flatMap(expandTerm);

  if (role) {
    terms.push(...getRoleTerms(role));
  }

  return uniqueTerms(terms.length ? terms : CONFIG.DEFAULT_KEYWORDS);
}

function getUserLocations(user) {
  return normalizeList(user.location);
}

function extractSalary(salaryText = "") {
  const nums = salaryText.match(/\d+/g);
  if (!nums) return null;
  return Math.max(...nums.map(Number));
}

function extractExperience(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();

  if (text.includes("entry level") || text.includes("new grad")) {
    return "Entry level";
  }

  const range = text.match(
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );

  if (range) {
    return `${range[1]}-${range[2]} years`;
  }

  const plus = text.match(/\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr)\b/);

  if (plus) {
    return `${plus[1]}+ years`;
  }

  const minimum = text.match(
    /\b(?:minimum|min|at least|over)\s+(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );

  if (minimum) {
    return `${minimum[1]}+ years`;
  }

  const exact = text.match(
    /\b(\d{1,2})\s*(?:years|year|yrs|yr)\s+(?:of\s+)?(?:experience|professional|relevant)\b/,
  );

  if (exact) {
    return `${exact[1]} years`;
  }

  return "Not listed";
}

function isRecentJob(date) {
  if (!date) return true;

  try {
    const diff = (Date.now() - new Date(date)) / (1000 * 60 * 60 * 24);
    return diff <= CONFIG.MAX_JOB_AGE_DAYS;
  } catch {
    return true;
  }
}

function makeJobFingerprint(job) {
  const title = job.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = job.company.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${title}::${company}`;
}

function getJobText(job) {
  return normalizeTerm(`${job.title} ${job.company} ${job.description}`);
}

function includesTerm(text, term) {
  const normalized = normalizeTerm(term);
  if (!normalized) return false;

  if (normalized.length <= 2) {
    return new RegExp(`\\b${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text);
  }

  return text.includes(normalized);
}

function matchesJobForUser(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const keywords = getUserKeywords(user);
  const roleTerms = getRoleTerms(user.job_role);
  const keywordMatches = keywords.filter((keyword) => includesTerm(text, keyword));
  const roleMatches = roleTerms.filter((term) => includesTerm(text, term));

  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) {
    return false;
  }

  if (!isRecentJob(job.posted)) {
    return false;
  }

  if (keywordMatches.length >= 1 && roleMatches.length >= 1) {
    return true;
  }

  if (keywordMatches.length >= 2) {
    return true;
  }

  return roleMatches.some((term) => includesTerm(title, term));
}

function scoreJobForUser(job, user) {
  let score = 0;
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const userKeywords = getUserKeywords(user);
  const userLocations = getUserLocations(user).map(normalizeTerm);
  const roleTerms = getRoleTerms(user.job_role);

  for (const keyword of userKeywords) {
    if (includesTerm(title, keyword)) score += 8;
    else if (includesTerm(text, keyword)) score += 5;
  }

  if (roleTerms.some((term) => includesTerm(title, term))) score += 12;
  else if (roleTerms.some((term) => includesTerm(text, term))) score += 7;

  if (includesTerm(text, "backend")) score += 8;
  if (includesTerm(text, "node")) score += 8;
  if (includesTerm(text, "typescript")) score += 7;
  if (includesTerm(text, "javascript")) score += 5;
  if (includesTerm(text, "api")) score += 5;
  if (includesTerm(text, "microservices")) score += 4;
  if (includesTerm(text, "express")) score += 3;
  if (includesTerm(text, "nestjs")) score += 3;
  if (includesTerm(text, "aws")) score += 3;
  if (includesTerm(text, "llm") || includesTerm(text, "ai")) score += 3;

  if (CONFIG.REMOTE_KEYWORDS.some((remote) => includesTerm(location, remote))) {
    score += 10;
  }

  if (userLocations.some((preferred) => includesTerm(location, preferred))) {
    score += 8;
  }

  if (job.salary && job.salary !== "-") {
    const salary = extractSalary(job.salary);

    if (salary) {
      if (salary >= 150000) score += 10;
      else if (salary >= 100000) score += 8;
      else if (salary >= 70000) score += 6;
      else if (salary >= 40000) score += 4;
      else score += 2;
    }
  }

  if (includesTerm(text, "startup")) score += 4;
  if (includesTerm(text, "saas")) score += 3;
  if (includesTerm(text, "ai")) score += 2;

  if (job.posted) {
    try {
      const days = (Date.now() - new Date(job.posted)) / (1000 * 60 * 60 * 24);
      if (days <= 1) score += 8;
      else if (days <= 3) score += 5;
      else if (days <= 7) score += 2;
    } catch (_) {}
  }

  if (includesTerm(text, "senior architect")) score -= 5;
  if (includesTerm(text, "principal")) score -= 5;
  if (includesTerm(text, "vp of engineering")) score -= 8;

  return score;
}

function getMatchDetails(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const keywords = getUserKeywords(user);
  const roleTerms = getRoleTerms(user.job_role);
  const userLocations = getUserLocations(user).map(normalizeTerm);
  const keywordMatches = keywords.filter((keyword) => includesTerm(text, keyword));
  const roleMatches = roleTerms.filter((term) => includesTerm(text, term));
  const titleMatches = [...keywords, ...roleTerms].filter((term) =>
    includesTerm(title, term),
  );
  const locationMatches = [
    ...CONFIG.REMOTE_KEYWORDS.filter((term) => includesTerm(location, term)),
    ...userLocations.filter((term) => includesTerm(location, term)),
  ];

  return {
    keywords: uniqueTerms(keywordMatches).slice(0, 8),
    role: uniqueTerms(roleMatches).slice(0, 6),
    title: uniqueTerms(titleMatches).slice(0, 6),
    location: uniqueTerms(locationMatches).slice(0, 4),
  };
}

function formatMatchDetails(details) {
  const parts = [];

  if (details.title.length) {
    parts.push(`title: ${details.title.join(", ")}`);
  }

  if (details.keywords.length) {
    parts.push(`stack: ${details.keywords.join(", ")}`);
  }

  if (details.role.length) {
    parts.push(`role: ${details.role.join(", ")}`);
  }

  if (details.location.length) {
    parts.push(`location: ${details.location.join(", ")}`);
  }

  return parts.length ? parts.join("\n") : "profile fit";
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

async function fetchRemotive() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://remotive.com/api/remote-jobs?category=software-dev",
    );
    const data = await res.json();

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

    console.log(`Remotive: ${jobs.length}`);
  } catch (err) {
    console.error("Remotive failed:", err.message);
  }

  return jobs;
}

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");
    const data = await res.json();

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];
      if (j.salary_min) salary.push(`$${j.salary_min}`);
      if (j.salary_max) salary.push(`$${j.salary_max}`);

      let posted = "";
      posted = parseRemoteOkDate(j.date);

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted,
      });
    }

    console.log(`RemoteOK: ${jobs.length}`);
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
    const data = await res.json();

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

    console.log(`Arbeitnow: ${jobs.length}`);
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

function getSearchQueries(users = []) {
  const baseQueries = ["nodejs", "backend", "typescript", "javascript", "full stack"];
  const userTerms = users.flatMap((user) => getUserKeywords(user)).slice(0, 40);
  const queries = uniqueTerms([...baseQueries, ...userTerms])
    .filter((term) => term.length >= 3)
    .filter((term) => !["software", "engineer", "developer"].includes(term))
    .slice(0, 10);

  return queries.length ? queries : baseQueries;
}

async function fetchHimalayas(queries) {
  const jobs = [];

  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(query)}`,
      );
      const data = await res.json();

      for (const j of data.jobs || []) {
        jobs.push({
          id: `himalayas-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "Himalayas",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas ${query} failed:`, err.message);
    }
  }

  console.log(`Himalayas: ${jobs.length}`);
  return jobs;
}

async function fetchJobicy(queries) {
  const jobs = [];
  const searches = queries.slice(0, 5);

  for (const query of searches) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(query)}`;
      const res = await fetchWithRetry(url);
      const data = await res.json();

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

  console.log(`Jobicy: ${jobs.length}`);
  return jobs;
}

async function fetchGreenhouse() {
  const jobs = [];

  for (const board of CONFIG.GREENHOUSE_BOARDS) {
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await res.json();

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

  console.log(`Greenhouse: ${jobs.length}`);
  return jobs;
}

async function fetchAshby() {
  const jobs = [];

  for (const slug of CONFIG.ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await res.json();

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

  console.log(`Ashby: ${jobs.length}`);
  return jobs;
}

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await res.text();
      const parsed = await parseXml(xml);
      const channel =
        parsed?.rss?.channel || parsed?.RSS?.CHANNEL || parsed?.rss?.CHANNEL;
      const items = channel?.item || channel?.ITEM;
      if (!items) continue;

      const list = Array.isArray(items) ? items : [items];

      for (const item of list) {
        const raw = (value) =>
          (value?._?.trim?.() || value || "").toString().trim();
        const title = safeText(raw(item.title || item.TITLE || ""));
        const link = raw(item.link || item.LINK || item.guid || "");
        const desc = safeText(raw(item.description || item.DESCRIPTION || ""), 500);
        const pubDate = raw(item.pubDate || item.PUBDATE || "");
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

  console.log(`WeWorkRemotely: ${jobs.length}`);
  return jobs;
}

async function fetchJobsCollider(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobscollider.com/api/jobs?search=${encodeURIComponent(query)}&remote=true&page=1`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await res.json();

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

  console.log(`JobsCollider: ${jobs.length}`);
  return jobs;
}

async function fetchAllJobs(users = []) {
  const searchQueries = getSearchQueries(users);
  console.log(`Search queries: ${searchQueries.join(", ")}`);

  const results = await Promise.allSettled([
    fetchRemotive(),
    fetchRemoteOK(),
    fetchArbeitnow(),
    fetchHimalayas(searchQueries),
    fetchJobicy(searchQueries),
    fetchGreenhouse(),
    fetchAshby(),
    fetchWeWorkRemotely(),
    fetchJobsCollider(searchQueries),
  ]);

  return results
    .filter((result) => result.status === "fulfilled")
    .flatMap((result) => result.value);
}

function dedupeJobs(jobs) {
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const unique = [];

  for (const job of jobs) {
    if (!job.url || seenUrls.has(job.url)) continue;

    const fingerprint = makeJobFingerprint(job);
    if (seenFingerprints.has(fingerprint)) continue;

    seenUrls.add(job.url);
    seenFingerprints.add(fingerprint);
    unique.push(job);
  }

  return unique;
}

async function getActiveUsers() {
  return supabaseRequest(
    "users?active=is.true&telegram_chat_id=not.is.null&select=id,name,email,telegram_chat_id,keywords,job_role,location",
  );
}

async function getSentJobIds(userId) {
  const rows = await supabaseRequest(
    `sent_jobs?user_id=eq.${encodeURIComponent(userId)}&select=job_id`,
  );

  return new Set(rows.map((row) => row.job_id));
}

async function cleanupExpiredSentJobs() {
  const cutoff = new Date(
    Date.now() - CONFIG.SENT_JOB_TTL_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    await supabaseRequest(`sent_jobs?sent_at=lt.${encodeURIComponent(cutoff)}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    console.log(`Expired sent_jobs deleted before ${cutoff}`);
  } catch (err) {
    console.error("Could not cleanup expired sent_jobs:", err.message);
  }
}

async function markJobSent(userId, jobId) {
  try {
    await supabaseRequest("sent_jobs", {
      method: "POST",
      prefer: "return=minimal",
      body: JSON.stringify({
        user_id: userId,
        job_id: jobId,
      }),
    });
  } catch (err) {
    console.error(`Could not save sent job ${jobId}:`, err.message);
  }
}

async function sendTelegram(chatId, message) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;

  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || "Telegram sendMessage failed.");
  }
}

async function sendJob(user, job, score, details) {
  const salary = job.salary && job.salary !== "-" ? job.salary : "Not listed";
  const experience = extractExperience(job);
  const posted = job.posted || "Not listed";
  const matched = formatMatchDetails(details);
  const message = `🚀 <b>${escapeHtml(job.title)}</b>

🏢 ${escapeHtml(job.company || "Not listed")}
📍 ${escapeHtml(job.location || "Remote")}
💰 ${escapeHtml(salary)}
🧠 ${escapeHtml(experience)}
📅 ${escapeHtml(posted)}
⭐ Score: ${score} | 🌐 ${escapeHtml(job.source)}

🎯 Matched:
${escapeHtml(matched)}

🔗 <a href="${escapeHtml(job.url)}">Apply Now</a>`;

  await sendTelegram(user.telegram_chat_id, message);
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function runForUser(user, jobs) {
  const sentJobs = await getSentJobIds(user.id);
  const uniqueJobs = dedupeJobs(jobs);
  const matched = uniqueJobs.filter((job) => matchesJobForUser(job, user));
  const scored = matched
    .map((job) => ({
      job,
      score: scoreJobForUser(job, user),
      details: getMatchDetails(job, user),
    }))
    .filter((item) => item.score >= CONFIG.MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  const fresh = scored.filter((item) => !sentJobs.has(item.job.id));
  const finalJobs = fresh.slice(0, CONFIG.MAX_JOBS_PER_USER);
  let sentCount = 0;

  console.log(
    `${user.email || user.id}: ${matched.length} matched, ${scored.length} quality, ${fresh.length} fresh`,
  );

  for (const item of finalJobs) {
    try {
      await sendJob(user, item.job, item.score, item.details);
      await markJobSent(user.id, item.job.id);
      sentCount++;
      await sleep(1200);
    } catch (err) {
      console.error(`Send failed for ${user.email || user.id}:`, err.message);
    }
  }

  const summary = `📊 <b>Next Offer — Run Complete</b>

📦 Raw: ${jobs.length} jobs from ${CONFIG.SOURCE_COUNT} sources
🎯 Matched your stack: ${matched.length}
⭐ Quality jobs: ${scored.length}
🆕 Sent today: ${sentCount}`;

  await sendTelegram(user.telegram_chat_id, summary);

  return sentCount;
}

async function run() {
  console.log("\nNext Offer multi-user run started\n");
  requireConfig();
  await cleanupExpiredSentJobs();

  const users = await getActiveUsers();
  console.log(`Active users: ${users.length}`);

  if (!users.length) {
    console.log("No active users with Telegram chat IDs.");
    return;
  }

  const allJobs = await fetchAllJobs(users);
  console.log(`Raw jobs: ${allJobs.length}`);

  let totalSent = 0;

  for (const user of users) {
    totalSent += await runForUser(user, allJobs);
  }

  console.log(`\nComplete. Sent ${totalSent} jobs across ${users.length} users.\n`);
}

async function start() {
  await run();

  if (process.env.GITHUB_ACTIONS === "true" || process.env.RUN_ONCE === "true") {
    console.log("Run-once mode complete.");
    return;
  }

  cron.schedule(
    CONFIG.CRON_SCHEDULE,
    async () => {
      try {
        await run();
      } catch (err) {
        console.error("Scheduled run failed:", err.message);
      }
    },
    {
      timezone: "Asia/Kolkata",
    },
  );

  console.log(`Cron running: ${CONFIG.CRON_SCHEDULE} Asia/Kolkata`);
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
