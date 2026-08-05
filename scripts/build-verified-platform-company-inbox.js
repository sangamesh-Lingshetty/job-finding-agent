require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  formatMatchDetails,
  getFreshnessInfo,
  getLocationFit,
  getMatchDetails,
  getProfileRejectionReason,
  normalizeTerm,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");
const { fetchVerifiedIndiaGrowthJobs } = require("../frontend/lib/jobSources");
const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyNameKey,
  slugify,
} = require("./lib/companySeeds");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const OUTPUT_JSON =
  process.env.VERIFIED_PLATFORM_COMPANY_INBOX_JSON ||
  path.join(REPORTS_DIR, "verified-platform-company-inbox-latest.json");
const OUTPUT_MD =
  process.env.VERIFIED_PLATFORM_COMPANY_INBOX_MD ||
  path.join(REPORTS_DIR, "verified-platform-company-inbox-latest.md");
const OUTPUT_SEEDS =
  process.env.VERIFIED_PLATFORM_COMPANY_INBOX_SEEDS ||
  path.join(DATA_DIR, "verified-platform-company-inbox.json");

const LEAD_LIMIT = Number(process.env.VERIFIED_PLATFORM_COMPANY_INBOX_LIMIT || 40);
const SAMPLE_LIMIT = Number(process.env.VERIFIED_PLATFORM_COMPANY_SAMPLE_LIMIT || 5);
const MIN_SCORE = Number(process.env.VERIFIED_PLATFORM_COMPANY_MIN_SCORE || 80);

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const SHOULD_UPSERT_SUPABASE = process.env.SUPPLY_COMPANY_LEADS_UPSERT === "1";

const SEED_USERS = [
  {
    id: "verified-platform-software-0-4",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, react, node, sde 1, associate software engineer",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "verified-platform-backend-0-4",
    job_role: "Backend Engineer",
    keywords: "backend, node, java, python, api, microservices, spring boot",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "verified-platform-fullstack-0-4",
    job_role: "Full Stack Engineer",
    keywords: "full stack, react, node, typescript, java, python, spring boot",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "verified-platform-frontend-0-4",
    job_role: "Frontend Engineer",
    keywords: "frontend, react, next.js, typescript, javascript",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "verified-platform-ai-0-4",
    job_role: "AI / ML Engineer",
    keywords: "ai engineer, ml engineer, machine learning, python, llm, rag, computer vision, ai agents",
    location: "India / Remote",
    experience_level: "0-4 years",
  },
  {
    id: "verified-platform-software-senior",
    job_role: "Software Engineer",
    keywords: "software engineer, backend, frontend, full stack, java, python, react, node, distributed systems",
    location: "India / Remote",
    experience_level: "4+ years",
  },
  {
    id: "verified-platform-backend-senior",
    job_role: "Backend Engineer",
    keywords: "backend, java, python, node, golang, microservices, distributed systems, system design",
    location: "India / Remote",
    experience_level: "4+ years",
  },
  {
    id: "verified-platform-fullstack-senior",
    job_role: "Full Stack Engineer",
    keywords: "full stack, react, node, typescript, python, java, system design",
    location: "India / Remote",
    experience_level: "4+ years",
  },
  {
    id: "verified-platform-frontend-senior",
    job_role: "Frontend Engineer",
    keywords: "frontend, react, next.js, typescript, javascript, frontend architecture",
    location: "India / Remote",
    experience_level: "4+ years",
  },
  {
    id: "verified-platform-ai-senior",
    job_role: "AI / ML Engineer",
    keywords: "ai engineer, ml engineer, llm, rag, computer vision, python, mlops, ai agents",
    location: "India / Remote",
    experience_level: "4+ years",
  },
];

