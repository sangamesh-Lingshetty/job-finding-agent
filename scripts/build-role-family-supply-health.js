const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const ROLE_RELEASE_JSON =
  process.env.ROLE_FAMILY_RELEASE_JSON ||
  path.join(REPORTS_DIR, "role-release-readiness-latest.json");
const DAILY_QUALITY_JSON =
  process.env.ROLE_FAMILY_DAILY_JSON ||
  path.join(REPORTS_DIR, "daily-quality-gate-latest.json");
const PRODUCTION_SCOREBOARD_JSON =
  process.env.ROLE_FAMILY_PRODUCTION_JSON ||
  path.join(REPORTS_DIR, "role-first-production-scoreboard-latest.json");
const FRESH_RESOLVER_JSON =
  process.env.ROLE_FAMILY_RESOLVER_JSON ||
  path.join(REPORTS_DIR, "fresh-direct-ats-resolver-latest.json");
const OUTPUT_JSON =
  process.env.ROLE_FAMILY_SUPPLY_JSON ||
  path.join(REPORTS_DIR, "role-family-supply-health-latest.json");
const OUTPUT_MD =
  process.env.ROLE_FAMILY_SUPPLY_MD ||
  path.join(REPORTS_DIR, "role-family-supply-health-latest.md");

const CORE_ROLES = [
  "Software Engineer",
  "Backend Engineer",
  "Full Stack Engineer",
  "Frontend Engineer",
  "DevOps / SRE",
  "AI / ML Engineer",
  "Data Engineer",
  "QA / SDET",
  "Mobile Developer",
  "Security Engineer",
];

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeText(value = "", maxLength = 220) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function sourceCount(sourceKinds = {}, key) {
  return number(sourceKinds[key]);
}

function modeCount(modes = {}, key) {
  return number(modes[key]);
}

function getRoleRows(roleRelease = {}) {
  const byRole = new Map(asArray(roleRelease.roles).map((row) => [row.role, row]));
  return CORE_ROLES.map((role) => byRole.get(role)).filter(Boolean);
}

function buildRoleLane(row = {}) {
  const junior = row.junior || {};
  const senior = row.senior || {};
  const juniorDirect = sourceCount(junior.dailyTelegramSourceKinds, "Direct ATS");
  const juniorVerified = sourceCount(junior.dailyTelegramSourceKinds, "Verified Source");
  const juniorRemote = modeCount(junior.dailyTelegramWorkModes, "remote");
  const juniorHybrid = modeCount(junior.dailyTelegramWorkModes, "hybrid");
  const juniorOnsite = modeCount(junior.dailyTelegramWorkModes, "onsite");
  const juniorFresh7 = number(junior.previewFreshness?.fresh7);
  const juniorDaily = number(junior.dailyTelegramVisible);
  const juniorPreview = number(junior.previewVisible);
  const seniorDaily = number(senior.dailyTelegramVisible);
  const seniorPreview = number(senior.previewVisible);

  const blockers = [];
  if (juniorDaily < 5) blockers.push("below_5_daily_floor");
  if (juniorRemote < 3) blockers.push("remote_supply_thin");
  if (juniorDirect < 3) blockers.push("direct_ats_thin");
  if (juniorFresh7 < 5) blockers.push("fresh_7d_thin");

  let decision = "keep_public_measure_daily";
  if (juniorDaily >= 5 && juniorRemote >= 3 && juniorDirect >= 3) {
    decision = "healthy_for_public_preview";
  } else if (juniorDaily >= 5) {
    decision = "usable_but_supply_work_needed";
  } else if (seniorDaily >= 5) {
    decision = "senior_ok_junior_thin";
  } else {
    decision = "do_not_expand_public_claim";
  }

  return {
    role: row.role,
    decision,
    blockers,
    junior: {
      preview: juniorPreview,
      daily: juniorDaily,
      firstRun: number(junior.firstRunTelegramVisible),
      remote: juniorRemote,
      hybrid: juniorHybrid,
      onsite: juniorOnsite,
      direct: juniorDirect,
      verified: juniorVerified,
      fresh7: juniorFresh7,
      older8to14: number(junior.previewFreshness?.older8to14),
      sample: junior.previewSamples?.[0] || null,
    },
    senior: {
      preview: seniorPreview,
      daily: seniorDaily,
      remote: modeCount(senior.dailyTelegramWorkModes, "remote"),
      hybrid: modeCount(senior.dailyTelegramWorkModes, "hybrid"),
      onsite: modeCount(senior.dailyTelegramWorkModes, "onsite"),
      direct: sourceCount(senior.dailyTelegramSourceKinds, "Direct ATS"),
      verified: sourceCount(senior.dailyTelegramSourceKinds, "Verified Source"),
      fresh7: number(senior.previewFreshness?.fresh7),
    },
  };
}

