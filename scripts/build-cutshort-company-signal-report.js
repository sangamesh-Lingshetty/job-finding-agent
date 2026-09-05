const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const DEFAULT_OUTPUT_JSON = path.join(REPORTS_DIR, "cutshort-company-signal-latest.json");
const DEFAULT_OUTPUT_MD = path.join(REPORTS_DIR, "cutshort-company-signal-latest.md");
const DEFAULT_CANDIDATES_JSON = path.join(DATA_DIR, "cutshort-company-source-candidates.json");
const DEFAULT_MEMORY_PATH = path.join(process.cwd(), "data", "supply-memory", "state.json");

const INPUT_PATHS = String(process.env.CUTSHORT_COMPANY_TEXT_PATHS || "")
  .split(";")
  .map((item) => item.trim())
  .filter(Boolean);
const OUTPUT_JSON = process.env.CUTSHORT_COMPANY_SIGNAL_JSON || DEFAULT_OUTPUT_JSON;
const OUTPUT_MD = process.env.CUTSHORT_COMPANY_SIGNAL_MD || DEFAULT_OUTPUT_MD;
const CANDIDATES_JSON =
  process.env.CUTSHORT_COMPANY_CANDIDATES_JSON || DEFAULT_CANDIDATES_JSON;
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;

const NOISY_TERMS = [
  "recruit",
  "recruitment",
  "staffing",
  "consultant",
  "consulting",
  "services",
  "solutions",
  "talent",
  "hiring",
  "placement",
  "outsourcing",
  "resource",
  "hr ",
  "human resources",
  "payroll",
  "training",
  "agency",
  "digital marketing",
];

const PRODUCT_TERMS = [
  "product",
  "saas",
  "platform",
  "software",
  "fintech",
  "b2b",
  "edtech",
  "learning",
  "automation",
  "analytics",
  "security",
  "insurtech",
  "ai",
  "ml",
  "developer",
  "api",
];

const REMOTE_TERMS = [
  "remote",
  "work from anywhere",
  "work from home",
  "wfh",
  "hybrid",
  "flexible",
  "distributed",
];

