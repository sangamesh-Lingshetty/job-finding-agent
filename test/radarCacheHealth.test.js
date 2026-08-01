const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildRadarCacheQualitySummary,
  getProfileCacheDecision,
  SENIOR_SOFTWARE_USER,
  SOFTWARE_0_4_USER,
} = require("../frontend/lib/radarCacheHealth");

function cacheRow(overrides = {}) {
  const now = new Date().toISOString();

  return {
    id: overrides.id || "cache-row",
    title: "Associate Software Engineer",
    company: "GoKwik",
    location: "Remote India",
    url: `https://example.com/${overrides.id || "cache-row"}`,
    source: "ProductCompanyRadar",
    description: "0-2 years experience building JavaScript, APIs, and product software.",
    status: "active",
    role: "software",
    posted: now,
    first_seen: now,
    last_seen: now,
    ...overrides,
  };
}

test("radar cache quality separates raw startup rows from Software 0-4 supply", () => {
  const report = buildRadarCacheQualitySummary([
    cacheRow({ id: "junior-gokwik" }),
    cacheRow({
      id: "sales-signzy",
      title: "Enterprise Sales Manager",
      company: "Signzy",
      description: "Own enterprise revenue and pipeline.",
      role: "sales",
    }),
    cacheRow({
      id: "senior-sarvam",
      title: "Senior Backend Engineer",
      company: "Sarvam AI",
      description: "6+ years experience building Python services and AI platforms.",
      role: "software",
    }),
    cacheRow({
      id: "external-source",
      company: "Outside Co",
      source: "RemotiveIndia",
    }),
  ]);

  assert.equal(report.productRadar.total, 3);
  assert.equal(report.startupRadar.total, 3);
  assert.equal(report.productRadar.software04.qualified, 1);
  assert.equal(report.startupRadar.software04.qualified, 1);
  assert.equal(report.productRadar.senior.qualified, 1);
  assert.equal(report.startupRadar.senior.qualified, 1);
  assert.ok(report.startupRadar.noUsefulProfileFresh >= 1);
  assert.equal(report.startupRadar.software04.topCompanies[0].name, "GoKwik");
});

test("profile cache decision rejects senior rows for 0-4 and junior rows for senior", () => {
  const junior = cacheRow({ id: "junior-fit" });
  const senior = cacheRow({
    id: "senior-fit",
    title: "Senior Backend Engineer",
    description: "6+ years experience building Node.js and TypeScript systems.",
  });

  assert.equal(getProfileCacheDecision(junior, SOFTWARE_0_4_USER).qualified, true);
  assert.equal(getProfileCacheDecision(senior, SOFTWARE_0_4_USER).reason, "level");
  assert.equal(getProfileCacheDecision(senior, SENIOR_SOFTWARE_USER).qualified, true);
  assert.equal(getProfileCacheDecision(junior, SENIOR_SOFTWARE_USER).reason, "level");
});