function getVisibleVerifiedTargets(production = {}) {
  return asArray(production.verifiedSource?.visibleBacktraceTargets)
    .filter((target) => target.company)
    .slice(0, 12)
    .map((target) => ({
      company: safeText(target.company, 120),
      title: safeText(target.title, 180),
      workMode: safeText(target.workMode, 40),
      nextAction: safeText(target.nextAction, 120),
      alreadyQueued: Boolean(target.inOfficialBacktraceQueue),
    }));
}

function getResolverTargets(resolver = {}) {
  const verifyNow =
    resolver.summary?.verifyNowCompanies ||
    resolver.verifyNowCompanies ||
    resolver.companyLeads?.verifyNow ||
    [];

  return asArray(verifyNow)
    .slice(0, 10)
    .map((row) => ({
      company: safeText(row.company || row.name, 120),
      title: safeText(row.title || row.sampleTitle, 180),
      reason: safeText(row.reason || row.nextAction || "verify_official_ats", 160),
    }))
    .filter((row) => row.company || row.title);
}

function getTopSuppliers(dailyQuality = {}) {
  return asArray(dailyQuality.companyStats)
    .filter((company) => number(company.profilePassed) > 0)
    .slice(0, 12)
    .map((company) => ({
      company: safeText(company.company, 120),
      atsType: safeText(company.atsType, 40),
      directJobs: number(company.directJobs),
      indiaFreshnessPassed: number(company.indiaFreshnessPassed),
      profilePassed: number(company.profilePassed),
    }));
}

function buildReport() {
  const roleRelease = readJson(ROLE_RELEASE_JSON);
  const dailyQuality = readJson(DAILY_QUALITY_JSON);
  const production = readJson(PRODUCTION_SCOREBOARD_JSON);
  const resolver = readJson(FRESH_RESOLVER_JSON);
  const roles = getRoleRows(roleRelease).map(buildRoleLane);
  const remoteThinRoles = roles.filter((role) => role.decision !== "healthy_for_public_preview");
  const directTarget = dailyQuality.finalPreview?.directAtsTarget || {};
  const delivery = dailyQuality.finalPreview?.dailyDelivery || {};

  return {
    generatedAt: new Date().toISOString(),
    inputs: {
      roleRelease: ROLE_RELEASE_JSON,
      dailyQuality: DAILY_QUALITY_JSON,
      productionScoreboard: PRODUCTION_SCOREBOARD_JSON,
      freshResolver: FRESH_RESOLVER_JSON,
    },
    summary: {
      approvedFetchableCompanies: number(dailyQuality.registry?.approvedFetchableCompanies),
      directJobsScanned: number(dailyQuality.gates?.scanned),
      indiaFreshnessPassed: number(dailyQuality.gates?.indiaFreshnessPassed),
      zeroToFourPassed: number(dailyQuality.gates?.zeroToFourPassed),
      previewJobs: number(dailyQuality.finalPreview?.count),
      deliveryJobs: number(delivery.count),
      deliveryRemote: modeCount(delivery.workModeCounts, "remote"),
      directAtsTargetJobs: number(directTarget.count),
      directAtsRemote: modeCount(directTarget.workModeCounts, "remote"),
      directAtsHybrid: modeCount(directTarget.workModeCounts, "hybrid"),
      directAtsOnsite: modeCount(directTarget.workModeCounts, "onsite"),
      directAtsNewArrivals: number(directTarget.newArrivalCount),
      strongRemoteDirectFamilies: roles.length - remoteThinRoles.length,
      remoteSupplyWorkRoleFamilies: remoteThinRoles.length,
    },
    roles,
    remoteSupplyWorkRoles: remoteThinRoles.map((role) => ({
      role: role.role,
      decision: role.decision,
      blockers: role.blockers,
      juniorDaily: role.junior.daily,
      juniorRemote: role.junior.remote,
      juniorDirect: role.junior.direct,
      juniorFresh7: role.junior.fresh7,
    })),
    topDirectSuppliers: getTopSuppliers(dailyQuality),
    visibleVerifiedBacktraceTargets: getVisibleVerifiedTargets(production),
    resolverVerifyTargets: getResolverTargets(resolver),
    nextMove:
      "Run supply only against role families with thin remote-first depth. Use verified-platform winners as leads, backtrace to official ATS/careers, and promote only sources that produce India-valid fresh jobs. Do not add raw job-board rows to delivery.",
  };
}

