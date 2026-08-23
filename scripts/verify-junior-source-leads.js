require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  CONFIG,
  classifyExperienceLevel,
  extractRequiredYears,
  formatMatchDetails,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  isFreshActiveJob,
  isVerifiedLocationEligibleForUser,
  normalizeTerm,
  safeText,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const {
  fetchCompanyJobs,
  isRadarCandidate,
} = require("../frontend/lib/sources/productCompanyRadar");

const INPUT_PATH =
  process.env.JUNIOR_LEADS_INPUT ||
  path.join(process.cwd(), "reports", "junior-source-discovery-leads.json");
const OUTPUT_PATH =
  process.env.JUNIOR_LEADS_VERIFY_REPORT ||
  path.join(process.cwd(), "reports", "junior-source-lead-verification-report.json");
const OFFSET = Number(process.env.JUNIOR_LEADS_VERIFY_OFFSET || 0);
const LIMIT = Number(process.env.JUNIOR_LEADS_VERIFY_LIMIT || 25);
const SAMPLE_LINK_LIMIT = Number(process.env.JUNIOR_LEADS_SAMPLE_LINK_LIMIT || 4);
const FETCH_DELAY_MS = Number(process.env.JUNIOR_LEADS_VERIFY_DELAY_MS || 350);
const FETCH_TIMEOUT = Number(process.env.JUNIOR_LEADS_VERIFY_TIMEOUT || CONFIG.FETCH_TIMEOUT || 25000);
const MIN_SCORE = Number(process.env.JUNIOR_LEADS_VERIFY_MIN_SCORE || 70);
const ALLOW_ATS_SLUG_GUESSES = process.env.ALLOW_ATS_SLUG_GUESSES === "true";

const STRICT_LOCATION_STATUSES = new Set([
  "india_verified",
  "india_remote_verified",
  "india_hybrid_verified",
  "india_onsite_verified",
  "global_india_eligible",
]);

const SENIOR_REJECT_TERMS = [
  "senior",
  "staff",
  "principal",
  "lead",
  "tech lead",
  "architect",
  "manager",
  "director",
  "head of",
  "sde 3",
  "sde iii",
  "software engineer iii",
  "engineer iii",
];

