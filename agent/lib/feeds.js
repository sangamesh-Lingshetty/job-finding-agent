"use strict";

// Remote-job feeds: public APIs that list jobs from many companies at once.
// Each feed is one "board" in the registry (like Amazon or Google), and each of
// its jobs keeps the real employer's name. They fill the gap the ATS crawl
// can't: remote roles at companies whose career page we don't know yet.
//
//   himalayas      ~7k remote jobs open to India (country filter), paged
//   jobicy         remote software jobs, one call
//   remoteok       remote jobs, one call
//   remotive       remote software jobs, one call (a small, delayed slice)
//   weworkremotely RSS of the programming categories
//   hn             Hacker News "Ask HN: Who is hiring?", this month's thread
//
// Terms we follow: every feed asks to be named as the source and linked back to,
// so jobs keep the feed's own URL (the Apply button opens it) and cards show the
// feed's name. Requests are spaced out; one sync a day.

const { clean, decodeEntities, htmlToText, requestWithRetry, sleep, toIso } = require("./util");

const HEADERS = { "User-Agent": "NextOffer job agent (+https://nextjoboffer.vercel.app)", Accept: "application/json, text/xml;q=0.9, */*;q=0.8" };
const get = (url, options = {}) => requestWithRetry(url, { headers: HEADERS, timeoutMs: 30000, ...options }, 3);

// ---------- where can the job be done from ----------

const WORLDWIDE = /\b(worldwide|anywhere|global|any location|all locations|remote ?- ?anywhere)\b/i;
const INDIA = /\bindia\b|\bindian?\b(?! ocean)|\bbengaluru\b|\bbangalore\b|\bhyderabad\b|\bpune\b|\bchennai\b|\bmumbai\b|\bdelhi\b|\bgurgaon\b|\bgurugram\b|\bnoida\b/i;

// restrictions: a list of countries (or one free-text line). Empty = worldwide.
// unstated: the feed gave no location at all (not the same as "anywhere").
function remoteWhere(restrictions, { unstated = false } = {}) {
  const list = (Array.isArray(restrictions) ? restrictions : [restrictions]).map((value) => clean(value, 120)).filter(Boolean);
  const text = list.join(", ");
  if (!list.length && unstated) return { location: "Remote", locations: ["Remote"], countryCodes: [], open: true };
  if (!list.length || WORLDWIDE.test(text)) return { location: "Remote (worldwide)", locations: ["Remote", "Worldwide"], countryCodes: [], open: true };
  if (INDIA.test(text)) return { location: "Remote (India)", locations: ["Remote", "India"], countryCodes: ["IN"], open: true };
  // Named regions that include India are left for the location rules to judge.
  if (/\b(apac|asia|asia[- ]pacific|south asia|emea|ist)\b/i.test(text)) return { location: `Remote (${text.slice(0, 120)})`, locations: ["Remote", text.slice(0, 120)], countryCodes: [], open: true };
  return { location: `Remote (${text.slice(0, 120)})`, locations: ["Remote"], countryCodes: [], open: false };
}

// Some feeds send UTF-8 text that was decoded as Latin-1 on their side ("â" for "—").
function fixText(value) {
  const text = String(value ?? "");
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text)) return text;
  const repaired = Buffer.from(text, "latin1").toString("utf8");
  return repaired.includes("\ufffd") ? text : repaired;
}

function job({ id, title, company, where, url, description, postedAt, salary = "" }) {
  return {
    externalId: String(id),
    title: clean(fixText(title), 300),
    company: clean(fixText(company), 200),
    location: where.location,
    locations: where.locations,
    countryCodes: where.countryCodes,
    workplaceType: "remote",
    remote: true,
    url,
    description: [salary ? `Salary: ${clean(salary, 120)}` : "", fixText(description)].filter(Boolean).join("\n"),
    postedAt: postedAt || null,
    detailRef: null,
  };
}
const keepOpen = (jobs) => jobs.filter((item) => item && item.title && item.url && item.company);

