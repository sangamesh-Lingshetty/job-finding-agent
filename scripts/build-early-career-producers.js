const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");

const SOURCE_PRIORITY_PATH = path.join(process.cwd(), "reports", "radar-source-priority-latest.json");
const WEB_LEADS_PATH = path.join(process.cwd(), "reports", "verified-web-promotion-leads.json");
const SCOUT_PATH = path.join(process.cwd(), "reports", "radar-scout", "latest.json");
const OUTPUT_JSON = path.join(process.cwd(), "reports", "early-career-producer-radar-latest.json");
const OUTPUT_MD = path.join(process.cwd(), "reports", "early-career-producer-radar-latest.md");

const EARLY_CAREER_TERMS = [
  "software engineer i",
  "software engineer 1",
  "sde i",
  "sde 1",
  "sde-1",
  "engineer i",
  "engineer 1",
  "associate software engineer",
  "associate engineer",
  "junior",
  "graduate",
  "new grad",
  "entry level",
  "intern",
  "0-2",
  "0 to 2",
  "1-3",
  "1 to 3",
  "2-4",
  "2 to 4",
];

const BAD_FRESHER_TERMS = [
  "senior",
  "staff",
  "principal",
  "lead",
  "manager",
  "director",
  "intermediate",
  "mid level",
  "midlevel",
  "sde iii",
  "sde 3",
  "5+",
  "6+",
  "sales",
  "account executive",
  "finance",
  "risk technology",
  "fund administration",
  "trading",
  "quant",
];

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function normalize(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasTerm(text, term) {
  return normalize(text).includes(normalize(term));
}

function countTerms(text, terms) {
  return terms.filter((term) => hasTerm(text, term)).length;
}

function scoreWebLead(lead) {
  const sampleText = (lead.sampleJobs || [])
    .map((job) => `${job.title || ""} ${job.location || ""} ${job.why || ""}`)
    .join(" ");
  const earlySignals = countTerms(sampleText, EARLY_CAREER_TERMS);
  const badSignals = countTerms(sampleText, BAD_FRESHER_TERMS);

  const score =
    Number(lead.juniorJobs || 0) * 35 +
    Number(lead.freshJobs || 0) * 8 +
    earlySignals * 6 -
    badSignals * 10 +
    Math.min(10, Number(lead.totalJobs || 0));

  return Math.max(0, Math.round(score));
}

function scoreApprovedProducer(row) {
  const sampleText = (row.sampleRejectedJobs || [])
    .map((job) => `${job.title || ""} ${job.reason || ""}`)
    .join(" ");
  const badSignals = countTerms(sampleText, BAD_FRESHER_TERMS);
  const qualified = Number(row.previewQualifiedJobs || 0);
  const previewActive = Number(row.previewActiveJobs || 0);
  const strictIndia = Number(row.strictIndiaJobs || 0);
  const noise = Math.max(0, previewActive - qualified);

  const score =
    qualified * 45 +
    Math.min(15, strictIndia) -
    Math.min(30, noise * 2) -
    badSignals * 8;

  return Math.max(0, Math.round(score));
}

function approvedRegistrySummary() {
  const approved = PRODUCT_COMPANY_WATCHLIST.filter(
    (company) =>
      isApprovedRegistryCompany(company) && company.atsType && company.atsType !== "unknown",
  );

  return {
    totalRegistryEntries: PRODUCT_COMPANY_WATCHLIST.length,
    approvedActiveWithAts: approved.length,
  };
}

function buildApprovedRows(sourcePriority) {
  const groups = sourcePriority.approvedCompanyPriorities || {};
  const rows = [
    ...(groups.provenProducers || []).map((row) => ({ ...row, currentBucket: "producer" })),
    ...(groups.profileRepair || []).map((row) => ({ ...row, currentBucket: "noisy_repair" })),
    ...(groups.staleWatch || []).map((row) => ({ ...row, currentBucket: "stale_watch" })),
  ];

  return rows
    .map((row) => ({
      company: row.company,
      atsType: row.atsType,
      atsSlug: row.atsSlug,
      currentBucket: row.currentBucket,
      directJobs: row.directJobs || 0,
      strictIndiaJobs: row.strictIndiaJobs || 0,
      previewActiveJobs: row.previewActiveJobs || 0,
      previewQualifiedJobs: row.previewQualifiedJobs || 0,
      producerScore: scoreApprovedProducer(row),
      decision:
        row.previewQualifiedJobs > 0
          ? "keep_but_recheck_with_strict_0_4_gate"
          : row.previewActiveJobs > 0
            ? "do_not_count_as_fresher_supply"
            : "watch_only_until_fresh_junior_role",
      sampleRejectedJobs: row.sampleRejectedJobs || [],
    }))
    .sort((left, right) => right.producerScore - left.producerScore);
}

function buildWebVerificationQueue(webLeads) {
  return (webLeads.topCompanyLeads || [])
    .filter((lead) => lead.recommendedAction === "verify_direct_ats_now")
    .map((lead) => ({
      company: lead.company,
      producerScore: scoreWebLead(lead),
      juniorJobs: lead.juniorJobs || 0,
      freshJobs: lead.freshJobs || 0,
      totalJobs: lead.totalJobs || 0,
      sources: lead.sources || [],
      action: "verify_official_direct_ats_before_promotion",
      sampleJobs: (lead.sampleJobs || []).slice(0, 4).map((job) => ({
        title: job.title,
        location: job.location,
        posted: job.posted,
        url: job.url,
      })),
    }))
    .filter((lead) => lead.producerScore > 0)
    .sort((left, right) => right.producerScore - left.producerScore);
}

function buildReport() {
  const sourcePriority = readJson(SOURCE_PRIORITY_PATH, {});
  const webLeads = readJson(WEB_LEADS_PATH, {});
  const scout = readJson(SCOUT_PATH, {});
  const scoutTargets = scout.config?.targets || [];

  const approvedRows = buildApprovedRows(sourcePriority);
  const webQueue = buildWebVerificationQueue(webLeads);

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Early-career producer radar for the 0-4 India Software Engineer product lane. This ranks companies by fresher-producing proof, not raw job volume.",
    registry: approvedRegistrySummary(),
    sourceCoverage: {
      sourcePriorityGeneratedAt: sourcePriority.generatedAt || "",
      latestScoutGeneratedAt: scout.generatedAt || "",
      latestScoutWasTargeted: scoutTargets.length > 0,
      latestScoutTargets: scoutTargets,
      warning: scoutTargets.length
        ? "Latest radar-scout report is targeted. Run a full radar:scout before final promotion decisions."
        : "",
    },
    approvedEarlyCareerRows: approvedRows,
    topApprovedProducers: approvedRows
      .filter((row) => row.previewQualifiedJobs > 0)
      .slice(0, 15),
    noisyApprovedCompanies: approvedRows
      .filter((row) => row.currentBucket === "noisy_repair")
      .slice(0, 15),
    staleApprovedCompanies: approvedRows
      .filter((row) => row.currentBucket === "stale_watch")
      .slice(0, 15),
    directAtsVerificationQueue: webQueue.slice(0, 20),
    promotionRule: [
      "Do not promote a company to the fresher lane from raw job count.",
      "Promote only after direct ATS proof has a live India/Remote role with junior, graduate, associate, SDE I, Software Engineer I, or 0-4 YOE signal.",
      "Keep open-level jobs out of Good Backup for Software Engineer 0-4 unless the title/JD proves early-career fit.",
      "A company with many India jobs but mostly senior/sales/finance roles is not fresher supply.",
    ],
  };
}

