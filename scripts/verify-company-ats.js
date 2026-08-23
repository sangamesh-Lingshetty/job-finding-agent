const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  safeText,
} = require("../frontend/lib/jobEngine");
const {
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyNameKey,
  companyKey,
  loadAllCandidateCompanies,
  loadStartupLeadCompanies,
} = require("./lib/companySeeds");

const LIMIT = Number(process.env.COMPANY_LIMIT || 25);
const OFFSET = Number(process.env.COMPANY_OFFSET || 0);
const SOURCE = process.env.REGISTRY_SOURCE || "needs_ats";
const PROMOTION_REPORT_PATH =
  process.env.PROMOTION_REPORT_PATH ||
  path.join(process.cwd(), "reports", "phase6-registry-promotion.json");
const REPORT_PATH =
  process.env.REPORT_PATH ||
  path.join(process.cwd(), "reports", `phase6-ats-${SOURCE}-${OFFSET}-${LIMIT}.json`);
const STARTUP_RADAR_REPORT_PATH =
  process.env.STARTUP_RADAR_REPORT_PATH ||
  path.join(process.cwd(), "reports", "startup-lead-radar.json");
const INVALID_ATS_SLUGS = new Set([
  "embed",
  "job_board",
  "job_app",
  "jobs",
  "careers",
  "application",
]);
const GENERIC_COMPANY_SLUGS = new Set(["remote", "jobs", "careers"]);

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
        "User-Agent": "NextOfferBot/4.0 ATSVerifier",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function readText(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) return "";
  return res.text();
}

function addCandidate(candidates, atsType, atsSlug, evidence) {
  if (!atsType || !atsSlug) return;
  const slug = safeText(atsSlug).replace(/\/$/, "");
  if (!slug || INVALID_ATS_SLUGS.has(slug.toLowerCase())) return;
  if (atsType === "keka" && /^(cdn|static|assets)\.keka\.com$/i.test(slug)) return;
  const key = `${atsType}:${slug}`;
  if (candidates.has(key)) return;

  candidates.set(key, {
    atsType,
    atsSlug: slug,
    evidence: safeText(evidence, 120),
  });
}

