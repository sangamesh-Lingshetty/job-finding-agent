"use strict";

const crypto = require("node:crypto");

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (compatible; NextOfferAgent/2.0; personal job search; +https://nextjoboffer.vercel.app)",
  Accept: "application/json, text/plain, */*",
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class HttpError extends Error {
  constructor(status, url, body = "") {
    super(`HTTP ${status} for ${url}`);
    this.status = status;
    this.body = body;
  }
}

// The timeout covers the whole request including the body read. Both awaits
// also race an explicit timeout promise: aborting a stalled body read can leave
// response.text() pending forever with no timer left, and Node then exits
// mid-crawl with code 0.
async function request(url, { method = "GET", headers = {}, body, timeoutMs = 20000, as = "json" } = {}) {
  const controller = new AbortController();
  let timer;
  const timedOut = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timed out after ${timeoutMs}ms: ${url}`));
    }, timeoutMs);
  });
  timedOut.catch(() => {});
  try {
    const response = await Promise.race([
      fetch(url, {
        method,
        body,
        headers: { ...DEFAULT_HEADERS, ...headers },
        signal: controller.signal,
        redirect: "follow",
      }),
      timedOut,
    ]);
    const text = await Promise.race([response.text(), timedOut]);
    if (!response.ok) throw new HttpError(response.status, url, text.slice(0, 300));
    if (as === "text") return text;
    return text ? JSON.parse(text) : null;
  } finally {
    clearTimeout(timer);
  }
}

// Retry only transient failures; 4xx (except 429) means the board is gone.
async function requestWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request(url, options);
    } catch (error) {
      const status = error.status || 0;
      const transient = !status || status === 429 || status >= 500;
      if (!transient || attempt >= retries) throw error;
      await sleep(1000 * 2 ** attempt + Math.random() * 500);
    }
  }
}

async function pool(items, concurrency, worker, onProgress) {
  const results = new Array(items.length);
  let cursor = 0;
  let done = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
      done += 1;
      if (onProgress) onProgress(done, items.length);
    }
  }
  const size = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: size }, run));
  return results;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decodeEntities(value = "") {
  return String(value)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z0-9#]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

// Greenhouse returns entity-encoded HTML, so decode before and after stripping.
function htmlToText(value = "", max = 12000) {
  return decodeEntities(
    decodeEntities(String(value || ""))
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(br|\/p|\/li|\/h\d|\/div)\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, max);
}

// Hard deadline for a whole unit of work (one board), whatever happens inside it.
function withDeadline(promise, ms, label) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`${label} exceeded ${ms}ms`), { deadline: true })), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function clean(value = "", max = 500) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function sha1(value = "") {
  return crypto.createHash("sha1").update(String(value)).digest("hex");
}

function toIso(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "number" ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Workday style: "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago".
function parseRelativePosted(text = "", now = Date.now()) {
  const value = String(text).toLowerCase();
  if (!value) return null;
  if (/today|just posted|hours? ago|minutes? ago/.test(value)) return new Date(now).toISOString();
  if (/yesterday/.test(value)) return new Date(now - 86400000).toISOString();
  const match = value.match(/(\d+)\+?\s*(day|week|month)s?\s+ago/);
  if (!match) return null;
  const days = Number(match[1]) * (match[2] === "week" ? 7 : match[2] === "month" ? 30 : 1);
  return new Date(now - days * 86400000).toISOString();
}

function ageDays(iso, now = Date.now()) {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? null : (now - time) / 86400000;
}

function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (const token of argv) {
    const match = token.match(/^--([^=]+)(?:=(.*))?$/);
    if (match) args[match[1]] = match[2] === undefined ? true : match[2];
    else args._.push(token);
  }
  return args;
}

module.exports = {
  HttpError,
  ageDays,
  clean,
  decodeEntities,
  htmlToText,
  parseArgs,
  parseRelativePosted,
  pool,
  request,
  requestWithRetry,
  sha1,
  sleep,
  toIso,
  withDeadline,
};
