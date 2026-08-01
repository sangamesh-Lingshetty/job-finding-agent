const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyNameKey,
  loadAllCandidateCompanies,
  slugify,
} = require("./lib/companySeeds");

const DEFAULT_LEADS_FILE = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "startup-leads.txt",
);
const REPORT_PATH =
  process.env.REPORT_PATH ||
  path.join(process.cwd(), "reports", "startup-lead-radar.json");
const LIMIT = Number(process.env.LEAD_LIMIT || 200);

const SOURCE_WEIGHTS = {
  "yc-jobs": 30,
  "wellfound-trending": 22,
  "wellfound-current": 28,
  "wellfound-refresh": 18,
  "x-hiring-thread": 22,
  "nextdoor-notes": 16,
  "known-india-product": 18,
  "known-india-ai": 20,
  "yc-company": 16,
};

const SIGNAL_WEIGHTS = {
  "actively-hiring": 28,
  india: 24,
  bengaluru: 16,
  remote: 18,
  "remote-friendly": 14,
  "remote-possible": 10,
  software: 10,
  intern: 10,
  ai: 13,
  devtools: 12,
  fintech: 9,
  saas: 9,
  startup: 8,
  "growing-fast": 12,
  "top-investors": 8,
  backend: 8,
  engineering: 8,
  security: 7,
};

function splitList(value = "") {
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseLeadLine(line) {
  const clean = line.replace(/\s+#.*$/, "").trim();
  if (!clean || clean.startsWith("#")) return null;

  const [name, url = "", sources = "", signals = "", notes = ""] = clean
    .split("|")
    .map((part) => part.trim());

  if (!name) return null;

  return {
    name,
    url,
    sources: splitList(sources),
    signals: splitList(signals),
    notes,
    key: slugify(name),
  };
}

function loadStartupLeads(filePath = DEFAULT_LEADS_FILE) {
  if (!fs.existsSync(filePath)) return [];

  const rows = fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .map(parseLeadLine)
    .filter(Boolean);
  const seen = new Set();
  const unique = [];

  for (const row of rows) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    unique.push(row);
  }

  return unique;
}

function buildExistingCompanyIndex() {
  const existing = [...PRODUCT_COMPANY_WATCHLIST, ...loadAllCandidateCompanies()];
  const byName = new Map();

  for (const company of existing) {
    const key = companyNameKey(company);
    if (!key || byName.has(key)) continue;
    byName.set(key, company);
  }

  return byName;
}

function scoreLead(lead, existingCompany) {
  const reasons = [];
  let score = 0;

  for (const source of lead.sources) {
    const value = SOURCE_WEIGHTS[source] || 4;
    score += value;
    reasons.push(`${source}+${value}`);
  }

  for (const signal of lead.signals) {
    const value = SIGNAL_WEIGHTS[signal] || 3;
    score += value;
    reasons.push(`${signal}+${value}`);
  }

  if (lead.url) {
    score += 12;
    reasons.push("url+12");
  }

  if (existingCompany?.careersUrl) {
    score += 8;
    reasons.push("known-careers-url+8");
  }

  if (existingCompany?.atsType && existingCompany.atsType !== "unknown" && existingCompany.atsSlug) {
    score += 16;
    reasons.push(`known-ats:${existingCompany.atsType}+16`);
  }

  if (["keep", "keep_watch"].includes(existingCompany?.registryStatus)) {
    score += 20;
    reasons.push("already-approved+20");
  } else if (existingCompany?.registryStatus === "watch") {
    score += 8;
    reasons.push("watchlist+8");
  }

  return { score, reasons };
}

function decideLead(lead, existingCompany, score) {
  if (["keep", "keep_watch"].includes(existingCompany?.registryStatus)) {
    return "already_live_radar";
  }

  if (existingCompany?.atsType && existingCompany.atsType !== "unknown" && existingCompany.atsSlug) {
    return score >= 70 ? "verify_jobs_now" : "verify_when_capacity";
  }

  if (score >= 85) return "find_ats_now";
  if (score >= 60) return "review_careers_page";
  return "hold_low_signal";
}

function main() {
  const leads = loadStartupLeads().slice(0, LIMIT);
  const existingByName = buildExistingCompanyIndex();
  const rows = leads
    .map((lead) => {
      const existingCompany = existingByName.get(lead.key);
      const scored = scoreLead(lead, existingCompany);
      const decision = decideLead(lead, existingCompany, scored.score);

      return {
        company: lead.name,
        score: scored.score,
        decision,
        sources: lead.sources,
        signals: lead.signals,
        url: lead.url || existingCompany?.careersUrl || "",
        existingStatus: existingCompany?.registryStatus || "new_lead",
        atsType: existingCompany?.atsType || "unknown",
        atsSlug: existingCompany?.atsSlug || "",
        notes: lead.notes,
        reasons: scored.reasons.slice(0, 12),
      };
    })
    .sort((a, b) => {
      const decisionOrder = {
        find_ats_now: 5,
        verify_jobs_now: 4,
        already_live_radar: 3,
        review_careers_page: 2,
        verify_when_capacity: 1,
        hold_low_signal: 0,
      };
      const decisionDiff = (decisionOrder[b.decision] || 0) - (decisionOrder[a.decision] || 0);
      if (decisionDiff !== 0) return decisionDiff;
      return b.score - a.score;
    });

  const summary = rows.reduce(
    (acc, row) => {
      acc.total += 1;
      acc.byDecision[row.decision] = (acc.byDecision[row.decision] || 0) + 1;
      acc.byExistingStatus[row.existingStatus] =
        (acc.byExistingStatus[row.existingStatus] || 0) + 1;
      return acc;
    },
    { total: 0, byDecision: {}, byExistingStatus: {} },
  );

  const report = {
    generatedAt: new Date().toISOString(),
    sourceFile: DEFAULT_LEADS_FILE,
    summary,
    nextVerifierQueue: rows
      .filter((row) => ["find_ats_now", "verify_jobs_now"].includes(row.decision))
      .slice(0, 25),
    rows,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  console.log("Startup Lead Radar");
  console.log(`Leads: ${summary.total}`);
  console.log(`Decisions: ${JSON.stringify(summary.byDecision)}`);
  console.log(`Report: ${REPORT_PATH}`);
  console.log("\nTop verifier queue:");
  for (const row of report.nextVerifierQueue.slice(0, 12)) {
    console.log(
      `- ${row.company} | ${row.decision} | score=${row.score} | ${row.atsType}:${row.atsSlug || "needs_slug"} | ${row.url}`,
    );
  }
}

main();
