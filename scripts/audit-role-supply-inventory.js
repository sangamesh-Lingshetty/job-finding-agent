require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const PAGE_SIZE = Number(process.env.ROLE_SUPPLY_PAGE_SIZE || 100);
const CACHE_SCAN_LIMIT = Number(process.env.ROLE_SUPPLY_CACHE_SCAN_LIMIT || 500);
const PREVIEW_DAYS = Number(process.env.ROLE_SUPPLY_PREVIEW_DAYS || 20);
const TELEGRAM_DAYS = Number(process.env.ROLE_SUPPLY_TELEGRAM_DAYS || 14);
const GOOD_BACKUP_DAYS = Number(process.env.ROLE_SUPPLY_GOOD_BACKUP_DAYS || 7);
const APPLY_TODAY_DAYS = Number(process.env.ROLE_SUPPLY_APPLY_TODAY_DAYS || 2);
const TIMEOUT_MS = Number(process.env.ROLE_SUPPLY_TIMEOUT_MS || 20000);
const OUTPUT_JSON =
  process.env.ROLE_SUPPLY_JSON ||
  path.join(process.cwd(), "reports", "role-supply-inventory-latest.json");
const OUTPUT_MD =
  process.env.ROLE_SUPPLY_MD ||
  path.join(process.cwd(), "reports", "role-supply-inventory-latest.md");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

const ROLE_PROFILES = {
  "Remote India Engineering": {
    families: ["software", "backend", "frontend", "fullstack", "platform", "cloud", "devops", "data", "ai", "qa", "security", "mobile"],
    terms: ["engineer", "developer", "sde", "software"],
  },
  "Fresher / Associate Engineer": {
    families: ["software", "backend", "frontend", "fullstack", "qa", "mobile", "data"],
    terms: ["fresher", "associate", "graduate", "trainee", "intern", "sde 1", "engineer i"],
    juniorOnly: true,
  },
  "Software Engineer": {
    families: ["software", "backend", "frontend", "fullstack", "platform"],
    terms: ["software engineer", "software developer", "sde", "member of technical staff"],
  },
  "Backend Engineer": {
    families: ["backend", "software", "platform"],
    terms: ["backend", "back end", "api", "server", "java", "python", "node"],
  },
  "Full Stack Engineer": {
    families: ["fullstack", "backend", "frontend", "software"],
    terms: ["full stack", "fullstack", "frontend", "backend", "react", "node"],
  },
  "Frontend Engineer": {
    families: ["frontend", "fullstack", "software"],
    terms: ["frontend", "front end", "react", "next.js", "javascript", "typescript"],
  },
  "AI / ML Engineer": {
    families: ["ai", "data", "software"],
    terms: ["machine learning", "ml engineer", "ai engineer", "llm", "computer vision", "nlp"],
  },
  "Data Engineer": {
    families: ["data", "backend", "software"],
    terms: ["data engineer", "etl", "spark", "pipeline", "analytics engineer"],
  },
  "DevOps / SRE": {
    families: ["devops", "cloud", "platform"],
    terms: ["devops", "sre", "site reliability", "kubernetes", "infrastructure"],
  },
  "Platform Engineer": {
    families: ["platform", "devops", "cloud", "backend"],
    terms: ["platform engineer", "infrastructure", "developer platform"],
  },
  "Cloud Engineer": {
    families: ["cloud", "devops", "platform"],
    terms: ["cloud engineer", "aws", "azure", "gcp", "kubernetes"],
  },
  "QA / SDET": {
    families: ["qa"],
    terms: ["qa", "sdet", "test engineer", "automation test", "quality engineer"],
  },
  "Security Engineer": {
    families: ["security"],
    terms: ["security engineer", "appsec", "application security", "cloud security", "soc"],
  },
  "Mobile Developer": {
    families: ["mobile", "software"],
    terms: ["mobile", "android", "ios", "react native", "flutter"],
  },
  "Sales / Business Development": {
    families: ["sales"],
    terms: ["sales", "business development", "account executive", "sdr", "bdr"],
  },
  "Marketing / Growth": {
    families: ["marketing"],
    terms: ["marketing", "growth", "seo", "demand generation", "product marketing"],
  },
};

