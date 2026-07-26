const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const EARLY_REPORT_PATH = path.join(
  process.cwd(),
  "reports",
  "early-career-producer-radar-latest.json",
);
const WEB_LEADS_PATH = path.join(process.cwd(), "reports", "verified-web-promotion-leads.json");
const INPUT_PATH = path.join(process.cwd(), "reports", "junior-producer-verification-input.json");
const VERIFY_REPORT_PATH = path.join(
  process.cwd(),
  "reports",
  "junior-producer-direct-ats-verification.json",
);
const CANDIDATE_OUTPUT_PATH = path.join(
  process.cwd(),
  "data",
  "company-seeds",
  "junior-producer-direct-ats-candidates.json",
);
const SUMMARY_JSON_PATH = path.join(process.cwd(), "reports", "junior-producer-verify-latest.json");
const SUMMARY_MD_PATH = path.join(process.cwd(), "reports", "junior-producer-verify-latest.md");

const LIMIT = Number(process.env.JUNIOR_PRODUCER_VERIFY_LIMIT || 8);
const OFFSET = Number(process.env.JUNIOR_PRODUCER_VERIFY_OFFSET || 0);
const SAMPLE_LIMIT = Number(process.env.JUNIOR_PRODUCER_SAMPLE_LIMIT || 4);

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function companyKey(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(private|limited|pvt|ltd|inc|llc|group|technologies|technology|software|systems|labs|lab)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function detailedLeadMap(webLeads) {
  const map = new Map();
  for (const lead of webLeads.topCompanyLeads || []) {
    map.set(companyKey(lead.company), lead);
  }
  return map;
}

function buildLeadInput() {
  const earlyReport = readJson(EARLY_REPORT_PATH, null);
  const webLeads = readJson(WEB_LEADS_PATH, { topCompanyLeads: [] });
  if (!earlyReport) {
    throw new Error(
      `Missing ${EARLY_REPORT_PATH}. Run npm run radar:early-career-producers first.`,
    );
  }

  const leadByCompany = detailedLeadMap(webLeads);
  const queue = earlyReport.directAtsVerificationQueue || [];
  const selected = queue.slice(OFFSET, OFFSET + LIMIT).map((lead) => {
    const detailed = leadByCompany.get(companyKey(lead.company)) || {};
    const sampleJobs = (detailed.sampleJobs || lead.sampleJobs || [])
      .slice(0, SAMPLE_LIMIT)
      .map((job) => ({
        ...job,
        company: job.company || lead.company,
        source: job.source || (lead.sources || [])[0] || "verified-web",
      }));

    return {
      company: lead.company,
      score: lead.producerScore || detailed.score || 0,
      freshJobs: lead.freshJobs || detailed.freshJobs || 0,
      juniorJobs: lead.juniorJobs || detailed.juniorJobs || 0,
      totalJobs: lead.totalJobs || detailed.totalJobs || 0,
      sources: lead.sources || detailed.sources || [],
      existingRadar: detailed.existingRadar || false,
      existingRadarStatus: detailed.existingRadarStatus || "",
      existingAtsType: detailed.existingAtsType || "",
      existingAtsSlug: detailed.existingAtsSlug || "",
      recommendedAction: "verify_direct_ats_now",
      sampleJobs,
    };
  });

  const input = {
    generatedAt: new Date().toISOString(),
    purpose:
      "Junior Producer verification input. Built from early-career producer radar; direct ATS proof is required before ProductCompanyRadar promotion.",
    sourceReport: EARLY_REPORT_PATH,
    offset: OFFSET,
    limit: LIMIT,
    topCompanyLeads: selected,
  };

  writeJson(INPUT_PATH, input);
  return input;
}

function runNodeScript(scriptPath, env) {
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...env,
    },
    stdio: "inherit",
  });

  if (result.status !== 0) {
    throw new Error(`${scriptPath} failed with exit code ${result.status}`);
  }
}

function scoreVerifiedResult(result) {
  const zeroToFour = result.lanes?.zero_to_four || {};
  return (
    Number(zeroToFour.freshMatches || 0) * 100 +
    Number(zeroToFour.matches || 0) * 35 +
    Number(result.freshStrictIndia || 0) * 12 +
    Number(result.strictIndiaEligible || 0)
  );
}

