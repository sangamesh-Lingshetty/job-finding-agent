require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { parseStringPromise } = require("xml2js");

const { safeText } = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyKey,
  companyNameKey,
  slugify,
} = require("./lib/companySeeds");

const YC_COMPANIES_URL =
  process.env.YC_STARTUP_COMPANIES_URL ||
  "https://devasheeshg.github.io/yc-api/companies/hiring.json";
const STARTUP_JOBS_FEED_URL =
  process.env.STARTUP_JOBS_FEED_URL ||
  "https://startup.jobs/feeds/jobs?role=engineering&workplace=remote";
const OUTPUT_PATH =
  process.env.YC_STARTUP_RADAR_CANDIDATES ||
  path.join(process.cwd(), "data", "company-seeds", "yc-startup-radar-candidates.json");
const REPORT_JSON =
  process.env.YC_STARTUP_RADAR_REPORT_JSON ||
  path.join(process.cwd(), "reports", "yc-startup-radar-latest.json");
const REPORT_MD =
  process.env.YC_STARTUP_RADAR_REPORT_MD ||
  path.join(process.cwd(), "reports", "yc-startup-radar-latest.md");

const YC_LIMIT = Number(process.env.YC_STARTUP_COMPANY_LIMIT || 80);
const YC_OFFSET = Number(process.env.YC_STARTUP_COMPANY_OFFSET || 0);
const CONCURRENCY = Number(process.env.YC_STARTUP_CONCURRENCY || 5);
const TIMEOUT_MS = Number(process.env.YC_STARTUP_TIMEOUT_MS || 12000);
const STARTUP_JOBS_LIMIT = Number(process.env.STARTUP_JOBS_SIGNAL_LIMIT || 50);

const SUPPORTED_ATS_TYPES = new Set([
  "ashby",
  "freshteam",
  "greenhouse",
  "keka",
  "kula",
  "lever",
  "personio",
  "pyjamahr",
  "recruitee",
  "rippling",
  "smartrecruiters",
  "workable",
  "workday",
]);