function addRows(lines, rows, formatter, emptyText) {
  if (!rows.length) {
    lines.push(emptyText, "");
    return;
  }

  rows.forEach((row, index) => lines.push(`${index + 1}. ${formatter(row)}`));
  lines.push("");
}

function buildMarkdown(report) {
  const lines = [
    "# Early Career Producer Radar",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Goal",
    "",
    "Find companies that repeatedly produce real 0-4 India Software Engineer jobs. Raw job volume does not count.",
    "",
    "## Registry",
    "",
    `- Total registry entries: ${report.registry.totalRegistryEntries}`,
    `- Approved active ATS companies: ${report.registry.approvedActiveWithAts}`,
    "",
  ];

  if (report.sourceCoverage.warning) {
    lines.push("## Coverage Warning", "", `- ${report.sourceCoverage.warning}`, "");
  }

  lines.push("## Current Approved Producers To Recheck", "");
  addRows(
    lines,
    report.topApprovedProducers,
    (row) =>
      `${row.company}: score=${row.producerScore}, qualified=${row.previewQualifiedJobs}, strictIndia=${row.strictIndiaJobs}, decision=${row.decision}`,
    "_No current approved producer rows found._",
  );

  lines.push("## Noisy Approved Companies", "");
  addRows(
    lines,
    report.noisyApprovedCompanies.slice(0, 10),
    (row) => {
      const sample = (row.sampleRejectedJobs || [])
        .slice(0, 2)
        .map((job) => `${job.title} [${job.reason}]`)
        .join("; ");
      return `${row.company}: strictIndia=${row.strictIndiaJobs}, previewActive=${row.previewActiveJobs}, qualified=0, sample=${sample || "no sample"}`;
    },
    "_No noisy approved companies found._",
  );

  lines.push("## Direct ATS Verification Queue", "");
  addRows(
    lines,
    report.directAtsVerificationQueue.slice(0, 12),
    (lead) =>
      `${lead.company}: score=${lead.producerScore}, junior=${lead.juniorJobs}, fresh=${lead.freshJobs}, source=${lead.sources.join(", ")}`,
    "_No verified-web leads found for direct ATS verification._",
  );

  lines.push("## Promotion Rule", "");
  for (const rule of report.promotionRule) lines.push(`- ${rule}`);
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Early Career Producer Radar");
  console.table({
    approvedActive: report.registry.approvedActiveWithAts,
    approvedProducerRows: report.topApprovedProducers.length,
    noisyApprovedRows: report.noisyApprovedCompanies.length,
    verificationQueue: report.directAtsVerificationQueue.length,
    targetedScoutWarning: report.sourceCoverage.latestScoutWasTargeted,
  });
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main();