const KNOWN_GOOD_COMPANY_TERMS = [
  "ajackus",
  "loginext",
  "angel one",
  "upgrad",
  "impact guru",
  "appknox",
  "brainstorm force",
  "deltek",
  "pendo",
  "quantiphi",
  "upland",
  "tradelab",
];

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8");
}

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function normalizeKey(value = "") {
  return safeText(value, 240)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function domainFromUrl(url = "") {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch (_error) {
    return "";
  }
}

function classifyPage(text = "") {
  const normalized = normalizeKey(text);
  if (normalized.includes("fintech companies startups")) return "fintech";
  if (normalized.includes("business to business b2b")) return "b2b";
  if (normalized.includes("human resources hrtech")) return "hrtech";
  if (normalized.includes("e learning edtech")) return "edtech";
  if (normalized.includes("top companies hiring now")) return "top_companies";
  return "cutshort";
}

function splitLines(text = "") {
  return text
    .split(/\r?\n/)
    .map((line) => safeText(line, 600))
    .filter(Boolean);
}

function findNextValue(lines, index, label) {
  const labelKey = normalizeKey(label);
  for (let cursor = index; cursor < Math.min(lines.length, index + 80); cursor += 1) {
    if (normalizeKey(lines[cursor]) === labelKey) {
      return safeText(lines[cursor + 1] || "", 300);
    }
  }
  return "";
}

function findJobsAfter(lines, index) {
  for (let cursor = index; cursor < Math.min(lines.length, index + 120); cursor += 1) {
    if (normalizeKey(lines[cursor]) === "jobs") {
      const value = Number(String(lines[cursor + 1] || "").replace(/[^0-9]/g, ""));
      return Number.isFinite(value) ? value : 0;
    }
  }
  return 0;
}

function findDescription(lines, index) {
  const start = lines.findIndex((line, cursor) => cursor >= index && /^about the company$/i.test(line));
  if (start < 0) return "";
  const chunks = [];
  for (let cursor = start + 1; cursor < Math.min(lines.length, start + 24); cursor += 1) {
    if (/^jobs$/i.test(lines[cursor])) break;
    if (/^(founded|type|size|stage)$/i.test(lines[cursor])) break;
    chunks.push(lines[cursor]);
  }
  return safeText(chunks.join(" "), 1200);
}

function parseCategoryPage(text = "", inputPath = "") {
  const lines = splitLines(text);
  const category = classifyPage(text);
  const rows = [];

  for (let index = 0; index < lines.length; index += 1) {
    const url = lines[index];
    if (!/^https?:\/\//i.test(url) || /cutshort\.io/i.test(url)) continue;
    const company = safeText(lines[index - 1] || "", 220);
    if (!company || /logo$/i.test(company) || /cover picture$/i.test(company)) continue;

    rows.push({
      company,
      domain: domainFromUrl(url),
      url,
      category,
      type: findNextValue(lines, index, "Type"),
      size: findNextValue(lines, index, "Size"),
      stage: findNextValue(lines, index, "Stage"),
      jobs: findJobsAfter(lines, index),
      description: findDescription(lines, index),
      sourceFile: inputPath,
      sourceKind: "cutshort_category_company_page",
    });
  }

  return rows;
}

function parseTopCompaniesPage(text = "", inputPath = "") {
  const lines = splitLines(text);
  const rows = [];

  for (let index = 0; index < lines.length - 1; index += 1) {
    const jobs = String(lines[index + 1] || "").match(/^(\d+)\s+jobs?$/i);
    if (!jobs) continue;
    const company = safeText(lines[index], 220);
    if (!company || /^showing\b/i.test(company) || /logo$/i.test(company)) continue;
    rows.push({
      company,
      domain: "",
      url: "",
      category: "top_companies",
      type: "",
      size: "",
      stage: "",
      jobs: Number(jobs[1] || 0),
      description: "",
      sourceFile: inputPath,
      sourceKind: "cutshort_top_company_list",
    });
  }

  return rows;
}

function parseCutshortCompanySignals(text = "", inputPath = "") {
  return [...parseCategoryPage(text, inputPath), ...parseTopCompaniesPage(text, inputPath)];
}

function mergeSignals(rows = []) {
  const byKey = new Map();
  for (const row of rows) {
    const key = row.domain || normalizeKey(row.company);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...row,
        categories: [row.category].filter(Boolean),
        sources: [row.sourceKind].filter(Boolean),
        sourceFiles: [row.sourceFile].filter(Boolean),
      });
      continue;
    }

    existing.company = existing.company || row.company;
    existing.domain = existing.domain || row.domain;
    existing.url = existing.url || row.url;
    existing.type = existing.type || row.type;
    existing.size = existing.size || row.size;
    existing.stage = existing.stage || row.stage;
    existing.jobs = Math.max(Number(existing.jobs || 0), Number(row.jobs || 0));
    existing.description = safeText(
      [existing.description, row.description].filter(Boolean).join(" "),
      1600,
    );
    if (row.category && !existing.categories.includes(row.category)) {
      existing.categories.push(row.category);
    }
    if (row.sourceKind && !existing.sources.includes(row.sourceKind)) {
      existing.sources.push(row.sourceKind);
    }
    if (row.sourceFile && !existing.sourceFiles.includes(row.sourceFile)) {
      existing.sourceFiles.push(row.sourceFile);
    }
  }

  return [...byKey.values()];
}

