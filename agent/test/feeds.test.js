"use strict";

// Remote-job feeds, tested against real responses recorded on 2026-11-18 and
// trimmed (agent/test/fixtures/feeds). If a feed changes its format, these fail
// before the daily run quietly stores nothing.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const feeds = require("../lib/feeds");
const { canonicalKey, canonicalCompany, canonicalTitle } = require("../lib/canonical");
const { dedupeEvaluations } = require("../lib/rank");
const { analyzeLocation } = require("../lib/location");

const FIXTURES = path.join(__dirname, "fixtures", "feeds");
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), "utf8");
const json = (name) => JSON.parse(fixture(name));

// Every adapter returns the same shape the ATS adapters return.
function assertJobShape(item) {
  assert.ok(item.externalId, "has an id");
  assert.ok(item.title && item.company, "has a title and company");
  assert.match(item.url, /^https:\/\//, "links to the source over https");
  assert.equal(item.workplaceType, "remote");
  assert.equal(item.remote, true);
  assert.ok(item.postedAt === null || !Number.isNaN(Date.parse(item.postedAt)), "posted date is ISO or empty");
  assert.ok(Array.isArray(item.countryCodes));
}

test("Himalayas: parses every job of a real page, keeps its own link, India or worldwide only", () => {
  const page = json("himalayas.json");
  const jobs = page.jobs.map(feeds.fromHimalayas).filter(Boolean);
  assert.equal(jobs.length, page.jobs.length, "a page filtered to India keeps everything");
  jobs.forEach(assertJobShape);
  assert.ok(jobs.every((item) => item.url.startsWith("https://himalayas.app/companies/")), "the Apply link is Himalayas' own page (their terms)");
  assert.ok(jobs.every((item) => !item.url.includes("utm_source")));
  assert.ok(jobs.some((item) => item.location === "Remote (India)" && item.countryCodes[0] === "IN"));
  assert.ok(jobs.some((item) => item.location === "Remote (worldwide)"));
  // A restriction list without India is dropped at the source.
  assert.equal(feeds.fromHimalayas({ ...page.jobs[0], locationRestrictions: ["Germany", "France"] }), null);
});

test("Himalayas: pages until the end, and keeps a partial sync (not 'complete') when the feed pushes back", async (t) => {
  const page = json("himalayas.json");
  const realFetch = global.fetch;
  t.after(() => { global.fetch = realFetch; });
  const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  const timing = { ...feeds.HIMALAYAS_TIMING };
  Object.assign(feeds.HIMALAYAS_TIMING, { gapMs: 0, coolDownMs: 0 });
  t.after(() => Object.assign(feeds.HIMALAYAS_TIMING, timing));
  const realSleep = require("../lib/util").sleep;
  let calls = 0;
  global.fetch = async (url) => {
    calls += 1;
    const n = Number(new URL(url).searchParams.get("page"));
    return reply({ ...page, totalCount: 45, jobs: n < 3 ? page.jobs : page.jobs.slice(0, 5) });
  };
  const full = await feeds.FEED_ADAPTERS.himalayas.list();
  assert.equal(calls, 3);
  assert.equal(full.complete, true);
  assert.equal(full.totalJobs, 45);

  calls = 0;
  global.fetch = async (url) => {
    calls += 1;
    return Number(new URL(url).searchParams.get("page")) === 1 ? reply({ ...page, totalCount: 999 }) : reply({ error: "slow down" }, 403);
  };
  const partial = await feeds.FEED_ADAPTERS.himalayas.list();
  assert.equal(partial.complete, false, "a partial list must not close jobs it didn't see");
  assert.equal(partial.jobs.length, page.jobs.length);
  assert.ok(calls >= 5, "a refusal is waited out and retried before giving up");

  // A short refusal (a rate limit) is waited out, and the sync completes.
  let refused = 0;
  global.fetch = async (url) => {
    const n = Number(new URL(url).searchParams.get("page"));
    if (n === 2 && refused < 2) { refused += 1; return reply({ error: "slow down" }, 429); }
    return reply({ ...page, totalCount: 40, jobs: page.jobs });
  };
  const recovered = await feeds.FEED_ADAPTERS.himalayas.list();
  assert.equal(recovered.complete, true);
  assert.equal(refused, 2);
  assert.ok(realSleep);
});

test("Remote OK: software roles only, mis-encoded text repaired, empty location means 'not stated'", () => {
  const items = json("remoteok.json");
  assert.match(items[0].legal, /link back/i, "the first row is their terms, not a job");
  const jobs = items.slice(1).map(feeds.fromRemoteOk).filter(Boolean);
  assert.ok(jobs.length > 0);
  jobs.forEach(assertJobShape);
  assert.ok(jobs.every((item) => !/â/.test(item.title)), "no mojibake");
  assert.ok(jobs.some((item) => item.title.includes("—")), "the dash came back");
  assert.ok(jobs.every((item) => item.url.startsWith("https://remoteok.com/")));
  const unstated = jobs.find((item) => item.location === "Remote");
  assert.ok(unstated, "a job with no location is 'Remote', not 'worldwide'");
  assert.equal(analyzeLocation(unstated).remoteScope, "unspecified");
});

test("Jobicy, Remotive and We Work Remotely: real samples parse; country-locked jobs are dropped", () => {
  const jobicy = json("jobicy.json").jobs;
  const fromJobicy = jobicy.map(feeds.fromJobicy).filter(Boolean);
  fromJobicy.forEach(assertJobShape);
  const geos = jobicy.map((item) => item.jobGeo);
  assert.equal(fromJobicy.length, geos.filter((geo) => /anywhere|india|apac|asia|emea/i.test(geo)).length, "kept exactly the ones India can apply to");

  const remotive = json("remotive.json").jobs.map(feeds.fromRemotive).filter(Boolean);
  assert.ok(remotive.length > 0);
  remotive.forEach(assertJobShape);
  assert.ok(remotive.every((item) => item.url.startsWith("https://remotive.com/")));

  const wwr = feeds.parseWwr(fixture("wwr.rss")).filter(Boolean);
  assert.equal(wwr.length, 6);
  wwr.forEach(assertJobShape);
  const dropbox = wwr.find((item) => item.company === "Dropbox");
  assert.equal(dropbox.title, "Backend Product Software Engineer", "'Company: Role' is split");
  assert.equal(dropbox.location, "Remote (worldwide)", "'Anywhere in the World' is worldwide");
});

test("HN Who is hiring: keeps remote roles India can take, drops US-only, onsite, citizenship and narrow time zones", () => {
  const thread = json("hn-thread.json");
  const byCompany = (name) => thread.children.find((child) => child.text.includes(name));
  const parse = (name) => feeds.parseHnPost(byCompany(name));
  const kept = parse("Simple Analytics");
  assert.deepEqual([kept.company, kept.title, kept.location], ["Simple Analytics", "DevOps Engineer", "Remote (worldwide)"]);
  assert.match(kept.url, /^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/);
  assert.equal(parse("MixRank").title, "Software Engineers", "plural roles count");
  assert.equal(parse("MixRank").company, "MixRank", "batch tags like (YC S11) are removed from the name");
  for (const name of ["Synteq", "ORFF Maestra", "Lyra", "Kraus Hamdani", "PostHog", "Shepherd", "Open Education"]) {
    assert.equal(parse(name), null, `${name} is not open to someone in India`);
  }
  assert.equal(parse("We The Flywheel"), null, "not an engineering role");
  assert.equal(feeds.parseHnPost({ ...byCompany("Simple Analytics"), author: "whoishiring" }), null);
});

test("canonical key: the same job across sources gets the same key, different jobs don't", () => {
  const same = [
    [{ company: "Supabase, Inc.", title: "Software Engineer - Storage (Remote)" }, { company: "supabase", title: "Software Engineer, Storage" }],
    [{ company: "Mindly.io", title: "Sr. Full-Stack Developer | Remote" }, { company: "Mindly", title: "Senior Fullstack Developer" }],
    [{ company: "Acme Technologies Pvt Ltd", title: "Backend Engineer – Bengaluru" }, { company: "ACME", title: "Back-end Engineer (India)" }],
  ];
  for (const [a, b] of same) assert.equal(canonicalKey(a), canonicalKey(b), `${a.title} = ${b.title}`);
  const different = [
    [{ company: "Acme", title: "Backend Engineer" }, { company: "Acme", title: "Backend Engineer II" }],
    [{ company: "Acme", title: "Backend Engineer" }, { company: "Acme", title: "Senior Backend Engineer" }],
    [{ company: "Acme", title: "Backend Engineer" }, { company: "Apex", title: "Backend Engineer" }],
    [{ company: "Acme", title: "Backend Engineer", mode: "remote" }, { company: "Acme", title: "Backend Engineer", mode: "onsite" }],
  ];
  for (const [a, b] of different) assert.notEqual(canonicalKey(a), canonicalKey(b), `${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  assert.equal(canonicalCompany("Talan"), "talan");
  assert.equal(canonicalTitle("🚀 Senior Backend Engineer (Node.js / TypeScript)"), "senior backend engineer");
});

test("dedupe: the employer's own listing wins over a feed copy, and remembers where else it was listed", () => {
  const item = (ats, company, title, score) => ({ job: { ats, company, title, description: "" }, mode: "remote", score });
  const direct = item("ashby", "Supabase", "Software Engineer, Storage", 70);
  const viaFeed = item("himalayas", "Supabase Inc", "Software Engineer - Storage", 80);
  const viaOther = item("remoteok", "supabase", "Software Engineer (Storage)", 75);
  const unrelated = item("himalayas", "Other Co", "Backend Engineer", 60);
  const result = dedupeEvaluations([viaFeed, direct, viaOther, unrelated]);
  assert.equal(result.length, 2);
  const winner = result.find((entry) => entry.job.company === "Supabase");
  assert.equal(winner.job.ats, "ashby", "direct wins even with a lower score");
  assert.deepEqual(winner.alsoOn.sort(), ["himalayas", "remoteok"]);
  // Two feeds, no employer listing: the better score wins.
  const feedsOnly = dedupeEvaluations([viaOther, viaFeed]);
  assert.equal(feedsOnly.length, 1);
  assert.equal(feedsOnly[0].job.ats, "himalayas");
  assert.deepEqual(feedsOnly[0].alsoOn, ["remoteok"]);
});

test("every feed is registered as a board with an adapter and a label", () => {
  const { ADAPTERS } = require("../lib/ats");
  for (const board of feeds.FEED_BOARDS) {
    assert.ok(ADAPTERS[board.ats], `${board.ats} has an adapter`);
    assert.ok(feeds.FEED_LABELS[board.ats], `${board.ats} has a label`);
    assert.equal(board.id, `${board.ats}:${board.slug}`);
  }
});

test("merge: the employer's link is shown, scored with the best-informed copy, so a job never vanishes", () => {
  const { dedupeEvaluations: dedupe } = require("../lib/rank");
  const direct = { job: { id: "d", ats: "workable", company: "Super Speciosa", title: "ERPNext Developer", description: "" }, mode: "remote", score: 43, reasons: ["employer"] };
  const feed = { job: { id: "f", ats: "himalayas", company: "Super Speciosa", title: "ERPNext Developer", description: "" }, mode: "remote", score: 48, reasons: ["open to India"] };
  const [merged] = dedupe([direct, feed]);
  assert.equal(merged.job.id, "d", "the employer's listing is the one shown and linked");
  assert.equal(merged.score, 48, "with the better-informed evaluation");
  assert.deepEqual(merged.reasons, ["open to India"]);
  assert.deepEqual(merged.alsoOn, ["himalayas"]);
});

test("employer veto: a feed copy the company's own listing contradicts is dropped", () => {
  const { employerVetoes } = require("../lib/rank");
  const item = (id, ats, title, ok, mode) => ({ job: { id, ats, company: "Dropbox", title }, ok, mode });
  // The company says "Remote, Mexico only" (rejected); the feed says "anywhere" (passed).
  assert.deepEqual([...employerVetoes([item("d1", "greenhouse", "Backend Engineer", false), item("f1", "weworkremotely", "Backend Engineer", true, "remote")])], ["f1"]);
  // The company lists it as an office job; the feed says remote.
  assert.deepEqual([...employerVetoes([item("d2", "workday", "SDE 1", true, "onsite"), item("f2", "himalayas", "SDE 1", true, "remote")])], ["f2"]);
  // Same job, same mode, both fine: kept (the merge shows it once).
  assert.equal(employerVetoes([item("d3", "ashby", "SRE", true, "remote"), item("f3", "himalayas", "SRE", true, "remote")]).size, 0);
  // No employer listing at all: the feed is all we have.
  assert.equal(employerVetoes([item("f4", "hn", "Founding Engineer", true, "remote")]).size, 0);
});

test("HN: a job seeker's post in the hiring thread is not a job", () => {
  // Shape of a real November 2026 post (name and details changed).
  const seeker = { id: 1, author: "someone", created_at: "2026-11-02T10:00:00Z", text: "Ravi Kumar | Software Engineer / Backend Engineer | India (REMOTE / ONSITE)<p>I&#x27;m a software engineer focused on backend development, primarily working with Java and Python.<p>Technical Skills: Spring Boot, PostgreSQL, Redis" };
  assert.equal(feeds.parseHnPost(seeker), null);
  // Founders write "I'm" too; a company hiring says so.
  const hiring = { id: 2, author: "founder", created_at: "2026-11-02T10:00:00Z", text: "Acme | Backend Engineer | REMOTE (India)<p>I&#x27;m a founding engineer at Acme and we&#x27;re hiring backend engineers. Email jobs@acme.example" };
  assert.equal(feeds.parseHnPost(hiring).company, "Acme");
  assert.equal(feeds.isSeekerPost("Looking for a senior engineer to own our API. Apply at acme.example/jobs"), false);
  assert.equal(feeds.isSeekerPost("I am currently looking for a remote backend role. My resume: example.com/cv"), true);
});

test("feed copy of an evergreen role: the employer's own listing is shown (its form can be auto-filled)", () => {
  const { openDb } = require("../lib/db");
  const { JobPool, buildProfile } = require("../lib/match");
  const db = openDb(":memory:");
  const now = Date.now();
  const day = (n) => new Date(now - n * 86400000).toISOString();
  const add = db.prepare(`INSERT INTO jobs (id, board_id, ats, company, title, location, workplace_type, url, description, posted_at, first_seen, last_seen, status, canonical_key)
    VALUES (?, ?, ?, ?, ?, ?, 'remote', ?, ?, ?, ?, ?, 'open', ?)`);
  const desc = "Build Node.js and PostgreSQL services. 1-3 years of experience. Remote, open to candidates in India.";
  const row = (id, ats, company, title, location, url, posted) =>
    add.run(id, `${ats}:${company}`, ats, company, title, location, url, desc, posted, posted, day(0), canonicalKey({ company, title }));
  // Himalayas re-dated the role last week; the company posted it 300 days ago and still lists it today.
  row("himalayas:himalayas:a1", "himalayas", "Acme", "Backend Engineer", "Remote (India)", "https://himalayas.app/companies/acme/jobs/a1", day(5));
  row("lever:acme:a1", "lever", "Acme", "Backend Engineer", "India", "https://jobs.lever.co/acme/a1", day(300));
  // Another company: its own listing is US-only, so the feed's "open to India" copy is dropped.
  row("himalayas:himalayas:b1", "himalayas", "Beta", "Backend Engineer", "Remote (India)", "https://himalayas.app/companies/beta/jobs/b1", day(5));
  row("greenhouse:beta:b1", "greenhouse", "Beta", "Backend Engineer", "Remote - US only", "https://boards.greenhouse.io/beta/jobs/b1", day(300));
  // A feed job with no employer copy stays as it is.
  row("himalayas:himalayas:c1", "himalayas", "Gamma", "Backend Engineer", "Remote (India)", "https://himalayas.app/companies/gamma/jobs/c1", day(5));
  const profile = buildProfile({ families: ["backend"], years: 2, skillsPrimary: ["Node.js", "PostgreSQL"], modes: { remote: true } });
  const { matches, summary } = new JobPool(db).match(profile, { limit: 50 });
  const byCompany = Object.fromEntries(matches.map((item) => [item.job.company, item]));
  assert.equal(byCompany.Acme.job.id, "lever:acme:a1", "the employer's listing replaces the feed copy");
  assert.equal(byCompany.Acme.job.url, "https://jobs.lever.co/acme/a1");
  assert.deepEqual(byCompany.Acme.alsoOn, ["himalayas"]);
  assert.ok(byCompany.Acme.cautions.some((text) => /still open there/.test(text)), "says it's an older posting, still open");
  assert.equal(byCompany.Beta, undefined, "the employer's US-only listing wins over the feed's claim");
  assert.equal(byCompany.Gamma.job.id, "himalayas:himalayas:c1");
  assert.equal(summary.employerListings, 1);
  // The hosted site's job file carries the employer copies too (they'd fail its age filter alone).
  const { exportPoolRows } = require("../lib/match");
  const exported = exportPoolRows(db, { now }).map((r) => r.id);
  assert.ok(exported.includes("lever:acme:a1") && exported.includes("himalayas:himalayas:a1"));
  const hosted = new JobPool(null, { rows: exportPoolRows(db, { now }), version: "t" }).match(profile, { limit: 50 }).matches;
  assert.equal(hosted.find((item) => item.job.company === "Acme").job.id, "lever:acme:a1", "same result on the hosted site");
});
