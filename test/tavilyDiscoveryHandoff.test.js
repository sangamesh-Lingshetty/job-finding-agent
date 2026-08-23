const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildHandoff,
  isSuspiciousCandidate,
  toManualLead,
} = require("../scripts/handoff-tavily-discovery-leads");

test("Tavily handoff rejects suspicious test ATS slugs and appends official candidates", () => {
  const report = {
    promoteCandidates: [
      {
        title: "Jobs at Petronas",
        url: "https://careers.kula.ai/ats-test/jobs/123",
        query: "q",
        content: "Remote India software engineer.",
        classification: {
          type: "official_ats",
          atsType: "kula",
          atsSlug: "ats-test",
        },
      },
      {
        title: "Job Application for Software Engineer at YipitData",
        url: "https://job-boards.greenhouse.io/yipitdata/jobs/3947930",
        query: "q",
        content: "India remote software engineer role.",
        classification: {
          type: "official_ats",
          atsType: "greenhouse",
          atsSlug: "yipitdata",
        },
      },
    ],
    verifiedPlatformLeads: [],
  };

  const handoff = buildHandoff(report, []);

  assert.equal(handoff.summary.promoteCandidates, 2);
  assert.equal(handoff.summary.appendedManualRows, 1);
  assert.equal(handoff.summary.rejectedCandidates, 1);
  assert.equal(handoff.appendedManualRows[0].company, "YipitData");
  assert.equal(handoff.rejectedCandidates[0].reason, "suspicious_test_ats_slug");
});

test("Tavily handoff keeps Wellfound and Cutshort job URLs as platform review leads", () => {
  const report = {
    promoteCandidates: [],
    verifiedPlatformLeads: [
      {
        title: "Software Engineer at yuktee.ai",
        url: "https://wellfound.com/jobs/4571306-software-engineer",
        query: "q",
        content: "Remote India",
        classification: { type: "wellfound" },
      },
      {
        title: "50+ Remote Java Jobs in India",
        url: "https://cutshort.io/jobs/remote-java-jobs",
        query: "q",
        content: "Remote India",
        classification: { type: "cutshort" },
      },
      {
        title: "Backend Developer Python Intern",
        url: "https://cutshort.io/job/Backend-Developer-Python-Intern-shiryam-eAI8hIQx",
        query: "q",
        content: "Remote India",
        classification: { type: "cutshort" },
      },
    ],
  };

  const handoff = buildHandoff(report, []);

  assert.equal(handoff.summary.platformJobLeads, 2);
  assert.equal(handoff.platformJobLeads[0].action, "review_for_wellfound_or_yc_backtrace");
  assert.equal(handoff.platformJobLeads[1].action, "review_for_cutshort_ingest");
});

test("Tavily handoff manual row contains resolver-only safety note", () => {
  const row = toManualLead({
    title: "Software Engineer | Writesonic | Jobs By Workable",
    url: "https://jobs.workable.com/view/abc/remote-software-engineer-in-india-at-writesonic",
    query: "q",
    content: "Remote India software role.",
    classification: {
      type: "official_ats",
      atsType: "workable",
      atsSlug: "view",
    },
  });

  assert.equal(row.company, "Writesonic");
  assert.match(row.notes, /Discovery-only/);
});

test("Tavily handoff parses company names from pipe-separated public Workable titles", () => {
  assert.equal(
    toManualLead({
      title: "Software Developer | Crop.photo",
      url: "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
      query: "q",
      content: "Remote India software role.",
      classification: {
        type: "official_ats",
        atsType: "official_jsonld",
        atsSlug:
          "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
      },
    }).company,
    "Crop.photo",
  );
});

test("Tavily handoff parses company names from official job result titles", () => {
  assert.equal(
    toManualLead({
      title: "Sr. Software Engineer - KLDiscovery Careers - Cloud Sign In",
      url: "https://ekug.fa.us6.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/2032",
      query: "q",
      content: "Software Engineer India remote.",
      classification: {
        type: "official_ats",
        atsType: "oracle_cloud",
        atsSlug: "ekug.fa.us6.oraclecloud.com|CX_1",
      },
    }).company,
    "KLDiscovery",
  );
  assert.equal(
    toManualLead({
      title: "Senior Staff Software Engineer, Payments - Careers at Airbnb",
      url: "https://job-boards.greenhouse.io/airbnb/jobs/7525479",
      query: "q",
      content: "India remote.",
      classification: { type: "official_ats", atsType: "greenhouse", atsSlug: "airbnb" },
    }).company,
    "Airbnb",
  );
  assert.equal(
    toManualLead({
      title: "Full Stack Engineer - OPSWAT",
      url: "https://boards.greenhouse.io/opswat/jobs/4718788005",
      query: "q",
      content: "India remote full stack.",
      classification: { type: "official_ats", atsType: "greenhouse", atsSlug: "opswat" },
    }).company,
    "OPSWAT",
  );
});

test("Tavily handoff suspicious helper catches country scoped remote", () => {
  assert.equal(
    isSuspiciousCandidate({
      title: "Senior Backend Engineer USA Remote",
      classification: { atsSlug: "turnitin" },
    }),
    "country_scoped_remote",
  );
});
