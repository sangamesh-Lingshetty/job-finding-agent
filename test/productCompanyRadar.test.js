const test = require("node:test");
const assert = require("node:assert/strict");

const {
  COMPANY_REGISTRY_DECISIONS,
  PRODUCT_COMPANY_WATCHLIST,
  fetchCompanyJobs,
  greenhouseDetailPriority,
  isRadarCandidate,
  isStartupRadarCompany,
  normalizeAshbyJob,
  normalizeGreenhouseJob,
  normalizeOracleCloudJob,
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
  const headout = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Headout");
  const veeva = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Veeva Systems");
  const drivetrain = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Drivetrain");
  const lucidworks = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Lucidworks");
  const inflection = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Inflection.io");
  const kantiv = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Kantiv");
  const socure = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Socure");
  const supplyHouse = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "SupplyHouse.com");
  const blueberry = PRODUCT_COMPANY_WATCHLIST.find((company) => company.name === "Blueberry Digital Labs");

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
  assert.equal(COMPANY_REGISTRY_DECISIONS.Netomi.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Ontic.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Redwood Software"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Light & Wonder"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Maersk.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Vertiv Group"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Ecolab.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Headout.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Veeva Systems"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Drivetrain.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Lucidworks.remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS["Inflection.io"].remotePolicy, "india_only_until_verified");
  assert.equal(COMPANY_REGISTRY_DECISIONS.Kantiv.remotePolicy, "india_only_until_verified");
  assert.equal(isStartupRadarCompany("Drivetrain"), true);
  assert.equal(isStartupRadarCompany("Inflection.io"), true);
  assert.equal(isStartupRadarCompany("Kantiv"), true);
  assert.equal(isStartupRadarCompany("Blueberry Digital Labs"), true);
});
