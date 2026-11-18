"use strict";

// Remote-job feeds (Himalayas, Remote OK, ...) link to the feed's own page, which
// the apply agent can't fill, and most remote matches come from feeds (18 Nov
// 2026: 77 of one profile's 105 remote matches were Himalayas-only). Many of
// those companies hire through a public ATS board. This finds it by name and keeps
// it only when it lists the SAME job (same canonical title): proof it's the right
// company, not a namesake. The board is then crawled like any other; the
// employer's own listing wins over the feed copy (lib/rank.js dedupe), so the job
// shows the real apply link and auto-apply can fill it.
//
// Polite by design: public job-board APIs only, a few name spellings per
// platform, one platform at a time per company, a fixed number of companies per
// run, and each company checked at most once every RECHECK_DAYS.

const { ADAPTERS } = require("./ats");
const { normalizeBoard, upsertBoards } = require("./boards");
const { canonicalCompany, canonicalTitle } = require("./canonical");
const { FEED_SOURCES } = require("./feeds");
const { pool } = require("./util");

// Platforms the apply agent can fill first; Recruitee last (listing only).
const LINK_ATS = ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee"];
const RECHECK_DAYS = 30;
const ENGINEERING = /engineer|developer|software|back.?end|front.?end|full.?stack|devops|\bsre\b|platform|data|programmer|architect/i;
const LEGAL = /\b(inc|llc|ltd|limited|gmbh|corp|corporation|co|pvt|private|plc|sa|ag|bv)\b\.?/g;

function ensureTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS feed_company_links (
    company_key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    board_id TEXT
  )`);
}

// "Termgrid Inc." -> termgrid, termgridinc, termgrid-inc; at most three spellings.
function slugsFor(name) {
  const words = (text) => String(text).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  const raw = words(name);
  const bare = words(String(name).toLowerCase().replace(LEGAL, " "));
  return [...new Set([bare.join(""), bare.join("-"), raw.join("")])].filter((slug) => slug.length >= 2).slice(0, 3);
}

// Companies seen only on feeds (no board of theirs in the registry), not checked
// lately. First those in someone's current list (priority: canonical company
// names), then the most engineering roles.
function companiesToCheck(db, { now = Date.now(), limit = 80, priority = new Set() } = {}) {
  ensureTable(db);
  const feeds = [...FEED_SOURCES];
  const since = new Date(now - 3 * 86400000).toISOString();
  const rows = db.prepare(`SELECT company, title FROM jobs WHERE status = 'open' AND ats IN (${feeds.map(() => "?").join(",")}) AND last_seen >= ?`).all(...feeds, since);
  const known = new Set(db.prepare(`SELECT name FROM boards WHERE ats NOT IN (${feeds.map(() => "?").join(",")})`).all(...feeds).map((row) => canonicalCompany(row.name)));
  const recheckAfter = new Date(now - RECHECK_DAYS * 86400000).toISOString();
  const checked = new Set(db.prepare("SELECT company_key FROM feed_company_links WHERE checked_at >= ?").all(recheckAfter).map((row) => row.company_key));
  const companies = new Map();
  for (const row of rows) {
    const key = canonicalCompany(row.company);
    if (!key || known.has(key) || checked.has(key)) continue;
    if (!companies.has(key)) companies.set(key, { key, name: row.company, titles: new Set(), engineering: 0 });
    const company = companies.get(key);
    company.titles.add(canonicalTitle(row.title));
    if (ENGINEERING.test(row.title)) company.engineering += 1;
  }
  return [...companies.values()]
    .filter((company) => company.engineering > 0)
    .sort((a, b) => Number(priority.has(b.key)) - Number(priority.has(a.key)) || b.engineering - a.engineering || b.titles.size - a.titles.size)
    .slice(0, limit);
}

// Feed companies in people's current lists (the store's saved digests).
async function listedFeedCompanies(store) {
  const keys = new Set();
  for (const row of await store.all("SELECT json FROM owner_digest")) {
    try {
      for (const job of JSON.parse(row.json).jobs || []) if (FEED_SOURCES.has(job.ats)) keys.add(canonicalCompany(job.company));
    } catch (_) {}
  }
  return keys;
}

// The first board (platforms in LINK_ATS order) that lists one of the company's feed jobs.
async function findBoard(company, { list = (board) => ADAPTERS[board.ats].list(board) } = {}) {
  for (const ats of LINK_ATS) {
    for (const slug of slugsFor(company.name)) {
      const board = normalizeBoard(ats, { slug, name: company.name });
      if (!board) continue;
      let result;
      try {
        result = await list(board);
      } catch (_) {
        continue; // no such board (404), or the platform said no: try the next spelling
      }
      const same = (result.jobs || []).find((job) => company.titles.has(canonicalTitle(job.title)));
      if (same) return { board, title: same.title, jobs: (result.jobs || []).length };
    }
  }
  return null;
}

// Checks up to `limit` companies; new boards are added to the registry (source
// "feed-match") and returned so the caller can crawl them straight away.
async function linkFeedCompanies(db, { limit = 80, concurrency = 6, now = Date.now(), priority, list, log = console.log } = {}) {
  const companies = companiesToCheck(db, { now, limit, priority });
  if (!companies.length) return { checked: 0, found: 0, boards: [] };
  log(`Looking for the own job boards of ${companies.length} companies seen only on remote-job feeds...`);
  const stamp = new Date(now).toISOString();
  const record = db.prepare(
    `INSERT INTO feed_company_links (company_key, name, checked_at, board_id) VALUES (?, ?, ?, ?)
     ON CONFLICT(company_key) DO UPDATE SET name = excluded.name, checked_at = excluded.checked_at, board_id = excluded.board_id`,
  );
  const found = [];
  await pool(companies, concurrency, async (company) => {
    const hit = await findBoard(company, { list }).catch(() => null);
    record.run(company.key, company.name, stamp, hit?.board.id || null);
    if (hit) {
      found.push(hit.board);
      log(`  ${company.name}: ${hit.board.id} lists "${hit.title}" (${hit.jobs} jobs)`);
    }
  });
  if (found.length) upsertBoards(db, found, "feed-match");
  log(`Found ${found.length} of ${companies.length} companies' own boards`);
  return { checked: companies.length, found: found.length, boards: found.map((board) => board.id) };
}

module.exports = { LINK_ATS, companiesToCheck, findBoard, linkFeedCompanies, listedFeedCompanies, slugsFor };
