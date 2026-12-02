"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { openDb } = require("../lib/db");
const { ADAPTERS } = require("../lib/ats");
const { crawlBoards } = require("../lib/crawl");
const { boardsInText, discoverBoards, registryHealth } = require("../lib/discover");
const { sourceStats } = require("../lib/sourcesReport");

const thread = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "feeds", "hn-thread.json"), "utf8"));

test("discovery: ATS board links in posts become registry rows, in the ids the crawler uses", () => {
  const text = `Apply: https:&#x2F;&#x2F;jobs.ashbyhq.com&#x2F;acme&#x2F;3f2a or https://job-boards.greenhouse.io/zeta/jobs/123
    also https://boards.greenhouse.io/embed/job_board?for=omega and https://jobs.lever.co/curai/abc-def
    https://apply.workable.com/kappa/j/ABC, https://jobs.smartrecruiters.com/Visa/744000, https://beta.recruitee.com/o/dev
    https://acme.wd5.myworkdayjobs.com/en-US/External/job/Remote/Engineer_R1 and https://jobs.ashbyhq.com/jobs (not a company)`;
  const ids = boardsInText(text, "Acme").map((board) => board.id).sort();
  assert.deepEqual(ids, [
    "ashby:acme",
    "greenhouse:omega",
    "greenhouse:zeta",
    "lever:curai",
    "recruitee:beta",
    "smartrecruiters:visa",
    "workable:kappa",
    "workday:https://acme.wd5.myworkdayjobs.com/external",
  ]);
  const ashby = boardsInText(text).find((board) => board.ats === "ashby");
  assert.equal(ashby.url, "https://jobs.ashbyhq.com/acme");
});

test("discovery on the real HN thread finds company boards; already-known ones are not re-added", () => {
  const all = thread.children.flatMap((child) => boardsInText(child.text));
  assert.ok(all.length >= 1, "the recorded thread links at least one board");
  const db = openDb(":memory:");
  // A feed job whose posting links a board.
  const stamp = new Date().toISOString();
  const add = db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, description, first_seen, last_seen, status) VALUES (?, 'hn:whoishiring', 'hn', ?, 'Engineer', ?, ?, ?, ?, 'open')");
  add.run("hn:1", "Acme", "https://news.ycombinator.com/item?id=1", "Apply at https://jobs.ashbyhq.com/acme-new", stamp, stamp);
  add.run("hn:2", "Zeta", "https://news.ycombinator.com/item?id=2", "https://jobs.lever.co/zeta-known", stamp, stamp);
  db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at) VALUES ('lever:zeta-known', 'lever', 'zeta-known', 'Zeta', 'seed', ?)").run(stamp);
  const result = discoverBoards(db);
  assert.deepEqual([result.scanned, result.linked, result.added], [2, 2, 1]);
  const row = db.prepare("SELECT * FROM boards WHERE id = 'ashby:acme-new'").get();
  assert.equal(row.source, "discovered");
  assert.equal(row.name, "Acme");
  assert.ok(row.next_check_at, "due on the next crawl");
  assert.equal(discoverBoards(db).added, 0, "running again adds nothing");
  assert.equal(registryHealth(db).find((r) => r.ats === "ashby").discovered, 1);
});

