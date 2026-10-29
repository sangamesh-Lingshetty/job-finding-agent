const crypto = require("node:crypto");

function safeText(value = "", limit = 2400) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function stripHtml(value = "") {
  return safeText(
    String(value)
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'"),
  );
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

function hasJobPostingType(value) {
  return asArray(value).some((type) => String(type || "").toLowerCase() === "jobposting");
}

function collectJobPostings(value, output = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectJobPostings(item, output);
    return output;
  }
  if (!value || typeof value !== "object") return output;

  if (hasJobPostingType(value["@type"])) output.push(value);

  for (const key of ["@graph", "mainEntity", "itemListElement", "item", "jobPosting", "jobs", "hasPart"]) {
    if (value[key]) collectJobPostings(value[key], output);
  }

  return output;
}

function hostFromUrl(value = "") {
  try {
    return new URL(value).host.toLowerCase();
  } catch (_) {
    return "";
  }
}

function officialHosts(company = {}, pageUrl = "") {
  const configured = asArray(company.officialHosts).map((value) => String(value).toLowerCase());
  const inferred = [hostFromUrl(company.careersUrl), hostFromUrl(pageUrl)].filter(Boolean);
  return new Set([...configured, ...inferred]);
}

function toOfficialUrl(value, baseUrl, company = {}) {
  if (!value) return "";

  try {
    const url = new URL(String(value), baseUrl);
    const allowed = officialHosts(company, baseUrl);
    return allowed.has(url.host.toLowerCase()) ? url.toString() : "";
  } catch (_) {
    return "";
  }
}

function normalizeCountry(value = "") {
  const text = safeText(value, 120);
  return text.toLowerCase() === "in" ? "India" : text;
}

function locationText(value = {}) {
  if (typeof value === "string") return safeText(value, 300);
  if (!value || typeof value !== "object") return "";

  const address = value.address || value;
  if (typeof address === "string") return safeText(address, 300);

  return [
    address.addressLocality,
    address.addressRegion,
    normalizeCountry(address.addressCountry),
    value.name,
  ]
    .map((part) => safeText(part, 120))
    .filter(Boolean)
    .join(", ");
}

function getLocation(job = {}) {
  const values = [];
  const isRemote = /telecommute/i.test(String(job.jobLocationType || ""));
  if (isRemote) values.push("Remote");

  for (const location of asArray(job.jobLocation)) {
    const text = locationText(location);
    if (text) values.push(text);
  }
  for (const requirement of asArray(job.applicantLocationRequirements)) {
    const text = locationText(requirement);
    if (text) values.push(text);
  }

  return [...new Set(values)].join(" / ");
}

function parseDate(value = "") {
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time > 0 ? time : 0;
}

function isFreshJobPosting(job, maxAgeHours = 48, now = Date.now()) {
  const postedAt = parseDate(job.datePosted || job.firstSeen || job.discoveredAt);
  if (!postedAt) return false;

  const validThrough = parseDate(job.validThrough);
  if (validThrough && validThrough < now) return false;

  const ageHours = (now - postedAt) / 3600000;
  return ageHours >= -30 && ageHours <= maxAgeHours;
}

function identifierFor(job = {}, url = "") {
  const identifier = job.identifier;
  const raw =
    typeof identifier === "object"
      ? identifier.value || identifier.name || ""
      : identifier || job["@id"] || url || job.title || "";
  return safeText(raw, 500);
}

function extractJobPostings(html = "", pageUrl = "", company = {}, options = {}) {
  const jobs = [];
  const seen = new Set();
  const allowPageUrlFallback = options.allowPageUrlFallback === true;
  const pattern = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

  for (const match of String(html).matchAll(pattern)) {
    let parsed;
    try {
      parsed = JSON.parse(match[1].trim());
    } catch (_) {
      continue;
    }

    for (const job of collectJobPostings(parsed)) {
      const url = toOfficialUrl(job.url, pageUrl, company) ||
        (allowPageUrlFallback ? toOfficialUrl(pageUrl, pageUrl, company) : "");
      const title = safeText(job.title, 300);
      const datePosted = safeText(job.datePosted, 80);
      const key = `${identifierFor(job, url)}|${url}|${datePosted}`;

      // A generic careers index without one direct job URL is not enough proof.
      if (!title || !datePosted || !url || seen.has(key)) continue;
      seen.add(key);

      jobs.push({
        identifier: identifierFor(job, url),
        title,
        location: getLocation(job),
        url,
        datePosted,
        validThrough: safeText(job.validThrough, 80),
        employmentType: safeText(asArray(job.employmentType).join(", "), 120),
        description: stripHtml(job.description || ""),
      });
    }
  }

  return jobs;
}

function extractOfficialJobLinks(html = "", pageUrl = "", company = {}, limit = 40) {
  const links = new Set();
  const pattern = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>/gi;

  for (const match of String(html).matchAll(pattern)) {
    const url = toOfficialUrl(match[1], pageUrl, company);
    if (!url) continue;

    const path = new URL(url).pathname.toLowerCase();
    if (!/(job|opening|position|role|apply|vacanc)/.test(path)) continue;
    if (/\/(?:careers?|jobs?|openings?)\/?$/.test(path)) continue;

    links.add(url);
    if (links.size >= limit) break;
  }

  return [...links];
}

function stableJobId(company = {}, job = {}) {
  const source = `${company.name || "official"}|${job.identifier || ""}|${job.url || ""}`;
  return crypto.createHash("sha256").update(source).digest("hex").slice(0, 20);
}

module.exports = {
  extractJobPostings,
  extractOfficialJobLinks,
  isFreshJobPosting,
  stableJobId,
  toOfficialUrl,
};
