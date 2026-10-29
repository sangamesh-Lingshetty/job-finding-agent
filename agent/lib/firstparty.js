"use strict";

const { clean, htmlToText, requestWithRetry, sleep, toIso } = require("./util");

// Big employers with large India engineering offices run their own career
// systems instead of a shared ATS. Each adapter queries India only.

const BROWSER_UA = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
};

function slugify(value = "") {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

// Amazon: amazon.jobs search JSON, filtered to India and software roles.
// basic_qualifications is the hiring bar; preferred qualifications are left out
// so "5+ years preferred" is not read as a requirement.
const amazon = {
  async list() {
    const jobs = [];
    let total = 0;
    for (let offset = 0; offset < 2000; offset += 100) {
      const data = await requestWithRetry(
        `https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=IND&category%5B%5D=software-development&result_limit=100&offset=${offset}&sort=recent`,
        { headers: BROWSER_UA, timeoutMs: 30000 },
      );
      total = Number(data?.hits || 0);
      const page = data?.jobs || [];
      for (const job of page) {
        const locations = (job.locations || []).map((value) => {
          try {
            const parsed = typeof value === "string" ? JSON.parse(value) : value;
            return clean(parsed?.normalizedLocation || parsed?.location || "", 200);
          } catch (_) {
            return clean(value, 200);
          }
        });
        jobs.push({
          externalId: String(job.id_icims || job.id),
          title: clean(job.title, 300),
          company: "Amazon",
          location: clean(job.normalized_location || job.location, 300),
          locations: [...new Set([clean(job.normalized_location, 200), ...locations].filter(Boolean))],
          countryCodes: ["IN"],
          workplaceType: null,
          remote: null,
          url: `https://www.amazon.jobs${job.job_path}`,
          description: [htmlToText(job.basic_qualifications, 4000), htmlToText(job.description, 8000)]
            .filter(Boolean)
            .join("\n"),
          postedAt: toIso(job.posted_date),
          detailRef: null,
        });
      }
      if (!page.length || offset + 100 >= total) break;
    }
    return { jobs, complete: jobs.length >= total, totalJobs: total };
  },
};

// Microsoft: careers search API, 10 per page, newest first, and quick to
// rate-limit. Fetch the newest 400 slowly and keep partial results if throttled.
const MICROSOFT_MAX_JOBS = 400;
const microsoft = {
  async list() {
    const jobs = [];
    let complete = false;
    for (let start = 0; start < MICROSOFT_MAX_JOBS; start += 10) {
      let data;
      try {
        data = await requestWithRetry(
          `https://apply.careers.microsoft.com/api/pcsx/search?domain=microsoft.com&location=India&start=${start}&sort_by=timestamp`,
          { headers: BROWSER_UA, timeoutMs: 30000 },
          3,
        );
      } catch (error) {
        if (jobs.length) break;
        throw error;
      }
      const page = data?.data?.positions || [];
      for (const position of page) {
        const mode = String(position.workLocationOption || "").toLowerCase();
        jobs.push({
          externalId: String(position.id),
          title: clean(position.name, 300),
          company: "Microsoft",
          location: clean((position.standardizedLocations || position.locations || [])[0], 300),
          locations: [...(position.locations || []), ...(position.standardizedLocations || [])].map((value) => clean(value, 200)),
          countryCodes: ["IN"],
          workplaceType: /remote/.test(mode) ? "remote" : /hybrid|flex/.test(mode) ? "hybrid" : mode === "onsite" ? "onsite" : null,
          remote: /remote/.test(mode) ? true : null,
          url: `https://apply.careers.microsoft.com${position.positionUrl}`,
          description: "",
          postedAt: toIso(position.postedTs),
          detailRef: String(position.id),
        });
      }
      if (page.length < 10) {
        complete = true;
        break;
      }
      await sleep(2500);
    }
    return { jobs, complete, totalJobs: jobs.length };
  },
  async hydrate(_board, job) {
    const data = await requestWithRetry(
      `https://apply.careers.microsoft.com/api/pcsx/position_details?position_id=${job.detailRef}&domain=microsoft.com&hl=en`,
      { headers: BROWSER_UA, timeoutMs: 30000 },
      3,
    );
    return { description: htmlToText(data?.data?.jobDescription) };
  },
};

// Google: the results page embeds its job list as JSON (AF_initDataCallback 'ds:1').
// Fields by position: 0 id, 1 title, 3 responsibilities, 4 qualifications,
// 9 locations, 10 description, 12 [posted seconds, nanos].
function parseGoogleResults(html = "") {
  const start = html.indexOf("AF_initDataCallback({key: 'ds:1'");
  if (start < 0) return { jobs: [], total: 0 };
  const dataStart = html.indexOf("data:", start) + 5;
  const end = html.indexOf(", sideChannel:", dataStart);
  const data = JSON.parse(html.slice(dataStart, end));
  const rows = Array.isArray(data?.[0]) ? data[0] : [];
  const jobs = rows.map((row) => {
    const locations = (row[9] || []).map((location) => clean(location?.[0], 200)).filter(Boolean);
    return {
      externalId: String(row[0]),
      title: clean(row[1], 300),
      company: clean(row[7], 120) || "Google",
      location: locations[0] || "India",
      locations,
      countryCodes: locations.some((value) => /india/i.test(value)) ? ["IN"] : [],
      workplaceType: null,
      remote: null,
      url: `https://www.google.com/about/careers/applications/jobs/results/${row[0]}-${slugify(row[1])}`,
      // Minimum qualifications first: they carry the years requirement.
      description: [htmlToText(row[4]?.[1], 4000), htmlToText(row[3]?.[1], 4000), htmlToText(row[10]?.[1], 4000)]
        .filter(Boolean)
        .join("\n"),
      postedAt: Array.isArray(row[12]) ? toIso(Number(row[12][0])) : null,
      detailRef: null,
    };
  });
  return { jobs, total: Number(data?.[2] || 0) };
}

const google = {
  async list() {
    const jobs = [];
    let total = 0;
    for (let page = 1; page <= 60; page += 1) {
      const html = await requestWithRetry(
        `https://www.google.com/about/careers/applications/jobs/results?location=India&page=${page}`,
        { headers: BROWSER_UA, as: "text", timeoutMs: 30000 },
      );
      const result = parseGoogleResults(html);
      total = result.total || total;
      jobs.push(...result.jobs);
      if (!result.jobs.length || jobs.length >= total) break;
      await sleep(800);
    }
    return { jobs, complete: total > 0 && jobs.length >= total, totalJobs: total };
  },
};

const FIRST_PARTY_ADAPTERS = { amazon, microsoft, google };

const FIRST_PARTY_BOARDS = [
  { id: "amazon:amazon", ats: "amazon", slug: "amazon", name: "Amazon", url: "https://www.amazon.jobs" },
  { id: "microsoft:microsoft", ats: "microsoft", slug: "microsoft", name: "Microsoft", url: "https://careers.microsoft.com" },
  { id: "google:google", ats: "google", slug: "google", name: "Google", url: "https://www.google.com/about/careers/applications/" },
];

module.exports = { FIRST_PARTY_ADAPTERS, FIRST_PARTY_BOARDS, parseGoogleResults };
