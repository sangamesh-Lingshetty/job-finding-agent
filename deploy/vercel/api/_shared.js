"use strict";

// Shared by the site's two functions (guest.js and owner.js). Vercel doesn't
// deploy files starting with "_" as functions of their own.

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { JobPool } = require("../lib/match");

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// Today's open jobs (data/pool.json.gz), indexed once per warm instance.
let pool = null;
let meta = null;
function loadPool() {
  if (pool) return { pool, meta };
  const file = path.join(__dirname, "..", "data", "pool.json.gz");
  const { generatedAt, maxUploadMb, jobs } = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
  pool = new JobPool(null, { rows: jobs, version: generatedAt });
  // Index the jobs now, so even the first request after a cold start sees them.
  pool.ensureFresh();
  meta = { generatedAt, maxUploadMb };
  return { pool, meta };
}

// Vercel reads the request body before the function runs; null means bad JSON.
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

function sendJson(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

module.exports = { SECURITY_HEADERS, loadPool, parsedBody, sendJson };