// ---------- Himalayas ----------

// The search endpoint answers 20 jobs a page, newest first, filtered to jobs that
// can be done from India (or anywhere). A full sync each day lets jobs that left
// the feed be closed; it stops early (and says so) if the feed pushes back.
const HIMALAYAS_MAX_PAGES = 450;
// Spacing between pages, and the wait after the feed refuses (tests shorten these).
// budgetMs: stop and keep a partial list well before the crawler's deadline for one board.
const HIMALAYAS_TIMING = { gapMs: 1500, coolDownMs: 65000, budgetMs: 30 * 60000 };
function fromHimalayas(item) {
  const where = remoteWhere(item.locationRestrictions || []);
  if (!where.open) return null;
  const salary = item.minSalary && item.maxSalary ? `${item.currency || ""} ${item.minSalary}-${item.maxSalary} ${item.salaryPeriod || ""}`.trim() : "";
  const level = (item.seniority || []).length ? `Seniority: ${item.seniority.join(", ")}` : "";
  return job({
    id: String(item.guid || item.applicationLink).split("/").pop(),
    title: item.title,
    company: item.companyName,
    where,
    url: String(item.applicationLink || item.guid || "").replace(/\?utm_source=api$/, ""),
    description: [level, htmlToText(item.description, 10000)].filter(Boolean).join("\n"),
    postedAt: item.pubDate ? new Date(item.pubDate * 1000).toISOString() : null,
    salary,
  });
}

const himalayas = {
  async list() {
    const jobs = [];
    let total = 0;
    let complete = false;
    const started = Date.now();
    for (let page = 1; page <= HIMALAYAS_MAX_PAGES; page += 1) {
      if (Date.now() - started > HIMALAYAS_TIMING.budgetMs) break; // partial: closes nothing
      let data;
      // The feed allows about a page a second; past that it refuses for a while.
      // Wait it out (up to three times) rather than stop at page 60.
      for (let attempt = 0; ; attempt += 1) {
        try {
          data = await get(`https://himalayas.app/jobs/api/search?country=India&page=${page}`);
          break;
        } catch (error) {
          if (attempt < 3 && [403, 429, 503].includes(error.status)) {
            await sleep(HIMALAYAS_TIMING.coolDownMs);
            continue;
          }
          if (jobs.length) break; // keep what we have; the next sync completes it
          throw error;
        }
      }
      if (!data) break;
      total = Number(data?.totalCount || total);
      const items = data?.jobs || [];
      jobs.push(...items.map(fromHimalayas));
      if (items.length < 20 || page * 20 >= total) {
        complete = true;
        break;
      }
      await sleep(HIMALAYAS_TIMING.gapMs);
    }
    return { jobs: keepOpen(jobs), complete, totalJobs: total };
  },
};

// ---------- Jobicy ----------

function fromJobicy(item) {
  const where = remoteWhere(item.jobGeo || "");
  if (!where.open) return null;
  const salary = item.salaryMin && item.salaryMax ? `${item.salaryCurrency || ""} ${item.salaryMin}-${item.salaryMax} ${item.salaryPeriod || ""}`.trim() : "";
  return job({
    id: item.id,
    title: decodeEntities(item.jobTitle),
    company: decodeEntities(item.companyName),
    where,
    url: item.url,
    description: [item.jobLevel ? `Seniority: ${item.jobLevel}` : "", htmlToText(item.jobDescription, 10000)].filter(Boolean).join("\n"),
    postedAt: toIso(item.pubDate),
    salary,
  });
}

const jobicy = {
  async list() {
    const data = await get("https://jobicy.com/api/v2/remote-jobs?count=100&industry=dev");
    const items = data?.jobs || [];
    return { jobs: keepOpen(items.map(fromJobicy)), complete: true, totalJobs: items.length };
  },
};

// ---------- Remote OK ----------

