const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildIndiaFirstSourceDefinitions,
  buildVerifiedJuniorBackupQueries,
  buildHimalayasSearchUrl,
  getVerifiedBoardBackupRejectionReason,
  parseJobicyJobsFromApi,
  parseCutshortVerifiedIndiaJobsFromHtml,
  parseHimalayasJobsFromApi,
  parseRemotiveJobsFromApi,
} = require("../frontend/lib/jobSources");

test("India-first source definitions prefer strict verified sources over broad discovery by default", () => {
  const original = process.env.INDIA_FIRST_INCLUDE_DISCOVERY_SOURCES;
  delete process.env.INDIA_FIRST_INCLUDE_DISCOVERY_SOURCES;

  const sources = buildIndiaFirstSourceDefinitions([
    {
      id: "source-routing-user",
      job_role: "Software Engineer",
      keywords: ["react", "node"],
      location: "India / Remote",
      experience_level: "0-4 years",
    },
  ]);
  const byName = Object.fromEntries(sources.map((source) => [source.name, source]));

  assert.equal(byName.HimalayasVerifiedIndia.enabled, true);
  assert.equal(byName.JobicyVerifiedIndia.enabled, true);
  assert.equal(byName.RemotiveVerifiedIndia.enabled, true);
  assert.equal(byName.WellfoundVerifiedResearch.enabled, true);
  assert.equal(byName.CutshortVerifiedIndia.enabled, true);
  assert.equal(byName.RemotiveIndia.enabled, false);
  assert.equal(byName.RemotiveIndia.disabledReason, "discovery_only_opt_in");
  assert.equal(byName.TheMuseIndia.enabled, false);

  if (original === undefined) {
    delete process.env.INDIA_FIRST_INCLUDE_DISCOVERY_SOURCES;
  } else {
    process.env.INDIA_FIRST_INCLUDE_DISCOVERY_SOURCES = original;
  }
});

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

