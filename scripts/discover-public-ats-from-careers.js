require("dotenv").config();

// Report-only ATS discovery for existing radar candidates with no configured board.
// A discovered URL is evidence, not a live source. It must pass the Remote India
// promotion audit before its registry entry can be changed.
const fs = require("node:fs");
const path = require("node:path");

const { PRODUCT_COMPANY_WATCHLIST } = require("../frontend/lib/sources/productCompanyRadar");

const REPORT_PATH =
  process.env.ATS_DISCOVERY_REPORT_PATH ||
  path.join(process.cwd(), "reports", "public-ats-discovery.json");
const LIMIT = Number(process.env.ATS_DISCOVERY_LIMIT || 25);
const CONCURRENCY = Number(process.env.ATS_DISCOVERY_CONCURRENCY || 4);
const TIMEOUT_MS = Number(process.env.ATS_DISCOVERY_TIMEOUT_MS || 15000);
const TARGETS = new Set(
  String(process.env.ATS_DISCOVERY_TARGETS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const ATS_PATTERNS = [
  { type: "greenhouse", pattern: /https?:\/\/boards(?:-api)?\.greenhouse\.io\/v1\/boards\/([^/?#"'\\]+)/gi },
  { type: "greenhouse", pattern: /https?:\/\/boards\.greenhouse\.io\/([^/?#"'\\]+)/gi },
  { type: "ashby", pattern: /https?:\/\/jobs\.ashbyhq\.com\/([^/?#"'\\]+)/gi },
  { type: "lever", pattern: /https?:\/\/jobs\.lever\.co\/([^/?#"'\\]+)/gi },
  { type: "workable", pattern: /https?:\/\/apply\.workable\.com\/([^/?#"'\\]+)/gi },
  { type: "freshteam", pattern: /https?:\/\/([a-z0-9-]+)\.freshteam\.com(?:\/jobs)?[^\s"'<>]*/gi },
  { type: "keka", pattern: /https?:\/\/([a-z0-9-]+\.keka\.com)(?:\/careers)?[^\s"'<>]*/gi },
  { type: "workday", pattern: /https?:\/\/([^/"'<>]+\.myworkdayjobs\.com)\/([^/?#"'<>]+)/gi },
  { type: "recruitee", pattern: /https?:\/\/([a-z0-9-]+)\.recruitee\.com(?:\/[^\s"'<>]*)?/gi },
  { type: "smartrecruiters", pattern: /https?:\/\/jobs\.smartrecruiters\.com\/([^/?#"'<>]+)/gi },
  { type: "personio", pattern: /https?:\/\/([a-z0-9-]+)\.jobs\.personio\.de(?:\/[^\s"'<>]*)?/gi },
  { type: "rippling", pattern: /https?:\/\/ats\.rippling\.com\/([^/\s"'?#<>]+)\/jobs(?:\/[0-9a-f-]+)?(?:[?#][^\s"'<>]*)?/gi },
  { type: "darwinbox", pattern: /https?:\/\/[^\s"'<>]*(?:darwinbox\.com|darwinbox\.in)[^\s"'<>]*/gi },
  { type: "zoho", pattern: /https?:\/\/recruit\.zohopublic\.com\/[^\s"'<>]*/gi },
];

function selectedUnknownCandidates() {
  return PRODUCT_COMPANY_WATCHLIST
    .filter((company) => company.atsType === "unknown" && company.careersUrl)
    .filter((company) => TARGETS.size === 0 || TARGETS.has(company.name.toLowerCase()))
    .slice(0, LIMIT);
}

function cleanPageText(value = "") {
  return String(value)
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&");
}

function extractMatches(html) {
  const content = cleanPageText(html);
  const matches = [];
  const seen = new Set();

  for (const { type, pattern } of ATS_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content))) {
      const url = match[0].replace(/[),.;]+$/, "");
      const slug = type === "workday"
        ? `${match[1]}|${String(match[1]).split(".")[0]}|${match[2]}`
        : match[1] || url;
      // Greenhouse's generic embed script appears on pages that do not expose a
      // board slug. Treat it as implementation noise, never as a source lead.
      if (type === "greenhouse" && String(slug).toLowerCase() === "embed") continue;
      const key = `${type}:${slug}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      matches.push({
        atsType: type,
        atsSlug: slug,
        evidenceUrl: url,
        supportedByRadar: ["greenhouse", "ashby", "lever", "workable", "freshteam", "keka", "workday", "rippling"].includes(type),
      });
    }
  }

  return matches;
}

async function inspect(company) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(company.careersUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "NextOfferBot/4.0 ATSDiscovery" },
    });
    if (!response.ok) {
      return {
        company: company.name,
        careersUrl: company.careersUrl,
        httpStatus: response.status,
        matches: [],
        decision: "careers_page_unavailable",
      };
    }

    const html = await response.text();
    const matches = extractMatches(html);
    return {
      company: company.name,
      careersUrl: company.careersUrl,
      httpStatus: response.status,
      matches,
      decision: matches.some((match) => match.supportedByRadar)
        ? "exact_public_ats_candidate"
        : matches.length > 0
          ? "unsupported_ats_detected"
          : "no_public_ats_exposed",
    };
  } catch (error) {
    return {
      company: company.name,
      careersUrl: company.careersUrl,
      httpStatus: 0,
      matches: [],
      decision: `careers_page_fetch_failed:${error.name}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const candidates = selectedUnknownCandidates();
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < candidates.length) {
      const index = cursor;
      cursor += 1;
      const result = await inspect(candidates[index]);
      results.push(result);
      console.log(`${index + 1}/${candidates.length} ${result.company}: ${result.decision}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, worker));
  const summary = results.reduce((totals, result) => {
    totals[result.decision] = (totals[result.decision] || 0) + 1;
    return totals;
  }, {});
  const report = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Discovery-only inspection of official careers pages. Discovered ATS details must be verified by the Remote India promotion audit before a source is added to the live Product Company Radar.",
    candidatesChecked: results.length,
    summary,
    exactPublicAtsCandidates: results.filter((result) => result.decision === "exact_public_ats_candidate"),
    results,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
