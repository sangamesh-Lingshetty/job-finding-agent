const {
  CONFIG,
  safeText,
  uniqueTerms,
  getStackTerms,
  getRoleTerms,
  isIndiaBasedUser,
} = require("./jobEngine");
const { fetchProductCompanyJobs } = require("./sources/productCompanyRadar");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

async function readJsonResponse(response, sourceName) {
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }

  return text ? JSON.parse(text) : null;
}

async function readTextResponse(response, sourceName) {
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }

  return text;
}

async function runSource(name, fetcher) {
  try {
    const jobs = await fetcher();
    return Array.isArray(jobs) ? jobs : [];
  } catch (err) {
    console.error(`${name} preview scan failed:`, err.message);
    return [];
  }
}

function parseRemoteOkDate(value) {
  if (!value) return "";

  try {
    const date =
      typeof value === "number" || /^\d+$/.test(String(value))
        ? new Date(Number(value) * 1000)
        : new Date(value);

    if (Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  } catch (_) {
    return "";
  }
}

function formatCompanySlug(slug = "") {
  return String(slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getSearchQueries(users = []) {
  const baseQueries = [
    "software engineer",
    "backend",
    "frontend",
    "full stack",
    "ai engineer",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
  ];
  const userTerms = users
    .flatMap((user) => [...getStackTerms(user), ...getRoleTerms(user.job_role)])
    .slice(0, 40);
  const queries = uniqueTerms([...baseQueries, ...userTerms])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 14);

  return queries.length ? queries : baseQueries;
}

const JUNIOR_INDIA_SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "backend",
  "junior software engineer",
  "full stack",
  "software engineer i",
  "frontend",
  "graduate engineer trainee",
  "trainee software engineer",
  "entry level software engineer",
  "implementation engineer",
  "qa engineer",
  "sales development representative",
  "business development representative",
  "growth associate",
  "marketing associate",
];

function getIndiaSearchQueries(users = []) {
  const roleTerms = users.flatMap((user) => getRoleTerms(user.job_role));
  const stackTerms = users.flatMap((user) => getStackTerms(user));
  const queries = uniqueTerms([
    ...JUNIOR_INDIA_SEARCH_QUERIES,
    ...roleTerms,
    ...stackTerms,
    "software engineer",
    "remote india",
    "full stack",
    "backend",
    "frontend",
    "ai engineer",
    "machine learning",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
    "node",
    "react",
    "typescript",
  ])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 22);

  return queries.length
    ? queries
    : ["software engineer", "sales", "marketing", "ai engineer"];
}

function hasIndiaUsers(users = []) {
  return users.some((user) => isIndiaBasedUser(user));
}

async function fetchRemotive() {
  const jobs = [];
  const categories = ["software-dev", "sales", "marketing"];

  for (const category of categories) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}`,
      );
      const data = await readJsonResponse(res, `Remotive ${category}`);

      for (const j of data.jobs || []) {
        jobs.push({
          id: `remotive-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company_name),
          location: safeText(j.candidate_required_location || "Remote"),
          salary: safeText(j.salary),
          url: j.url,
          source: "Remotive",
          description: safeText(j.description, 500),
          posted: j.publication_date?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Remotive ${category} failed:`, err.message);
    }

    await sleep(300);
  }

  return jobs;
}

async function fetchRemotiveIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(
          `${query} india`,
        )}`,
      );
      const data = await readJsonResponse(res, `Remotive India ${query}`);

      for (const j of data.jobs || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        jobs.push({
          id: `remotive-india-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company_name),
          location: safeText(j.candidate_required_location || "Remote India"),
          salary: safeText(j.salary),
          url: j.url,
          source: "RemotiveIndia",
          description: safeText(j.description, 500),
          posted: j.publication_date?.slice(0, 10),
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Remotive India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");
    const data = await readJsonResponse(res, "RemoteOK");

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];
      if (j.salary_min) salary.push(`$${j.salary_min}`);
      if (j.salary_max) salary.push(`$${j.salary_max}`);

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted: parseRemoteOkDate(j.date),
      });
    }
  } catch (err) {
    console.error("RemoteOK failed:", err.message);
  }

  return jobs;
}

async function fetchArbeitnow() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://www.arbeitnow.com/api/job-board-api",
    );
    const data = await readJsonResponse(res, "Arbeitnow");

    for (const j of data.data || []) {
      jobs.push({
        id: `arbeit-${j.slug}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.location || "Remote"),
        salary: "",
        url: j.url,
        source: "Arbeitnow",
        description: safeText(j.description, 500),
        posted: j.created_at
          ? new Date(j.created_at * 1000).toISOString().slice(0, 10)
          : "",
      });
    }
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