function safeText(value = "", limit = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function companyKey(value = "") {
  return slugify(value)
    .replace(/\b(private|limited|pvt|ltd|inc|llc|group|technologies|technology|software|systems|labs|lab)\b/g, "")
    .replace(/-/g, "");
}

function isCleanCompanyName(company = "") {
  const value = safeText(company, 180);
  if (!value || value.length < 2) return false;
  if (/https?:|www\.|\.com|\.in|\.io|\.ai|\.co/i.test(value)) return false;
  if (/^[a-z0-9]{18,}$/i.test(value) && !/\s/.test(value)) return false;
  if (/\b(recruiter|recruiting|staffing|consulting|hiring for client|job board)\b/i.test(value)) {
    return false;
  }
  return true;
}

const radarByName = new Map(
  PRODUCT_COMPANY_WATCHLIST.map((company) => [companyNameKey(company), company]),
);

function getKnownRadarCompany(company = "") {
  const exact = radarByName.get(companyNameKey({ name: company }));
  if (exact) return exact;
  const compact = companyKey(company);
  return PRODUCT_COMPANY_WATCHLIST.find((row) => companyKey(row.name) === compact) || null;
}

function bestUserFit(job) {
  const title = normalizeTerm(job.title || "");
  const roleTieBreak = (user = {}) => {
    const role = normalizeTerm(user.job_role || "");
    if (/full\s*stack|fullstack/.test(title) && /full\s*stack/.test(role)) return 4;
    if (/\bbackend\b/.test(title) && /\bbackend\b/.test(role)) return 4;
    if (/\bfront\s*end\b|\bfrontend\b/.test(title) && /\bfrontend\b/.test(role)) return 4;
    if (/\bsde\b|\bsoftware\b/.test(title) && /\bsoftware\b/.test(role)) return 3;
    return 0;
  };
  let best = {
    user: SEED_USERS[0],
    score: 0,
    rejection: "profile",
    why: "",
    roleTieBreak: 0,
  };

  for (const user of SEED_USERS) {
    const rejection = getProfileRejectionReason(job, user);
    const scoreValue = scoreOpportunityForUser(job, user);
    const score = typeof scoreValue === "number" ? scoreValue : Number(scoreValue?.score || 0);
    const tieBreak = roleTieBreak(user);
    if (!rejection && (score > best.score || (score === best.score && tieBreak > best.roleTieBreak))) {
      best = {
        user,
        score,
        rejection: "",
        why: formatMatchDetails(getMatchDetails(job, user)),
        roleTieBreak: tieBreak,
      };
    } else if (best.rejection && (score > best.score || (score === best.score && tieBreak > best.roleTieBreak))) {
      best = {
        user,
        score,
        rejection,
        why: formatMatchDetails(getMatchDetails(job, user)),
        roleTieBreak: tieBreak,
      };
    }
  }

  return best;
}

function isFresh(freshness = {}) {
  return ["hot", "fresh", "recent", "newly_discovered"].includes(freshness.bucket);
}

function isRemote(locationFit = {}) {
  return [
    "india_remote_verified",
    "india_verified",
    "global_india_eligible",
    "no_restriction_remote",
  ].includes(locationFit.status);
}

function summarizeJob(job = {}) {
  const freshness = getFreshnessInfo(job);
  const fit = bestUserFit(job);
  const locationFit = getLocationFit(job, fit.user);

  return {
    id: safeText(job.id, 220),
    title: safeText(job.title, 220),
    company: safeText(job.company, 180),
    location: safeText(job.location, 220),
    source: safeText(job.source, 80),
    url: safeText(job.url, 600),
    posted: safeText(job.posted, 80),
    freshness: freshness.bucket || "",
    freshnessLabel: freshness.label || "",
    postedAgeDays: freshness.posted_age_days,
    firstSeenAgeHours: freshness.first_seen_age_hours,
    locationStatus: locationFit.status || "",
    workMode: isRemote(locationFit) ? "remote" : locationFit.workMode || "other",
    role: fit.user.job_role,
    score: fit.score,
    rejection: fit.rejection,
    why: fit.why,
  };
}

function leadDecision(lead) {
  if (lead.knownRadar?.approved) return "audit_existing_official_source";
  if (lead.remoteFreshStrongJobs > 0) return "resolve_official_source_next";
  if (lead.freshStrongJobs > 0) return "watch_verified_platform_company";
  return "hold_until_fresh_signal";
}

function buildLeads(jobs = []) {
  const grouped = new Map();

  for (const job of jobs) {
    if (!isCleanCompanyName(job.company)) continue;
    const key = companyKey(job.company);
    if (!key) continue;
    const entry = grouped.get(key) || {
      company: safeText(job.company, 180),
      key,
      jobs: [],
    };
    entry.jobs.push(job);
    grouped.set(key, entry);
  }

  return [...grouped.values()]
    .map((entry) => {
      const known = getKnownRadarCompany(entry.company);
      const samples = entry.jobs
        .map(summarizeJob)
        .sort((left, right) => {
          if (right.score !== left.score) return right.score - left.score;
          return String(right.posted || "").localeCompare(String(left.posted || ""));
        });
      const strong = samples.filter((job) => !job.rejection && job.score >= MIN_SCORE);
      const freshStrong = strong.filter((job) => isFresh({ bucket: job.freshness }));
      const remoteFreshStrong = freshStrong.filter((job) => job.workMode === "remote");
      const sources = [...new Set(samples.map((job) => job.source).filter(Boolean))];

      const lead = {
        company: entry.company,
        key: entry.key,
        decision: "",
        priorityScore:
          remoteFreshStrong.length * 100 +
          freshStrong.length * 45 +
          strong.length * 20 +
          (known ? 30 : 0),
        sources,
        totalJobs: samples.length,
        strongJobs: strong.length,
        freshStrongJobs: freshStrong.length,
        remoteFreshStrongJobs: remoteFreshStrong.length,
        roles: [...new Set(strong.map((job) => job.role).filter(Boolean))],
        knownRadar: known
          ? {
              name: known.name,
              atsType: known.atsType || "",
              atsSlug: known.atsSlug || "",
              careersUrl: known.careersUrl || "",
              registryStatus: known.registryStatus || "",
              approved: isApprovedRegistryCompany(known),
            }
          : null,
        sampleJobs: samples.slice(0, SAMPLE_LIMIT),
      };
      lead.decision = leadDecision(lead);
      return lead;
    })
    .filter((lead) => lead.strongJobs > 0)
    .sort((left, right) => {
      if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
      if (right.remoteFreshStrongJobs !== left.remoteFreshStrongJobs) {
        return right.remoteFreshStrongJobs - left.remoteFreshStrongJobs;
      }
      return left.company.localeCompare(right.company);
    })
    .slice(0, LEAD_LIMIT);
}

function buildSeedRows(leads = []) {
  return leads.map((lead) => ({
    name: lead.company,
    source: "verified_platform_company_inbox",
    priority: lead.remoteFreshStrongJobs > 0 ? 1 : 2,
    status: lead.decision,
    sources: lead.sources,
    roles: lead.roles,
    remoteFreshStrongJobs: lead.remoteFreshStrongJobs,
    freshStrongJobs: lead.freshStrongJobs,
    knownRadar: lead.knownRadar,
    sampleJobs: lead.sampleJobs.map((job) => ({
      title: job.title,
      location: job.location,
      source: job.source,
      posted: job.posted,
      url: job.url,
    })),
  }));
}

async function fetchVerifiedPlatformJobsByLane() {
  const jobsById = new Map();
  const lanes = [];

  for (const user of SEED_USERS) {
    const laneJobs = await fetchVerifiedIndiaGrowthJobs([user]);
    lanes.push({
      id: user.id,
      role: user.job_role,
      experience: user.experience_level,
      jobs: laneJobs.length,
    });

    for (const job of laneJobs) {
      if (!job?.id) continue;
      const existing = jobsById.get(job.id);
      const lane = {
        id: user.id,
        role: user.job_role,
        experience: user.experience_level,
      };

      if (existing) {
        existing.discoveryLanes = existing.discoveryLanes || [];
        if (!existing.discoveryLanes.some((item) => item.id === lane.id)) {
          existing.discoveryLanes.push(lane);
        }
        continue;
      }

      jobsById.set(job.id, {
        ...job,
        discoveryLanes: [lane],
      });
    }
  }

  return {
    jobs: [...jobsById.values()],
    lanes,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Verified Platform Company Inbox",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Wellfound/Cutshort/YC-style sources are discovery and evidence. A company becomes direct supply only after official careers/ATS proof passes gates.",
    "",
    "## Summary",
    "",
    `- Raw verified platform jobs: ${report.summary.rawJobs}`,
    `- Clean company leads: ${report.summary.companyLeads}`,
    `- Resolve official source next: ${report.summary.resolveOfficialNext}`,
    `- Existing official sources to audit: ${report.summary.existingOfficialAudit}`,
    `- Remote fresh strong company leads: ${report.summary.remoteFreshStrongCompanyLeads}`,
    "",
    "## Discovery Lanes",
    "",
    "| Lane | Role | Experience | Jobs |",
    "| --- | --- | --- | ---: |",
  ];

  for (const lane of report.discoveryLanes || []) {
    lines.push(`| ${lane.id} | ${lane.role} | ${lane.experience} | ${lane.jobs} |`);
  }

  lines.push(
    "",
    "## Top Leads",
    "",
  );

  for (const lead of report.leads.slice(0, 20)) {
    lines.push(
      `- [${lead.decision}] ${lead.company}: remoteFresh=${lead.remoteFreshStrongJobs}, fresh=${lead.freshStrongJobs}, strong=${lead.strongJobs}, sources=${lead.sources.join(", ")}`,
    );
    if (lead.knownRadar) {
      lines.push(
        `  - Known official: ${lead.knownRadar.atsType}:${lead.knownRadar.atsSlug} (${lead.knownRadar.registryStatus || "status_unknown"})`,
      );
    }
    for (const job of lead.sampleJobs.slice(0, 2)) {
      lines.push(`  - ${job.title} | ${job.location} | ${job.source} | ${job.freshnessLabel}`);
    }
  }

  lines.push(
    "",
    "## Next Move",
    "",
    "Take `resolve_official_source_next` leads first. Find the company careers/ATS page, run radar scout, then promote only passing official sources.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function supabaseHeaders(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function upsertSupabaseLeads(leads = []) {
  if (!SHOULD_UPSERT_SUPABASE) {
    return { attempted: false, ok: false, reason: "SUPPLY_COMPANY_LEADS_UPSERT is not 1" };
  }
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return { attempted: false, ok: false, reason: "SUPABASE_URL or SUPABASE_KEY missing" };
  }

  const rows = leads.map((lead) => ({
    company_key: lead.key,
    company: lead.company,
    decision: lead.decision,
    priority_score: lead.priorityScore,
    sources: lead.sources,
    roles: lead.roles,
    remote_fresh_strong_jobs: lead.remoteFreshStrongJobs,
    fresh_strong_jobs: lead.freshStrongJobs,
    strong_jobs: lead.strongJobs,
    known_radar: lead.knownRadar,
    sample_jobs: lead.sampleJobs,
    last_seen_at: new Date().toISOString(),
  }));

  const response = await fetch(`${SUPABASE_URL}/rest/v1/supply_company_leads`, {
    method: "POST",
    headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
    body: JSON.stringify(rows),
  });

  const text = await response.text();
  if (!response.ok) {
    return {
      attempted: true,
      ok: false,
      reason: safeText(text || `HTTP ${response.status}`, 300),
    };
  }

  return { attempted: true, ok: true, rows: rows.length };
}

async function main() {
  const { jobs, lanes } = await fetchVerifiedPlatformJobsByLane();
  const leads = buildLeads(jobs);
  const supabase = await upsertSupabaseLeads(leads);
  const report = {
    generatedAt: new Date().toISOString(),
    policy: {
      sourceRole: "Verified platforms discover high-signal companies and roles.",
      promotionRule: "Promote only official company ATS/careers sources after scout gates pass.",
      productPromise: "More fresh strong India/global-remote jobs without becoming another job board.",
    },
    summary: {
      rawJobs: jobs.length,
      companyLeads: leads.length,
      resolveOfficialNext: leads.filter((lead) => lead.decision === "resolve_official_source_next").length,
      existingOfficialAudit: leads.filter((lead) => lead.decision === "audit_existing_official_source").length,
      remoteFreshStrongCompanyLeads: leads.filter((lead) => lead.remoteFreshStrongJobs > 0).length,
    },
    discoveryLanes: lanes,
    supabase,
    leads,
  };

  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  writeJson(OUTPUT_SEEDS, buildSeedRows(leads));

  console.log("Verified Platform Company Inbox");
  console.log(`Raw jobs: ${report.summary.rawJobs}`);
  console.log(`Company leads: ${report.summary.companyLeads}`);
  console.log(`Resolve official next: ${report.summary.resolveOfficialNext}`);
  console.log(`Existing official audit: ${report.summary.existingOfficialAudit}`);
  console.log(`Remote fresh strong leads: ${report.summary.remoteFreshStrongCompanyLeads}`);
  if (supabase.attempted) {
    console.log(`Supabase upsert: ${supabase.ok ? "ok" : `failed - ${supabase.reason}`}`);
  }
  console.log(`Report: ${OUTPUT_MD}`);
  console.log(`Seed inbox: ${OUTPUT_SEEDS}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildLeads,
  buildSeedRows,
  summarizeJob,
};
