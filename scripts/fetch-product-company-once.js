require("dotenv").config();

const fs = require("node:fs");
const { fetchCompanyJobs } = require("../frontend/lib/sources/productCompanyRadar");

async function main() {
  const company = JSON.parse(process.env.PRODUCT_COMPANY_JSON || "{}");
  const outputPath = process.env.PRODUCT_COMPANY_OUTPUT_JSON || "";
  if (!company?.name || !company?.atsType) {
    throw new Error("PRODUCT_COMPANY_JSON must include a company name and atsType.");
  }

  const jobs = await fetchCompanyJobs(company);
  const payload = { jobs: Array.isArray(jobs) ? jobs : [] };
  if (outputPath) {
    fs.writeFileSync(outputPath, `${JSON.stringify(payload)}\n`);
    process.stdout.write(`${JSON.stringify({ ok: true, count: payload.jobs.length })}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  }
}

main().catch((error) => {
  const outputPath = process.env.PRODUCT_COMPANY_OUTPUT_JSON || "";
  const payload = { error: error?.message || String(error), jobs: [] };
  if (outputPath) fs.writeFileSync(outputPath, `${JSON.stringify(payload)}\n`);
  process.stdout.write(`${JSON.stringify(payload)}\n`);
  process.exit(1);
});
