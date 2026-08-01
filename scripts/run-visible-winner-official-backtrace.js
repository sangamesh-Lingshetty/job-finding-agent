const path = require("node:path");

const {
  writeVisibleWinnerBacktraceLeads,
} = require("./build-visible-winner-backtrace-leads");

async function main() {
  const report = writeVisibleWinnerBacktraceLeads();
  const visibleLeadsPath = path.join(
    process.cwd(),
    report.outputLeadsPath,
  );

  process.env.ROLE_FIRST_JUNIOR_ROLE_LEADS = visibleLeadsPath;
  process.env.ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS = "0";
  process.env.ROLE_FIRST_JUNIOR_LIMIT =
    process.env.VISIBLE_WINNER_ROLE_FIRST_LIMIT || "50";
  process.env.ROLE_FIRST_JUNIOR_REPORT =
    process.env.VISIBLE_WINNER_ROLE_FIRST_REPORT ||
    path.join(process.cwd(), "reports", "visible-winner-role-first-gold-pipeline-latest.json");
  process.env.ROLE_FIRST_JUNIOR_REPORT_MD =
    process.env.VISIBLE_WINNER_ROLE_FIRST_REPORT_MD ||
    path.join(process.cwd(), "reports", "visible-winner-role-first-gold-pipeline-latest.md");
  process.env.ROLE_FIRST_OFFICIAL_BACKTRACE_JSON =
    process.env.VISIBLE_WINNER_OFFICIAL_BACKTRACE_JSON ||
    path.join(process.cwd(), "reports", "visible-winner-official-backtrace-queue-latest.json");
  process.env.ROLE_FIRST_OFFICIAL_BACKTRACE_MD =
    process.env.VISIBLE_WINNER_OFFICIAL_BACKTRACE_MD ||
    path.join(process.cwd(), "reports", "visible-winner-official-backtrace-queue-latest.md");

  const { runPipeline } = require("./build-role-first-junior-gold-pipeline");
  return runPipeline();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Visible winner official backtrace failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  main,
};
