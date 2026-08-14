const assert = require("node:assert/strict");
const test = require("node:test");

const {
  parseCompanies,
  scoreCompany,
  toSourceLead,
} = require("../scripts/build-naukri-product-company-radar-report");

test("Naukri product radar parses pasted company list rows", () => {
  const companies = parseCompanies(`
Showing 2 companies
MoEngage
MoEngage
3.4
144 reviews
StartupSoftware ProductFounded: 2014501-1000 emp.B2B
Hasura
Hasura
3.6
5 reviews
StartupSoftware ProductUnicornFounded: 201711-50 emp.B2BSaaS
`);

  assert.equal(companies.length, 2);
  assert.equal(companies[0].company, "MoEngage");
  assert.equal(companies[0].rating, 3.4);
  assert.equal(companies[0].reviews, 144);
  assert.equal(companies[1].company, "Hasura");
  assert.equal(companies[1].tags.includes("Unicorn"), true);
});

test("Naukri product radar ranks B2B SaaS product companies above service-like companies", () => {
  const product = scoreCompany({
    company: "Hasura",
    rating: 3.6,
    reviews: 5,
    employees: "11-50",
    details: "StartupSoftware ProductUnicornFounded: 201711-50 emp.B2BSaaS",
  });
  const service = scoreCompany({
    company: "Conexxia It Services",
    rating: 5,
    reviews: 2,
    employees: "",
    details: "StartupSoftware Product",
  });

  assert.equal(product.score > service.score, true);
  assert.equal(product.signals.includes("software_product"), true);
});

test("Naukri product radar source leads require official careers backtrace", () => {
  const lead = toSourceLead({
    company: "MoEngage",
    status: "BACKTRACE_NOW",
    score: 82,
    rating: 3.4,
    reviews: 144,
    details: "StartupSoftware ProductFounded: 2014501-1000 emp.B2B",
    signals: ["software_product"],
    searchQueries: ['"MoEngage" careers software engineer India remote'],
  });

  assert.equal(lead.source, "naukri_product_company_radar");
  assert.equal(lead.url, "");
  assert.match(lead.notes, /official careers\/ATS/);
});
