const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { ADAPTERS, experienceFromText, parseZohoJobs } = require("../lib/ats");
const { normalizeBoard } = require("../lib/boards");
const { boardsFromIndex, discoverFromCommonCrawl } = require("../lib/ccDiscover");
const { boardsInText } = require("../lib/discover");
const { analyzeLocation } = require("../lib/location");
const { openDb } = require("../lib/db");

// Recorded from real public careers pages (Nov 2026), trimmed.
const FIXTURES = path.join(__dirname, "fixtures", "ats");
const read = (name) => fs.readFileSync(path.join(FIXTURES, name), "utf8");

function serve(t, routes) {
  const realFetch = global.fetch;
  t.after(() => { global.fetch = realFetch; });
  global.fetch = async (url) => {
    const hit = Object.entries(routes).find(([prefix]) => String(url).startsWith(prefix));
    const [status, body] = hit ? hit[1] : [404, "not found"];
    return { ok: status < 400, status, text: async () => body };
  };
}

test("Zoho Recruit: published jobs from the careers page's embedded list, with experience and a link to each job", async (t) => {
  serve(t, { "https://5dvdc.zohorecruit.in/jobs/Careers": [200, read("zoho-careers.html")] });
  const board = normalizeBoard("zoho", { url: "https://5dvdc.zohorecruit.in/jobs/Careers", name: "5D VDC" });
  const { jobs, complete } = await ADAPTERS.zoho.list(board);
  assert.equal(complete, true);
  assert.equal(jobs.length, 4, "the unpublished draft is left out");
  const mobile = jobs.find((job) => job.title === "Mobile Engineer (Android)");
  assert.equal(mobile.company, "5D VDC");
  assert.equal(mobile.location, "Kolkata, West Bengal, India");
  assert.deepEqual(mobile.countryCodes, ["IN"]);
  assert.deepEqual([mobile.expMin, mobile.expMax], [1, 3]);
  assert.equal(mobile.postedAt.slice(0, 10), "2026-11-23");
  assert.equal(mobile.url, "https://5dvdc.zohorecruit.in/jobs/Careers/43360000006125002/Mobile-Engineer-Android?source=CareerSite");
  assert.ok(mobile.description.length > 50);
  assert.equal(analyzeLocation(mobile).inIndia, true);
  const junior = jobs.find((job) => job.title === "Jr. Backend Engineer");
  assert.deepEqual([junior.expMin, junior.expMax], [0, 1]);
});

test("Zoho Recruit: a portal with no job list is gone; experience text in its common shapes", async (t) => {
  serve(t, { "https://gone.zohorecruit.in/jobs/Careers": [200, "<html><body>Oops! It seems that the joblist has been removed.</body></html>"] });
  await assert.rejects(ADAPTERS.zoho.list(normalizeBoard("zoho", { url: "https://gone.zohorecruit.in/jobs/Careers" })), (error) => error.status === 404);
  assert.equal(parseZohoJobs("<input type='hidden' id='other' value='x'>"), null);
  // No openings today: an empty list, not a gone board (and "Oops" in image names means nothing).
  serve(t, { "https://quiet.zohorecruit.in/jobs/Careers": [200, '<img src="images/Oops-recruit.jpg"><input type="hidden" value="[]" id="jobs">'] });
  assert.deepEqual((await ADAPTERS.zoho.list(normalizeBoard("zoho", { url: "https://quiet.zohorecruit.in/jobs/Careers" }))).jobs, []);
  serve(t, { "https://renamed.zohorecruit.in/jobs/Careers": [200, '<img src="images/Oops.jpg"><p>Welcome</p>'] });
  await assert.rejects(ADAPTERS.zoho.list(normalizeBoard("zoho", { url: "https://renamed.zohorecruit.in/jobs/Careers" })), (error) => error.status !== 404, "unclear: an error to retry, not gone");
  assert.deepEqual(experienceFromText("1-3 years"), { expMin: 1, expMax: 3 });
  assert.deepEqual(experienceFromText("2 to 5 Years"), { expMin: 2, expMax: 5 });
  assert.deepEqual(experienceFromText("5+ years"), { expMin: 5, expMax: null });
  assert.deepEqual(experienceFromText("Fresher"), { expMin: 0, expMax: 1 });
  assert.deepEqual(experienceFromText(""), { expMin: null, expMax: null });
});

test("Freshteam: jobs from the widget feed with their office; removed jobs and departed companies drop out", async (t) => {
  serve(t, {
    "https://cambridgetechnology.freshteam.com/hire/widgets/jobs.json": [200, read("freshteam-jobs.json")],
    "https://antino.freshteam.com/hire/widgets/jobs.json": [200, read("freshteam-gone.html")],
  });
  const board = normalizeBoard("freshteam", { url: "https://cambridgetechnology.freshteam.com/jobs", name: "Cambridge Technology" });
  const { jobs } = await ADAPTERS.freshteam.list(board);
  assert.equal(jobs.length, 3, "the deleted job is left out");
  const devops = jobs.find((job) => job.title === "DevOps Engineer");
  assert.equal(devops.company, "Cambridge Technology");
  assert.equal(devops.location, "Hyderabad, Telangana, IN");
  assert.deepEqual(devops.countryCodes, ["IN"]);
  assert.equal(devops.workplaceType, null);
  assert.equal(devops.postedAt.slice(0, 10), "2026-11-10");
  assert.match(devops.url, /^https:\/\/www\.ctepl\.com\/careers\/\?jobId=/);
  assert.equal(analyzeLocation(devops).inIndia, true);
  // A company that left Freshteam: "We couldn't find ..." is a gone board, not an error to retry.
  await assert.rejects(ADAPTERS.freshteam.list(normalizeBoard("freshteam", { url: "https://antino.freshteam.com" })), (error) => error.status === 404);
});

