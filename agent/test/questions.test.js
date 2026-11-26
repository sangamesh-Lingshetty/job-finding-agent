const test = require("node:test");
const assert = require("node:assert/strict");

const { classifyForm, classifyQuestion, nameParts, pickOption } = require("../lib/questions");
const { questionKey } = require("../lib/applications");

// Facts for a fictional candidate; nothing here is about a real person.
const PROFILE = {
  fullName: "Asha Kumar Rao",
  email: "asha@example.com",
  phone: "+91 90000 00000",
  city: "Bengaluru",
  postalCode: "560001",
  country: "India",
  nationality: "India",
  linkedin: "https://linkedin.com/in/asha",
  github: "https://github.com/asha",
  currentCompany: "Acme Labs",
  pastEmployers: "Beta Corp, Gamma Tech",
  currentCtcLpa: "10",
  expectedCtcLpa: "15",
  noticeDays: "30",
  authorizedIndia: "yes",
  needsSponsorship: "no",
  willingToRelocate: "no",
  over18: "yes",
};
const ctx = (overrides = {}) => ({
  profile: PROFILE,
  resume: { name: "resume.pdf" },
  answerBank: new Map(),
  job: { company: "Abnormal", location: "Bangalore, India", mode: "hybrid" },
  ...overrides,
});
const q = (label, extra = {}) => ({ label, required: true, type: "text", options: [], ...extra });
const yn = (label) => q(label, { type: "choice", options: ["Yes", "No"] });

test("a real Greenhouse form is fully answered from facts", () => {
  // Questions as read from Abnormal's live Greenhouse form.
  const result = classifyForm(
    [
      q("First Name"), q("Last Name"), q("Preferred First Name"), q("Email"), q("Phone"),
      q("Resume/CV", { type: "file" }), q("Cover Letter", { required: false, type: "file" }),
      q("Please enter your preferred Last Name/Surname (only enter your preferred Last Name/Surname)"),
      q("Zip Code/Postal Code"), q("LinkedIn Profile"), q("Current Company"),
      yn("Are you currently eligible to work in the country in which this job is posted?"),
      yn("Do you need, or will you need in the future, any immigration related support or sponsorship from Abnormal AI in order to begin or continue employment with Abnormal AI?"),
      yn("Are you currently an employee or contractor at Abnormal? (if Yes, please add your Abnormal email in the email section of the application page)"),
      yn("Have you previously worked at Abnormal"),
      q("If yes, please select your previous employment type?", { required: false, type: "choice", options: ["Employee", "Contractor"] }),
    ],
    ctx(),
  );
  assert.equal(result.ready, true, JSON.stringify(result.items.filter((i) => i.status !== "answered" && i.required), null, 1));
  const answer = (label) => result.items.find((i) => i.label.startsWith(label)).answer;
  assert.equal(answer("First Name"), "Asha Kumar");
  assert.equal(answer("Last Name"), "Rao");
  assert.equal(answer("Email"), "asha@example.com");
  assert.equal(answer("Are you currently eligible"), "Yes");
  assert.equal(answer("Do you need, or will you need"), "No");
  // Mentions "email" but is a yes/no about employment: answered from the employer list.
  assert.equal(answer("Are you currently an employee"), "No");
  assert.equal(answer("Have you previously worked"), "No");
  assert.equal(result.optionalSkipped, 2);
});

test("questions only you can answer, or with missing facts, block the job", () => {
  const result = classifyForm(
    [q("Why do you want to join apna advantage? /https://apnaadvantage.com/", { type: "long_text" }), q("What is your current CTC?")],
    ctx({ profile: { ...PROFILE, currentCtcLpa: undefined } }),
  );
  assert.equal(result.ready, false);
  assert.deepEqual(result.needsYou, ["Why do you want to join apna advantage? /https://apnaadvantage.com/"]);
  assert.deepEqual(result.missingFacts, ["Current CTC"]);
});

test("a fact that doesn't fit the form's options is never forced in", () => {
  const item = classifyQuestion(q("What is your Notice Period? (preferably - immediate joiners)", { type: "choice", options: ["YES", "NO"] }), ctx());
  assert.equal(item.status, "needs_you");
  assert.equal(classifyQuestion(q("What is your notice period?"), ctx()).answer, "30 days");
});

