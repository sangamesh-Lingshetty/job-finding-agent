const test = require("node:test");
const assert = require("node:assert/strict");

const {
  companyMatchesAtsFilter,
  compareVerificationCandidates,
  decideInspection,
  isBlockedForMvpSource,
  parseAtsTypesFilter,
  selectVerificationCandidates,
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

test("radar scout skips sources removed or rejected for the MVP", () => {
  assert.equal(
    isBlockedForMvpSource({
      registryStatus: "remove_mvp",
      remotePolicy: "reject_for_mvp",
    }),
    true,
  );

  const candidates = selectVerificationCandidates();
  assert.equal(candidates.some((candidate) => candidate.name === "Dropbox"), false);
  assert.equal(candidates.some((candidate) => candidate.name === "Weave"), false);
});

test("radar scout prioritizes exact seed sources before broad watchlist slugs", () => {
  const exactSeed = {
    name: "Exact Seed",
    atsType: "greenhouse",
    atsSlug: "exact",
    priority: 3,
    scoutSource: "global-india-exact-ats-candidates.json",
  };
  const broadWatch = {
    name: "Broad Watch",
    atsType: "greenhouse",
    atsSlug: "broad",
    priority: 1,
    scoutSource: "productCompanyRadar",
    registryStatus: "candidate",
  };

  assert.equal(compareVerificationCandidates(exactSeed, broadWatch) < 0, true);
  assert.equal(
    selectVerificationCandidates()[0].scoutSource.endsWith(".json"),
    true,
  );
});

test("radar scout supports verification batch offsets", () => {
  const first = selectVerificationCandidates({ offset: 0, limit: 1 })[0];
  const second = selectVerificationCandidates({ offset: 1, limit: 1 })[0];
  const identity = (candidate) => `${candidate.atsType}:${candidate.atsSlug}`;

  assert.notEqual(identity(first), identity(second));
  assert.equal(identity(second), identity(selectVerificationCandidates({ offset: 0, limit: 2 })[1]));
});

test("radar scout can continue into repo ATS discovery candidates", () => {
  const candidates = selectVerificationCandidates({ offset: 0, limit: 160 });

  assert.equal(
    candidates.some((candidate) => candidate.scoutSource === "repo-company-registry"),
    true,
  );
});

test("radar scout includes remote India product ATS seed candidates", () => {
  const candidates = selectVerificationCandidates({ offset: 0, limit: 80 });

  assert.equal(candidates.some((candidate) => candidate.name === "Sardine"), true);
  assert.equal(candidates.some((candidate) => candidate.name === "Blueberry Digital Labs"), true);
});

test("radar scout can filter the verification queue by ATS family", () => {
  const atsTypes = parseAtsTypesFilter("greenhouse, lever, ashby");
  const candidates = selectVerificationCandidates({ offset: 0, limit: 20, atsTypes });

  assert.equal(candidates.length > 0, true);
  assert.equal(
    candidates.every((candidate) => companyMatchesAtsFilter(candidate, atsTypes)),
    true,
  );
  assert.equal(candidates.some((candidate) => candidate.atsType === "workday"), false);
});

test("radar scout includes manual remote official ATS discovery leads", () => {
  const candidates = selectVerificationCandidates({ offset: 0, limit: 20 });

  assert.equal(
    candidates.some((candidate) => candidate.scoutSource === "manual-remote-source-leads.json"),
    true,
  );
});