async function fetchHimalayas(queries) {
  const jobs = [];

  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(query)}`,
      );
      const data = await readJsonResponse(res, `Himalayas ${query}`);

      for (const j of data.jobs || []) {
        jobs.push({
          id: `himalayas-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "Himalayas",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas ${query} failed:`, err.message);
    }
  }

  return jobs;
}

function hasHimalayasIndiaSignal(job) {
  const restrictions = Array.isArray(job.locationRestrictions)
    ? job.locationRestrictions.join(" ")
    : "";
  const text = `${restrictions} ${job.title || ""} ${job.description || ""}`.toLowerCase();
  const hasIndiaSignal = /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram)\b/.test(text);
  const hasRemoteSignal = /\b(remote|work from home|distributed)\b/.test(text);

  return hasIndiaSignal && (hasRemoteSignal || restrictions);
}

async function fetchHimalayasIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(`${query} india`)}`,
      );
      const data = await readJsonResponse(res, `Himalayas India ${query}`);

      for (const j of data.jobs || []) {
        if (!j.id || seenIds.has(j.id) || !hasHimalayasIndiaSignal(j)) continue;

        seenIds.add(j.id);
        jobs.push({
          id: `himalayas-india-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote India"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "HimalayasIndia",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchJobicy(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(query)}`;
      const res = await fetchWithRetry(url);
      const data = await readJsonResponse(res, `Jobicy ${query}`);

      for (const j of data.jobs || []) {
        const salary =
          j.annualSalaryMin && j.annualSalaryMax
            ? `${j.salaryCurrency || "$"}${j.annualSalaryMin} - ${j.annualSalaryMax}`
            : "";

        jobs.push({
          id: `jobicy-${j.id}`,
          title: safeText(j.jobTitle),
          company: safeText(j.companyName),
          location: safeText(j.jobGeo || "Remote"),
          salary,
          url: j.url,
          source: "Jobicy",
          description: safeText(j.jobDescription, 500),
          posted: j.pubDate ? j.pubDate.slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`Jobicy ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchGreenhouse() {
  const jobs = [];

  for (const board of CONFIG.GREENHOUSE_BOARDS) {
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Greenhouse ${board}`);

      for (const j of data.jobs || []) {
        const location =
          j.location?.name ||
          j.offices?.map((office) => office.name).join(", ") ||
          "Remote";

        jobs.push({
          id: `greenhouse-${j.id}`,
          title: safeText(j.title),
          company: board.charAt(0).toUpperCase() + board.slice(1),
          location: safeText(location),
          salary: "",
          url: j.absolute_url,
          source: "Greenhouse",
          description: safeText(j.content, 500),
          posted: j.updated_at ? j.updated_at.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchAshby() {
  const jobs = [];

  for (const slug of CONFIG.ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Ashby ${slug}`);

      for (const j of data.jobs || []) {
        const comp = j.compensation;
        const salary =
          comp?.min && comp?.max
            ? `${comp.currency || "$"}${comp.min} - ${comp.max}`
            : "";

        jobs.push({
          id: `ashby-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName || slug),
          location: safeText(j.isRemote ? "Remote" : j.location || "Remote"),
          salary,
          url: j.jobUrl,
          source: "Ashby",
          description: safeText(j.descriptionPlain || j.description, 500),
          posted: j.publishedAt ? j.publishedAt.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchLever() {
  const jobs = [];

  for (const company of CONFIG.LEVER_BOARDS) {
    try {
      const url = `https://api.lever.co/v0/postings/${company}?mode=json`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Lever ${company}`);

      for (const posting of Array.isArray(data) ? data : []) {
        const salary = posting.salaryRange
          ? `${posting.salaryRange.currency || "$"}${posting.salaryRange.min} - ${
              posting.salaryRange.max
            }`
          : "";

        jobs.push({
          id: `lever-${posting.id}`,
          title: safeText(posting.text),
          company: formatCompanySlug(company),
          location: safeText(
            posting.categories?.location || posting.workplaceType || "Remote",
          ),
          salary,
          url: posting.hostedUrl,
          source: "Lever",
          description: safeText(
            posting.description || posting.descriptionPlain || "",
            500,
          ),
          posted: posting.createdAt
            ? new Date(posting.createdAt).toISOString().slice(0, 10)
            : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchWorkable() {
  const jobs = [];
  const requestBody = {
    query: "",
    location: [],
    workplace: ["remote"],
    department: [],
  };

  for (const company of [...new Set(CONFIG.WORKABLE_BOARDS)]) {
    try {
      const url = `https://apply.workable.com/api/v3/accounts/${company}/jobs`;
      const res = await fetchWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Workable ${company}`);

      for (const job of data?.results || []) {
        jobs.push({
          id: `workable-${job.shortcode}`,
          title: safeText(job.title),
          company: safeText(job.account?.name || company),
          location: safeText(job.location?.city || job.location?.country || "Remote"),
          salary: "",
          url: `https://apply.workable.com/${company}/j/${job.shortcode}`,
          source: "Workable",
          description: safeText(job.description || "", 500),
          posted: job.published_on ? job.published_on.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchFindWork() {
  const jobs = [];
  const seenJobIds = new Set();
  const searchTerms = ["node.js", "typescript", "backend", "fullstack", "python", "react"];

  if (!CONFIG.FINDWORK_API_KEY) {
    return jobs;
  }

  for (const term of searchTerms) {
    try {
      const res = await fetchWithRetry(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(term)}&remote=true&sort_by=date_posted`,
        { headers: { Authorization: `Token ${CONFIG.FINDWORK_API_KEY}` } },
      );
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `FindWork ${term}`);

      for (const job of data?.results || []) {
        if (!job.id || seenJobIds.has(job.id)) continue;

        seenJobIds.add(job.id);
        jobs.push({
          id: `findwork-${job.id}`,
          title: safeText(job.role),
          company: safeText(job.company_name),
          location: safeText(job.location || "Remote"),
          salary: "",
          url: job.url || `https://findwork.dev/jobs/${job.id}`,
          source: "FindWork",
          description: safeText(job.text || job.keywords?.join(", ") || "", 500),
          posted: job.date_posted ? job.date_posted.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(1000);
    }
  }

  return jobs;
}

function decodeXmlEntities(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readXmlTag(item, tag) {
  const match = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return decodeXmlEntities(match?.[1] || "").trim();
}

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-sales-and-marketing-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await readTextResponse(res, "WeWorkRemotely");
      const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

      for (const item of items) {
        const title = safeText(readXmlTag(item, "title"));
        const link = readXmlTag(item, "link") || readXmlTag(item, "guid");
        const desc = safeText(readXmlTag(item, "description"), 500);
        const pubDate = readXmlTag(item, "pubDate");
        const colonIdx = title.indexOf(": ");
        const company = colonIdx > -1 ? title.slice(0, colonIdx) : "Unknown";
        const jobTitle = colonIdx > -1 ? title.slice(colonIdx + 2) : title;

        if (!link) continue;

        jobs.push({
          id: `wwr-${Buffer.from(link).toString("base64").slice(0, 24)}`,
          title: jobTitle,
          company,
          location: "Remote",
          salary: "",
          url: link,
          source: "WeWorkRemotely",
          description: desc,
          posted: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error("WeWorkRemotely failed:", err.message);
    }
  }

  return jobs;
}

async function fetchJobsCollider(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobscollider.com/api/jobs?search=${encodeURIComponent(query)}&remote=true&page=1`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `JobsCollider ${query}`);

      for (const j of data.jobs || data.data || []) {
        jobs.push({
          id: `jobscollider-${j.id || j.slug}`,
          title: safeText(j.title || j.job_title || ""),
          company: safeText(j.company?.name || j.company_name || ""),
          location: safeText(j.location || "Remote"),
          salary: j.salary_range ? safeText(j.salary_range) : "",
          url: j.url || j.job_url || `https://jobscollider.com/jobs/${j.slug}`,
          source: "JobsCollider",
          description: safeText(j.description || j.job_description || "", 500),
          posted: j.published_at
            ? new Date(j.published_at).toISOString().slice(0, 10)
            : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`JobsCollider ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchTheMuse() {
  const jobs = [];
  const pages = [1, 2, 3];
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const category of categories) {
    for (const page of pages) {
      try {
        const url = `https://www.themuse.com/api/public/jobs?page=${page}&category=${encodeURIComponent(
          category,
        )}`;
        const res = await fetchWithRetry(url);
        const data = await readJsonResponse(res, `TheMuse ${category} page ${page}`);

        for (const j of data?.results || []) {
          const location =
            j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
            "Remote";

          jobs.push({
            id: `themuse-${j.id}`,
            title: safeText(j.name),
            company: safeText(j.company?.name || ""),
            location: safeText(location),
            salary: "",
            url: j.refs?.landing_page || j.refs?.landingPage || "",
            source: "TheMuse",
            description: safeText(j.contents, 500),
            posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
          });
        }

        await sleep(300);
      } catch (err) {
        console.error(`TheMuse ${category} page ${page} failed:`, err.message);
      }
    }
  }

  return jobs;
}

async function fetchTheMuseIndia(queries) {
  const jobs = [];
  const seenIds = new Set();
  const locations = [
    "India",
    "Bengaluru, India",
    "Hyderabad, India",
    "Pune, India",
    "Mumbai, India",
    "Chennai, India",
    "Delhi, India",
    "Remote",
  ];
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const query of queries.slice(0, 4)) {
    for (const category of categories) {
      for (const location of locations) {
        try {
          const url = `https://www.themuse.com/api/public/jobs?page=1&category=${encodeURIComponent(
            category,
          )}&location=${encodeURIComponent(location)}&q=${encodeURIComponent(query)}`;
          const res = await fetchWithRetry(url);
          const data = await readJsonResponse(res, `TheMuse India ${category} ${query}`);

          for (const j of data?.results || []) {
            if (!j.id || seenIds.has(j.id)) continue;

            seenIds.add(j.id);
            const jobLocation =
              j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
              location;

            jobs.push({
              id: `themuse-india-${j.id}`,
              title: safeText(j.name),
              company: safeText(j.company?.name || ""),
              location: safeText(jobLocation),
              salary: "",
              url: j.refs?.landing_page || j.refs?.landingPage || "",
              source: "TheMuseIndia",
              description: safeText(j.contents, 500),
              posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
            });
          }

          await sleep(250);
        } catch (err) {
          console.error(`TheMuse India ${category} ${query}/${location} failed:`, err.message);
        }
      }
    }
  }

  return jobs;
}

async function fetchAdzunaIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    return jobs;
  }

  for (const query of queries.slice(0, 6)) {
    try {
      const params = new URLSearchParams({
        app_id: CONFIG.ADZUNA_APP_ID,
        app_key: CONFIG.ADZUNA_APP_KEY,
        results_per_page: "50",
        what: query,
        where: "India",
        sort_by: "date",
        "content-type": "application/json",
      });
      const res = await fetchWithRetry(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
      );
      const data = await readJsonResponse(res, `Adzuna India ${query}`);

      for (const j of data?.results || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        const salary =
          j.salary_min && j.salary_max
            ? `${j.salary_min} - ${j.salary_max} ${j.salary_is_predicted ? "estimated" : ""}`.trim()
            : "";

        jobs.push({
          id: `adzuna-in-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company?.display_name || ""),
          location: safeText(j.location?.display_name || "India"),
          salary,
          url: j.redirect_url,
          source: "AdzunaIndia",
          description: safeText(j.description, 500),
          posted: j.created ? j.created.slice(0, 10) : "",
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Adzuna India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchAllJobs(users = []) {
  return fetchIndiaFirstJobs(users);
}

async function fetchIndiaFirstJobs(users = []) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const results = await Promise.all([
    runSource("ProductCompanyRadar", fetchProductCompanyJobs),
    runSource("RemotiveIndia", () => fetchRemotiveIndia(indiaSearchQueries)),
    runSource("TheMuseIndia", () => fetchTheMuseIndia(indiaSearchQueries)),
    runSource("AdzunaIndia", () => fetchAdzunaIndia(indiaSearchQueries)),
  ]);

  return results.flat();
}

module.exports = {
  fetchAllJobs,
  fetchHimalayasIndia,
  fetchIndiaFirstJobs,
  fetchProductCompanyJobs,
};
