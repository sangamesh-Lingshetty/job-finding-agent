const test = require("node:test");
const assert = require("node:assert/strict");

const { extractResumeText, parseResume, parseDatePart } = require("../lib/resume");
const { buildProfile, applyPreferences, salaryRangeLpa } = require("../lib/match");
const { RESUMES, makeDocx, makePdf } = require("./fixtures");

const NOW = new Date("2026-10-30T00:00:00Z");
const parse = (lines) => parseResume(lines.join("\n"), { now: NOW });

test("backend resume: role, years without internships or education, skills, city", () => {
  const draft = parse(RESUMES.backend);
  assert.equal(draft.role.family, "backend");
  assert.deepEqual(draft.role.families, ["backend", "fullstack", "software"]);
  // Jan 2023 -> Oct 2026 = 46 months; the internship and degree dates are not counted.
  assert.equal(draft.experience.years, 3.8);
  assert.equal(draft.experience.internshipMonths, 7);
  assert.equal(draft.experience.confidence, "high");
  for (const skill of ["Node.js", "TypeScript", "NestJS", "PostgreSQL", "AWS"]) {
    assert.ok([...draft.skills.primary, ...draft.skills.secondary].includes(skill), skill);
  }
  assert.deepEqual(draft.location.cities, ["pune"]);
  // Contact details are never part of the draft.
  assert.doesNotMatch(JSON.stringify(draft), /example\.com|90000/);
});

test("fresher with only an internship is 0 years and frontend", () => {
  const draft = parse(RESUMES.frontendFresher);
  assert.equal(draft.role.family, "frontend");
  assert.equal(draft.experience.years, 0);
  assert.equal(draft.experience.internshipMonths, 4);
  assert.ok(draft.skills.primary.includes("React"));
  assert.deepEqual(draft.location.cities, ["hyderabad"]);
});

test("overlapping jobs are not double counted and numeric dates parse", () => {
  const draft = parse(RESUMES.dataOverlap);
  // 2018-01 .. 2026-10 continuous (2018-2020, 06/2020-12/2021, 03/2021-present).
  assert.equal(draft.experience.years, 8.8);
  assert.equal(draft.role.family, "data_eng");
  assert.deepEqual(draft.location.cities, ["bengaluru"]);
});

test("date parts cover the formats people use", () => {
  const now = NOW;
  const ym = (index) => [Math.floor(index / 12), (index % 12) + 1];
  assert.deepEqual(ym(parseDatePart("Feb 2025", false, now)), [2025, 2]);
  assert.deepEqual(ym(parseDatePart("Sept. 2021", false, now)), [2021, 9]);
  assert.deepEqual(ym(parseDatePart("03/2021", false, now)), [2021, 3]);
  assert.deepEqual(ym(parseDatePart("2020", true, now)), [2020, 12]);
  assert.deepEqual(ym(parseDatePart("Present", true, now)), [2026, 10]);
  assert.deepEqual(ym(parseDatePart("Jan '24", false, now)), [2024, 1]);
});

test("summary years are used when work dates are missing, with a warning when they disagree", () => {
  const noDates = parse(["Backend Developer", "SUMMARY", "Developer with 3 years of experience in Java and Spring Boot.", "SKILLS", "Java, Spring Boot, MySQL"]);
  assert.equal(noDates.experience.years, 3);
  assert.equal(noDates.experience.source, "summary");
  const disagree = parse(["SUMMARY", "Engineer with 6+ years of experience.", "EXPERIENCE", "Software Engineer | X | Jan 2025 - Present", "SKILLS", "Python, Django"]);
  assert.ok(disagree.warnings.some((warning) => /summary says 6/.test(warning)));
});

test("real PDF and DOCX files are read", async () => {
  const pdfText = await extractResumeText(makePdf(RESUMES.backend), "cv.pdf");
  assert.match(pdfText, /Software Engineer \| Acme Payments, Pune \| Jul 2024 - Present/);
  assert.equal(parseResume(pdfText, { now: NOW }).experience.years, 3.8);
  const docxText = await extractResumeText(await makeDocx(RESUMES.frontendFresher), "cv.docx");
  assert.equal(parseResume(docxText, { now: NOW }).role.family, "frontend");
  await assert.rejects(extractResumeText(Buffer.from([0, 1, 2, 3, 255, 254]), "photo.png"), /PDF, DOCX or TXT/);
  await assert.rejects(extractResumeText(Buffer.alloc(0), "x.pdf"), /empty/);
});

test("profile from answers follows the user's choices", () => {
  const profile = buildProfile({
    families: ["backend", "fullstack", "nonsense"],
    skillsPrimary: ["Node.js", "TypeScript"],
    years: 1.8,
    modes: { remote: true, hybrid: true, onsite: false },
    cities: ["bengaluru", "atlantis"],
    noticeDays: 30,
    salaryMinLpa: 12,
  });
  assert.deepEqual(profile.roles.families, ["backend", "fullstack"]);
  assert.equal(profile.experience.maxRequiredYears, 3);
  assert.deepEqual(profile.experience.acceptSeniority, ["junior", "mid", "unspecified"]);
  assert.deepEqual(profile.location.hybrid.cities, ["bengaluru"]);
  assert.equal(profile.location.onsite.accept, false);
  assert.ok(profile.exclude.titleKeywords.includes("campus"));
  assert.deepEqual(profile.skills.primary, ["node.js", "typescript"]);
  assert.deepEqual(profile.preferences, { noticeDays: 30, salaryMinLpa: 12 });
});

test("notice period and salary adjust the score with a visible reason", () => {
  const item = { job: { title: "Backend Engineer", description: "Immediate joiners preferred. CTC 6 - 9 LPA." }, score: 70, reasons: [], cautions: [] };
  const late = applyPreferences(item, { noticeDays: 90, salaryMinLpa: 15 });
  assert.equal(late.score, 54);
  assert.equal(late.cautions.length, 2);
  const fits = applyPreferences(item, { noticeDays: 0, salaryMinLpa: 7 });
  assert.equal(fits.score, 77);
  assert.deepEqual(salaryRangeLpa("Up to 20 LPA"), { min: null, max: 20 });
});

test("your own apply profile: contact details are read from the resume header", () => {
  const { contactFromResume } = require("../lib/resume");
  const text = [
    "RAHUL KUMAR",
    "Backend Engineer",
    "rahul.k@example.com | +91-98765-43210 | linkedin.com/in/rahulk | github.com/rahulk",
    "Bengaluru, India",
    "EXPERIENCE",
    "Software Engineer, Acme | Jan 2022 - Present",
    "- Built APIs in Node.js",
    "EDUCATION",
    "B.Tech 2017 - 2021",
  ].join("\n");
  const found = contactFromResume(text, { now: NOW });
  assert.equal(found.fullName, "Rahul Kumar");
  assert.equal(found.email, "rahul.k@example.com");
  assert.equal(found.phone, "+91 98765 43210");
  assert.equal(found.linkedin, "https://linkedin.com/in/rahulk");
  assert.equal(found.github, "https://github.com/rahulk");
  assert.equal(found.city, "Bengaluru");
  assert.equal(found.currentTitle, "Software Engineer");
  // Year ranges are never read as a phone number.
  assert.equal(contactFromResume("Asha Rao\nB.Tech 2017 - 2021 2022", { now: NOW }).phone, undefined);
});
