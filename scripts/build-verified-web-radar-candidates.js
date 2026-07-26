const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  companyKey,
  companyNameKey,
} = require("./lib/companySeeds");

const INPUT_PATH =
  process.env.VERIFIED_WEB_DIRECT_ATS_REPORT ||
  path.join(process.cwd(), "reports", "verified-web-direct-ats-verification.json");
const OUTPUT_PATH =
  process.env.VERIFIED_WEB_RADAR_CANDIDATES ||
  path.join(process.cwd(), "data", "company-seeds", "verified-web-direct-ats-candidates.json");

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function candidateKey(candidate) {
  return companyKey(candidate) || companyNameKey(candidate);
}

function shouldKeepResult(result) {
  if (!Array.isArray(result.verifiedCandidates) || result.verifiedCandidates.length === 0) {
    return false;
  }

  return (
    Number(result.strictIndiaEligible || 0) > 0 ||
    Number(result.freshStrictIndia || 0) > 0 ||
    Number(result.zeroToFourMatches || 0) > 0 ||
    result.decision === "manual_confirm_watch_candidate"
  );
}

function buildDiscoveryEvidence(result, candidate) {
  const sources = Array.isArray(result.leadSources) ? result.leadSources.join(", ") : "verified web";
  return [
    `Verified web lead from ${sources}.`,
    `Direct ATS ${candidate.atsType}:${candidate.atsSlug} returned ${candidate.jobs || result.directJobs || 0} jobs.`,
    `Latest verification stats: strictIndia=${result.strictIndiaEligible || 0}, freshStrictIndia=${result.freshStrictIndia || 0}, zeroToFour=${result.zeroToFourMatches || 0}.`,
    "Radar Scout must re-check current freshness, India eligibility, and 0-4 fit before promotion.",
  ].join(" ");
}

function buildCandidates(report) {
  const existingNames = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyNameKey));
  const existingBoards = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyKey).filter(Boolean));
  const output = [];

  for (const result of report.results || []) {
    if (!result.company || !shouldKeepResult(result)) continue;

    for (const verified of result.verifiedCandidates || []) {
      const candidate = {
        name: result.company,
        priority: Number(result.freshStrictIndia || 0) > 0 ? 2 : 3,
        atsType: verified.atsType,
        atsSlug: verified.atsSlug,
        careersUrl: result.careersUrl || "",
        remoteIndiaConfidence: Number(result.strictIndiaEligible || 0) > 0 ? "medium" : "unverified",
        registryStatus: "candidate",
        indiaHiring: Number(result.strictIndiaEligible || 0) > 0 ? "possible" : "unverified",
        remotePolicy: "india_only_until_verified",
        discoveryEvidence: buildDiscoveryEvidence(result, verified),
      };

      if (!candidate.atsType || !candidate.atsSlug) continue;
      if (existingNames.has(companyNameKey(candidate))) continue;
      if (existingBoards.has(companyKey(candidate))) continue;
      output.push(candidate);
    }
  }

  return output;
}

function mergeCandidates(existing, discovered) {
  const merged = [];
  const seen = new Set();

  for (const candidate of [...existing, ...discovered]) {
    const key = candidateKey(candidate);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(candidate);
  }

  return merged.sort((left, right) => {
    if ((left.priority || 9) !== (right.priority || 9)) {
      return (left.priority || 9) - (right.priority || 9);
    }
    return String(left.name || "").localeCompare(String(right.name || ""));
  });
}

function main() {
  const report = readJson(INPUT_PATH, { results: [] });
  const existing = readJson(OUTPUT_PATH, []);
  const discovered = buildCandidates(report);
  const merged = mergeCandidates(Array.isArray(existing) ? existing : [], discovered);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(merged, null, 2)}\n`);

  console.log("Verified Web Radar Candidates");
  console.log(`Input: ${INPUT_PATH}`);
  console.log(`Discovered from report: ${discovered.length}`);
  console.log(`Total candidate file rows: ${merged.length}`);
  console.log(`Output: ${OUTPUT_PATH}`);
}

main();
