const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");

const SHORTLIST_PATH = path.join(process.cwd(), "reports", "product-jobs-shortlist-latest.json");
const SCOUT_PATH = path.join(process.cwd(), "reports", "radar-scout", "latest.json");
const WEB_LEADS_PATH = path.join(process.cwd(), "reports", "verified-web-promotion-leads.json");
const OUTPUT_JSON = path.join(process.cwd(), "reports", "radar-source-priority-latest.json");
const OUTPUT_MD = path.join(process.cwd(), "reports", "radar-source-priority-latest.md");

const COMPANY_SOURCE_FIRST_POLICY = {
  promise:
    "Fresh India engineering jobs, remote first, from direct company ATS/career pages plus verified startup platforms after strict gates.",
  primaryGoal:
    "Increase high-quality daily supply without turning NextOffer into a scraped job board.",
  liveDisplayRule:
    "A job can show only as Direct ATS/company source or as a clearly labeled Verified Source after freshness, India, role, experience, location, and company-name hygiene gates.",
  promotionRule:
    "Promote a company into ProductCompanyRadar only after official ATS/company proof produces fresh India-valid engineering jobs for the target profile.",
  blockedRule:
    "Do not fight login walls, bot protection, or broad boards for live display. Use those sources only for report-only market signals or official URL extraction.",
};

