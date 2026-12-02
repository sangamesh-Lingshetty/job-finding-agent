"use strict";

const path = require("node:path");
const { clean, decodeEntities, htmlToText, parseRelativePosted, requestWithRetry, sleep, toIso } = require("./util");

// Each adapter returns { jobs, complete, totalJobs }.
//  - jobs: normalized list rows (description may be empty; see hydrate()).
//  - complete: true when `jobs` is the board's full relevant set, so jobs we
//    stored earlier but did not see now can safely be marked closed.
// Normalized job fields: externalId, title, company, location, locations[],
// countryCodes[], workplaceType ('remote'|'hybrid'|'onsite'|null), remote,
// url, description, postedAt, detailRef, expMin, expMax.

const COUNTRY_NAME_TO_CODE = {
  india: "IN",
  "united states": "US",
  usa: "US",
  "united states of america": "US",
  "united kingdom": "GB",
  uk: "GB",
  canada: "CA",
  germany: "DE",
  france: "FR",
  netherlands: "NL",
  spain: "ES",
  ireland: "IE",
  poland: "PL",
  portugal: "PT",
  singapore: "SG",
  australia: "AU",
  japan: "JP",
  brazil: "BR",
  mexico: "MX",
  philippines: "PH",
  israel: "IL",
  "united arab emirates": "AE",
};

function countryCode(value = "") {
  const text = clean(value).toLowerCase();
  if (!text) return null;
  if (/^[a-z]{2}$/.test(text)) return text.toUpperCase();
  return COUNTRY_NAME_TO_CODE[text] || null;
}

