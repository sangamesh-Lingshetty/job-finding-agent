const test = require("node:test");
const assert = require("node:assert/strict");

const {
  COMPANY_REGISTRY_DECISIONS,
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  greenhouseDetailPriority,
  isApprovedRegistryCompany,
  isRadarCandidate,
  isStartupRadarCompany,
  normalizeAshbyJob,
  normalizeGreenhouseJob,
  normalizeKulaJob,
  normalizeOracleCloudJob,
  normalizePyjamaHrJob,
  normalizeRipplingJob,
  parseGreenhouseHostedBoardJobs,
  parseKulaJobLinks,
  parseRipplingJobLinks,
} = require("../frontend/lib/sources/productCompanyRadar");

const company = {
  name: "Verified Global Company",
  atsSlug: "verified-global-company",
  registryStatus: "keep_watch",
  indiaHiring: "verified",
  remotePolicy: "india_or_global_ok",
};

test("Greenhouse uses first_published instead of updated_at for freshness", () => {
  const job = normalizeGreenhouseJob(company, {
    id: 42,
    title: "QA Engineer I",
    location: { name: "Remote, India" },
    content: "Build and maintain product quality.",
    first_published: "2026-07-02T00:24:10-04:00",
    updated_at: "2026-07-16T10:26:52-04:00",
  });

  assert.equal(job.posted, "2026-07-02");
});

