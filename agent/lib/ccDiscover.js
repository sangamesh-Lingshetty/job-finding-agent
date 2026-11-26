"use strict";

// Finds company careers pages on platforms the open board lists cover thinly
// (Freshteam isn't in them at all; Zoho Recruit only partly) in Common Crawl's
// public URL index: free, no key, and only the index is read, never the pages.
// Run weekly from the daily pipeline. New boards are crawled on the same run
// (never-checked boards come early); dead ones fall out as "gone".
//
// Measured 27 Nov 2026: one monthly index listed 103 Freshteam companies, 67 of
// them still live. The index answers slowly (or 504) for very large domains,
// so each query has its own timeout and a failure only skips that query.

const { normalizeBoard, upsertBoards } = require("./boards");
const { requestWithRetry } = require("./util");

// One retry after a 5xx: the index server often answers 502/504 under load (27 Nov 2026).
const askIndex = (url, options) => requestWithRetry(url, options, 1);

const QUERIES = [
  { ats: "freshteam", url: "*.freshteam.com/jobs" },
  { ats: "zoho", url: "*.zohorecruit.in/jobs/Careers" },
  { ats: "zoho", url: "*.zohorecruit.com/jobs/Careers" },
];

// Boards named in an index answer (one JSON object per line).
function boardsFromIndex(text, ats) {
  const boards = new Map();
  for (const line of String(text || "").split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    let url;
    try {
      url = JSON.parse(line).url;
    } catch (_) {
      continue;
    }
    const board = normalizeBoard(ats, { url });
    if (board) boards.set(board.id, board);
  }
  return [...boards.values()];
}

async function discoverFromCommonCrawl(db, { indexes = 3, perQuery = 5000, log = () => {}, req = askIndex } = {}) {
  const list = await req("https://index.commoncrawl.org/collinfo.json", { timeoutMs: 30000 });
  const apis = (Array.isArray(list) ? list : []).slice(0, indexes).map((item) => item["cdx-api"]).filter(Boolean);
  const found = new Map();
  let failed = 0;
  for (const api of apis) {
    for (const query of QUERIES) {
      try {
        const text = await req(`${api}?url=${query.url}&output=json&fl=url&limit=${perQuery}`, { as: "text", timeoutMs: 90000 });
        for (const board of boardsFromIndex(text, query.ats)) found.set(board.id, board);
      } catch (error) {
        failed += 1;
        log(`  Common Crawl ${api.split("/").pop()} ${query.url}: skipped (${String(error.message).slice(0, 80)})`);
      }
    }
  }
  const known = db.prepare("SELECT 1 FROM boards WHERE id = ?");
  const fresh = [...found.values()].filter((board) => !known.get(board.id));
  const added = fresh.length ? upsertBoards(db, fresh, "commoncrawl") : 0;
  const byAts = {};
  for (const board of fresh) byAts[board.ats] = (byAts[board.ats] || 0) + 1;
  log(`Common Crawl: ${found.size} careers pages in ${apis.length} monthly indexes, ${added} new${added ? ` (${Object.entries(byAts).map(([ats, n]) => `${ats} ${n}`).join(", ")})` : ""}${failed ? `; ${failed} queries skipped` : ""}`);
  return { indexes: apis.length, seen: found.size, added, byAts, failed };
}

module.exports = { QUERIES, boardsFromIndex, discoverFromCommonCrawl };
