const fs = require("node:fs");
const path = require("node:path");

const INPUT_PATH =
  process.env.NAUKRI_PRODUCT_COMPANY_INPUT ||
  path.join(process.cwd(), "data", "company-seeds", "naukri-product-company-list.txt");
const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.NAUKRI_PRODUCT_COMPANY_RADAR_JSON ||
  path.join(REPORTS_DIR, "naukri-product-company-radar-latest.json");
const OUTPUT_MD =
  process.env.NAUKRI_PRODUCT_COMPANY_RADAR_MD ||
  path.join(REPORTS_DIR, "naukri-product-company-radar-latest.md");
const SOURCE_LEADS_JSON =
  process.env.NAUKRI_PRODUCT_SOURCE_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "naukri-product-source-leads.json");

const LOWER_PRIORITY_PATTERNS = [
  /\bservices?\b/i,
  /\bsolutions\b/i,
  /\bit services?\b/i,
  /\bgetwork\b/i,
  /\baustralia\b/i,
  /\bgames?\b/i,
];

const STRONG_PRODUCT_PATTERNS = [
  /\bb2b\b/i,
  /\bsaas\b/i,
  /\bpaas\b/i,
  /\bunicorn\b/i,
  /\bsoonicorn\b/i,
  /\bminicorn\b/i,
  /\bsoftware product\b/i,
  /\be-commerce\b/i,
];

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function safeText(value = "", limit = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8");
}

function slugify(value = "") {
  return safeText(value, 160)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseDetails(details = "") {
  const founded = details.match(/Founded:\s*(\d{4})/i)?.[1] || "";
  const employees = details.match(/(\d+-\d+|\d+)\s*emp\./i)?.[1] || "";
  const tags = [];

  for (const tag of ["Startup", "Software Product", "B2B", "B2C", "SaaS", "PaaS", "Unicorn", "Soonicorn", "Minicorn", "E-commerce", "Foreign Unicorn"]) {
    if (details.toLowerCase().includes(tag.toLowerCase())) tags.push(tag);
  }

  return { founded, employees, tags };
}

function parseCompanies(rawText = "") {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => safeText(line, 300))
    .filter(Boolean);
  const companies = [];

  for (let index = 0; index < lines.length - 3; index += 1) {
    const name = lines[index];
    const duplicateName = lines[index + 1];
    const rating = Number(lines[index + 2]);
    const reviewsMatch = lines[index + 3].match(/^(\d+)\s+reviews?$/i);
    const details = lines[index + 4] || "";

    if (
      name &&
      duplicateName === name &&
      Number.isFinite(rating) &&
      reviewsMatch &&
      /StartupSoftware Product/i.test(details)
    ) {
      companies.push({
        company: name,
        rating,
        reviews: Number(reviewsMatch[1]),
        details,
        ...parseDetails(details),
      });
      index += 4;
    }
  }

  return companies;
}

