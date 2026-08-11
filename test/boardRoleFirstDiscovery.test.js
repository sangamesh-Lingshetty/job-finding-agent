const assert = require("node:assert/strict");
const test = require("node:test");

const {
  analyzeSource,
  dedupeLeads,
  summarizeForRoleFirst,
} = require("../scripts/discover-board-role-first-junior-leads");
const { isRoleFirstJuniorLead } = require("../scripts/build-role-first-junior-gold-pipeline");

function boardJob(overrides = {}) {
  return {
    id: "wellfound-role-1",
    title: "Software Engineer Intern",
    company: "GoodProduct",
    location: "Remote India",
    source: "WellfoundVerifiedResearch",
    posted: new Date().toISOString().slice(0, 10),
    url: "https://wellfound.com/jobs/123-software-engineer-intern",
    description:
      "Remote India software engineering internship. 0-1 years of experience building React and Node product features.",
    ...overrides,
  };
}

test("board role-first discovery accepts fresh junior India software roles", () => {
  const report = analyzeSource({
    source: "wellfound_research",
    ok: true,
    elapsedMs: 10,
    error: "",
    rawJobs: [boardJob()],
  });

  assert.equal(report.counts.raw, 1);
  assert.equal(report.counts.accepted, 1);
  assert.equal(report.accepted[0].title, "Software Engineer Intern");
  assert.equal(report.accepted[0].roleFirstSource, "verified-board-role-first");
});

test("board role-first discovery rejects senior/noisy board roles", () => {
  const report = analyzeSource({
    source: "wellfound_research",
    ok: true,
    elapsedMs: 10,
    error: "",
    rawJobs: [
      boardJob({
        id: "wellfound-senior-1",
        title: "Senior Backend Engineer",
        url: "https://wellfound.com/jobs/456-senior-backend-engineer",
        description: "Remote India backend role requiring 6+ years of experience.",
      }),
    ],
  });

  assert.equal(report.counts.raw, 1);
  assert.equal(report.counts.accepted, 0);
  assert.equal(report.rejects.junior_proof, 1);
});

test("dedupeLeads keeps the strongest lead for the same URL", () => {
  const weak = summarizeForRoleFirst(boardJob({ id: "weak" }));
  const strong = { ...weak, score: weak.score + 20, source: "CutshortVerifiedIndia" };

  const deduped = dedupeLeads([weak, strong]);

  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].source, "CutshortVerifiedIndia");
});

test("role-first resolver inspects junior developer platform winners", () => {
  const titles = [
    "Python Developer Intern (Web Scraping & Data Engineering)",
    "Flutter Developer Intern (Remote)",
    "Android Developer Intern (Kotlin / React Native)",
    "Web Developer Intern (Full Stack)",
    "Internship Full Stack Engineer - Next.js (Website Front-end + Backend)",
    "Full Stack SDE Intern- Founding Team",
    "SDE Intern",
  ];

  for (const title of titles) {
    assert.equal(
      isRoleFirstJuniorLead({
        title,
        company: "Verified Startup",
        location: "Remote India",
        source: "WellfoundVerifiedResearch",
        posted: new Date().toISOString().slice(0, 10),
        url: "https://wellfound.com/company/verified-startup/jobs",
        description: "Fresh remote India internship role from verified startup source.",
      }),
      true,
      title,
    );
  }
});
