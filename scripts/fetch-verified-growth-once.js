require("dotenv").config();

const fs = require("node:fs");
const { fetchVerifiedIndiaGrowthJobs } = require("../frontend/lib/jobSources");

function readTargetUser() {
  try {
    const parsed = JSON.parse(process.env.VERIFIED_GROWTH_TARGET_USER || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

function writePayload(payload) {
  const outputPath = process.env.CHILD_OUTPUT_JSON || "";
  const text = `${JSON.stringify(payload)}\n`;

  if (outputPath) {
    fs.writeFileSync(outputPath, text);
    process.stdout.write(`${JSON.stringify({ ok: true, count: payload.jobs?.length || 0 })}\n`);
    return;
  }

  process.stdout.write(text);
}

async function main() {
  const user = readTargetUser();
  const jobs = await fetchVerifiedIndiaGrowthJobs([user]);
  writePayload({ jobs: Array.isArray(jobs) ? jobs : [] });
}

main().catch((error) => {
  writePayload({ error: error?.message || String(error), jobs: [] });
  process.exit(1);
});