const SOFTWARE_TAGS = /\b(dev|developer|engineer|engineering|backend|back-end|frontend|front-end|full ?stack|software|javascript|typescript|node|python|golang|java|react|devops|sre|cloud|api)\b/i;
function fromRemoteOk(item) {
  if (!item?.id || !item.position) return null;
  if (!SOFTWARE_TAGS.test(`${item.position} ${(item.tags || []).join(" ")}`)) return null;
  const where = remoteWhere(item.location || "", { unstated: true });
  if (!where.open) return null;
  const salary = item.salary_min && item.salary_max ? `USD ${item.salary_min}-${item.salary_max} annual` : "";
  return job({
    id: item.id,
    title: decodeEntities(item.position),
    company: decodeEntities(item.company),
    where,
    url: String(item.url || item.apply_url || "").replace("remoteOK.com", "remoteok.com"),
    description: htmlToText(item.description, 10000),
    postedAt: toIso(item.date),
    salary,
  });
}

const remoteok = {
  async list() {
    const data = await get("https://remoteok.com/api");
    const items = (Array.isArray(data) ? data : []).filter((item) => item && item.id);
    return { jobs: keepOpen(items.map(fromRemoteOk)), complete: true, totalJobs: items.length };
  },
};

// ---------- Remotive ----------

function fromRemotive(item) {
  const where = remoteWhere(item.candidate_required_location || "");
  if (!where.open) return null;
  return job({
    id: item.id,
    title: item.title,
    company: item.company_name,
    where,
    url: item.url,
    description: htmlToText(item.description, 10000),
    postedAt: toIso(item.publication_date),
    salary: item.salary || "",
  });
}

const remotive = {
  async list() {
    const data = await get("https://remotive.com/api/remote-jobs?category=software-dev");
    const items = data?.jobs || [];
    return { jobs: keepOpen(items.map(fromRemotive)), complete: true, totalJobs: items.length };
  },
};

// ---------- We Work Remotely (RSS) ----------

const WWR_FEEDS = ["remote-back-end-programming-jobs", "remote-full-stack-programming-jobs", "remote-front-end-programming-jobs", "remote-devops-sysadmin-jobs"];
const tag = (xml, name) => {
  const match = xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`, "i"));
  return match ? decodeEntities(match[1].trim()) : "";
};

function parseWwr(xml) {
  return xml.split("<item>").slice(1).map((chunk) => {
    const title = tag(chunk, "title");
    const split = title.indexOf(":");
    const link = tag(chunk, "link") || tag(chunk, "guid");
    // The country list names every country allowed; "Anywhere in the World" is worldwide.
    const region = tag(chunk, "region");
    const countries = tag(chunk, "country");
    const where = /anywhere in the world/i.test(region) ? remoteWhere([]) : remoteWhere([region, countries].filter(Boolean).join(", "));
    if (!where.open || split < 0) return null;
    return job({
      id: link.split("/").pop(),
      title: title.slice(split + 1),
      company: title.slice(0, split),
      where,
      url: link,
      description: htmlToText(tag(chunk, "description"), 10000),
      postedAt: toIso(tag(chunk, "pubDate")),
    });
  });
}

const weworkremotely = {
  async list() {
    const jobs = [];
    for (const feed of WWR_FEEDS) {
      jobs.push(...parseWwr(await get(`https://weworkremotely.com/categories/${feed}.rss`, { as: "text" })));
      await sleep(800);
    }
    const unique = new Map(keepOpen(jobs).map((item) => [item.externalId, item]));
    return { jobs: [...unique.values()], complete: true, totalJobs: unique.size };
  },
};

// ---------- Hacker News: Who is hiring? ----------

