"use strict";

// Guest flow API: upload a resume, answer a few questions, get matched jobs.
// No accounts and no storage of the resume file or contact details; the
// browser keeps the confirmed profile and sends it with each request.

const { extractResumeText, parseResume, MAX_BYTES } = require("./resume");
const { JobPool, buildProfile, KNOWN_FAMILIES } = require("./match");
const { checkLiveness } = require("./live");
const { toCard } = require("./report");
const { SKILL_LIST } = require("./skills");
const { INDIA_CITIES } = require("./location");

function readJson(req, limit) {
  // On Vercel the body arrives already read (deploy/vercel/api/guest.js).
  if (req.parsedBody !== undefined) {
    if (JSON.stringify(req.parsedBody).length > limit) return Promise.reject(Object.assign(new Error("Request too large."), { status: 413 }));
    return Promise.resolve(req.parsedBody);
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request too large."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (_) {
        reject(Object.assign(new Error("Invalid JSON."), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

// Per-client sliding-window limits, so a public deployment can't be used to
// hammer the parser or third-party career sites.
function rateLimiter(maxPerHour) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((time) => now - time < 3600000);
    if (recent.length >= maxPerHour) return false;
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

// db is the agent's SQLite database. The hosted site has none and passes a
// ready JobPool built from the exported jobs instead (db = null).
// maxUploadBytes: Vercel rejects request bodies over 4.5 MB, so the hosted site
// takes resumes up to 3 MB (sent as base64, about 4 MB).
function createGuestApi(db, { log = console.log, trustProxy = false, pool: givenPool = null, maxUploadBytes = MAX_BYTES } = {}) {
  const pool = givenPool || new JobPool(db);
  const limits = { resume: rateLimiter(30), match: rateLimiter(240), verify: rateLimiter(120) };
  let warming = null;
  const warm = () => {
    if (!warming) {
      warming = Promise.resolve()
        .then(() => {
          const started = Date.now();
          pool.ensureFresh();
          log(`Job pool ready: ${pool.light.length.toLocaleString("en-IN")} open jobs (${Math.round((Date.now() - started) / 1000)}s)`);
        })
        .finally(() => {
          warming = null;
        });
    }
    return warming;
  };
  // Load the pool in the background as soon as the server starts.
  setTimeout(warm, 50);

  const send = (res, status, payload) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(payload));
  };

  const routes = {
    "GET /api/options": async () => ({
      families: KNOWN_FAMILIES,
      cities: Object.keys(INDIA_CITIES),
      skills: SKILL_LIST.map((skill) => skill.name),
      maxUploadMb: maxUploadBytes / 1024 / 1024,
      poolReady: pool.light.length > 0,
      openJobs: pool.light.length,
    }),

    "POST /api/resume": async (req) => {
      const body = await readJson(req, Math.ceil(maxUploadBytes * 1.4) + 4096);
      const data = String(body.data || "").replace(/^data:[^,]*,/, "");
      const buffer = Buffer.from(data, "base64");
      if (buffer.length > maxUploadBytes) throw Object.assign(new Error(`Please upload a file under ${maxUploadBytes / 1024 / 1024} MB.`), { userFacing: true });
      const text = await extractResumeText(buffer, String(body.filename || "").slice(0, 200));
      // The file buffer and text go out of scope here; only the draft is returned.
      return { draft: parseResume(text) };
    },

    "POST /api/match": async (req) => {
      const body = await readJson(req, 64 * 1024);
      const profile = buildProfile(body.answers || {});
      if (!pool.light.length) await warm();
      const now = Date.now();
      const { matches, summary } = pool.match(profile, { now });
      return {
        summary,
        jobs: matches.map((item) => toCard(item, now)),
        profile: { families: profile.roles.families, maxRequiredYears: profile.experience.maxRequiredYears, preferences: profile.preferences },
      };
    },

    // Re-open apply links for the jobs on screen; closed ones are marked so
    // they disappear for every later search too.
    "POST /api/verify": async (req) => {
      const body = await readJson(req, 64 * 1024);
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].slice(0, 40);
      if (!ids.length) return { statuses: {} };
      const rows = db
        ? db.prepare(`SELECT id, url, live_status, live_checked_at FROM jobs WHERE id IN (${ids.map(() => "?").join(",")})`).all(...ids)
        : ids.map((id) => pool.getRow(id)).filter(Boolean);
      await checkLiveness(db, rows, { log: () => {} });
      return { statuses: Object.fromEntries(rows.map((row) => [row.id, row.live_status || "unknown"])) };
    },
  };

  return async function handle(req, res) {
    const path = req.url.split("?")[0];
    const route = routes[`${req.method} ${path}`];
    if (!route) return false;
    // Behind a hosting proxy every request comes from the proxy; use the client
    // address it forwards, but only when told the proxy is trusted.
    const forwarded = trustProxy ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : "";
    const client = forwarded || req.socket.remoteAddress || "local";
    const limitKey = path.split("/").pop();
    if (limits[limitKey] && !limits[limitKey](client)) {
      send(res, 429, { error: "Too many requests. Please wait a little and try again." });
      return true;
    }
    try {
      send(res, 200, await route(req));
    } catch (error) {
      const status = error.status || (error.userFacing ? 422 : 500);
      if (status >= 500) log(`API ${path} failed: ${error.stack || error.message}`);
      send(res, status, { error: error.userFacing || status < 500 ? error.message : "Something went wrong. Please try again." });
    }
    return true;
  };
}

module.exports = { createGuestApi, rateLimiter, readJson };
