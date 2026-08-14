const fs = require("node:fs");
const path = require("node:path");

const INPUT_PATH =
  process.env.WELLFOUND_STARTUP_RADAR_INPUT ||
  path.join(process.cwd(), "data", "company-seeds", "wellfound-discover-remote-startups.txt");
const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.WELLFOUND_STARTUP_RADAR_JSON ||
  path.join(REPORTS_DIR, "wellfound-startup-radar-latest.json");
const OUTPUT_MD =
  process.env.WELLFOUND_STARTUP_RADAR_MD ||
  path.join(REPORTS_DIR, "wellfound-startup-radar-latest.md");
const SOURCE_LEADS_JSON =
  process.env.WELLFOUND_STARTUP_SOURCE_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "wellfound-startup-source-leads.json");

const PRIORITY_ONE = new Set([
  "yipitdata",
  "countly",
  "prismatic",
  "develocity",
  "contra",
  "learnlux",
  "hospitablecom",
  "kard",
  "bvnk",
  "saeloun",
  "alpaca",
  "ae studio",
  "finite state",
  "mailerlite",
  "flexpoint",
  "xerodefect",
  "tengrisys",
  "agentpress",
  "boost my school",
  "podium",
  "figment",
]);

const PRIORITY_TWO = new Set([
  "instrumentl",
  "uniblox",
  "prokeep",
  "edvo",
  "decisionly",
  "listen2it",
  "helplinesoftwarecom",
  "caimera",
  "metaworkersai",
  "deepsigns",
  "finley",
  "scarce labs",
  "ensombl",
  "tenfore golf",
  "legato audio",
]);

const LOWER_PRIORITY = new Set([
  "amazon",
  "school16",
  "intelhouse marketing",
  "protect democracy",
  "spero institute",
  "beyond border",
  "ilant health",
  "snout",
  "twinkle tales",
]);

const TECH_SIGNALS = [
  "ai",
  "analytics",
  "api",
  "b2b",
  "backend",
  "cloud",
  "data",
  "developer",
  "devtools",
  "engineering",
  "frontend",
  "fintech",
  "full stack",
  "ml",
  "platform",
  "product",
  "saas",
  "security",
  "software",
  "startup",
];

