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
  "cloud",
  "data",
  "developer",
  "engineering",
  "fintech",
  "ml",
  "platform",
  "product",
  "saas",
  "security",
  "software",
  "startup",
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

function readInputText() {
  if (!fs.existsSync(INPUT_PATH)) return "";
  return fs.readFileSync(INPUT_PATH, "utf8");
}

function extractCompaniesFromRawText(rawText = "") {
  const companies = [];
  const seen = new Set();

  const logoPattern = /Avatar for Company logo for\s+([^\r\n]+)/gi;
  for (const match of rawText.matchAll(logoPattern)) {
    const name = safeText(match[1], 120);
    const key = compactKey(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    companies.push({ company: name, source: "wellfound_discover_export" });
  }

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
      companies.push({ company: line, source: "wellfound_discover_export" });
    }
  }

  return companies;
}

function scoreCompany(company = "") {
  const normalized = normalizeName(company);
  const compact = compactKey(company);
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
    if (normalized.includes(signal)) {
      score += 6;
      signals.push(`tech_signal:${signal}`);
    }
  }

  if (/\b(ai|ml|data|api|saas|security|dev|tech|labs|studio)\b/i.test(company)) {
    score += 10;
    signals.push("name_suggests_product_or_engineering");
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

function buildReport() {
  const rawText = readInputText();
  const companies = extractCompaniesFromRawText(rawText)
    .map((lead) => {
      const score = scoreCompany(lead.company);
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
    "",
    "## Backtrace Now",
    "",
  ];

  if (!report.backtraceNow.length) {
    lines.push("_No priority-one companies parsed yet._");
  } else {
    for (const company of report.backtraceNow) {
      lines.push(`- ${company.company} - score ${company.score} - ${company.signals.join(", ")}`);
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
  ensureDir(OUTPUT_JSON);
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log(`Wellfound startup companies parsed: ${report.summary.parsedCompanies}`);
  console.log(`Backtrace now: ${report.summary.backtraceNow}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  extractCompaniesFromRawText,
  scoreCompany,
};