test("crawl: a feed stores its jobs with canonical keys, registers linked boards, and closes jobs that left the feed", async (t) => {
  const db = openDb(":memory:");
  const original = ADAPTERS.hn.list;
  t.after(() => { ADAPTERS.hn.list = original; });
  const feedJob = (id, title, company) => ({ externalId: id, title, company, location: "Remote (worldwide)", locations: ["Remote", "Worldwide"], countryCodes: [], workplaceType: "remote", remote: true, url: `https://news.ycombinator.com/item?id=${id}`, description: "A remote role.", postedAt: new Date().toISOString(), detailRef: null });
  ADAPTERS.hn.list = async () => ({
    jobs: [feedJob("1", "Senior Backend Engineer (Remote)", "Acme, Inc."), feedJob("2", "Data Engineer", "Zeta")],
    complete: true,
    totalJobs: 2,
    boards: [{ id: "ashby:acme", ats: "ashby", slug: "acme", name: "Acme", url: "https://jobs.ashbyhq.com/acme" }],
  });
  const first = await crawlBoards(db, { ats: "hn", log: () => {} });
  assert.equal(first.ok, 1);
  assert.equal(first.discovered, 1);
  const stored = db.prepare("SELECT id, canonical_key, status FROM jobs ORDER BY id").all();
  assert.deepEqual(stored.map((row) => [row.id, row.canonical_key, row.status]), [
    ["hn:whoishiring:1", "acme|senior backend engineer|", "open"],
    ["hn:whoishiring:2", "zeta|data engineer|", "open"],
  ]);
  assert.ok(db.prepare("SELECT 1 FROM boards WHERE id = 'ashby:acme' AND source = 'discovered'").get());
  // Every feed board exists, even on a database made before feeds.
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM boards WHERE source = 'feeds'").get().n, require("../lib/feeds").FEED_BOARDS.length);

  // Next month: job 2 is gone from the thread, so it is closed.
  ADAPTERS.hn.list = async () => ({ jobs: [feedJob("1", "Senior Backend Engineer (Remote)", "Acme, Inc.")], complete: true, totalJobs: 1, boards: [] });
  db.prepare("UPDATE boards SET next_check_at = NULL WHERE id = 'hn:whoishiring'").run();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await crawlBoards(db, { ats: "hn", log: () => {} });
  assert.equal(db.prepare("SELECT status FROM jobs WHERE id = 'hn:whoishiring:2'").get().status, "closed");
  assert.equal(db.prepare("SELECT status FROM jobs WHERE id = 'hn:whoishiring:1'").get().status, "open");
});

test("source stats: a feed job that is also on the employer's ATS counts as a duplicate", () => {
  const db = openDb(":memory:");
  const stamp = new Date().toISOString();
  const add = db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, first_seen, last_seen, status, canonical_key) VALUES (?, ?, ?, ?, ?, 'https://x', ?, ?, 'open', ?)");
  add.run("ashby:acme:1", "ashby:acme", "ashby", "Acme", "Backend Engineer", stamp, stamp, "acme|backend engineer|");
  add.run("himalayas:himalayas:a", "himalayas:himalayas", "himalayas", "Acme Inc", "Backend Engineer (Remote)", stamp, stamp, "acme|backend engineer|");
  add.run("himalayas:himalayas:b", "himalayas:himalayas", "himalayas", "Other", "Frontend Engineer", stamp, stamp, "other|frontend engineer|");
  const stats = sourceStats(db);
  assert.equal(stats.direct, 1);
  assert.deepEqual([stats.feeds.himalayas.open, stats.feeds.himalayas.duplicateOfDirect, stats.feeds.himalayas.duplicateRate], [2, 1, 0.5]);
});

test("crawl: a new listing of a job the board had over a week ago is marked as a repost, not new", async (t) => {
  const db = openDb(":memory:");
  const { toCard } = require("../lib/report");
  const original = ADAPTERS.hn.list;
  t.after(() => { ADAPTERS.hn.list = original; });
  const old = new Date(Date.now() - 12 * 86400000).toISOString();
  // The same job, listed 12 days ago under another id, since closed.
  db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at) VALUES ('hn:whoishiring', 'hn', 'whoishiring', 'HN', 'feeds', ?)").run(old);
  db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, first_seen, last_seen, status, canonical_key) VALUES ('hn:whoishiring:old', 'hn:whoishiring', 'hn', 'Acme', 'Backend Engineer', 'https://x', ?, ?, 'closed', 'acme|backend engineer|')").run(old, old);
  const listing = (id, title) => ({ externalId: id, title, company: "Acme", location: "Remote (worldwide)", locations: [], countryCodes: [], workplaceType: "remote", remote: true, url: `https://news.ycombinator.com/item?id=${id}`, description: "", postedAt: null, detailRef: null });
  ADAPTERS.hn.list = async () => ({ jobs: [listing("new", "Backend Engineer (Remote)"), listing("other", "Data Engineer")], complete: true, totalJobs: 2 });
  await crawlBoards(db, { ats: "hn", log: () => {} });
  const repost = db.prepare("SELECT * FROM jobs WHERE id = 'hn:whoishiring:new'").get();
  assert.equal(repost.reposted_from, old);
  assert.equal(db.prepare("SELECT reposted_from FROM jobs WHERE id = 'hn:whoishiring:other'").get().reposted_from, null);
  const card = (job) => toCard({ job, location: { cities: [] }, freshness: { ageDays: 0, basis: "first seen" }, experience: { min: null, max: null }, mode: "remote", score: 80, reasons: [], cautions: [] }, Date.now());
  assert.equal(card(repost).isNew, false, "no New badge");
  assert.equal(card(repost).reposted, old);
  assert.equal(card(db.prepare("SELECT * FROM jobs WHERE id = 'hn:whoishiring:other'").get()).isNew, true);
});

