const test = require("node:test");
const assert = require("node:assert/strict");

const jsonLd = require("../frontend/lib/sources/officialCareersJsonLd");

const company = {
  name: "Acme India",
  careersUrl: "https://careers.acme.example/jobs",
  officialHosts: ["careers.acme.example"],
};

test("extracts only dated JobPosting records on the official careers host", () => {
  const html = `
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "JobPosting",
            "title": "Software Engineer",
            "description": "Build Node.js and React features.",
            "datePosted": "2026-07-16T08:00:00Z",
            "validThrough": "2026-08-01T00:00:00Z",
            "url": "/jobs/software-engineer",
            "jobLocationType": "TELECOMMUTE",
            "applicantLocationRequirements": {
              "@type": "Country",
              "name": "India"
            },
            "identifier": { "@type": "PropertyValue", "value": "se-100" }
          },
          {
            "@type": "JobPosting",
            "title": "External job must not pass",
            "datePosted": "2026-07-16T08:00:00Z",
            "url": "https://untrusted.example/jobs/1"
          },
          {
            "@type": "JobPosting",
            "title": "Missing date must not pass",
            "url": "/jobs/no-date"
          }
        ]
      }
    </script>`;

  const jobs = jsonLd.extractJobPostings(html, company.careersUrl, company);

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, "Software Engineer");
  assert.equal(jobs[0].url, "https://careers.acme.example/jobs/software-engineer");
  assert.equal(jobs[0].location, "Remote / India");
  assert.equal(jobs[0].identifier, "se-100");
});

test("allows the page URL only for a single official job detail page", () => {
  const html = `
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "JobPosting",
        "title": "Senior Backend Engineer",
        "datePosted": "2026-07-16T08:00:00Z",
        "jobLocation": {
          "@type": "Place",
          "address": { "addressLocality": "Bengaluru", "addressCountry": "IN" }
        }
      }
    </script>`;

  const pageUrl = "https://careers.acme.example/jobs/senior-backend-engineer";
  assert.equal(jsonLd.extractJobPostings(html, pageUrl, company).length, 0);

  const jobs = jsonLd.extractJobPostings(html, pageUrl, company, {
    allowPageUrlFallback: true,
  });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].url, pageUrl);
  assert.equal(jobs[0].location, "Bengaluru, India");
});

test("finds only official job detail links and preserves the 48-hour freshness rule", () => {
  const html = `
    <a href="/jobs/123">Backend Engineer</a>
    <a href="/careers">Careers</a>
    <a href="https://external.example/jobs/123">External job</a>`;
  const links = jsonLd.extractOfficialJobLinks(html, company.careersUrl, company);

  assert.deepEqual(links, ["https://careers.acme.example/jobs/123"]);
  assert.equal(
    jsonLd.isFreshJobPosting({ datePosted: new Date(Date.now() - 47 * 3600000).toISOString() }),
    true,
  );
  assert.equal(
    jsonLd.isFreshJobPosting({ datePosted: new Date(Date.now() - 49 * 3600000).toISOString() }),
    false,
  );
  assert.equal(
    jsonLd.isFreshJobPosting({ datePosted: new Date(Date.now() - 2 * 3600000).toISOString(), validThrough: "2026-01-01" }),
    false,
  );
});
