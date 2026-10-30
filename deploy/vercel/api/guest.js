"use strict";

// The hosted site's API on Vercel: the same guest flow as
// `node agent/run.js serve --public` (options, resume, match, verify), matched
// against the jobs exported each morning (data/pool.json.gz) instead of a
// database. `node agent/run.js export-site` copies agent/lib next to this file.

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { createGuestApi } = require("../lib/api");
const { JobPool } = require("../lib/match");

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// Loaded once per warm instance (about half a second), then reused.
let handle = null;
function load() {
  if (handle) return handle;
  const file = path.join(__dirname, "..", "data", "pool.json.gz");
  const { generatedAt, maxUploadMb, jobs } = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
  const pool = new JobPool(null, { rows: jobs, version: generatedAt });
  // Index the jobs now, so even the first request after a cold start sees them.
  pool.ensureFresh();
  handle = createGuestApi(null, { pool, trustProxy: true, maxUploadBytes: maxUploadMb * 1024 * 1024, log: console.log });
  return handle;
}

// Vercel reads the request body before the function runs.
function parsedBody(req) {
  if (req.method !== "POST") return {};
  let body;
  try {
    body = req.body;
  } catch (_) {
    return null;
  }
  if (body === undefined || body === null || body === "") return {};
  if (typeof body === "string" || Buffer.isBuffer(body)) {
    try {
      return JSON.parse(String(body) || "{}");
    } catch (_) {
      return null;
    }
  }
  return body;
}

module.exports = async function guest(req, res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  const json = (status, payload) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(payload));
  };
  // vercel.json rewrites /api/<route> and /healthz to /api/guest?route=<route>.
  const route = new URL(req.url, "http://local").searchParams.get("route") || "";
  if (route === "healthz") return json(200, { ok: true });
  const body = parsedBody(req);
  if (body === null) return json(400, { error: "Invalid JSON." });
  req.url = `/api/${route}`;
  req.parsedBody = body;
  try {
    if (!(await load()(req, res))) json(404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(500, { error: "Something went wrong. Please try again." });
  }
};
