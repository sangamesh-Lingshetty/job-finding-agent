const fs = require("node:fs");
const path = require("node:path");

const REPORT_DIR = path.join(process.cwd(), "reports");
const OUTPUT_PATH = path.join(REPORT_DIR, "startup-ats-verification-summary.json");

function loadReports() {
  if (!fs.existsSync(REPORT_DIR)) return [];

  const byCompany = new Map();

  fs
    .readdirSync(REPORT_DIR)
    .filter((file) => /^phase6-ats-startup_leads-.*\.json$/.test(file))
    .forEach((file) => {
      try {
        const filePath = path.join(REPORT_DIR, file);
        const report = JSON.parse(fs.readFileSync(filePath, "utf8"));
        const mtimeMs = fs.statSync(filePath).mtimeMs;

        for (const row of report.results || []) {
          const key = row.company?.name;
          if (!key) continue;
          const existing = byCompany.get(key);
          if (!existing || existing.mtimeMs < mtimeMs) {
            byCompany.set(key, { ...row, reportFile: file, mtimeMs });
          }
        }
      } catch (_) {
        return;
      }
    });

  return [...byCompany.values()];
}

function bestWorkingCandidate(row) {
  return (row.candidates || [])
    .filter((candidate) => candidate.works && candidate.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs)[0];
}

function summarize() {
  const rows = loadReports();
  const verifiedAts = [];
  const missingFetchers = {};
  const noSignal = [];
  const errors = [];

  for (const row of rows) {
    const best = bestWorkingCandidate(row);
    if (best) {
      verifiedAts.push({
        company: row.company.name,
        atsType: best.atsType,
        atsSlug: best.atsSlug,
        jobs: best.jobs,
        careersUrl: row.company.careersUrl,
        reportFile: row.reportFile,
      });
      continue;
    }

    if (row.error) {
      errors.push({
        company: row.company.name,
        error: row.error,
        careersUrl: row.company.careersUrl,
        reportFile: row.reportFile,
      });
      continue;
    }

    const signalTypes = [...new Set((row.signals || []).map((signal) => signal.atsType))];
    if (signalTypes.length) {
      for (const signal of signalTypes) {
        missingFetchers[signal] = missingFetchers[signal] || [];
        missingFetchers[signal].push({
          company: row.company.name,
          careersUrl: row.company.careersUrl,
          reportFile: row.reportFile,
        });
      }
    } else {
      noSignal.push({
        company: row.company.name,
        careersUrl: row.company.careersUrl,
        reportFile: row.reportFile,
      });
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    totalChecked: rows.length,
    verifiedAts: verifiedAts.sort((a, b) => b.jobs - a.jobs),
    missingFetchers,
    errors,
    noSignal,
    nextActions: {
      promoteToWatch: verifiedAts
        .filter((row) => !["BrowserStack", "Notion", "Vercel", "Sarvam AI"].includes(row.company))
        .sort((a, b) => b.jobs - a.jobs),
      buildFetcherCandidates: Object.entries(missingFetchers)
        .map(([atsType, companies]) => ({
          atsType,
          companies: companies.map((company) => company.company),
          count: companies.length,
        }))
        .sort((a, b) => b.count - a.count),
    },
  };

  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(summary, null, 2)}\n`);

  console.log("Startup ATS Verification Summary");
  console.log(`Checked: ${summary.totalChecked}`);
  console.log(`Verified ATS: ${summary.verifiedAts.length}`);
  console.log(
    `Missing fetcher signals: ${summary.nextActions.buildFetcherCandidates
      .map((item) => `${item.atsType}:${item.count}`)
      .join(", ") || "none"}`,
  );
  console.log(`Report: ${OUTPUT_PATH}`);
  console.log("\nPromote/watch candidates:");
  for (const row of summary.nextActions.promoteToWatch) {
    console.log(`- ${row.company} | ${row.atsType}:${row.atsSlug} | jobs=${row.jobs}`);
  }
}

summarize();
