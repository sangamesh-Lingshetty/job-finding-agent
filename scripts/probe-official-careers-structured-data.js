const fs = require("node:fs");
const path = require("node:path");

const inputs = process.argv.slice(2);
const REPORT_PATH = path.join(process.cwd(), "reports", "official-careers-structured-data-probe.json");
const TIMEOUT_MS = Number(process.env.CAREERS_PROBE_TIMEOUT_MS || 12000);

if (!inputs.length) {
  console.error("Usage: node scripts\\probe-official-careers-structured-data.js <careers-url> [...]");
  process.exit(1);
}

function safeText(value = "", limit = 240) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function hasJobPostingType(value) {
  const types = Array.isArray(value) ? value : [value];
  return types.some((type) => String(type || "").toLowerCase() === "jobposting");
}

function collectJobPostings(value, output = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectJobPostings(item, output);
    return output;
  }
  if (!value || typeof value !== "object") return output;

  if (hasJobPostingType(value["@type"])) output.push(value);
  if (Array.isArray(value["@graph"])) collectJobPostings(value["@graph"], output);
  return output;
}

function extractJsonLdJobs(html = "") {
  const jobs = [];
  const seen = new Set();
  const pattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

  for (const match of String(html).matchAll(pattern)) {
    try {
      const parsed = JSON.parse(match[1].trim());
      for (const job of collectJobPostings(parsed)) {
        const key = `${job.title || ""}|${job.datePosted || ""}|${job.url || ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        jobs.push({
          title: safeText(job.title),
          datePosted: safeText(job.datePosted, 60),
          validThrough: safeText(job.validThrough, 60),
          employmentType: safeText(job.employmentType, 80),
          location: safeText(
            Array.isArray(job.jobLocation)
              ? job.jobLocation.map((item) => item?.address?.addressLocality || item?.address?.addressCountry || "").join(", ")
              : job.jobLocation?.address?.addressLocality || job.jobLocation?.address?.addressCountry || "",
          ),
          url: safeText(job.url, 500),
          description: safeText(job.description, 300),
        });
      }
    } catch (_) {
      continue;
    }
  }

  return jobs;
}

function extractJobLinks(html = "", pageUrl = "") {
  const links = new Set();
  const pattern = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>/gi;

  for (const match of String(html).matchAll(pattern)) {
    try {
      const url = new URL(match[1], pageUrl);
      const haystack = `${url.pathname}${url.search}`.toLowerCase();
      if (!/(job|opening|position|role|apply)/.test(haystack)) continue;
      if (/\/(?:careers?|jobs?)\/?$/.test(url.pathname.toLowerCase())) continue;
      links.add(url.toString());
    } catch (_) {
      continue;
    }
  }

  return [...links].slice(0, 40);
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "User-Agent": "NextOfferBot/4.0 OfficialCareersProbe",
      },
    });
    const html = await res.text();
    return {
      inputUrl: url,
      finalUrl: res.url || url,
      status: res.status,
      contentType: res.headers.get("content-type") || "",
      bytes: html.length,
      jsonLdJobs: extractJsonLdJobs(html),
      likelyJobLinks: extractJobLinks(html, res.url || url),
      error: "",
    };
  } catch (error) {
    return {
      inputUrl: url,
      finalUrl: "",
      status: 0,
      contentType: "",
      bytes: 0,
      jsonLdJobs: [],
      likelyJobLinks: [],
      error: error.message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

(async () => {
  const results = [];
  for (const url of inputs) {
    const result = await fetchPage(url);
    results.push(result);
    console.log(
      `${result.status || "error"} jsonld=${result.jsonLdJobs.length} links=${result.likelyJobLinks.length} ${result.finalUrl || result.inputUrl}`,
    );
  }

  const report = {
    generatedAt: new Date().toISOString(),
    purpose: "Report-only proof of public JobPosting structured data on official company careers pages. Never send these jobs without later freshness and India eligibility validation.",
    results,
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report: ${REPORT_PATH}`);
})();