function makeCutshortPageDataHtml(jobs) {
  const data = {
    props: {
      pageProps: {
        pageData: {
          jobs,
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

test("Cutshort parser supports current pageData jobs shape and company fallback", () => {
  const parsed = parseCutshortVerifiedIndiaJobsFromHtml(
    makeCutshortPageDataHtml([
      {
        _id: "6a7cb566d9f0ecab3009435e",
        publicUrl: "https://cutshort.io/job/Node-js-Developer-Gunpowder-Innovations-YRNMqE8N",
        headline: "Node.js Developer",
        hiringForClient: false,
        allSkills: ["NodeJS", "Javascript", "PostgreSQL"],
        locations: [],
        companyDetails: {
          type: "Services",
          description: "Developer tools product startup",
        },
        companyId: {
          name: "Gunpowder Innovations",
        },
        expRange: { min: 1, max: 3 },
        sanitizedComment: "<p>Build backend product APIs.</p>",
        remoteType: "remote_only",
        locationsText: "Remote only",
      },
      {
        _id: "6a72dc5771fb1750ad6dd99e",
        publicUrl: "https://cutshort.io/job/AI-ML-Engineer-Fresher-httpswwwicloudemscomvlog-rB8npqQg",
        headline: "AI/ML Engineer - Fresher",
        hiringForClient: false,
        companyDetails: {
          name: "httpswwwicloudemscomvlog",
          type: "Product",
        },
        expRange: { min: 0, max: 1 },
        sanitizedComment: "<p>AI internship.</p>",
        remoteType: "remote_only",
        locationsText: "Remote only",
      },
    ]),
    "https://cutshort.io/jobs/remote-jobs",
  );

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].company, "Gunpowder Innovations");
  assert.equal(parsed[0].location, "Remote India");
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
  assert.equal(parsed[0].location, "Worldwide Remote");
  assert.equal(parsed[1].location, "Remote India");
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

test("Himalayas parser only accepts senior rows when seniorities are explicitly requested", () => {
  const seniorJob = {
    guid: "himalayas-senior-1",
    title: "Senior Backend Engineer",
    companyName: "Remote Product Co",
    employmentType: "Full Time",
    seniority: ["Senior"],
    locationRestrictions: [{ alpha2: "IN", name: "India", slug: "india" }],
    categories: ["Python"],
    parentCategories: ["Engineering"],
    description: "Senior backend product engineering role.",
    pubDate: Date.UTC(2026, 6, 29),
    applicationLink: "https://himalayas.app/jobs/senior-backend-engineer",
  };

  assert.equal(parseHimalayasJobsFromApi({ jobs: [seniorJob] }).length, 0);

  const parsed = parseHimalayasJobsFromApi({ jobs: [seniorJob] }, "HimalayasIndia", {
    allowedSeniorities: ["Senior", "Lead", "Staff", "Principal"],
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, "Senior Backend Engineer");
  assert.equal(parsed[0].source_seniority, "Senior");
});

test("Jobicy parser normalizes remote board rows with level and salary evidence", () => {
  const parsed = parseJobicyJobsFromApi(
    {
      jobs: [
        {
          id: 101,
          url: "https://jobicy.com/jobs/software-engineer",
          jobTitle: "Software Engineer",
          companyName: "Remote Product Co",
          jobGeo: "India",
          jobIndustry: "dev",
          jobType: "full-time",
          jobLevel: "Entry-level",
          jobDescription: "<p>Build React and Node product features.</p>",
          pubDate: "2026-07-28T08:00:00+00:00",
          salaryMin: 20000,
          salaryMax: 40000,
          salaryCurrency: "USD",
        },
      ],
    },
    "JobicyVerifiedIndia",
  );

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].source, "JobicyVerifiedIndia");
  assert.equal(parsed[0].location, "Remote India");
  assert.equal(parsed[0].salary, "USD20000 - USD40000");
  assert.match(parsed[0].description, /Level: Entry-level/);
});

test("Remotive parser normalizes remote board rows with source metadata", () => {
  const parsed = parseRemotiveJobsFromApi(
    {
      jobs: [
        {
          id: 202,
          url: "https://remotive.com/remote-jobs/software-dev/junior-backend",
          title: "Junior Backend Engineer",
          company_name: "Remote API Co",
          candidate_required_location: "Worldwide",
          category: "Software Development",
          job_type: "full_time",
          salary: "$20k - $50k",
          description: "<p>Build APIs with Python.</p>",
          publication_date: "2026-07-28T09:00:00",
        },
      ],
    },
    "RemotiveVerifiedIndia",
  );

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].source, "RemotiveVerifiedIndia");
  assert.equal(parsed[0].location, "Worldwide Remote");
  assert.match(parsed[0].description, /Category: Software Development/);
});

test("verified board backup gate accepts only fresh junior remote software rows", () => {
  const user = {
    id: "board-backup-user",
    job_role: "Software Engineer",
    keywords: ["software engineer", "react", "node", "api"],
    location: "India / Remote",
    experience_level: "0-4 years",
  };
  const now = new Date().toISOString();
  const job = {
    id: "jobicyverifiedindia-101",
    title: "Software Engineer",
    company: "Remote Product Co",
    location: "Remote India",
    source: "JobicyVerifiedIndia",
    url: "https://jobicy.com/jobs/software-engineer",
    description:
      "Level: Entry-level. 1-3 years experience building React, Node, and API product features.",
    posted: now,
  };

  assert.equal(getVerifiedBoardBackupRejectionReason(job, [user]), "");
  assert.equal(
    getVerifiedBoardBackupRejectionReason({ ...job, source: "Jobicy" }, [user]),
    "unverified_source",
  );
  assert.equal(
    getVerifiedBoardBackupRejectionReason({ ...job, posted: "2026-06-01" }, [user]),
    "freshness",
  );
  assert.equal(
    getVerifiedBoardBackupRejectionReason(
      { ...job, title: "Senior Backend Engineer", description: "5+ years experience." },
      [user],
    ),
    "junior_proof",
  );
  assert.equal(
    getVerifiedBoardBackupRejectionReason({ ...job, company: "httpswwwicloudemscomvlog" }, [user]),
    "company_name",
  );
  assert.equal(
    getVerifiedBoardBackupRejectionReason({ ...job, company: "Jobgether" }, [user]),
    "company_name",
  );
});

test("verified junior backup query expansion covers core software-family roles", () => {
  const queries = buildVerifiedJuniorBackupQueries(["backend engineer"], [
    {
      id: "backend-user",
      job_role: "Backend Engineer",
      keywords: ["backend", "node", "api"],
      location: "India / Remote",
      experience_level: "0-4 years",
    },
  ]);

  assert.ok(queries.includes("junior backend engineer"));
  assert.ok(queries.includes("junior frontend engineer"));
  assert.ok(queries.includes("junior full stack engineer"));
  assert.ok(queries.includes("software engineer i"));
});

test("verified junior backup queries prioritize the selected software-family lane", () => {
  const makeUser = (role, keywords = []) => ({
    id: role.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    job_role: role,
    keywords,
    location: "India / Remote",
    experience_level: "0-4 years",
  });

  const backendQueries = buildVerifiedJuniorBackupQueries([], [
    makeUser("Backend Engineer", ["node", "api"]),
  ]);
  const fullStackQueries = buildVerifiedJuniorBackupQueries([], [
    makeUser("Full Stack Engineer", ["react", "node"]),
  ]);
  const frontendQueries = buildVerifiedJuniorBackupQueries([], [
    makeUser("Frontend Engineer", ["react", "next.js"]),
  ]);

  assert.equal(backendQueries[0], "junior backend engineer");
  assert.equal(fullStackQueries[0], "junior full stack engineer");
  assert.equal(frontendQueries[0], "junior frontend engineer");
});
