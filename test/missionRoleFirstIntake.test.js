const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildMissionRoleFirstIntakeReport,
  classifyMissionLead,
  getAgeDays,
  normalizeLead,
} = require("../scripts/run-mission-role-first-intake");

test("mission role-first intake accepts only fresh remote junior software rows for backtrace", () => {
  const today = "2026-09-03";
  const loaded = [
    {
      filePath: "manual.json",
      exists: true,
      rows: 4,
      leads: [
        normalizeLead(
          {
            title: "Software Engineer Intern",
            company: "Fresh Producer AI",
            location: "Remote India",
            posted: "2026-09-02",
            url: "https://wellfound.com/jobs/fresh-producer-ai",
            source: "wellfound_manual",
            description: "0-1 years internship building Node.js APIs.",
          },
          "manual.json",
        ),
        normalizeLead(
          {
            title: "Junior Backend Engineer",
            company: "Old Producer",
            location: "Remote India",
            posted: "2026-08-20",
            url: "https://cutshort.io/job/old-producer",
            source: "cutshort_manual",
            description: "1-3 years building Python backend services.",
          },
          "manual.json",
        ),
        normalizeLead(
          {
            title: "Senior Software Engineer",
            company: "Noisy Senior Co",
            location: "Remote India",
            posted: "2026-09-03",
            url: "https://wellfound.com/jobs/noisy-senior",
            source: "wellfound_manual",
            description: "8+ years building distributed systems.",
          },
          "manual.json",
        ),
        normalizeLead(
          {
            title: "Associate Software Engineer",
            company: "Needs Date Co",
            location: "Remote India",
            url: "https://wellfound.com/jobs/needs-date",
            source: "wellfound_manual",
            description: "Associate engineer building product APIs.",
          },
          "manual.json",
        ),
      ].filter(Boolean),
    },
  ];

  const report = buildMissionRoleFirstIntakeReport({ loaded, today, freshDays: 7 });

  assert.equal(report.summary.rawLeads, 4);
  assert.equal(report.summary.uniqueLeads, 4);
  assert.equal(report.summary.readyForBacktrace, 1);
  assert.equal(report.summary.dateRepairBacktrace, 1);
  assert.equal(report.summary.backtraceCandidates, 2);
  assert.equal(report.summary.stale, 1);
  assert.equal(report.summary.rejected, 1);
  assert.equal(report.summary.needsDate, 1);
  assert.equal(report.readyForBacktrace[0].company, "Fresh Producer AI");
  assert.equal(report.needsDateBacktrace[0].company, "Needs Date Co");
});

test("mission role-first intake age and classifier are concrete", () => {
  const lead = {
    title: "SDE I",
    company: "Example",
    location: "Remote India",
    posted: "2026-09-01",
    url: "https://jobs.ashbyhq.com/example/123",
    description: "1-2 years building product engineering systems.",
  };

  assert.equal(getAgeDays(lead, "2026-09-03"), 2);
  assert.equal(
    classifyMissionLead(lead, { today: "2026-09-03", freshDays: 7 }).lane,
    "ready_for_backtrace",
  );
});

test("mission role-first intake does not treat generic global text as remote proof", () => {
  const lead = {
    title: "Associate Software Engineer",
    company: "Global Words Co",
    location: "Chennai, TN, India",
    posted: "2026-09-02",
    url: "https://jobs.smartrecruiters.com/example/123",
    description: "Build a unified global data ecosystem with Python.",
  };

  const verdict = classifyMissionLead(lead, { today: "2026-09-03", freshDays: 7 });
  assert.equal(verdict.lane, "needs_remote_proof");
  assert.equal(verdict.remoteEvidence, false);
});

test("mission role-first intake accepts explicit global remote proof", () => {
  const lead = {
    title: "Junior Backend Engineer",
    company: "Remote Global Co",
    location: "Remote Global",
    posted: "2026-09-02",
    url: "https://jobs.ashbyhq.com/remoteglobal/123",
    description: "1-3 years building APIs; remote worldwide team accepts India.",
  };

  const verdict = classifyMissionLead(lead, { today: "2026-09-03", freshDays: 7 });
  assert.equal(verdict.lane, "ready_for_backtrace");
  assert.equal(verdict.remoteEvidence, true);
});
