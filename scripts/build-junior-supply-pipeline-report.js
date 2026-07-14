const fs = require("node:fs");
const path = require("node:path");

const REPORT_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.JUNIOR_PIPELINE_REPORT_PATH ||
  path.join(REPORT_DIR, "junior-supply-pipeline-report.json");
const OUTPUT_MD =
  process.env.JUNIOR_PIPELINE_REPORT_MD_PATH ||
  path.join(REPORT_DIR, "junior-supply-pipeline-report.md");

const TARGET_FIRST = 30;
const TARGET_STRONG = 50;

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return null;
  }
}

function latestMatchingFile(pattern) {
  if (!fs.existsSync(REPORT_DIR)) return "";
  return fs
    .readdirSync(REPORT_DIR)
    .filter((file) => pattern.test(file))
    .map((file) => ({
      file,
      path: path.join(REPORT_DIR, file),
      time: fs.statSync(path.join(REPORT_DIR, file)).mtimeMs,
    }))
    .sort((a, b) => b.time - a.time)[0]?.path || "";
}

function countDecisions(report) {
  const rows = report?.results || [];
  return rows.reduce((acc, row) => {
    const decision = row.decision || row.recommendation || "unknown";
    acc[decision] = (acc[decision] || 0) + 1;
    return acc;
  }, {});
}

function buildTopManualCandidates(reports) {
  const candidates = reports
    .flatMap((report) => report?.results || [])
    .filter((row) =>
      String(row.decision || "").startsWith("manual_confirm") ||
      String(row.decision || "").includes("keep_watch_candidate"),
    )
    .map((row) => ({
      company: row.company,
      decision: row.decision,
      directJobs: row.directJobs || 0,
      strictIndiaEligible: row.strictIndiaEligible || 0,
      freshStrictIndia: row.freshStrictIndia || 0,
      zeroToFourFresh: row.lanes?.zero_to_four?.freshMatches || 0,
      salesGrowthFresh: row.lanes?.sales_growth_0_4?.freshMatches || 0,
      bestAts: row.verifiedCandidates?.[0]
        ? `${row.verifiedCandidates[0].atsType}:${row.verifiedCandidates[0].atsSlug}`
        : "",
      sample:
        row.lanes?.zero_to_four?.samples?.[0]?.title ||
        row.lanes?.sales_growth_0_4?.samples?.[0]?.title ||
        "",
    }));

  const byCompanySource = new Map();
  for (const item of candidates) {
    const key = `${String(item.company).toLowerCase()}|${item.bestAts}`;
    const existing = byCompanySource.get(key);
    const itemFresh = item.zeroToFourFresh + item.salesGrowthFresh;
    const existingFresh = existing
      ? existing.zeroToFourFresh + existing.salesGrowthFresh
      : -1;
    if (
      !existing ||
      itemFresh > existingFresh ||
      item.strictIndiaEligible > existing.strictIndiaEligible ||
      item.directJobs > existing.directJobs
    ) {
      byCompanySource.set(key, item);
    }
  }

  return [...byCompanySource.values()]
    .sort((a, b) => {
      const aFresh = a.zeroToFourFresh + a.salesGrowthFresh;
      const bFresh = b.zeroToFourFresh + b.salesGrowthFresh;
      if (bFresh !== aFresh) return bFresh - aFresh;
      if (b.strictIndiaEligible !== a.strictIndiaEligible) {
        return b.strictIndiaEligible - a.strictIndiaEligible;
      }
      return b.directJobs - a.directJobs;
    })
    .slice(0, 20);
}

function loadVerificationReports() {
  if (!fs.existsSync(REPORT_DIR)) return [];
  return fs
    .readdirSync(REPORT_DIR)
    .filter((file) => /^junior-source-.*verification.*\.json$/i.test(file))
    .map((file) => readJson(path.join(REPORT_DIR, file)))
    .filter(Boolean);
}