const ROLE_PROFILES = [
  {
    key: "zero_to_four",
    label: "0-4/open-level",
    job_role: "Software Engineer",
    keywords: "associate software engineer, junior software engineer, software engineer i, sde i, intern, trainee, backend, frontend, full stack, qa, implementation engineer, product support engineer",
    experience_level: "0-4 years",
  },
  {
    key: "two_to_six",
    label: "2-6/core",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, spring, python, node, react, qa, devops",
    experience_level: "Any experience",
  },
  {
    key: "sales_growth_0_4",
    label: "Sales/Growth 0-4",
    job_role: "Sales / Business Development",
    keywords: "sales development representative, business development representative, inside sales, growth associate, marketing associate, account executive",
    experience_level: "0-4 years",
  },
  {
    key: "senior",
    label: "Senior",
    job_role: "Software Engineer",
    keywords: "senior software engineer, staff engineer, lead engineer, principal engineer, architect",
    experience_level: "4+ years",
  },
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
        "User-Agent": "NextOfferBot/4.0 JuniorLeadVerifier",
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing input report: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function comparable(value = "") {
  return normalizeTerm(value)
    .replace(/\b(private|limited|pvt|ltd|inc|llc|group|technologies|technology|software|solutions|systems|international)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function looseSlug(value = "") {
  return normalizeTerm(value)
    .replace(/&/g, "and")
    .replace(/\b(private|limited|pvt|ltd|inc|llc|group|technologies|technology|software|solutions|systems|international)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function isLikelySameCompany(companyName, candidate) {
  const company = comparable(companyName);
  const slug = comparable(candidate.atsSlug || "");
  const evidence = comparable(candidate.evidence || "");
  if (!company || (!slug && !evidence)) return false;
  if (slug && (slug.includes(company) || company.includes(slug))) return true;
  if (evidence && evidence.includes(company)) return true;
  if (candidate.source === "lead-final-url") return true;
  if (
    candidate.atsType === "oracle_cloud" &&
    /oraclecloud\.com/i.test(candidate.evidence || "") &&
    candidate.source !== "slug-guess"
  ) {
    return true;
  }
  return false;
}

function candidateKey(candidate) {
  return `${candidate.atsType}:${candidate.atsSlug}`.toLowerCase();
}

function addCandidate(map, atsType, atsSlug, evidence, source) {
  const type = safeText(atsType);
  const slug = safeText(atsSlug).replace(/\/$/, "");
  if (!type || !slug) return;
  if (["embed", "job_board", "jobs", "careers", "application"].includes(slug.toLowerCase())) return;
  if (type === "keka" && /^(cdn|static|assets)\.keka\.com$/i.test(slug)) return;

  const item = {
    atsType: type,
    atsSlug: slug,
    evidence: safeText(evidence, 180),
    source,
  };
  const key = candidateKey(item);
  if (!map.has(key)) map.set(key, item);
}

function detectAtsFromText(text = "", source = "html") {
  const candidates = new Map();
  const haystack = String(text || "");
  const patterns = [
    { atsType: "greenhouse", regex: /boards-api\.greenhouse\.io\/v1\/boards\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /boards\.greenhouse\.io\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /job-boards\.greenhouse\.io\/([^/\s"'?&]+)/gi },
    { atsType: "greenhouse", regex: /greenhouse\.io\/embed\/job_board\?for=([^&"'\s]+)/gi },
    { atsType: "ashby", regex: /api\.ashbyhq\.com\/posting-api\/job-board\/([^/\s"'?&]+)/gi },
    { atsType: "ashby", regex: /jobs\.ashbyhq\.com\/([^/\s"'?&]+)/gi },
    { atsType: "lever", regex: /api\.lever\.co\/v0\/postings\/([^/\s"'?&]+)/gi },
    { atsType: "lever", regex: /jobs\.lever\.co\/([^/\s"'?&]+)/gi },
    { atsType: "workable", regex: /apply\.workable\.com\/([^/\s"'?&]+)/gi },
    { atsType: "recruitee", regex: /https?:\/\/([^.\s"'/?]+)\.recruitee\.com/gi },
    { atsType: "smartrecruiters", regex: /api\.smartrecruiters\.com\/v1\/companies\/([^/\s"'?&]+)\/postings/gi },
    { atsType: "smartrecruiters", regex: /jobs\.smartrecruiters\.com\/([^/\s"'?&]+)/gi },
    { atsType: "pyjamahr", regex: /jobs\.pyjamahr\.com\/([^/\s"'?&]+)/gi },
    { atsType: "personio", regex: /https?:\/\/([^/\s"']+\.jobs\.personio\.de)(?:\/xml|\/job\/[^"'\s<>]*)?/gi },
    { atsType: "freshteam", regex: /https?:\/\/([^/\s"']+\.freshteam\.com)\/jobs(?:[/?#][^"'\s<>]*)?/gi },
    { atsType: "keka_embed", regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers\/api\/embedjobs\/js\/([a-f0-9-]+)/gi },
    { atsType: "keka", regex: /https?:\/\/([^/\s"']+\.keka\.com)\/careers(?:[/?#][^"'\s<>]*)?/gi },
    { atsType: "workday", regex: /https?:\/\/([^/\s"']*myworkdayjobs\.com)\/([^/\s"'?#]+)/gi },
    { atsType: "oracle_cloud", regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[^/\s"']+\/sites\/([^/\s"'?#]+)/gi },
    { atsType: "oracle_cloud", regex: /https?:\/\/([^/\s"']+\.oraclecloud\.com)\/hcmRestApi\/resources\/[^"'\s<>]+?siteNumber(?:=|%3D)([^,&"'\s<>%]+)/gi },
  ];

  for (const pattern of patterns) {
    for (const match of haystack.matchAll(pattern.regex)) {
      if (pattern.atsType === "workday") {
        const host = decodeURIComponent(match[1]).replace(/^https?:\/\//, "");
        const tenant = host.split(".")[0];
        const site = decodeURIComponent(match[2]);
        addCandidate(candidates, "workday", `${host}|${tenant}|${site}`, match[0], source);
      } else if (pattern.atsType === "keka_embed") {
        addCandidate(
          candidates,
          "keka",
          `${decodeURIComponent(match[1])}|${decodeURIComponent(match[2])}|default`,
          match[0],
          source,
        );
      } else if (pattern.atsType === "freshteam") {
        addCandidate(candidates, "freshteam", decodeURIComponent(match[1]), match[0], source);
      } else if (pattern.atsType === "oracle_cloud") {
        const host = decodeURIComponent(match[1]).replace(/^https?:\/\//, "");
        const siteNumber = decodeURIComponent(match[2] || "CX");
        addCandidate(candidates, "oracle_cloud", `${host}|${siteNumber}`, match[0], source);
      } else {
        addCandidate(candidates, pattern.atsType, decodeURIComponent(match[1]), match[0], source);
      }
    }
  }

  return [...candidates.values()];
}

function detectKekaDocumentUrls(html = "", baseUrl = "") {
  const urls = new Set();
  const patterns = [
    /fetch\(["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
    /["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of String(html || "").matchAll(pattern)) {
      try {
        urls.add(new URL(match[1], baseUrl).toString());
      } catch (_) {
        continue;
      }
    }
  }

  return [...urls].slice(0, 3);
}

function extractOutboundApplyLinks(html = "", baseUrl = "") {
  const urls = new Set();
  const patterns = [
    /href=["']([^"']*\/land\/ad\/[^"']+)["'][^>]*(?:data-js=["']apply["']|class=["'][^"']*apply[^"']*)/gi,
    /data-js=["']apply["'][^>]*href=["']([^"']+)["']/gi,
    /href=["']([^"']+)["'][^>]*data-js=["']apply["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of String(html || "").matchAll(pattern)) {
      try {
        urls.add(new URL(match[1], baseUrl).toString());
      } catch (_) {
        continue;
      }
    }
  }

  return [...urls].slice(0, 2);
}

async function collectCandidatesFromUrl(url, source, candidates, evidenceLinks, title = "") {
  const res = await fetchWithTimeout(url, { redirect: "follow" });
  const finalUrl = res.url || url;
  const contentType = res.headers.get("content-type") || "";
  const html = contentType.includes("text") || contentType.includes("html")
    ? await res.text()
    : "";

  evidenceLinks.push({
    title,
    source,
    inputUrl: url,
    finalUrl,
    status: res.status,
  });

  for (const candidate of [
    ...detectAtsFromText(finalUrl, "lead-final-url"),
    ...detectAtsFromText(html, "lead-html"),
  ]) {
    candidates.set(candidateKey(candidate), candidate);
  }

  for (const documentUrl of detectKekaDocumentUrls(html, finalUrl)) {
    try {
      const documentRes = await fetchWithTimeout(documentUrl);
      const documentHtml = documentRes.ok ? await documentRes.text() : "";
      for (const candidate of detectAtsFromText(documentHtml, "keka-careerportal-document")) {
        candidates.set(candidateKey(candidate), candidate);
      }
    } catch (_) {
      continue;
    }
  }

  for (const outboundUrl of extractOutboundApplyLinks(html, finalUrl)) {
    try {
      const outboundRes = await fetchWithTimeout(outboundUrl, { redirect: "follow" });
      const outboundFinalUrl = outboundRes.url || outboundUrl;
      const outboundContentType = outboundRes.headers.get("content-type") || "";
      const outboundHtml =
        outboundContentType.includes("text") || outboundContentType.includes("html")
          ? await outboundRes.text()
          : "";

      evidenceLinks.push({
        title,
        source: `${source}:outbound-apply`,
        inputUrl: outboundUrl,
        finalUrl: outboundFinalUrl,
        status: outboundRes.status,
      });

      for (const candidate of [
        ...detectAtsFromText(outboundFinalUrl, "apply-final-url"),
        ...detectAtsFromText(outboundHtml, "apply-html"),
      ]) {
        candidates.set(candidateKey(candidate), candidate);
      }
    } catch (err) {
      evidenceLinks.push({
        title,
        source: `${source}:outbound-apply`,
        inputUrl: outboundUrl,
        finalUrl: "",
        status: 0,
        error: err.message,
      });
    }
  }
}

function buildSlugGuessCandidates(companyName = "") {
  const slug = looseSlug(companyName);
  if (!slug || slug.length < 3) return [];

  const variants = Array.from(
    new Set([
      slug,
      slug.replace(/healthcare/g, "healthcare"),
      slug.replace(/international/g, ""),
      slug.replace(/industries/g, ""),
    ].filter(Boolean)),
  ).slice(0, 3);

  return variants.flatMap((variant) => [
    { atsType: "greenhouse", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "ashby", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "lever", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "workable", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "recruitee", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "smartrecruiters", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "pyjamahr", atsSlug: variant, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "personio", atsSlug: `${variant}.jobs.personio.de`, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "freshteam", atsSlug: `${variant}.freshteam.com`, evidence: "validated slug guess", source: "slug-guess" },
    { atsType: "keka", atsSlug: `${variant}.keka.com`, evidence: "validated slug guess", source: "slug-guess" },
  ]);
}

async function collectCandidatesFromLeadLinks(lead) {
  const candidates = new Map();
  const evidenceLinks = [];
  const sampleJobs = Array.isArray(lead.sampleJobs) ? lead.sampleJobs : [];

  for (const sample of sampleJobs.slice(0, SAMPLE_LINK_LIMIT)) {
    if (!sample?.url) continue;

    try {
      await collectCandidatesFromUrl(
        sample.url,
        sample.source,
        candidates,
        evidenceLinks,
        sample.title,
      );
    } catch (err) {
      evidenceLinks.push({
        title: sample.title,
        source: sample.source,
        inputUrl: sample.url,
        finalUrl: "",
        status: 0,
        error: err.message,
      });
    }

    await sleep(150);
  }

  if (ALLOW_ATS_SLUG_GUESSES) {
    for (const candidate of buildSlugGuessCandidates(lead.company)) {
      candidates.set(candidateKey(candidate), candidate);
    }
  }

  return {
    candidates: [...candidates.values()],
    evidenceLinks,
  };
}

function summarizeJob(job, profile, score = 0) {
  const user = {
    id: `lead-verify-${profile.key}`,
    job_role: profile.job_role,
    keywords: profile.keywords,
    experience_level: profile.experience_level,
    location: "India / Remote",
  };
  const locationFit = getLocationFit(job, user);
  const freshness = getFreshnessInfo(job);

  return {
    title: job.title,
    company: job.company,
    location: job.location,
    locationStatus: locationFit.status,
    experienceLevel: classifyExperienceLevel(job),
    requiredYears: extractRequiredYears(job),
    freshness: freshness.bucket,
    freshnessLabel: freshness.label,
    score,
    posted: job.posted || "",
    url: job.url,
    why: formatMatchDetails(getMatchDetails(job, user)),
  };
}

function isLikelySeniorJunk(job) {
  const text = normalizeTerm(`${job.title || ""} ${job.description || ""}`);
  return SENIOR_REJECT_TERMS.some((term) => text.includes(term));
}

function getProfileMatches(jobs, profile) {
  const user = {
    id: `lead-verify-${profile.key}`,
    job_role: profile.job_role,
    keywords: profile.keywords,
    experience_level: profile.experience_level,
    location: "India / Remote",
  };

  return jobs
    .map((job) => {
      if (profile.key === "two_to_six") {
        const level = classifyExperienceLevel(job);
        const years = extractRequiredYears(job);
        if (level === "manager") return null;
        if (isLikelySeniorJunk(job) && (years.min === null || years.min > 6)) return null;
        if (years.min !== null && years.min > 6) return null;
      }

      const reason = getProfileRejectionReason(job, user, { skipFresh: true });
      if (reason) return null;
      const score = scoreOpportunityForUser(job, user, { skipFresh: true });
      if (score < MIN_SCORE) return null;
      return summarizeJob(job, profile, score);
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

function buildLaneStats(strictJobs) {
  const lanes = {};

  for (const profile of ROLE_PROFILES) {
    const matches = getProfileMatches(strictJobs, profile);
    lanes[profile.key] = {
      label: profile.label,
      matches: matches.length,
      freshMatches: matches.filter((job) =>
        ["hot", "fresh", "recent", "newly_discovered"].includes(job.freshness),
      ).length,
      samples: matches.slice(0, 8),
    };
  }

  return lanes;
}

function decide(stats) {
  const hasFreshLane =
    stats.lanes.zero_to_four.freshMatches > 0 ||
    stats.lanes.two_to_six.freshMatches > 0 ||
    stats.lanes.sales_growth_0_4.freshMatches > 0 ||
    stats.lanes.senior.freshMatches > 0;
  const needsOfficialCareersConfirmation =
    stats.verifiedCandidates.length > 0 &&
    stats.verifiedCandidates.every((candidate) => candidate.source === "slug-guess");

  if (!stats.verifiedCandidates.length) return "reject_no_verified_direct_source";
  if (stats.directJobs === 0) return "reject_no_direct_jobs";
  if (stats.strictIndiaEligible === 0) return "reject_no_strict_india_jobs";
  if (stats.freshStrictIndia === 0 && stats.zeroToFourMatches === 0) return "watch_stale_or_unknown_freshness";

  if (needsOfficialCareersConfirmation) {
    if (stats.lanes.zero_to_four.freshMatches > 0 || stats.lanes.sales_growth_0_4.freshMatches > 0) {
      return "manual_confirm_keep_watch_candidate_junior";
    }
    if (hasFreshLane && stats.strictIndiaEligible >= 2) {
      return "manual_confirm_keep_watch_candidate";
    }
    return "manual_confirm_watch_candidate";
  }

  if (stats.lanes.zero_to_four.freshMatches > 0 || stats.lanes.sales_growth_0_4.freshMatches > 0) {
    return "keep_watch_candidate_junior";
  }
  if (hasFreshLane && stats.strictIndiaEligible >= 2) return "keep_watch_candidate";
  return "watch_candidate";
}

async function validateCandidate(lead, candidate) {
  if (!isLikelySameCompany(lead.company, candidate)) {
    return {
      ...candidate,
      works: false,
      jobs: 0,
      directJobs: [],
      error: "candidate did not pass same-company check",
    };
  }

  try {
    const company = {
      name: lead.company,
      priority: 3,
      atsType: candidate.atsType,
      atsSlug: candidate.atsSlug,
      careersUrl: candidate.evidence?.startsWith("http") ? candidate.evidence : "",
      remoteIndiaConfidence: "unverified",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    };
    const jobs = await fetchCompanyJobs(company);
    return {
      ...candidate,
      works: jobs.length > 0,
      jobs: jobs.length,
      directJobs: jobs,
    };
  } catch (err) {
    return {
      ...candidate,
      works: false,
      jobs: 0,
      directJobs: [],
      error: err.message,
    };
  }
}

async function verifyLead(lead) {
  const { candidates, evidenceLinks } = await collectCandidatesFromLeadLinks(lead);
  const validated = [];
  const seen = new Set();

  for (const candidate of candidates) {
    const key = candidateKey(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    const result = await validateCandidate(lead, candidate);
    validated.push(result);
    await sleep(120);
  }

  const verifiedCandidates = validated
    .filter((candidate) => candidate.works && candidate.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs);
  const directJobs = verifiedCandidates.flatMap((candidate) => candidate.directJobs || []);
  const radarJobs = directJobs.filter(isRadarCandidate);
  const locationUser = { location: "India / Remote" };
  const strictJobs = radarJobs.filter((job) =>
    isVerifiedLocationEligibleForUser(job, locationUser),
  );
  const strictByLocation = strictJobs.reduce((acc, job) => {
    const status = getLocationFit(job, locationUser).status;
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});
  const lanes = buildLaneStats(strictJobs);

  const stats = {
    company: lead.company,
    leadScore: lead.score,
    leadFreshJobs: lead.freshJobs,
    leadJuniorJobs: lead.juniorJobs,
    leadSources: lead.sources || [],
    leadSampleTitles: (lead.sampleJobs || []).map((job) => job.title).slice(0, 8),
    evidenceLinks,
    candidatesChecked: validated.map((candidate) => ({
      atsType: candidate.atsType,
      atsSlug: candidate.atsSlug,
      evidence: candidate.evidence,
      source: candidate.source,
      works: candidate.works,
      jobs: candidate.jobs,
      error: candidate.error || "",
    })),
    verifiedCandidates: verifiedCandidates.map((candidate) => ({
      atsType: candidate.atsType,
      atsSlug: candidate.atsSlug,
      evidence: candidate.evidence,
      source: candidate.source,
      jobs: candidate.jobs,
    })),
    directJobs: directJobs.length,
    radarCandidates: radarJobs.length,
    strictIndiaEligible: strictJobs.length,
    freshStrictIndia: strictJobs.filter(isFreshActiveJob).length,
    strictByLocation,
    zeroToFourMatches: lanes.zero_to_four.matches,
    lanes,
    sampleStrictJobs: strictJobs.slice(0, 10).map((job) =>
      summarizeJob(job, ROLE_PROFILES[0]),
    ),
    decision: "",
  };

  stats.decision = decide(stats);
  return stats;
}

function buildReport(results, partial = false) {
  const summary = results.reduce((acc, row) => {
    acc[row.decision] = (acc[row.decision] || 0) + 1;
    return acc;
  }, {});

  return {
    generatedAt: new Date().toISOString(),
    partial,
    purpose:
      "Verify API-discovered junior company leads through direct careers/ATS proof. Do not promote automatically.",
    inputPath: INPUT_PATH,
    offset: OFFSET,
    limit: LIMIT,
    sampleLinkLimit: SAMPLE_LINK_LIMIT,
    minScore: MIN_SCORE,
    allowAtsSlugGuesses: ALLOW_ATS_SLUG_GUESSES,
    promotionRule:
      "Only keep_watch candidates with verified direct source + strict India jobs + fresh 0-4/open/core/senior lane proof should be manually promoted.",
    summary,
    results,
  };
}

function writeReport(results, partial = false) {
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(buildReport(results, partial), null, 2)}\n`);
}

function printReport(results) {
  const report = buildReport(results, false);
  console.log("\nJunior source lead verification\n");
  console.log(`Leads checked: ${results.length}`);
  console.log(`Summary: ${JSON.stringify(report.summary)}`);

  for (const row of results.slice(0, 15)) {
    console.log(
      `- [${row.decision}] ${row.company} direct=${row.directJobs} strict=${row.strictIndiaEligible} fresh=${row.freshStrictIndia} 0-4=${row.lanes.zero_to_four.matches}/${row.lanes.zero_to_four.freshMatches} 2-6=${row.lanes.two_to_six.matches}/${row.lanes.two_to_six.freshMatches}`,
    );
    for (const candidate of row.verifiedCandidates.slice(0, 2)) {
      console.log(`  * ${candidate.atsType}:${candidate.atsSlug} jobs=${candidate.jobs}`);
    }
    for (const sample of row.lanes.zero_to_four.samples.slice(0, 2)) {
      console.log(`  * 0-4 ${sample.title} | ${sample.location} | ${sample.freshness}`);
    }
  }
}

async function main() {
  const input = readJsonFile(INPUT_PATH);
  const leads = (input.topCompanyLeads || [])
    .filter((lead) => lead.recommendedAction === "verify_direct_ats_now")
    .slice(OFFSET, OFFSET + LIMIT);

  const results = [];

  for (let index = 0; index < leads.length; index += 1) {
    const lead = leads[index];
    console.log(`Verifying ${OFFSET + index + 1}/${OFFSET + leads.length}: ${lead.company}`);
    results.push(await verifyLead(lead));
    results.sort((a, b) => {
      const aFresh = a.lanes.zero_to_four.freshMatches + a.lanes.sales_growth_0_4.freshMatches;
      const bFresh = b.lanes.zero_to_four.freshMatches + b.lanes.sales_growth_0_4.freshMatches;
      if (bFresh !== aFresh) return bFresh - aFresh;
      if (b.strictIndiaEligible !== a.strictIndiaEligible) return b.strictIndiaEligible - a.strictIndiaEligible;
      return b.directJobs - a.directJobs;
    });
    writeReport(results, true);
    await sleep(FETCH_DELAY_MS);
  }

  results.sort((a, b) => {
    const aPriority = a.decision.includes("keep_watch") ? 2 : a.decision.includes("watch") ? 1 : 0;
    const bPriority = b.decision.includes("keep_watch") ? 2 : b.decision.includes("watch") ? 1 : 0;
    if (bPriority !== aPriority) return bPriority - aPriority;
    const aFresh = a.lanes.zero_to_four.freshMatches + a.lanes.sales_growth_0_4.freshMatches;
    const bFresh = b.lanes.zero_to_four.freshMatches + b.lanes.sales_growth_0_4.freshMatches;
    if (bFresh !== aFresh) return bFresh - aFresh;
    if (b.strictIndiaEligible !== a.strictIndiaEligible) return b.strictIndiaEligible - a.strictIndiaEligible;
    return b.directJobs - a.directJobs;
  });

  writeReport(results, false);
  printReport(results);
  console.log(`\nReport: ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
}).then(() => {
  process.exit(0);
});
