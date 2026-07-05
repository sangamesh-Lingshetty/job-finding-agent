const {
  PRODUCT_COMPANY_WATCHLIST,
} = require("../frontend/lib/sources/productCompanyRadar");
const {
  DEFAULT_SEED_FILE,
  companyNameKey,
  companyKey,
  loadAllCandidateCompanies,
  loadSeedCompanies,
} = require("./lib/companySeeds");

function main() {
  const seedFile = process.env.SEED_FILE || DEFAULT_SEED_FILE;
  const includeRepoAts = process.env.INCLUDE_REPO_ATS !== "0";
  const knownCompanies = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyKey));
  const knownNames = new Set(PRODUCT_COMPANY_WATCHLIST.map(companyNameKey));
  const seedRows = loadSeedCompanies(seedFile);
  const seeds = loadAllCandidateCompanies({ seedFile, includeRepoAts });
  const newCandidates = seeds.filter(
    (seed) => !knownCompanies.has(companyKey(seed)) && !knownNames.has(companyNameKey(seed)),
  );

  console.log("\nCompany Seeder\n");
  console.log(`Seed file: ${seedFile}`);
  console.log(`Curated seed rows: ${seedRows.length}`);
  console.log(`Repo ATS candidates included: ${includeRepoAts ? "yes" : "no"}`);
  console.log(`Total candidate rows: ${seeds.length}`);
  console.log(`Already in registry: ${seeds.length - newCandidates.length}`);
  console.log(`New candidates: ${newCandidates.length}\n`);

  for (const candidate of newCandidates) {
    console.log(
      JSON.stringify({
        name: candidate.name,
        priority: 3,
        atsType: candidate.atsType,
        atsSlug: candidate.atsSlug,
        careersUrl: candidate.careersUrl,
        remoteIndiaConfidence: "unverified",
        registryStatus: "candidate",
        indiaHiring: "unverified",
        remotePolicy: "india_only_until_verified",
        seedSource: candidate.seedSource,
        candidateSlug: candidate.candidateSlug,
      }),
    );
  }

  if (!newCandidates.length) {
    console.log("No new candidates found.");
  }
}

main();