test("Real Work From Anywhere: worldwide-remote jobs from its RSS, 'Role at Company' split, '(Remote)' dropped", () => {
  const { parseRwfa } = require("../lib/feeds");
  const jobs = parseRwfa(fs.readFileSync(path.join(__dirname, "fixtures", "feeds", "realworkfromanywhere.xml"), "utf8"));
  assert.equal(jobs.length, 3);
  assert.equal(jobs[0].title, "Junior Market Analyst");
  assert.equal(jobs[0].company, "MEYA HOLDINGS LTD");
  assert.equal(jobs[0].location, "Remote (worldwide)");
  assert.equal(jobs[0].workplaceType, "remote");
  assert.equal(jobs[0].postedAt.slice(0, 10), "2026-11-24");
  assert.match(jobs[0].url, /^https:\/\/www\.realworkfromanywhere\.com\/jobs\/junior-market-analyst-remote-meya-holdings-ltd-4379$/);
  assert.equal(jobs[0].externalId, "junior-market-analyst-remote-meya-holdings-ltd-4379");
  assert.ok(jobs[0].description.length > 100);
  assert.equal(jobs[2].company, "SafetyWing");
  assert.equal(parseRwfa("<rss><item><title>No company here</title><link>https://x.test/1</link></item></rss>")[0], null);
});

test("board URLs: Zoho careers pages and Freshteam hosts become one board each", () => {
  assert.equal(normalizeBoard("zoho", { url: "https://acme.zohorecruit.in/jobs/Careers/123/Backend-Engineer?source=CareerSite" }).slug, "https://acme.zohorecruit.in/jobs/Careers");
  assert.equal(normalizeBoard("zoho", { slug: "https://acme.zohorecruit.com/jobs/Careers", url: "https://acme.zohorecruit.com/jobs/Careers" }).id, "zoho:https://acme.zohorecruit.com/jobs/careers");
  assert.equal(normalizeBoard("zoho", { url: "https://acme.zohorecruit.eu" }).slug, "https://acme.zohorecruit.eu/jobs/Careers");
  assert.equal(normalizeBoard("zoho", { url: "https://evil.example.com/jobs/Careers" }), null);
  assert.equal(normalizeBoard("freshteam", { url: "https://acme.freshteam.com/jobs/AbC123/backend" }).slug, "acme.freshteam.com");
  assert.equal(normalizeBoard("freshteam", { url: "https://www.freshteam.com/jobs" }), null);
  // Links in feed postings register the board too.
  const found = boardsInText("Apply: https://acme.zohorecruit.in/jobs/Careers/1/x and https://beta.freshteam.com/jobs/z", "Acme");
  assert.deepEqual(found.map((board) => board.id).sort(), ["freshteam:beta.freshteam.com", "zoho:https://acme.zohorecruit.in/jobs/careers"]);
});

test("Common Crawl discovery: careers pages from the URL index become new boards; a slow query only skips itself", async () => {
  const lines = [
    '{"url": "https://acme.freshteam.com/jobs"}',
    '{"url": "https://acme.freshteam.com/jobs/XyZ/backend-engineer"}',
    '{"url": "https://beta.zohorecruit.in/jobs/Careers/9/Engineer"}',
    "not json",
  ].join("\n");
  assert.deepEqual(boardsFromIndex(lines, "freshteam").map((board) => board.slug), ["acme.freshteam.com"]);

  const db = openDb(":memory:");
  const asked = [];
  const req = async (url) => {
    asked.push(url);
    if (url.endsWith("collinfo.json")) return [{ "cdx-api": "https://index.commoncrawl.org/CC-MAIN-2026-47-index" }];
    if (url.includes("freshteam")) return '{"url": "https://acme.freshteam.com/jobs"}\n{"url": "https://gamma.freshteam.com/jobs/a/b"}';
    if (url.includes("zohorecruit.in")) return '{"url": "https://beta.zohorecruit.in/jobs/Careers"}';
    throw new Error("504 Gateway Time-out");
  };
  const result = await discoverFromCommonCrawl(db, { req });
  assert.equal(result.added, 3);
  assert.deepEqual(result.byAts, { freshteam: 2, zoho: 1 });
  assert.equal(result.failed, 1, "the zohorecruit.com query timed out and was skipped");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM boards WHERE source = 'commoncrawl'").get().n, 3);
  // Run again: nothing new.
  assert.equal((await discoverFromCommonCrawl(db, { req })).added, 0);
  assert.ok(asked.some((url) => url.includes("url=*.freshteam.com/jobs") && url.includes("output=json")));
});
