require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const REPORT_DIR = path.join(process.cwd(), "reports");
const JSON_OUTPUT_PATH =
  process.env.JUNIOR_GOLD_REGISTRY_PATH ||
  path.join(REPORT_DIR, "junior-gold-registry.json");
const MARKDOWN_OUTPUT_PATH =
  process.env.JUNIOR_GOLD_REGISTRY_MD_PATH ||
  path.join(REPORT_DIR, "junior-gold-registry.md");

const FRESH_BUCKETS = new Set(["hot", "fresh", "recent", "newly_discovered"]);
const EXPLICIT_LOCATION_STATUSES = new Set([
  "india_verified",
  "india_remote_verified",
  "india_hybrid_verified",
  "india_onsite_verified",
  "global_india_eligible",
]);
const TRUSTED_OPEN_REMOTE_LOCATION_TERMS = [
  "worldwide",
  "global",
  "anywhere",
  "home based",
  "home-based",
  "remote",
];
const FOREIGN_LOCATION_TRAPS = [
  "brazil",
  "canada",
  "europe",
  "israel",
  "japan",
  "london",
  "mexico",
  "northeast",
  "singapore",
  "sao paulo",
  "são paulo",
  "united kingdom",
  "united states",
  "usa",
  "us",
];

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return null;
  }
}

