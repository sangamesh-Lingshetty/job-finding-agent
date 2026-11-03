"use strict";

// The hosted site's public API on Vercel: the same guest flow as
// `node agent/run.js serve --public` (options, resume, match, verify), matched
// against the jobs exported each morning (data/pool.json.gz) instead of a
// database. `node agent/run.js export-site` copies agent/lib next to this file.

const { createGuestApi } = require("../lib/api");
const { SECURITY_HEADERS, loadPool, parsedBody, sendJson } = require("./_shared");

let handle = null;
function guestApi() {
  if (handle) return handle;
  const { pool, meta } = loadPool();
  handle = createGuestApi(null, { pool, trustProxy: true, maxUploadBytes: meta.maxUploadMb * 1024 * 1024, log: console.log });
  return handle;
}

module.exports = async function guest(req, res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  // vercel.json rewrites /api/<route> and /healthz to /api/guest?route=<route>.
  const route = new URL(req.url, "http://local").searchParams.get("route") || "";
  if (route === "healthz") return sendJson(res, 200, { ok: true });
  const body = parsedBody(req);
  if (body === null) return sendJson(res, 400, { error: "Invalid JSON." });
  req.url = `/api/${route}`;
  req.parsedBody = body;
  try {
    if (!(await guestApi()(req, res))) sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendJson(res, 500, { error: "Something went wrong. Please try again." });
  }
};