// Posts follow a loose convention: "Company | Role | Location | REMOTE | link".
const ROLE_WORDS = /\b(engineers?|developers?|programmers?|architects?|sres?|devops|scientists?|leads?|cto|founding|full[- ]?stack|backend|back[- ]end|frontend|front[- ]end)\b/i;
const PLACE_WORDS = /\b(remote|onsite|on-site|in-office|hybrid|worldwide|anywhere|global|usa?|uk|eu|europe|emea|india|canada|gmt|utc|timezones?)\b/i;
const CITY_STATE = /\b[A-Z][a-z]+, ?[A-Z]{2}\b/;

// Someone looking for work who posted in the hiring thread ("Name | Backend
// Engineer | India. I'm a software engineer focused on ..."), not a company
// hiring. Seen in the November 2026 thread, where it scored as a top match.
const SEEKER_POST = /\b(?:i'?m|i am)\s+(?:a|an)\s+[\w\s/+.,-]{0,60}?(?:engineer|developer|programmer|designer|architect|student|graduate)\b|\b(?:i'?m|i am)\s+(?:currently\s+|actively\s+)?(?:looking for|seeking|open to)\s+(?:(?:a|an|new|my next|full[- ]time|part[- ]time|remote|contract|freelance)\s+)*(?:roles?|positions?|jobs?|opportunit\w*|work|employment)\b|\bhire me\b|\bmy (?:resume|cv)\b/i;
// "I'm looking for a Staff Engineer" is a hiring manager; "we're constantly hiring" a company.
const HIRING_POST = /\bwe(?:'re| are)\s+(?:\w+ly\s+)?(?:hiring|looking|seeking|building|growing)\b|\bjoin (?:us|our)\b|\bour (?:team|company|product|customers|platform|mission|stack|cto|ceo|founders?)\b|\bwe (?:build|offer|pay|need|use)\b|\bto apply\b|\bapply (?:at|here|via|on)\b|\byou(?:'d| would| will)\s+(?:report|work|join|own|lead)\b|\bwork with (?:me|us)\b/i;

function isSeekerPost(text) {
  return SEEKER_POST.test(text) && !HIRING_POST.test(text);
}