test("ProductCompanyRadar keeps Pitney Bowes as a verified India Workday producer", () => {
  const pitney = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Pitney Bowes");

  assert.ok(pitney);
  assert.equal(pitney.atsType, "workday");
  assert.equal(pitney.atsSlug, "pitneybowes.wd1.myworkdayjobs.com|pitneybowes|pbcareers");
  assert.equal(pitney.registryStatus, "keep_watch");
  assert.equal(pitney.indiaHiring, "verified");
  assert.equal(pitney.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS["Pitney Bowes"], {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes Everis from Open Web Radar only as an India-verified Ashby source", () => {
  const everis = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Everis");

  assert.ok(everis);
  assert.equal(everis.atsType, "ashby");
  assert.equal(everis.atsSlug, "everis");
  assert.equal(everis.registryStatus, "keep_watch");
  assert.equal(everis.indiaHiring, "verified");
  assert.equal(everis.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS.Everis, {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes Pavago from official Workable proof with strict India policy", () => {
  const pavago = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Pavago");

  assert.ok(pavago);
  assert.equal(pavago.atsType, "workable");
  assert.equal(pavago.atsSlug, "pavago");
  assert.deepEqual(pavago.workableSearchTerms, ["Full Stack Engineer", "Software Engineer"]);
  assert.equal(pavago.registryStatus, "keep_watch");
  assert.equal(pavago.indiaHiring, "verified");
  assert.equal(pavago.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS.Pavago, {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes Crop.photo from exact public Workable JSON-LD proof", () => {
  const cropPhoto = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Crop.photo");

  assert.ok(cropPhoto);
  assert.equal(cropPhoto.atsType, "official_jsonld");
  assert.equal(
    cropPhoto.atsSlug,
    "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
  );
  assert.equal(cropPhoto.registryStatus, "keep_watch");
  assert.equal(cropPhoto.indiaHiring, "verified");
  assert.equal(cropPhoto.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS["Crop.photo"], {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes Benchmark Construction Technology from official Rippling proof", () => {
  const benchmark = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Benchmark Construction Technology");

  assert.ok(benchmark);
  assert.equal(benchmark.atsType, "rippling");
  assert.equal(benchmark.atsSlug, "benchmark-construction-technology");
  assert.equal(benchmark.careersUrl, "https://ats.rippling.com/benchmark-construction-technology/jobs");
  assert.equal(benchmark.registryStatus, "keep_watch");
  assert.equal(benchmark.indiaHiring, "verified");
  assert.equal(benchmark.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS["Benchmark Construction Technology"], {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes Merkle Science from API company backtrace only as India-verified Lever watch", () => {
  const merkle = PRODUCT_COMPANY_WATCHLIST.find((row) => row.name === "Merkle Science");

  assert.ok(merkle);
  assert.equal(merkle.atsType, "lever");
  assert.equal(merkle.atsSlug, "merklescience");
  assert.equal(merkle.careersUrl, "https://jobs.lever.co/merklescience");
  assert.equal(merkle.registryStatus, "keep_watch");
  assert.equal(merkle.indiaHiring, "verified");
  assert.equal(merkle.remotePolicy, "india_only_until_verified");
  assert.deepEqual(COMPANY_REGISTRY_DECISIONS["Merkle Science"], {
    status: "keep_watch",
    indiaHiring: "verified",
    remotePolicy: "india_only_until_verified",
  });
});

test("ProductCompanyRadar promotes only safe supply-memory producers from the first bridge batch", () => {
  const expected = new Map([
    ["Salesforce", ["workday", "salesforce.wd12.myworkdayjobs.com|salesforce|External_Career_Site"]],
    ["Mem0", ["ashby", "mem0"]],
    ["Meraki-Labs", ["ashby", "Meraki-Labs"]],
    ["Kaseya", ["greenhouse", "kaseya"]],
    ["GoGuardian", ["greenhouse", "goguardian"]],
    ["Tazapay", ["freshteam", "tazapay.freshteam.com"]],
  ]);

  for (const [name, [atsType, atsSlug]] of expected) {
    const row = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === name);

    assert.ok(row, `${name} should exist`);
    assert.equal(row.atsType, atsType);
    assert.equal(row.atsSlug, atsSlug);
    assert.equal(row.registryStatus, "keep_watch");
    assert.equal(row.indiaHiring, "verified");
    assert.equal(row.remotePolicy, "india_only_until_verified");
    assert.equal(isApprovedRegistryCompany(row), true);
  }

  assert.equal(
    PRODUCT_COMPANY_WATCHLIST.some((company) => company.name === "Smart Working Solutions"),
    false,
  );
});

test("PyjamaHR jobs normalize official India remote detail data", () => {
  const job = normalizePyjamaHrJob(
    { name: "DwellFi", atsSlug: "dwell", registryStatus: "candidate", indiaHiring: "verified" },
    {
      id: 350829,
      slug: "ai-platform-engineer",
      title: "AI Platform Engineer (India - Remote)",
      description: "<p>Build FastAPI systems with 1+ years backend experience.</p>",
      workplace_type: "REMOTE",
      country: "India",
      location: "India",
      department_name: "Engineering",
      min_experience: 1,
      max_experience: 8,
      skill: ["fastapi", "python", "llm"],
      created_at: "2026-04-28T08:51:55.712058+05:30",
      job_type: "FULLTIME",
    },
  );

  assert.equal(job.id, "radar-pyjamahr-dwell-350829");
  assert.equal(job.title, "AI Platform Engineer (India - Remote)");
  assert.equal(job.location, "REMOTE, India, India");
  assert.equal(job.url, "https://jobs.pyjamahr.com/dwell/ai-platform-engineer");
  assert.equal(job.posted, "2026-04-28");
  assert.match(job.description, /1\+ years backend experience/);
  assert.match(job.description, /fastapi, python, llm/);
});

test("ProductCompanyRadar fetches PyjamaHR company jobs from official API rows", async () => {
  const originalFetch = global.fetch;
  const urls = [];

  global.fetch = async (url) => {
    urls.push(String(url));

    if (String(url).includes("/api/career/jobs/")) {
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            results: [
              {
                id: 1,
                slug: "python-developer",
                title: "Python Developer",
                description: "<p>Remote India backend role for 0 - 5 years.</p>",
                workplace_type: "REMOTE",
                country: "India",
                location: "Bengaluru",
                min_experience: 0,
                max_experience: 5,
                created_at: "2026-08-18T10:00:00+05:30",
              },
            ],
            next: null,
          }),
      };
    }

    return {
      ok: true,
      text: async () => "<html></html>",
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "HeadRun Technologies",
      atsType: "pyjamahr",
      atsSlug: "headrun-technologies",
      careersUrl: "https://jobs.pyjamahr.com/headrun-technologies",
      registryStatus: "candidate",
      indiaHiring: "verified",
    });

    assert.equal(urls[0], "https://jobs.pyjamahr.com/api/career/jobs/?company_slug=headrun-technologies&page=1");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].source, "ProductCompanyRadar");
    assert.equal(jobs[0].company, "HeadRun Technologies");
    assert.equal(jobs[0].posted, "2026-08-18");
    assert.equal(jobs[0].url, "https://jobs.pyjamahr.com/headrun-technologies/python-developer");
  } finally {
    global.fetch = originalFetch;
  }
});

test("Greenhouse preserves late requirements text for junior experience signals", () => {
  const job = normalizeGreenhouseJob(company, {
    id: 43,
    title: "Software Engineer, Apps",
    location: { name: "Bengaluru" },
    content: `${"Product intro. ".repeat(340)} 6+ months of experience building mobile apps with React Native.`,
    first_published: "2026-07-13T09:06:33-04:00",
  });

  assert.match(job.description, /6\+ months of experience/);
});

test("Greenhouse detail enrichment prioritizes India and only open global remote roles", () => {
  const indiaJob = {
    id: 1,
    title: "Software Engineer I",
    location: { name: "Remote, India" },
    content: "Build backend services.",
  };
  const worldwideJob = {
    id: 2,
    title: "Software Engineer",
    location: { name: "Remote" },
    content: "Work from anywhere with no country restriction.",
  };
  const usOnlyJob = {
    id: 3,
    title: "Software Engineer",
    location: { name: "Remote, United States" },
    content: "US applicants only.",
  };

  assert.equal(greenhouseDetailPriority(company, indiaJob), 0);
  assert.equal(greenhouseDetailPriority(company, worldwideJob), 1);
  assert.equal(greenhouseDetailPriority(company, usOnlyJob), null);
});

test("Greenhouse inspects unknown-location engineering roles for verified India companies", () => {
  const unknownLocationJob = {
    id: 4,
    title: "Full Stack Engineer, Billing",
    location: { name: "N/A" },
  };
  const usOnlyJob = {
    id: 5,
    title: "Full Stack Engineer, Identity",
    location: { name: "US-Remote" },
  };

  assert.equal(greenhouseDetailPriority(company, unknownLocationJob), 2);
  assert.equal(greenhouseDetailPriority(company, usOnlyJob), null);
});

test("Greenhouse fetch uses light list before selected job details", async () => {
  const originalFetch = global.fetch;
  const urls = [];

  global.fetch = async (url) => {
    urls.push(String(url));

    if (String(url).endsWith("/jobs")) {
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            jobs: [
              {
                id: 123,
                title: "Full Stack Engineer, Billing",
                location: { name: "N/A" },
                absolute_url: "https://example.com/jobs/123",
              },
              {
                id: 456,
                title: "Recruiter",
                location: { name: "Remote, India" },
                absolute_url: "https://example.com/jobs/456",
              },
            ],
          }),
      };
    }

    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          id: 123,
          title: "Full Stack Engineer, Billing",
          location: { name: "Remote" },
          absolute_url: "https://example.com/jobs/123",
          content: "Build billing APIs for a global remote engineering team.",
          first_published: "2026-07-22T00:00:00-04:00",
        }),
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      ...company,
      atsType: "greenhouse",
      atsSlug: "example-company",
    });

    assert.equal(urls[0], "https://boards-api.greenhouse.io/v1/boards/example-company/jobs");
    assert.equal(urls.some((url) => url.includes("content=true")), false);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Full Stack Engineer, Billing");
    assert.equal(jobs[0].posted, "2026-07-22");
  } finally {
    global.fetch = originalFetch;
  }
});

test("Greenhouse fetch falls back to first_published list rows when details fail", async () => {
  const originalFetch = global.fetch;
  const urls = [];

  global.fetch = async (url) => {
    urls.push(String(url));

    if (String(url).endsWith("/jobs")) {
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            jobs: [
              {
                id: 789,
                title: "Software Engineer, Intern",
                location: { name: "Bengaluru" },
                absolute_url: "https://example.com/jobs/789",
                first_published: "2026-07-28T00:00:00-04:00",
                updated_at: "2026-07-29T00:00:00-04:00",
              },
            ],
          }),
      };
    }

    throw new Error("detail timeout");
  };

  try {
    const jobs = await fetchCompanyJobs({
      ...company,
      atsType: "greenhouse",
      atsSlug: "example-company",
    });

    assert.equal(urls.length, 2);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Software Engineer, Intern");
    assert.equal(jobs[0].posted, "2026-07-28");
  } finally {
    global.fetch = originalFetch;
  }
});

