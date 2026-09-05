require("dotenv").config();

const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const {
  mergeSeedCandidates,
  resolvePlatformSources,
} = require("./resolve-platform-company-sources");
const {
  readJson,
  safeText,
  writeJson,
} = require("./lib/supplyMemory");

const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const REPORTS_DIR = path.join(process.cwd(), "reports");

const INPUT_JSON =
  process.env.CUTSHORT_COMPANY_BACKTRACE_INPUT_JSON ||
  path.join(DATA_DIR, "cutshort-company-source-candidates.json");
const OUTPUT_SEEDS =
  process.env.CUTSHORT_COMPANY_BACKTRACE_SEEDS_JSON ||
  path.join(DATA_DIR, "platform-official-source-candidates.json");
const OUTPUT_JSON =
  process.env.CUTSHORT_COMPANY_BACKTRACE_JSON ||
  path.join(REPORTS_DIR, "cutshort-company-backtrace-latest.json");
const OUTPUT_MD =
  process.env.CUTSHORT_COMPANY_BACKTRACE_MD ||
  path.join(REPORTS_DIR, "cutshort-company-backtrace-latest.md");
const VERIFY_JSON =
  process.env.CUTSHORT_COMPANY_VERIFY_JSON ||
  path.join(REPORTS_DIR, "cutshort-company-verification-batch-latest.json");
const VERIFY_MD =
  process.env.CUTSHORT_COMPANY_VERIFY_MD ||
  path.join(REPORTS_DIR, "cutshort-company-verification-batch-latest.md");
const DIFF_JSON =
  process.env.CUTSHORT_COMPANY_DIFF_JSON ||
  path.join(REPORTS_DIR, "cutshort-company-verification-diff-latest.json");
const DIFF_MD =
  process.env.CUTSHORT_COMPANY_DIFF_MD ||
  path.join(REPORTS_DIR, "cutshort-company-verification-diff-latest.md");

const LIMIT = Math.max(0, Number(process.env.CUTSHORT_COMPANY_BACKTRACE_LIMIT || 30));
const OFFSET = Math.max(0, Number(process.env.CUTSHORT_COMPANY_BACKTRACE_OFFSET || 0));
const MAX_RESULTS = Math.max(1, Number(process.env.CUTSHORT_COMPANY_BACKTRACE_MAX_RESULTS || 8));