function buildExistingCompanySet(memory = {}) {
  const companies = Object.values(memory.companies || {});
  const surfaces = Object.values(memory.hiringSurfaces || {});
  const names = new Set();
  const domains = new Set();

  for (const company of companies) {
    const name = normalizeKey(company.name || company.company || "");
    if (name) names.add(name);
    const domain = safeText(company.canonicalDomain || company.domain || "", 200).toLowerCase();
    if (domain) domains.add(domain);
  }

  for (const surface of surfaces) {
    const name = normalizeKey(surface.company || "");
    if (name) names.add(name);
    const domain = domainFromUrl(surface.url || "");
    if (domain) domains.add(domain);
  }

  return { names, domains };
}

function hasAny(text = "", terms = []) {
  const normalized = normalizeKey(text);
  return terms.some((term) => normalized.includes(normalizeKey(term)));
}

function scoreCompany(row = {}, existing = buildExistingCompanySet()) {
  const text = [row.company, row.type, row.stage, row.description, row.categories?.join(" ")].join(" ");
  const companyKey = normalizeKey(row.company);
  const domain = safeText(row.domain, 200).toLowerCase();
  const reasons = [];
  const risks = [];
  let score = 0;

  function add(points, reason) {
    score += points;
    reasons.push(reason);
  }
  function risk(points, reason) {
    score -= points;
    risks.push(reason);
  }

  if (row.domain) add(20, "domain_available");
  if (hasAny(row.type, ["product"])) add(35, "product_type");
  else if (hasAny(row.type, ["products and services"])) add(20, "products_services_type");
  if (hasAny(text, PRODUCT_TERMS)) add(20, "product_or_tech_terms");
  if (hasAny(text, REMOTE_TERMS)) add(25, "remote_or_flexible_text");
  if (hasAny(row.stage, ["raised funding", "profitable"])) add(10, "funded_or_profitable");
  if (Number(row.jobs || 0) > 0 && Number(row.jobs || 0) <= 80) add(10, "healthy_job_count");
  if (Number(row.jobs || 0) > 80) risk(15, "too_many_cutshort_jobs_possible_agency_noise");
  if (hasAny(text, KNOWN_GOOD_COMPANY_TERMS)) add(20, "known_product_company_hint");
  if (hasAny(text, NOISY_TERMS)) risk(35, "services_staffing_noise");
  if (!row.domain) risk(20, "missing_domain");
  if (existing.domains.has(domain) || existing.names.has(companyKey)) risk(15, "already_in_supply_memory");
  if (hasAny(text, ["services"]) && !hasAny(text, ["product", "saas", "platform"])) {
    risk(20, "services_without_product_proof");
  }

  let decision = "reject_noise";
  if (score >= 65 && row.domain && !risks.includes("services_staffing_noise")) {
    decision = "backtrace_now";
  } else if (score >= 45 && row.domain) {
    decision = "review_later";
  } else if (existing.domains.has(domain) || existing.names.has(companyKey)) {
    decision = "already_known";
  }

  return {
    score: Math.max(0, Math.round(score)),
    decision,
    reasons: [...new Set(reasons)].slice(0, 6),
    risks: [...new Set(risks)].slice(0, 6),
  };
}