test("Greenhouse hosted board parser reads Remix job payload with published dates", () => {
  const html = `<html><body><script>window.__remixContext = ${JSON.stringify({
    state: {
      loaderData: {
        "routes/$url_token": {
          jobPosts: {
            data: [
              {
                id: 613,
                title: "Software Engineer I",
                location: "Remote - India",
                absolute_url: "https://job-boards.greenhouse.io/example/jobs/613",
                published_at: "2026-08-12T08:30:00-04:00",
                updated_at: "2026-08-13T08:30:00-04:00",
                department: { name: "Engineering" },
              },
            ],
          },
        },
      },
    },
  })};</script></body></html>`;

  const jobs = parseGreenhouseHostedBoardJobs(html);

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, "Software Engineer I");
  assert.equal(jobs[0].location, "Remote - India");
  assert.equal(jobs[0].first_published, "2026-08-12T08:30:00-04:00");
  assert.match(jobs[0].content, /Engineering/);
});

test("Ashby preserves the source workplace type for India location labeling", () => {
  const job = normalizeAshbyJob(company, {
    id: "skylo-hybrid",
    title: "Senior QA Engineer",
    location: "Bangalore, India",
    workplaceType: "Hybrid",
    descriptionPlain: "Validate cloud applications.",
    publishedAt: "2026-07-16T06:36:02.742+00:00",
  });

  assert.equal(job.location, "Bangalore, India, Hybrid");
  assert.equal(job.posted, "2026-07-16");
});

test("Ashby preserves secondary location objects instead of stringifying them", () => {
  const job = normalizeAshbyJob(company, {
    id: "outmarket-india",
    title: "Software Engineer",
    location: "Remote US",
    secondaryLocations: [
      {
        location: "Remote India",
        address: {
          postalAddress: {
            addressCountry: "India",
          },
        },
      },
    ],
    workplaceType: "Remote",
    descriptionPlain: "1 to 3 years of software engineering experience.",
    publishedAt: "2026-07-20T06:36:02.742+00:00",
  });

  assert.equal(job.location, "Remote US, Remote India, India, Remote");
  assert.doesNotMatch(job.location, /\[object Object\]/);
});

test("Workday source expands software searches and dedupes repeated postings", async () => {
  const originalFetch = global.fetch;
  const searches = [];

  global.fetch = async (_url, options = {}) => {
    if (options.method !== "POST") {
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            jobPostingInfo: {
              title: "Software Engineer I",
              location: "Bengaluru, India",
              postedOn: "Posted Today",
              jobReqId: "JR1",
              externalUrl: "https://example.wd5.myworkdayjobs.com/External/job/Software-Engineer-I_JR1",
              jobDescription: "Entry-level product engineering role for early-career software engineers.",
            },
          }),
      };
    }

    const body = JSON.parse(options.body);
    searches.push(body.searchText);

    const jobPostingsBySearch = {
      "": [
        {
          externalPath: "/job/India-General-Role_JR0",
          title: "General Operations Associate",
          locationsText: "Bengaluru, India",
          postedOn: "Posted Today",
        },
      ],
      "software engineer": [
        {
          externalPath: "/job/Software-Engineer-I_JR1",
          title: "Software Engineer I",
          locationsText: "Bengaluru, India",
          postedOn: "Posted Today",
        },
      ],
      "associate software engineer": [
        {
          externalPath: "/job/Software-Engineer-I_JR1",
          title: "Associate Software Engineer",
          locationsText: "Bengaluru, India",
          postedOn: "Posted Today",
        },
      ],
    };

    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          jobPostings: jobPostingsBySearch[body.searchText] || [],
        }),
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "Example Workday",
      atsType: "workday",
      atsSlug: "example.wd5.myworkdayjobs.com|example|External",
      careersUrl: "https://example.com/careers",
      registryStatus: "keep_watch",
      indiaHiring: "verified",
      remotePolicy: "india_or_global_ok",
    });

    assert.ok(searches.includes(""));
    assert.ok(searches.includes("software engineer"));
    assert.ok(searches.includes("associate software engineer"));
    assert.equal(jobs.filter((job) => job.url.endsWith("/job/Software-Engineer-I_JR1")).length, 1);
    assert.match(jobs.find((job) => job.title === "Software Engineer I").description, /Entry-level product engineering/);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Oracle Cloud CE preserves direct job fields for India junior roles", () => {
  const job = normalizeOracleCloudJob(
    {
      ...company,
      name: "Vertiv Group",
      atsSlug: "egup.fa.us2.oraclecloud.com|CX",
    },
    {
      Id: "20277203",
      Title: "Associate Engineer Software",
      PostedDate: "2026-07-20",
      PrimaryLocation: "Pune, India",
      PrimaryLocationCountry: "IN",
      ShortDescriptionStr: "Build BIM software in C# and Visual Studio.",
    },
  );

  assert.equal(job.title, "Associate Engineer Software");
  assert.equal(job.location, "Pune, India");
  assert.equal(job.posted, "2026-07-20");
  assert.equal(
    job.url,
    "https://egup.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/20277203",
  );
  assert.match(job.description, /BIM software/);
});