function buildReport() {
  const discovery = readJson(path.join(REPORT_DIR, "junior-source-discovery-leads.json"));
  const startupDiscovery = readJson(path.join(REPORT_DIR, "junior-source-discovery-startup-leads.json"));
  const gold = readJson(path.join(REPORT_DIR, "junior-gold-registry.json"));
  const dailyProof = readJson(path.join(REPORT_DIR, "daily-junior-supply-proof.json"));
  const latestCompanyAuditPath = latestMatchingFile(/^junior-company-supply.*\.json$/i);
  const latestCompanyAudit = latestCompanyAuditPath ? readJson(latestCompanyAuditPath) : null;
  const verificationReports = loadVerificationReports();
  const goldCount = gold?.summary?.gold || 0;
  const silverCount = gold?.summary?.silver || 0;
  const provenCompanies = goldCount + silverCount;

  return {
    generatedAt: new Date().toISOString(),
    productRule:
      "Discovery APIs find companies. Only direct careers/ATS proof can promote a company into trusted delivery.",
    targets: {
      firstTargetGoldSilver: TARGET_FIRST,
      strongTargetGoldSilver: TARGET_STRONG,
      currentGold: goldCount,
      currentSilver: silverCount,
      currentGoldSilver: provenCompanies,
      remainingToFirstTarget: Math.max(0, TARGET_FIRST - provenCompanies),
      remainingToStrongTarget: Math.max(0, TARGET_STRONG - provenCompanies),
    },
    discovery: {
      rawJobs: discovery?.rawJobs || 0,
      scoredJobs: discovery?.scoredJobs || 0,
      companyLeads: discovery?.topCompanyLeads?.length || 0,
      verificationQueue: discovery?.verificationQueue?.length || 0,
      channels: discovery?.channels || [],
      channelSummary: discovery?.channelSummary || {},
    },
    startupDiscovery: {
      rawJobs: startupDiscovery?.rawJobs || 0,
      scoredJobs: startupDiscovery?.scoredJobs || 0,
      companyLeads: startupDiscovery?.topCompanyLeads?.length || 0,
      verificationQueue: startupDiscovery?.verificationQueue?.length || 0,
      channels: startupDiscovery?.channels || [],
      channelSummary: startupDiscovery?.channelSummary || {},
    },
    verification: {
      reports: verificationReports.length,
      decisions: verificationReports.reduce((acc, report) => {
        for (const [decision, count] of Object.entries(countDecisions(report))) {
          acc[decision] = (acc[decision] || 0) + count;
        }
        return acc;
      }, {}),
      topManualCandidates: buildTopManualCandidates(verificationReports),
    },
    latestCompanyAudit: {
      file: latestCompanyAuditPath ? path.basename(latestCompanyAuditPath) : "",
      summary: latestCompanyAudit?.summary || {},
    },
    dailyProof: {
      trustedFreshJuniorJobs: dailyProof?.trustedFreshJuniorJobs || 0,
      engineeringJobs: dailyProof?.laneSummary?.engineering_0_4 || 0,
      salesGrowthJobs: dailyProof?.laneSummary?.sales_growth_0_4 || 0,
    },
  };
}

function writeMarkdown(report) {
  const lines = [
    "# Junior Supply Pipeline Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    report.productRule,
    "",
    "## Target",
    "",
    `- Current Gold/Silver companies: ${report.targets.currentGoldSilver} (${report.targets.currentGold} Gold, ${report.targets.currentSilver} Silver)`,
    `- First target: ${report.targets.firstTargetGoldSilver}`,
    `- Remaining to first target: ${report.targets.remainingToFirstTarget}`,
    `- Strong target: ${report.targets.strongTargetGoldSilver}+`,
    "",
    "## Discovery Funnel",
    "",
    `- API/startup discovery raw jobs: ${report.discovery.rawJobs}`,
    `- API/startup company leads: ${report.discovery.companyLeads}`,
    `- API/startup verification queue: ${report.discovery.verificationQueue}`,
    `- YC/HN startup discovery raw jobs: ${report.startupDiscovery.rawJobs}`,
    `- YC/HN startup company leads: ${report.startupDiscovery.companyLeads}`,
    "",
    "## Verification Funnel",
    "",
    `- Verification reports read: ${report.verification.reports}`,
    `- Decisions: ${JSON.stringify(report.verification.decisions)}`,
    "",
    "## Manual Candidates",
    "",
  ];

  if (!report.verification.topManualCandidates.length) {
    lines.push("_No manual-confirm candidates in current reports._", "");
  } else {
    for (const item of report.verification.topManualCandidates) {
      lines.push(
        `- ${item.company}: ${item.decision}, strict=${item.strictIndiaEligible}, fresh=${item.freshStrictIndia}, 0-4 fresh=${item.zeroToFourFresh}, ATS=${item.bestAts}`,
      );
      if (item.sample) lines.push(`  sample: ${item.sample}`);
    }
    lines.push("");
  }

  lines.push(
    "## Next Action",
    "",
    "Manually confirm official careers pages for the strongest manual candidates, then audit the direct ATS jobs. Promote only companies that prove fresh India-valid 0-4/open-level roles.",
    "",
  );

  fs.writeFileSync(OUTPUT_MD, `${lines.join("\n")}\n`);
}

function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const report = buildReport();
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  writeMarkdown(report);

  console.log("Junior supply pipeline report built");
  console.log(`Gold/Silver: ${report.targets.currentGoldSilver}/${report.targets.firstTargetGoldSilver}`);
  console.log(`Remaining to first target: ${report.targets.remainingToFirstTarget}`);
  console.log(`JSON: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main();
