const test = require("node:test");
const assert = require("node:assert/strict");

const { classifyQuestion } = require("../lib/questions");
const writer = require("../lib/answerWriter");
const { codeFromText, codeReaderFor, createCodeReader, textPart } = require("../lib/mailCodes");

// Facts for a fictional candidate; nothing here is about a real person.
const PROFILE = {
  fullName: "Asha Kumar Rao",
  email: "asha@example.com",
  city: "Bengaluru",
  country: "India",
  nationality: "India",
  currentCompany: "Acme Labs",
  pastEmployers: "Beta Corp",
  currentCtcLpa: "10",
  expectedCtcLpa: "15",
  noticeDays: "30",
  totalYears: "1.8",
  authorizedIndia: "yes",
  needsSponsorship: "no",
  over18: "yes",
};
const FACTS = { ...PROFILE, acceptConsents: "yes", knowsEmployees: "no", university: "VTU", degree: "B.E. Computer Science", graduationYear: "2023", cgpa: "8.2", veteran: "no" };
const q = (label, extra = {}) => ({ label, required: true, type: "text", options: [], ...extra });
const ask = (label, extra = {}, profile = FACTS) =>
  classifyQuestion(q(label, extra), {
    profile,
    resume: { name: "resume.pdf" },
    answerBank: new Map(),
    skills: ["Node.js", "TypeScript", "AWS"],
    job: { company: "Acme", location: "Remote, India", mode: "remote" },
  });

// The labels below are the questions that held real applications (19-26 Nov 2026).
test("auto-apply: consents are answered only with your one-time permission; a signature is your name", () => {
  assert.equal(ask("I acknowledge that I have read the Candidate Privacy Notice").answer, "Yes");
  assert.equal(ask("Please confirm that you have read and agree to the Recruitment Privacy Notice", { type: "choice", options: ["I agree", "I do not agree"] }).answer, "I agree");
  assert.equal(ask("Please Review the NDA and indicate your agreement by typing your full name below").answer, "Asha Kumar Rao");
  assert.notEqual(ask("I acknowledge that I have read the Candidate Privacy Notice", {}, PROFILE).status, "answered", "no permission given");
});

test("auto-apply: people you know there, and 'over N years' questions, come from your facts", () => {
  assert.equal(ask("Do you know any current or former employee or consultant of Acme?", { type: "choice", options: ["Yes", "No"] }).answer, "No");
  assert.notEqual(ask("Do you know anyone who works at Acme?", {}, PROFILE).status, "answered", "never guessed");
  assert.equal(ask("Have you been working with Java for over five years?").answer, "No", "1.8 years is not over five");
  assert.notEqual(ask("Do you have at least 1 year of experience with React?").status, "answered", "fewer years than you have: yours to answer");
});

test("auto-apply: how you heard, education, strongest language, country", () => {
  assert.equal(ask("How did you first hear about us?").answer, "Company careers page");
  assert.equal(ask("How did you learn about this position?", { type: "choice", options: ["LinkedIn", "Referral", "Company website", "Other"] }).answer, "Company website");
  assert.equal(ask("University").answer, "VTU");
  assert.equal(ask("Year of graduation").answer, "2023");
  assert.equal(ask("What is your final bachelor CGPA? Please convert it to the 10-point scale").answer, "8.2/10");
  assert.match(ask("What is your strongest programming language?").answer, /JavaScript|TypeScript/);
  assert.notEqual(ask("Which programming languages are you most familiar with? Describe a project in each.", { type: "long_text" }).status, "answered", "an essay, not a one-liner");
  assert.equal(ask("In which country do you currently work?").answer, "India");
  assert.equal(ask("Are you based in the UK?", { type: "choice", options: ["Yes", "No"] }).answer, "No");
});

test("auto-apply: real notice and experience wording, and diversity in a dropdown", () => {
  assert.equal(ask("What is the earliest by when you can join Acme?").answer, "30 days");
  assert.equal(ask("Please share the total duration of relevant work experience (in years) that you currently possess:").answer, "1.8");
  assert.equal(ask("Are you Hispanic/Latino?").answer, "Prefer not to say");
  assert.match(ask("Veteran Status").answer, /not a protected veteran/i);
});