function normalize(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\w.+#/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text, terms) {
  return terms.some((term) => text.includes(normalize(term)));
}

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function supabaseRequest(pathname, options = {}) {
  const controller = new AbortController();
  let timeout;

  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error(`Supabase request timed out after ${TIMEOUT_MS}ms.`));
      }, TIMEOUT_MS);
    });
    const requestPromise = fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
      ...options,
      signal: controller.signal,
      headers: { ...headers(), ...(options.headers || {}) },
    }).then(async (response) => ({ response, text: await response.text() }));
    const { response, text } = await Promise.race([requestPromise, timeoutPromise]);
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      throw new Error(data?.message || `Supabase request failed: ${pathname}`);
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadCacheJobs() {
  const cutoff = new Date(Date.now() - PREVIEW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const select = [
    "id",
    "title",
    "company",
    "location",
    "url",
    "source",
    "description",
    "posted",
    "cached_at",
    "first_seen",
    "last_seen",
    "status",
    "role",
    "level",
    "skills",
    "remote_scope",
  ].join(",");
  const pathname =
    `job_cache?last_seen=gte.${encodeURIComponent(cutoff)}` +
    `&select=${select}&order=first_seen.desc`;
  const rows = [];

  for (let start = 0; start < CACHE_SCAN_LIMIT; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, CACHE_SCAN_LIMIT) - 1;
    console.log(`Loading cache rows ${start}-${end}...`);
    const page = await supabaseRequest(pathname, { headers: { Range: `${start}-${end}` } });
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    console.log(`Loaded ${rows.length} rows.`);
    if (page.length < PAGE_SIZE) break;
  }

  return dedupeJobs(rows);
}

function readRoleOptions() {
  const text = fs.readFileSync(path.join(process.cwd(), "frontend", "lib", "roleOptions.js"), "utf8");
  const match = text.match(/ROLE_OPTIONS\s*=\s*\[([\s\S]*?)\]/);
  if (!match) throw new Error("Could not parse ROLE_OPTIONS.");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
}

