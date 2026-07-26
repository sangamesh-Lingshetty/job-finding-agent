const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildHimalayasSearchUrl,
  parseCutshortVerifiedIndiaJobsFromHtml,
  parseHimalayasJobsFromApi,
} = require("../frontend/lib/jobSources");

function makeCutshortHtml(jobs) {
  const data = {
    props: {
      pageProps: {
        dehydratedState: {
          queries: [
            {
              state: {
                data: {
                  data: {
                    pageData: {
                      jobs,
                    },
                  },
                },
              },
            },
          ],
        },
      },
    },
  };

  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    data,
  )}</script></body></html>`;
}

test("Cutshort parser keeps only strict product/startup junior remote software rows", () => {
  const jobs = [
    {
      _id: "6a60a5e61cee572677cf384f",
      publicUrl: "https://cutshort.io/job/SDE-Intern-PGAGI-example",
      headline: "SDE Internship (Next Js)",
      hiringForClient: false,
      allSkills: ["Next.js", "React.js"],
      salaryRangeText: "INR 10k - 25k / mo",
      locations: [],
      locationsText: "Remote only",
      companyDetails: {
        name: "PGAGI",
        type: "Products & Services",
        description: "AI product startup",
      },
      expRange: { min: 0, max: 0.6 },
      sanitizedComment: "<p>Build software product features. Experience: 0-1 years.</p>",
      remoteType: "remote_only",
    },
    {
      _id: "6a60a5e71cee572677cf3850",
      publicUrl: "https://cutshort.io/job/Senior-Backend-example",
      headline: "Senior Backend Engineer",
      hiringForClient: false,
      companyDetails: { name: "Senior Product Co", type: "Product" },
      expRange: { min: 5, max: 10 },
      remoteType: "remote_only",
      locationsText: "Remote only",
    },
    {
      _id: "6a60a5e81cee572677cf3851",
      publicUrl: "https://cutshort.io/job/Fullstack-agency-example",
      headline: "Full Stack Developer",
      hiringForClient: true,
      companyDetails: { name: "Recruit Square", type: "Services" },
      expRange: { min: 2, max: 4 },
      remoteType: "remote_only",
      locationsText: "Remote only",
    },
  ];

  const parsed = parseCutshortVerifiedIndiaJobsFromHtml(
    makeCutshortHtml(jobs),
    "https://cutshort.io/jobs/remote-jobs",
  );

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, "SDE Internship (Next Js)");
  assert.equal(parsed[0].source, "CutshortVerifiedIndia");
  assert.equal(parsed[0].location, "Remote India");
  assert.match(parsed[0].description, /Experience: 0-0\.6 years/);
  assert.match(parsed[0].posted, /^\d{4}-\d{2}-\d{2}$/);
});

test("Himalayas parser keeps current-schema full-time India or worldwide junior engineering rows", () => {
  const now = Date.UTC(2026, 6, 26);
  const parsed = parseHimalayasJobsFromApi(
    {
      jobs: [
        {
          guid: "himalayas-1",
          title: "Junior Full Stack Engineer",
          companyName: "Remote Product Co",
          employmentType: "Full Time",
          seniority: ["Entry-level"],
          locationRestrictions: [],
          categories: ["React", "Node.js"],
          parentCategories: ["Engineering"],
          excerpt: "Build product features.",
          description: "React and Node role.",
          pubDate: now,
          applicationLink: "https://himalayas.app/jobs/junior-full-stack-engineer",
        },
        {
          guid: "himalayas-2",
          title: "Software Engineer",
          companyName: "India Remote Co",
          employmentType: "Full Time",
          seniority: ["Mid-level"],
          locationRestrictions: [{ alpha2: "IN", name: "India", slug: "india" }],
          categories: ["Python"],
          parentCategories: ["Engineering"],
          description: "Backend product engineering.",
          pubDate: now,
          applicationLink: "https://himalayas.app/jobs/software-engineer",
        },
        {
          guid: "himalayas-3",
          title: "Senior Backend Engineer",
          companyName: "Senior Co",
          employmentType: "Full Time",
          seniority: ["Senior"],
          locationRestrictions: [],
          parentCategories: ["Engineering"],
          description: "Senior backend role.",
          pubDate: now,
          applicationLink: "https://himalayas.app/jobs/senior-backend-engineer",
        },
        {
          guid: "himalayas-4",
          title: "Junior Product Designer",
          companyName: "Design Co",
          employmentType: "Full Time",
          seniority: ["Entry-level"],
          locationRestrictions: [],
          parentCategories: ["Design"],
          description: "Product design role.",
          pubDate: now,
          applicationLink: "https://himalayas.app/jobs/product-designer",
        },
        {
          guid: "himalayas-5",
          title: "Junior Software Engineer",
          companyName: "Part Time Co",
          employmentType: "Part Time",
          seniority: ["Entry-level"],
          locationRestrictions: [],
          parentCategories: ["Engineering"],
          description: "Software role.",
          pubDate: now,
          applicationLink: "https://himalayas.app/jobs/part-time-software",
        },
      ],
    },
    "HimalayasIndia",
  );

  assert.equal(parsed.length, 2);
  assert.deepEqual(
    parsed.map((job) => job.title),
    ["Junior Full Stack Engineer", "Software Engineer"],
  );
  assert.equal(parsed[0].location, "Worldwide");
  assert.equal(parsed[1].location, "India");
  assert.equal(parsed[0].source, "HimalayasIndia");
  assert.match(parsed[0].posted, /^2026-07-26$/);
});

test("Himalayas search URL uses the current filtered search endpoint", () => {
  const url = buildHimalayasSearchUrl("full stack engineer", {
    country: "IN",
    seniority: "Entry-level",
    page: 2,
  });

  assert.match(url, /^https:\/\/himalayas\.app\/jobs\/api\/search\?/);
  assert.match(url, /q=full\+stack\+engineer/);
  assert.match(url, /country=IN/);
  assert.match(url, /seniority=Entry-level/);
  assert.match(url, /employment_type=Full\+Time/);
  assert.match(url, /page=2/);
});