const RESUME = "Asha Rao. Backend engineer, 2 years at Acme Payments: Node.js and TypeScript APIs on AWS Lambda and SQS, PostgreSQL, Redis. Worked fully remote with a team across three time zones, async-first with written design docs.";
const facts = { profile: { fullName: "Asha Rao", totalYears: "2" }, skills: ["Node.js"], resumeText: RESUME, job: { title: "Backend Engineer", company: "Supabase", description: "Remote-first team" } };
const calls = [];
const gemini = (reply, status = 200) => async (url, options) => {
  calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
  return { ok: status === 200, status, json: async () => (status === 200 ? { candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] } : { error: { message: "quota" } }) };
};
const env = { GEMINI_API_KEY: "test-key" };

test("AI answers: written from the resume, only for open questions, never for personal facts", async () => {
  const question = q("Tell us about your experience working in an async and/or remote environment.", { type: "long_text" });
  const out = await writer.writeAnswer(question, facts, { env, fetchImpl: gemini({ answer: "At Acme Payments I worked fully remote across three time zones, async-first with written design docs.", needs_person: false }) });
  assert.match(out.answer, /three time zones/);
  assert.match(out.provider, /^gemini\//);
  const sent = calls.at(-1);
  assert.equal(sent.headers["x-goog-api-key"], "test-key", "the key travels in a header, not the URL");
  assert.doesNotMatch(sent.url, /test-key/);
  assert.match(sent.body.contents[0].parts[0].text, /RESUME:\nAsha Rao/);
  assert.match(sent.body.systemInstruction.parts[0].text, /Use ONLY facts/);

  const before = calls.length;
  for (const label of ["What is your expected salary?", "When can you start?", "Do you require visa sponsorship?", "Video link via Loom", "What is your CGPA?"]) {
    assert.equal((await writer.writeAnswer(q(label), facts, { env, fetchImpl: gemini({ answer: "x" }) })).needsPerson, true, label);
  }
  assert.equal(calls.length, before, "personal facts never reach the model");

  assert.equal((await writer.writeAnswer(question, facts, { env, fetchImpl: gemini({ answer: "", needs_person: true }) })).needsPerson, true, "the model can say it doesn't know");
  assert.equal((await writer.writeAnswer(question, facts, { env, fetchImpl: gemini(null, 500), retryPauseMs: 0 })).needsPerson, true, "an outage leaves it with you");
  // A retired or overloaded model (seen live: gemini-2.5-flash "no longer available to new users"): the next one answers.
  const tried = [];
  const retired = async (url, options) => {
    tried.push(url.match(/models\/([^:]+)/)[1]);
    return /lite/.test(url) ? gemini({ answer: "Two years fully remote at Acme Payments." })(url, options) : { ok: false, status: 404, json: async () => ({ error: { message: "no longer available" } }) };
  };
  const fallback = await writer.writeAnswer(question, facts, { env, fetchImpl: retired, retryPauseMs: 0 });
  assert.equal(fallback.answer, "Two years fully remote at Acme Payments.");
  assert.deepEqual(tried, ["gemini-flash-latest", "gemini-flash-lite-latest"]);
  assert.equal(fallback.provider, "gemini/gemini-flash-lite-latest");
  // Busy (503): one more try on the same model, then the next.
  tried.length = 0;
  const busy = async (url, options) => {
    tried.push(url.match(/models\/([^:]+)/)[1]);
    return /lite/.test(url) ? gemini({ answer: "ok" })(url, options) : { ok: false, status: 503, json: async () => ({ error: { message: "high demand" } }) };
  };
  await writer.writeAnswer(question, facts, { env, fetchImpl: busy, retryPauseMs: 0 });
  assert.deepEqual(tried, ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest"]);
  assert.equal((await writer.writeAnswer(question, { ...facts, resumeText: "" }, { env, fetchImpl: gemini({ answer: "x" }) })).needsPerson, true, "no resume text, no answer");
  assert.equal((await writer.writeAnswer(question, facts, { env: {} })).needsPerson, true, "no key, no AI");

  const choice = q("Do you have experience working with microservices?", { type: "choice", options: ["Yes", "No"] });
  assert.equal((await writer.writeAnswer(choice, facts, { env, fetchImpl: gemini({ answer: "yes" }) })).answer, "Yes");
  assert.equal((await writer.writeAnswer(choice, facts, { env, fetchImpl: gemini({ answer: "Somewhat" }) })).needsPerson, true, "only one of the choices");
  const short = q("Summarise your backend experience", { type: "long_text", maxLength: 40 });
  assert.ok((await writer.writeAnswer(short, facts, { env, fetchImpl: gemini({ answer: "Two years building Node.js and TypeScript APIs on AWS Lambda." }) })).answer.length <= 40);
});

test("AI answers: the resume goes without phone, email or links; years and numbers stay", () => {
  const text = "Asha Rao | asha.rao+jobs@example.co.in | +91 98765 43210 | linkedin.com/in/asha | https://asha.dev\nBackend engineer, 2 years (2023-2025), cut p95 latency by 40% for 1200000 requests/day.";
  const clean = writer.withoutContacts(text);
  assert.doesNotMatch(clean, /example\.co|98765|linkedin|asha\.dev/);
  assert.match(clean, /\[email\] \| \[phone\] \| \[link\] \| \[link\]/);
  assert.match(clean, /2 years \(2023-2025\), cut p95 latency by 40% for 1200000 requests\/day/);
});

test("AI answers: providers, the no-AI pledge, and which answers are reused", () => {
  assert.equal(writer.providerFrom({}), null);
  assert.equal(writer.providerFrom({ GROQ_API_KEY: "k" }).name, "groq");
  assert.equal(writer.providerFrom({ GROQ_API_KEY: "k", GEMINI_API_KEY: "k" }).name, "gemini", "Gemini first");
  assert.match(writer.providerFrom({ OPENROUTER_API_KEY: "k" }).model, /:free$/);
  assert.equal(writer.formForbidsAi([q("During this application process I agree to use only my own words. The use of AI will disqualify you.")]), true);
  assert.equal(writer.formForbidsAi([q("Declaration", { type: "checkbox", options: ["I confirm these answers are in my own words, without the use of AI."] })]), true, "a pledge in a checkbox's text");
  assert.equal(writer.formForbidsAi([q("Why do you want to join us?")]), false);
  assert.equal(writer.reusable(q("Tell us about your experience working remotely"), "Supabase"), true);
  assert.equal(writer.reusable(q("Why do you want to join Supabase?"), "Supabase"), false);
  assert.equal(writer.reusable(q("Why are you interested in this role?"), "Acme"), false);
});

const BODY = "Copy and paste this code into the security code field on your application:\n# 92345235\n\nAfter you enter the code, resubmit your application.";

test("email codes: read from the real Greenhouse message format", () => {
  // The real message is HTML only: no "#", the code alone in a heading (made-up codes).
  const html = (code) => `<html><head><style>h1{color:#123456}</style></head><body><p>Hi Asha,</p><p>Copy and paste this code into the security code field on your application:</p>\r\n<h1>${code}</h1>\r\n<p style="color:#333333">After you enter the code, resubmit your application.</p><img src="cid:logo"><p>&#169; 2026 Greenhouse 18 West 18th Street</p></body></html>`;
  assert.equal(codeFromText(html("48213907")), "48213907");
  assert.equal(codeFromText(html("QWxzRtPk")), "QWxzRtPk", "letters only is still the code");
  assert.equal(codeFromText("<style>a{color:#1a2b3c}</style><p>Your application was received. &#8203;</p>"), null, "colours and entities are not codes");
  assert.equal(codeFromText("Your security code is required to continue"), null);
  assert.equal(codeFromText(BODY), "92345235");
  assert.equal(codeFromText("Your verification code is: AB12CD34"), "AB12CD34");
  assert.equal(codeFromText("Thanks for applying to Acme"), null);
  assert.equal(textPart({ type: "multipart/alternative", childNodes: [{ type: "text/html", part: "1.2" }, { type: "text/plain", part: "1.1" }] }), "1.1");
  assert.equal(textPart({ type: "multipart/alternative", childNodes: [{ type: "text/html", part: "1" }] }, "text/html"), "1");
});

test("email codes: only your own mailbox, only with your permission", () => {
  const mail = { AGENT_EMAIL_USER: "asha@example.com", AGENT_EMAIL_APP_PASSWORD: "x" };
  assert.equal(typeof codeReaderFor({ readCodes: "yes", email: "Asha@Example.com" }, mail), "function");
  assert.equal(codeReaderFor({ readCodes: "no", email: "asha@example.com" }, mail), null, "not turned on");
  assert.equal(codeReaderFor({ readCodes: "yes", email: "someone@else.com" }, mail), null, "someone else's applications");
  assert.equal(codeReaderFor({ readCodes: "yes", email: "asha@example.com" }, { AGENT_EMAIL_USER: "asha@example.com" }), null, "no app password");
});

test("email codes: only a code sent after this Submit, for this company", async () => {
  const since = Date.parse("2026-11-26T10:00:00Z");
  const messages = {
    1: { subject: "Security code for your application to Acme", at: since - 3600000, text: "# 11111111" },
    2: { subject: "Security code for your application to Other Co", at: since + 5000, text: "# 22222222" },
    3: { subject: "Security code for your application to Acme (India)", at: since + 9000, text: BODY.replace("92345235", "33333333") },
  };
  const searches = [];
  let loggedOut = false;
  class FakeImap {
    async connect() {}
    async logout() { loggedOut = true; }
    async getMailboxLock() { return { release() {} }; }
    async search(query) { searches.push(query); return [1, 2, 3]; }
    async fetchOne(uid) { const m = messages[uid]; return { envelope: { subject: m.subject }, internalDate: new Date(m.at), bodyStructure: { type: "text/plain", part: "1" } }; }
    async download(uid) { return { content: (async function* () { yield Buffer.from(messages[uid].text); })() }; }
  }
  const read = createCodeReader({ user: "asha@example.com", pass: "x", ImapFlow: FakeImap });
  assert.equal(await read({ since, company: "Acme", timeoutMs: 1000, pollMs: 10 }), "33333333");
  assert.equal(searches[0].from, "greenhouse-mail.io");
  assert.ok(loggedOut, "the connection is closed");
  // Nothing new for this company: gives up at the deadline instead of using an old code.
  assert.equal(await read({ since: since + 60 * 60 * 1000, company: "Acme", timeoutMs: 50, pollMs: 10 }), null);
});

test("laptop schedule: 24-hour times, a batch file for one user, a task that runs on battery and catches up", () => {
  const { batchFile, clockTime, nextAt, taskCommand, taskName } = require("../lib/laptopSchedule");
  // Set up at 23:25: today's 10:00 and 19:00 have passed, so both start tomorrow (never "missed" and run at once).
  const late = new Date(2026, 10, 26, 23, 25);
  assert.equal(nextAt("19:00", late), "2026-11-27 19:00");
  assert.equal(nextAt("10:00", new Date(2026, 10, 26, 9, 0)), "2026-11-26 10:00");
  assert.equal(nextAt("10:00", new Date(2026, 11, 31, 22, 0)), "2027-01-01 10:00", "across the year end");
  assert.match(taskCommand({ script: "x.cmd", time: "19:00", now: late }), /-Daily -At \(\[datetime\]'2026-11-27 19:00'\)/);
  assert.deepEqual(["9:00", "19:30", "24:00", "7pm"].map(clockTime), ["09:00", "19:30", null, null]);
  assert.equal(taskName("09:00"), "NextOffer auto-apply 0900");
  const bat = batchFile({ repoDir: String.raw`D:\job hunting agent`, nodePath: String.raw`C:\Program Files\nodejs\node.exe`, user: "abc-123" });
  assert.ok(bat.includes(String.raw`cd /d "D:\job hunting agent"`));
  assert.ok(bat.includes(String.raw`"C:\Program Files\nodejs\node.exe" agent\run.js apply --local --user=abc-123 >> agent\data\apply-local.log 2>&1`));
  const ps = taskCommand({ script: String.raw`D:\it's here\apply-local.cmd`, time: "09:00" });
  assert.ok(ps.includes(String.raw`D:\it''''s here\apply-local.cmd`), "backslashes kept, the quote escaped for both PowerShell layers");
  assert.match(ps, /-StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries/);
  assert.match(ps, /-WindowStyle Hidden/);
  assert.match(ps, /it''''s here/, "a quote in the path is escaped for both PowerShell layers");
  assert.match(ps, /Register-ScheduledTask -TaskName 'NextOffer auto-apply 0900'/);
});