function parseHnPost(comment) {
  const text = String(comment.text || "");
  if (!text || comment.author === "whoishiring") return null;
  if (isSeekerPost(htmlToText(text, 4000))) return null;
  const firstLine = htmlToText(text.split(/<p>/i)[0], 600);
  const parts = firstLine.split(/\s*\|\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const company = parts[0].replace(/\(.*?\)/g, "").trim();
  const role = parts.slice(1).find((part) => ROLE_WORDS.test(part) && !/^https?:/i.test(part)) || "";
  const place = parts.slice(1).filter((part) => (PLACE_WORDS.test(part) || CITY_STATE.test(part)) && part !== role).join(", ");
  if (!company || !role || company.length > 80) return null;
  if (!/\bremote\b/i.test(firstLine) && !INDIA.test(firstLine)) return null; // our audience: remote or India
  const rest = place.replace(/\b(100% ?)?remote\b|\ball remote\b|\bfully\b|\bfull[- ]time\b|\bonly\b/gi, " ").replace(/[()]/g, " ").replace(/[\s,]+/g, " ").trim();
  const where = INDIA.test(place) ? remoteWhere(["India"]) : WORLDWIDE.test(place) || !rest ? remoteWhere([]) : remoteWhere(rest);
  if (!where.open) return null;
  return job({
    id: comment.id,
    title: role.slice(0, 200),
    company,
    where,
    url: `https://news.ycombinator.com/item?id=${comment.id}`,
    description: htmlToText(text, 10000),
    postedAt: toIso(comment.created_at),
  });
}

const hn = {
  async list() {
    const threads = await get("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=6");
    const hiring = (threads?.hits || []).find((hit) => /who is hiring/i.test(hit.title));
    if (!hiring) return { jobs: [], complete: false, totalJobs: 0 };
    const thread = await get(`https://hn.algolia.com/api/v1/items/${hiring.objectID}`, { timeoutMs: 60000 });
    const posts = (thread?.children || []).filter((child) => child && child.text);
    // Every company board a post links to, whatever the post's location: a
    // company hiring in the US may well hire in India too (lib/discover.js).
    const { boardsInText } = require("./discover");
    const boards = posts.flatMap((post) => boardsInText(post.text, htmlToText(String(post.text).split(/<p>/i)[0], 200).split("|")[0].trim()));
    // Only this month's thread is current: a full list, so posts that vanish are closed.
    return { jobs: keepOpen(posts.map(parseHnPost)), complete: true, totalJobs: posts.length, boards };
  },
};

// ---------- Real Work From Anywhere ----------

// RSS of remote jobs the companies say can be done from any country (so open to
// India), ~130 at a time; titles read "Role at Company" (checked 27 Nov 2026).
function parseRwfa(xml) {
  return String(xml || "")
    .split(/<item>/)
    .slice(1)
    .map((item) => {
      const pick = (tag) => (item.match(new RegExp(`<${tag}>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</${tag}>`)) || [])[1] || "";
      const heading = clean(decodeEntities(pick("title")), 400);
      const at = heading.lastIndexOf(" at ");
      const url = clean(pick("link") || pick("guid"), 500);
      if (at <= 0 || !/^https?:\/\//.test(url)) return null;
      return job({
        id: url.replace(/\/+$/, "").split("/").pop(),
        title: heading.slice(0, at).replace(/\s*\(remote\)\s*$/i, ""),
        company: heading.slice(at + 4),
        where: remoteWhere([]),
        url,
        description: htmlToText(pick("description"), 10000),
        postedAt: toIso(pick("pubDate")),
      });
    });
}

const realworkfromanywhere = {
  async list() {
    const jobs = keepOpen(parseRwfa(await get("https://www.realworkfromanywhere.com/rss.xml", { as: "text" })));
    return { jobs, complete: true, totalJobs: jobs.length };
  },
};

const FEED_ADAPTERS = { himalayas, jobicy, remoteok, remotive, weworkremotely, hn, realworkfromanywhere };

const FEED_BOARDS = [
  { id: "himalayas:himalayas", ats: "himalayas", slug: "himalayas", name: "Himalayas", url: "https://himalayas.app/jobs" },
  { id: "jobicy:jobicy", ats: "jobicy", slug: "jobicy", name: "Jobicy", url: "https://jobicy.com" },
  { id: "remoteok:remoteok", ats: "remoteok", slug: "remoteok", name: "Remote OK", url: "https://remoteok.com" },
  { id: "remotive:remotive", ats: "remotive", slug: "remotive", name: "Remotive", url: "https://remotive.com" },
  { id: "weworkremotely:weworkremotely", ats: "weworkremotely", slug: "weworkremotely", name: "We Work Remotely", url: "https://weworkremotely.com" },
  { id: "hn:whoishiring", ats: "hn", slug: "whoishiring", name: "Hacker News: Who is hiring?", url: "https://news.ycombinator.com/submitted?id=whoishiring" },
  { id: "realworkfromanywhere:realworkfromanywhere", ats: "realworkfromanywhere", slug: "realworkfromanywhere", name: "Real Work From Anywhere", url: "https://www.realworkfromanywhere.com" },
];

// Feeds are aggregators: a job found both here and on the employer's own ATS is
// the same job, and the employer's copy wins (see lib/canonical.js).
const FEED_SOURCES = new Set(Object.keys(FEED_ADAPTERS));
const FEED_LABELS = { himalayas: "Himalayas", jobicy: "Jobicy", remoteok: "Remote OK", remotive: "Remotive", weworkremotely: "We Work Remotely", hn: "HN Who's hiring", realworkfromanywhere: "Real Work From Anywhere" };

module.exports = { HIMALAYAS_TIMING, FEED_ADAPTERS, FEED_BOARDS, FEED_LABELS, FEED_SOURCES, fromHimalayas, fromJobicy, fromRemoteOk, fromRemotive, isSeekerPost, parseHnPost, parseRwfa, parseWwr, remoteWhere };
