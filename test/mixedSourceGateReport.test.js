const test = require("node:test");
const assert = require("node:assert/strict");

const {
  analyzeSource,
  getSourceCatalog,
  getSourceInventory,
} = require("../scripts/build-mixed-source-gate-report");

function freshJob(overrides = {}) {
  return {
    id: overrides.id || "job-1",
    title: overrides.title || "Software Engineer",
    company: overrides.company || "Remote Product Co",
    location: overrides.location || "Remote India",
    source: overrides.source || "JobicyVerifiedIndia",
    url: overrides.url || `https://example.com/${overrides.id || "job-1"}`,
    description:
      overrides.description ||
      "Entry-level role. 1-3 years experience building React, Node, APIs, and product software.",
    posted: overrides.posted || new Date().toISOString(),
  };
}

test("mixed source catalog separates direct ATS, verified source, discovery, and disabled sources", () => {
  const catalog = getSourceCatalog();
  const inventory = getSourceInventory(catalog);
  const byId = new Map(catalog.map((source) => [source.id, source]));

  assert.equal(byId.get("product_company_radar").status, "live_direct_ats");
  assert.equal(byId.get("jobicy_verified_india").status, "live_verified_source");
  assert.equal(byId.get("remoteok").status, "discovery_only");
  assert.equal(byId.get("arc_dev_remote_india").status, "discovery_only");
  assert.equal(byId.get("naukri_apify").status, "blocked_report_only");
  assert.equal(byId.get("linkedin_easy_apply").status, "blocked_report_only");
  assert.equal(byId.get("jooble").status, "disabled");
  assert.equal(inventory.liveDirectAts, 1);
  assert.ok(inventory.liveVerifiedBackup >= 6);
  assert.ok(inventory.discoveryOnly >= 10);
  assert.ok(inventory.blockedReportOnly >= 3);
  assert.ok(inventory.disabled >= 1);
});

test("live verified source stays in source lane when rows pass strict gates", () => {
  const source = getSourceCatalog().find((item) => item.id === "jobicy_verified_india");
  const report = analyzeSource(source, {
    jobs: [
      freshJob({
        id: "jobicy-live-1",
        company: "Remote Product Co",
        source: "JobicyVerifiedIndia",
      }),
    ],
  });

  assert.equal(report.decision, "keep_live_verified_source");
  assert.equal(report.metrics.verifiedBackupCandidates, 1);
  assert.equal(report.metrics.visibleVerifiedBackup, 1);
  assert.equal(report.metrics.visibleDirect, 0);
});

test("discovery-only source can become a promotion candidate without being live", () => {
  const source = getSourceCatalog().find((item) => item.id === "remoteok");
  const jobs = Array.from({ length: 5 }, (_, index) =>
    freshJob({
      id: `remoteok-candidate-${index}`,
      title: index % 2 === 0 ? "Software Engineer" : "Junior Backend Engineer",
      company: `Remote Candidate Co ${index % 3}`,
      source: "RemoteOK",
      url: `https://remoteok.com/remote-jobs/${index}`,
    }),
  );
  const report = analyzeSource(source, { jobs });

  assert.equal(report.decision, "candidate_for_verified_source_promotion");
  assert.equal(report.status, "discovery_only");
  assert.equal(report.metrics.verifiedBackupCandidates, 5);
  assert.equal(report.metrics.visibleVerifiedBackup, 0);
});

test("blocked report-only sources never become automatic promotion candidates", () => {
  const source = getSourceCatalog().find((item) => item.id === "naukri_apify");
  const jobs = Array.from({ length: 8 }, (_, index) =>
    freshJob({
      id: `naukri-report-only-${index}`,
      title: "Junior Software Engineer",
      company: `Large Board Company ${index % 4}`,
      source: "Naukri",
      url: `https://example.com/report-only/${index}`,
    }),
  );
  const report = analyzeSource(source, { jobs });

  assert.equal(report.decision, "keep_blocked_report_only");
  assert.equal(report.status, "blocked_report_only");
  assert.equal(report.metrics.visibleDirect, 0);
  assert.equal(report.metrics.visibleVerifiedBackup, 0);
});
