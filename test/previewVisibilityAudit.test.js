const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildDiagnosis,
  buildPreviewRequestAudit,
  buildTelegramAudit,
} = require("../scripts/audit-preview-visibility");

const now = new Date().toISOString();

const jobs = [
  {
    id: "remote-1",
    title: "Software Engineer I",
    company: "Remote Producer",
    location: "Remote India",
    source: "ashby",
    url: "https://jobs.ashbyhq.com/remote-producer/remote-1",
    description: "Build backend APIs with Node and TypeScript. 1-3 years experience.",
    posted: now,
    first_seen: now,
    last_seen: now,
    status: "active",
  },
  {
    id: "hybrid-1",
    title: "Software Engineer II",
    company: "Hybrid Producer",
    location: "Bengaluru, India, Hybrid",
    source: "greenhouse",
    url: "https://job-boards.greenhouse.io/hybrid-producer/jobs/hybrid-1",
    description: "Build frontend product features with React. 2-4 years experience.",
    posted: now,
    first_seen: now,
    last_seen: now,
    status: "active",
  },
];

test("remote preview only shows remote-visible jobs", () => {
  const audit = buildPreviewRequestAudit(jobs, {
    key: "remote",
    label: "Remote India",
    location: "Remote India",
  });

  assert.equal(audit.visible.workModes.remote, 1);
  assert.equal(audit.visible.workModes.hybrid, 0);
  assert.equal(audit.hidden.byRequestedWorkMode >= 1, true);
});

test("remote plus hybrid backup preview shows both supply lanes", () => {
  const audit = buildPreviewRequestAudit(jobs, {
    key: "remote_hybrid_backup",
    label: "Remote + Hybrid Backup",
    location: "India / Remote",
  });

  assert.equal(audit.visible.workModes.remote >= 1, true);
  assert.equal(audit.visible.workModes.hybrid >= 1, true);
});

test("telegram audit reports sendable fresh-user jobs", () => {
  const audit = buildTelegramAudit(jobs);

  assert.equal(audit.sendableForFreshUser >= 1, true);
  assert.equal(audit.goodBackup >= 1, true);
});

test("diagnosis flags report-only visibility gap", () => {
  const diagnosis = buildDiagnosis({
    latestSupply: { reportOnlyVisibilityGap: 4 },
    cacheRows: jobs,
    previewRequests: [
      { key: "remote", visible: { total: 1 } },
      { key: "remote_hybrid_backup", visible: { total: 2 } },
    ],
    telegram: { sendableForFreshUser: 5 },
  });

  assert.equal(diagnosis.status, "attention_needed");
  assert.equal(
    diagnosis.issues.some((issue) => issue.includes("cache-eligible but not saved")),
    true,
  );
});
