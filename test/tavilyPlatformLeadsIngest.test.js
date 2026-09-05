const assert = require("node:assert/strict");
const test = require("node:test");

const {
  isRoleFirstJuniorLead,
} = require("../scripts/build-role-first-junior-gold-pipeline");

const {
  leadToRoleLead,
  parseCutshortTitle,
  parsePostedDate,
  parseWellfoundTitle,
} = require("../scripts/ingest-tavily-platform-leads");

test("tavily platform ingest parses Wellfound role and company", () => {
  assert.deepEqual(
    parseWellfoundTitle("Software Engineer at yuktee.ai • Bengaluru • Remote (Work from Home) | Wellfound"),
    {
      roleTitle: "Software Engineer",
      company: "yuktee.ai",
    },
  );
});

test("tavily platform ingest parses Cutshort role and company", () => {
  assert.deepEqual(
    parseCutshortTitle("shiryam is hiring Backend Developer (Python Intern) job (Remote only) | Cutshort"),
    {
      company: "shiryam",
      roleTitle: "Backend Developer (Python Intern)",
    },
  );
});

test("tavily platform ingest parses relative posted dates", () => {
  assert.equal(parsePostedDate("Posted: 1 day ago", "2026-08-13"), "2026-08-12");
  assert.equal(parsePostedDate("Reposted: 1 week ago", "2026-08-13"), "2026-08-06");
});

test("tavily platform ingest rejects senior 0-4 leads", () => {
  const result = leadToRoleLead({
    title: "Senior Software Engineer- (Remote) at WealthKernel • India • Remote (Work from Home) | Wellfound",
    url: "https://wellfound.com/jobs/2855567-senior-software-engineer-remote",
    source: "tavily_wellfound",
    notes: "Remote ( India ) |5 years of exp |Full Time Reposted: 1 year ago",
  });

  assert.equal(result.rejected, true);
  assert.equal(result.reason, "senior_lane_not_for_0_4");
});

test("tavily platform ingest accepts fresh remote junior Wellfound lead", () => {
  const result = leadToRoleLead({
    title: "Software Engineer at StepSecurity • Hyderabad • Remote (Work from Home) | Wellfound",
    url: "https://wellfound.com/jobs/4566107-software-engineer",
    source: "tavily_wellfound",
    notes: "Remote ( India ) |2 years of exp |Full Time Posted: 4 days ago Hires remotely in India",
  });

  assert.equal(result.company, "StepSecurity");
  assert.equal(result.title, "Software Engineer");
  assert.equal(result.location, "Remote India");
  assert.equal(result.source, "WellfoundPlatformDiscovery");
  assert.equal(isRoleFirstJuniorLead(result), true);
});
