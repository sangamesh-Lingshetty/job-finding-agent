"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { request, clean } = require("./util");
const { transaction } = require("./db");
const { FIRST_PARTY_BOARDS } = require("./firstparty");

// Boards you add by hand (or with `run.js find`): [{ "ats", "slug", "name" }].
const EXTRA_BOARDS_PATH = path.join(__dirname, "..", "boards.extra.json");

function loadExtraBoards() {
  if (!fs.existsSync(EXTRA_BOARDS_PATH)) return [];
  const rows = JSON.parse(fs.readFileSync(EXTRA_BOARDS_PATH, "utf8"));
  return (Array.isArray(rows) ? rows : []).map((row) => normalizeBoard(row.ats, row)).filter(Boolean);
}

const SUPPORTED_ATS = [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "workable",
  "recruitee",
  "workday",
  "keka",
  "darwinbox",
  "oracle",
];

// Open, MIT-licensed board inventories. Kept as data so new lists can be added
// without touching crawler code.
const OPEN_LISTS = [
  ...SUPPORTED_ATS.map((ats) => ({
    ats,
    source: "kalil0321/ats-scrapers",
    url: `https://raw.githubusercontent.com/kalil0321/ats-scrapers/main/ats-companies/${ats}.csv`,
    format: "csv",
  })),
  ...["greenhouse", "lever", "ashby"].map((ats) => ({
    ats,
    source: "Feashliaa/job-board-aggregator",
    url: `https://raw.githubusercontent.com/Feashliaa/job-board-aggregator/main/data/${ats}_companies.json`,
    format: "slug-array",
  })),
  // Zoho Recruit: ~4,400 companies, ~770 on Zoho's India data centre (Nov 2026).
  { ats: "zoho", source: "kalil0321/ats-scrapers", url: "https://raw.githubusercontent.com/kalil0321/ats-scrapers/main/ats-companies/zoho_recruit.csv", format: "csv" },
];

const REPO_ATS_ALIASES = {
  greenhouse: "greenhouse",
  lever: "lever",
  ashby: "ashby",
  smartrecruiters: "smartrecruiters",
  workable: "workable",
  recruitee: "recruitee",
  workday: "workday",
  keka: "keka",
  darwinbox: "darwinbox",
  oracle_cloud: "oracle",
  oracle: "oracle",
  zoho_recruit: "zoho",
  zoho: "zoho",
  freshteam: "freshteam",
};

function parseCsv(text = "") {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header = [], ...body] = rows;
  return body
    .filter((cells) => cells.some((cell) => cell.trim()))
    .map((cells) => Object.fromEntries(header.map((key, index) => [key.trim(), (cells[index] || "").trim()])));
}

function hostOf(value = "") {
  try {
    return new URL(value.startsWith("http") ? value : `https://${value}`).host.toLowerCase();
  } catch (_) {
    return "";
  }
}

