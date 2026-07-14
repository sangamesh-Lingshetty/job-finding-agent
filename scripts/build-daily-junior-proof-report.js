require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const REPORT_DIR = path.join(process.cwd(), "reports");
const REGISTRY_PATH =
  process.env.JUNIOR_GOLD_REGISTRY_PATH ||
  path.join(REPORT_DIR, "junior-gold-registry.json");
const OUTPUT_PATH =
  process.env.DAILY_JUNIOR_PROOF_PATH ||
  path.join(REPORT_DIR, "daily-junior-supply-proof.json");
const MARKDOWN_OUTPUT_PATH =
  process.env.DAILY_JUNIOR_PROOF_MD_PATH ||
  path.join(REPORT_DIR, "daily-junior-supply-proof.md");

const ENGINEERING_PROFILE_RE = /\b(engineer|software|backend|frontend|full stack|qa|sdet|implementation|support)\b/i;
const SALES_PROFILE_RE = /\b(sales|business development|account executive|growth|marketing)\b/i;

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return null;
  }
}

function loadRegistry() {
  const registry = readJson(REGISTRY_PATH);
  if (!registry) {
    throw new Error(
      `Missing ${REGISTRY_PATH}. Run scripts/build-junior-gold-registry.js first.`,
    );
  }
  return registry;
}

function classifySample(sample = {}) {
  const text = `${sample.profile || ""} ${sample.title || ""} ${sample.why || ""}`;
  if (SALES_PROFILE_RE.test(text)) return "sales_growth_0_4";
  if (ENGINEERING_PROFILE_RE.test(text)) return "engineering_0_4";
  return "other_0_4";
}

function buildProof(registry) {
  const provenCompanies = registry.companies.filter((company) =>
    ["gold", "silver"].includes(company.grade),
  );
  const watchCompanies = registry.companies.filter((company) => company.grade === "watch");
  const samples = provenCompanies.flatMap((company) =>
    (company.trustedFreshJuniorSamples || []).map((sample) => ({
      company: company.company,
      grade: company.grade,
      title: sample.title,
      profile: sample.profile,
      location: sample.location,
      locationStatus: sample.locationStatus,
      freshness: sample.freshness,
      freshnessLabel: sample.freshnessLabel,
      posted: sample.posted,
      score: sample.score,
      url: sample.url,
      lane: classifySample(sample),
    })),
  );
  const laneSummary = samples.reduce((acc, sample) => {
    acc[sample.lane] = (acc[sample.lane] || 0) + 1;
    return acc;
  }, {});
  const companySummary = provenCompanies.map((company) => ({
    company: company.company,
    grade: company.grade,
    atsType: company.atsType,
    atsSlug: company.atsSlug,
    strictIndiaEligible: company.strictIndiaEligible,
    freshStrictIndia: company.freshStrictIndia,
    trustedFreshJuniorSamples: company.trustedFreshJuniorSamples.length,
    seniorHeavyPct: company.seniorHeavyPct,
  }));

  return {
    generatedAt: new Date().toISOString(),
    registryGeneratedAt: registry.generatedAt,
    purpose:
      "Daily proof that the 0-4 lane has direct-source, India-valid, fresh junior jobs.",
    headline: {
      provenJuniorCompanies: provenCompanies.length,
      goldCompanies: provenCompanies.filter((company) => company.grade === "gold").length,
      silverCompanies: provenCompanies.filter((company) => company.grade === "silver").length,
      watchCompanies: watchCompanies.length,
      trustedFreshJuniorJobs: samples.length,
      engineeringFreshJuniorJobs: laneSummary.engineering_0_4 || 0,
      salesGrowthFreshJuniorJobs: laneSummary.sales_growth_0_4 || 0,
    },
    laneSummary,
    companySummary,
    topSamples: samples
      .sort((a, b) => {
        if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
        return String(b.posted || "").localeCompare(String(a.posted || ""));
      })
      .slice(0, 30),
    nextBottleneck:
      samples.length >= 10
        ? "Enough trusted fresh junior samples for a daily shortlist test. Keep expanding verified repeat producers."
        : "Supply is still thin. Run another junior verification batch and prioritize Keka/Freshteam/Workday tenants with India 0-4 proof.",
  };
}

function writeMarkdown(proof) {
  const lines = [
    "# Daily Junior Supply Proof",
    "",
    `Generated: ${proof.generatedAt}`,
    "",
    "## Headline",
    "",
    `- Proven junior companies: ${proof.headline.provenJuniorCompanies}`,
    `- Gold companies: ${proof.headline.goldCompanies}`,
    `- Silver companies: ${proof.headline.silverCompanies}`,
    `- Watch companies: ${proof.headline.watchCompanies}`,
    `- Trusted fresh junior jobs: ${proof.headline.trustedFreshJuniorJobs}`,
    `- Engineering 0-4 jobs: ${proof.headline.engineeringFreshJuniorJobs}`,
    `- Sales/Growth 0-4 jobs: ${proof.headline.salesGrowthFreshJuniorJobs}`,
    "",
    "## Companies",
    "",
  ];

  for (const company of proof.companySummary) {
    lines.push(
      `- ${company.grade.toUpperCase()} ${company.company}: freshJunior=${company.trustedFreshJuniorSamples}, strict=${company.strictIndiaEligible}, freshStrict=${company.freshStrictIndia}, seniorHeavy=${company.seniorHeavyPct}%`,
    );
  }

  lines.push("", "## Top Samples", "");

  for (const sample of proof.topSamples.slice(0, 15)) {
    lines.push(
      `- ${sample.company}: ${sample.title} | ${sample.location} | ${sample.locationStatus} | ${sample.freshnessLabel || sample.posted || ""}`,
    );
  }

  lines.push("", "## Next Bottleneck", "", proof.nextBottleneck, "");
  fs.writeFileSync(MARKDOWN_OUTPUT_PATH, `${lines.join("\n")}\n`);
}

function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const proof = buildProof(loadRegistry());
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(proof, null, 2)}\n`);
  writeMarkdown(proof);

  console.log("Daily Junior Supply Proof built");
  console.log(`Headline: ${JSON.stringify(proof.headline)}`);
  console.log(`JSON: ${OUTPUT_PATH}`);
  console.log(`Markdown: ${MARKDOWN_OUTPUT_PATH}`);
}

main();
