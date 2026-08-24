require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const {
  PRODUCT_COMPANY_WATCHLIST,
  isApprovedRegistryCompany,
} = require("../frontend/lib/sources/productCompanyRadar");
const { classifyLead, detectOfficialSource } = require("./build-manual-remote-source-discovery");
const { classifySearchResult, rowsFromExistingReport } = require("./build-tavily-fresh-remote-discovery");
const {
  DEFAULT_MEMORY_PATH,
  canonicalUrl,
  loadMemory,
  readJson,
  safeText,
  saveMemory,
  selectDueSurfaces,
  summarizeMemory,
  upsertCompany,
  upsertHiringSurface,
  upsertRawJobSignal,
  writeJson,
} = require("./lib/supplyMemory");

const DATA_DIR = path.join(process.cwd(), "data", "company-seeds");
const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.SUPPLY_MEMORY_INGEST_REPORT_JSON ||
  path.join(REPORTS_DIR, "supply-memory-latest.json");
const OUTPUT_MD =
  process.env.SUPPLY_MEMORY_INGEST_REPORT_MD ||
  path.join(REPORTS_DIR, "supply-memory-latest.md");
const MEMORY_PATH = process.env.SUPPLY_MEMORY_PATH || DEFAULT_MEMORY_PATH;

const LEAD_FILES = [
  "manual-remote-source-leads.json",
  "wellfound-startup-source-leads.json",
  "wellfound-remote-export-leads.json",
  "naukri-product-source-leads.json",
  "verified-platform-company-inbox.json",
  "tavily-verified-platform-leads.json",
  "tavily-platform-role-leads.json",
  "cutshort-verified-role-leads.json",
];

const EXACT_SEED_FILES = [
  "global-india-exact-ats-candidates.json",
  "india-exact-ats-candidates-batch-2.json",
  "india-exact-ats-candidates-batch-3.json",
  "junior-producer-direct-ats-candidates.json",
  "official-jsonld-candidates.json",
  "oracle-cloud-exact-ats-candidates.json",
  "platform-official-source-candidates.json",
  "remote-india-product-ats-candidates.json",
  "role-first-junior-direct-ats-candidates.json",
  "startup-priority-ats-candidates.json",
  "verified-web-direct-ats-candidates.json",
  "yc-startup-radar-candidates.json",
];

const JOBSPIPE_REPORTS = [
  "jobspipe-smoke-latest.json",
  "jobspipe-probe-latest.json",
  "jobspipe-supply-latest.json",
];