function formatModes(lane = {}) {
  return `R${lane.remote || 0}/H${lane.hybrid || 0}/O${lane.onsite || 0}`;
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Role Family Supply Health",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Brutal Status",
    "",
    `- Approved fetchable companies: ${report.summary.approvedFetchableCompanies}`,
    `- Direct jobs scanned: ${report.summary.directJobsScanned}`,
    `- India + fresh passed: ${report.summary.indiaFreshnessPassed}`,
    `- 0-4 profile passed: ${report.summary.zeroToFourPassed}`,
    `- Preview jobs: ${report.summary.previewJobs}`,
    `- Daily delivery jobs: ${report.summary.deliveryJobs}`,
    `- Daily delivery remote jobs: ${report.summary.deliveryRemote}`,
    `- Direct ATS target jobs: ${report.summary.directAtsTargetJobs}`,
    `- Direct ATS work modes: R${report.summary.directAtsRemote}/H${report.summary.directAtsHybrid}/O${report.summary.directAtsOnsite}`,
    `- Direct ATS new arrivals: ${report.summary.directAtsNewArrivals}`,
    `- Strong remote/direct role families: ${report.summary.strongRemoteDirectFamilies}`,
    `- Role families needing remote supply work: ${report.summary.remoteSupplyWorkRoleFamilies}`,
    "",
    "## Role Family Table",
    "",
    "| Role | Decision | 0-4 Daily | 0-4 Modes | 0-4 Sources | 0-4 7d | Senior Daily | Senior Modes |",
    "| --- | --- | ---: | --- | --- | ---: | ---: | --- |",
  ];

  for (const role of report.roles) {
    lines.push(
      `| ${role.role} | ${role.decision} | ${role.junior.daily} | ${formatModes(role.junior)} | ATS ${role.junior.direct}, Verified ${role.junior.verified} | ${role.junior.fresh7} | ${role.senior.daily} | ${formatModes(role.senior)} |`,
    );
  }

  lines.push("", "## Remote Supply Lanes To Improve First", "");
  if (!report.remoteSupplyWorkRoles.length) {
    lines.push("- No core role family needs remote-first supply work from the latest role-release report.");
  } else {
    for (const role of report.remoteSupplyWorkRoles) {
      lines.push(
        `- ${role.role}: ${role.decision}; blockers=${role.blockers.join(", ") || "none"}; daily=${role.juniorDaily}, remote=${role.juniorRemote}, direct=${role.juniorDirect}, fresh7=${role.juniorFresh7}`,
      );
    }
  }

  lines.push("", "## Top Direct Suppliers", "");
  for (const supplier of report.topDirectSuppliers.slice(0, 10)) {
    lines.push(
      `- ${supplier.company} (${supplier.atsType}) - profile=${supplier.profilePassed}, india+fresh=${supplier.indiaFreshnessPassed}, direct=${supplier.directJobs}`,
    );
  }

  lines.push("", "## Verified Winners To Backtrace", "");
  const targets = report.visibleVerifiedBacktraceTargets.length
    ? report.visibleVerifiedBacktraceTargets
    : report.resolverVerifyTargets;
  if (!targets.length) {
    lines.push("- No verified winner backtrace target in the latest reports.");
  } else {
    for (const target of targets.slice(0, 10)) {
      lines.push(
        `- ${target.company || "unknown"} - ${target.title || "title_unknown"} - ${target.nextAction || target.reason || "verify_official_ats"}`,
      );
    }
  }

  lines.push("", "## Next Move", "", report.nextMove, "");
  return `${lines.join("\n")}\n`;
}

function writeReport(report) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
}

function main() {
  const report = buildReport();
  writeReport(report);
  console.log("Role Family Supply Health");
  console.log(`Preview jobs: ${report.summary.previewJobs}`);
  console.log(`Direct ATS target jobs: ${report.summary.directAtsTargetJobs}`);
  console.log(`Role families needing remote supply work: ${report.summary.remoteSupplyWorkRoleFamilies}`);
  console.log(`Report: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMarkdown,
  buildReport,
};