function dedupeJobs(jobs) {
  const seen = new Set();
  return jobs.filter((job) => {
    const key = normalize(job.url || `${job.company} ${job.title} ${job.location}`);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function textOf(job) {
  return normalize(`${job.title || ""} ${job.company || ""} ${job.location || ""} ${job.description || ""}`);
}

function titleOf(job) {
  return normalize(job.title || "");
}

function roleEvidence(job) {
  return normalize(`${job.title || ""} ${job.role || ""} ${job.skills || ""}`);
}

function ageDays(job) {
  const time = Date.parse(job.posted || job.first_seen || job.cached_at || job.last_seen || "");
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((Date.now() - time) / (24 * 60 * 60 * 1000)));
}

function sourceKind(job) {
  const source = normalize(job.source || "");
  if (source.includes("productcompanyradar")) return "direct_ats";
  if (source.includes("wellfound") || source.includes("remotive") || source.includes("himalayas")) {
    return "verified_remote_backup";
  }
  return "other";
}

function locationStatus(job) {
  const location = normalize(`${job.location || ""} ${job.remote_scope || ""}`);
  const text = textOf(job);
  const india = ["india", "bengaluru", "bangalore", "hyderabad", "pune", "mumbai", "gurugram", "gurgaon", "noida", "delhi", "chennai"];
  const global = ["worldwide", "global", "anywhere", "work from anywhere", "no restriction"];
  const remote = ["remote", "wfh", "work from home", "home based"];
  const restricted = ["us remote", "u s remote", "united states", "usa", "canada", "europe", "eu only", "uk only", "united kingdom", "germany", "nyc", "new york", "san francisco", "austin", "seattle"];

  if (hasAny(location, india)) return hasAny(location, remote) ? "india_remote" : "india_onsite_or_hybrid";
  if (hasAny(location, global)) return "global_remote";
  if (hasAny(location, restricted)) return "restricted_remote";
  if (hasAny(location, remote) && hasAny(text, ["india eligible", "hiring in india", "remote india"])) return "india_remote";
  return "unknown";
}

function years(job) {
  const text = textOf(job).replace(/[–—]/g, "-");
  const range = text.match(/\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = text.match(/\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr|yoe)\b/);
  if (plus) return { min: Number(plus[1]), max: null };
  const simple = text.match(/\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\s+(?:of\s+)?(?:experience|relevant|professional)\b/);
  if (simple) return { min: Number(simple[1]), max: null };
  return { min: null, max: null };
}

function seniorSignal(job) {
  const title = normalize(job.title || "");
  const text = textOf(job);
  const yoe = years(job);
  return (
    hasAny(title, ["senior", "sr ", "staff", "principal", "lead", "manager", "architect", "intermediate", "mid level", "mid-level", "software engineer ii", "engineer ii", "sde ii", "sde 2", "sde iii", "sde 3"]) ||
    hasAny(text, ["5+ years", "6+ years", "7+ years", "8+ years", "10+ years"]) ||
    (yoe.min !== null && yoe.min >= 5)
  );
}

function juniorSignal(job) {
  const title = normalize(job.title || "");
  const text = textOf(job);
  const yoe = years(job);
  return (
    hasAny(title, ["intern", "junior", "associate", "graduate", "new grad", "trainee", "apprentice", "software engineer i", "engineer i", "sde i", "sde 1", "entry level"]) ||
    hasAny(text, ["0-1 years", "0-2 years", "1-3 years", "2-4 years", "0 to 2 years", "0 to 4 years"]) ||
    (yoe.min !== null && yoe.min <= 4)
  );
}

function juniorSafe(job) {
  const level = normalize(job.level || "");
  if (seniorSignal(job)) return false;
  if (["senior", "staff", "principal", "manager", "lead"].some((term) => level.includes(term))) return false;
  return juniorSignal(job) || level === "early" || level === "unknown" || level === "";
}

function seniorOrFourPlus(job) {
  const level = normalize(job.level || "");
  const yoe = years(job);
  return seniorSignal(job) || ["senior", "staff", "principal", "manager", "lead", "mid"].some((term) => level.includes(term)) || (yoe.min !== null && yoe.min >= 4);
}

function families(job) {
  const title = titleOf(job);
  const result = new Set();
  if (hasAny(title, ["full stack", "fullstack"])) result.add("fullstack");
  if (hasAny(title, ["backend", "back end", "server", "api"])) result.add("backend");
  if (hasAny(title, ["frontend", "front end", "react", "ui engineer"])) result.add("frontend");
  if (hasAny(title, ["software engineer", "software developer", "sde", "member of technical staff", "application engineer"])) result.add("software");
  if (hasAny(title, ["data engineer", "etl", "analytics engineer"])) result.add("data");
  if (hasAny(title, ["machine learning", "ml engineer", "ai engineer", "llm"])) result.add("ai");
  if (hasAny(title, ["devops", "sre", "site reliability"])) result.add("devops");
  if (hasAny(title, ["platform engineer", "infrastructure"])) result.add("platform");
  if (hasAny(title, ["cloud engineer", "aws", "azure", "gcp"])) result.add("cloud");
  if (hasAny(title, ["qa", "sdet", "test engineer", "quality engineer"])) result.add("qa");
  if (hasAny(title, ["security", "appsec", "cloud security"])) result.add("security");
  if (hasAny(title, ["mobile", "android", "ios", "flutter", "react native"])) result.add("mobile");
  if (hasAny(title, ["sales", "business development", "account executive", "sdr", "bdr"])) result.add("sales");
  if (hasAny(title, ["marketing", "growth", "seo", "demand generation"])) result.add("marketing");
  if (!result.size && hasAny(title, ["engineer", "developer"])) result.add("software");
  if (hasEngineeringTitle(job)) {
    const cachedRole = normalize(job.role || "");
    if (cachedRole && !["sales", "marketing", "content"].includes(cachedRole)) {
      result.add(cachedRole);
    }
  }
  return [...result];
}

function hasEngineeringTitle(job) {
  const title = titleOf(job);
  const positive = [
    "engineer",
    "developer",
    "sde",
    "member of technical staff",
    "mts",
    "devops",
    "sre",
    "qa",
    "sdet",
    "android",
    "ios",
    "frontend",
    "backend",
    "fullstack",
    "full stack",
    "data scientist",
  ];
  const nonEngineeringOps = [
    "analyst",
    "accounts",
    "billing",
    "revenue associate",
    "fraud operations",
    "product management",
    "specialist",
    "customer success",
    "sales",
    "marketing",
  ];

  if (!hasAny(title, positive)) return false;
  if (hasAny(title, nonEngineeringOps) && !hasAny(title, ["engineer", "developer", "sde", "qa", "sdet"])) {
    return false;
  }
  return true;
}

function matchesRole(job, role) {
  const evidence = roleEvidence(job);
  const title = titleOf(job);
  const cachedRole = normalize(job.role || "");
  const profile = ROLE_PROFILES[role];
  if (!profile) return false;
  if (profile.juniorOnly && !juniorSignal(job)) return false;
  if (role === "Sales / Business Development") return hasAny(title, profile.terms);
  if (role === "Marketing / Growth") return hasAny(title, profile.terms);
  if (!hasEngineeringTitle(job)) return false;

  if (role === "Remote India Engineering") return true;
  if (role === "Fresher / Associate Engineer") {
    return hasAny(evidence, [
      "software",
      "sde",
      "developer",
      "backend",
      "frontend",
      "full stack",
      "fullstack",
      "qa",
      "sdet",
      "test engineer",
      "android",
      "ios",
      "data engineer",
      "associate engineer software",
      "associate software engineer",
      "engineer software",
      "software engineer",
    ]);
  }
  if (role === "Software Engineer") {
    if (hasAny(title, ["field service", "supportability", "operations engineer", "biztech"])) return false;
    return hasAny(evidence, [
      "software engineer",
      "software developer",
      "sde",
      "member of technical staff",
      "backend engineer",
      "frontend engineer",
      "full stack engineer",
      "fullstack engineer",
      "application engineer",
    ]);
  }
  if (role === "Backend Engineer") {
    return cachedRole === "backend" || hasAny(evidence, ["backend", "back end", "api engineer", "server engineer"]);
  }
  if (role === "Full Stack Engineer") {
    return cachedRole === "fullstack" || hasAny(evidence, ["full stack", "fullstack"]);
  }
  if (role === "Frontend Engineer") {
    return cachedRole === "frontend" || hasAny(evidence, ["frontend", "front end", "ui engineer", "react engineer"]);
  }
  if (role === "AI / ML Engineer") {
    return cachedRole === "ai" || hasAny(evidence, ["ai engineer", "ai applications", "machine learning", "ml engineer", "llm", "computer vision", "nlp"]);
  }
  if (role === "Data Engineer") {
    return cachedRole === "data" || hasAny(evidence, ["data engineer", "analytics engineer", "etl", "spark"]);
  }
  if (role === "DevOps / SRE") {
    return cachedRole === "devops" || hasAny(evidence, ["devops", "sre", "site reliability"]);
  }
  if (role === "Platform Engineer") {
    return cachedRole === "platform" || hasAny(evidence, ["platform engineer", "developer platform", "infrastructure engineer"]);
  }
  if (role === "Cloud Engineer") {
    return cachedRole === "cloud" || hasAny(evidence, ["cloud engineer", "aws engineer", "azure engineer", "gcp engineer"]);
  }
  if (role === "QA / SDET") {
    return cachedRole === "qa" || hasAny(evidence, ["qa", "sdet", "test engineer", "quality engineer", "automation test"]);
  }
  if (role === "Security Engineer") {
    return cachedRole === "security" || hasAny(evidence, ["security engineer", "appsec", "application security", "cloud security"]);
  }
  if (role === "Mobile Developer") {
    return cachedRole === "mobile" || hasAny(evidence, ["mobile", "android", "ios", "react native", "flutter"]);
  }

  return profile.families.some((family) => families(job).includes(family)) || hasAny(evidence, profile.terms);
}

function eligible(jobs, role, lane) {
  return jobs.filter((job) => {
    const age = ageDays(job);
    if (age === null || age > PREVIEW_DAYS) return false;
    if (!["india_remote", "india_onsite_or_hybrid", "global_remote"].includes(locationStatus(job))) return false;
    if (!matchesRole(job, role)) return false;
    return lane === "junior" ? juniorSafe(job) : seniorOrFourPlus(job);
  });
}

function rank(job) {
  const remoteBoost = locationStatus(job) === "india_remote" ? 15 : locationStatus(job) === "global_remote" ? 10 : 0;
  return (sourceKind(job) === "direct_ats" ? 100 : 0) + (juniorSignal(job) ? 20 : 0) + remoteBoost - (ageDays(job) ?? 99);
}

function visible(jobs, maxAgeDays) {
  const companies = new Set();
  const selected = [];
  for (const job of jobs.filter((job) => (ageDays(job) ?? 999) <= maxAgeDays).sort((a, b) => rank(b) - rank(a))) {
    const company = normalize(job.company || job.url || job.id || "");
    if (!company || companies.has(company)) continue;
    companies.add(company);
    selected.push(job);
    if (selected.length >= 10) break;
  }
  return selected;
}

function laneStats(jobs, role, lane) {
  const rows = eligible(jobs, role, lane);
  const preview = visible(rows, PREVIEW_DAYS);
  const telegram = visible(rows, TELEGRAM_DAYS);
  return {
    eligible: rows.length,
    directEligible: rows.filter((job) => sourceKind(job) === "direct_ats").length,
    remoteEligible: rows.filter((job) => ["india_remote", "global_remote"].includes(locationStatus(job))).length,
    applyToday: rows.filter((job) => (ageDays(job) ?? 999) <= APPLY_TODAY_DAYS).length,
    goodBackup: rows.filter((job) => (ageDays(job) ?? 999) <= GOOD_BACKUP_DAYS).length,
    previewVisible: preview.length,
    telegramVisible: telegram.length,
    companies: new Set(rows.map((job) => normalize(job.company || ""))).size,
    samples: preview.slice(0, 5).map((job) => ({
      title: job.title,
      company: job.company,
      location: job.location,
      source: job.source,
      ageDays: ageDays(job),
      sourceKind: sourceKind(job),
      url: job.url,
    })),
  };
}

function decision(junior, senior) {
  if (junior.previewVisible >= 10 && junior.telegramVisible >= 10) return "launch_for_0_4";
  if (junior.previewVisible >= 6 && junior.telegramVisible >= 6) return "keep_0_4_beta";
  if (junior.previewVisible >= 3) return "thin_0_4_hide_10_claim";
  if (senior.previewVisible >= 6) return "senior_only_for_now";
  return "hide_from_public_dropdown";
}

function markdown(report) {
  const lines = [
    "# Role Supply Inventory",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    `- Cache rows scanned: ${report.cacheRows}`,
    `- Preview window: ${PREVIEW_DAYS} days`,
    `- Telegram window: ${TELEGRAM_DAYS} days`,
    "- Visible cap: 10 jobs, one per company",
    "",
    "| Role | 0-4 Eligible | 0-4 Preview | 0-4 Telegram | 4+ Eligible | 4+ Preview | 4+ Telegram | Decision |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];
  for (const row of report.roles) {
    lines.push(`| ${row.role} | ${row.junior.eligible} | ${row.junior.previewVisible} | ${row.junior.telegramVisible} | ${row.senior.eligible} | ${row.senior.previewVisible} | ${row.senior.telegramVisible} | ${row.decision} |`);
  }
  lines.push("", "## 0-4 Samples", "");
  for (const row of report.roles.filter((item) => item.junior.previewVisible > 0)) {
    const sample = row.junior.samples[0];
    lines.push(`- ${row.role}: ${sample?.title || "n/a"} - ${sample?.company || ""} - ${sample?.location || ""} - ${sample?.ageDays ?? "?"}d`);
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const jobs = await loadCacheJobs();
  const roles = readRoleOptions();
  const report = {
    generatedAt: new Date().toISOString(),
    cacheRows: jobs.length,
    config: { previewDays: PREVIEW_DAYS, telegramDays: TELEGRAM_DAYS, goodBackupDays: GOOD_BACKUP_DAYS, applyTodayDays: APPLY_TODAY_DAYS },
    roles: roles.map((role) => {
      const junior = laneStats(jobs, role, "junior");
      const senior = laneStats(jobs, role, "senior");
      return { role, junior, senior, decision: decision(junior, senior) };
    }),
  };

  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, markdown(report));

  console.log("Role Supply Inventory");
  console.log(`Cache rows scanned: ${report.cacheRows}`);
  console.table(report.roles.map((row) => ({
    role: row.role,
    juniorEligible: row.junior.eligible,
    juniorPreview: row.junior.previewVisible,
    juniorTelegram: row.junior.telegramVisible,
    seniorEligible: row.senior.eligible,
    seniorPreview: row.senior.previewVisible,
    seniorTelegram: row.senior.telegramVisible,
    decision: row.decision,
  })));
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