function scoreCompany(company = {}) {
  const text = `${company.company} ${company.details}`;
  let score = 30;
  const signals = ["naukri_india_product_company"];

  if (/Software Product/i.test(company.details)) {
    score += 20;
    signals.push("software_product");
  }

  for (const pattern of STRONG_PRODUCT_PATTERNS) {
    if (pattern.test(text)) score += 8;
  }

  if (company.rating >= 4) {
    score += 8;
    signals.push("high_employee_rating");
  } else if (company.rating < 2.7) {
    score -= 8;
    signals.push("low_employee_rating");
  }

  if (company.reviews >= 50) {
    score += 8;
    signals.push("enough_review_volume");
  }

  if (/51-200|201-500|501-1000|1001-5000/.test(company.employees || "")) {
    score += 8;
    signals.push("startup_scale_suitable");
  }

  for (const pattern of LOWER_PRIORITY_PATTERNS) {
    if (pattern.test(text)) {
      score -= 12;
      signals.push("lower_priority_service_or_non_core_signal");
      break;
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    signals: [...new Set(signals)],
  };
}

function classifyStatus(score) {
  if (score >= 75) return "BACKTRACE_NOW";
  if (score >= 60) return "CHECK_NEXT";
  if (score >= 40) return "CHECK_LATER";
  return "LOW_PRIORITY";
}

function buildSearchQueries(company = "") {
  const quoted = `"${company.replace(/"/g, "")}"`;
  return [
    `${quoted} careers software engineer India remote`,
    `${quoted} jobs software engineer India greenhouse OR lever OR ashby OR workday`,
    `${quoted} careers backend frontend full stack India`,
  ];
}

function toSourceLead(company = {}) {
  return {
    company: company.company,
    title: `${company.company} India product engineering careers`,
    location: "India / Remote unknown",
    url: "",
    source: "naukri_product_company_radar",
    posted: "",
    notes: [
      "Naukri company-list signal: India software product company.",
      `Radar status: ${company.status}.`,
      `Score: ${company.score}.`,
      `Rating/reviews: ${company.rating}/${company.reviews}.`,
      company.details ? `Details: ${company.details}.` : "",
      company.signals?.length ? `Signals: ${company.signals.join(", ")}.` : "",
      `Search query: ${company.searchQueries?.[0] || ""}.`,
      "Discovery-only: find official careers/ATS and current fresh software roles before promotion.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function buildReport() {
  const rawText = readText(INPUT_PATH);
  const companies = parseCompanies(rawText)
    .map((company) => {
      const score = scoreCompany(company);
      return {
        ...company,
        score: score.score,
        signals: score.signals,
        status: classifyStatus(score.score),
        searchQueries: buildSearchQueries(company.company),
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
      "Naukri company-list rows are discovery-only India product-company signals. Do not show Naukri jobs to users; backtrace official careers/ATS and scout before promotion.",
    summary: {
      parsedCompanies: companies.length,
      backtraceNow: companies.filter((company) => company.status === "BACKTRACE_NOW").length,
      checkNext: companies.filter((company) => company.status === "CHECK_NEXT").length,
      checkLater: companies.filter((company) => company.status === "CHECK_LATER").length,
      lowPriority: companies.filter((company) => company.status === "LOW_PRIORITY").length,
    },
    backtraceNow: companies.filter((company) => company.status === "BACKTRACE_NOW"),
    checkNext: companies.filter((company) => company.status === "CHECK_NEXT"),
    companies,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Naukri Product Company Radar",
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
    lines.push("_No high-priority company seeds parsed._");
  } else {
    for (const company of report.backtraceNow.slice(0, 30)) {
      lines.push(
        `- ${company.company} - score ${company.score} - rating ${company.rating}/${company.reviews} - ${company.signals.join(", ")}`,
      );
      lines.push(`  - Detail: ${company.details}`);
      lines.push(`  - Search: ${company.searchQueries[0]}`);
    }
  }

  lines.push("", "## Check Next", "");
  for (const company of report.checkNext.slice(0, 30)) {
    lines.push(`- ${company.company} - score ${company.score} - ${company.details}`);
  }

  lines.push(
    "",
    "## Promotion Gate",
    "",
    "A company from this report can enter ProductCompanyRadar only after official careers/ATS proof, current software-family jobs, India/remote eligibility, freshness, and 0-4/senior gates pass.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  const sourceLeads = [...report.backtraceNow, ...report.checkNext].map(toSourceLead);

  ensureDir(OUTPUT_JSON);
  ensureDir(SOURCE_LEADS_JSON);
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  fs.writeFileSync(SOURCE_LEADS_JSON, `${JSON.stringify(sourceLeads, null, 2)}\n`);

  console.log(`Naukri product companies parsed: ${report.summary.parsedCompanies}`);
  console.log(`Backtrace now: ${report.summary.backtraceNow}`);
  console.log(`Check next: ${report.summary.checkNext}`);
  console.log(`Source leads: ${path.relative(process.cwd(), SOURCE_LEADS_JSON)}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  parseCompanies,
  scoreCompany,
  toSourceLead,
};
