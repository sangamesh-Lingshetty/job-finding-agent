const test = require("node:test");
const assert = require("node:assert/strict");

const { analyzeLocation, isPotentiallyRelevant } = require("../lib/location");
const { classifyFamily, classifySeniority, experienceRange, matchSkills } = require("../lib/classify");

test("India office locations resolve to canonical cities and onsite by default", () => {
  const result = analyzeLocation({ title: "Backend Engineer", location: "Bangalore, Karnataka, India", locations: [] });
  assert.equal(result.inIndia, true);
  assert.deepEqual(result.cities, ["bengaluru"]);
  assert.equal(result.mode, "onsite");
  assert.equal(result.indiaEligible, "yes");
});

test("ATS workplace type wins over text guesses", () => {
  const result = analyzeLocation({ location: "Gurugram, India", workplaceType: "hybrid" });
  assert.equal(result.mode, "hybrid");
  assert.deepEqual(result.cities, ["delhi-ncr"]);
});

test("Indiana and Indianapolis are not India", () => {
  const result = analyzeLocation({ location: "Indianapolis, IN", workplaceType: "onsite" });
  assert.equal(result.inIndia, false);
  assert.equal(result.indiaEligible, "no");
});

test("remote roles scoped to another country are rejected", () => {
  for (const location of ["Remote - US", "Remote (Canada)", "Remote, United Kingdom", "Remote - EMEA", "Remote, Austin, TX"]) {
    const result = analyzeLocation({ location, workplaceType: "remote" });
    assert.equal(result.remoteScope, "restricted", location);
    assert.equal(result.indiaEligible, "no", location);
  }
});

test("plain remote role is rejected when the description requires US work authorization", () => {
  const result = analyzeLocation({
    location: "Remote",
    description: "You must be authorized to work in the United States without sponsorship.",
  });
  assert.equal(result.remoteScope, "restricted");
  assert.equal(result.indiaEligible, "no");
});

test("worldwide and India-remote roles are eligible", () => {
  assert.equal(analyzeLocation({ location: "Remote - Worldwide" }).indiaEligible, "likely");
  const india = analyzeLocation({ location: "Remote, India", workplaceType: "remote" });
  assert.equal(india.remoteScope, "india");
  assert.equal(india.indiaEligible, "yes");
  const open = analyzeLocation({ location: "Remote", description: "We are open to candidates from India and APAC." });
  assert.equal(open.indiaEligible, "yes");
});

test("'Anywhere in <countries>' is scoped, not worldwide", () => {
  const result = analyzeLocation({ location: "Anywhere in France, Belgium, Spain", workplaceType: "remote" });
  assert.equal(result.remoteScope, "restricted");
  assert.equal(result.indiaEligible, "no");
});

test("free-model replies are parsed leniently", () => {
  const { parseVerdict } = require("../lib/llm");
  const verdict = parseVerdict('Here you go:\n{"india_eligible":"YES","work_mode":"remote","min_years":"2","seniority":"x","fit":"strong","reason":"ok"}');
  assert.deepEqual(verdict, { india_eligible: "yes", work_mode: "remote", seniority: "unclear", fit: "strong", min_years: 2, reason: "ok" });
});

test("an India city plus a foreign remote option still counts as India", () => {
  const result = analyzeLocation({ location: "Bengaluru", locations: ["Bengaluru", "Remote - US"] });
  assert.equal(result.inIndia, true);
});

test("crawl-time relevance keeps India and remote listings only", () => {
  assert.equal(isPotentiallyRelevant({ location: "Pune, India" }), true);
  assert.equal(isPotentiallyRelevant({ location: "Anywhere" }), true);
  assert.equal(isPotentiallyRelevant({ location: "Berlin, Germany" }), false);
  assert.equal(isPotentiallyRelevant({ location: "Somewhere", countryCodes: ["IN"] }), true);
});

test("role family and seniority come from the title", () => {
  assert.equal(classifyFamily("Backend Engineer (Node.js)"), "backend");
  assert.equal(classifyFamily("Full Stack Developer"), "fullstack");
  // Hyphenated, as most employers write it (it fell through to other_engineer before).
  assert.equal(classifyFamily("Full-Stack Engineer"), "fullstack");
  assert.equal(classifyFamily("Senior Associate Full-Stack Engineer"), "fullstack");
  assert.equal(classifyFamily("Software Engineer II"), "software");
  assert.equal(classifyFamily("Account Executive, APAC"), "non_engineering");
  assert.equal(classifyFamily("Engineering Manager, Platform"), "management");
  assert.equal(classifySeniority("Senior Backend Engineer"), "senior");
  assert.equal(classifySeniority("SDE-1"), "junior");
  assert.equal(classifySeniority("Software Engineer II"), "mid");
  assert.equal(classifySeniority("Software Engineer III"), "senior");
  assert.equal(classifySeniority("Associate Director"), "manager");
  assert.equal(classifySeniority("Backend Engineer"), "unspecified");
});