function normalize(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function companyKey(row = {}) {
  return normalize(row.company || row.name)
    .replace(/\b(private|limited|pvt|ltd|inc|llc|technologies|technology|software|solutions|systems)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isFreshSample(job = {}) {
  return FRESH_BUCKETS.has(job.freshness);
}

function isTrustedLocationSample(job = {}) {
  const status = job.locationStatus || "";
  const location = normalize(job.location || "");

  if (EXPLICIT_LOCATION_STATUSES.has(status)) return true;

  if (status !== "no_restriction_remote") return false;
  if (FOREIGN_LOCATION_TRAPS.some((term) => location.includes(term))) return false;
  return TRUSTED_OPEN_REMOTE_LOCATION_TERMS.some((term) => location.includes(term));
}

function isTrustedFreshJuniorSample(job = {}) {
  return isFreshSample(job) && isTrustedLocationSample(job);
}

function mergeSamples(existing = [], incoming = []) {
  const byUrl = new Map();
  for (const item of [...existing, ...incoming]) {
    const key = item.url || `${item.title}:${item.location}:${item.posted}`;
    if (!key || byUrl.has(key)) continue;
    byUrl.set(key, item);
  }
  return [...byUrl.values()].sort((a, b) => {
    if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
    return String(b.posted || "").localeCompare(String(a.posted || ""));
  });
}

function getReportFiles() {
  if (!fs.existsSync(REPORT_DIR)) return [];
  return fs
    .readdirSync(REPORT_DIR)
    .filter((file) =>
      /^junior-(company-supply|source-.*verification).*\.json$/i.test(file),
    )
    .map((file) => path.join(REPORT_DIR, file));
}

function upsertCompany(map, row, sourceFile) {
  const key = companyKey(row);
  if (!key) return;

  const existing =
    map.get(key) || {
      company: row.company || row.name,
      atsType: row.atsType || "",
      atsSlug: row.atsSlug || "",
      registryStatus: row.registryStatus || "",
      indiaHiring: row.indiaHiring || "",
      remotePolicy: row.remotePolicy || "",
      sourceReports: [],
      rawJobs: 0,
      directJobs: 0,
      strictIndiaEligible: 0,
      freshStrictIndia: 0,
      juniorEligible: 0,
      freshJuniorEligible: 0,
      seniorHeavyPct: 0,
      companyScore: 0,
      recommendation: "",
      trustedFreshJuniorSamples: [],
      freshJuniorSamples: [],
      juniorSamples: [],
      verificationCandidates: [],
      decisions: [],
    };

  existing.company = existing.company || row.company || row.name;
  existing.atsType = existing.atsType || row.atsType || row.verifiedCandidates?.[0]?.atsType || "";
  existing.atsSlug = existing.atsSlug || row.atsSlug || row.verifiedCandidates?.[0]?.atsSlug || "";
  existing.registryStatus = existing.registryStatus || row.registryStatus || "";
  existing.indiaHiring = existing.indiaHiring || row.indiaHiring || "";
  existing.remotePolicy = existing.remotePolicy || row.remotePolicy || "";
  existing.sourceReports.push(path.basename(sourceFile));

  existing.rawJobs = Math.max(existing.rawJobs, Number(row.rawJobs || row.directJobs || 0));
  existing.directJobs = Math.max(existing.directJobs, Number(row.directJobs || row.rawJobs || 0));
  existing.strictIndiaEligible = Math.max(
    existing.strictIndiaEligible,
    Number(row.strictIndiaEligible || 0),
  );
  existing.freshStrictIndia = Math.max(
    existing.freshStrictIndia,
    Number(row.freshStrictIndia || 0),
  );
  existing.juniorEligible = Math.max(
    existing.juniorEligible,
    Number(row.juniorEligible || row.zeroToFourMatches || 0),
  );
  existing.freshJuniorEligible = Math.max(
    existing.freshJuniorEligible,
    Number(row.freshJuniorEligible || row.lanes?.zero_to_four?.freshMatches || 0),
  );
  existing.seniorHeavyPct = Math.max(existing.seniorHeavyPct, Number(row.seniorHeavyPct || 0));
  existing.companyScore = Math.max(existing.companyScore, Number(row.companyScore || 0));
  existing.recommendation = existing.recommendation || row.recommendation || "";
  if (row.decision) existing.decisions.push(row.decision);

  const rowFreshSamples = [
    ...(row.sampleFreshJuniorJobs || []),
    ...(row.lanes?.zero_to_four?.samples || []),
    ...(row.lanes?.sales_growth_0_4?.samples || []),
  ].filter(isFreshSample);
  const rowJuniorSamples = [
    ...(row.sampleJuniorJobs || []),
    ...(row.sampleFreshJuniorJobs || []),
    ...(row.lanes?.zero_to_four?.samples || []),
    ...(row.lanes?.sales_growth_0_4?.samples || []),
  ];

  existing.freshJuniorSamples = mergeSamples(existing.freshJuniorSamples, rowFreshSamples);
  existing.trustedFreshJuniorSamples = mergeSamples(
    existing.trustedFreshJuniorSamples,
    rowFreshSamples.filter(isTrustedLocationSample),
  );
  existing.juniorSamples = mergeSamples(existing.juniorSamples, rowJuniorSamples);
  existing.verificationCandidates = mergeSamples(
    existing.verificationCandidates,
    row.verifiedCandidates || [],
  );

  map.set(key, existing);
}

function gradeCompany(company) {
  const trustedFresh = company.trustedFreshJuniorSamples.length;
  const hasDirectSource = Boolean(company.atsType && company.atsSlug) || company.directJobs > 0;
  const seniorHeavy = company.seniorHeavyPct >= 75;

  if (hasDirectSource && trustedFresh >= 2 && !seniorHeavy) return "gold";
  if (hasDirectSource && trustedFresh >= 1) return "silver";
  if (hasDirectSource && company.juniorEligible >= 2) return "watch";
  if (company.strictIndiaEligible > 0) return "watch";
  return "reject";
}

function buildRegistry() {
  const companies = new Map();

  for (const file of getReportFiles()) {
    const report = readJson(file);
    for (const row of report?.results || []) {
      upsertCompany(companies, row, file);
    }
  }

  const rows = [...companies.values()]
    .map((company) => ({
      ...company,
      sourceReports: [...new Set(company.sourceReports)].sort(),
      decisions: [...new Set(company.decisions)].sort(),
      grade: gradeCompany(company),
    }))
    .sort((a, b) => {
      const gradeOrder = { gold: 4, silver: 3, watch: 2, reject: 1 };
      if (gradeOrder[b.grade] !== gradeOrder[a.grade]) {
        return gradeOrder[b.grade] - gradeOrder[a.grade];
      }
      if (b.trustedFreshJuniorSamples.length !== a.trustedFreshJuniorSamples.length) {
        return b.trustedFreshJuniorSamples.length - a.trustedFreshJuniorSamples.length;
      }
      if (b.companyScore !== a.companyScore) return b.companyScore - a.companyScore;
      return b.strictIndiaEligible - a.strictIndiaEligible;
    });

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Junior Gold Registry: evidence-based list of companies that produce direct-source fresh India-valid 0-4/open-level jobs.",
    rules: {
      gold:
        "Direct source + at least 2 trusted fresh junior samples + not senior-heavy.",
      silver: "Direct source + at least 1 trusted fresh junior sample.",
      watch: "Direct source or strict India evidence, but not enough fresh 0-4 proof.",
      reject: "No useful direct/source/location junior proof.",
      trustedLocation:
        "Explicit India/global-India location, or no-restriction remote with global/worldwide/home-based location text and no foreign-city trap.",
    },
    summary: rows.reduce((acc, row) => {
      acc[row.grade] = (acc[row.grade] || 0) + 1;
      return acc;
    }, {}),
    companies: rows,
  };
}

function writeMarkdown(registry) {
  const lines = [
    "# Junior Gold Registry",
    "",
    `Generated: ${registry.generatedAt}`,
    "",
    "This file is report-only. Do not promote companies to live delivery unless the proof here is checked and the company is added to ProductCompanyRadar intentionally.",
    "",
    "## Summary",
    "",
    `- Gold: ${registry.summary.gold || 0}`,
    `- Silver: ${registry.summary.silver || 0}`,
    `- Watch: ${registry.summary.watch || 0}`,
    `- Reject: ${registry.summary.reject || 0}`,
    "",
  ];

  for (const grade of ["gold", "silver", "watch"]) {
    const rows = registry.companies.filter((company) => company.grade === grade);
    lines.push(`## ${grade.charAt(0).toUpperCase()}${grade.slice(1)}`, "");
    if (!rows.length) {
      lines.push("_None yet._", "");
      continue;
    }

    for (const company of rows) {
      lines.push(
        `### ${company.company}`,
        "",
        `- ATS: ${company.atsType || "unknown"} ${company.atsSlug || ""}`.trim(),
        `- Strict India jobs: ${company.strictIndiaEligible}`,
        `- Fresh strict jobs: ${company.freshStrictIndia}`,
        `- Fresh junior jobs: ${company.freshJuniorEligible}`,
        `- Trusted fresh junior samples: ${company.trustedFreshJuniorSamples.length}`,
        `- Senior-heavy: ${company.seniorHeavyPct}%`,
        `- Source reports: ${company.sourceReports.join(", ")}`,
        "",
      );

      for (const sample of company.trustedFreshJuniorSamples.slice(0, 3)) {
        lines.push(
          `  - ${sample.title} | ${sample.location} | ${sample.locationStatus} | ${sample.freshnessLabel || sample.posted || ""}`,
        );
      }
      lines.push("");
    }
  }

  fs.writeFileSync(MARKDOWN_OUTPUT_PATH, `${lines.join("\n")}\n`);
}

function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const registry = buildRegistry();
  fs.writeFileSync(JSON_OUTPUT_PATH, `${JSON.stringify(registry, null, 2)}\n`);
  writeMarkdown(registry);

  console.log("Junior Gold Registry built");
  console.log(`Summary: ${JSON.stringify(registry.summary)}`);
  console.log(`JSON: ${JSON_OUTPUT_PATH}`);
  console.log(`Markdown: ${MARKDOWN_OUTPUT_PATH}`);
}

main();
