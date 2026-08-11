require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { fetchCutshortVerifiedIndia } = require("../frontend/lib/jobSources");

const REPORT_DIR = path.join(process.cwd(), "reports");
const SEED_DIR = path.join(process.cwd(), "data", "company-seeds");
const LEADS_OUTPUT = path.join(SEED_DIR, "cutshort-verified-role-leads.json");
const OUTPUT_JSON = path.join(REPORT_DIR, "cutshort-batch-backtrace-latest.json");
const OUTPUT_MD = path.join(REPORT_DIR, "cutshort-batch-backtrace-latest.md");
const ROLE_FIRST_REPORT_JSON = path.join(
  REPORT_DIR,
  "cutshort-role-first-junior-gold-pipeline-latest.json",
);
const ROLE_FIRST_REPORT_MD = path.join(
  REPORT_DIR,
  "cutshort-role-first-junior-gold-pipeline-latest.md",
);
const OFFICIAL_QUEUE_JSON = path.join(
  REPORT_DIR,
  "cutshort-role-first-official-backtrace-queue-latest.json",
);
const OFFICIAL_QUEUE_MD = path.join(
  REPORT_DIR,
  "cutshort-role-first-official-backtrace-queue-latest.md",
);

const TARGET_USER = {
  id: "cutshort-batch-software-0-4",
  job_role: process.env.CUTSHORT_BATCH_ROLE || "Software Engineer",
  keywords:
    process.env.CUTSHORT_BATCH_KEYWORDS ||
    "software engineer, associate software engineer, software engineer i, sde i, sde 1, backend, frontend, full stack, fullstack, react, node, python, java, javascript",
  location: process.env.CUTSHORT_BATCH_LOCATION || "India / Remote",
  experience_level: process.env.CUTSHORT_BATCH_EXPERIENCE || "0-4 years",
};

function readJson(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return { error: error.message };
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function sortJobs(jobs = []) {
  return [...jobs].sort((left, right) => {
    const postedCompare = String(right.posted || "").localeCompare(String(left.posted || ""));
    if (postedCompare !== 0) return postedCompare;
    return String(left.company || "").localeCompare(String(right.company || ""));
  });
}

function dedupeJobs(jobs = []) {
  const byKey = new Map();
  for (const job of jobs) {
    const key = [job.url, job.company, job.title].filter(Boolean).join("|").toLowerCase();
    if (!key || byKey.has(key)) continue;
    byKey.set(key, job);
  }
  return sortJobs([...byKey.values()]);
}

function buildLead(job = {}) {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    salary: job.salary || "",
    url: job.url,
    source: "CutshortVerifiedIndia",
    posted: job.posted || "",
    description: [
      job.description,
      "Cutshort verified source lead. Apply on Cutshort unless official ATS backtrace later proves a company careers source.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

function runStage(name, args, env = {}) {
  const startedAt = new Date();
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    encoding: "utf8",
    windowsHide: true,
  });
  const finishedAt = new Date();

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  return {
    name,
    command: [process.execPath, ...args].join(" "),
    ok: result.status === 0,
    exitCode: result.status,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    stdout: String(result.stdout || "").slice(-3000),
    stderr: String(result.stderr || "").slice(-3000),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Cutshort Batch Backtrace",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Rule",
    "",
    "Cutshort is allowed as Verified Startup Source. ProductCompanyRadar promotion still requires official company/ATS proof.",
    "",
    "## Summary",
    "",
    `- Cutshort verified roles found: ${report.cutshort.summary.jobsFound}`,
    `- Role leads written: ${report.cutshort.summary.leadsWritten}`,
    `- Official leads inspected: ${report.roleFirst.summary?.roleLeadsInspected || 0}`,
    `- Direct ATS resolved: ${report.roleFirst.summary?.directAtsResolved || 0}`,
    `- Gold direct producers found: ${report.roleFirst.summary?.goldRoleProducers || 0}`,
    `- New direct seed candidates added: ${report.roleFirst.summary?.seedCandidatesAdded || 0}`,
    `- Official backtrace queue: ${report.roleFirst.officialBacktraceQueue?.length || 0}`,
    "",
    "## Cutshort Verified Leads",
    "",
  ];

  for (const row of (report.cutshort.leads || []).slice(0, 20)) {
    lines.push(`- ${row.company} - ${row.title} - ${row.location} - ${row.posted}`);
  }

  lines.push("", "## Official Backtrace Queue", "");
  for (const row of (report.roleFirst.officialBacktraceQueue || []).slice(0, 20)) {
    lines.push(
      `- ${row.company} - ${row.title} - ${row.location} - ${row.posted || "date_unknown"} - ${row.nextAction}`,
    );
  }

  lines.push("", "## Next Move", "");
  lines.push(
    "Promote only rows where manual/automated official proof finds a supported company careers or ATS source with a current India Remote SWE-family role.",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.mkdirSync(SEED_DIR, { recursive: true });

  const startedAt = new Date();
  const cutshortJobs = dedupeJobs(await fetchCutshortVerifiedIndia([TARGET_USER]));
  const leads = cutshortJobs.map(buildLead);
  writeJson(LEADS_OUTPUT, leads);

  const fetchStage = {
    name: "cutshort_verified_fetch",
    ok: true,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    output: path.relative(process.cwd(), LEADS_OUTPUT),
    jobsFound: cutshortJobs.length,
  };

  const roleFirst = runStage(
    "cutshort_official_backtrace",
    ["scripts/build-role-first-junior-gold-pipeline.js"],
    {
      ROLE_FIRST_JUNIOR_ROLE_LEADS: LEADS_OUTPUT,
      ROLE_FIRST_JUNIOR_INCLUDE_REPORT_INPUTS: "0",
      ROLE_FIRST_JUNIOR_LIMIT: process.env.CUTSHORT_BATCH_BACKTRACE_LIMIT || "50",
      ROLE_FIRST_JUNIOR_REPORT: ROLE_FIRST_REPORT_JSON,
      ROLE_FIRST_JUNIOR_REPORT_MD: ROLE_FIRST_REPORT_MD,
      ROLE_FIRST_OFFICIAL_BACKTRACE_JSON: OFFICIAL_QUEUE_JSON,
      ROLE_FIRST_OFFICIAL_BACKTRACE_MD: OFFICIAL_QUEUE_MD,
    },
  );
  if (!roleFirst.ok) {
    process.exitCode = roleFirst.exitCode || 1;
  }

  const report = {
    generatedAt: new Date().toISOString(),
    rule:
      "Use Cutshort as a strict verified startup-source lead lane, then backtrace official company/ATS proof before Direct ATS promotion.",
    targetUser: TARGET_USER,
    stages: [fetchStage, roleFirst],
    cutshort: {
      summary: {
        jobsFound: cutshortJobs.length,
        leadsWritten: leads.length,
      },
      leads,
    },
    roleFirst: readJson(ROLE_FIRST_REPORT_JSON, {}),
  };

  writeJson(OUTPUT_JSON, report);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(`Cutshort batch report: ${OUTPUT_MD}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Cutshort batch backtrace failed: ${error.message}`);
    process.exitCode = 1;
  });
}