function workplace(value) {
  const text = String(value || "").toLowerCase().replace(/[^a-z]/g, "");
  if (text === "remote") return "remote";
  if (text === "hybrid") return "hybrid";
  if (text === "onsite" || text === "inoffice" || text === "office") return "onsite";
  return null;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

const greenhouse = {
  async list(board) {
    const data = await requestWithRetry(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs`,
    );
    const jobs = (data?.jobs || []).map((job) => ({
      externalId: String(job.id),
      title: clean(job.title, 300),
      company: clean(job.company_name, 160) || board.name,
      location: clean(job.location?.name, 300),
      locations: unique([clean(job.location?.name, 300)]),
      countryCodes: [],
      workplaceType: null,
      remote: null,
      url: job.absolute_url,
      description: "",
      // first_published is the original post date; updated_at moves on every edit.
      postedAt: toIso(job.first_published) || toIso(job.updated_at),
      detailRef: String(job.id),
    }));
    return { jobs, complete: true, totalJobs: jobs.length };
  },
  async hydrate(board, job) {
    const data = await requestWithRetry(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs/${job.detailRef}`,
    );
    const offices = (data?.offices || []).map((office) => clean(office.location || office.name, 200));
    return {
      description: htmlToText(data?.content),
      locations: unique([...(job.locations || []), clean(data?.location?.name, 300), ...offices]),
    };
  },
};

const lever = {
  async list(board) {
    const data = await requestWithRetry(
      `https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`,
    );
    const jobs = (Array.isArray(data) ? data : []).map((posting) => {
      const lists = (posting.lists || [])
        .map((list) => `${list.text}\n${htmlToText(list.content, 4000)}`)
        .join("\n");
      return {
        externalId: posting.id,
        title: clean(posting.text, 300),
        company: board.name,
        location: clean(posting.categories?.location, 300),
        locations: unique([
          clean(posting.categories?.location, 300),
          ...(posting.categories?.allLocations || []).map((value) => clean(value, 200)),
        ]),
        countryCodes: unique([countryCode(posting.country)]),
        workplaceType: workplace(posting.workplaceType),
        remote: workplace(posting.workplaceType) === "remote" ? true : null,
        url: posting.hostedUrl,
        description: [posting.descriptionPlain, lists, posting.additionalPlain].filter(Boolean).join("\n").slice(0, 12000),
        postedAt: toIso(posting.createdAt),
        detailRef: null,
      };
    });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

const ashby = {
  async list(board) {
    const data = await requestWithRetry(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}?includeCompensation=true`,
    );
    const jobs = (data?.jobs || [])
      .filter((job) => job.isListed !== false)
      .map((job) => {
        const secondary = job.secondaryLocations || [];
        return {
          externalId: job.id,
          title: clean(job.title, 300),
          company: board.name,
          location: clean(job.location, 300),
          locations: unique([clean(job.location, 300), ...secondary.map((item) => clean(item.location, 200))]),
          countryCodes: unique([
            countryCode(job.address?.postalAddress?.addressCountry),
            ...secondary.map((item) => countryCode(item.address?.postalAddress?.addressCountry)),
          ]),
          workplaceType: workplace(job.workplaceType),
          remote: typeof job.isRemote === "boolean" ? job.isRemote : null,
          url: job.jobUrl,
          description: clean(job.descriptionPlain, 12000) || htmlToText(job.descriptionHtml),
          postedAt: toIso(job.publishedAt),
          detailRef: null,
        };
      });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

// SmartRecruiters boards are often huge global employers, so ask the API for
// India postings only instead of paging through every country.
const smartrecruiters = {
  async list(board) {
    const jobs = [];
    let total = 0;
    for (let offset = 0; offset < 1500; offset += 100) {
      const data = await requestWithRetry(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings?country=in&limit=100&offset=${offset}`,
      );
      total = Number(data?.totalFound || 0);
      for (const job of data?.content || []) {
        const location = job.location || {};
        jobs.push({
          externalId: String(job.id),
          title: clean(job.name, 300),
          company: clean(job.company?.name, 160) || board.name,
          location: clean(location.fullLocation || [location.city, location.region, location.country].filter(Boolean).join(", "), 300),
          locations: unique([clean(location.fullLocation, 300), clean(location.city, 100)]),
          countryCodes: unique([countryCode(location.country)]),
          workplaceType: location.remote ? "remote" : location.hybrid ? "hybrid" : "onsite",
          remote: Boolean(location.remote),
          url: `https://jobs.smartrecruiters.com/${encodeURIComponent(board.slug)}/${job.id}`,
          description: "",
          postedAt: toIso(job.releasedDate),
          detailRef: String(job.id),
        });
      }
      if (offset + 100 >= total) break;
    }
    return { jobs, complete: jobs.length >= total, totalJobs: total };
  },
  async hydrate(board, job) {
    const data = await requestWithRetry(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings/${job.detailRef}`,
    );
    const sections = data?.jobAd?.sections || {};
    return {
      description: ["jobDescription", "qualifications", "additionalInformation"]
        .map((key) => htmlToText(sections[key]?.text, 6000))
        .filter(Boolean)
        .join("\n")
        .slice(0, 12000),
    };
  },
};

const workable = {
  async list(board) {
    const data = await requestWithRetry(
      `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(board.slug)}`,
    );
    const jobs = (data?.jobs || []).map((job) => {
      const locations = (job.locations || []).filter((item) => !item.hidden);
      return {
        externalId: job.shortcode,
        title: clean(job.title, 300),
        company: clean(data?.name, 160) || board.name,
        location: clean([job.city, job.state, job.country].filter(Boolean).join(", "), 300),
        locations: unique(locations.map((item) => clean([item.city, item.region, item.country].filter(Boolean).join(", "), 200))),
        countryCodes: unique([countryCode(job.country), ...locations.map((item) => countryCode(item.countryCode))]),
        workplaceType: job.telecommuting ? "remote" : null,
        remote: Boolean(job.telecommuting),
        url: job.url || `https://apply.workable.com/j/${job.shortcode}`,
        description: "",
        postedAt: toIso(job.published_on || job.created_at),
        detailRef: job.shortcode,
      };
    });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
  async hydrate(board, job) {
    const data = await requestWithRetry(
      `https://apply.workable.com/api/v2/accounts/${encodeURIComponent(board.slug)}/jobs/${job.detailRef}`,
    );
    return {
      description: [data?.description, data?.requirements, data?.benefits]
        .map((value) => htmlToText(value, 6000))
        .filter(Boolean)
        .join("\n")
        .slice(0, 12000),
      workplaceType: workplace(data?.workplace) || job.workplaceType,
    };
  },
};

