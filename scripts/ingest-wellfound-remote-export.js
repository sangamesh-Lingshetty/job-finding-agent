const fs = require("node:fs");
const path = require("node:path");

const {
  getFreshnessInfo,
  getLocationFit,
  getProfileRejectionReason,
  scoreOpportunityForUser,
} = require("../frontend/lib/jobEngine");

const INPUT_TEXT_PATH =
  process.env.WELLFOUND_EXPORT_TEXT_PATH ||
  path.join(process.cwd(), "data", "company-seeds", "wellfound-remote-export.txt");
const VERIFIED_RESEARCH_PATH =
  process.env.WELLFOUND_VERIFIED_RESEARCH_JSON ||
  path.join(process.cwd(), "data", "verified-junior-backup-research.json");
const OUTPUT_LEADS_PATH =
  process.env.WELLFOUND_EXPORT_LEADS_JSON ||
  path.join(process.cwd(), "data", "company-seeds", "wellfound-remote-export-leads.json");
const REPORT_JSON =
  process.env.WELLFOUND_EXPORT_INGEST_REPORT_JSON ||
  path.join(process.cwd(), "reports", "wellfound-export-ingest-latest.json");
const REPORT_MD =
  process.env.WELLFOUND_EXPORT_INGEST_REPORT_MD ||
  path.join(process.cwd(), "reports", "wellfound-export-ingest-latest.md");

const TODAY = process.env.WELLFOUND_EXPORT_TODAY || new Date().toISOString().slice(0, 10);
const MAX_APPEND = Number(process.env.WELLFOUND_EXPORT_MAX_APPEND || 40);
const MIN_SCORE = Number(process.env.WELLFOUND_EXPORT_MIN_SCORE || 80);

const JUNIOR_USER = {
  id: "wellfound-export-software-0-4",
  job_role: "Software Engineer",
  keywords:
    "software engineer, backend, frontend, full stack, fullstack, java, python, react, node, next.js, typescript, flutter, mobile, ai engineer, ml engineer, sde 1, associate software engineer, intern",
  location: "India / Remote",
  experience_level: "0-4 years",
};

const META_LINES = new Set([
  "Save",
  "Learn more",
  "Report",
  "Hide",
  "Remove",
  "Actively Hiring",
  "Apply on Wellfound",
  "Recruiter recently active",
  "Growing fast",
  "Early Stage",
  "Growth Stage",
  "B2B",
  "B2C",
  "Top Investors",
  "YC Funded",
  "No equity",
]);

const ROLE_PATTERN =
  /\b(software|sde|backend|back\s*end|frontend|front\s*end|full\s*stack|fullstack|developer|engineer|intern|flutter|android|ios|mobile|ai|ml|machine\s*learning|devops|sre|qa|sdet)\b/i;
const JUNIOR_PATTERN =
  /\b(intern|internship|junior|associate|graduate|trainee|fresher|sde[\s-]?1|sde\s*i|software engineer\s*i|engineer\s*i|0\s*years?|1\s*years?|2\s*years?|3\s*years?|4\s*years?|no experience)\b/i;
const SENIOR_REJECT_PATTERN =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|head|chief|cto|architect|sde[\s-]?[3-9]|sde\s*iii|10\s*\+|8\s*\+|7\s*\+|6\s*\+|5\s*\+|5\+|equity-first|co-founder|cofounder)\b/i;
const QUALITY_REJECT_PATTERN =
  /\b(unpaid|commission|appointment setter|sales|marketing|growth|business development|founding chief|cto|customer success|project manager|product manager|clone)\b/i;
const SERVICE_COMPANY_PATTERN =
  /\b(consultancy|consulting|staffing|recruiting|recruitment|agency|services)\b/i;
const DOMAIN_COMPANY_PATTERN =
  /^([a-z0-9][a-z0-9 -]{1,80})\.(ai|io|co|in|com)$/i;

