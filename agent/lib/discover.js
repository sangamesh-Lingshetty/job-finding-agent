"use strict";

// Company discovery: postings on the remote-job feeds (above all HN "Who is
// hiring?") often link straight to the company's own ATS board, e.g.
// jobs.ashbyhq.com/acme. Each such link is a company we can crawl directly from
// then on, with every role it has, not just the one that was posted. Run after
// each crawl; new boards are crawled on the next one.

const { normalizeBoard, upsertBoards } = require("./boards");
const { FEED_SOURCES } = require("./feeds");
const { decodeEntities } = require("./util");

// Path words that are part of an ATS URL but never a company.
const RESERVED = new Set(["embed", "jobs", "job", "v1", "api", "careers", "search", "apply", "j", "o", "en", "en-us", "boards", "job_board", "www"]);

const PATTERNS = [
  { ats: "greenhouse", re: /https?:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([A-Za-z0-9_-]+)/g },
  { ats: "greenhouse", re: /https?:\/\/boards-api\.greenhouse\.io\/v1\/boards\/([A-Za-z0-9_-]+)/g },
  { ats: "lever", re: /https?:\/\/jobs\.lever\.co\/([A-Za-z0-9._-]+)/g },
  { ats: "ashby", re: /https?:\/\/jobs\.ashbyhq\.com\/([A-Za-z0-9._%-]+)/g },
  { ats: "workable", re: /https?:\/\/apply\.workable\.com\/([A-Za-z0-9_-]+)/g },
  { ats: "smartrecruiters", re: /https?:\/\/(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/g },
  { ats: "recruitee", re: /https?:\/\/([a-z0-9-]+)\.recruitee\.com/g },
  { ats: "workday", re: /https?:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?[A-Za-z0-9_-]+/g, whole: true },
  { ats: "zoho", re: /https?:\/\/[a-z0-9-]+\.zohorecruit\.(?:com|in|eu)\/jobs\/[A-Za-z0-9_-]+/g, whole: true },
  { ats: "freshteam", re: /https?:\/\/[a-z0-9-]+\.freshteam\.com/g, whole: true },
];

// Every ATS board linked from a piece of text, as registry rows.
function boardsInText(text, name = "") {
  const source = decodeEntities(String(text || "")).replace(/&#x2F;/gi, "/");
  const found = new Map();
  for (const { ats, re, whole } of PATTERNS) {
    for (const match of source.matchAll(re)) {
      let board;
      if (whole) {
        board = normalizeBoard(ats, { url: match[0], name });
      } else {
        let slug = match[1];
        try {
          slug = decodeURIComponent(slug);
        } catch (_) {
          // keep as written
        }
        slug = slug.replace(/[.]+$/, "");
        if (!slug || RESERVED.has(slug.toLowerCase()) || slug.length > 80) continue;
        board = normalizeBoard(ats, { slug, name });
        if (board) board.url = canonicalUrl(ats, slug);
      }
      if (board) found.set(board.id, board);
    }
  }
  return [...found.values()];
}

function canonicalUrl(ats, slug) {
  return {
    greenhouse: `https://job-boards.greenhouse.io/${slug}`,
    lever: `https://jobs.lever.co/${slug}`,
    ashby: `https://jobs.ashbyhq.com/${slug}`,
    workable: `https://apply.workable.com/${slug}`,
    smartrecruiters: `https://careers.smartrecruiters.com/${slug}`,
    recruitee: `https://${slug}.recruitee.com`,
  }[ats];
}

// Scans the feed jobs seen since `since` (all, if omitted) and registers boards
// we didn't have. Returns what it found, for the run summary.
function discoverBoards(db, { since = null, log = () => {} } = {}) {
  const feeds = [...FEED_SOURCES];
  const rows = db
    .prepare(`SELECT company, url, description FROM jobs WHERE ats IN (${feeds.map(() => "?").join(",")})${since ? " AND first_seen >= ?" : ""}`)
    .all(...feeds, ...(since ? [since] : []));
  const boards = new Map();
  for (const row of rows) for (const board of boardsInText(`${row.url}\n${row.description}`, row.company)) boards.set(board.id, board);
  const known = db.prepare("SELECT 1 FROM boards WHERE id = ?");
  const fresh = [...boards.values()].filter((board) => !known.get(board.id));
  const added = fresh.length ? upsertBoards(db, fresh, "discovered") : 0;
  const byAts = {};
  for (const board of fresh) byAts[board.ats] = (byAts[board.ats] || 0) + 1;
  if (added) log(`Discovered ${added} new company board${added === 1 ? "" : "s"} from feed postings (${Object.entries(byAts).map(([ats, n]) => `${ats} ${n}`).join(", ")})`);
  return { scanned: rows.length, linked: boards.size, added, byAts };
}

// How healthy the registry is: per ATS, how many boards answer.
function registryHealth(db) {
  return db
    .prepare(
      `SELECT ats, COUNT(*) AS total, SUM(last_ok_at IS NOT NULL AND fail_count = 0) AS reachable,
              SUM(last_error LIKE '%HTTP 404%' OR last_error LIKE '%HTTP 410%') AS gone, SUM(source = 'discovered') AS discovered
       FROM boards GROUP BY ats ORDER BY total DESC`,
    )
    .all()
    .map((row) => ({ ats: row.ats, total: row.total, reachable: row.reachable || 0, gone: row.gone || 0, discovered: row.discovered || 0 }));
}

module.exports = { boardsInText, discoverBoards, registryHealth };