function buildSummary(input) {
  const verification = readJson(VERIFY_REPORT_PATH, { results: [], summary: {} });
  const candidates = readJson(CANDIDATE_OUTPUT_PATH, []);
  const results = [...(verification.results || [])].sort(
    (left, right) => scoreVerifiedResult(right) - scoreVerifiedResult(left),
  );

  return {
    generatedAt: new Date().toISOString(),
    purpose:
      "Junior Producer verification summary. Use this to promote only direct ATS companies with real fresher/0-4 India proof.",
    input: {
      offset: input.offset,
      limit: input.limit,
      leads: input.topCompanyLeads.map((lead) => lead.company),
    },
    verificationSummary: verification.summary || {},
    candidateOutputPath: CANDIDATE_OUTPUT_PATH,
    candidateRows: Array.isArray(candidates) ? candidates.length : 0,
    promotedToCandidateFile: Array.isArray(candidates)
      ? candidates.map((candidate) => ({
          name: candidate.name,
          atsType: candidate.atsType,
          atsSlug: candidate.atsSlug,
          priority: candidate.priority,
          discoveryEvidence: candidate.discoveryEvidence,
        }))
      : [],
    topResults: results.map((result) => ({
      company: result.company,
      decision: result.decision,
      directJobs: result.directJobs || 0,
      strictIndiaEligible: result.strictIndiaEligible || 0,
      freshStrictIndia: result.freshStrictIndia || 0,
      zeroToFourMatches: result.lanes?.zero_to_four?.matches || 0,
      zeroToFourFreshMatches: result.lanes?.zero_to_four?.freshMatches || 0,
      verifiedCandidates: result.verifiedCandidates || [],
      samples: result.lanes?.zero_to_four?.samples || [],
    })),
    rule: [
      "Do not promote raw web leads.",
      "Promote only verified direct ATS companies with India/Remote or India office roles.",
      "For the 0-4 lane, require junior, graduate, associate, SDE I, Software Engineer I, Engineer I, or explicit 0-4 YOE proof.",
      "Use the candidate file as scout input, not as automatic production promotion.",
    ],
  };
}

function buildMarkdown(summary) {
  const lines = [
    "# Junior Producer Verify",
    "",
    `Generated: ${summary.generatedAt}`,
    "",
    "## Input Leads",
    "",
    ...summary.input.leads.map((lead, index) => `${index + 1}. ${lead}`),
    "",
    "## Verification Summary",
    "",
  ];

  for (const [decision, count] of Object.entries(summary.verificationSummary)) {
    lines.push(`- ${decision}: ${count}`);
  }

  lines.push(
    "",
    "## Candidate Seed Output",
    "",
    `- Candidate rows: ${summary.candidateRows}`,
    `- File: ${summary.candidateOutputPath}`,
    "",
  );

  if (summary.promotedToCandidateFile.length) {
    summary.promotedToCandidateFile.slice(0, 12).forEach((candidate, index) => {
      lines.push(
        `${index + 1}. ${candidate.name}: ${candidate.atsType}:${candidate.atsSlug}`,
      );
    });
  } else {
    lines.push("_No direct ATS candidates earned scout seed status in this run._");
  }

  lines.push("", "## Top Verification Results", "");
  if (!summary.topResults.length) {
    lines.push("_No verification results._", "");
  } else {
    for (const row of summary.topResults.slice(0, 12)) {
      lines.push(
        `- [${row.decision}] ${row.company}: direct=${row.directJobs}, strictIndia=${row.strictIndiaEligible}, freshStrict=${row.freshStrictIndia}, 0-4=${row.zeroToFourMatches}, fresh0-4=${row.zeroToFourFreshMatches}`,
      );
      for (const candidate of row.verifiedCandidates.slice(0, 2)) {
        lines.push(`  - ATS: ${candidate.atsType}:${candidate.atsSlug} jobs=${candidate.jobs}`);
      }
      for (const sample of row.samples.slice(0, 2)) {
        lines.push(`  - 0-4 sample: ${sample.title} | ${sample.location} | ${sample.freshnessLabel}`);
      }
    }
    lines.push("");
  }

  lines.push("## Rule", "");
  for (const rule of summary.rule) lines.push(`- ${rule}`);
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function main() {
  const input = buildLeadInput();

  runNodeScript("scripts/verify-junior-source-leads.js", {
    JUNIOR_LEADS_INPUT: INPUT_PATH,
    JUNIOR_LEADS_VERIFY_REPORT: VERIFY_REPORT_PATH,
    JUNIOR_LEADS_VERIFY_OFFSET: "0",
    JUNIOR_LEADS_VERIFY_LIMIT: String(input.topCompanyLeads.length),
    JUNIOR_LEADS_SAMPLE_LINK_LIMIT: String(SAMPLE_LIMIT),
    ALLOW_ATS_SLUG_GUESSES: "true",
  });

  runNodeScript("scripts/build-verified-web-radar-candidates.js", {
    VERIFIED_WEB_DIRECT_ATS_REPORT: VERIFY_REPORT_PATH,
    VERIFIED_WEB_RADAR_CANDIDATES: CANDIDATE_OUTPUT_PATH,
  });

  const summary = buildSummary(input);
  writeJson(SUMMARY_JSON_PATH, summary);
  fs.writeFileSync(SUMMARY_MD_PATH, buildMarkdown(summary));

  console.log("\nJunior Producer Verify Summary");
  console.table({
    leads: input.topCompanyLeads.length,
    candidateRows: summary.candidateRows,
    keepJunior:
      summary.verificationSummary.keep_watch_candidate_junior ||
      summary.verificationSummary.manual_confirm_keep_watch_candidate_junior ||
      0,
    watch:
      summary.verificationSummary.watch_candidate ||
      summary.verificationSummary.manual_confirm_watch_candidate ||
      0,
  });
  console.log(`Summary: ${SUMMARY_JSON_PATH}`);
  console.log(`Markdown: ${SUMMARY_MD_PATH}`);
}

try {
  main();
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