test("engineering titles win over business words, and stack-named engineers are backend", () => {
  assert.equal(classifyFamily("Senior Software Engineer, Backend (Retail DEX)"), "backend");
  assert.equal(classifyFamily("Front-end Web Developer (Marketing Sites)"), "frontend");
  assert.equal(classifyFamily("Web Developer (Back-End)"), "backend");
  assert.equal(classifyFamily("Senior Python Engineer, Integration"), "backend");
  assert.equal(classifyFamily("Software Engineer, LLM Platform"), "software");
  assert.equal(classifyFamily("Business Development Representative"), "non_engineering");
  assert.equal(classifyFamily("AI Technology Instructor"), "non_engineering");
  assert.equal(classifyFamily("Thermal Engineer"), "other_engineer");
  assert.equal(classifyFamily("Solutions Engineer"), "customer_eng");
});

test("teaching titles with a tech list are not engineering roles", () => {
  assert.equal(classifyFamily("AI Technology Instructor (Pro-Code Development, API Integration, Node-Based Workflows)"), "non_engineering");
  assert.equal(classifyFamily("Backend Engineer (mentoring juniors)"), "backend");
});

test("numeric levels after the role noun set seniority", () => {
  assert.equal(classifySeniority("Software Developer 4"), "senior");
  assert.equal(classifySeniority("Software Engineer - III"), "senior");
  assert.equal(classifySeniority("Software Engineer -II, ITC"), "mid");
  assert.equal(classifySeniority("Application Software Engineer 1"), "junior");
  assert.equal(classifySeniority("Senior Software Engineer 2"), "senior");
  assert.equal(classifySeniority("Staff Engineer II"), "staff");
});

test("experience prefers structured ATS numbers over text", () => {
  assert.deepEqual(experienceRange({ title: "Engineer", description: "5+ years", exp_min: 1, exp_max: 3 }), { min: 1, max: 3, source: "ats" });
  assert.equal(experienceRange({ title: "Engineer", description: "Requires 4+ years of experience." }).min, 4);
  assert.equal(experienceRange({ title: "Engineer", description: "Great team." }).min, null);
});

test("skill matching handles common spellings without false hits", () => {
  const text = "We use NodeJS, TypeScript and Postgres. The rest of the team writes Go.";
  assert.deepEqual(matchSkills(text, ["node.js", "typescript", "postgresql", "rest api"]), ["node.js", "typescript", "postgresql"]);
});

test("UK contract roles and smaller European countries are not open to India", () => {
  assert.equal(analyzeLocation({ title: "Java Software Engineer (contract outside of IR35)", location: "Remote", description: "Java role." }).indiaEligible, "no");
  assert.equal(analyzeLocation({ title: "Back End JavaScript Developer", location: "Slovakia, Remote", description: "" }).indiaEligible, "no");
  assert.equal(analyzeLocation({ title: "Backend Engineer", location: "Remote, Global", description: "We hire anywhere." }).indiaEligible === "no", false);
});

test("a foreign country in the title scopes a remote role even when the location is just a city", () => {
  // Real posting: location lists Algerian cities only, the country is in the title.
  const algeria = analyzeLocation({ title: "Software Engineer - Algeria", location: "Algiers", workplaceType: "remote", description: "We build software." });
  assert.equal(algeria.indiaEligible, "no");
  assert.equal(algeria.remoteScope, "restricted");
  assert.match(algeria.reason, /algeria|algiers/);
  // "Join us" is English, not the US.
  const joinUs = analyzeLocation({ title: "Join us as a Backend Engineer", location: "Remote", workplaceType: "remote", description: "We build software." });
  assert.notEqual(joinUs.remoteScope, "restricted");
  // A title that also names India stays open.
  const both = analyzeLocation({ title: "Backend Engineer (India or UK)", location: "Remote", workplaceType: "remote", description: "We build software." });
  assert.notEqual(both.remoteScope, "restricted");
  // A description that explicitly opens the role to India wins over the title.
  const open = analyzeLocation({ title: "Backend Engineer - Poland", location: "Remote", workplaceType: "remote", description: "This role is open to candidates in India." });
  assert.notEqual(open.indiaEligible, "no");
});

test("location: a remote role tied to a region or city abroad is not open to India", () => {
  // Real: "Software Engineer - North Africa", location "Algiers".
  const africa = analyzeLocation({ title: "Software Engineer - North Africa", location: "Algiers", workplaceType: "remote", description: "We build software." });
  assert.deepEqual([africa.indiaEligible, africa.remoteScope], ["no", "restricted"]);
  assert.equal(analyzeLocation({ title: "Backend Engineer", location: "Remote - Middle East", workplaceType: "remote", description: "x" }).indiaEligible, "no");
  // A compiler job naming GCC is not a Gulf job.
  assert.notEqual(analyzeLocation({ title: "Compiler Engineer (GCC/LLVM)", location: "Remote", workplaceType: "remote", description: "Work from anywhere." }).indiaEligible, "no");
});