const ATS_PATTERNS = [
  {
    atsType: "greenhouse",
    regex: /https?:\/\/boards-api\.greenhouse\.io\/v1\/boards\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "greenhouse",
    regex: /https?:\/\/boards\.greenhouse\.io\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "greenhouse",
    regex: /https?:\/\/job-boards\.greenhouse\.io\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "ashby",
    regex: /https?:\/\/jobs\.ashbyhq\.com\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "lever",
    regex: /https?:\/\/jobs\.lever\.co\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "workable",
    regex: /https?:\/\/apply\.workable\.com\/([^/?#"'\\\s]+)/gi,
  },
  {
    atsType: "freshteam",
    regex: /https?:\/\/([a-z0-9-]+)\.freshteam\.com(?:\/jobs)?[^\s"'<>]*/gi,
  },
  {
    atsType: "keka",
    regex: /https?:\/\/([a-z0-9-]+\.keka\.com)(?:\/careers)?[^\s"'<>]*/gi,
  },
  {
    atsType: "kula",
    regex: /https?:\/\/careers\.kula\.ai\/([a-z0-9-]+)(?:\/\d+)?(?:[/?#][^\s"'<>]*)?/gi,
  },
  {
    atsType: "workday",
    regex: /https?:\/\/([^/"'<>]+\.myworkdayjobs\.com)\/([^/?#"'<>]+)/gi,
  },
  {
    atsType: "recruitee",
    regex: /https?:\/\/([a-z0-9-]+)\.recruitee\.com(?:\/[^\s"'<>]*)?/gi,
  },
  {
    atsType: "smartrecruiters",
    regex: /https?:\/\/jobs\.smartrecruiters\.com\/([^/?#"'<>]+)/gi,
  },
  {
    atsType: "personio",
    regex: /https?:\/\/([a-z0-9-]+)\.jobs\.personio\.de(?:\/[^\s"'<>]*)?/gi,
  },
  {
    atsType: "rippling",
    regex: /https?:\/\/ats\.rippling\.com\/([^/\s"'?#<>]+)\/jobs(?:\/[0-9a-f-]+)?(?:[?#][^\s"'<>]*)?/gi,
  },
];

function uniqueBy(items, keyFor) {
  const seen = new Set();
  const output = [];

  for (const item of items) {
    const key = keyFor(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }

  return output;
}

function decodeHtml(value = "") {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\\u002F/g, "/")
    .replace(/\\\//g, "/");
}

function normalizeUrl(value = "") {
  const raw = safeText(value, 500);
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw.replace(/\/$/, "");
  return `https://${raw.replace(/^\/+/, "").replace(/\/$/, "")}`;
}

function comparableCompany(value = "") {
  return slugify(value)
    .replace(/\b(ai|hq|app|apps|labs|lab|inc|technologies|technology|software|systems|platform)\b/g, "")
    .replace(/-/g, "");
}

function isLikelySameCompany(company = {}, candidate = {}) {
  const companySlug = comparableCompany(company.name);
  const atsSlug = comparableCompany(candidate.atsSlug);
  if (!companySlug || !atsSlug) return true;
  return atsSlug.includes(companySlug) || companySlug.includes(atsSlug);
}

function extractAtsMatches(html = "", company = {}) {
  const content = decodeHtml(html);
  const matches = [];
  const seen = new Set();

  for (const { atsType, regex } of ATS_PATTERNS) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(content))) {
      const evidenceUrl = match[0].replace(/[),.;]+$/, "");
      const atsSlug =
        atsType === "workday"
          ? `${match[1]}|${String(match[1]).split(".")[0]}|${match[2]}`
          : match[1] || evidenceUrl;
      if (!atsSlug || String(atsSlug).toLowerCase() === "embed") continue;

      const row = {
        atsType,
        atsSlug: safeText(decodeURIComponent(atsSlug), 220),
        evidenceUrl,
        supportedByRadar: SUPPORTED_ATS_TYPES.has(atsType),
      };
      if (!isLikelySameCompany(company, row)) continue;

      const key = `${row.atsType}:${row.atsSlug}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(row);
    }
  }

  return matches;
}

function normalizeYcCompany(row = {}) {
  const name = safeText(row.name || row.company || row.title, 180);
  const website = normalizeUrl(row.website || row.url || row.website_url || row.company_url);
  const careersUrl = normalizeUrl(row.careers_url || row.jobs_url || row.careersUrl);
  const batch = safeText(row.batch || row.yc_batch || row.batch_name, 40);
  const description = safeText(
    [
      row.one_liner,
      row.description,
      row.long_description,
      row.tagline,
      Array.isArray(row.tags) ? row.tags.join(" ") : "",
      Array.isArray(row.industries) ? row.industries.join(" ") : "",
      Array.isArray(row.regions) ? row.regions.join(" ") : "",
    ]
      .filter(Boolean)
      .join(" "),
    1000,
  );

  if (!name || !website) return null;

  return {
    name,
    website,
    careersUrl,
    batch,
    isHiring: Boolean(row.is_hiring || row.hiring || row.jobs_count || row.active_jobs_count),
    description,
  };
}

function getBatchRank(batch = "") {
  const text = String(batch || "").toLowerCase();
  const yearMatch = text.match(/\b(20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : 0;
  const season =
    /\b(fall|f)\b/.test(text) ? 3 : /\b(summer|s)\b/.test(text) ? 2 : /\b(winter|w)\b/.test(text) ? 1 : 0;
  return year * 10 + season;
}

function isPromisingStartupCompany(company = {}) {
  const text = `${company.name} ${company.batch} ${company.description}`.toLowerCase();
  if (/\b(recruiting|staffing|marketplace for jobs|job board)\b/.test(text)) return false;
  return /\b(ai|developer|devtool|software|api|infrastructure|platform|data|security|cloud|saas|b2b|automation|engineering|productivity)\b/.test(text);
}

function getCareerUrls(company = {}) {
  const base = normalizeUrl(company.website);
  const explicit = normalizeUrl(company.careersUrl);
  if (!base && !explicit) return [];

  const baseUrl = base ? new URL(base) : null;
  const origin = baseUrl ? baseUrl.origin : "";
  return uniqueBy(
    [
      explicit,
      origin ? `${origin}/careers` : "",
      origin ? `${origin}/jobs` : "",
      origin ? `${origin}/careers/jobs` : "",
      origin ? `${origin}/company/careers` : "",
    ].filter(Boolean),
    (url) => url,
  );
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0 YCStartupRadar",
        Accept: "text/html,application/xhtml+xml,application/json,application/xml,text/xml",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJson(url) {
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

async function fetchText(url) {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return { ok: false, status: res.status, text: "" };
    return { ok: true, status: res.status, text: await res.text() };
  } catch (error) {
    return { ok: false, status: 0, text: "", error: error.message };
  }
}

async function inspectCompany(company) {
  const careerUrls = getCareerUrls(company);
  const attempts = [];
  for (const url of careerUrls) {
    const result = await fetchText(url);
    attempts.push({ url, status: result.status, ok: result.ok });
    if (!result.ok || !result.text) continue;

    const matches = extractAtsMatches(result.text, company).filter((match) => match.supportedByRadar);
    if (matches.length) {
      return {
        company,
        attempts,
        matches,
        decision: "ats_candidate_found",
      };
    }
  }

  return {
    company,
    attempts,
    matches: [],
    decision: attempts.some((attempt) => attempt.ok) ? "no_supported_ats_found" : "careers_fetch_failed",
  };
}

function buildRadarCandidates(results = []) {
  const existingNames = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyNameKey));
  const existingBoards = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyKey).filter(Boolean));
  const output = [];

  for (const result of results) {
    if (result.decision !== "ats_candidate_found") continue;
    for (const match of result.matches) {
      const candidate = {
        name: result.company.name,
        priority: result.company.isHiring ? 2 : 3,
        atsType: match.atsType,
        atsSlug: match.atsSlug,
        careersUrl: result.attempts.find((attempt) => attempt.ok)?.url || result.company.website,
        remoteIndiaConfidence: "unverified",
        registryStatus: "candidate",
        indiaHiring: "unverified",
        remotePolicy: "india_only_until_verified",
        discoveryEvidence: [
          `YC/startup radar lead${result.company.batch ? ` (${result.company.batch})` : ""}.`,
          `Detected direct ATS ${match.atsType}:${match.atsSlug}.`,
          "Radar Scout must verify fresh India-valid 0-4 jobs before promotion.",
        ].join(" "),
      };
      if (existingNames.has(companyNameKey(candidate))) continue;
      if (existingBoards.has(companyKey(candidate))) continue;
      output.push(candidate);
    }
  }

  return uniqueBy(output, companyKey).sort((left, right) => {
    if ((left.priority || 9) !== (right.priority || 9)) return (left.priority || 9) - (right.priority || 9);
    return String(left.name || "").localeCompare(String(right.name || ""));
  });
}

function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const rows = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(rows) ? rows : [];
  } catch (_) {
    return [];
  }
}

function mergeRadarCandidates(existing = [], discovered = []) {
  return uniqueBy([...existing, ...discovered], companyKey).sort((left, right) => {
    if ((left.priority || 9) !== (right.priority || 9)) return (left.priority || 9) - (right.priority || 9);
    return String(left.name || "").localeCompare(String(right.name || ""));
  });
}

function summarizeStartupJobItem(item = {}) {
  const title = safeText(item.title?.[0] || item.title || "", 240);
  const link = safeText(item.link?.[0] || item.link || "", 500);
  const description = safeText(
    item.description?.[0] || item["content:encoded"]?.[0] || item.summary?.[0] || "",
    1200,
  );
  const pubDate = safeText(item.pubDate?.[0] || item.published?.[0] || "", 80);
  const text = `${title} ${description}`;
  const remoteIndiaHint = /\b(remote|worldwide|global|anywhere)\b/i.test(text) && /\bindia\b/i.test(text);

  return {
    title,
    link,
    pubDate,
    remoteIndiaHint,
  };
}

async function fetchStartupJobSignals() {
  try {
    const res = await fetchText(STARTUP_JOBS_FEED_URL);
    if (!res.ok || !res.text) return { error: `feed returned ${res.status}`, jobs: [] };
    const parsed = await parseStringPromise(res.text);
    const items = parsed?.rss?.channel?.[0]?.item || parsed?.feed?.entry || [];
    const jobs = items.slice(0, STARTUP_JOBS_LIMIT).map(summarizeStartupJobItem);
    return { error: "", jobs };
  } catch (error) {
    return { error: error.message, jobs: [] };
  }
}

function writeOutputs(report, candidates) {
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.mkdirSync(path.dirname(REPORT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(candidates, null, 2)}\n`);
  fs.writeFileSync(REPORT_JSON, `${JSON.stringify(report, null, 2)}\n`);

  const lines = [
    "# YC + Startup Radar Candidates",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only. This does not edit ProductCompanyRadar, job_cache, preview, or Telegram.",
    "",
    "## Summary",
    "",
    `- YC source: ${report.config.ycCompaniesUrl}`,
    `- YC inspected: ${report.summary.ycInspected}`,
    `- Direct ATS candidates written: ${report.summary.candidatesWritten}`,
    `- Startup Jobs signals checked: ${report.summary.startupJobsChecked}`,
    `- Startup Jobs remote India hints: ${report.summary.startupJobsRemoteIndiaHints}`,
    "",
    "## Candidates",
    "",
  ];

  if (!candidates.length) {
    lines.push("_No direct ATS candidates found in this run._", "");
  } else {
    for (const candidate of candidates.slice(0, 50)) {
      lines.push(`- ${candidate.name}: ${candidate.atsType}:${candidate.atsSlug} | ${candidate.careersUrl}`);
    }
    lines.push("");
  }

  lines.push("## Startup Board Signals", "");
  for (const job of report.startupJobSignals.jobs.filter((item) => item.remoteIndiaHint).slice(0, 20)) {
    lines.push(`- ${job.title} | ${job.pubDate || "unknown date"} | ${job.link}`);
  }
  if (!report.startupJobSignals.jobs.some((item) => item.remoteIndiaHint)) {
    lines.push("_No remote India hints found in startup board feed._");
  }
  lines.push("");

  fs.writeFileSync(REPORT_MD, `${lines.join("\n")}\n`);
}

async function main() {
  const rawCompanies = await fetchJson(YC_COMPANIES_URL);
  const rows = Array.isArray(rawCompanies)
    ? rawCompanies
    : Array.isArray(rawCompanies.companies)
      ? rawCompanies.companies
      : [];
  const selectedCompanies = rows
    .map(normalizeYcCompany)
    .filter(Boolean)
    .filter(isPromisingStartupCompany)
    .sort((left, right) => {
      const hiringDiff = Number(right.isHiring) - Number(left.isHiring);
      if (hiringDiff !== 0) return hiringDiff;
      const batchDiff = getBatchRank(right.batch) - getBatchRank(left.batch);
      if (batchDiff !== 0) return batchDiff;
      return left.name.localeCompare(right.name);
    })
    .slice(YC_OFFSET, YC_OFFSET + YC_LIMIT);

  const results = [];
  let cursor = 0;
  async function worker() {
    while (cursor < selectedCompanies.length) {
      const index = cursor;
      cursor += 1;
      const result = await inspectCompany(selectedCompanies[index]);
      results.push(result);
      console.log(
        `${index + 1}/${selectedCompanies.length} ${result.company.name}: ${result.decision}`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, selectedCompanies.length) }, worker));
  const discoveredCandidates = buildRadarCandidates(results);
  const existingCandidates = readJsonArray(OUTPUT_PATH);
  const candidates = mergeRadarCandidates(existingCandidates, discoveredCandidates);
  const startupJobSignals = await fetchStartupJobSignals();
  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Find YC/startup company direct ATS candidates and startup-board India remote hints without changing live delivery.",
    activeDeliveryChanged: false,
    config: {
      ycCompaniesUrl: YC_COMPANIES_URL,
      startupJobsFeedUrl: STARTUP_JOBS_FEED_URL,
      ycLimit: YC_LIMIT,
      ycOffset: YC_OFFSET,
      concurrency: CONCURRENCY,
    },
    summary: {
      ycLoaded: rows.length,
      ycSelected: selectedCompanies.length,
      ycInspected: results.length,
      candidatesDiscovered: discoveredCandidates.length,
      candidatesWritten: candidates.length,
      startupJobsChecked: startupJobSignals.jobs.length,
      startupJobsRemoteIndiaHints: startupJobSignals.jobs.filter((job) => job.remoteIndiaHint).length,
      byDecision: results.reduce((totals, result) => {
        totals[result.decision] = (totals[result.decision] || 0) + 1;
        return totals;
      }, {}),
    },
    candidates,
    startupJobSignals,
    results,
  };

  writeOutputs(report, candidates);
  console.log(`Candidates: ${OUTPUT_PATH}`);
  console.log(`Report: ${REPORT_MD}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildRadarCandidates,
  extractAtsMatches,
  getCareerUrls,
  getBatchRank,
  isPromisingStartupCompany,
  mergeRadarCandidates,
  normalizeYcCompany,
  summarizeStartupJobItem,
};
