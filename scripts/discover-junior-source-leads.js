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
const CHANNELS = (process.env.JUNIOR_LEADS_CHANNELS || "adzunaIndia,jooble")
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
  if (includesAny(title, BLOCKED_TITLE_TERMS)) return true;
  if (includesAny(title, SENIOR_TITLE_TERMS)) return true;
  return isBlockedCompany(job.company);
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

  if (includesAny(location, INDIA_TERMS)) {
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

  if (/direct|greenhouse|ashby|lever|workable|freshteam|keka/i.test(job.url || "")) {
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

async function fetchChannels() {
  const channelFetchers = {
    adzunaIndia: fetchAdzunaIndia,
    jooble: fetchJooble,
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
        `${lead.company} greenhouse ashby lever workday jobs`,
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
