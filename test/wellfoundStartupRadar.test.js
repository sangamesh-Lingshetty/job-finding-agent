const assert = require("node:assert/strict");
const test = require("node:test");

const {
  extractCompaniesFromRawText,
  scoreCompany,
  toManualSourceLead,
} = require("../scripts/build-wellfound-startup-radar-report");

test("Wellfound startup radar keeps company context from Discover exports", () => {
  const companies = extractCompaniesFromRawText(`
Discover
Avatar for Company logo for YipitData
YipitData
A remote-first company with employees across the globe.
Financial Servicesâ€¢New York City, Remote
Avatar for Company logo for Prismatic
Prismatic
The integration platform for B2B software companies
B2Bâ€¢Sioux Falls, Remote
`);

  assert.equal(companies.length, 2);
  assert.equal(companies[0].company, "YipitData");
  assert.match(companies[0].description, /remote-first/);
  assert.equal(companies[1].company, "Prismatic");
  assert.match(companies[1].description, /B2B software/);
});

test("Wellfound startup radar scores remote product companies above generic companies", () => {
  const strong = scoreCompany(
    "Prismatic",
    "The integration platform for B2B software companies Remote",
  );
  const weak = scoreCompany("School16", "Technology skills development education company");

  assert.equal(strong.score > weak.score, true);
  assert.equal(strong.signals.includes("wellfound_remote_filter_evidence"), true);
  assert.equal(strong.signals.includes("tech_signal:software"), true);
});

test("Wellfound startup radar emits platform leads that require official backtrace", () => {
  const lead = toManualSourceLead({
    company: "Prismatic",
    status: "BACKTRACE_NOW",
    score: 100,
    description: "The integration platform for B2B software companies",
    detail: "B2B Remote",
    signals: ["wellfound_remote_filter_evidence"],
  });

  assert.equal(lead.source, "wellfound_startup_radar");
  assert.equal(lead.url, "https://wellfound.com/company/prismatic/jobs");
  assert.match(lead.notes, /resolve official website\/careers\/ATS/);
});
