const test = require("node:test");
const assert = require("node:assert/strict");

const { classifyQuestion } = require("../lib/questions");
const writer = require("../lib/answerWriter");

// Questions seen on real forms, 30 Nov - 1 Dec 2026; the candidate is fictional.
const PROFILE = { fullName: "Asha Kumar Rao", city: "Bengaluru", country: "India", noticeDays: "30", gender: "male", willingToRelocate: "no", acceptConsents: "yes" };
const ask = (label, extra = {}, profile = {}, resume = { name: "resume.pdf" }) =>
  classifyQuestion({ label, required: true, type: "text", options: [], ...extra }, { profile: { ...PROFILE, ...profile }, resume, answerBank: new Map(), skills: [], job: { company: "YipitData", location: "India", mode: "remote" } });
const answered = (label, extra, profile) => {
  const item = ask(label, extra, profile);
  assert.equal(item.status, "answered", `${label}: ${item.need}`);
  return item.answer;
};

test("a transgender question is declined, never answered with your gender", () => {
  for (const label of ["I identify as transgender:", "Do you identify as non-binary and/or transgender?"]) {
    assert.equal(answered(label), "Prefer not to say");
    assert.equal(answered(label, { type: "choice", options: ["Yes", "No", "I don't wish to answer"] }), "I don't wish to answer");
  }
  assert.equal(answered("Gender", { type: "choice", options: ["Male", "Female"] }), "Male");
});

test("a note to submit a PDF is agreed to when your resume is one; the upload field still gets the file", () => {
  const note = "Please only submit a PDF version of your resume above. Submitting .doc, .pages, or other file types may lead to rendering/formatting errors.";
  assert.equal(answered(note), "Yes");
  assert.equal(ask(note, {}, {}, { name: "resume.docx" }).status, "needs_you");
  assert.equal(answered("Please upload a PDF of your resume", { type: "file" }), "File: resume.pdf");
  assert.equal(answered("Resume/CV", { type: "file" }), "File: resume.pdf");
  assert.equal(answered("Application Declaration"), "Yes");
});

test("notice period under another wording", () => {
  assert.equal(answered("How quickly can you join us if shortlisted?", { type: "long_text" }), "30 days");
});

test("working from an office in a city: yes when you live there or would relocate, otherwise yours", () => {
  const here = "This role requires you to be in Bengaluru. Are you okay with that?";
  const away = "Are you comfortable working from office 3 days a week (Pune - Yerwada) ?";
  assert.equal(answered(here, { type: "long_text" }), "Yes");
  assert.equal(ask(away).status, "needs_you");
  assert.equal(answered(away, {}, { willingToRelocate: "yes" }), "Yes");
  assert.equal(answered("Are you comfortable working from our Bangalore or Pune office?", { type: "choice", options: ["Yes", "No"] }), "Yes");
  assert.notEqual(ask("Are you comfortable working US shift hours from our Bengaluru office?").source, "profile (office city)");
});

test("the AI writer stays on for questions that only mention AI, and off for a real pledge", () => {
  const forbids = (label) => writer.formForbidsAi([{ label }]);
  assert.equal(forbids("Using AI is table stakes now. Tell us about something you've built on LLMs, RAG pipelines, or AI agents (AI-assisted coding doesn't count)."), false);
  assert.equal(forbids("Do you have experience with large language models or ChatGPT integrations?"), false);
  assert.equal(forbids("How would you rate your familiarity with AI concepts and tools?"), false);
  assert.equal(forbids("Please do not use AI to answer the questions below."), true);
  assert.equal(forbids("AI-generated answers will not be considered."), true);
  assert.equal(forbids("Applications with answers that are AI written are rejected."), true);
  assert.equal(forbids("The use of ChatGPT is not permitted in this application."), true);
  assert.equal(forbids("Answer without using AI."), true);
  assert.equal(writer.eligible({ label: "Please explain any employment gaps in your work history. If none, say N/A.", type: "long_text" }), false);
});
