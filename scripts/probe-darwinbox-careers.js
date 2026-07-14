const fs = require("node:fs");
const path = require("node:path");

const tenants = process.argv.slice(2);

if (!tenants.length) {
  console.error("Usage: node scripts\\probe-darwinbox-careers.js <tenant-or-url> [...]");
  process.exit(1);
}

const PATHS = [
  "/ms/candidate/careers",
  "/ms/candidate/careers/jobs",
  "/ms/candidate/careers/joblist",
  "/ms/candidate/careers/openings",
  "/ms/candidate/careers/list",
  "/ms/candidate/api/careers",
  "/ms/candidate/api/jobs",
  "/api/candidate/careers",
  "/api/candidate/jobs",
  "/candidate/careers",
  "/candidate/jobs",
  "/careers",
  "/jobs",
];

const REPORT_PATH = path.join(process.cwd(), "reports", "darwinbox-probe.json");

function normalizeBase(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";

  const withProtocol = raw.startsWith("http") ? raw : `https://${raw}`;
  const url = new URL(withProtocol);
  return `${url.protocol}//${url.host}`;
}

function isDarwinboxBase(base = "") {
  try {
    return /(^|\.)darwinbox\.(in|com|io)$/i.test(new URL(base).hostname);
  } catch (_) {
    return false;
  }
}

function extractDarwinboxBases(text = "") {
  const bases = new Set();
  const decoded = String(text || "")
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&");
  const pattern = /https?:\/\/[^"'\s<>]+?\.darwinbox\.(?:in|com|io)(?=\/|["'\s<>]|$)/gi;

  for (const match of decoded.matchAll(pattern)) {
    try {
      bases.add(normalizeBase(match[0]));
    } catch (_) {
      continue;
    }
  }

  return [...bases].filter(Boolean);
}

async function discoverTenantBases(input) {
  const fallback = normalizeBase(input);
  if (isDarwinboxBase(fallback)) {
    return { landingUrl: input, finalUrl: fallback, bases: [fallback], error: "" };
  }

  try {
    const res = await fetch(input, {
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "User-Agent": "NextOfferBot/4.0 DarwinboxProbe",
      },
    });
    const html = await res.text();
    const finalUrl = res.url || input;
    const bases = new Set(extractDarwinboxBases(finalUrl));
    for (const base of extractDarwinboxBases(html)) bases.add(base);

    return {
      landingUrl: input,
      finalUrl,
      bases: [...bases],
      error: res.ok ? "" : `careers page HTTP ${res.status}`,
    };
  } catch (error) {
    return { landingUrl: input, finalUrl: "", bases: [], error: error.message };
  }
}

function looksLikeJobPayload(text = "") {
  const lower = text.toLowerCase();
  const compact = lower.replace(/\s+/g, " ").trim();

  if (!compact) return false;
  if (
    compact.includes("darwinbox - hr software") ||
    compact.includes("new-age hr management software")
  ) {
    return false;
  }
  if (/^<!doctype html> <html lang="en-us"> <head>/.test(compact) && compact.length < 2000) {
    return false;
  }

  const jsonLike =
    /^[{\[]/.test(compact) &&
    /job|opening|position|department|location|designation|requisition/.test(compact);
  const htmlJobCards =
    (compact.match(/job[_-]?title|job[_-]?id|opening|requisition|designation/g) || []).length >=
      3 &&
    (compact.match(/department|location|apply|candidate/g) || []).length >= 3;

  return jsonLike || htmlJobCards;
}

function extractInterestingLinks(text = "") {
  const links = new Set();
  const pattern = /(?:https?:\/\/[^"'\s<>]+|\/[^"'\s<>]+)(?:api|job|career|opening|candidate)[^"'\s<>]*/gi;

  for (const match of String(text).matchAll(pattern)) {
    const value = match[0].replace(/\\u002F/g, "/").slice(0, 260);
    if (/\.(?:png|jpg|jpeg|svg|css|woff2?|map)$/i.test(value)) continue;
    links.add(value);
  }

  return [...links].slice(0, 40);
}

async function probe(base) {
  const rows = [];

  for (const route of PATHS) {
    const url = `${base}${route}`;
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json,text/html;q=0.9,*/*;q=0.8",
          "User-Agent": "NextOfferBot/4.0 DarwinboxProbe",
        },
      });
      const contentType = res.headers.get("content-type") || "";
      const text = await res.text();
      const sample = text.replace(/\s+/g, " ").slice(0, 220);
      const interestingLinks = extractInterestingLinks(text);
      rows.push({
        url,
        status: res.status,
        contentType,
        bytes: text.length,
        likelyJobs: looksLikeJobPayload(text),
        interestingLinks,
        sample,
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
    } catch (error) {
      rows.push({
        url,
        status: "error",
        contentType: "",
        bytes: 0,
        likelyJobs: false,
        sample: error.message,
      });
    }
  }

  return rows;
}

(async () => {
  const report = {
    generatedAt: new Date().toISOString(),
    tenants: [],
  };

  for (const input of tenants) {
    const discovery = await discoverTenantBases(input);
    const bases = discovery.bases;
    const probes = [];

    for (const base of bases) {
      const rows = await probe(base);
      const hits = rows.filter((row) => row.likelyJobs);
      probes.push({ base, hits, rows });
    }

    report.tenants.push({ input, discovery, probes });

    console.log(`\n${input}`);
    console.log(`final careers URL: ${discovery.finalUrl || "unavailable"}`);
    console.log(`Darwinbox tenants found: ${bases.length}`);
    if (discovery.error) console.log(`careers page note: ${discovery.error}`);
    for (const result of probes) {
      console.log(`\n${result.base}`);
      console.log(`likely job endpoints: ${result.hits.length}`);
      for (const row of result.rows) {
        console.log(
          `${row.status} ${row.bytes} ${row.contentType.split(";")[0] || "-"} ${row.likelyJobs ? "HIT" : "miss"} ${row.url}`,
        );
      }
    }
  }

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nReport: ${REPORT_PATH}`);
})();