const recruitee = {
  async list(board) {
    const data = await requestWithRetry(`https://${encodeURIComponent(board.slug)}.recruitee.com/api/offers/`);
    const jobs = (data?.offers || []).map((offer) => {
      const locations = offer.locations || [];
      const mode = offer.remote ? "remote" : offer.hybrid ? "hybrid" : offer.on_site ? "onsite" : null;
      return {
        externalId: String(offer.id),
        title: clean(offer.title, 300),
        company: clean(offer.company_name, 160) || board.name,
        location: clean(offer.location || [offer.city, offer.country].filter(Boolean).join(", "), 300),
        locations: unique(locations.map((item) => clean([item.city, item.state, item.country].filter(Boolean).join(", "), 200))),
        countryCodes: unique([countryCode(offer.country_code), ...locations.map((item) => countryCode(item.country_code))]),
        workplaceType: mode,
        remote: offer.remote === true ? true : null,
        url: offer.careers_url,
        description: [htmlToText(offer.description, 8000), htmlToText(offer.requirements, 4000)].filter(Boolean).join("\n"),
        postedAt: toIso(offer.published_at || offer.created_at),
        detailRef: null,
      };
    });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

// "1-3 years", "5+ years", "Fresher", "0 - 1 year" -> { expMin, expMax }.
function experienceFromText(value) {
  const text = String(value || "").toLowerCase();
  const range = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/);
  if (range) return { expMin: Number(range[1]), expMax: Number(range[2]) };
  const plus = text.match(/(\d+(?:\.\d+)?)\s*\+/);
  if (plus) return { expMin: Number(plus[1]), expMax: null };
  if (/fresher|entry|no experience/.test(text)) return { expMin: 0, expMax: 1 };
  return { expMin: null, expMax: null };
}

const slugify = (text) => String(text || "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "job";

// Zoho Recruit (popular with Indian companies, *.zohorecruit.in/.com): the careers
// page carries every published job as JSON in <input type="hidden" id="jobs">
// (checked on real pages, Nov 2026; the RSS feed is off for most companies).
// null when the page has no job list at all; [] when the company has no openings.
function parseZohoJobs(html) {
  for (const input of String(html || "").match(/<input\b[^>]*>/g) || []) {
    const isList = /\bid="jobs"/.test(input);
    if (!isList && !/Posting_Title/.test(input)) continue;
    const value = (input.match(/\bvalue="([^"]*)"/) || [])[1];
    if (value === undefined || (!isList && !/Posting_Title/.test(value))) continue;
    try {
      const rows = JSON.parse(decodeEntities(value) || "[]");
      if (Array.isArray(rows)) return rows;
    } catch (_) {
      // a different hidden field; keep looking
    }
  }
  return null;
}

const zoho = {
  async list(board) {
    const html = await requestWithRetry(board.slug, { as: "text", timeoutMs: 30000 });
    const rows = parseZohoJobs(html);
    // A careers page without the job list (portal removed or renamed): gone, not an
    // error. Only Zoho's own removal wording counts: every page has "Oops" in its images.
    if (!rows) throw Object.assign(new Error("No Zoho Recruit job list on this page"), { status: /joblist has been removed|portal (?:is )?(?:not available|disabled)|page (?:you are looking for )?(?:does not|doesn't) exist/i.test(html) ? 404 : 0 });
    const host = new URL(board.slug).host;
    // Publish is the switch that lists a job; Keep_on_Career_Site=false jobs still show
    // (checked on a live page, 27 Nov 2026), so it isn't a filter.
    const jobs = rows
      .filter((row) => row.Publish !== false && row.id && row.Posting_Title)
      .map((row) => {
        const location = clean([row.City, row.State, row.Country].filter(Boolean).join(", "), 300);
        const remote = row.Remote_Job === true;
        return {
          externalId: String(row.id),
          title: clean(row.Posting_Title, 300),
          company: board.name || host.split(".")[0],
          location,
          locations: unique([location, clean(row.City, 100)]),
          countryCodes: unique([countryCode(row.Country)]),
          workplaceType: remote ? "remote" : null,
          remote: remote ? true : null,
          url: `${board.slug}/${row.id}/${slugify(row.Posting_Title)}?source=CareerSite`,
          description: htmlToText(row.Job_Description, 12000),
          postedAt: toIso(row.Date_Opened),
          detailRef: null,
          ...experienceFromText(row.Work_Experience),
        };
      });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

// Freshteam (Freshworks' ATS, *.freshteam.com): a public jobs widget feed with
// offices as "branches". A company that left answers with a normal page saying
// it "couldn't find" the domain: that board is gone.
function parseFreshteam(text) {
  const body = String(text || "").trim();
  if (!body.startsWith("{")) throw Object.assign(new Error("Freshteam board not found"), { status: /couldn't find|could not find/i.test(body) ? 404 : 0 });
  return JSON.parse(body);
}

const freshteam = {
  async list(board) {
    const data = parseFreshteam(await requestWithRetry(`https://${board.slug}/hire/widgets/jobs.json`, { as: "text" }));
    const branches = new Map((data.branches || []).map((branch) => [branch.id, branch]));
    const jobs = (data.jobs || [])
      .filter((job) => !job.deleted && job.title && job.url)
      .map((job) => {
        const branch = branches.get(job.branch_id) || {};
        const office = clean([branch.city, branch.state].filter(Boolean).join(", ") || branch.location, 300);
        const remotePlaces = clean(job.preferred_remote_job_locations, 200);
        return {
          externalId: String(job.id),
          title: clean(job.title, 300),
          company: board.name || board.slug.split(".")[0],
          location: clean([office, branch.country_code].filter(Boolean).join(", "), 300),
          locations: unique([office, clean(branch.location, 200), remotePlaces]),
          countryCodes: unique([countryCode(branch.country_code)]),
          workplaceType: job.remote ? "remote" : null,
          remote: job.remote ? true : null,
          url: job.url,
          description: htmlToText(job.description, 12000),
          postedAt: toIso(job.created_at),
          detailRef: null,
        };
      });
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

function parseWorkdaySlug(slug) {
  const url = new URL(slug);
  return { host: url.host, tenant: url.host.split(".")[0], site: url.pathname.split("/").filter(Boolean)[0] };
}

// Workday keyword search matches location text, so one "India" search returns
// the India subset of even 2,000-job global tenants.
const WORKDAY_TIMING = { pageGapMs: 500 };

const workday = {
  async list(board) {
    const { host, tenant, site } = parseWorkdaySlug(board.slug);
    const endpoint = `https://${host}/wday/cxs/${tenant}/${site}/jobs`;
    const jobs = [];
    let total = 0;
    for (let offset = 0; offset < 200; offset += 20) {
      // Workday counts requests, not boards: a big board's pages aren't fired back to back.
      if (offset) await sleep(WORKDAY_TIMING.pageGapMs);
      const data = await requestWithRetry(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: "India" }),
      });
      total = Number(data?.total || 0);
      const page = data?.jobPostings || [];
      for (const posting of page) {
        if (!posting.externalPath) continue;
        jobs.push({
          externalId: posting.externalPath,
          title: clean(posting.title, 300),
          company: board.name,
          location: clean(posting.locationsText, 300),
          locations: unique([clean(posting.locationsText, 300)]),
          countryCodes: [],
          workplaceType: null,
          remote: null,
          url: `https://${host}/${site}${posting.externalPath}`,
          description: "",
          postedAt: parseRelativePosted(posting.postedOn),
          detailRef: posting.externalPath,
        });
      }
      if (!page.length || offset + 20 >= total) break;
    }
    return { jobs, complete: jobs.length >= total, totalJobs: total };
  },
  async hydrate(board, job) {
    const { host, tenant, site } = parseWorkdaySlug(board.slug);
    const data = await requestWithRetry(`https://${host}/wday/cxs/${tenant}/${site}${job.detailRef}`);
    const info = data?.jobPostingInfo || {};
    const remoteType = String(info.remoteType || "").toLowerCase();
    return {
      description: htmlToText(info.jobDescription),
      locations: unique([clean(info.location, 200), ...(info.additionalLocations || []).map((value) => clean(value, 200))]),
      countryCodes: unique([countryCode(info.country?.descriptor)]),
      workplaceType: /remote/.test(remoteType) ? "remote" : /hybrid/.test(remoteType) ? "hybrid" : job.workplaceType,
      postedAt: toIso(info.startDate) || job.postedAt,
    };
  },
};

const darwinbox = {
  async list(board) {
    const jobs = [];
    let total = 0;
    for (let page = 1; page <= 10; page += 1) {
      const data = await requestWithRetry(`https://${board.slug}/ms/candidateapi/job?page=${page}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36" },
      });
      const message = data?.message || {};
      total = Number(message.jobscount || 0);
      const rows = message.jobs || [];
      for (const row of rows) {
        const location = clean(row.officelocation_show_arr || row.officelocation_arr, 300);
        jobs.push({
          externalId: String(row.id),
          title: clean(row.title || row.designation_display_name, 300),
          company: board.name,
          location,
          locations: unique([location]),
          countryCodes: /india/i.test(location) ? ["IN"] : [],
          workplaceType: null,
          remote: null,
          url: `https://${board.slug}/ms/candidate/careers/${row.id}`,
          description: "",
          postedAt: toIso(row.job_posting_on) || toIso(row.created_on),
          detailRef: String(row.id),
          expMin: Number.isFinite(Number(row.experience_from_num)) && row.experience_from_num !== "" ? Number(row.experience_from_num) : null,
          expMax: Number.isFinite(Number(row.experience_to_num)) && row.experience_to_num !== "" ? Number(row.experience_to_num) : null,
        });
      }
      if (!rows.length || jobs.length >= total) break;
    }
    return { jobs, complete: jobs.length >= total, totalJobs: total };
  },
  async hydrate(board, job) {
    const data = await requestWithRetry(`https://${board.slug}/ms/candidateapi/job/${job.detailRef}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36" },
    });
    // Detail payload is message.job[0]; the description field name varies by
    // tenant, so take the longest text field (its experience numbers are in months).
    const detail = data?.message?.job?.[0] || {};
    const longest = Object.values(detail)
      .filter((value) => typeof value === "string")
      .sort((a, b) => b.length - a.length)[0];
    return { description: longest && longest.length > 200 ? htmlToText(longest) : "" };
  },
};

// Keka and Oracle Cloud need tenant discovery and paging logic the legacy v1 radar
// already implements, so reuse it rather than duplicating it.
let radarModule = null;
function radar() {
  if (!radarModule) {
    radarModule = require("./legacy/sources/productCompanyRadar");
  }
  return radarModule;
}

function fromRadarJob(job) {
  return {
    externalId: String(job.id),
    title: clean(job.title, 300),
    company: clean(job.company, 160),
    location: clean(job.location, 300),
    locations: unique([clean(job.location, 300)]),
    countryCodes: [],
    workplaceType: null,
    remote: null,
    url: job.url,
    description: clean(job.description, 12000),
    postedAt: toIso(job.posted),
    detailRef: null,
  };
}

function radarAdapter(atsType, toSlug) {
  return {
    async list(board) {
      const company = { name: board.name || board.slug, atsType, atsSlug: toSlug(board), careersUrl: board.url || "" };
      const jobs = (await radar().fetchCompanyJobs(company)).map(fromRadarJob);
      return { jobs, complete: false, totalJobs: jobs.length };
    },
  };
}

const { FIRST_PARTY_ADAPTERS } = require("./firstparty");
const { FEED_ADAPTERS } = require("./feeds");

const ADAPTERS = {
  ...FIRST_PARTY_ADAPTERS,
  ...FEED_ADAPTERS,
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  workable,
  recruitee,
  workday,
  darwinbox,
  zoho,
  freshteam,
  keka: radarAdapter("keka", (board) => board.slug),
  oracle: radarAdapter("oracle_cloud", (board) => board.slug),
};

module.exports = { ADAPTERS, WORKDAY_TIMING, countryCode, experienceFromText, parseFreshteam, parseZohoJobs };