function normalizeNameFromTitle(title = "", fallback = "") {
  const clean = safeText(title, 240);
  const atMatch = clean.match(/\s@\s(.+)$/i);
  if (atMatch?.[1]) return safeText(atMatch[1], 160);
  const pipeParts = clean.split(/\s+\|\s+/).map((part) => safeText(part, 160)).filter(Boolean);
  if (
    pipeParts.length > 1 &&
    !/\b(software|engineer|developer|backend|frontend|full stack|sde|ai)\b/i.test(
      pipeParts.at(-1),
    )
  ) {
    return pipeParts.at(-1);
  }
  const atText = clean.match(/\bat\s+([A-Z][A-Za-z0-9&.' -]{2,80})$/);
  if (atText?.[1]) return safeText(atText[1], 160);
  const dash = clean.split(/\s+-\s+/);
  if (dash.length > 1 && dash[0] && !/\b(software|engineer|developer|backend|frontend|full stack)\b/i.test(dash[0])) {
    return safeText(dash[0], 160);
  }
  return fallback;
}

function titleizeSlug(value = "") {
  return safeText(value, 160)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function inferCompanyFromTavilyRow(row = {}, classification = {}) {
  const fromTitle = normalizeNameFromTitle(row.title, "");
  if (fromTitle) return fromTitle;
  if (classification.atsSlug && !/^https?:\/\//i.test(classification.atsSlug)) {
    return titleizeSlug(classification.atsSlug);
  }
  const host = safeText(row.host || "", 160);
  return host ? titleizeSlug(host.split(".")[0]) : "";
}

function beforeAfter(before, after) {
  return {
    before,
    after,
    added: Math.max(0, Number(after || 0) - Number(before || 0)),
  };
}

function ingestRegistry(memory, stats, now) {
  for (const company of PRODUCT_COMPANY_WATCHLIST) {
    const approved = isApprovedRegistryCompany(company);
    const status = approved ? "verified" : company.registryStatus === "watch" ? "watch" : "candidate";
    upsertCompany(
      memory,
      {
        company: company.name,
        status,
        notes: company.discoveryEvidence || "",
      },
      { now, sourceType: "product_company_radar_registry" },
    );
    stats.registryCompanies += 1;

    if (company.atsType && company.atsSlug) {
      upsertHiringSurface(
        memory,
        {
          company: company.name,
        atsType: company.atsType,
        atsSlug: company.atsSlug,
        url: company.careersUrl || "",
        status,
        priority: company.priority || 0,
        notes: company.discoveryEvidence || "",
      },
      { now, sourceType: "product_company_radar_registry" },
      );
      stats.registrySurfaces += 1;
    }
  }
}

function ingestExactSeedFile(memory, fileName, stats, now) {
  const rows = readJson(path.join(DATA_DIR, fileName), []);
  if (!Array.isArray(rows)) return;
  stats.files[fileName] = { rows: rows.length, officialSurfaces: 0, rawSignals: 0 };

  for (const row of rows) {
    if (!row?.name || !row.atsType) continue;
    const atsSlug = row.atsSlug || (row.atsType === "official_jsonld" ? row.careersUrl : "");
    if (!atsSlug) continue;
    const priority = Number(row.priority || 0);
    const status = row.status || row.surfaceStatus || (priority > 0 && priority <= 1 ? "watch" : "candidate");
    upsertHiringSurface(
      memory,
      {
        company: row.name,
        atsType: row.atsType,
        atsSlug,
        url: row.careersUrl || "",
        status,
        priority,
        notes: row.discoveryEvidence || row.notes || "",
      },
      { now, sourceType: fileName },
    );
    stats.files[fileName].officialSurfaces += 1;
  }
}

function ingestLead(memory, rawLead = {}, sourceType, stats, now) {
  const row = {
    company: safeText(rawLead.company || rawLead.name, 180),
    title: safeText(rawLead.title || `${rawLead.company || rawLead.name || "Unknown"} hiring signal`, 240),
    location: safeText(rawLead.location || "India / Remote unknown", 240),
    url: safeText(rawLead.url || rawLead.careersUrl || "", 1000),
    source: safeText(rawLead.source || sourceType, 160),
    posted: safeText(rawLead.posted || rawLead.date || "", 80),
    notes: safeText(rawLead.notes || rawLead.description || "", 1800),
  };

  if (!row.company && rawLead.knownRadar?.name) row.company = safeText(rawLead.knownRadar.name, 180);

  if (rawLead.knownRadar?.atsType && rawLead.knownRadar?.atsSlug) {
    upsertHiringSurface(
      memory,
      {
        company: rawLead.knownRadar.name || row.company,
        atsType: rawLead.knownRadar.atsType,
        atsSlug: rawLead.knownRadar.atsSlug,
        url: rawLead.knownRadar.careersUrl || "",
        status: rawLead.knownRadar.approved ? "verified" : "candidate",
        notes: `Known radar from ${sourceType}`,
      },
      { now, sourceType },
    );
    stats.officialSurfaces += 1;
  }

  if (!row.company && !row.url) return;

  const lead = row.url ? classifyLead(row) : null;
  const official = row.url ? detectOfficialSource(row.url) : {};
  const decision = lead?.decision || (row.url ? official.reason : "company_needs_careers_resolution");
  const companyStatus =
    lead?.decision === "official_ats_candidate"
      ? "candidate"
      : "pending_resolution";

  upsertRawJobSignal(
    memory,
    {
      ...row,
      company: lead?.company || row.company,
      source: row.source,
      decision,
      rejectReason: lead?.reasons?.join(", ") || "",
      atsType: lead?.officialSource?.atsType || official.atsType || "",
      atsSlug: lead?.officialSource?.atsSlug || official.atsSlug || "",
      surfaceStatus: "candidate",
      companyStatus,
      officialConfidence: lead?.officialSource?.isOfficialCandidate ? lead.confidence || 70 : 15,
    },
    { now, sourceType },
  );
  stats.rawSignals += 1;

  if (lead?.officialSource?.isOfficialCandidate) {
    stats.officialSurfaces += 1;
  } else {
    upsertCompany(
      memory,
      {
        company: lead?.company || row.company,
        url: row.url,
        status: "pending_resolution",
        notes: row.notes,
      },
      { now, sourceType },
    );
    stats.pendingResolution += 1;
  }
}

function ingestLeadFile(memory, fileName, stats, now) {
  const rows = readJson(path.join(DATA_DIR, fileName), []);
  if (!Array.isArray(rows)) return;
  const fileStats = { rows: rows.length, active: 0, officialSurfaces: 0, rawSignals: 0, pendingResolution: 0 };
  stats.files[fileName] = fileStats;

  for (const row of rows) {
    if (row?.disabled) continue;
    fileStats.active += 1;

    if (Array.isArray(row.sampleJobs)) {
      for (const job of row.sampleJobs.slice(0, 12)) {
        ingestLead(
          memory,
          {
            company: row.name || row.company,
            title: job.title,
            location: job.location,
            url: job.url,
            posted: job.posted,
            source: job.source || row.source || fileName,
            notes: `Platform sample job from ${row.name || row.company || "unknown"}: ${row.status || ""}`,
          },
          fileName,
          fileStats,
          now,
        );
      }
      continue;
    }

    ingestLead(memory, row, fileName, fileStats, now);
  }
}

function ingestTavilyReport(memory, stats, now) {
  const report = readJson(path.join(REPORTS_DIR, "web-discovery-fresh-remote-latest.json"), {});
  const rows = rowsFromExistingReport(report);
  stats.tavily = {
    generatedAt: report.generatedAt || "",
    rows: rows.length,
    officialSurfaces: 0,
    rawSignals: 0,
    promoteCandidates: Number(report.summary?.promoteCandidates || 0),
  };

  for (const row of rows) {
    const classification = classifySearchResult(row);
    const company = inferCompanyFromTavilyRow(row, classification);
    upsertRawJobSignal(
      memory,
      {
        title: row.title,
        company,
        location:
          classification.remoteIndiaEvidence
            ? "Remote India"
            : classification.globalIndiaEvidence
              ? "Worldwide / India eligible"
              : "India / Remote evidence unknown",
        url: row.url,
        source: "tavily_open_web_radar",
        query: row.query,
        notes: row.content,
        decision: classification.decision,
        rejectReason: classification.rejectReason,
        atsType: classification.atsType || "",
        atsSlug: classification.atsSlug || "",
        officialConfidence: classification.type === "official_ats" ? 80 : classification.type === "company_careers" ? 45 : 10,
      },
      { now, sourceType: "tavily_open_web_radar" },
    );
    stats.tavily.rawSignals += 1;
    if (classification.type === "official_ats" || classification.type === "company_careers") {
      stats.tavily.officialSurfaces += 1;
    }
  }
}

function ingestJobsPipeReport(memory, fileName, stats, now) {
  const report = readJson(path.join(REPORTS_DIR, fileName), {});
  const rows = [
    ...(Array.isArray(report.accepted) ? report.accepted : []),
    ...(Array.isArray(report.officialSourceCandidates) ? report.officialSourceCandidates : []),
    ...(Array.isArray(report.promoteCandidates) ? report.promoteCandidates : []),
    ...(Array.isArray(report.rejected) ? report.rejected : []),
  ];
  if (!rows.length && !report.generatedAt) return;

  const fileStats = {
    generatedAt: report.generatedAt || "",
    rows: rows.length,
    rawSignals: 0,
    officialSurfaces: 0,
  };
  stats.files[fileName] = fileStats;

  for (const row of rows) {
    const official = detectOfficialSource(row.url || "");
    upsertRawJobSignal(
      memory,
      {
        title: row.title,
        company: row.company,
        companyDomain: row.companyDomain,
        location: row.location,
        url: row.url,
        source: `jobspipe:${row.source || "unknown"}`,
        posted: row.posted,
        notes: row.reason || "",
        decision: row.officialSourceCandidate ? "official_source_candidate" : row.reason || "",
        atsType: official.isOfficialCandidate ? official.atsType : "",
        atsSlug: official.isOfficialCandidate ? official.atsSlug : "",
        officialConfidence: row.officialSourceCandidate ? 75 : row.backtraceWorthyDomain ? 45 : 10,
      },
      { now, sourceType: fileName },
    );
    fileStats.rawSignals += 1;
    if (official.isOfficialCandidate) fileStats.officialSurfaces += 1;
  }
}

function pruneOrphanSyntheticCompanies(memory) {
  const referenced = new Set([
    ...Object.values(memory.hiringSurfaces || {}).map((surface) => surface.companyId).filter(Boolean),
    ...Object.values(memory.rawJobSignals || {}).map((signal) => signal.companyId).filter(Boolean),
  ]);
  let removed = 0;
  for (const id of Object.keys(memory.companyEntities || {})) {
    if (!id.startsWith("surface-company:")) continue;
    if (referenced.has(id)) continue;
    delete memory.companyEntities[id];
    removed += 1;
  }
  return removed;
}

function buildReport({ memoryPath = MEMORY_PATH } = {}) {
  const now = new Date().toISOString();
  const memory = loadMemory(memoryPath);
  const before = summarizeMemory(memory);
  const stats = {
    registryCompanies: 0,
    registrySurfaces: 0,
    rawSignals: 0,
    officialSurfaces: 0,
    pendingResolution: 0,
    files: {},
    tavily: {},
  };

  ingestRegistry(memory, stats, now);
  for (const fileName of EXACT_SEED_FILES) ingestExactSeedFile(memory, fileName, stats, now);
  for (const fileName of LEAD_FILES) ingestLeadFile(memory, fileName, stats, now);
  ingestTavilyReport(memory, stats, now);
  for (const fileName of JOBSPIPE_REPORTS) ingestJobsPipeReport(memory, fileName, stats, now);
  stats.prunedSyntheticCompanies = pruneOrphanSyntheticCompanies(memory);

  const saved = saveMemory(memory, memoryPath);
  const after = summarizeMemory(saved);
  const dueSurfaces = selectDueSurfaces(saved, { limit: 25 });
  const pendingCompanies = Object.values(saved.companyEntities || {})
    .filter((company) => ["pending", "pending_resolution", "candidate"].includes(company.status))
    .sort((left, right) => safeText(right.lastSeenAt).localeCompare(safeText(left.lastSeenAt)))
    .slice(0, 25);

  return {
    generatedAt: now,
    memoryPath: path.relative(process.cwd(), memoryPath),
    rule:
      "Report-only supply memory. It persists discovery state, hiring surfaces, signals, and fingerprints; it does not edit ProductCompanyRadar, write job_cache, or send Telegram.",
    before,
    after,
    delta: {
      companies: beforeAfter(before.companies, after.companies),
      surfaces: beforeAfter(before.surfaces, after.surfaces),
      rawJobSignals: beforeAfter(before.rawJobSignals, after.rawJobSignals),
      jobFingerprints: beforeAfter(before.jobFingerprints, after.jobFingerprints),
    },
    ingestStats: stats,
    nextDueSurfaces: dueSurfaces.map((surface) => ({
      company: surface.companyName,
      atsType: surface.atsType,
      atsSlug: surface.atsSlug,
      status: surface.status,
      tier: surface.tier || "",
      producerScore: surface.producerScore || 0,
      lastCheckedAt: surface.lastCheckedAt || "",
      url: surface.url,
    })),
    pendingResolutionCompanies: pendingCompanies.map((company) => ({
      name: company.name,
      status: company.status,
      sourceTypes: company.sourceTypes,
      lastSeenAt: company.lastSeenAt,
      notes: company.notes,
    })),
  };
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Supply Memory",
    "",
    `Generated: ${report.generatedAt}`,
    `Memory: ${report.memoryPath}`,
    "",
    "## Rule",
    "",
    report.rule,
    "",
    "## Summary",
    "",
    `- Companies: ${report.after.companies} (+${report.delta.companies.added})`,
    `- Hiring surfaces: ${report.after.surfaces} (+${report.delta.surfaces.added})`,
    `- Verified surfaces: ${report.after.verifiedSurfaces}`,
    `- Candidate surfaces: ${report.after.candidateSurfaces}`,
    `- Checked/never-checked surfaces: ${report.after.checkedSurfaces}/${report.after.neverCheckedSurfaces}`,
    `- Surface tiers A/B/C: ${report.after.tierA}/${report.after.tierB}/${report.after.tierC}`,
    `- Producing surfaces: ${report.after.producingSurfaces}`,
    `- Pending-resolution companies: ${report.after.pendingResolutionCompanies}`,
    `- Raw job signals: ${report.after.rawJobSignals} (+${report.delta.rawJobSignals.added})`,
    `- Job fingerprints: ${report.after.jobFingerprints}`,
    "",
    "## Ingested",
    "",
    `- ProductCompanyRadar companies: ${report.ingestStats.registryCompanies}`,
    `- ProductCompanyRadar surfaces: ${report.ingestStats.registrySurfaces}`,
    `- Tavily rows remembered: ${report.ingestStats.tavily.rawSignals || 0}`,
    `- Tavily promote candidates in latest report: ${report.ingestStats.tavily.promoteCandidates || 0}`,
    "",
    "## Next Due Surfaces",
    "",
  ];

  if (!report.nextDueSurfaces.length) {
    lines.push("- None.");
  } else {
    for (const surface of report.nextDueSurfaces.slice(0, 20)) {
      lines.push(
        `- ${surface.company} | ${surface.atsType} | ${surface.status} | tier=${surface.tier || "C"} score=${surface.producerScore || 0} | last=${surface.lastCheckedAt || "never"} | ${surface.url || surface.atsSlug}`,
      );
    }
  }

  lines.push("", "## Pending Company Resolution", "");
  if (!report.pendingResolutionCompanies.length) {
    lines.push("- None.");
  } else {
    for (const company of report.pendingResolutionCompanies.slice(0, 20)) {
      lines.push(`- ${company.name} | ${company.status} | ${company.sourceTypes.join(", ")}`);
    }
  }

  lines.push(
    "",
    "## Next Move",
    "",
    "- Run `npm.cmd run supply:fresh:diff` to crawl due official surfaces and detect first-seen fresh jobs.",
    "- Run `npm.cmd run supply:fresh:radar` to run wide open-web discovery, ingest it, then crawl the due memory surfaces.",
    "- Keep discovery report-only until strong matches are proven by official source plus existing gates.",
  );

  return `${lines.join("\n")}\n`;
}

function main() {
  const report = buildReport();
  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));
  console.log("Supply memory ingest ok.");
  console.log(`Companies: ${report.after.companies}`);
  console.log(`Surfaces: ${report.after.surfaces}`);
  console.log(`Raw signals: ${report.after.rawJobSignals}`);
  console.log(`Report: ${path.relative(process.cwd(), OUTPUT_MD)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildMarkdown,
  buildReport,
  ingestLead,
};