test("location questions follow from your city, and only for a named city", () => {
  assert.equal(classifyQuestion(yn("Its a work from office role. Are you based in Bangalore?"), ctx()).answer, "Yes");
  assert.equal(classifyQuestion(yn("Are you based in Pune?"), ctx()).answer, "No");
  assert.equal(classifyQuestion(q("What city do you live in?"), ctx()).answer, "Bengaluru");
});

test("work authorization is only answered for jobs in India", () => {
  const remote = classifyQuestion(yn("Are you legally authorized to work in the country this role is based in?"), ctx({ job: { company: "X", location: "Remote", mode: "remote" } }));
  assert.equal(remote.status, "needs_you");
  assert.equal(classifyQuestion(yn("Are you authorized to work?"), ctx()).answer, "Yes");
});

test("having worked at the company comes from your employer list", () => {
  const worked = classifyQuestion(yn("Have you previously worked at Gamma Tech?"), ctx({ job: { company: "Gamma Tech", location: "Pune, India" } }));
  assert.equal(worked.answer, "Yes");
  const unknown = classifyQuestion(yn("Have you previously worked at Gamma Tech?"), ctx({ profile: { ...PROFILE, pastEmployers: undefined }, job: { company: "Gamma Tech" } }));
  assert.equal(unknown.status, "missing_fact");
});

test("diversity questions only ever get 'prefer not to say'", () => {
  const options = ["Male", "Female", "Decline to self-identify"];
  assert.equal(classifyQuestion(q("Gender", { type: "choice", options }), ctx()).answer, "Decline to self-identify");
  const noDecline = classifyQuestion(q("Veteran status", { type: "choice", options: ["I am a veteran", "I am not a veteran"] }), ctx());
  assert.equal(noDecline.status, "needs_you");
});

test("the answer bank wins and matches regardless of punctuation", () => {
  const answerBank = new Map([[questionKey("Where did you hear about this vacancy?"), "Company careers page"]]);
  const item = classifyQuestion(q("Where did you hear about this vacancy?*"), ctx({ answerBank }));
  assert.equal(item.answer, "Company careers page");
  assert.equal(item.source, "answer bank");
});

test("helpers", () => {
  assert.deepEqual(nameParts("Madonna"), { first: "Madonna", last: "" });
  assert.equal(pickOption(["Yes, I am", "No, I am not"], "no"), "No, I am not");
  assert.equal(pickOption(["Prefer not to say", "Male"], "decline"), "Prefer not to say");
});

test("work authorization: a question naming India is answered even without a job location", () => {
  const noLocation = ctx({ job: { company: "Acme", location: "", mode: "onsite" } });
  assert.equal(classifyQuestion(yn("Are you legally authorized to work in India?"), noLocation).answer, "Yes");
  // Another country in the question is never answered from your India fact.
  assert.equal(classifyQuestion(yn("Are you authorized to work in the United States?"), ctx()).status, "needs_you");
});

test("questions: a dropdown placeholder is not a question, even with a saved answer under it", () => {
  // Seen live: a Greenhouse dropdown's stand-in field showed as "Select...", and a
  // website URL saved under it would have been typed into every unlabeled dropdown.
  const bank = new Map([[questionKey("Select..."), "https://example.com"]]);
  const item = classifyQuestion(q("Select..."), ctx({ answerBank: bank }));
  assert.equal(item.status, "needs_you");
  assert.equal(item.answer, undefined);
  assert.equal(classifyQuestion(q("Choose", { required: false }), ctx()).status, "optional_skip");
});

test("questions: 'Country / Place of Residence' is the country you live in", () => {
  const item = classifyQuestion(q("Country / Place of Residence"), ctx());
  assert.deepEqual([item.status, item.answer], ["answered", "India"]);
  assert.equal(classifyQuestion(q("Place of residence"), ctx()).answer, "India");
});

