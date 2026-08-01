const fs = require("node:fs");
const path = require("node:path");

const COMPANY_REGISTRY = require("../../frontend/lib/companyRegistry");

const DEFAULT_SEED_FILE = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "india-product-companies.txt",
);
const DEFAULT_STARTUP_LEADS_FILE = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "startup-leads.txt",
);

function uniqueBy(items, getKey) {
  const seen = new Set();
  const output = [];

  for (const item of items) {
    const key = getKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }

  return output;
}

function slugify(value = "") {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleizeSlug(slug = "") {
  return String(slug)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function parseSeedLine(line) {
  const clean = line.replace(/\s+#.*$/, "").trim();
  if (!clean || clean.startsWith("#")) return null;

  const [name, careersUrl = "", source = "manual"] = clean
    .split("|")
    .map((part) => part.trim());

  if (!name) return null;

  return {
    name,
    priority: 3,
    atsType: "unknown",
    atsSlug: "",
    careersUrl,
    remoteIndiaConfidence: "unverified",
    registryStatus: "candidate",
    indiaHiring: "unverified",
    remotePolicy: "india_only_until_verified",
    seedSource: source || "manual",
    candidateSlug: slugify(name),
  };
}

function loadSeedCompanies(seedFile = DEFAULT_SEED_FILE) {
  if (!fs.existsSync(seedFile)) return [];

  const text = fs.readFileSync(seedFile, "utf8");
  return text
    .split(/\r?\n/)
    .map(parseSeedLine)
    .filter(Boolean);
}

function loadStartupLeadCompanies(seedFile = DEFAULT_STARTUP_LEADS_FILE) {
  return loadSeedCompanies(seedFile).map((company) => ({
    ...company,
    seedSource: "startup-lead-radar",
    priority: 2,
  }));
}

function atsCandidatesFromBoards(atsType, slugs = []) {
  return slugs.map((slug) => ({
    name: titleizeSlug(slug),
    priority: 4,
    atsType,
    atsSlug: slug,
    careersUrl: "",
    remoteIndiaConfidence: "unverified",
    registryStatus: "candidate",
    indiaHiring: "unverified",
    remotePolicy: "india_only_until_verified",
    seedSource: "repo-company-registry",
    candidateSlug: slugify(slug),
  }));
}

function loadRepoAtsCandidates() {
  return [
    ...atsCandidatesFromBoards("greenhouse", COMPANY_REGISTRY.GREENHOUSE_BOARDS),
    ...atsCandidatesFromBoards("ashby", COMPANY_REGISTRY.ASHBY_BOARDS),
    ...atsCandidatesFromBoards("lever", COMPANY_REGISTRY.LEVER_BOARDS),
    ...atsCandidatesFromBoards("workable", COMPANY_REGISTRY.WORKABLE_BOARDS),
    ...atsCandidatesFromBoards("recruitee", COMPANY_REGISTRY.RECRUITEE_BOARDS),
    ...atsCandidatesFromBoards("smartrecruiters", COMPANY_REGISTRY.SMARTRECRUITERS_BOARDS),
    ...atsCandidatesFromBoards("workday", COMPANY_REGISTRY.WORKDAY_BOARDS),
    ...atsCandidatesFromBoards("rippling", COMPANY_REGISTRY.RIPPLING_BOARDS),
  ];
}

function companyKey(company) {
  const atsKey =
    company.atsType && company.atsType !== "unknown" && company.atsSlug
      ? `${company.atsType}:${company.atsSlug}`
      : "";
  return atsKey || slugify(company.name);
}

function companyNameKey(company) {
  return slugify(company.name);
}

function loadAllCandidateCompanies(options = {}) {
  const seedFile = options.seedFile || DEFAULT_SEED_FILE;
  const includeRepoAts = options.includeRepoAts !== false;
  const seedCompanies = loadSeedCompanies(seedFile);
  const repoCandidates = includeRepoAts ? loadRepoAtsCandidates() : [];

  return uniqueBy([...seedCompanies, ...repoCandidates], companyKey);
}

module.exports = {
  DEFAULT_SEED_FILE,
  DEFAULT_STARTUP_LEADS_FILE,
  companyKey,
  companyNameKey,
  loadAllCandidateCompanies,
  loadRepoAtsCandidates,
  loadSeedCompanies,
  loadStartupLeadCompanies,
  parseSeedLine,
  slugify,
  titleizeSlug,
};
