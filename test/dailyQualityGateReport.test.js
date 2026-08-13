const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildFinalPreview,
  buildPostProfileAudit,
  buildRepairQueue,
  companyMatchesTargets,
  getCompanyTimeoutMs,
  getInvalidSnapshotReason,
  readNumberEnv,
} = require("../scripts/build-daily-quality-gate-report");

function makeDailyQualityJob(id, overrides = {}) {
  const now = new Date().toISOString();

  return {
    id,
    title: "Software Engineer I",
    company: `Company ${id}`,
    location: "Remote India",
    description:
      "Build production software with JavaScript, React, Node.js, and APIs. Early career 0-2 years welcome.",
    source: "ProductCompanyRadar",
    url: `https://example.com/jobs/${id}`,
    posted: now,
    first_seen: now,
    last_seen: now,
    ...overrides,
  };
}

test("daily quality report reads numeric batch env safely", () => {
  const name = "DAILY_QUALITY_TEST_NUMBER";

  delete process.env[name];
  assert.equal(readNumberEnv(name, 500), 500);

  process.env[name] = "25";
  assert.equal(readNumberEnv(name, 500), 25);

  process.env[name] = "bad-value";
  assert.equal(readNumberEnv(name, 500), 500);

  delete process.env[name];
});

test("daily quality report gives slow ATS boards a longer health timeout", () => {
  assert.ok(
    getCompanyTimeoutMs({ atsType: "workday" }) >
      getCompanyTimeoutMs({ atsType: "greenhouse" }),
  );
  assert.ok(
    getCompanyTimeoutMs({ atsType: "oracle_cloud" }) >
      getCompanyTimeoutMs({ atsType: "ashby" }),
  );
  assert.ok(
    getCompanyTimeoutMs({ atsType: "kula" }) >
      getCompanyTimeoutMs({ atsType: "greenhouse" }),
  );
});

test("daily quality target filter can focus a specific global remote producer", () => {
  const company = {
    name: "Netomi",
    atsType: "lever",
    atsSlug: "netomi",
  };

  assert.equal(companyMatchesTargets(company, new Set()), true);
  assert.equal(companyMatchesTargets(company, 0), true);
  assert.equal(companyMatchesTargets(company, new Set(["netomi"])), true);
  assert.equal(companyMatchesTargets(company, new Set(["lever:netomi"])), true);
  assert.equal(companyMatchesTargets(company, new Set(["other"])), false);
});

test("daily quality report blocks all-zero network failure snapshots", () => {
  const report = {
    registry: {
      companiesScanned: 62,
      fetchErrorsOrTimeouts: 56,
    },
    gates: {
      scanned: 0,
    },
  };

  assert.equal(getInvalidSnapshotReason(report), "network_or_sandbox_fetch_failure");
});

test("daily quality report accepts low supply when sources actually returned jobs", () => {
  const report = {
    registry: {
      companiesScanned: 62,
      fetchErrorsOrTimeouts: 42,
    },
    gates: {
      scanned: 347,
    },
  };

  assert.equal(getInvalidSnapshotReason(report), "");
});

test("daily quality report blocks high-timeout low-volume snapshots", () => {
  const report = {
    registry: {
      companiesScanned: 24,
      fetchErrorsOrTimeouts: 21,
    },
    gates: {
      scanned: 153,
    },
  };

  assert.equal(getInvalidSnapshotReason(report), "degraded_source_timeout_snapshot");
});

test("repair queue separates fetch failures from working sources with no 0-4 fit", () => {
  const queue = buildRepairQueue([
    {
      company: "Slow Board",
      atsType: "greenhouse",
      decision: "fetch_timeout",
      error: "",
    },
    {
      company: "Senior Heavy",
      atsType: "workday",
      decision: "india_fresh_but_rejected",
      directJobs: 20,
      indiaFreshnessPassed: 8,
      profilePassed: 0,
      seniorNoisyRejected: 8,
    },
  ]);

  assert.equal(queue.fetchFailuresCount, 1);
  assert.deepEqual(queue.fetchFailuresByAts, { greenhouse: 1 });
  assert.equal(queue.goodSourceNoProfile[0].company, "Senior Heavy");
});

test("daily quality final preview is uncapped and reports 5-job delivery floor", () => {
  const directJobs = [
    makeDailyQualityJob("direct-one"),
    makeDailyQualityJob("direct-two", { company: "Company direct-two" }),
  ];
  const verifiedJobs = Array.from({ length: 12 }, (_, index) =>
    makeDailyQualityJob(`verified-${index}`, {
      company: `Verified ${index}`,
      source: "AdzunaVerifiedIndia",
    }),
  );

  const preview = buildFinalPreview([...directJobs, ...verifiedJobs]);

  assert.equal(preview.count, 14);
  assert.equal(preview.dailyDelivery.minimumTarget, 5);
  assert.equal(preview.dailyDelivery.meetsMinimum, true);
  assert.equal(preview.dailyDelivery.directCount, 2);
  assert.equal(preview.dailyDelivery.verifiedBackupTopUpCount, 3);
  assert.equal(preview.dailyDelivery.verifiedSourceTopUpCount, 3);
  assert.deepEqual(preview.workModeCounts, {
    remote: 14,
    hybrid: 0,
    onsite: 0,
    other: 0,
  });
  assert.deepEqual(preview.dailyDelivery.workModeCounts, {
    remote: 5,
    hybrid: 0,
    onsite: 0,
    other: 0,
  });
});

test("daily quality final preview ranks remote verified sources before onsite direct jobs", () => {
  const onsiteDirect = makeDailyQualityJob("onsite-direct", {
    company: "Onsite Direct",
    location: "Bengaluru, India",
    source: "ProductCompanyRadar",
  });
  const remoteVerified = makeDailyQualityJob("remote-verified", {
    title: "Full Stack Engineer",
    company: "Remote Verified",
    location: "Remote India",
    source: "WellfoundVerifiedResearch",
  });

  const preview = buildFinalPreview([onsiteDirect, remoteVerified]);

  assert.equal(preview.verifiedSource[0].company, "Remote Verified");
  assert.equal(preview.verifiedBackup[0].company, "Remote Verified");
  assert.equal(preview.strongMatch[0].company, "Onsite Direct");
  assert.equal(preview.dailyDelivery.jobs[0].company, "Remote Verified");
  assert.deepEqual(preview.dailyDelivery.workModeCounts, {
    remote: 1,
    hybrid: 0,
    onsite: 1,
    other: 0,
  });
});

test("post-profile audit keeps every profile-passed job when preview is uncapped", () => {
  const jobs = Array.from({ length: 18 }, (_, index) =>
    makeDailyQualityJob(`direct-${index}`, {
      company: `Company ${index}`,
      title: index % 2 === 0 ? "Software Engineer Intern" : "Junior Full Stack Engineer",
      source: "ProductCompanyRadar",
    }),
  );

  const preview = buildFinalPreview(jobs);
  const audit = buildPostProfileAudit(jobs, preview);

  assert.equal(audit.profilePassedCount, 18);
  assert.equal(audit.selectedPreviewCount, preview.count);
  assert.equal(audit.notSelectedCount, 0);
  assert.equal(audit.statusCounts.selected_preview, 18);
  assert.equal(audit.workModeCounts.remote, 18);
});