const SOURCE_EXPANSION_LANES = [
  {
    priority: 1,
    lane: "official_company_ats",
    sources: [
      "Greenhouse",
      "Lever",
      "Ashby",
      "Workday",
      "Oracle Cloud",
      "SmartRecruiters",
      "Recruitee",
      "Workable",
      "Personio",
      "Keka",
      "Kula",
      "Rippling",
      "Freshteam",
      "official JSON-LD career pages",
    ],
    liveLabel: "Direct ATS",
    action:
      "Run radar:scout / verify-company-ats and promote only pass candidates with fresh India-valid roles.",
    guardrail: "No raw company is approved just because it has an ATS. It must pass the job gate.",
  },
  {
    priority: 2,
    lane: "role_lead_to_official_backtrace",
    sources: ["Arc.dev", "YC Jobs", "Work at a Startup", "Wellfound", "Cutshort"],
    liveLabel: "Discovery until verified; Verified Source only after source gates",
    action:
      "Find current strong India/remote roles first, then backtrace each winner to official careers/ATS before registry promotion.",
    guardrail:
      "These sources grow the pipeline, but they do not become fake Direct ATS rows.",
  },
  {
    priority: 3,
    lane: "senior_remote_india_specialist",
    sources: ["Crossover", "Remote Rocketship"],
    liveLabel: "Senior Verified Source candidate",
    action:
      "Measure separately for 4+ / senior profiles; do not use this lane to pad 0-4 delivery.",
    guardrail: "Senior supply must never leak into 0-4 Telegram delivery.",
  },
  {
    priority: 4,
    lane: "report_only_high_noise",
    sources: ["Naukri Apify", "LinkedIn Easy Apply", "Instahyre"],
    liveLabel: "None",
    action:
      "Use only for market intelligence and official URL extraction unless a public, stable, low-risk path proves strong source quality.",
    guardrail:
      "No login-only scraping, no bot-protection workarounds, and no raw public display.",
  },
];

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function countBy(items, getter) {
  return items.reduce((acc, item) => {
    const key = getter(item) || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function percent(value, total) {
  if (!total) return 0;
  return Math.round((Number(value || 0) / Number(total)) * 1000) / 10;
}

function sampleTitles(row) {
  return (row.samplePreviewActiveStrictIndiaJobs || []).slice(0, 3).map((job) => ({
    title: job.title,
    reason: job.rejectionReason || "unknown",
    location: job.location,
    posted: job.posted || "",
    url: job.url,
  }));
}

function getStats(row) {
  return row.stats || row;
}

function buildRegistrySummary() {
  const approvedActiveWithAts = PRODUCT_COMPANY_WATCHLIST.filter(
    (company) =>
      isApprovedRegistryCompany(company) && company.atsType && company.atsType !== "unknown",
  );

  return {
    totalRegistryEntries: PRODUCT_COMPANY_WATCHLIST.length,
    approvedActiveWithAts: approvedActiveWithAts.length,
    byStatus: countBy(PRODUCT_COMPANY_WATCHLIST, (company) => company.registryStatus),
    byAtsType: countBy(PRODUCT_COMPANY_WATCHLIST, (company) => company.atsType),
  };
}

function buildShortlistFunnel(shortlist) {
  const summary = shortlist.summary || {};
  const direct = shortlist.directOnlyShortlist || {};
  const breakdown = direct.breakdown || {};
  const directVisible =
    (direct.applyToday || []).length + (direct.goodBackup || []).length + (direct.exploreOlder || []).length;

  return {
    productCompaniesChecked: summary.productCompaniesChecked || 0,
    directProductJobs: summary.directProductJobs || 0,
    strictIndiaDirectJobs: summary.strictIndiaDirectJobs || 0,
    directPreviewQualified: summary.directPreviewQualified || 0,
    directVisibleJobs: directVisible,
    verifiedWebBackupJobs: summary.verifiedWebJobs || 0,
    totalVisibleJobs: summary.visibleJobs || 0,
    dropReasons: {
      stale: breakdown.stale || breakdown.freshness || 0,
      role: breakdown.role || 0,
      location: breakdown.location || 0,
      seniorLevel: breakdown.level || 0,
      lowScore: breakdown.lowScore || 0,
      blocked: breakdown.blocked || 0,
    },
    conversion: {
      strictIndiaFromDirectPct: percent(summary.strictIndiaDirectJobs, summary.directProductJobs),
      previewQualifiedFromDirectPct: percent(summary.directPreviewQualified, summary.directProductJobs),
      previewQualifiedFromStrictIndiaPct: percent(
        summary.directPreviewQualified,
        summary.strictIndiaDirectJobs,
      ),
      visibleFromDirectPct: percent(directVisible, summary.directProductJobs),
    },
  };
}

function buildApprovedCompanyPriorities(scout, shortlist) {
  const approvedResults = scout.approvedResults || [];
  const companyStats = shortlist.companyStats || [];
  const sourceRows = approvedResults.length > 0 ? approvedResults : companyStats;

  const rows = sourceRows.map((row) => {
    const stats = getStats(row);
    return {
      company: row.company,
      atsType: row.atsType,
      atsSlug: row.atsSlug,
      registryStatus: row.registryStatus,
      decision: row.decision,
      directJobs: stats.directJobs || 0,
      radarJobs: stats.radarJobs || 0,
      strictIndiaJobs: stats.strictIndia || stats.strictIndiaJobs || 0,
      previewActiveJobs: stats.previewActiveStrictIndia || stats.previewActiveJobs || 0,
      previewQualifiedJobs: stats.previewQualified || stats.qualifiedJobs || 0,
      sampleRejectedJobs: sampleTitles(row),
    };
  });

  const provenProducers = rows
    .filter((row) => row.previewQualifiedJobs > 0)
    .sort((left, right) => right.previewQualifiedJobs - left.previewQualifiedJobs);

  const profileRepair = rows
    .filter((row) => row.previewActiveJobs > 0 && row.previewQualifiedJobs === 0)
    .sort((left, right) => right.previewActiveJobs - left.previewActiveJobs)
    .slice(0, 20);

  const staleWatch = rows
    .filter((row) => row.strictIndiaJobs > 0 && row.previewActiveJobs === 0)
    .sort((left, right) => right.strictIndiaJobs - left.strictIndiaJobs)
    .slice(0, 20);

  return {
    provenProducers,
    profileRepair,
    staleWatch,
  };
}

function buildCandidateBacklog(scout) {
  const failed = scout.failed || [];
  const sorted = [...failed].sort((left, right) => {
    const leftStats = getStats(left);
    const rightStats = getStats(right);
    return (
      (rightStats.previewActiveStrictIndia || 0) - (leftStats.previewActiveStrictIndia || 0) ||
      (rightStats.strictIndia || 0) - (leftStats.strictIndia || 0) ||
      (rightStats.directJobs || 0) - (leftStats.directJobs || 0)
    );
  });

  return {
    totalFailed: failed.length,
    failedByDecision: countBy(failed, (row) => row.decision),
    noProfileMatch: sorted
      .filter((row) => row.decision === "fail_no_0_4_profile_match")
      .slice(0, 10)
      .map((row) => ({
        company: row.company,
        atsType: row.atsType,
        atsSlug: row.atsSlug,
        stats: row.stats,
        sampleRejectedJobs: sampleTitles(row),
      })),
    staleOrOutsideWindow: sorted
      .filter((row) => row.decision === "fail_stale_or_outside_preview_window")
      .slice(0, 10)
      .map((row) => ({
        company: row.company,
        atsType: row.atsType,
        atsSlug: row.atsSlug,
        stats: row.stats,
      })),
    deadOrEmptyAts: sorted
      .filter((row) => row.decision === "fail_empty_or_dead_ats")
      .slice(0, 10)
      .map((row) => ({
        company: row.company,
        atsType: row.atsType,
        atsSlug: row.atsSlug,
        careersUrl: row.careersUrl,
        error: row.error || "",
      })),
  };
}

function buildVerifiedWebTargets(webLeads) {
  return (webLeads.topCompanyLeads || [])
    .filter((lead) => lead.recommendedAction === "verify_direct_ats_now")
    .sort((left, right) => {
      return (
        (right.juniorJobs || 0) - (left.juniorJobs || 0) ||
        (right.freshJobs || 0) - (left.freshJobs || 0) ||
        (right.score || 0) - (left.score || 0)
      );
    })
    .slice(0, 15)
    .map((lead) => ({
      company: lead.company,
      score: lead.score || 0,
      freshJobs: lead.freshJobs || 0,
      juniorJobs: lead.juniorJobs || 0,
      totalJobs: lead.totalJobs || 0,
      sources: lead.sources || [],
      sampleTitles: (lead.sampleJobs || []).slice(0, 3).map((job) => ({
        title: job.title,
        location: job.location,
        posted: job.posted,
        url: job.url,
      })),
      action: "find official careers/ATS proof, then feed into radar:scout before promotion",
    }));
}

function buildReport() {
  const shortlist = readJson(SHORTLIST_PATH, {});
  const scout = readJson(SCOUT_PATH, {});
  const webLeads = readJson(WEB_LEADS_PATH, {});

  const funnel = buildShortlistFunnel(shortlist);
  const approved = buildApprovedCompanyPriorities(scout, shortlist);
  const candidateBacklog = buildCandidateBacklog(scout);
  const verifiedWebTargets = buildVerifiedWebTargets(webLeads);

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Daily source-growth priority report for the 0-4 India Software Engineer lane. It explains supply loss and ranks repair/verification work before ProductCompanyRadar promotion.",
    companySourceFirstPolicy: COMPANY_SOURCE_FIRST_POLICY,
    sourceExpansionLanes: SOURCE_EXPANSION_LANES,
    registry: buildRegistrySummary(),
    funnel,
    approvedCompanyPriorities: approved,
    candidateBacklog,
    verifiedWebTargets,
    nextMoves: [
      "Keep direct ATS/company careers as the primary supply chain and verified startup platforms as honest labeled source support.",
      "Process official ATS families first: Greenhouse, Lever, Ashby, Keka, Kula, Rippling, Workday, Oracle, SmartRecruiters, Recruitee, Workable, Personio, Freshteam, and official JSON-LD pages.",
      "Use Arc.dev, YC Jobs, Work at a Startup, Wellfound, and Cutshort as role-first discovery/backtrace lanes, not raw job-board display.",
      "Keep Naukri, LinkedIn, and Instahyre report-only unless they provide clean official company URLs and pass the same gate.",
      "Promote only companies that produce fresh India-valid engineering jobs from an official source; track directPreviewQualified and remote-first visible jobs, not raw scraped volume.",
    ],
  };
}

function listRows(lines, rows, formatter, emptyText) {
  if (!rows.length) {
    lines.push(emptyText, "");
    return;
  }
  rows.forEach((row, index) => lines.push(`${index + 1}. ${formatter(row)}`));
  lines.push("");
}

function buildMarkdown(report) {
  const funnel = report.funnel;
  const lines = [
    "# Radar Source Priority",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Registry Reality",
    "",
    `- Total registry entries: ${report.registry.totalRegistryEntries}`,
    `- Approved active ATS companies measured by shortlist/scout: ${report.registry.approvedActiveWithAts}`,
    "",
    "## Why 1242 Becomes The Visible List",
    "",
    `- Direct jobs fetched: ${funnel.directProductJobs}`,
    `- Strict India direct jobs: ${funnel.strictIndiaDirectJobs} (${funnel.conversion.strictIndiaFromDirectPct}%)`,
    `- Direct preview-qualified jobs: ${funnel.directPreviewQualified} (${funnel.conversion.previewQualifiedFromDirectPct}% of direct, ${funnel.conversion.previewQualifiedFromStrictIndiaPct}% of strict India)`,
    `- Direct visible jobs: ${funnel.directVisibleJobs}`,
    `- Verified source jobs fetched: ${funnel.verifiedWebBackupJobs}`,
    `- Total visible shortlist jobs: ${funnel.totalVisibleJobs}`,
    "",
    "## Main Drop Reasons",
    "",
    `- Stale/outside preview window: ${funnel.dropReasons.stale}`,
    `- Wrong role: ${funnel.dropReasons.role}`,
    `- Location rejected: ${funnel.dropReasons.location}`,
    `- Senior/level rejected: ${funnel.dropReasons.seniorLevel}`,
    `- Low score: ${funnel.dropReasons.lowScore}`,
    `- Blocked/safety: ${funnel.dropReasons.blocked}`,
    "",
    "## Proven Direct Producers",
    "",
  ];

  listRows(
    lines,
    report.approvedCompanyPriorities.provenProducers.slice(0, 10),
    (row) =>
      `${row.company}: qualified=${row.previewQualifiedJobs}, previewActive=${row.previewActiveJobs}, strictIndia=${row.strictIndiaJobs}`,
    "_No approved producers found in the latest report._",
  );

  lines.push("## Approved Companies To Diagnose", "");
  listRows(
    lines,
    report.approvedCompanyPriorities.profileRepair.slice(0, 12),
    (row) => {
      const samples = row.sampleRejectedJobs
        .map((job) => `${job.title} [${job.reason}]`)
        .join("; ");
      return `${row.company}: previewActive=${row.previewActiveJobs}, strictIndia=${row.strictIndiaJobs}, sample=${samples || "no sample"}`;
    },
    "_No profile-repair companies found._",
  );

  lines.push("## Stale Watchlist", "");
  listRows(
    lines,
    report.approvedCompanyPriorities.staleWatch.slice(0, 10),
    (row) => `${row.company}: strictIndia=${row.strictIndiaJobs}, previewActive=0`,
    "_No stale-watch companies found._",
  );

  lines.push("## Candidate Repair Backlog", "");
  lines.push(`- Failed candidates: ${report.candidateBacklog.totalFailed}`);
  for (const [decision, count] of Object.entries(report.candidateBacklog.failedByDecision)) {
    lines.push(`- ${decision}: ${count}`);
  }
  lines.push("");

  lines.push("## Verified Web Leads To Convert Into Direct ATS Proof", "");
  listRows(
    lines,
    report.verifiedWebTargets.slice(0, 10),
    (lead) =>
      `${lead.company}: junior=${lead.juniorJobs}, fresh=${lead.freshJobs}, score=${lead.score}, source=${lead.sources.join(", ")}`,
    "_No verified web leads are waiting for direct ATS verification._",
  );

  lines.push("## Company-Source-First Policy", "");
  lines.push(`- Promise: ${report.companySourceFirstPolicy.promise}`);
  lines.push(`- Goal: ${report.companySourceFirstPolicy.primaryGoal}`);
  lines.push(`- Live display rule: ${report.companySourceFirstPolicy.liveDisplayRule}`);
  lines.push(`- Promotion rule: ${report.companySourceFirstPolicy.promotionRule}`);
  lines.push(`- Blocked rule: ${report.companySourceFirstPolicy.blockedRule}`);
  lines.push("");

  lines.push("## Source Expansion Lanes", "");
  lines.push("| Priority | Lane | Sources | Live label | Action | Guardrail |");
  lines.push("| ---: | --- | --- | --- | --- | --- |");
  for (const lane of report.sourceExpansionLanes) {
    lines.push(
      `| ${lane.priority} | ${lane.lane} | ${lane.sources.join(", ")} | ${lane.liveLabel} | ${lane.action} | ${lane.guardrail} |`,
    );
  }
  lines.push("");

  lines.push("## Operating Rule", "");
  for (const move of report.nextMoves) lines.push(`- ${move}`);
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log("Radar Source Priority");
  console.table({
    registryEntries: report.registry.totalRegistryEntries,
    approvedActive: report.registry.approvedActiveWithAts,
    directJobs: report.funnel.directProductJobs,
    strictIndia: report.funnel.strictIndiaDirectJobs,
    directPreviewQualified: report.funnel.directPreviewQualified,
    totalVisible: report.funnel.totalVisibleJobs,
    webTargets: report.verifiedWebTargets.length,
  });
  console.log(`Report: ${OUTPUT_JSON}`);
  console.log(`Markdown: ${OUTPUT_MD}`);
}

main();
