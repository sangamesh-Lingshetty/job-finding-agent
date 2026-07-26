const test = require("node:test");
const assert = require("node:assert/strict");

const {
  decideInspection,
  summarizeQueue,
} = require("../scripts/radar-scout");

test("radar scout promotes only jobs visible in preview lanes", () => {
  assert.equal(
    decideInspection({
      directJobs: 10,
      radarJobs: 8,
      strictIndia: 6,
      previewActiveStrictIndia: 3,
      previewQualified: 2,
      previewVisible: 0,
    }),
    "fail_open_level_without_early_career_proof",
  );

  assert.equal(
    decideInspection({
      directJobs: 10,
      radarJobs: 8,
      strictIndia: 6,
      previewActiveStrictIndia: 3,
      previewQualified: 2,
      previewVisible: 1,
    }),
    "pass_promotion_candidate_0_4",
  );
});

test("radar scout queue summary counts visible lanes separately", () => {
  const visibleJob = {
    job: {
      title: "Software Engineering Intern",
      company: "Scrut Automation",
      location: "Remote India",
      posted: "2026-07-17",
      url: "https://example.com/intern",
    },
    score: 98,
    roleMatch: "exact",
    locationStatus: "india_remote_verified",
  };

  const summary = summarizeQueue({
    totalQualified: 3,
    applyToday: [],
    goodBackup: [visibleJob],
    exploreOlder: [],
    verifiedWeb: [],
  });

  assert.equal(summary.totalQualified, 3);
  assert.equal(summary.visibleQualified, 1);
  assert.equal(summary.goodBackup.length, 1);
});