test("overlap: the registry boards of companies that also appear on a feed, if not crawled in the last day", () => {
  const { overlapBoards } = require("../lib/sourcesReport");
  const db = openDb(":memory:");
  const stamp = new Date().toISOString();
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  const board = db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at, last_checked_at) VALUES (?, ?, ?, ?, 'seed', ?, ?)");
  board.run("ashby:supabase", "ashby", "supabase", "Supabase", old, old);
  board.run("lever:acme", "lever", "acme", null, old, old);
  board.run("greenhouse:fresh", "greenhouse", "fresh", "Fresh Co", old, stamp);
  board.run("greenhouse:other", "greenhouse", "other", "Other", old, old);
  const job = db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, first_seen, last_seen, status) VALUES (?, ?, ?, ?, 'Engineer', 'https://x', ?, ?, 'open')");
  job.run("himalayas:himalayas:1", "himalayas:himalayas", "himalayas", "Supabase, Inc.", stamp, stamp);
  job.run("hn:whoishiring:2", "hn:whoishiring", "hn", "ACME", stamp, stamp);
  job.run("hn:whoishiring:3", "hn:whoishiring", "hn", "Fresh Co", stamp, stamp);
  assert.deepEqual(overlapBoards(db).sort(), ["ashby:supabase", "lever:acme"], "matched by name or slug; fresh boards skipped; unrelated boards skipped");
});

// Boards of one site, for the refusal tests (nothing leaves this machine: the adapter is replaced).
function siteBoards(db, ats, count) {
  const stamp = new Date().toISOString();
  const add = db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at) VALUES (?, ?, ?, ?, 'seed', ?)");
  for (let i = 0; i < count; i += 1) add.run(`${ats}:co${i}`, ats, `co${i}`, `Co ${i}`, stamp);
}
const FAST = { startGapMs: 5, maxGapMs: 20, restAfter: 3, coolDowns: 1, coolDownMs: 10 };

test("crawl: a site that says 'too many requests' is slowed down and the board retried", async (t) => {
  const db = openDb(":memory:");
  siteBoards(db, "lever", 4);
  const original = ADAPTERS.lever.list;
  t.after(() => { ADAPTERS.lever.list = original; });
  let calls = 0;
  ADAPTERS.lever.list = async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("HTTP 429"), { status: 429 });
    return { jobs: [], complete: true, totalJobs: 0 };
  };
  const stats = await crawlBoards(db, { ats: "lever", backoff: FAST, log: () => {} });
  assert.equal(stats.ok, 4, "the refused board succeeded on its second, slower try");
  assert.deepEqual([stats.failed, stats.refused], [0, 0]);
  assert.match(stats.bySite, /lever 4\/4/);
});

test("crawl: a site that keeps refusing rests until the next run; its boards stay due, not failed", async (t) => {
  const db = openDb(":memory:");
  siteBoards(db, "lever", 12);
  const original = ADAPTERS.lever.list;
  t.after(() => { ADAPTERS.lever.list = original; });
  ADAPTERS.lever.list = async () => { throw Object.assign(new Error("HTTP 403"), { status: 403 }); };
  const lines = [];
  const stats = await crawlBoards(db, { ats: "lever", concurrency: 1, backoff: FAST, log: (line) => lines.push(line) });
  // Three refusals: a cool-down, then three more: the site rests.
  assert.equal(stats.refused, 6);
  assert.equal(stats.resting, 6, "the other six weren't touched");
  assert.ok(lines.some((line) => /lever: refused 3 times in a row \(HTTP 403\); pausing it/.test(line)));
  assert.ok(lines.some((line) => /lever: still refusing after 1 cool-downs/.test(line)));
  assert.match(stats.bySite, /lever 0\/12 \(6 refused, 6 resting\)/);
  const untouched = db.prepare("SELECT COUNT(*) AS n FROM boards WHERE ats = 'lever' AND last_checked_at IS NULL").get().n;
  assert.equal(untouched, 6, "still due on the next run");
  // A 404 is a board that's gone, counted apart from refusals.
  ADAPTERS.lever.list = async () => { throw Object.assign(new Error("HTTP 404"), { status: 404 }); };
  const gone = await crawlBoards(db, { ats: "lever", concurrency: 1, backoff: FAST, log: () => {} });
  assert.equal(gone.gone, gone.boards);
});