test("Oracle Cloud CE source expands software searches and dedupes repeated requisitions", async () => {
  const originalFetch = global.fetch;
  const searches = [];

  global.fetch = async (_url) => {
    const url = String(_url);
    const keyword = decodeURIComponent(url.match(/keyword=([^&]+)/)?.[1] || "");
    searches.push(keyword);

    const requisitionsBySearch = {
      "software engineer": [
        {
          Id: "20277203",
          Title: "Associate Engineer Software",
          PostedDate: "2026-07-20",
          PrimaryLocation: "Pune, India",
          PrimaryLocationCountry: "IN",
          ShortDescriptionStr: "Build BIM software in C# and Visual Studio.",
        },
      ],
      "associate software engineer": [
        {
          Id: "20277203",
          Title: "Associate Engineer Software",
          PostedDate: "2026-07-20",
          PrimaryLocation: "Pune, India",
          PrimaryLocationCountry: "IN",
          ShortDescriptionStr: "Duplicate from a second search term.",
        },
      ],
    };

    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          items: [
            {
              requisitionList: requisitionsBySearch[keyword] || [],
            },
          ],
        }),
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "Example Oracle",
      atsType: "oracle_cloud",
      atsSlug: "egup.fa.us2.oraclecloud.com|CX",
      careersUrl: "https://example.com/careers",
      registryStatus: "keep_watch",
      indiaHiring: "verified",
      remotePolicy: "india_only_until_verified",
    });

    assert.ok(searches.includes("software engineer"));
    assert.ok(searches.includes("associate software engineer"));
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Associate Engineer Software");
  } finally {
    global.fetch = originalFetch;
  }
});

test("Rippling board parsing extracts exact company job detail links", () => {
  const links = parseRipplingJobLinks(
    {
      name: "OneOrigin",
      atsType: "rippling",
      atsSlug: "oneorigin",
    },
    `
      <a href="/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc">Full-Stack Engineer</a>
      <a href="https://ats.rippling.com/oneorigin/jobs/ea975b38-e07b-42ca-89c1-862b04d41ecd">Sales</a>
      <a href="https://ats.rippling.com/otherco/jobs/11111111-1111-1111-1111-111111111111">Wrong company</a>
    `,
    "https://ats.rippling.com/oneorigin/jobs",
  );

  assert.deepEqual(links, [
    "https://ats.rippling.com/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc",
    "https://ats.rippling.com/oneorigin/jobs/ea975b38-e07b-42ca-89c1-862b04d41ecd",
  ]);
});

test("Rippling detail normalization keeps real city location and does not invent remote", () => {
  const job = normalizeRipplingJob(
    {
      ...company,
      name: "OneOrigin",
      atsType: "rippling",
      atsSlug: "oneorigin",
      careersUrl: "https://ats.rippling.com/oneorigin/jobs",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    },
    `
      <html>
        <head><title>Full-Stack Engineer: AI-Augmented Development & Code Intelligence</title></head>
        <body>
          <h1>Full-Stack Engineer: AI-Augmented Development & Code Intelligence</h1>
          <p>Role Overview:</p>
          <p>Build and ship full-stack features across React/Next.js, Node.js/Python, APIs, Postgres, and cloud services.</p>
          <button>Apply now</button>
          <div>OneValue</div>
          <div>Bengaluru, India</div>
          <footer>Terms of service Privacy Cookies Powered by Rippling</footer>
        </body>
      </html>
    `,
    "https://ats.rippling.com/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc",
  );

  assert.equal(job.title, "Full-Stack Engineer: AI-Augmented Development & Code Intelligence");
  assert.equal(job.location, "Bengaluru, India");
  assert.match(job.description, /React\/Next\.js/);
  assert.equal(job.source, "ProductCompanyRadar");
  assert.equal(job.company_registry_status, "watch");
  assert.equal(isRadarCandidate(job), true);
});

test("Rippling detail normalization reads official embedded job date and locations", () => {
  const nextData = {
    props: {
      pageProps: {
        jobPost: {
          uuid: "98e48119-9bff-476e-954a-bff1baaef93d",
          name: "Software Engineer - AI Platform (India)",
          createdOn: "2026-02-05T13:56:05.135000-08:00",
          workLocations: ["Hybrid (Bengaluru, Karnataka, IN)"],
          description: {
            company: "<p>Build AI platform features with Python and production services.</p>",
            requirements: "<p>3+ years of production software engineering experience.</p>",
          },
        },
      },
    },
  };

  const job = normalizeRipplingJob(
    {
      ...company,
      name: "Genios AI",
      atsType: "rippling",
      atsSlug: "genios-ai",
      careersUrl: "https://ats.rippling.com/genios-ai/jobs",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    },
    `
      <html>
        <head><title>Fallback title</title></head>
        <body>
          <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script>
        </body>
      </html>
    `,
    "https://ats.rippling.com/genios-ai/jobs/98e48119-9bff-476e-954a-bff1baaef93d",
  );

  assert.equal(job.title, "Software Engineer - AI Platform (India)");
  assert.equal(job.location, "Hybrid (Bengaluru, Karnataka, IN)");
  assert.equal(job.posted, "2026-02-05");
  assert.match(job.description, /Build AI platform features/);
});

test("Rippling detail normalization does not treat generic onsite benefit text as location", () => {
  const job = normalizeRipplingJob(
    {
      name: "myKaarma",
      atsType: "rippling",
      atsSlug: "mykaarma",
      careersUrl: "https://ats.rippling.com/mykaarma/jobs",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    },
    `
      <h1>Implementation Consultant</h1>
      <p>Enjoy dog-friendly offices and unlimited snacks or refreshments onsite.</p>
      <p>Work closely with customer teams on deployment workflows.</p>
    `,
    "https://ats.rippling.com/mykaarma/jobs/a4c9ab93-8b05-4eaa-821b-5ef67b6f1534",
  );

  assert.equal(job.location, "");
});