function safeText(value = "", limit = 1000) {
  return String(value || "")
    .replace(/[â€“]/g, "-")
    .replace(/[â€”]/g, "-")
    .replace(/[â€¢]/g, " ")
    .replace(/[â‚¹]/g, "INR ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function readText(filePath) {
  if (!fs.existsSync(filePath)) {
    return "";
  }
  return fs.readFileSync(filePath, "utf8");
}

function readJson(filePath, fallback = []) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parsePostedDate(label = "") {
  const text = safeText(label, 120).toLowerCase();
  if (/\btoday\b/.test(text)) return TODAY;
  if (/\byesterday\b/.test(text)) return addDays(TODAY, -1);
  const days = text.match(/\bposted\s+(\d+)\s+days?\s+ago\b/);
  if (days) return addDays(TODAY, -Number(days[1]));
  const weeks = text.match(/\bposted\s+(\d+)\s+weeks?\s+ago\b/);
  if (weeks) return addDays(TODAY, -Number(weeks[1]) * 7);
  return "";
}

function slugify(value = "") {
  return safeText(value, 120)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeLocation(line = "") {
  const text = safeText(line, 260);
  if (/remote\s+only\s*india/i.test(text) || /remote\s*\(india\)/i.test(text)) {
    return "Remote India";
  }
  if (/remote\s+only\s*everywhere/i.test(text) || /remote\s*\(everywhere\)/i.test(text)) {
    return "Remote Worldwide";
  }
  if (/onsite\s+or\s+remote/i.test(text) && /remote\s*\(india\)/i.test(text)) {
    return `${text.replace(/INR .*$/i, "").replace(/Onsite or remote/i, "").trim()} / Remote India`;
  }
  if (/onsite\s+or\s+remote/i.test(text) && /remote\s*\(everywhere\)/i.test(text)) {
    return `${text.replace(/INR .*$/i, "").replace(/Onsite or remote/i, "").trim()} / Remote Worldwide`;
  }
  if (/remote/i.test(text) && /india/i.test(text)) return "Remote India";
  if (/remote/i.test(text) && /(everywhere|worldwide|global|asia|apac)/i.test(text)) {
    return "Remote Worldwide";
  }
  return text;
}

function extractSalary(line = "") {
  const text = safeText(line, 260);
  const match = text.match(/(INR\s*[\d,]+[kKlL]?\s*(?:-|to|–)?\s*[\d,]*[kKlL]?|[$€£]\s*[\d,]+[kKlL]?\s*(?:-|to|–)?\s*[\d,]*[kKlL]?)/);
  return match ? safeText(match[1], 80) : "";
}

function parseInrAmountToRupees(amount = "", suffix = "") {
  const value = Number(String(amount || "").replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = String(suffix || "").toLowerCase();
  if (unit === "l") return value * 100000;
  if (unit === "k") return value * 1000;
  return value;
}

function hasOpenLevelJuniorCompensationSignal(job = {}) {
  const text = safeText([job.rawLocation, job.salary, job.description].join(" "), 1000);
  const amounts = [];
  const pattern = /(?:₹|INR)\s*([\d,.]+)\s*([kKlL]?)/g;
  let match;

  while ((match = pattern.exec(text))) {
    const amount = parseInrAmountToRupees(match[1], match[2]);
    if (amount) amounts.push(amount);
  }

  if (!amounts.length) return false;

  const maxAmount = Math.max(...amounts);
  const hasAnnualLpa = /(?:₹|INR)\s*[\d,.]+\s*[lL]/.test(text);

  if (hasAnnualLpa) return maxAmount <= 1000000;
  return maxAmount <= 100000;
}

function normalizeCompanyNameForVerifiedSource(company = "") {
  const value = safeText(company, 180);
  const domain = value.match(DOMAIN_COMPANY_PATTERN);
  if (!domain) return value;

  const base = domain[1]
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
  const tld = domain[2].toUpperCase();
  return `${base} ${tld}`;
}

function isLikelyMetaLine(line = "") {
  const text = safeText(line, 220);
  if (!text) return true;
  if (META_LINES.has(text)) return true;
  if (/^\d+-\d+\s+Employees$/i.test(text)) return true;
  if (/^Top \d+% of responders$/i.test(text)) return true;
  if (/^Responds within/i.test(text)) return true;
  if (/^Posted /i.test(text)) return true;
  if (/company logo$/i.test(text)) return true;
  return false;
}

function titleBefore(lines, index) {
  for (let cursor = index - 1; cursor >= Math.max(0, index - 8); cursor -= 1) {
    const line = safeText(lines[cursor], 220);
    if (!line || isLikelyMetaLine(line)) continue;
    if (/^[A-Z][A-Za-z0-9 .,&'()/-]{1,80}$/.test(line) && !ROLE_PATTERN.test(line)) continue;
    return line;
  }
  return "";
}

function splitCompanyBlocks(text = "") {
  const lines = text
    .split(/\r?\n/)
    .map((line) => safeText(line, 500))
    .filter(Boolean);
  const blocks = [];
  let current = null;

  for (let index = 0; index < lines.length; index += 1) {
    const logo = lines[index].match(/^(.+?)\s+company logo$/i);
    if (logo) {
      if (current) blocks.push(current);
      const company = safeText(lines[index + 1] || logo[1], 180);
      current = { company, lines: [] };
      continue;
    }
    if (current) current.lines.push(lines[index]);
  }

  if (current) blocks.push(current);
  return blocks;
}

function parseJobsFromBlock(block = {}) {
  const jobs = [];
  const lines = block.lines || [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = safeText(lines[index], 500);
    if (!/\b(remote\s+only|onsite\s+or\s+remote|remote\s*\()/i.test(line)) continue;

    const title = titleBefore(lines, index);
    if (!title || !ROLE_PATTERN.test(title)) continue;

    const postedLine = lines
      .slice(index, index + 10)
      .find((candidate) => /\bposted\s+(today|yesterday|\d+\s+(?:days?|weeks?|months?)\s+ago)\b/i.test(candidate));
    const posted = parsePostedDate(postedLine || "");

    jobs.push({
      title,
      company: block.company,
      location: normalizeLocation(line),
      salary: extractSalary(line),
      url: `https://wellfound.com/company/${slugify(block.company)}/jobs`,
      source: "WellfoundVerifiedResearch",
      posted,
      rawLocation: line,
      rawPosted: safeText(postedLine || "", 120),
      description: [
        "Wellfound verified research from manual Remote Asia export.",
        "Apply on Wellfound unless official ATS backtrace later proves a company careers source.",
        `Raw location evidence: ${normalizeLocation(line)}.`,
        `Raw role row evidence: ${safeText(line, 220)}.`,
        hasOpenLevelJuniorCompensationSignal({ rawLocation: line, salary: extractSalary(line) })
          ? "0-4 evidence: software-family role with 2-4 years experience compensation signal."
          : "",
        postedLine ? `Freshness evidence: ${safeText(postedLine, 120)}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }

  return jobs;
}

function rejectReason(job = {}) {
  const text = [job.title, job.company, job.location, job.rawLocation, job.description].join(" ");
  if (!job.posted) return "missing_freshness";
  if (!/remote/i.test(job.location || "")) return "not_remote";
  if (SENIOR_REJECT_PATTERN.test(job.title || "")) return "senior_or_lead";
  if (QUALITY_REJECT_PATTERN.test(text)) return "non_engineering_or_low_quality";
  if (SERVICE_COMPANY_PATTERN.test(job.company || "")) return "service_company";
  if (!ROLE_PATTERN.test(job.title || "")) return "role_mismatch";
  if (!JUNIOR_PATTERN.test(text) && !hasOpenLevelJuniorCompensationSignal(job)) {
    return "missing_junior_proof";
  }

  const profileRejection = getProfileRejectionReason(job, JUNIOR_USER);
  if (profileRejection) return `profile_${profileRejection}`;

  const locationFit = getLocationFit(job, JUNIOR_USER);
  if (!["india_remote_verified", "global_india_eligible", "no_restriction_remote"].includes(locationFit.status)) {
    return `location_${locationFit.status || "rejected"}`;
  }

  const freshness = getFreshnessInfo(job);
  if (!["hot", "fresh", "recent", "newly_discovered"].includes(freshness.bucket)) {
    return `freshness_${freshness.bucket || "rejected"}`;
  }

  const score = scoreOpportunityForUser(job, JUNIOR_USER);
  if (score < MIN_SCORE) return `low_score_${score}`;
  return "";
}

function toResearchRow(job = {}) {
  return {
    id: `wellfound-export-${slugify(job.company)}-${slugify(job.title)}-${job.posted}`,
    title: job.title,
    company: normalizeCompanyNameForVerifiedSource(job.company),
    location: job.location,
    salary: job.salary || "",
    url: job.url,
    source: "WellfoundVerifiedResearch",
    posted: job.posted,
    description: job.description,
  };
}

function rowKey(row = {}) {
  return [slugify(row.company), slugify(row.title), row.posted || ""].join("|");
}

function nearDuplicateKey(row = {}) {
  return [slugify(row.company), slugify(row.title)].join("|");
}

function buildMarkdown(report = {}) {
  const lines = [
    "# Wellfound Remote Export Ingest",
    "",
    `Generated: ${report.generatedAt}`,
    `Input: ${report.inputPath}`,
    "",
    "## Summary",
    "",
    `- Company blocks parsed: ${report.summary.companyBlocks}`,
    `- Raw remote role candidates: ${report.summary.rawCandidates}`,
    `- Accepted fresh junior remote roles: ${report.summary.accepted}`,
    `- New rows appended: ${report.summary.appended}`,
    `- Existing duplicates skipped: ${report.summary.duplicates}`,
    "",
    "## Accepted",
    "",
  ];

  for (const row of report.accepted.slice(0, 30)) {
    lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.posted}`);
  }

  lines.push("", "## Rejection Mix", "");
  for (const [reason, count] of Object.entries(report.rejectionMix)) {
    lines.push(`- ${reason}: ${count}`);
  }

  return `${lines.join("\n")}\n`;
}

function main() {
  const text = readText(INPUT_TEXT_PATH);
  if (!text.trim()) {
    const report = {
      generatedAt: new Date().toISOString(),
      inputPath: INPUT_TEXT_PATH,
      outputLeadsPath: OUTPUT_LEADS_PATH,
      verifiedResearchPath: VERIFIED_RESEARCH_PATH,
      skipped: true,
      reason: "input_text_not_found_or_empty",
      summary: {
        companyBlocks: 0,
        rawCandidates: 0,
        accepted: 0,
        rejected: 0,
        appended: 0,
        duplicates: 0,
        maxAppend: MAX_APPEND,
      },
      rejectionMix: {},
      accepted: [],
      appended: [],
      rejected: [],
    };
    writeJson(REPORT_JSON, report);
    fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
    fs.writeFileSync(REPORT_MD, buildMarkdown(report));
    console.log("Wellfound Remote Export Ingest");
    console.log("Skipped: input text not found or empty");
    console.log(`Input: ${INPUT_TEXT_PATH}`);
    console.log(`Report: ${REPORT_MD}`);
    return;
  }

  const blocks = splitCompanyBlocks(text);
  const rawCandidates = blocks.flatMap(parseJobsFromBlock);
  const accepted = [];
  const rejected = [];
  const rejectionMix = {};

  for (const job of rawCandidates) {
    const reason = rejectReason(job);
    if (reason) {
      rejected.push({ ...job, reason });
      rejectionMix[reason] = (rejectionMix[reason] || 0) + 1;
    } else {
      accepted.push(toResearchRow(job));
    }
  }

  const existing = readJson(VERIFIED_RESEARCH_PATH, []);
  const seen = new Set(existing.map(rowKey));
  const seenNearDuplicates = new Set(existing.map(nearDuplicateKey));
  const appendRows = [];
  let duplicates = 0;

  for (const row of accepted) {
    const key = rowKey(row);
    const nearKey = nearDuplicateKey(row);
    if (!key || seen.has(key) || seenNearDuplicates.has(nearKey)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    seenNearDuplicates.add(nearKey);
    appendRows.push(row);
    if (appendRows.length >= MAX_APPEND) break;
  }

  const merged = [...existing, ...appendRows];
  writeJson(VERIFIED_RESEARCH_PATH, merged);
  writeJson(OUTPUT_LEADS_PATH, accepted);

  const report = {
    generatedAt: new Date().toISOString(),
    inputPath: INPUT_TEXT_PATH,
    outputLeadsPath: OUTPUT_LEADS_PATH,
    verifiedResearchPath: VERIFIED_RESEARCH_PATH,
    summary: {
      companyBlocks: blocks.length,
      rawCandidates: rawCandidates.length,
      accepted: accepted.length,
      rejected: rejected.length,
      appended: appendRows.length,
      duplicates,
      maxAppend: MAX_APPEND,
    },
    rejectionMix,
    accepted,
    appended: appendRows,
    rejected: rejected.slice(0, 80),
  };

  writeJson(REPORT_JSON, report);
  fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
  fs.writeFileSync(REPORT_MD, buildMarkdown(report));

  console.log("Wellfound Remote Export Ingest");
  console.log(`Company blocks: ${report.summary.companyBlocks}`);
  console.log(`Raw candidates: ${report.summary.rawCandidates}`);
  console.log(`Accepted: ${report.summary.accepted}`);
  console.log(`Appended: ${report.summary.appended}`);
  console.log(`Duplicates: ${report.summary.duplicates}`);
  console.log(`Report: ${REPORT_MD}`);
}

if (require.main === module) {
  main();
}