test("crawl: 'too many requests' gets long breaks before the site is given up for the day", async (t) => {
  const db = openDb(":memory:");
  siteBoards(db, "lever", 12);
  const original = ADAPTERS.lever.list;
  t.after(() => { ADAPTERS.lever.list = original; });
  // Refuses the first nine requests, then answers: the two short cool-downs
  // aren't enough, the long break is.
  let calls = 0;
  ADAPTERS.lever.list = async () => {
    calls += 1;
    if (calls <= 12) throw Object.assign(new Error("HTTP 429"), { status: 429 });
    return { jobs: [], complete: true, totalJobs: 0 };
  };
  const lines = [];
  const patient = { ...FAST, longRests: 2, longRestMs: 15, easeAfter: 2 };
  const stats = await crawlBoards(db, { ats: "lever", concurrency: 1, backoff: patient, log: (line) => lines.push(line) });
  assert.ok(lines.some((line) => /lever: still refusing; a 0 s break \(1 of 2\)/.test(line)));
  assert.equal(stats.resting, 0, "it carried on");
  assert.equal(stats.ok, 6, "every board after the six refused ones was read");
  // A break that wouldn't end inside the time budget isn't started.
  const second = openDb(":memory:");
  siteBoards(second, "lever", 12);
  calls = -1000;
  ADAPTERS.lever.list = async () => { throw Object.assign(new Error("HTTP 429"), { status: 429 }); };
  const short = await crawlBoards(second, { ats: "lever", concurrency: 1, budgetMinutes: 1, backoff: { ...FAST, longRests: 2, longRestMs: 5 * 60000 }, log: () => {} });
  assert.equal(short.resting, 6);
});

test("crawl: producers not read recently go first, so a refusing site rotates through them", () => {
  const db = openDb(":memory:");
  const add = db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at, india_jobs, last_checked_at, last_ok_at) VALUES (?, 'workday', ?, ?, 'seed', ?, ?, ?, ?)");
  const stamp = "2026-11-20T00:00:00.000Z";
  add.run("big-read-today", "a", "A", stamp, 150, "2026-12-01T01:00:00.000Z", "2026-12-01T01:00:00.000Z");
  add.run("small-unread", "b", "B", stamp, 3, "2026-12-01T01:00:00.000Z", "2026-11-27T01:00:00.000Z");
  add.run("big-unread", "c", "C", stamp, 90, "2026-12-01T01:00:00.000Z", "2026-11-27T05:00:00.000Z");
  add.run("never", "d", "D", stamp, 0, null, null);
  const { selectDueBoards } = require("../lib/crawl");
  assert.deepEqual(selectDueBoards(db, { now: new Date("2026-12-02T01:00:00Z") }).map((board) => board.id), ["big-unread", "small-unread", "big-read-today", "never"]);
});

test("open jobs: a site that often refuses the crawl keeps its jobs a week, others 3 days", () => {
  const { freshnessOf, seenRecently, seenRecentlySql } = require("../lib/freshness");
  const db = openDb(":memory:");
  const now = Date.parse("2026-12-02T00:00:00Z");
  const day = (n) => new Date(now - n * 86400000).toISOString();
  const add = db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, first_seen, last_seen, status) VALUES (?, 'b', ?, 'Co', 'Engineer', 'https://x', ?, ?, 'open')");
  db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at) VALUES ('b', 'workday', 'b', 'Co', 'seed', ?)").run(day(30));
  for (const [id, ats, unseen] of [["wd5", "workday", 5], ["wd9", "workday", 9], ["gh1", "greenhouse", 1], ["gh5", "greenhouse", 5]]) add.run(id, ats, day(30), day(unseen));
  const seen = seenRecentlySql(now);
  assert.deepEqual(db.prepare(`SELECT id FROM jobs WHERE ${seen.sql} ORDER BY id`).all(...seen.params).map((row) => row.id), ["gh1", "wd5"]);
  assert.deepEqual(db.prepare("SELECT * FROM jobs ORDER BY id").all().filter((row) => seenRecently(row, now)).map((row) => row.id), ["gh1", "wd5"]);
  const rules = { maxAgeDays: 21, stillOpenMaxAgeDays: 90, undatedMaxSeenDays: 3 };
  assert.equal(freshnessOf({ ats: "workday", posted_at: day(40), first_seen: day(30), last_seen: day(5) }, rules, now).ok, true);
  assert.equal(freshnessOf({ ats: "greenhouse", posted_at: day(40), first_seen: day(30), last_seen: day(5) }, rules, now).ok, false);
});