function buildReport({ inputPaths = INPUT_PATHS, memoryPath = MEMORY_PATH } = {}) {
  const parsed = [];
  for (const inputPath of inputPaths) {
    const text = readText(inputPath);
    if (!text.trim()) continue;
    parsed.push(...parseCutshortCompanySignals(text, inputPath));
  }

  const memory = readJson(memoryPath, {});
  const existing = buildExistingCompanySet(memory);
  const merged = mergeSignals(parsed);
  const scored = merged
    .map((row) => ({ ...row, ...scoreCompany(row, existing) }))
    .sort((left, right) => right.score - left.score || Number(right.jobs || 0) - Number(left.jobs || 0));

  const backtrace = scored.filter((row) => row.decision === "backtrace_now");
  const candidates = backtrace.map((row) => ({
    name: row.company,
    domain: row.domain,
    homepage: row.url,
    source: "cutshort_company_signal",
    sourceKind: row.sourceKind,
    categories: row.categories || [row.category].filter(Boolean),
    jobs: row.jobs,
    missionScore: row.score,
    evidence: row.reasons,
    risks: row.risks,
    notes:
      "Cutshort company signal only. Backtrace to official careers/ATS and crawl before any cache, preview, or Telegram use.",
  }));

  return {
    generatedAt: new Date().toISOString(),
    rule:
      "Cutshort company pages are discovery fuel only. They do not write job_cache, do not send Telegram, and do not promote companies without official ATS/company source proof.",
    inputs: inputPaths,
    summary: {
      inputFiles: inputPaths.length,
      rawSignals: parsed.length,
      uniqueCompanies: scored.length,
      backtraceNow: backtrace.length,
      reviewLater: scored.filter((row) => row.decision === "review_later").length,
      alreadyKnown: scored.filter((row) => row.decision === "already_known").length,
      rejectedNoise: scored.filter((row) => row.decision === "reject_noise").length,
    },
    candidatesPath: CANDIDATES_JSON,
    topCandidates: backtrace.slice(0, 80),
    scored,
    candidates,
  };
}

function table(headers, rows) {
  if (!rows.length) return "_None._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map((value) => safeText(value, 300).replace(/\|/g, "\\|")).join(" | ")} |`),
  ].join("\n");
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Cutshort Company Signal Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Input files: ${s.inputFiles || 0}`,
    `- Raw company signals: ${s.rawSignals || 0}`,
    `- Unique companies/domains: ${s.uniqueCompanies || 0}`,
    `- Backtrace now: ${s.backtraceNow || 0}`,
    `- Review later: ${s.reviewLater || 0}`,
    `- Already known: ${s.alreadyKnown || 0}`,
    `- Rejected/noisy: ${s.rejectedNoise || 0}`,
    `- Candidate JSON: ${report.candidatesPath}`,
    "",
    "## Backtrace Now",
    "",
    table(
      ["Company", "Domain", "Score", "Jobs", "Categories", "Reasons", "Risks"],
      (report.topCandidates || []).slice(0, 40).map((row) => [
        row.company,
        row.domain,
        row.score,
        row.jobs,
        (row.categories || [row.category]).join(", "),
        (row.reasons || []).join(", "),
        (row.risks || []).join(", "),
      ]),
    ),
    "",
    "## Review Later",
    "",
    table(
      ["Company", "Domain", "Score", "Jobs", "Reasons", "Risks"],
      (report.scored || [])
        .filter((row) => row.decision === "review_later")
        .slice(0, 25)
        .map((row) => [
          row.company,
          row.domain,
          row.score,
          row.jobs,
          (row.reasons || []).join(", "),
          (row.risks || []).join(", "),
        ]),
    ),
    "",
    "## Next Move",
    "",
    "- Backtrace only `backtrace_now` rows to official company careers/ATS.",
    "- Reject staffing/services rows unless official source later proves Remote India 0-4 product engineering roles.",
    "- Do not send Cutshort company-page rows to users.",
  ];

  return `${lines.join("\n")}\n`;
}

function main() {
  if (!INPUT_PATHS.length) {
    console.error("Set CUTSHORT_COMPANY_TEXT_PATHS to semicolon-separated pasted-text files.");
    process.exitCode = 1;
    return;
  }

  const report = buildReport();
  writeJson(OUTPUT_JSON, report);
  writeJson(CANDIDATES_JSON, report.candidates);
  fs.mkdirSync(path.dirname(OUTPUT_MD), { recursive: true });
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Cutshort company signal report ok.");
  console.log(`Unique companies: ${report.summary.uniqueCompanies}`);
  console.log(`Backtrace now: ${report.summary.backtraceNow}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
  console.log(`Candidates: ${path.relative(process.cwd(), CANDIDATES_JSON)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  classifyPage,
  mergeSignals,
  parseCutshortCompanySignals,
  scoreCompany,
};
