const assert = require("node:assert/strict");
const test = require("node:test");

const {
  classifyLead,
  detectOfficialSource,
} = require("../scripts/build-manual-remote-source-discovery");

test("manual remote discovery detects apply.workable.com as official Workable ATS", () => {
  const official = detectOfficialSource("https://apply.workable.com/pavago/j/3FCAD7CB45/");

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "workable");
  assert.equal(official.atsSlug, "pavago");
  assert.equal(official.roleId, "3FCAD7CB45");
  assert.equal(official.reason, "official_workable_job_url");
});

test("manual remote discovery detects Workable jobs markdown view ids", () => {
  const official = detectOfficialSource("https://apply.workable.com/pavago/jobs/view/1211997C46.md");

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "workable");
  assert.equal(official.atsSlug, "pavago");
  assert.equal(official.roleId, "1211997C46");
});

test("manual remote discovery detects public Workable job pages as exact official JSON-LD leads", () => {
  const url =
    "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo";
  const official = detectOfficialSource(url);

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "official_jsonld");
  assert.equal(official.atsSlug, url);
  assert.equal(official.roleId, "8FzS4a98SSwnRumnrqap9j");
  assert.equal(official.reason, "official_workable_public_job_url");
});

test("manual remote discovery detects PyjamaHR official job pages", () => {
  const official = detectOfficialSource("https://jobs.pyjamahr.com/dwell/ai-platform-engineer");

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "pyjamahr");
  assert.equal(official.atsSlug, "dwell");
  assert.equal(official.roleId, "ai-platform-engineer");
  assert.equal(official.reason, "official_pyjamahr_job_url");
});

test("manual remote discovery expands Workday exact job URLs into tenant and site slugs", () => {
  const official = detectOfficialSource(
    "https://clarioclinical.wd1.myworkdayjobs.com/en-US/clarioclinical_careers/job/india-remote/software-engineer-i_r17733-1/apply/useMyLastApplication",
  );

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "workday");
  assert.equal(
    official.atsSlug,
    "clarioclinical.wd1.myworkdayjobs.com|clarioclinical|clarioclinical_careers",
  );
  assert.equal(official.reason, "official_workday_job_url");
  assert.equal(official.companyHint, "Clario");
  assert.match(official.roleId, /software-engineer-i_r17733-1/);
});

test("manual remote discovery expands Workday locale paths for India board candidates", () => {
  const official = detectOfficialSource(
    "https://elevancehealth.wd1.myworkdayjobs.com/en-US/carelonglobal_in/job/Associate-Software-Engineer_JR180452",
  );

  assert.equal(official.isOfficialCandidate, true);
  assert.equal(official.atsType, "workday");
  assert.equal(
    official.atsSlug,
    "elevancehealth.wd1.myworkdayjobs.com|elevancehealth|carelonglobal_in",
  );
  assert.equal(official.reason, "official_workday_job_url");
  assert.equal(official.companyHint, "Carelon Global Solutions");
  assert.match(official.roleId, /Associate-Software-Engineer_JR180452/);
});

test("manual remote discovery replaces generic Workday host company names with inferred names", () => {
  const lead = classifyLead({
    company: "Myworkdayjobs.com",
    title: "Associate Software Engineer",
    location: "Remote India",
    url: "https://clarioclinical.wd1.myworkdayjobs.com/en-US/clarioclinical_careers/job/india-remote/software-engineer-i_r17733-1",
    source: "tavily_web_discovery",
  });

  assert.equal(lead.company, "Clario");
  assert.equal(lead.decision, "official_ats_candidate");
});

test("manual remote discovery classifies JobsPipe backtraced Workable leads as ATS candidates", () => {
  const lead = classifyLead({
    company: "Pavago",
    title: "Full Stack Engineer",
    location: "Remote India",
    url: "https://apply.workable.com/pavago/j/3FCAD7CB45/",
    source: "jobspipe_backtrace",
  });

  assert.equal(lead.decision, "official_ats_candidate");
  assert.equal(lead.officialSource.atsType, "workable");
  assert.equal(lead.officialSource.atsSlug, "pavago");
  assert.equal(lead.remoteEvidence.status, "remote_india");
});

test("manual remote discovery keeps Wellfound company jobs as careers resolution leads", () => {
  const lead = classifyLead({
    company: "Prismatic",
    title: "Prismatic remote software careers",
    location: "Remote / Global India possible",
    url: "https://wellfound.com/company/prismatic/jobs",
    source: "wellfound_startup_radar",
    notes:
      "Wellfound Discover remote-company filter. The integration platform for B2B software companies. Discovery-only: resolve official website/careers/ATS before ProductCompanyRadar promotion.",
  });

  assert.equal(lead.decision, "resolve_company_careers");
  assert.equal(lead.officialSource.isOfficialCandidate, false);
  assert.equal(lead.officialSource.atsType, "platform");
});

test("manual remote discovery rejects senior official ATS rows before scout", () => {
  const lead = classifyLead({
    company: "Airbnb",
    title: "Senior Staff Software Engineer, Payments",
    location: "Remote India",
    url: "https://job-boards.greenhouse.io/airbnb/jobs/7525479",
    source: "tavily_web_discovery",
  });

  assert.equal(lead.decision, "reject_role_evidence");
  assert.equal(lead.rejectedRoleEvidence, true);
  assert.match(lead.reasons.join(" "), /senior_or_noisy_role_evidence/);
});

test("manual remote discovery rejects country-scoped UK remote official rows", () => {
  const lead = classifyLead({
    company: "Turnitin",
    title: "Associate Product Usage Analyst (UK Remote)",
    location: "Worldwide / India eligible",
    url: "https://jobs.smartrecruiters.com/TurnitinLLC/744000121801072-associate-product-usage-analyst-uk-remote-",
    source: "tavily_web_discovery",
  });

  assert.equal(lead.decision, "reject_remote_evidence");
  assert.equal(lead.remoteEvidence.status, "rejected_country_scoped_remote");
});
