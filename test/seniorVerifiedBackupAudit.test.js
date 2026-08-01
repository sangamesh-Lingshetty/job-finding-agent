const assert = require("node:assert/strict");
const test = require("node:test");

const {
  getSeniorBackupHygieneReason,
  inspectJob,
} = require("../scripts/audit-senior-verified-backup-candidates");

function seniorJob(overrides = {}) {
  return {
    id: overrides.id || "senior-product-1",
    title: overrides.title || "Senior Software Engineer",
    company: overrides.company || "Google",
    location: overrides.location || "Remote India",
    source: overrides.source || "AdzunaIndia",
    url: overrides.url || "https://example.com/senior-product-1",
    description:
      overrides.description ||
      "6+ years experience building distributed systems, APIs, cloud services, Java, Python, and product engineering platforms.",
    posted: overrides.posted || new Date().toISOString(),
  };
}

test("senior verified backup hygiene keeps clean product-company roles", () => {
  const job = seniorJob();
  const inspected = inspectJob(job, "AdzunaIndia");

  assert.equal(getSeniorBackupHygieneReason(job, "AdzunaIndia"), "");
  assert.equal(inspected.seniorHygienePassed, true);
  assert.equal(inspected.passed, true);
});

test("senior verified backup hygiene rejects aggregators and non-IC noise", () => {
  const aggregator = seniorJob({
    id: "senior-aggregator",
    company: "Jobgether",
    url: "https://example.com/senior-aggregator",
  });
  const manager = seniorJob({
    id: "senior-manager",
    title: "Senior Engineering Manager",
    company: "Remote Product Co",
    url: "https://example.com/senior-manager",
  });
  const wrappedCareer = seniorJob({
    id: "senior-career-wrapper",
    company: "Crane Authentication Career",
    url: "https://example.com/senior-career-wrapper",
  });
  const staffnix = seniorJob({
    id: "senior-staffnix",
    company: "Staffnixcom",
    url: "https://example.com/senior-staffnix",
  });

  assert.equal(getSeniorBackupHygieneReason(aggregator, "AdzunaIndia"), "company_hygiene");
  assert.equal(getSeniorBackupHygieneReason(manager, "AdzunaIndia"), "title_hygiene");
  assert.equal(getSeniorBackupHygieneReason(wrappedCareer, "AdzunaIndia"), "company_hygiene");
  assert.equal(getSeniorBackupHygieneReason(staffnix, "AdzunaIndia"), "company_hygiene");
  assert.equal(inspectJob(aggregator, "AdzunaIndia").passed, false);
  assert.equal(inspectJob(manager, "AdzunaIndia").passed, false);
  assert.equal(inspectJob(wrappedCareer, "AdzunaIndia").passed, false);
  assert.equal(inspectJob(staffnix, "AdzunaIndia").passed, false);
});