test("Rippling fetch uses board HTML then detail pages", async () => {
  const originalFetch = global.fetch;
  const urls = [];

  global.fetch = async (url) => {
    urls.push(String(url));

    if (String(url) === "https://ats.rippling.com/oneorigin/jobs") {
      return {
        ok: true,
        url: String(url),
        text: async () => `
          <a href="/oneorigin/jobs/417c0be7-f2d4-4655-8d82-6415bac6cadc">Full-Stack Engineer</a>
          <a href="/oneorigin/jobs/ea975b38-e07b-42ca-89c1-862b04d41ecd">Sales Executive</a>
        `,
      };
    }

    if (String(url).includes("417c0be7")) {
      return {
        ok: true,
        url: String(url),
        text: async () => `
          <h1>Full-Stack Engineer</h1>
          <p>Build product features with React, Node.js, and Python.</p>
          <p>OneValue</p>
          <p>Bengaluru, India</p>
        `,
      };
    }

    return {
      ok: true,
      url: String(url),
      text: async () => `
        <h1>Sales Executive - Solutions Services</h1>
        <p>Own enterprise sales outreach.</p>
        <p>OneRev</p>
        <p>Scottsdale, AZ</p>
      `,
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "OneOrigin",
      atsType: "rippling",
      atsSlug: "oneorigin",
      careersUrl: "https://ats.rippling.com/oneorigin/jobs",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    });

    assert.equal(urls[0], "https://ats.rippling.com/oneorigin/jobs");
    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].title, "Full-Stack Engineer");
    assert.equal(jobs[0].location, "Bengaluru, India");
    assert.equal(isRadarCandidate(jobs[0]), true);
    assert.equal(isRadarCandidate(jobs[1]), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("official company static jobs require exact official URL and page evidence", async () => {
  const originalFetch = global.fetch;
  const urls = [];
  const today = new Date().toISOString().slice(0, 10);

  global.fetch = async (url) => {
    urls.push(String(url));

    if (String(url) === "https://careers.gravity.example/") {
      return {
        ok: true,
        url: String(url),
        text: async () => "<a href=\"/jobs/full-stack-developer\">Full Stack Developer</a>",
      };
    }

    if (String(url) === "https://careers.gravity.example/jobs/full-stack-developer") {
      return {
        ok: true,
        url: String(url),
        text: async () => `
          <h1>Full Stack Developer</h1>
          <p>1-3 years experience building React, Python, and agent workflows.</p>
          <p>Bengaluru or Work From Home</p>
        `,
      };
    }

    throw new Error(`Unexpected URL ${url}`);
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "Gravity AI",
      atsType: "official_jsonld",
      atsSlug: "https://careers.gravity.example/",
      careersUrl: "https://careers.gravity.example/",
      officialHosts: ["careers.gravity.example"],
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
      officialStaticJobs: [
        {
          title: "Full Stack Developer",
          url: "https://careers.gravity.example/jobs/full-stack-developer",
          location: "Bengaluru, India / Work From Home",
          posted: today,
          employmentType: "Full-time",
          requiredEvidence: ["1-3 years", "Work From Home"],
          description:
            "Build product features with React and Python. 1-3 years experience. Bengaluru or Work From Home.",
          freshnessEvidence: "Verified board discovery from the same role.",
        },
        {
          title: "External Role",
          url: "https://untrusted.example/jobs/external-role",
          location: "Remote India",
          posted: today,
        },
      ],
    });

    assert.equal(urls.includes("https://untrusted.example/jobs/external-role"), false);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Full Stack Developer");
    assert.equal(jobs[0].location, "Bengaluru, India / Work From Home");
    assert.equal(jobs[0].posted, today);
    assert.match(jobs[0].description, /Freshness evidence/);
    assert.equal(isRadarCandidate(jobs[0]), true);
  } finally {
    global.fetch = originalFetch;
  }
});

test("official JSON-LD fetch reads exact public Workable job pages", async () => {
  const originalFetch = global.fetch;
  const today = new Date().toISOString().slice(0, 10);
  const url =
    "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo";

  global.fetch = async (requestedUrl) => {
    assert.equal(String(requestedUrl), url);
    return {
      ok: true,
      url,
      text: async () => `
<!doctype html>
<script type="application/ld+json">
{
  "@context": "https://schema.org/",
  "@type": "JobPosting",
  "title": "Software Developer",
  "description": "Build product features with React and Node. 1-3 years experience.",
  "identifier": {"@type": "PropertyValue", "name": "id", "value": "job-1"},
  "datePosted": "${today}T08:00:00.000Z",
  "employmentType": "FULL_TIME",
  "hiringOrganization": {"@type": "Organization", "name": "Crop.photo"},
  "jobLocationType": "TELECOMMUTE",
  "applicantLocationRequirements": {"@type": "Country", "name": "India"},
  "url": "${url}"
}
</script>`,
    };
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "Crop.photo",
      atsType: "official_jsonld",
      atsSlug: url,
      careersUrl: url,
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
    });

    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Software Developer");
    assert.equal(jobs[0].company, "Crop.photo");
    assert.equal(jobs[0].location, "Remote / India");
    assert.equal(jobs[0].posted, today);
    assert.equal(jobs[0].url, url);
    assert.equal(isRadarCandidate(jobs[0]), true);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Workable fetch enriches backtraced role titles through official jobs markdown", async () => {
  const originalFetch = global.fetch;
  const urls = [];

  global.fetch = async (url) => {
    const value = String(url);
    urls.push(value);

    if (value === "https://apply.workable.com/api/v3/accounts/pavago/jobs") {
      return {
        ok: true,
        text: async () => JSON.stringify({ results: [] }),
      };
    }

    if (value.startsWith("https://apply.workable.com/pavago/jobs.md?")) {
      return {
        ok: true,
        text: async () => `
# Pavago - All Open Positions

| Title | Department | Location | Type | Salary | Posted | Details |
|-------|-----------|----------|------|--------|--------|---------|
| Full Stack Engineer | Engineering | India (Remote) | full | \u2014 | 2026-08-13 | [View](https://apply.workable.com/pavago/jobs/view/1211997C46.md) |
| LinkedIn Ads Specialist | Marketing | India (Remote) | full | \u2014 | 2026-08-13 | [View](https://apply.workable.com/pavago/jobs/view/401D66B6ED.md) |
`,
      };
    }

    if (value === "https://apply.workable.com/pavago/jobs/view/1211997C46.md") {
      return {
        ok: true,
        text: async () => `
# Full Stack Engineer

> Pavago \u00b7 India (Remote) \u00b7 \u2014 \u00b7 Posted 2026-08-13

**Workplace:** remote

**Department:** Engineering

## Description

Build Next.js, React, and Python systems for remote India teams. 1-3 years of software engineering experience.

## Apply

[Apply at Pavago](https://apply.workable.com/pavago/j/1211997C46/apply)
`,
      };
    }

    throw new Error(`Unexpected URL ${value}`);
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "Pavago",
      atsType: "workable",
      atsSlug: "pavago",
      careersUrl: "https://apply.workable.com/pavago/",
      registryStatus: "watch",
      indiaHiring: "possible",
      remotePolicy: "india_only_until_verified",
      workableSearchTerms: ["Full Stack Engineer"],
    });

    assert.equal(urls[0], "https://apply.workable.com/api/v3/accounts/pavago/jobs");
    assert.equal(urls.some((url) => url.startsWith("https://apply.workable.com/pavago/jobs.md?")), true);
    assert.equal(urls.includes("https://apply.workable.com/pavago/jobs/view/1211997C46.md"), true);
    assert.equal(urls.includes("https://apply.workable.com/pavago/jobs/view/401D66B6ED.md"), false);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Full Stack Engineer");
    assert.equal(jobs[0].location, "India (Remote)");
    assert.equal(jobs[0].posted, "2026-08-13");
    assert.equal(jobs[0].url, "https://apply.workable.com/pavago/j/1211997C46/apply");
    assert.match(jobs[0].description, /1-3 years/);
    assert.equal(isRadarCandidate(jobs[0]), true);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Kula parser keeps listed roles and explicit backtraced role ids", () => {
  const links = parseKulaJobLinks(
    {
      name: "SaaS Labs",
      atsType: "kula",
      atsSlug: "saas-labs",
      kulaJobIds: ["51723"],
    },
    `
      <a href="/saas-labs/25493/">Apply Now</a>
      <a href="https://careers.kula.ai/saas-labs/25538/">Apply Now</a>
      <a href="/other-company/11111/">Wrong company</a>
    `,
    "https://careers.kula.ai/saas-labs",
  );

  assert.deepEqual(links.sort(), [
    "https://careers.kula.ai/saas-labs/25493",
    "https://careers.kula.ai/saas-labs/25538",
    "https://careers.kula.ai/saas-labs/51723",
  ]);
});