const LOWER_CONTEXT_PATTERNS = [
  /\bagency\b/i,
  /\bconsultancy\b/i,
  /\bconsulting\b/i,
  /\bmarketing\b/i,
  /\bfundraising\b/i,
  /\bnonprofits?\b/i,
  /\bdefense\b/i,
  /\bimmigration\b/i,
  /\bpet\b/i,
];

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function safeText(value = "", maxLength = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeName(value = "") {
  return safeText(value, 160)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function compactKey(value = "") {
  return normalizeName(value).replace(/\s+/g, "");
}

function slugify(value = "") {
  return normalizeName(value)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function readInputText() {
  if (!fs.existsSync(INPUT_PATH)) return "";
  return fs.readFileSync(INPUT_PATH, "utf8");
}

function splitCompanyBlocks(rawText = "") {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => safeText(line, 500))
    .filter(Boolean);
  const blocks = [];
  let current = null;

  for (let index = 0; index < lines.length; index += 1) {
    const logoMatch = lines[index].match(/^Avatar for Company logo for\s+(.+)$/i);
    if (logoMatch) {
      if (current) blocks.push(current);
      const company = safeText(lines[index + 1] || logoMatch[1], 120);
      current = {
        company,
        source: "wellfound_discover_export",
        lines: [],
      };
      continue;
    }

    if (current) current.lines.push(lines[index]);
  }

  if (current) blocks.push(current);
  return blocks;
}

function summarizeBlock(block = {}) {
  const lines = (block.lines || [])
    .map((line) => safeText(line, 300))
    .filter(Boolean)
    .filter((line, index) => index !== 0 || compactKey(line) !== compactKey(block.company));
  const description = lines.find((line) => line.length > 10 && !/[â€¢•]/.test(line)) || "";
  const detail = lines.find((line) => /[â€¢•]|\b(remote|india|saas|analytics|developer|platform|software|ai|data)\b/i.test(line)) || "";

  return {
    company: block.company,
    source: block.source || "wellfound_discover_export",
    description,
    detail,
    evidence: lines.slice(0, 5).join(" | "),
  };
}

function extractCompaniesFromRawText(rawText = "") {
  const companies = splitCompanyBlocks(rawText).map(summarizeBlock);
  const seen = new Set();

  for (const company of companies) {
    seen.add(compactKey(company.company));
  }

  if (companies.length) return companies;

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => safeText(line, 160))
    .filter(Boolean);

  for (const line of lines) {
    if (/^(open to offers|home|profile|jobs|applied|messages|discover|all|startups|blog|featured lists|show me|remote|follow)$/i.test(line)) {
      continue;
    }
    if (/avatar for/i.test(line)) continue;
    if (line.length > 80) continue;
    const key = compactKey(line);
    if (!key || seen.has(key)) continue;
    if (/^[a-z0-9 .&'-]+$/i.test(line)) {
      seen.add(key);
      companies.push({
        company: line,
        source: "wellfound_discover_export",
        description: "",
        detail: "",
        evidence: line,
      });
    }
  }

  return companies;
}

function scoreCompany(company = "", context = "") {
  const normalized = normalizeName(company);
  const compact = compactKey(company);
  const normalizedContext = normalizeName(`${company} ${context}`);
  let score = 0;
  const signals = [];

  if (PRIORITY_ONE.has(normalized) || PRIORITY_ONE.has(compact)) {
    score += 70;
    signals.push("priority_one_from_founder_review");
  } else if (PRIORITY_TWO.has(normalized) || PRIORITY_TWO.has(compact)) {
    score += 50;
    signals.push("priority_two_from_founder_review");
  } else if (LOWER_PRIORITY.has(normalized) || LOWER_PRIORITY.has(compact)) {
    score -= 20;
    signals.push("lower_priority_for_current_0_4_remote_goal");
  }

  for (const signal of TECH_SIGNALS) {
    if (normalizedContext.includes(signal)) {
      score += 6;
      signals.push(`tech_signal:${signal}`);
    }
  }

  if (/\bremote\b/i.test(context)) {
    score += 15;
    signals.push("wellfound_remote_filter_evidence");
  }

  if (/\bindia\b/i.test(context)) {
    score += 15;
    signals.push("india_location_signal");
  }

  if (/\b(remote-first|remote first|distributed|globally|worldwide|across the globe)\b/i.test(context)) {
    score += 10;
    signals.push("remote_first_company_signal");
  }

  if (/\b(ai|ml|data|api|saas|security|dev|tech|labs|studio)\b/i.test(`${company} ${context}`)) {
    score += 10;
    signals.push("name_suggests_product_or_engineering");
  }

  for (const pattern of LOWER_CONTEXT_PATTERNS) {
    if (pattern.test(`${company} ${context}`)) {
      score -= 10;
      signals.push("lower_priority_context");
      break;
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    signals,
  };
}

function classifyStatus(score) {
  if (score >= 70) return "BACKTRACE_NOW";
  if (score >= 50) return "CHECK_NEXT";
  if (score >= 25) return "CHECK_LATER";
  return "LOW_PRIORITY";
}

function buildSearchQueries(company = "") {
  const quoted = `"${company.replace(/"/g, "")}"`;
  return [
    `${quoted} careers`,
    `${quoted} jobs software engineer remote India`,
    `${quoted} greenhouse OR lever OR ashby careers`,
  ];
}

function toManualSourceLead(company = {}) {
  return {
    company: company.company,
    title: `${company.company} remote software careers`,
    location: company.signals.includes("india_location_signal") ? "Remote India" : "Remote / Global India possible",
    url: `https://wellfound.com/company/${slugify(company.company)}/jobs`,
    source: "wellfound_startup_radar",
    posted: "",
    notes: [
      "Wellfound Discover remote-company filter.",
      `Radar status: ${company.status}.`,
      `Score: ${company.score}.`,
      company.description ? `Description: ${company.description}.` : "",
      company.detail ? `Detail: ${company.detail}.` : "",
      company.signals.length ? `Signals: ${company.signals.join(", ")}.` : "",
      "Discovery-only: resolve official website/careers/ATS before ProductCompanyRadar promotion.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function buildReport() {
  const rawText = readInputText();
  const companies = extractCompaniesFromRawText(rawText)
    .map((lead) => {
      const context = [lead.description, lead.detail, lead.evidence].filter(Boolean).join(" ");
      const score = scoreCompany(lead.company, context);
      return {
        ...lead,
        status: classifyStatus(score.score),
        score: score.score,
        signals: score.signals,
        nextStep: "Find official website/careers/ATS, then promote only if Remote India software-family roles pass existing gates.",
        searchQueries: buildSearchQueries(lead.company),
      };
    })
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      return left.company.localeCompare(right.company);
    });

  return {
    generatedAt: new Date().toISOString(),
    inputPath: path.relative(process.cwd(), INPUT_PATH),
    activeDeliveryChanged: false,
    rule:
      "Wellfound Discover companies are StartupRadar seeds only. Do not show to users and do not promote until official careers/ATS plus existing gates pass.",
    summary: {
      parsedCompanies: companies.length,
      backtraceNow: companies.filter((company) => company.status === "BACKTRACE_NOW").length,
      checkNext: companies.filter((company) => company.status === "CHECK_NEXT").length,
      checkLater: companies.filter((company) => company.status === "CHECK_LATER").length,
      lowPriority: companies.filter((company) => company.status === "LOW_PRIORITY").length,
    },
    backtraceNow: companies.filter((company) => company.status === "BACKTRACE_NOW").slice(0, 25),
    checkNext: companies.filter((company) => company.status === "CHECK_NEXT").slice(0, 25),
    companies,
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Wellfound Startup Radar",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Report-only. This does not change preview, Telegram, cache, or ProductCompanyRadar.",
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Parsed companies: ${report.summary.parsedCompanies}`,
    `- Backtrace now: ${report.summary.backtraceNow}`,
    `- Check next: ${report.summary.checkNext}`,
    `- Check later: ${report.summary.checkLater}`,
    `- Low priority: ${report.summary.lowPriority}`,
    `- Source leads output: ${path.relative(process.cwd(), SOURCE_LEADS_JSON)}`,
    "",
    "## Backtrace Now",
    "",
  ];

  if (!report.backtraceNow.length) {
    lines.push("_No priority-one companies parsed yet._");
  } else {
  for (const company of report.backtraceNow) {
    lines.push(`- ${company.company} - score ${company.score} - ${company.signals.join(", ")}`);
      if (company.description) lines.push(`  - About: ${company.description}`);
      if (company.detail) lines.push(`  - Detail: ${company.detail}`);
      lines.push(`  - Search: ${company.searchQueries[0]}`);
      lines.push(`  - Search: ${company.searchQueries[1]}`);
    }
  }

  lines.push("", "## Check Next", "");
  if (!report.checkNext.length) {
    lines.push("_None._");
  } else {
    for (const company of report.checkNext) {
      lines.push(`- ${company.company} - score ${company.score} - ${company.signals.join(", ")}`);
    }
  }

  lines.push(
    "",
    "## Promotion Gate",
    "",
    "A company from this report can enter ProductCompanyRadar only after:",
    "",
    "1. Official website or careers page is found.",
    "2. Supported ATS or official job page is verified.",
    "3. Current software-family role exists.",
    "4. Remote India, India Remote, or global remote accepting India is proven.",
    "5. 0-4/open-level or senior lane is clear.",
    "6. Existing quality gates pass without relaxing filters.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  const sourceLeads = [...report.backtraceNow, ...report.checkNext].map(toManualSourceLead);
  ensureDir(OUTPUT_JSON);
  ensureDir(SOURCE_LEADS_JSON);
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  fs.writeFileSync(SOURCE_LEADS_JSON, `${JSON.stringify(sourceLeads, null, 2)}\n`);
  console.log(`Wellfound startup companies parsed: ${report.summary.parsedCompanies}`);
  console.log(`Backtrace now: ${report.summary.backtraceNow}`);
  console.log(`Source leads: ${path.relative(process.cwd(), SOURCE_LEADS_JSON)}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  extractCompaniesFromRawText,
  splitCompanyBlocks,
  scoreCompany,
  toManualSourceLead,
};