function comparableSlug(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(inc|ltd|labs|lab|technologies|technology|software|private|limited|pvt|group|hq)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function isLikelySameCompany(company, candidate) {
  if (candidate.evidence === "current registry entry") return true;
  if (candidate.atsType === "keka" && /\.keka\.com/i.test(candidate.evidence || "")) {
    return true;
  }
  if (candidate.atsType === "oracle_cloud" && /oraclecloud\.com/i.test(candidate.evidence || "")) {
    return true;
  }

  const companySlug = comparableSlug(company.name);
  const atsSlug = comparableSlug(candidate.atsSlug);

  if (!companySlug || !atsSlug) return false;
  if (GENERIC_COMPANY_SLUGS.has(companySlug)) return atsSlug === companySlug;
  return atsSlug.includes(companySlug) || companySlug.includes(atsSlug);
}

function loadPromotionStatusByName() {
  if (!fs.existsSync(PROMOTION_REPORT_PATH)) return new Map();

  try {
    const report = JSON.parse(fs.readFileSync(PROMOTION_REPORT_PATH, "utf8"));
    const rows = Array.isArray(report.results) ? report.results : [];
    return new Map(
      rows
        .filter((row) => row.company && row.suggestedStatus)
        .map((row) => [companyNameKey({ name: row.company }), row.suggestedStatus]),
    );
  } catch (_) {
    return new Map();
  }
}

function detectAtsSignals(text = "") {
  const haystack = String(text || "");
  const signals = [];
  const patterns = [
    { atsType: "keka", regex: /\bkeka\.com\b|\.keka\.com\/(?:careers|jobs|career)/i },
    { atsType: "zoho_recruit", regex: /recruit\.zohopublic\.|zohorecruit|zoho\s+recruit/i },
    { atsType: "freshteam", regex: /freshteam\.com\/jobs|freshteam\.com|freshteam/i },
    { atsType: "darwinbox", regex: /darwinbox\.|darwinbox/i },
    { atsType: "workday", regex: /myworkdayjobs\.com|workdayjobs\.com/i },
    { atsType: "icims", regex: /icims\.com|\.icims\./i },
    { atsType: "successfactors", regex: /successfactors\.|sap\.com\/.*career/i },
    { atsType: "oracle_cloud", regex: /oraclecloud\.com\/hcmUI|oraclecloud\.com.*jobs/i },
    { atsType: "bamboohr", regex: /bamboohr\.com\/careers/i },
    { atsType: "jobvite", regex: /jobs\.jobvite\.com|jobvite\.com/i },
    { atsType: "greenhouse", regex: /greenhouse\.io|job-boards\.greenhouse\.io/i },
    { atsType: "ashby", regex: /ashbyhq\.com/i },
    { atsType: "lever", regex: /lever\.co/i },
    { atsType: "workable", regex: /workable\.com/i },
    { atsType: "recruitee", regex: /recruitee\.com/i },
    { atsType: "smartrecruiters", regex: /smartrecruiters\.com/i },
    { atsType: "pyjamahr", regex: /jobs\.pyjamahr\.com/i },
  ];

  for (const pattern of patterns) {
    const match = haystack.match(pattern.regex);
    if (match) {
      signals.push({
        atsType: pattern.atsType,
        evidence: safeText(match[0], 120),
      });
    }
  }

  return signals;
}

function detectAtsFromHtml(html = "") {
  const candidates = new Map();
  const patterns = [
    {
      atsType: "greenhouse",
      regex: /boards-api\.greenhouse\.io\/v1\/boards\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "greenhouse",
      regex: /boards\.greenhouse\.io\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "greenhouse",
      regex: /job-boards\.greenhouse\.io\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "greenhouse",
      regex: /greenhouse\.io\/embed\/job_board\?for=([^&"'\s]+)/gi,
    },
    {
      atsType: "ashby",
      regex: /api\.ashbyhq\.com\/posting-api\/job-board\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "ashby",
      regex: /jobs\.ashbyhq\.com\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "lever",
      regex: /api\.lever\.co\/v0\/postings\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "lever",
      regex: /jobs\.lever\.co\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "workable",
      regex: /apply\.workable\.com\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "recruitee",
      regex: /https?:\/\/([^.\s"'/?]+)\.recruitee\.com/gi,
    },
    {
      atsType: "smartrecruiters",
      regex: /api\.smartrecruiters\.com\/v1\/companies\/([^/\s"'?&]+)\/postings/gi,
    },
    {
      atsType: "smartrecruiters",
      regex: /jobs\.smartrecruiters\.com\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "pyjamahr",
      regex: /jobs\.pyjamahr\.com\/([^/\s"'?&]+)/gi,
    },
    {
      atsType: "workday",
      regex: /https?:\/\/([^/\s"']*myworkdayjobs\.com)\/([^/\s"'?#]+)/gi,
    },
    {
      atsType: "oracle_cloud",
      regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[^/\s"']+\/sites\/([^/\s"'?#]+)/gi,
    },
    {
      atsType: "oracle_cloud",
      regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmRestApi\/resources\/[^"'\s<>]+?siteNumber(?:=|%3D)([^,&"'\s<>%]+)/gi,
    },
    {
      atsType: "freshteam",
      regex: /https?:\/\/([^/\s"']+\.freshteam\.com)\/jobs(?:[/?#][^"'\s<>]*)?/gi,
    },
    {
      atsType: "keka",
      regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers\/jobdetails\/\d+/gi,
    },
    {
      atsType: "keka_embed",
      regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers\/api\/embedjobs\/js\/([a-f0-9-]+)/gi,
    },
    {
      atsType: "keka",
      regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers(?:[/?#][^"'\s<>]*)?/gi,
    },
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern.regex)) {
      if (pattern.atsType === "workday") {
        const host = decodeURIComponent(match[1]);
        const tenant = host.split(".")[0];
        const site = decodeURIComponent(match[2]);
        addCandidate(candidates, pattern.atsType, `${host}|${tenant}|${site}`, match[0]);
      } else if (pattern.atsType === "oracle_cloud") {
        const host = decodeURIComponent(match[1]).replace(/^https?:\/\//, "");
        const siteNumber = decodeURIComponent(match[2] || "CX");
        addCandidate(candidates, pattern.atsType, `${host}|${siteNumber}`, match[0]);
      } else if (pattern.atsType === "keka_embed") {
        addCandidate(
          candidates,
          "keka",
          `${decodeURIComponent(match[1])}|${decodeURIComponent(match[2])}|default`,
          match[0],
        );
      } else if (pattern.atsType === "keka") {
        addCandidate(candidates, pattern.atsType, decodeURIComponent(match[1]), match[0]);
      } else if (pattern.atsType === "freshteam") {
        addCandidate(candidates, pattern.atsType, decodeURIComponent(match[1]), match[0]);
      } else {
        addCandidate(candidates, pattern.atsType, decodeURIComponent(match[1]), match[0]);
      }
    }
  }

  return [...candidates.values()];
}

function extractKekaCareerportalUrls(html = "", baseUrl = "") {
  const urls = new Set();
  const patterns = [
    /fetch\(["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
    /["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of String(html).matchAll(pattern)) {
      try {
        urls.add(new URL(match[1], baseUrl).toString());
      } catch (_) {
        continue;
      }
    }
  }

  return [...urls].slice(0, 3);
}

async function discoverKekaDocumentCandidates(html = "", baseUrl = "") {
  const candidates = [];

  for (const url of extractKekaCareerportalUrls(html, baseUrl)) {
    const documentHtml = await readText(url);
    candidates.push(...detectAtsFromHtml(documentHtml));
    await sleep(100);
  }

  return candidates;
}

function parseWorkdayBoard(atsSlug = "") {
  const raw = safeText(atsSlug);
  if (!raw) return null;

  if (raw.includes("|")) {
    const [host, tenant, site] = raw.split("|").map((part) => part.trim()).filter(Boolean);
    if (host && tenant && site) {
      return {
        host: host.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        tenant,
        site,
      };
    }
  }

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    const host = url.host;
    const tenant = host.split(".")[0];
    const site = url.pathname.split("/").filter(Boolean)[0];
    if (!host || !tenant || !site) return null;
    return { host, tenant, site };
  } catch (_) {
    return null;
  }
}

function loadStartupPriorityCompanies(startupLeadCandidates = []) {
  if (!fs.existsSync(STARTUP_RADAR_REPORT_PATH)) return [];

  let report;
  try {
    report = JSON.parse(fs.readFileSync(STARTUP_RADAR_REPORT_PATH, "utf8"));
  } catch (_) {
    return [];
  }

  const byName = new Map(
    startupLeadCandidates.map((company) => [companyNameKey(company), company]),
  );

  return (report.nextVerifierQueue || [])
    .map((row) => {
      const base = byName.get(companyNameKey({ name: row.company })) || {};
      return {
        ...base,
        name: row.company,
        priority: 2,
        atsType: row.atsType || base.atsType || "unknown",
        atsSlug: row.atsSlug || base.atsSlug || "",
        careersUrl: row.url || base.careersUrl || "",
        remoteIndiaConfidence: base.remoteIndiaConfidence || "unverified",
        registryStatus: base.registryStatus || "candidate",
        indiaHiring: base.indiaHiring || "unverified",
        remotePolicy: base.remotePolicy || "india_only_until_verified",
        seedSource: "startup-priority-radar",
      };
    })
    .filter((company) => company.name && company.careersUrl);
}

async function validateCandidate(candidate, company = {}) {
  try {
    if (candidate.atsType === "greenhouse") {
      const res = await fetchWithTimeout(
        `https://boards-api.greenhouse.io/v1/boards/${candidate.atsSlug}/jobs?content=false`,
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      return { ...candidate, works: true, jobs: data.jobs?.length || 0 };
    }

    if (candidate.atsType === "ashby") {
      const res = await fetchWithTimeout(
        `https://api.ashbyhq.com/posting-api/job-board/${candidate.atsSlug}?includeCompensation=false`,
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      return { ...candidate, works: true, jobs: data.jobs?.length || 0 };
    }

    if (candidate.atsType === "lever") {
      const res = await fetchWithTimeout(
        `https://api.lever.co/v0/postings/${candidate.atsSlug}?mode=json`,
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      return { ...candidate, works: true, jobs: Array.isArray(data) ? data.length : 0 };
    }

    if (candidate.atsType === "workable") {
      const res = await fetchWithTimeout(
        `https://apply.workable.com/api/v3/accounts/${candidate.atsSlug}/jobs`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: "",
            location: [],
            workplace: [],
            department: [],
          }),
        },
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      return { ...candidate, works: true, jobs: data.results?.length || 0 };
    }

    if (candidate.atsType === "recruitee") {
      const res = await fetchWithTimeout(
        `https://${candidate.atsSlug}.recruitee.com/api/offers/`,
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      const offers = Array.isArray(data) ? data : data.offers || data.jobs || [];
      return { ...candidate, works: true, jobs: offers.length };
    }

    if (candidate.atsType === "smartrecruiters") {
      const res = await fetchWithTimeout(
        `https://api.smartrecruiters.com/v1/companies/${candidate.atsSlug}/postings`,
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      const postings = Array.isArray(data) ? data : data.content || data.postings || [];
      return { ...candidate, works: true, jobs: postings.length };
    }

    if (candidate.atsType === "pyjamahr") {
      const jobs = await fetchCompanyJobs({
        name: company.name || candidate.atsSlug,
        atsType: "pyjamahr",
        atsSlug: candidate.atsSlug,
        careersUrl: `https://jobs.pyjamahr.com/${candidate.atsSlug}`,
      });
      return { ...candidate, works: jobs.length > 0, jobs: jobs.length };
    }

    if (candidate.atsType === "keka") {
      const [hostPart, identifier, portalName = "default"] = String(candidate.atsSlug || "")
        .split("|")
        .map((part) => part.trim())
        .filter(Boolean);
      const host = String(hostPart || "")
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");
      if (!host.endsWith(".keka.com")) return { ...candidate, works: false, jobs: 0 };
      if (identifier) {
        const res = await fetchWithTimeout(
          `https://${host}/careers/api/embedjobs/${portalName}/active/${identifier}`,
          { headers: { Accept: "application/json" } },
        );
        if (!res.ok) return { ...candidate, works: false, jobs: 0 };
        const data = await res.json();
        return { ...candidate, works: Array.isArray(data), jobs: Array.isArray(data) ? data.length : 0 };
      }

      const res = await fetchWithTimeout(`https://${host}/careers`);
      let html = res.ok ? await res.text() : "";

      const embeddedCandidate = [
        ...detectAtsFromHtml(html),
        ...(await discoverKekaDocumentCandidates(html, `https://${host}/careers`)),
      ].find(
        (item) =>
          item.atsType === "keka" &&
          String(item.atsSlug || "").includes("|") &&
          String(item.atsSlug || "").startsWith(host),
      );

      if (embeddedCandidate) {
        return validateCandidate(embeddedCandidate, company);
      }

      if (!html && company.careersUrl) {
        const fallbackRes = await fetchWithTimeout(company.careersUrl);
        if (fallbackRes.ok) html = await fallbackRes.text();
      }

      let jobs = new Set(
        [...html.matchAll(/https?:\/\/[^"'\s<>]+\.keka\.com\/careers\/jobdetails\/(\d+)/gi)]
          .map((match) => match[1]),
      );

      if (jobs.size === 0 && company.careersUrl) {
        const fallbackRes = await fetchWithTimeout(company.careersUrl);
        const fallbackHtml = fallbackRes.ok ? await fallbackRes.text() : "";
        jobs = new Set(
          [...fallbackHtml.matchAll(/https?:\/\/[^"'\s<>]+\.keka\.com\/careers\/jobdetails\/(\d+)/gi)]
            .map((match) => match[1]),
        );
      }

      return { ...candidate, works: jobs.size > 0, jobs: jobs.size };
    }

    if (candidate.atsType === "freshteam") {
      const raw = String(candidate.atsSlug || "")
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");
      const host = raw.endsWith(".freshteam.com") ? raw : `${raw}.freshteam.com`;
      if (!host.endsWith(".freshteam.com")) return { ...candidate, works: false, jobs: 0 };

      const res = await fetchWithTimeout(`https://${host}/jobs`);
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const html = await res.text();
      const jobs = new Set(
        [...html.matchAll(/href=["']([^"']*\/jobs\/[^"']+)["'][^>]*class=["'][^"']*\bheading\b/gi)]
          .map((match) => match[1]),
      );
      return { ...candidate, works: jobs.size > 0, jobs: jobs.size };
    }

    if (candidate.atsType === "workday") {
      const board = parseWorkdayBoard(candidate.atsSlug);
      if (!board) return { ...candidate, works: false, jobs: 0 };
      const res = await fetchWithTimeout(
        `https://${board.host}/wday/cxs/${board.tenant}/${board.site}/jobs`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            limit: 20,
            offset: 0,
            searchText: "",
          }),
        },
      );
      if (!res.ok) return { ...candidate, works: false, jobs: 0 };
      const data = await res.json();
      return { ...candidate, works: true, jobs: data.jobPostings?.length || 0 };
    }

    if (candidate.atsType === "oracle_cloud") {
      const jobs = await fetchCompanyJobs({
        ...company,
        atsType: "oracle_cloud",
        atsSlug: candidate.atsSlug,
      });
      return { ...candidate, works: jobs.length > 0, jobs: jobs.length };
    }
  } catch (err) {
    return { ...candidate, works: false, jobs: 0, error: err.message };
  }

  return { ...candidate, works: false, jobs: 0 };
}

function selectCompanies() {
  const includeRepoAts = process.env.INCLUDE_REPO_ATS !== "0";
  const seedCandidates = loadAllCandidateCompanies({ includeRepoAts });
  const startupLeadCandidates = loadStartupLeadCompanies();
  const startupPriorityCandidates = loadStartupPriorityCompanies(startupLeadCandidates);
  const promotionStatusByName = loadPromotionStatusByName();
  const merged = [];
  const seen = new Set();
  const seenNames = new Set();

  const inputCompanies =
    SOURCE === "startup_priority"
      ? startupPriorityCandidates
      : SOURCE === "startup_leads"
      ? startupLeadCandidates
      : [...PRODUCT_COMPANY_WATCHLIST, ...seedCandidates];

  for (const company of inputCompanies) {
    const key = companyKey(company);
    const nameKey = companyNameKey(company);
    if (!key || seen.has(key) || seenNames.has(nameKey)) continue;
    seen.add(key);
    seenNames.add(nameKey);
    merged.push(company);
  }

  const companies = merged.filter((company) => {
    const promotedStatus = promotionStatusByName.get(companyNameKey(company));
    if (SOURCE === "all") return true;
    if (SOURCE === "approved") {
      return ["keep", "keep_watch"].includes(company.registryStatus);
    }
    if (SOURCE === "needs_ats" || SOURCE === "fix_ats") {
      const hasCurrentAts =
        company.atsType && company.atsType !== "unknown" && Boolean(company.atsSlug);
      if (SOURCE === "needs_ats") return !hasCurrentAts;
      return hasCurrentAts && !["keep", "keep_watch"].includes(company.registryStatus);
    }
    if (SOURCE === "promotion_needs_ats" || SOURCE === "promotion_fix_ats") {
      return promotedStatus === SOURCE.replace("promotion_", "");
    }
    if (SOURCE === "seeds") return company.seedSource && company.seedSource !== "repo-company-registry";
    if (SOURCE === "startup_priority") return company.seedSource === "startup-priority-radar";
    if (SOURCE === "startup_leads") return company.seedSource === "startup-lead-radar";
    if (SOURCE === "repo_ats") return company.seedSource === "repo-company-registry";
    if (SOURCE === "candidates") return company.registryStatus === "candidate";
    return company.registryStatus === "candidate" || company.registryStatus === "watch";
  });

  return companies.slice(OFFSET, OFFSET + LIMIT);
}

async function verifyCompany(company) {
  const knownCandidates = [];
  if (company.atsType && company.atsType !== "unknown" && company.atsSlug) {
    knownCandidates.push({
      atsType: company.atsType,
      atsSlug: company.atsSlug,
      evidence: "current registry entry",
    });
  }

  let htmlCandidates = [];
  let signals = [];
  if (company.careersUrl) {
    const html = await readText(company.careersUrl);
    const documentCandidates = await discoverKekaDocumentCandidates(html, company.careersUrl);
    signals = detectAtsSignals(`${company.careersUrl} ${html}`);
    htmlCandidates = [...detectAtsFromHtml(html), ...documentCandidates].filter((candidate) =>
      isLikelySameCompany(company, candidate),
    );
  }

  const merged = new Map();
  for (const candidate of [...knownCandidates, ...htmlCandidates]) {
    addCandidate(merged, candidate.atsType, candidate.atsSlug, candidate.evidence);
  }

  const validated = [];
  for (const candidate of merged.values()) {
    validated.push(await validateCandidate(candidate, company));
    await sleep(150);
  }

  const currentJobs = await fetchCompanyJobs(company);
  return {
    company,
    currentJobs: currentJobs.length,
    signals,
    candidates: validated.sort((a, b) => Number(b.works) - Number(a.works) || b.jobs - a.jobs),
  };
}

function printResult(result) {
  const { company, currentJobs, candidates } = result;
  const best = candidates.find((candidate) => candidate.works && candidate.jobs > 0);

  console.log(
    `${company.name.padEnd(22)} status=${String(company.registryStatus).padEnd(10)} current=${company.atsType}:${company.atsSlug || "-"} jobs=${String(currentJobs).padStart(3)}`,
  );

  if (best) {
    console.log(
      `  suggested: ${best.atsType}:${best.atsSlug} jobs=${best.jobs} evidence=${best.evidence}`,
    );
  } else if (candidates.length) {
    for (const candidate of candidates.slice(0, 3)) {
      console.log(
        `  candidate: ${candidate.atsType}:${candidate.atsSlug} works=${candidate.works} jobs=${candidate.jobs}`,
      );
    }
  } else {
    const signalText = result.signals?.length
      ? result.signals.map((signal) => signal.atsType).join(", ")
      : "none";
    console.log(`  no supported ATS detected from careers page; signals=${signalText}`);
  }
}

function printSignalSummary(results) {
  const counts = new Map();

  for (const result of results) {
    for (const signal of result.signals || []) {
      counts.set(signal.atsType, (counts.get(signal.atsType) || 0) + 1);
    }
  }

  if (!counts.size) return;

  console.log("\nATS pattern signals:");
  for (const [atsType, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${atsType}: ${count}`);
  }
}

async function main() {
  const companies = selectCompanies();
  const results = [];
  console.log("\nATS Verifier\n");
  console.log(`Source: ${SOURCE}`);
  console.log(`Offset: ${OFFSET}`);
  console.log(`Companies checked: ${companies.length}\n`);

  for (const company of companies) {
    try {
      const result = await verifyCompany(company);
      results.push(result);
      printResult(result);
    } catch (err) {
      const result = {
        company,
        currentJobs: 0,
        signals: [],
        candidates: [],
        error: err.message,
      };
      results.push(result);
      console.log(`${company.name}: ${err.message}`);
    }
    await sleep(250);
  }

  printSignalSummary(results);

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: SOURCE,
        offset: OFFSET,
        limit: LIMIT,
        results,
      },
      null,
      2,
    ),
  );
  console.log(`\nReport written: ${REPORT_PATH}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
