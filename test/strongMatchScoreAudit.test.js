const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildDecisionShadowReport,
  buildStrongMatchScoreAudit,
  explainStrongMatch,
  inferSourceFromUrl,
} = require("../scripts/build-strong-match-score-audit");

const targetUser = {
  id: "score-audit-user",
  job_role: "Software Engineer",
  keywords: "software engineer, backend, typescript, node",
  location: "India / Remote",
  experience_level: "0-4 years",
};

test("score audit infers trusted ATS source from URL", () => {
  assert.equal(
    inferSourceFromUrl("https://jobs.ashbyhq.com/supabase/abc"),
    "Ashby",
  );
  assert.equal(
    inferSourceFromUrl("https://ibqbjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Honeywell/job/1"),
    "Oracle Cloud",
  );
});

test("score audit flags overall 80 jobs carried by quality over profile fit", () => {
  const row = explainStrongMatch(
    {
      company: "Open Remote Co",
      title: "Software Engineer",
      location: "Remote, Global",
      url: "https://jobs.ashbyhq.com/openremote/123",
      posted: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      lastSeenAt: new Date().toISOString(),
      score: 84,
      tier: "Open Remote",
      locationStatus: "no_restriction_remote",
      freshnessBucket: "recent",
      experienceFitStatus: "open_level",
      experienceFitLabel: "open level",
    },
    targetUser,
  );

  assert.equal(row.reportedScore, 84);
  assert.equal(row.opportunityQualityScore >= 70, true);
  assert.equal(row.profileFitScore < 75, true);
  assert.equal(row.flags.includes("OVERALL_80_PROFILE_WEAK"), true);
  assert.equal(row.flags.includes("EXPERIENCE_OPEN_LEVEL_OR_WEAK"), true);
  assert.equal(row.flags.includes("LOW_EARLY_CAREER_EVIDENCE"), true);
});

test("score audit summarizes profile-fit lanes for strong matches", () => {
  const report = buildStrongMatchScoreAudit({
    input: {
      targetUser,
      strongMatches: [
        {
          company: "Strong Fit Co",
          title: "Software Engineer I",
          location: "Remote India",
          description: "1-3 years backend TypeScript Node API work.",
          source: "Ashby",
          url: "https://jobs.ashbyhq.com/strong/1",
          posted: new Date().toISOString(),
          lastSeenAt: new Date().toISOString(),
          score: 96,
          locationStatus: "india_remote_verified",
          freshnessBucket: "hot",
          experienceFitStatus: "experience_verified",
          experienceFitLabel: "0-4 fit",
        },
        {
          company: "Quality Only Co",
          title: "Engineer",
          location: "Remote, Global",
          source: "Ashby",
          url: "https://jobs.ashbyhq.com/quality/1",
          posted: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
          lastSeenAt: new Date().toISOString(),
          score: 84,
          locationStatus: "no_restriction_remote",
          freshnessBucket: "recent",
          experienceFitStatus: "open_level",
          experienceFitLabel: "open level",
        },
      ],
    },
  });

  assert.equal(report.summary.auditedStrongMatches, 2);
  assert.equal(report.summary.overall80Plus, 2);
  assert.equal(report.summary.qualityCarried80Plus, 1);
  assert.equal(report.rows[0].company, "Quality Only Co");
});

test("decision shadow maps strong full-JD fit to apply today", () => {
  const report = buildDecisionShadowReport({
    user: targetUser,
    rows: [
      {
        rawJob: {
          company: "Early Remote Co",
          title: "Software Engineer I - Backend",
          location: "Remote India",
          description:
            "Build backend APIs with TypeScript, Node, and distributed systems. Requirements: 1-3 years of software engineering experience.",
          source: "Ashby",
          url: "https://jobs.ashbyhq.com/early/1",
          posted: new Date().toISOString(),
        },
        verdict: {
          score: 96,
          tier: "Strong Match",
          locationStatus: "india_remote_verified",
          freshnessBucket: "hot",
          sourcePostedAt: new Date().toISOString(),
          experienceFitStatus: "experience_verified",
          experienceFitLabel: "0-4 fit",
        },
      },
    ],
  });

  assert.equal(report.summary.applyToday, 1);
  assert.equal(report.rows[0].decision, "APPLY_TODAY");
});

test("decision shadow keeps quality-carried jobs out of apply today", () => {
  const report = buildDecisionShadowReport({
    user: targetUser,
    rows: [
      {
        rawJob: {
          company: "Quality Only Co",
          title: "Software Engineer",
          location: "Remote, Global",
          description: "Build product features in a global engineering team.",
          source: "Ashby",
          url: "https://jobs.ashbyhq.com/quality/1",
          posted: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        },
        verdict: {
          score: 84,
          tier: "Strong Match",
          locationStatus: "no_restriction_remote",
          freshnessBucket: "recent",
          experienceFitStatus: "open_level",
          experienceFitLabel: "open level",
        },
      },
    ],
  });

  assert.equal(report.summary.applyToday, 0);
  assert.equal(report.summary.overall80ProfileWeak, 1);
  assert.equal(report.rows[0].decision, "WATCH");
});