test("questions: numbers go to the choice whose range holds them, never rounded", () => {
  const { numericOption, salaryOption } = require("../lib/questions");
  assert.equal(numericOption(["1-2 years", "3-4 years", "5-6 years", "7-10 years", "11+ years"], 1.8), "1-2 years");
  assert.equal(numericOption(["0-1 year", "1-3 years", "3-5 years", "5+ years"], 1.8), "1-3 years");
  assert.equal(numericOption(["1", "2", "3"], 1.8), null, "1.8 is not 2");
  // A 30-day notice: the tightest "or less" bucket, and months count as 30 days.
  assert.equal(numericOption(["90 days or less", "60 days or less", "30 days or less", "15 days or less", "Immediately available"], 30, { unitDays: true }), "30 days or less");
  assert.equal(numericOption(["Immediately", "Within 2 weeks", "Within 1 month", "1-2 months"], 30, { unitDays: true }), "Within 1 month");
  assert.equal(numericOption(["90 days or less", "Immediately available"], 0, { unitDays: true }), "Immediately available");
  // Pay in lakhs against rupee or lakh ranges; never another currency.
  const inr = ["4,00,000 to 6,00,000 per year", "7,00,000 to 10,00,000 per year", "16,00,000 to 20,00,000 per year", "26,00,000 or more per year"];
  assert.equal(salaryOption(inr, 16), "16,00,000 to 20,00,000 per year");
  assert.equal(salaryOption(["5-10 LPA", "10-15 LPA", "15-20 LPA"], 16), "15-20 LPA");
  assert.equal(salaryOption(["$50k-$70k", "$70k-$90k"], 16), null);
});

test("questions: real form wording gets the right fact, and a yes/no question never gets a fact", () => {
  const options = ["4,00,000 to 6,00,000 per year", "7,00,000 to 10,00,000 per year", "11,00,000 to 15,00,000 per year", "16,00,000 to 20,00,000 per year"];
  const choice = (label, opts) => classifyQuestion(q(label, { type: "choice", options: opts }), ctx());
  assert.equal(choice("What is your current total annual compensation?", options).answer, "7,00,000 to 10,00,000 per year");
  assert.equal(choice("To offer a competitive package, what is your desired annual compensation range?", options).answer, "11,00,000 to 15,00,000 per year");
  assert.equal(choice("How many years of relevant work experience do you have?", ["1-2 years", "3-4 years"]).status, "missing_fact", "this PROFILE has no total years");
  assert.equal(classifyQuestion(q("How many years of relevant work experience do you have?", { type: "choice", options: ["1-2 years", "3-4 years"] }), ctx({ profile: { ...PROFILE, totalYears: "1.8" } })).answer, "1-2 years");
  assert.equal(choice("When are you available to start working on a full-time basis?", ["Immediately", "Within 1 month", "1-2 months"]).answer, "Within 1 month");
  // Seen live: "Have you resigned from your current employer?" matched the current-company rule.
  const resigned = choice("Have you resigned from your current employer?", ["Yes", "No"]);
  assert.equal(resigned.status, "needs_you");
  assert.equal(resigned.answer, undefined);
  // "3+ years of X?": No when your total is under 3; yours when it's 3 or more; your total first if it's missing.
  assert.equal(classifyQuestion(q("Do you have 3+ years of experience with Node.js?"), ctx()).status, "missing_fact");
  assert.equal(classifyQuestion(q("Do you have 3+ years of experience with Node.js?"), ctx({ profile: { ...PROFILE, totalYears: "1.8" } })).answer, "No");
  assert.equal(classifyQuestion(q("Do you have 3+ years of experience with Node.js?"), ctx({ profile: { ...PROFILE, totalYears: "5" } })).status, "needs_you");
  // An Indian passport holder isn't an OCI cardholder.
  assert.equal(choice("Are you an Overseas Citizen of India (OCI) cardholder holding a foreign passport?", ["Yes", "No"]).answer, "No");
  assert.equal(classifyQuestion(q("Are you an OCI cardholder?", { type: "choice", options: ["Yes", "No"] }), ctx({ profile: { ...PROFILE, nationality: "Canada" } })).status, "needs_you");
});