test("feed companies: their own ATS board is found by name, kept only when it lists the same job", async () => {
  const { companiesToCheck, linkFeedCompanies, slugsFor } = require("../lib/feedLink");
  const db = openDb(":memory:");
  const stamp = new Date().toISOString();
  const add = db.prepare("INSERT INTO jobs (id, board_id, ats, company, title, url, first_seen, last_seen, status) VALUES (?, 'himalayas:himalayas', 'himalayas', ?, ?, ?, ?, ?, 'open')");
  add.run("himalayas:himalayas:1", "Termgrid Inc.", "Backend Developer - Remote", "https://himalayas.app/1", stamp, stamp);
  add.run("himalayas:himalayas:2", "Known Co", "Backend Engineer", "https://himalayas.app/2", stamp, stamp);
  add.run("himalayas:himalayas:3", "Sales Only", "Account Executive", "https://himalayas.app/3", stamp, stamp);
  db.prepare("INSERT INTO boards (id, ats, slug, name, source, added_at) VALUES ('lever:knownco', 'lever', 'knownco', 'Known Co', 'seed', ?)").run(stamp);
  assert.deepEqual(slugsFor("Termgrid Inc."), ["termgrid", "termgridinc"]);
  // A company already in the registry, or with no engineering roles, isn't looked up.
  assert.deepEqual(companiesToCheck(db).map((company) => company.name), ["Termgrid Inc."]);
  // Greenhouse has a "termgrid" board of some other company (no such job); Lever's lists it.
  const asked = [];
  const list = async (board) => {
    asked.push(board.id);
    if (board.id === "greenhouse:termgrid") return { jobs: [{ title: "Accountant" }] };
    if (board.id === "lever:termgrid") return { jobs: [{ title: "Backend Developer - Remote" }, { title: "Designer" }] };
    throw Object.assign(new Error("HTTP 404"), { status: 404 });
  };
  const result = await linkFeedCompanies(db, { list, log: () => {} });
  assert.deepEqual([result.checked, result.boards], [1, ["lever:termgrid"]]);
  assert.ok(asked.includes("greenhouse:termgrid"), "the namesake was looked at and passed over");
  assert.equal(db.prepare("SELECT source FROM boards WHERE id = 'lever:termgrid'").get().source, "feed-match");
  // Checked once: not again for a month (it's in the registry now anyway).
  assert.equal(companiesToCheck(db).length, 0);
});

test("crawl: each platform is its own lane (a slow one doesn't hold up the rest), and a time budget leaves the rest due", async (t) => {
  const db = openDb(":memory:");
  siteBoards(db, "workable", 6);
  siteBoards(db, "greenhouse", 40);
  const saved = { workable: ADAPTERS.workable.list, greenhouse: ADAPTERS.greenhouse.list };
  t.after(() => Object.assign(ADAPTERS.workable, { list: saved.workable }) && Object.assign(ADAPTERS.greenhouse, { list: saved.greenhouse }));
  const finished = [];
  ADAPTERS.workable.list = async (board) => { await new Promise((r) => setTimeout(r, 300)); finished.push(board.id); return { jobs: [], complete: true, totalJobs: 0 }; };
  ADAPTERS.greenhouse.list = async (board) => { await new Promise((r) => setTimeout(r, 5)); finished.push(board.id); return { jobs: [], complete: true, totalJobs: 0 }; };
  await crawlBoards(db, { limit: 100, ats: "workable,greenhouse", log: () => {} });
  // All 40 Greenhouse boards finish before Workable's (2 at a time, 300 ms each) are done.
  const lastGreenhouse = finished.map((id) => id.startsWith("greenhouse")).lastIndexOf(true);
  assert.ok(lastGreenhouse < finished.length - 2, `greenhouse waited behind workable: ${finished.join(",")}`);
  // A budget that's already spent: nothing new starts; every board stays due.
  db.prepare("UPDATE boards SET next_check_at = NULL, last_checked_at = NULL").run();
  const lines = [];
  const late = await crawlBoards(db, { limit: 100, ats: "workable,greenhouse", budgetMinutes: -1, log: (line) => lines.push(line) });
  assert.equal(late.deferred, 46);
  assert.equal(late.ok, 0);
  assert.ok(lines.some((line) => /Time budget reached: 46 boards left for the next run/.test(line)));
});