function boolEnv(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

const WRITE_SEEDS = boolEnv("CUTSHORT_COMPANY_BACKTRACE_WRITE_SEEDS", true);
const RUN_VERIFY = boolEnv("CUTSHORT_COMPANY_BACKTRACE_RUN_VERIFY", true);
const WRITE_CACHE = boolEnv("CUTSHORT_COMPANY_BACKTRACE_WRITE_CACHE", true);

function buildCutshortCompanyLeads(candidates = []) {
  const seen = new Set();
  return candidates
    .map((candidate) => {
      const company = safeText(candidate.name || candidate.company, 180);
      if (!company) return null;
      const domain = safeText(candidate.domain, 220).toLowerCase();
      const key = domain || company.toLowerCase();
      if (!key || seen.has(key)) return null;
      seen.add(key);

      return {
        company,
        title: "Software Engineer",
        location: "Remote India / India Remote / India / Global remote",
        url: candidate.homepage || candidate.url || "",
        domain,
        source: "cutshort_company_signal",
        posted: "",
        notes: [
          `Cutshort candidate: ${company}`,
          domain ? `domain=${domain}` : "",
          candidate.jobs ? `cutshortJobs=${candidate.jobs}` : "",
          candidate.missionScore ? `missionScore=${candidate.missionScore}` : "",
          Array.isArray(candidate.categories) && candidate.categories.length
            ? `categories=${candidate.categories.join(", ")}`
            : "",
          Array.isArray(candidate.evidence) && candidate.evidence.length
            ? `evidence=${candidate.evidence.join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join(" | "),
        priorityScore: Number(candidate.missionScore || 0),
      };
    })
    .filter(Boolean)
    .sort((left, right) => {
      const scoreDiff = Number(right.priorityScore || 0) - Number(left.priorityScore || 0);
      if (scoreDiff !== 0) return scoreDiff;
      return left.company.localeCompare(right.company);
    });
}

function loadCutshortCompanyLeads(inputPath = INPUT_JSON) {
  const candidates = readJson(inputPath, []);
  return buildCutshortCompanyLeads(Array.isArray(candidates) ? candidates : []);
}

function runNodeScript(scriptName, env = {}) {
  const result = childProcess.spawnSync(process.execPath, [path.join(process.cwd(), "scripts", scriptName)], {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });

  return {
    attempted: true,
    exitCode: result.status ?? 0,
    stdout: safeText(result.stdout || "", 5000),
    stderr: safeText(result.stderr || "", 5000),
  };
}

function seedTargets(seedCandidates = []) {
  return [
    ...new Set(
      seedCandidates
        .map((seed) => safeText(seed.atsSlug || seed.name || seed.careersUrl, 240))
        .filter(Boolean),
    ),
  ];
}

function buildMarkdown(report = {}) {
  const s = report.summary || {};
  const lines = [
    "# Cutshort Company Official Backtrace",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Cutshort leads loaded: ${s.cutshortLeadsLoaded || 0}`,
    `- Cutshort leads searched: ${s.cutshortLeadsSearched || 0}`,
    `- Tavily queries run: ${s.queriesRun || 0}`,
    `- Official resolved rows: ${s.officialResolvedRows || 0}`,
    `- Unique official seed candidates: ${s.uniqueSeedCandidates || 0}`,
    `- Seed file rows before/after: ${s.seedFileRowsBefore || 0}/${s.seedFileRowsAfter || 0}`,
    `- Verification attempted: ${report.verification?.attempted ? "yes" : "no"}`,
    `- Verification exit code: ${report.verification?.exitCode ?? 0}`,
    `- Verification selected: ${report.verificationReport?.summary?.selected || 0}`,
    `- Verification diff jobs fetched: ${report.verificationReport?.summary?.diffJobsFetched || 0}`,
    `- Verification strong/remote/cache: ${report.verificationReport?.summary?.diffStrongMatches || 0}/${report.verificationReport?.summary?.diffRemoteStrongMatches || 0}/${report.verificationReport?.summary?.diffCacheSaved || 0}`,
    "",
    "## Official Seed Candidates",
    "",
  ];

  if (!report.seedCandidates?.length) {
    lines.push("_None. Do not add these companies to scanning until official sources are found._");
  } else {
    for (const seed of report.seedCandidates) {
      lines.push(`- [${seed.atsType}] ${seed.name} | ${seed.remoteIndiaConfidence} | ${seed.careersUrl}`);
    }
  }

  lines.push("", "## Rejected / Pending", "");
  if (!report.rejected?.length) {
    lines.push("_None._");
  } else {
    for (const row of report.rejected.slice(0, 30)) {
      lines.push(`- ${row.company} | ${row.reason}${row.sampleUrl ? ` | ${row.sampleUrl}` : ""}`);
    }
  }

  lines.push(
    "",
    "## Next Move",
    "",
    "- Keep only companies whose verification diff produces Remote India/global-India 0-4 matches.",
    "- Re-run with `CUTSHORT_COMPANY_BACKTRACE_OFFSET=30` only after this batch is measured.",
    "- Do not promote companies from Cutshort company pages directly.",
  );

  return `${lines.join("\n")}\n`;
}

async function buildBacktraceReport({
  leads = loadCutshortCompanyLeads(),
  limit = LIMIT,
  offset = OFFSET,
  maxResults = MAX_RESULTS,
  search,
  writeSeeds = WRITE_SEEDS,
  runVerify = RUN_VERIFY,
  writeCache = WRITE_CACHE,
} = {}) {
  const resolverReport = await resolvePlatformSources({ leads, limit, offset, maxResults, search });
  const seedCandidates = resolverReport.seedCandidates || [];
  const report = {
    generatedAt: new Date().toISOString(),
    activeDeliveryChanged: false,
    rule:
      "Cutshort company candidates are discovery fuel only. This command backtraces official careers/ATS, writes supported seed candidates, optionally verifies only that batch, and never sends Telegram.",
    config: {
      inputJson: path.relative(process.cwd(), INPUT_JSON),
      outputSeeds: path.relative(process.cwd(), OUTPUT_SEEDS),
      limit,
      offset,
      maxResults,
      writeSeeds,
      runVerify,
      writeCache,
    },
    summary: {
      cutshortLeadsLoaded: leads.length,
      cutshortLeadsSearched: resolverReport.summary?.platformLeadsSearched || 0,
      queriesRun: resolverReport.summary?.queriesRun || 0,
      officialResolvedRows: resolverReport.summary?.officialResolvedRows || 0,
      uniqueSeedCandidates: resolverReport.summary?.uniqueSeedCandidates || 0,
      rejectedCompanies: resolverReport.summary?.rejectedCompanies || 0,
      errors: resolverReport.summary?.errors || 0,
      seedFileRowsBefore: 0,
      seedFileRowsAfter: 0,
    },
    seedCandidates,
    resolved: resolverReport.resolved || [],
    rejected: resolverReport.rejected || [],
    errors: resolverReport.errors || [],
    verification: { attempted: false, exitCode: 0, stdout: "", stderr: "" },
    verificationReport: null,
    diffReportPath: path.relative(process.cwd(), DIFF_MD),
  };

  if (writeSeeds && seedCandidates.length) {
    const existing = readJson(OUTPUT_SEEDS, []);
    const existingRows = Array.isArray(existing) ? existing : [];
    const nonCutshortRows = existingRows.filter(
      (seed) => safeText(seed.sourcePlatform, 160) !== "cutshort_company_signal",
    );
    const merged = mergeSeedCandidates(nonCutshortRows, seedCandidates);
    writeJson(OUTPUT_SEEDS, merged);
    report.summary.seedFileRowsBefore = existingRows.length;
    report.summary.seedFileRowsAfter = merged.length;
  }

  if (runVerify && seedCandidates.length) {
    runNodeScript("build-supply-memory-ingest.js");
    report.verification = runNodeScript("run-supply-verification-batch.js", {
      SUPPLY_VERIFY_BATCH_JSON: VERIFY_JSON,
      SUPPLY_VERIFY_BATCH_MD: VERIFY_MD,
      SUPPLY_VERIFY_BATCH_DIFF_JSON: DIFF_JSON,
      SUPPLY_VERIFY_BATCH_DIFF_MD: DIFF_MD,
      SUPPLY_VERIFY_BATCH_SCOPE: "queue",
      SUPPLY_VERIFY_BATCH_SOURCES: "platform_company_source_resolver,platform-official-source-candidates.json",
      SUPPLY_VERIFY_BATCH_TARGETS: seedTargets(seedCandidates).join(","),
      SUPPLY_VERIFY_BATCH_LIMIT: String(seedCandidates.length),
      SUPPLY_VERIFY_BATCH_EXISTING_MODE: "missing_first",
      SUPPLY_VERIFY_BATCH_CRAWL: "1",
      SUPPLY_VERIFY_BATCH_WRITE_CACHE: writeCache ? "1" : "0",
    });
    report.verificationReport = readJson(VERIFY_JSON, null);
  }

  return report;
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  if (!process.env.TAVILY_API_KEY) {
    const report = {
      generatedAt: new Date().toISOString(),
      activeDeliveryChanged: false,
      rule: "Skipped: TAVILY_API_KEY is required for Cutshort company official backtrace.",
      config: { inputJson: path.relative(process.cwd(), INPUT_JSON), limit: LIMIT, offset: OFFSET, maxResults: MAX_RESULTS },
      summary: {
        cutshortLeadsLoaded: loadCutshortCompanyLeads().length,
        cutshortLeadsSearched: 0,
        queriesRun: 0,
        officialResolvedRows: 0,
        uniqueSeedCandidates: 0,
        rejectedCompanies: 0,
        errors: 1,
      },
      seedCandidates: [],
      resolved: [],
      rejected: [],
      errors: [{ error: "missing_tavily_api_key" }],
      verification: { attempted: false, exitCode: 0, stdout: "", stderr: "" },
      verificationReport: null,
    };
    writeJson(OUTPUT_JSON, report);
    fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
    console.log("Cutshort company backtrace skipped: missing TAVILY_API_KEY");
    console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
    return;
  }

  const report = await buildBacktraceReport();
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Cutshort company official backtrace ok.");
  console.log(`Cutshort leads searched: ${report.summary.cutshortLeadsSearched}`);
  console.log(`Official seeds: ${report.summary.uniqueSeedCandidates}`);
  console.log(`Verification selected: ${report.verificationReport?.summary?.selected || 0}`);
  console.log(`Diff strong/remote/cache: ${report.verificationReport?.summary?.diffStrongMatches || 0}/${report.verificationReport?.summary?.diffRemoteStrongMatches || 0}/${report.verificationReport?.summary?.diffCacheSaved || 0}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  buildBacktraceReport,
  buildCutshortCompanyLeads,
  buildMarkdown,
  loadCutshortCompanyLeads,
  seedTargets,
};