test("Kula direct board jobs normalize through ProductCompanyRadar gates", async () => {
  const originalFetch = global.fetch;
  const today = new Date().toISOString().slice(0, 10);

  global.fetch = async (url) => {
    const value = String(url);

    if (value === "https://careers.kula.ai/saas-labs") {
      return {
        ok: true,
        url: value,
        text: async () => '<a href="/saas-labs/25493/">Apply Now</a>',
      };
    }

    if (value === "https://careers.kula.ai/saas-labs/25493") {
      return {
        ok: true,
        url: value,
        text: async () => `
          <html>
            <head>
              <meta name="job:title" content="Software Development Engineer I - AI"/>
              <meta name="job:employment_type" content="full_time"/>
              <meta name="job:workplace" content="office"/>
              <meta name="job:location" content="Bengaluru, Karnataka, India; Noida, Uttar Pradesh, India"/>
            </head>
            <body>
              <script>
                self.__next_f.push([1,"Why this role exists
                We are hiring a Backend Developer for the AI team.
                What we're looking for: 1+ year of hands-on Node.js experience,
                MongoDB, REST APIs, webhooks, Express.js, and MERN stack.
                Build integrations and backend services for JustCall."])
              </script>
            </body>
          </html>
        `,
      };
    }

    throw new Error(`Unexpected URL ${value}`);
  };

  try {
    const jobs = await fetchCompanyJobs({
      name: "SaaS Labs",
      atsType: "kula",
      atsSlug: "saas-labs",
      careersUrl: "https://careers.kula.ai/saas-labs",
      registryStatus: "keep_watch",
      indiaHiring: "verified",
      remotePolicy: "india_only_until_verified",
      kulaPostedDates: {
        25493: today,
      },
    });

    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Software Development Engineer I - AI");
    assert.equal(jobs[0].location, "Bengaluru, Karnataka, India; Noida, Uttar Pradesh, India");
    assert.equal(jobs[0].posted, today);
    assert.match(jobs[0].description, /1\+ year of hands-on Node\.js experience/);
    assert.equal(isRadarCandidate(jobs[0]), true);
    assert.deepEqual(
      normalizeKulaJob(
        { name: "SaaS Labs", atsSlug: "saas-labs", registryStatus: "keep_watch" },
        {
          id: "25493",
          title: "SDE I",
          location: "India",
          url: "https://careers.kula.ai/saas-labs/25493",
          posted: today,
        },
      ).source,
      "ProductCompanyRadar",
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("allows verified India hybrid ATS roles into the radar for downstream labeling", () => {
  assert.equal(
    isRadarCandidate({
      title: "Senior QA Engineer",
      location: "Bangalore, India, Hybrid",
      description: "Build cloud test automation for a product engineering team.",
    }),
    true,
  );
});

test("allows multi-location Remote India roles even when another location is Remote US", () => {
  assert.equal(
    isRadarCandidate({
      title: "Software Engineer",
      location: "Remote US, Remote India, India, Remote",
      description: "1 to 3 years of software engineering experience.",
    }),
    true,
  );
});

test("still rejects Remote US roles without India scope", () => {
  assert.equal(
    isRadarCandidate({
      title: "Software Engineer",
      location: "Remote US",
      description: "Build product APIs for a remote team.",
    }),
    false,
  );
});

test("rejects obvious foreign Oracle Cloud locations before radar scoring", () => {
  assert.equal(
    isRadarCandidate({
      title: "Fullstack Developer - Oracle Visual Builder",
      location: "Cluj Napoca, Romania",
      description: "Build React and Node.js product systems with a distributed team.",
    }),
    false,
  );
});

test("junior-source monitors use exact public ATS boards and approved India-only policies", () => {
  const netomi = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Netomi");
  const ontic = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Ontic");
  const redwood = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Redwood Software");
  const lightWonder = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Light & Wonder");
  const maersk = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Maersk");
  const vertiv = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Vertiv Group");
  const ecolab = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Ecolab");
  const lseg = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "LSEG");
  const confluent = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Confluent");
  const attentive = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Attentive.ai");
  const outmarket = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Outmarket AI");
  const zuddl = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Zuddl");
  const headout = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Headout");
  const gravity = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Gravity AI");
  const veeva = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Veeva Systems");
  const drivetrain = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Drivetrain");
  const lucidworks = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Lucidworks");
  const inflection = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Inflection.io");
  const kantiv = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Kantiv");
  const socure = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Socure");
  const supplyHouse = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "SupplyHouse.com");
  const blueberry = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Blueberry Digital Labs");
  const oneOrigin = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "OneOrigin");
  const esper = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Esper");
  const swimlane = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Swimlane");
  const saasLabs = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "SaaS Labs");
  const stackBinary = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "StackBinary");
  const codeVector = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "CodeVector");
  const footballParadise = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Football Paradise");
  const veloriaTech = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Veloria Tech");
  const nugen = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Nugen Intelligence");
  const yipitData = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "YipitData");
  const apollo = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Apollo.io");
  const singleStore = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "SingleStore");
  const gp = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "G-P");
  const veza = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Veza");
  const oliv = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Oliv AI");
  const particle41 = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Particle41");
  const precisionAq = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Precision AQ");
  const nextRemoteAtsSources = [
    ["Coinbase", "greenhouse", "coinbase"],
    ["BJAK", "ashby", "bjakcareer"],
    ["Swimlane", "rippling", "swimlane"],
    ["Bugcrowd", "greenhouse", "bugcrowd"],
    ["CertifyOS", "ashby", "certifyos"],
    ["InfoTrust", "greenhouse", "infotrust"],
    ["Sezzle", "greenhouse", "sezzle"],
    ["Salary Finance", "greenhouse", "salaryfinance"],
    ["LivePerson", "greenhouse", "liveperson"],
    ["Tech Holding", "greenhouse", "techholding"],
    ["Sprinto", "lever", "Sprinto"],
    ["Yassir", "lever", "Yassir"],
    ["Endpoint Clinical", "lever", "endpointclinical"],
    ["AHEAD", "lever", "thinkahead"],
    ["Symmetry AI", "ashby", "symmetry"],
    ["Joist AI", "ashby", "joist-ai"],
    ["Cyberhaven", "ashby", "cyberhaven"],
    ["Granica", "ashby", "granica"],
  ];
  const juniorRemoteOfficialSources = [
    ["Vitraga", "official_jsonld", "https://www.vitraga.com/careers"],
    ["Xendworks", "official_jsonld", "https://xendworks.jobspage.co/"],
  ];

  assert.deepEqual(
    { atsType: netomi.atsType, atsSlug: netomi.atsSlug, registryStatus: netomi.registryStatus },
    { atsType: "lever", atsSlug: "netomi", registryStatus: "keep_watch" },
  );
  assert.deepEqual(
    { atsType: ontic.atsType, atsSlug: ontic.atsSlug, registryStatus: ontic.registryStatus },
    { atsType: "ashby", atsSlug: "Ontic", registryStatus: "keep_watch" },
  );
  assert.deepEqual(
    { atsType: redwood.atsType, atsSlug: redwood.atsSlug, registryStatus: redwood.registryStatus },
    { atsType: "greenhouse", atsSlug: "redwoodsoftware", registryStatus: "keep_watch" },
  );
  assert.deepEqual(
    {
      atsType: lightWonder.atsType,
      atsSlug: lightWonder.atsSlug,
      registryStatus: lightWonder.registryStatus,
    },
    {
      atsType: "workday",
      atsSlug: "lnw.wd5.myworkdayjobs.com|lnw|LightWonderExternalCareers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: maersk.atsType,
      atsSlug: maersk.atsSlug,
      registryStatus: maersk.registryStatus,
    },
    {
      atsType: "workday",
      atsSlug: "maersk.wd3.myworkdayjobs.com|maersk|Maersk_Manual",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: vertiv.atsType,
      atsSlug: vertiv.atsSlug,
      registryStatus: vertiv.registryStatus,
    },
    {
      atsType: "oracle_cloud",
      atsSlug: "egup.fa.us2.oraclecloud.com|CX",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: ecolab.atsType,
      atsSlug: ecolab.atsSlug,
      registryStatus: ecolab.registryStatus,
    },
    {
      atsType: "workday",
      atsSlug: "ecolab.wd1.myworkdayjobs.com|ecolab|ecolab_external",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: lseg.atsType,
      atsSlug: lseg.atsSlug,
      registryStatus: lseg.registryStatus,
    },
    {
      atsType: "workday",
      atsSlug: "lseg.wd3.myworkdayjobs.com|lseg|careers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: confluent.atsType,
      atsSlug: confluent.atsSlug,
      registryStatus: confluent.registryStatus,
    },
    {
      atsType: "ashby",
      atsSlug: "confluent",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: zuddl.atsType,
      atsSlug: zuddl.atsSlug,
      registryStatus: zuddl.registryStatus,
    },
    {
      atsType: "keka",
      atsSlug: "zuddl.keka.com|deb3aadf-d15f-4d65-a118-28e05ab0fb5e|default",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: attentive.atsType,
      atsSlug: attentive.atsSlug,
      registryStatus: attentive.registryStatus,
    },
    {
      atsType: "keka",
      atsSlug: "attentiveos.keka.com",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: outmarket.atsType,
      atsSlug: outmarket.atsSlug,
      registryStatus: outmarket.registryStatus,
    },
    {
      atsType: "ashby",
      atsSlug: "outmarket",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: headout.atsType,
      atsSlug: headout.atsSlug,
      registryStatus: headout.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "headoutlinkedin",
      registryStatus: "keep_watch",
    },
  );
  assert.equal(PRODUCT_COMPANY_WATCHLIST.filter((company) => company.name === "Veeva Systems").length, 1);
  assert.deepEqual(
    {
      priority: veeva.priority,
      atsType: veeva.atsType,
      atsSlug: veeva.atsSlug,
      registryStatus: veeva.registryStatus,
    },
    {
      priority: 2,
      atsType: "lever",
      atsSlug: "veeva",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: drivetrain.atsType,
      atsSlug: drivetrain.atsSlug,
      registryStatus: drivetrain.registryStatus,
    },
    {
      atsType: "lever",
      atsSlug: "drivetrain",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: lucidworks.atsType,
      atsSlug: lucidworks.atsSlug,
      registryStatus: lucidworks.registryStatus,
    },
    {
      atsType: "lever",
      atsSlug: "lucidworks",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: inflection.atsType,
      atsSlug: inflection.atsSlug,
      registryStatus: inflection.registryStatus,
    },
    {
      atsType: "ashby",
      atsSlug: "inflectionio",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: kantiv.atsType,
      atsSlug: kantiv.atsSlug,
      registryStatus: kantiv.registryStatus,
    },
    {
      atsType: "ashby",
      atsSlug: "kantiv",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: socure.atsType,
      atsSlug: socure.atsSlug,
      registryStatus: socure.registryStatus,
    },
    {
      atsType: "ashby",
      atsSlug: "socure",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: supplyHouse.atsType,
      atsSlug: supplyHouse.atsSlug,
      registryStatus: supplyHouse.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "supplyhouse",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: blueberry.atsType,
      atsSlug: blueberry.atsSlug,
      registryStatus: blueberry.registryStatus,
    },
    {
      atsType: "smartrecruiters",
      atsSlug: "blueberrydigitallabs",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: oneOrigin.atsType,
      atsSlug: oneOrigin.atsSlug,
      registryStatus: oneOrigin.registryStatus,
    },
    {
      atsType: "rippling",
      atsSlug: "oneorigin",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: esper.atsType,
      atsSlug: esper.atsSlug,
      registryStatus: esper.registryStatus,
    },
    {
      atsType: "rippling",
      atsSlug: "esper",
      registryStatus: "watch",
    },
  );
  assert.deepEqual(
    {
      atsType: swimlane.atsType,
      atsSlug: swimlane.atsSlug,
      registryStatus: swimlane.registryStatus,
    },
    {
      atsType: "rippling",
      atsSlug: "swimlane",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: gravity.atsType,
      atsSlug: gravity.atsSlug,
      registryStatus: gravity.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://careers.gravity.fast/",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: saasLabs.atsType,
      atsSlug: saasLabs.atsSlug,
      registryStatus: saasLabs.registryStatus,
    },
    {
      atsType: "kula",
      atsSlug: "saas-labs",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: stackBinary.atsType,
      atsSlug: stackBinary.atsSlug,
      registryStatus: stackBinary.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://www.stackbinary.io/careers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: codeVector.atsType,
      atsSlug: codeVector.atsSlug,
      registryStatus: codeVector.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://www.codevector.in/careers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: footballParadise.atsType,
      atsSlug: footballParadise.atsSlug,
      registryStatus: footballParadise.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://www.footballparadise.com/career/associate-software-engineer",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: veloriaTech.atsType,
      atsSlug: veloriaTech.atsSlug,
      registryStatus: veloriaTech.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://veloriatech.com/careers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: nugen.atsType,
      atsSlug: nugen.atsSlug,
      registryStatus: nugen.registryStatus,
    },
    {
      atsType: "official_jsonld",
      atsSlug: "https://nugen.in/careers",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: yipitData.atsType,
      atsSlug: yipitData.atsSlug,
      registryStatus: yipitData.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "yipitdata",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: apollo.atsType,
      atsSlug: apollo.atsSlug,
      registryStatus: apollo.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "apolloio",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: singleStore.atsType,
      atsSlug: singleStore.atsSlug,
      registryStatus: singleStore.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "singlestore",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: gp.atsType,
      atsSlug: gp.atsSlug,
      registryStatus: gp.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "globalizationpartners",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: veza.atsType,
      atsSlug: veza.atsSlug,
      registryStatus: veza.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "veza",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: oliv.atsType,
      atsSlug: oliv.atsSlug,
      registryStatus: oliv.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "olivai",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: particle41.atsType,
      atsSlug: particle41.atsSlug,
      registryStatus: particle41.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "particle41llc",
      registryStatus: "keep_watch",
    },
  );
  assert.deepEqual(
    {
      atsType: precisionAq.atsType,
      atsSlug: precisionAq.atsSlug,
      registryStatus: precisionAq.registryStatus,
    },
    {
      atsType: "greenhouse",
      atsSlug: "precisionaq",
      registryStatus: "keep_watch",
    },
  );
  for (const [name, atsType, atsSlug] of nextRemoteAtsSources) {
    const source = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === name);
    assert.deepEqual(
      {
        atsType: source.atsType,
        atsSlug: source.atsSlug,
        registryStatus: source.registryStatus,
      },
      {
        atsType,
        atsSlug,
        registryStatus: "keep_watch",
      },
    );
    assert.equal(COMPANY_REGISTRY_DECISIONS[name].remotePolicy, "india_only_until_verified");
  }
  for (const [name, atsType, atsSlug] of juniorRemoteOfficialSources) {
    const source = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === name);
    assert.deepEqual(
      {
        atsType: source.atsType,
        atsSlug: source.atsSlug,
        registryStatus: source.registryStatus,
      },
      {
        atsType,
        atsSlug,
        registryStatus: "keep_watch",
      },
    );
    assert.equal(COMPANY_REGISTRY_DECISIONS[name].remotePolicy, "india_only_until_verified");
    assert.equal(isStartupRadarCompany(name), true);
  }
  assert.equal(COMPANY_REGISTRY_DECISIONS.Netomi.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Ontic.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Redwood Software"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Light & Wonder"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Maersk.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Vertiv Group"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Ecolab.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.LSEG.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Attentive.ai"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Headout.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Veeva Systems"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Drivetrain.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Lucidworks.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Inflection.io"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Kantiv.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Gravity AI"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["SaaS Labs"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.StackBinary.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.CodeVector.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Football Paradise"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Veloria Tech"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Nugen Intelligence"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.OneOrigin.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Esper.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Swimlane.remotePolicy, "india_only_until_verified");
  assert.equal(isStartupRadarCompany("Drivetrain"), true);
  assert.equal(isStartupRadarCompany("Inflection.io"), true);
  assert.equal(isStartupRadarCompany("Kantiv"), true);
  assert.equal(isStartupRadarCompany("Blueberry Digital Labs"), true);
  assert.equal(isStartupRadarCompany("SaaS Labs"), true);
  assert.equal(isStartupRadarCompany("CodeVector"), true);
  assert.equal(isStartupRadarCompany("Football Paradise"), true);
  assert.equal(isStartupRadarCompany("Veloria Tech"), true);
  assert.equal(isStartupRadarCompany("Nugen Intelligence"), true);
  assert.equal(isStartupRadarCompany("OneOrigin"), true);
  assert.equal(isStartupRadarCompany("Esper"), true);
  assert.equal(isStartupRadarCompany("Swimlane"), true);
});
