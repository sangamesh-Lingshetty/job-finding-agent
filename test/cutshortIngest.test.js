const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildCutshortIngestReport,
  parseCutshortExportRowsFromText,
  parsePostedDate,
} = require("../scripts/ingest-cutshort-remote-export");

test("parsePostedDate handles common Cutshort freshness labels", () => {
  assert.equal(parsePostedDate("Posted today", "2026-08-13"), "2026-08-13");
  assert.equal(parsePostedDate("Posted yesterday", "2026-08-13"), "2026-08-12");
  assert.equal(parsePostedDate("Posted 4 days ago", "2026-08-13"), "2026-08-09");
  assert.equal(parsePostedDate("15h ago", "2026-08-13"), "2026-08-13");
});

test("Cutshort ingest accepts only strict fresh Remote India junior software rows", () => {
  const today = new Date().toISOString().slice(0, 10);
  const text = `
SDE Intern
Decentro
Remote India
0-1 years internship building APIs with Node, React, and TypeScript
Posted today
https://cutshort.io/job/sde-intern-decentro-abc123

Senior Engineering Manager
NoisyCo
Remote India
8+ years managing teams
Posted today
https://cutshort.io/job/senior-engineering-manager-noisyco-def456
`;

  const rows = parseCutshortExportRowsFromText(text, today);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].company, "Decentro");
  assert.equal(rows[0].location, "Remote India");

  const report = buildCutshortIngestReport({
    text,
    existingResearch: [],
    today,
    maxAppend: 10,
  });

  assert.equal(report.summary.accepted, 1);
  assert.equal(report.summary.appended, 1);
  assert.equal(report.summary.rejected, 1);
  assert.equal(report.accepted[0].source, "CutshortVerifiedIndia");
  assert.equal(report.accepted[0].company, "Decentro");
  assert.ok(report.rejected[0].reason);
});
