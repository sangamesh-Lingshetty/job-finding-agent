const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
  buildReport,
  parseCutshortCompanySignals,
  scoreCompany,
} = require("../scripts/build-cutshort-company-signal-report");

test("Cutshort company signal parser extracts category company cards", () => {
  const text = `
Fintech Companies/Startups in India
Tradelab Software Private Limited cover picture
Tradelab Software Private Limited's logo
Tradelab Software Private Limited
https://tradelab.in
Founded
2012
Type
Product
Size
20-100
Stage
Raised funding
About the company
Founded in 2012, Tradelab builds fintech software platforms.
Jobs
28
`;

  const rows = parseCutshortCompanySignals(text, "fixture.txt");

  assert.equal(rows.length, 1);
  assert.equal(rows[0].company, "Tradelab Software Private Limited");
  assert.equal(rows[0].domain, "tradelab.in");
  assert.equal(rows[0].type, "Product");
  assert.equal(rows[0].jobs, 28);
  assert.equal(rows[0].category, "fintech");
});

test("Cutshort company signal parser extracts top company list rows without domains", () => {
  const text = `
Top companies hiring now
Find your dream company below
Appknox
5 jobs
Wissen Technology
559 jobs
`;

  const rows = parseCutshortCompanySignals(text, "top.txt");

  assert.deepEqual(
    rows.map((row) => [row.company, row.jobs, row.category]),
    [
      ["Appknox", 5, "top_companies"],
      ["Wissen Technology", 559, "top_companies"],
    ],
  );
});

test("Cutshort company signal scoring prefers product companies over staffing noise", () => {
  const product = scoreCompany(
    {
      company: "LogiNext",
      domain: "loginextsolutions.com",
      type: "Product",
      stage: "Raised funding",
      jobs: 24,
      description: "B2B SaaS logistics platform with software engineering teams.",
      categories: ["b2b"],
    },
    { names: new Set(), domains: new Set() },
  );
  const staffing = scoreCompany(
    {
      company: "Multi Recruit",
      domain: "multirecruit.com",
      type: "Services",
      stage: "Bootstrapped",
      jobs: 580,
      description: "Recruitment agency and staffing solutions.",
      categories: ["hrtech"],
    },
    { names: new Set(), domains: new Set() },
  );

  assert.equal(product.decision, "backtrace_now");
  assert.ok(product.score > staffing.score);
  assert.equal(staffing.decision, "reject_noise");
  assert.ok(staffing.risks.includes("services_staffing_noise"));
});

test("Cutshort report dedupes repeated companies across category files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nextoffer-cutshort-company-"));
  const fintechPath = path.join(dir, "cutshort-fintech.txt");
  const hrtechPath = path.join(dir, "cutshort-hrtech.txt");
  const fintechText = `
Fintech Companies/Startups in India
AJACKUS cover picture
AJACKUS's logo
AJACKUS
https://ajackus.com
Type
Services
Stage
Profitable
About the company
Ajackus has team members working from every part of India and offers hybrid work.
Jobs
43

`;
  const hrtechText = `
Human Resources (HRTech) Companies/Startups in India
AJACKUS cover picture
AJACKUS's logo
AJACKUS
https://ajackus.com
Type
Services
Stage
Profitable
About the company
Remote technology teams with flexible culture.
Jobs
43
`;
  fs.writeFileSync(fintechPath, fintechText);
  fs.writeFileSync(hrtechPath, hrtechText);

  const report = buildReport({
    inputPaths: [fintechPath, hrtechPath],
    memoryPath: path.join(dir, "missing-state.json"),
  });

  assert.equal(report.summary.rawSignals, 2);
  assert.equal(report.summary.uniqueCompanies, 1);
  assert.equal(report.scored[0].company, "AJACKUS");
  assert.deepEqual(report.scored[0].categories.sort(), ["fintech", "hrtech"]);
});
