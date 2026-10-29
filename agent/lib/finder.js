"use strict";

const fs = require("node:fs");
const { ADAPTERS } = require("./ats");
const { EXTRA_BOARDS_PATH, normalizeBoard, upsertBoards } = require("./boards");
const { analyzeLocation } = require("./location");

// Board slugs usually follow the company name; try the common spellings.
function slugCandidates(name) {
  const base = String(name).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]/g, " ").trim();
  const words = base.split(/\s+/).filter(Boolean);
  const joined = words.join("");
  const hyphen = words.join("-");
  const first = words[0];
  const variants = [joined, hyphen, first];
  for (const suffix of ["india", "hq", "tech", "technologies", "labs"]) variants.push(`${joined}${suffix}`);
  return [...new Set(variants.filter((value) => value && value.length >= 2))];
}

const PROBE_ATS = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "recruitee", "keka", "darwinbox"];

function boardFor(ats, slug, name) {
  if (ats === "keka") return normalizeBoard(ats, { url: `https://${slug}.keka.com/careers`, name });
  if (ats === "darwinbox") return normalizeBoard(ats, { url: `https://${slug}.darwinbox.in`, name });
  return normalizeBoard(ats, { slug, name });
}

async function probe(board) {
  try {
    const result = await ADAPTERS[board.ats].list({ ...board, name: board.name });
    if (!result.jobs.length) return null;
    const india = result.jobs.filter((job) => analyzeLocation(job).inIndia).length;
    return { board, jobs: result.jobs.length, india };
  } catch (_) {
    return null;
  }
}

async function findCompanyBoards(db, name, { save = true, log = console.log } = {}) {
  // Platforms in parallel; slug spellings in order within each platform.
  const results = await Promise.all(
    PROBE_ATS.map(async (ats) => {
      for (const slug of slugCandidates(name)) {
        const board = boardFor(ats, slug, name);
        const hit = board && (await probe(board));
        if (hit) return hit;
      }
      return null;
    }),
  );
  const found = results.filter(Boolean);
  for (const hit of found) log(`  found ${hit.board.id}: ${hit.jobs} jobs, ${hit.india} in India`);
  if (!found.length) {
    log(`  No public board found for "${name}". It may use Workday or its own careers site; add it to agent/boards.extra.json by hand.`);
    return found;
  }
  // Keep the board with the most India jobs. A board with none is usually a
  // different company that happens to share the name, so it is not saved.
  const best = found.sort((a, b) => b.india - a.india || b.jobs - a.jobs)[0];
  if (!best.india) {
    log(`  Boards found, but none list India jobs; probably a different company named "${name}". Not saved.`);
    return found;
  }
  if (save) {
    const existing = fs.existsSync(EXTRA_BOARDS_PATH) ? JSON.parse(fs.readFileSync(EXTRA_BOARDS_PATH, "utf8")) : [];
    if (!existing.some((row) => normalizeBoard(row.ats, row)?.id === best.board.id)) {
      existing.push({ name, ats: best.board.ats, slug: best.board.slug, url: best.board.url || undefined });
      fs.writeFileSync(EXTRA_BOARDS_PATH, `${JSON.stringify(existing, null, 2)}\n`);
    }
    upsertBoards(db, [best.board], "agent/boards.extra.json");
    log(`  saved ${best.board.id} to agent/boards.extra.json; it will be crawled on the next run`);
  }
  return found;
}

module.exports = { findCompanyBoards, slugCandidates };
