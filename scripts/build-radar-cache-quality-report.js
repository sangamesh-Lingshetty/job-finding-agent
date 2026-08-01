require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const { buildRadarCacheQualitySummary } = require("../frontend/lib/radarCacheHealth");

const OUTPUT_JSON = path.join(process.cwd(), "reports", "radar-cache-quality-latest.json");
const OUTPUT_MD = path.join(process.cwd(), "reports", "radar-cache-quality-latest.md");
const PAGE_SIZE = Number(process.env.RADAR_CACHE_QUALITY_PAGE_SIZE || 1000);
const MAX_ROWS = Number(process.env.RADAR_CACHE_QUALITY_MAX_ROWS || 5000);
const FETCH_TIMEOUT_MS = Number(process.env.RADAR_CACHE_QUALITY_FETCH_TIMEOUT_MS || 15000);
const INCLUDE_DESCRIPTION = process.env.RADAR_CACHE_QUALITY_INCLUDE_DESCRIPTION === "1";
const BASE_SELECT_FIELDS = [
  "id",
  "title",
  "company",
  "location",
  "url",
  "source",
  "status",
  "role",
  "posted",
  "first_seen",
  "last_seen",
];
const SELECT_FIELDS = [
  ...BASE_SELECT_FIELDS,
  ...(INCLUDE_DESCRIPTION ? ["description"] : []),
].join(",");

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function supabaseHeaders(key) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

async function fetchJobCacheRows() {
  const { url, key } = getSupabaseConfig();
  const rows = [];

  for (let start = 0; start < MAX_ROWS; start += PAGE_SIZE) {
    const end = Math.min(start + PAGE_SIZE, MAX_ROWS) - 1;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response;
    try {
      response = await fetch(`${url}/rest/v1/job_cache?select=${SELECT_FIELDS}&order=last_seen.desc`, {
        signal: controller.signal,
        headers: {
          ...supabaseHeaders(key),
          Range: `${start}-${end}`,
        },
      });
    } finally {
      clearTimeout(timeout);
    }
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.message || `job_cache fetch failed (${response.status}).`);
    }

    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    console.log(`Fetched ${rows.length} job_cache rows`);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

function formatTop(rows = []) {
  if (!rows.length) return "_None._";
  return rows.map((row, index) => `${index + 1}. ${row.name}: ${row.count}`).join("\n");
}

function formatSamples(rows = []) {
  if (!rows.length) return "_No samples._";

  return rows
    .map((job, index) => {
      const location = job.location ? ` | ${job.location}` : "";
      const posted = job.posted ? ` | posted ${job.posted}` : "";
      const url = job.url ? `\n   - ${job.url}` : "";
      return `${index + 1}. ${job.title || "Untitled"} - ${job.company || "Unknown"}${location}${posted}${url}`;
    })
    .join("\n");
}

function buildScopeMarkdown(scope) {
  return [
    `## ${scope.name}`,
    "",
    `- Raw cached rows: ${scope.total}`,
    `- Active rows: ${scope.active}`,
    `- Fresh active rows: ${scope.fresh}`,
    `- Fresh strict India rows: ${scope.strictIndiaFresh}`,
    `- Software 0-4 qualified: ${scope.software04.qualified}`,
    `- Software 0-4 visible preview: ${scope.software04.visible}`,
    `- Senior qualified: ${scope.senior.qualified}`,
    `- Senior visible preview: ${scope.senior.visible}`,
    `- Fresh rows not useful for either target lane: ${scope.noUsefulProfileFresh}`,
    "",
    "Top noisy fresh roles:",
    "",
    formatTop(scope.noisyFreshRoles),
    "",
    "Top noisy fresh companies:",
    "",
    formatTop(scope.noisyFreshCompanies),
    "",
    "Software 0-4 samples:",
    "",
    formatSamples(scope.software04.samples),
    "",
    "Senior samples:",
    "",
    formatSamples(scope.senior.samples),
    "",
  ].join("\n");
}

function buildMarkdown(report) {
  return [
    "# Radar Cache Quality",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Brutal read:",
    "",
    "- Raw cached rows are not supply.",
    "- Strong supply means fresh, strict India, profile-passed, and visible in the selected lane.",
    "- Startup Radar must be judged by Software 0-4 and Senior visible counts, not total startup rows.",
    "",
    buildScopeMarkdown(report.productRadar),
    buildScopeMarkdown(report.startupRadar),
    "## Next Move",
    "",
    `- ${report.nextMove}`,
    "- Repair companies with fresh strict India rows but zero qualified Software 0-4/Senior jobs.",
    "- Demote or deprioritize startup companies that repeatedly add only sales/unknown/noisy rows.",
    "- Promote only startup/product companies that produce visible jobs in the target lane.",
    "",
  ].join("\n");
}

function writeReports(report) {
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, `${buildMarkdown(report)}\n`);
}

async function main() {
  const rows = await fetchJobCacheRows();
  const report = buildRadarCacheQualitySummary(rows);

  writeReports(report);

  console.log("Radar Cache Quality");
  console.table({
    product04Visible: report.productRadar.software04.visible,
    startup04Visible: report.startupRadar.software04.visible,
    productSeniorVisible: report.productRadar.senior.visible,
    startupSeniorVisible: report.startupRadar.senior.visible,
    noisyFreshProductRows: report.productRadar.noUsefulProfileFresh,
    noisyFreshStartupRows: report.startupRadar.noUsefulProfileFresh,
  });
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  buildMarkdown,
  fetchJobCacheRows,
};
