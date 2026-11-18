const test = require("node:test");
const assert = require("node:assert/strict");

const { openDb } = require("../lib/db");
const { renderEmail, sendEmail } = require("../lib/email");

const NOW = new Date("2026-10-31T02:30:00Z"); // 08:00 IST

const card = (overrides = {}) => ({
  title: "Backend Engineer", company: "Acme Corp", mode: "remote", location: "Remote, India",
  age: "New today", score: 82, url: "https://example.com/job/1", reasons: ["Matches your skills", "Posted today"],
  ...overrides,
});

test("renderEmail: subject counts jobs correctly, singular vs plural", () => {
  assert.equal(renderEmail([card()], { date: NOW }).subject, "Your best new job match · Saturday, 31 October");
  assert.equal(renderEmail([card(), card()], { date: NOW }).subject, "Your best 2 new job matches · Saturday, 31 October");
});

test("renderEmail: HTML includes each job's details and links to the real apply URL", () => {
  const { html } = renderEmail([card({ title: "Senior Backend Engineer", company: "Razorpay", url: "https://boards.greenhouse.io/razorpay/jobs/1" })], { date: NOW });
  assert.match(html, /Senior Backend Engineer/);
  assert.match(html, /Razorpay/);
  assert.match(html, /href="https:\/\/boards\.greenhouse\.io\/razorpay\/jobs\/1"/);
  assert.match(html, /match 82/);
  assert.match(html, /Matches your skills/);
});

test("renderEmail: company/title text is escaped, never raw HTML (XSS safety)", () => {
  const { html } = renderEmail([card({ company: '<img src=x onerror=alert(1)>', title: "Engineer & Co <script>" })], { date: NOW });
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;script&gt;/);
});

test("renderEmail: a non-http apply URL never becomes a live link", () => {
  const { html } = renderEmail([card({ url: "javascript:alert(1)" })], { date: NOW });
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /href="#"/);
});

test("renderEmail: site link only appears in the footer when siteUrl is given", () => {
  assert.doesNotMatch(renderEmail([card()], { date: NOW }).html, /Find more with your resume/);
  assert.match(renderEmail([card()], { date: NOW, siteUrl: "https://nextjoboffer.vercel.app" }).html, /nextjoboffer\.vercel\.app/);
});

test("renderEmail: plain-text version lists every job with its link", () => {
  const { text } = renderEmail([card(), card({ title: "Platform Engineer", company: "Zeta" })], { date: NOW });
  assert.match(text, /1\. Backend Engineer · Acme Corp/);
  assert.match(text, /2\. Platform Engineer · Zeta/);
  assert.match(text, /https:\/\/example\.com\/job\/1/);
});

// sendEmail's own logic (what gets skipped, what gets deduped), without ever
// touching a real SMTP connection — no credentials are available in CI/tests.
test("sendEmail: skips when disabled in the profile, even if credentials are set", async () => {
  delete process.env.AGENT_EMAIL_USER;
  delete process.env.AGENT_EMAIL_APP_PASSWORD;
  const db = openDb(":memory:");
  const result = await sendEmail(db, [], { email: { enabled: false }, profileKey: "me" });
  assert.deepEqual(result, { skipped: "disabled in profile" });
});

test("sendEmail: skips with a clear reason when credentials are missing", async () => {
  delete process.env.AGENT_EMAIL_USER;
  delete process.env.AGENT_EMAIL_APP_PASSWORD;
  const db = openDb(":memory:");
  const result = await sendEmail(db, [], { email: { enabled: true }, profileKey: "me" });
  assert.equal(result.skipped, "AGENT_EMAIL_USER or AGENT_EMAIL_APP_PASSWORD not set");
});

test("sendEmail: with credentials set but nothing new to report, sends nothing (never calls nodemailer)", async () => {
  process.env.AGENT_EMAIL_USER = "test@example.com";
  process.env.AGENT_EMAIL_APP_PASSWORD = "fake-app-password";
  try {
    const db = openDb(":memory:");
    // No evaluations at all -> `fresh` is empty -> must return before ever
    // requiring nodemailer or opening a transport.
    const result = await sendEmail(db, [], { email: { enabled: true }, profileKey: "me" });
    assert.deepEqual(result, { sent: 0 });
  } finally {
    delete process.env.AGENT_EMAIL_USER;
    delete process.env.AGENT_EMAIL_APP_PASSWORD;
  }
});

test("renderEmail: says why each job fits, what skills it also asks for, and where Apply goes", () => {
  const direct = card({ title: "Backend Engineer", company: "Razorpay", reasons: ["Title matches \"backend\"", "Skills: Node.js", "Remote worldwide"], skillsHave: ["Node.js", "AWS"], skillsMissing: ["Kafka"] });
  const viaFeed = card({ title: "Platform Engineer", company: "Acme", ats: "himalayas", url: "https://himalayas.app/companies/acme/jobs/x" });
  const { html, text } = renderEmail([direct, viaFeed], { date: NOW });
  assert.match(html, /Title matches/);
  assert.doesNotMatch(html, /Skills: Node.js/, "the raw skills reason is replaced by the clearer line");
  assert.match(html, /You have: Node.js, AWS · Also asks for: Kafka/);
  assert.match(html, /Apply on Razorpay →/);
  assert.match(html, /Apply via Himalayas →/, "a feed's job says it goes to the feed (their terms)");
  assert.match(text, /Also asks for: Kafka/);
});
