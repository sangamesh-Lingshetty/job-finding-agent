const fs = require("node:fs");
const path = require("node:path");

const INPUT_JSON =
  process.env.MANUAL_REMOTE_SOURCE_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "manual-remote-source-leads.json");
const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.MANUAL_REMOTE_SOURCE_DISCOVERY_JSON ||
  path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.json");
const OUTPUT_MD =
  process.env.MANUAL_REMOTE_SOURCE_DISCOVERY_MD ||
  path.join(REPORTS_DIR, "manual-remote-source-discovery-latest.md");

const REMOTE_POSITIVE_PATTERNS = [
  /\bremote\s*[-/ ]?\s*india\b/i,
  /\bindia\s*[-/ ]?\s*remote\b/i,
  /\bwork\s*from\s*home\b/i,
  /\bwfh\b/i,
  /\banywhere\s+in\s+india\b/i,
  /\bworldwide\b/i,
  /\bglobal\b/i,
  /\banywhere\b/i,
  /\bapac\b/i,
  /\basia\b/i,
];

const REMOTE_REJECT_PATTERNS = [
  /\bus\s*only\b/i,
  /\bunited\s+states\s+only\b/i,
  /\bcanada\s+only\b/i,
  /\beurope\s+only\b/i,
  /\bemea\s+only\b/i,
  /\buk\s+only\b/i,
  /\buk\s+remote\b/i,
  /\bremote\s+uk\b/i,
  /\bunited\s+kingdom\s+remote\b/i,
  /\bremote\s+united\s+kingdom\b/i,
  /\busa?\s+remote\b/i,
  /\bremote\s+usa?\b/i,
  /\bcanada\s+remote\b/i,
  /\bremote\s+canada\b/i,
  /\bmust\s+be\s+based\s+in\s+(us|usa|united states|canada|europe|emea|uk)\b/i,
];

const ROLE_PATTERNS = [
  /\bsoftware\b/i,
  /\bsde\b/i,
  /\bbackend\b/i,
  /\bback\s*end\b/i,
  /\bfrontend\b/i,
  /\bfront\s*end\b/i,
  /\bfull\s*stack\b/i,
  /\bfullstack\b/i,
  /\bai\b/i,
  /\bmachine\s*learning\b/i,
  /\bml\b/i,
  /\bdata\s+engineer\b/i,
  /\bdevops\b/i,
  /\bsre\b/i,
  /\bplatform\b/i,
  /\bqa\b/i,
  /\bsdet\b/i,
  /\bmobile\b/i,
  /\bandroid\b/i,
  /\bios\b/i,
];

const ROLE_REJECT_PATTERNS = [
  /\bsenior\b/i,
  /\bsr\.?\b/i,
  /\bstaff\b/i,
  /\bprincipal\b/i,
  /\blead\b/i,
  /\bmanager\b/i,
  /\barchitect\b/i,
  /\bsde\s*(iii|3)\b/i,
  /\bsoftware\s+development\s+engineer\s*(iii|3)\b/i,
  /\blmts\b/i,
  /\bsmts\b/i,
  /\bproduct\s+usage\s+analyst\b/i,
];

const WORKDAY_COMPANY_HINTS = {
  carelonglobal_in: "Carelon Global Solutions",
  clarioclinical: "Clario",
  clarioclinical_careers: "Clario",
  elevancehealth: "Carelon Global Solutions",
};

function readJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function safeText(value = "", maxLength = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeKey(value = "") {
  return safeText(value, 500)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function toTitleCaseName(value = "") {
  return safeText(value, 120)
    .replace(/[_-]+/g, " ")
    .replace(/\b(in|external|careers?|career)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function isGenericCompanyName(value = "") {
  return /^(myworkdayjobs\.com|workday|jobs|careers|apply)$/i.test(safeText(value));
}

function looksLikeRoleCompanyName(value = "") {
  return /^(junior\s+|associate\s+|senior\s+|staff\s+|principal\s+|lead\s+|sr\.?\s+)?(software|full\s*stack|backend|frontend|sde|developer|engineer|ai|ml|data)\b/i.test(
    safeText(value, 160),
  );
}

function extractCompanyHintFromEvidence(lead = {}, officialSource = {}) {
  const text = combinedText(lead);
  const patterns = [
    /\bAbout\s+([A-Z][A-Za-z0-9&.' -]{2,90}?)(?:\s+\[|\s+##|\s+#|\s+Careers\b|$)/,
    /\bJoin us at\s+([A-Z][A-Za-z0-9&.' -]{2,90}?)(?:\.|\s+Apply\b|$)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return safeText(match[1], 120);
  }

  if (officialSource?.atsType === "rippling" && officialSource.atsSlug) {
    return toTitleCaseName(officialSource.atsSlug);
  }

  return "";
}

function combinedText(lead = {}) {
  return [
    lead.company,
    lead.title,
    lead.location,
    lead.url,
    lead.source,
    lead.notes,
    lead.description,
  ]
    .map((value) => safeText(value, 1000))
    .filter(Boolean)
    .join(" ");
}

function parseUrl(value = "") {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isWorkdayLocalePathPart(value = "") {
  return /^[a-z]{2}-[a-z]{2}$/i.test(value);
}

function inferWorkdaySource(url) {
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (parts[0]?.toLowerCase() === "wday" && parts[1]?.toLowerCase() === "cxs") {
    const tenant = parts[2] || "";
    const site = parts[3] || "";
    return tenant && site
      ? {
          atsSlug: `${host}|${tenant}|${site}`,
          jobPath: `/${parts.slice(4).join("/")}`,
          companyHint:
            WORKDAY_COMPANY_HINTS[site.toLowerCase()] ||
            WORKDAY_COMPANY_HINTS[tenant.toLowerCase()] ||
            toTitleCaseName(site || tenant),
        }
      : null;
  }

  const tenant = host.split(".")[0] || "";
  const jobIndex = parts.findIndex((part) => part.toLowerCase() === "job");
  const site =
    jobIndex > 0 && !isWorkdayLocalePathPart(parts[jobIndex - 1])
      ? parts[jobIndex - 1]
      : parts.find((part) => !isWorkdayLocalePathPart(part) && part.toLowerCase() !== "job") || "";

  if (!tenant || !site) return null;

  return {
    atsSlug: `${host}|${tenant}|${site}`,
    jobPath: jobIndex >= 0 ? `/${parts.slice(jobIndex).join("/")}` : "",
    companyHint:
      WORKDAY_COMPANY_HINTS[site.toLowerCase()] ||
      WORKDAY_COMPANY_HINTS[tenant.toLowerCase()] ||
      toTitleCaseName(site || tenant),
  };
}

function detectOfficialSource(urlValue = "") {
  const url = parseUrl(urlValue);
  if (!url) {
    return {
      isOfficialCandidate: false,
      atsType: "unknown",
      atsSlug: "",
      reason: "missing_or_invalid_url",
    };
  }

  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "jobs.lever.co" && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "lever",
      atsSlug: parts[0],
      reason: "official_lever_job_url",
    };
  }

  if ((host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "greenhouse",
      atsSlug: parts[0],
      reason: "official_greenhouse_job_url",
    };
  }

  if (host === "jobs.ashbyhq.com" && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "ashby",
      atsSlug: decodeURIComponent(parts[0]),
      reason: "official_ashby_job_url",
    };
  }

  if (host.includes("myworkdayjobs.com")) {
    const workdaySource = inferWorkdaySource(url);
    return {
      isOfficialCandidate: true,
      atsType: "workday",
      atsSlug: workdaySource?.atsSlug || host,
      roleId: workdaySource?.jobPath || "",
      companyHint: workdaySource?.companyHint || "",
      reason: workdaySource?.atsSlug
        ? "official_workday_job_url"
        : "official_workday_job_url_needs_registry_slug_check",
    };
  }

  if (host.includes("oraclecloud.com") && parts.includes("sites")) {
    const siteIndex = parts.indexOf("sites");
    const site = parts[siteIndex + 1] || "";
    return {
      isOfficialCandidate: true,
      atsType: "oracle_cloud",
      atsSlug: [host, site].filter(Boolean).join("|"),
      reason: "official_oracle_cloud_job_url_needs_registry_slug_check",
    };
  }

  if (host === "jobs.smartrecruiters.com" && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "smartrecruiters",
      atsSlug: parts[0],
      reason: "official_smartrecruiters_job_url",
    };
  }

  if (host === "apply.workable.com" && parts[0]) {
    const roleId =
      parts[1] === "j" && parts[2]
        ? parts[2].replace(/\.md$/i, "")
        : parts[1] === "jobs" && parts[2] === "view" && parts[3]
          ? parts[3].replace(/\.md$/i, "")
          : "";
    return {
      isOfficialCandidate: true,
      atsType: "workable",
      atsSlug: parts[0],
      roleId,
      reason: "official_workable_job_url",
    };
  }

  if (host === "jobs.workable.com" && parts[0] === "view" && parts[1]) {
    return {
      isOfficialCandidate: true,
      atsType: "official_jsonld",
      atsSlug: url.toString(),
      roleId: parts[1].replace(/\.md$/i, ""),
      reason: "official_workable_public_job_url",
    };
  }

  if (host === "ats.rippling.com" && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "rippling",
      atsSlug: parts[0],
      reason: "official_rippling_job_url",
    };
  }

  if (host === "jobs.pyjamahr.com" && parts[0]) {
    return {
      isOfficialCandidate: true,
      atsType: "pyjamahr",
      atsSlug: parts[0],
      roleId: parts[1] || "",
      reason: "official_pyjamahr_job_url",
    };
  }

  if (host.includes("keka.com")) {
    return {
      isOfficialCandidate: true,
      atsType: "keka",
      atsSlug: host,
      reason: "official_keka_candidate_needs_registry_slug_check",
    };
  }

  if (/(^|\.)wellfound\.com$/i.test(host) || /(^|\.)cutshort\.io$/i.test(host)) {
    return {
      isOfficialCandidate: false,
      atsType: "platform",
      atsSlug: host,
      reason: "platform_url_needs_official_company_careers_resolution",
    };
  }

  if (/(careers|jobs|join-us|work-with-us|open-roles)/i.test(url.pathname)) {
    return {
      isOfficialCandidate: true,
      atsType: "official_page",
      atsSlug: host,
      reason: "official_careers_page_candidate",
    };
  }

  return {
    isOfficialCandidate: false,
    atsType: "unknown",
    atsSlug: "",
    reason: "platform_or_general_url_needs_company_careers_resolution",
  };
}

function getRemoteEvidence(lead = {}) {
  const text = combinedText(lead);
  if (REMOTE_REJECT_PATTERNS.some((pattern) => pattern.test(text))) {
    return {
      status: "rejected_country_scoped_remote",
      reason: "remote_excludes_india_or_is_country_scoped_elsewhere",
    };
  }

  if (/\bremote\s*[-/ ]?\s*india\b/i.test(text) || /\bindia\s*[-/ ]?\s*remote\b/i.test(text)) {
    return { status: "remote_india", reason: "explicit_remote_india" };
  }

  if (/\banywhere\s+in\s+india\b/i.test(text) || /\bwork\s*from\s*home\b/i.test(text) || /\bwfh\b/i.test(text)) {
    return { status: "remote_india", reason: "india_work_from_home_evidence" };
  }

  if (/\b(worldwide|global|anywhere)\b/i.test(text)) {
    return { status: "global_possible", reason: "global_remote_possible_needs_india_not_excluded_check" };
  }

  if (/\b(apac|asia)\b/i.test(text)) {
    return { status: "apac_possible", reason: "apac_or_asia_possible_needs_india_not_excluded_check" };
  }

  if (REMOTE_POSITIVE_PATTERNS.some((pattern) => pattern.test(text))) {
    return { status: "remote_possible", reason: "remote_signal_found" };
  }

  return { status: "missing", reason: "no_remote_india_or_global_india_evidence" };
}

function hasRoleEvidence(lead = {}) {
  return ROLE_PATTERNS.some((pattern) => pattern.test(combinedText(lead)));
}

function hasRejectedRoleEvidence(lead = {}) {
  const text = [lead.title, lead.location, lead.url]
    .map((value) => safeText(value, 1000))
    .join(" ");
  return ROLE_REJECT_PATTERNS.some((pattern) => pattern.test(text));
}

function buildLeadKey(lead = {}) {
  const official = detectOfficialSource(lead.url || "");
  return [
    normalizeKey(lead.company),
    normalizeKey(lead.title),
    normalizeKey(official.atsType),
    normalizeKey(official.atsSlug || lead.url),
  ]
    .filter(Boolean)
    .join(":");
}

function classifyLead(rawLead = {}) {
  const lead = {
    company: safeText(rawLead.company, 120),
    title: safeText(rawLead.title, 180),
    location: safeText(rawLead.location, 160),
    url: safeText(rawLead.url, 600),
    source: safeText(rawLead.source || "manual_remote_discovery", 120),
    posted: safeText(rawLead.posted, 80),
    notes: safeText(rawLead.notes || rawLead.description, 1200),
  };
  const officialSource = detectOfficialSource(lead.url);
  if (isGenericCompanyName(lead.company) && officialSource.companyHint) {
    lead.company = officialSource.companyHint;
  } else if (looksLikeRoleCompanyName(lead.company)) {
    lead.company = extractCompanyHintFromEvidence(lead, officialSource) || lead.company;
  }
  const remoteEvidence = getRemoteEvidence(lead);
  const roleEvidence = hasRoleEvidence(lead);
  const rejectedRoleEvidence = hasRejectedRoleEvidence(lead);
  const reasons = [];

  if (!lead.company) reasons.push("missing_company");
  if (!lead.url) reasons.push("missing_url");
  if (remoteEvidence.status === "missing") reasons.push(remoteEvidence.reason);
  if (remoteEvidence.status === "rejected_country_scoped_remote") reasons.push(remoteEvidence.reason);
  if (rejectedRoleEvidence) reasons.push("senior_or_noisy_role_evidence");
  if (!roleEvidence) reasons.push("missing_engineering_role_evidence");

  let decision = "resolve_company_careers";
  if (reasons.includes("missing_company") || reasons.includes("missing_url")) {
    decision = "reject_incomplete";
  } else if (remoteEvidence.status === "missing" || remoteEvidence.status === "rejected_country_scoped_remote") {
    decision = "reject_remote_evidence";
  } else if (rejectedRoleEvidence || !roleEvidence) {
    decision = "reject_role_evidence";
  } else if (officialSource.isOfficialCandidate) {
    decision = "official_ats_candidate";
    reasons.push(officialSource.reason);
  } else {
    reasons.push(officialSource.reason);
  }

  return {
    ...lead,
    decision,
    officialSource,
    remoteEvidence,
    roleEvidence,
    rejectedRoleEvidence,
    confidence: scoreConfidence({ decision, officialSource, remoteEvidence, roleEvidence }),
    reasons,
  };
}

function scoreConfidence({ decision, officialSource, remoteEvidence, roleEvidence }) {
  let score = 0;
  if (roleEvidence) score += 20;
  if (remoteEvidence.status === "remote_india") score += 35;
  if (remoteEvidence.status === "global_possible") score += 25;
  if (remoteEvidence.status === "apac_possible") score += 18;
  if (officialSource.isOfficialCandidate) score += 35;
  if (decision.startsWith("reject")) score = Math.min(score, 30);
  return Math.min(100, score);
}

function buildReport(options = {}) {
  const raw = options.rawLeads || readJson(INPUT_JSON, []);
  const rawLeads = Array.isArray(raw) ? raw : [];
  const activeRawLeads = rawLeads.filter((lead) => lead?.disabled !== true);
  const byKey = new Map();

  for (const rawLead of activeRawLeads) {
    const lead = classifyLead(rawLead);
    const key = buildLeadKey(lead);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, lead);
  }

  const leads = [...byKey.values()].sort((left, right) => {
    const decisionRank = {
      official_ats_candidate: 0,
      resolve_company_careers: 1,
      reject_role_evidence: 2,
      reject_remote_evidence: 3,
      reject_incomplete: 4,
    };
    const rankDelta = (decisionRank[left.decision] ?? 9) - (decisionRank[right.decision] ?? 9);
    if (rankDelta !== 0) return rankDelta;
    if (Number(right.confidence) !== Number(left.confidence)) return Number(right.confidence) - Number(left.confidence);
    return safeText(right.posted, 80).localeCompare(safeText(left.posted, 80));
  });

  return {
    generatedAt: new Date().toISOString(),
    inputPath: path.relative(process.cwd(), INPUT_JSON),
    activeDeliveryChanged: false,
    rule:
      "Manual/API search leads are discovery only. They are not user-visible jobs and do not become Direct ATS until official source fetch plus existing gates pass.",
    summary: {
      rawLeads: rawLeads.length,
      activeRawLeads: activeRawLeads.length,
      disabledSkipped: rawLeads.length - activeRawLeads.length,
      uniqueLeads: leads.length,
      officialAtsCandidates: leads.filter((lead) => lead.decision === "official_ats_candidate").length,
      resolveCompanyCareers: leads.filter((lead) => lead.decision === "resolve_company_careers").length,
      rejected: leads.filter((lead) => lead.decision.startsWith("reject")).length,
      remoteIndiaEvidence: leads.filter((lead) => lead.remoteEvidence.status === "remote_india").length,
      globalIndiaPossible: leads.filter((lead) => lead.remoteEvidence.status === "global_possible").length,
      apacPossible: leads.filter((lead) => lead.remoteEvidence.status === "apac_possible").length,
    },
    nextOfficialCandidates: leads
      .filter((lead) => lead.decision === "official_ats_candidate")
      .slice(0, 10),
    nextCareersResolutions: leads
      .filter((lead) => lead.decision === "resolve_company_careers")
      .slice(0, 10),
    rejected: leads.filter((lead) => lead.decision.startsWith("reject")).slice(0, 20),
    leads,
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Manual Remote Source Discovery",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "This is report-only supply discovery. It does not change preview, Telegram, cache, or ProductCompanyRadar.",
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Raw leads: ${report.summary.rawLeads}`,
    `- Active raw leads: ${report.summary.activeRawLeads}`,
    `- Disabled/example rows skipped: ${report.summary.disabledSkipped}`,
    `- Unique leads: ${report.summary.uniqueLeads}`,
    `- Official ATS candidates: ${report.summary.officialAtsCandidates}`,
    `- Company careers resolutions needed: ${report.summary.resolveCompanyCareers}`,
    `- Rejected: ${report.summary.rejected}`,
    `- Remote India evidence: ${report.summary.remoteIndiaEvidence}`,
    `- Global India possible: ${report.summary.globalIndiaPossible}`,
    `- APAC/Asia possible: ${report.summary.apacPossible}`,
    "",
    "## Next Official ATS Candidates",
    "",
  ];

  if (!report.nextOfficialCandidates.length) {
    lines.push("_None yet. Add real remote India/global-India official ATS links to the input file._");
  } else {
    for (const lead of report.nextOfficialCandidates) {
      lines.push(
        `- [${lead.officialSource.atsType}] ${lead.company} - ${lead.title} - ${lead.location} - ${lead.remoteEvidence.status} - ${lead.url}`,
      );
    }
  }

  lines.push("", "## Next Company Careers Resolutions", "");
  if (!report.nextCareersResolutions.length) {
    lines.push("_None._");
  } else {
    for (const lead of report.nextCareersResolutions) {
      lines.push(
        `- ${lead.company} - ${lead.title} - ${lead.location} - ${lead.remoteEvidence.status} - ${lead.url}`,
      );
    }
  }

  lines.push(
    "",
    "## How To Use",
    "",
    "1. Replace the example row in `data/company-seeds/manual-remote-source-leads.json` with real high-quality leads.",
    "2. Run `npm.cmd run web:remote-source-discovery`.",
    "3. Work `official_ats_candidate` rows first: fetch official jobs, gate, then promote only passing sources.",
    "4. Work `resolve_company_careers` rows second: find official careers/ATS, then repeat the same gate.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log(`Manual leads: ${report.summary.rawLeads}`);
  console.log(`Active manual leads: ${report.summary.activeRawLeads}`);
  console.log(`Disabled/example rows skipped: ${report.summary.disabledSkipped}`);
  console.log(`Official ATS candidates: ${report.summary.officialAtsCandidates}`);
  console.log(`Careers resolutions: ${report.summary.resolveCompanyCareers}`);
  console.log(`Rejected: ${report.summary.rejected}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildReport,
  classifyLead,
  detectOfficialSource,
  getRemoteEvidence,
};