// Returns the canonical slug the adapter for that ATS expects, or "" if unusable.
function normalizeBoard(ats, { slug = "", url = "", name = "" } = {}) {
  const rawSlug = clean(slug, 300);
  const rawUrl = clean(url, 500);
  let canonical = "";

  if (ats === "workday") {
    const source = rawUrl || rawSlug;
    try {
      const parsed = new URL(source.startsWith("http") ? source : `https://${source}`);
      const site = parsed.pathname.split("/").filter(Boolean).find((part) => !/^[a-z]{2}-[A-Z]{2}$/.test(part));
      if (parsed.host.includes("myworkdayjobs.com") && site) canonical = `https://${parsed.host.toLowerCase()}/${site}`;
    } catch (_) {
      canonical = "";
    }
  } else if (ats === "keka") {
    const host = hostOf(rawUrl || rawSlug);
    canonical = host.endsWith(".keka.com") ? host : "";
  } else if (ats === "darwinbox") {
    const host = hostOf(rawUrl || rawSlug);
    canonical = /\.darwinbox\.(in|com)$/.test(host) ? host : "";
  } else if (ats === "oracle") {
    const source = rawUrl || rawSlug;
    canonical = /oraclecloud\.com/i.test(source) && source.startsWith("http") ? source : "";
  } else if (ats === "zoho") {
    // The careers page itself: https://acme.zohorecruit.in/jobs/Careers
    try {
      const source = rawUrl || rawSlug;
      const parsed = new URL(source.startsWith("http") ? source : `https://${source}`);
      const host = parsed.host.toLowerCase();
      const portal = parsed.pathname.match(/^\/jobs\/([^/?#]+)/)?.[1] || "Careers";
      canonical = /^[a-z0-9-]+\.zohorecruit\.(?:com|in|eu|com\.au|jp|com\.cn)$/.test(host) && /^[A-Za-z0-9_-]+$/.test(portal) ? `https://${host}/jobs/${portal}` : "";
    } catch (_) {
      canonical = "";
    }
  } else if (ats === "freshteam") {
    const host = hostOf(rawUrl || rawSlug);
    canonical = /^[a-z0-9-]+\.freshteam\.com$/.test(host) && !host.startsWith("www.") ? host : "";
  } else {
    canonical = rawSlug.replace(/^\/+|\/+$/g, "");
    if (!canonical && rawUrl) canonical = rawUrl.split("/").filter(Boolean).pop() || "";
    if (/[\s/?#]/.test(canonical)) canonical = "";
  }

  if (!canonical) return null;
  return {
    id: `${ats}:${canonical.toLowerCase()}`,
    ats,
    slug: canonical,
    name: clean(name, 160) || null,
    url: rawUrl || null,
  };
}

async function loadOpenList(list) {
  const text = await request(list.url, { as: "text", timeoutMs: 60000 });
  if (list.format === "slug-array") {
    return JSON.parse(text).map((slug) => normalizeBoard(list.ats, { slug: String(slug) }));
  }
  return parseCsv(text).map((row) => normalizeBoard(list.ats, row));
}

function collectSeedBoards() {
  const boards = [];
  const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    const ats = REPO_ATS_ALIASES[String(value.atsType || value.ats_type || "").toLowerCase()];
    const slug = value.atsSlug || value.ats_slug;
    if (ats && slug) {
      boards.push(
        normalizeBoard(ats, {
          slug: String(slug),
          url: String(value.careersUrl || value.careers_url || (String(slug).startsWith("http") ? slug : "")),
          name: value.name || value.company || "",
        }),
      );
    }
    Object.values(value).forEach(visit);
  };

  try {
    const radar = require("./legacy/sources/productCompanyRadar");
    visit(radar.PRODUCT_COMPANY_WATCHLIST);
  } catch (error) {
    console.warn(`Legacy radar watchlist skipped: ${error.message}`);
  }

  const seedDir = path.join(__dirname, "..", "seeds", "company-seeds");
  if (fs.existsSync(seedDir)) {
    for (const file of fs.readdirSync(seedDir).filter((name) => name.endsWith(".json"))) {
      try {
        visit(JSON.parse(fs.readFileSync(path.join(seedDir, file), "utf8")));
      } catch (_) {
        // Seed files are best-effort inputs; a malformed one must not block import.
      }
    }
  }
  return boards.filter(Boolean);
}

function upsertBoards(db, boards, source) {
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO boards (id, ats, slug, name, url, source, added_at, next_check_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = COALESCE(boards.name, excluded.name),
       url = COALESCE(boards.url, excluded.url)`,
  );
  let added = 0;
  transaction(db, () => {
    for (const board of boards) {
      const before = db.prepare("SELECT 1 FROM boards WHERE id = ?").get(board.id);
      insert.run(board.id, board.ats, board.slug, board.name, board.url, source, now, now);
      if (!before) added += 1;
    }
  });
  return added;
}

async function importBoards(db, { log = console.log } = {}) {
  const summary = { sources: [], totalBoards: 0 };

  for (const list of OPEN_LISTS) {
    try {
      const boards = (await loadOpenList(list)).filter(Boolean);
      const added = upsertBoards(db, boards, list.source);
      summary.sources.push({ source: list.source, ats: list.ats, rows: boards.length, added });
      log(`  ${list.source} ${list.ats}: ${boards.length} rows, ${added} new`);
    } catch (error) {
      summary.sources.push({ source: list.source, ats: list.ats, error: error.message });
      log(`  ${list.source} ${list.ats}: failed (${error.message})`);
    }
  }

  const firstPartyAdded = upsertBoards(db, FIRST_PARTY_BOARDS, "first-party");
  summary.sources.push({ source: "first-party", rows: FIRST_PARTY_BOARDS.length, added: firstPartyAdded });
  log(`  first-party career sites (Amazon, Microsoft, Google): ${firstPartyAdded} new`);

  const extraBoards = loadExtraBoards();
  const extraAdded = upsertBoards(db, extraBoards, "agent/boards.extra.json");
  summary.sources.push({ source: "agent/boards.extra.json", rows: extraBoards.length, added: extraAdded });
  log(`  agent/boards.extra.json: ${extraBoards.length} rows, ${extraAdded} new`);

  const repoBoards = collectSeedBoards();
  const repoAdded = upsertBoards(db, repoBoards, "repo-seeds");
  summary.sources.push({ source: "repo-seeds", rows: repoBoards.length, added: repoAdded });
  log(`  legacy radar watchlist + agent/seeds: ${repoBoards.length} rows, ${repoAdded} new`);

  summary.totalBoards = db.prepare("SELECT COUNT(*) AS n FROM boards").get().n;
  summary.byAts = Object.fromEntries(
    db.prepare("SELECT ats, COUNT(*) AS n FROM boards GROUP BY ats ORDER BY n DESC").all().map((row) => [row.ats, row.n]),
  );
  return summary;
}

module.exports = { EXTRA_BOARDS_PATH, OPEN_LISTS, SUPPORTED_ATS, importBoards, normalizeBoard, parseCsv, upsertBoards };
