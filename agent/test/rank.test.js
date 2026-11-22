const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { loadProfile } = require("../lib/profile");
const { dedupeEvaluations, evaluateJob } = require("../lib/rank");
const { normalizeBoard, parseCsv } = require("../lib/boards");
const { nextCheckDelay } = require("../lib/crawl");

const NOW = Date.parse("2026-10-28T06:00:00Z");
const daysAgo = (days) => new Date(NOW - days * 86400000).toISOString();

// Tests run against the committed example profile, never a personal one.
function profile(overrides = {}) {
  const base = loadProfile(path.join(__dirname, "..", "profile.example.json"));
  return { ...base, ...overrides };
}

function row(overrides = {}) {
  return {
    id: "greenhouse:acme:1",
    board_id: "greenhouse:acme",
    ats: "greenhouse",
    company: "Acme",
    title: "Backend Engineer",
    location: "Bengaluru, India",
    locations_json: "[]",
    country_codes: "",
    workplace_type: null,
    remote_flag: null,
    url: "https://job-boards.greenhouse.io/acme/jobs/1",
    description: "Build APIs in JavaScript and SQL. 1-3 years of experience.",
    detail_ref: "1",
    posted_at: daysAgo(2),
    first_seen: daysAgo(1),
    last_seen: daysAgo(0),
    status: "open",
    exp_min: null,
    exp_max: null,
    llm_json: null,
    ...overrides,
  };
}

test("a fresh junior-friendly Bengaluru backend role passes with reasons", () => {
  const result = evaluateJob(row(), profile(), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.mode, "onsite");
  assert.ok(result.score >= 60, `score ${result.score}`);
  assert.ok(result.reasons.some((reason) => reason.includes("Title matches")));
});

test("each hard gate rejects with the stage that failed", () => {
  const cases = [
    [{ title: "Senior Backend Engineer" }, "seniority"],
    [{ title: "Account Executive" }, "role"],
    [{ description: "Requires 5+ years of experience." }, "experience"],
    [{ location: "Chennai, India" }, "location"],
    [{ location: "Remote - US", workplace_type: "remote" }, "location"],
    [{ posted_at: daysAgo(60) }, "freshness"],
    [{ title: "Backend Engineering Intern" }, "title"],
  ];
  for (const [overrides, stage] of cases) {
    const result = evaluateJob(row(overrides), profile(), NOW);
    assert.equal(result.ok, false, JSON.stringify(overrides));
    assert.equal(result.stage, stage, JSON.stringify(overrides));
  }
});

test("an older posting still listed on the employer's own board is shown, lower and with a note", () => {
  const fresh = evaluateJob(row({ posted_at: daysAgo(5), last_seen: daysAgo(0) }), profile(), NOW);
  const older = evaluateJob(row({ posted_at: daysAgo(30), last_seen: daysAgo(0) }), profile(), NOW);
  assert.equal(older.ok, true);
  assert.equal(older.freshness.stillOpen, true);
  assert.ok(older.cautions.some((note) => /Posted 30 days ago; still open/.test(note)));
  assert.ok(older.score < fresh.score, "fresh postings rank above it");
  // Not if the board stopped listing it, not past 45 days, not for a feed's copy.
  assert.equal(evaluateJob(row({ posted_at: daysAgo(30), last_seen: daysAgo(6) }), profile(), NOW).stage, "freshness");
  assert.equal(evaluateJob(row({ posted_at: daysAgo(50), last_seen: daysAgo(0) }), profile(), NOW).stage, "freshness");
  assert.equal(evaluateJob(row({ posted_at: daysAgo(30), last_seen: daysAgo(0), ats: "himalayas" }), profile(), NOW).stage, "freshness");
});

test("a sales title containing a target keyword is still rejected", () => {
  const result = evaluateJob(row({ title: "API Sales Manager" }), profile(), NOW);
  assert.equal(result.ok, false);
});

test("remote India-eligible roles pass and outrank equivalent onsite roles", () => {
  const remote = evaluateJob(row({ location: "Remote, India", workplace_type: "remote" }), profile(), NOW);
  const onsite = evaluateJob(row(), profile(), NOW);
  assert.equal(remote.ok, true);
  assert.ok(remote.score > onsite.score);
});

test("an AI verdict of not open to India overrides the regex pass", () => {
  const llm = JSON.stringify({ india_eligible: "no", min_years: null, fit: "ok", reason: "US payroll only" });
  const result = evaluateJob(row({ location: "Remote", workplace_type: "remote", llm_json: llm }), profile(), NOW);
  assert.equal(result.ok, false);
  assert.equal(result.stage, "ai");
});

test("an AI verdict cannot overrule an India office location or a stated year count", () => {
  const notIndia = JSON.stringify({ india_eligible: "no", min_years: 7, fit: "ok", reason: "guess" });
  const result = evaluateJob(row({ llm_json: notIndia }), profile(), NOW);
  assert.equal(result.ok, true);
});

test("stack mismatch in the title and missing core skills lower the score", () => {
  const match = evaluateJob(row({ title: "Backend Engineer (Node.js)", description: "Node.js and JavaScript APIs." }), profile(), NOW);
  const dotnet = evaluateJob(row({ title: "Backend Engineer (.NET)", description: "C# and .NET services." }), profile(), NOW);
  assert.equal(match.ok, true);
  assert.equal(dotnet.ok, true);
  assert.ok(match.score - dotnet.score >= 20, `${match.score} vs ${dotnet.score}`);
  assert.ok(dotnet.cautions.some((caution) => caution.includes(".net")));
});

test("language-gated titles and generic non-software engineer titles are filtered", () => {
  assert.equal(evaluateJob(row({ title: "Software Engineer (German Speaking)" }), profile(), NOW).stage, "language");
  assert.equal(evaluateJob(row({ title: "Engineer II" }), profile(), NOW).stage, "role");
  assert.equal(evaluateJob(row({ title: "Support Engineer" }), profile(), NOW).stage, "role");
});

test("company-history years in a description are not an experience requirement", () => {
  const result = evaluateJob(
    row({ description: "For over 20 years, Acme has helped teams. You have 1-3 years of JavaScript experience." }),
    profile(),
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.experience.min, 1);
});

test("undated jobs only count while they are newly seen", () => {
  assert.equal(evaluateJob(row({ posted_at: null, first_seen: daysAgo(1) }), profile(), NOW).ok, true);
  assert.equal(evaluateJob(row({ posted_at: null, first_seen: daysAgo(10) }), profile(), NOW).stage, "freshness");
});

test("cross-posted duplicates keep the best-scoring copy", () => {
  const a = evaluateJob(row(), profile(), NOW);
  const b = evaluateJob(row({ id: "x:2", posted_at: daysAgo(10) }), profile(), NOW);
  assert.equal(dedupeEvaluations([b, a]).length, 1);
  assert.equal(dedupeEvaluations([b, a])[0].job.id, a.job.id);
});

test("board normalization produces adapter-ready slugs", () => {
  assert.equal(normalizeBoard("workday", { url: "https://acme.wd5.myworkdayjobs.com/en-US/External" }).slug, "https://acme.wd5.myworkdayjobs.com/External");
  assert.equal(normalizeBoard("keka", { url: "https://acme.keka.com/careers" }).slug, "acme.keka.com");
  assert.equal(normalizeBoard("greenhouse", { slug: "acme" }).id, "greenhouse:acme");
  assert.equal(normalizeBoard("greenhouse", { slug: "bad slug" }), null);
  assert.deepEqual(parseCsv('name,slug\n"Acme, Inc",acme\n'), [{ name: "Acme, Inc", slug: "acme" }]);
});

test("feedback is stored per job with its details, validated, and clearable", async () => {
  const { openDb } = require("../lib/db");
  const { localStore, ensureOwnerSchema } = require("../lib/store");
  const { readFeedback, setFeedback, trackerRows } = require("../lib/feedback");
  const { hiddenByCompany } = require("../lib/rank");
  const store = localStore(openDb(":memory:"));
  await ensureOwnerSchema(store);
  const job = { company: "Acme", title: "Backend Engineer", url: "https://example.com/1", ats: "greenhouse", mode: "remote", location: "Remote" };
  await setFeedback(store, "me", "j1", "hidden", job);
  assert.deepEqual(await readFeedback(store, "me"), { j1: "hidden" });
  assert.equal((await trackerRows(store, "me"))[0].url, "https://example.com/1");
  // Changing an existing mark needs no lookup; a brand-new one without details can't be saved.
  await setFeedback(store, "me", "j1", "saved");
  assert.deepEqual(await readFeedback(store, "me"), { j1: "saved" });
  await assert.rejects(setFeedback(store, "me", "missing", "hidden"), /Unknown job/);
  await assert.rejects(setFeedback(store, "me", "j1", "delete-everything"), /Unknown feedback action/);
  await setFeedback(store, "me", "j1", "hidden");
  assert.equal(hiddenByCompany(await trackerRows(store, "me")).get(" acme "), 1);
  // Another person's marks are theirs alone, even on the same job.
  await setFeedback(store, "someone-else", "j1", "applied", job);
  assert.deepEqual(await readFeedback(store, "someone-else"), { j1: "applied" });
  assert.deepEqual(await readFeedback(store, "me"), { j1: "hidden" });
  await setFeedback(store, "me", "j1", "");
  assert.deepEqual(await readFeedback(store, "me"), {});
  assert.deepEqual(await readFeedback(store, "someone-else"), { j1: "applied" });
});

test("generic SWE roles are not penalized for naming no stack", () => {
  const generic = evaluateJob(row({ title: "Software Development Engineer", description: "Build large-scale distributed systems." }), profile(), NOW);
  assert.equal(generic.ok, true);
  assert.ok(!generic.cautions.some((caution) => caution.includes("core skills")));
  const backend = evaluateJob(row({ title: "Backend Engineer", description: "Build large-scale distributed systems." }), profile(), NOW);
  assert.ok(backend.cautions.some((caution) => caution.includes("core skills")));
});

test("an India job with no named city passes with a warning", () => {
  const result = evaluateJob(row({ location: "India, Multiple Locations", country_codes: "IN" }), profile(), NOW);
  assert.equal(result.ok, true);
  assert.ok(result.cautions.some((caution) => caution.includes("City not stated")));
});

test("hiding several jobs at a company lowers its other jobs", () => {
  const plain = evaluateJob(row(), profile(), NOW);
  // normalizeText pads with spaces, so the company key is " acme ".
  const learned = evaluateJob(row(), profile(), NOW, { hiddenByCompany: new Map([[" acme ", 3]]) });
  assert.ok(plain.score - learned.score >= 16, `${plain.score} vs ${learned.score}`);
  assert.ok(learned.cautions.some((caution) => caution.includes("You hid 3")));
});

test("Google careers page data is parsed into jobs", () => {
  const { parseGoogleResults } = require("../lib/firstparty");
  const row = ["123", "Software Engineer II", "x", [null, "<li>Build things</li>"], [null, "<li>2 years of experience in software development.</li>"],
    "p", null, "Google", "en", [["Bengaluru, Karnataka, India", [], "Bengaluru"]], [null, "About"], [2], [1793000000, 0]];
  const html = `<script>AF_initDataCallback({key: 'ds:1', hash: '2', data:${JSON.stringify([[row], null, 1])}, sideChannel: {}});</script>`;
  const { jobs, total } = parseGoogleResults(html);
  assert.equal(total, 1);
  assert.equal(jobs[0].title, "Software Engineer II");
  assert.deepEqual(jobs[0].countryCodes, ["IN"]);
  assert.match(jobs[0].url, /jobs\/results\/123-software-engineer-ii$/);
  assert.match(jobs[0].description, /2 years of experience/);
});

test("company name guesses cover common board spellings", () => {
  const { slugCandidates } = require("../lib/finder");
  const slugs = slugCandidates("Urban Company");
  for (const expected of ["urbancompany", "urban-company", "urban", "urbancompanyindia"]) assert.ok(slugs.includes(expected), expected);
});

test("productive boards are rechecked sooner than empty or dead ones", () => {
  const india = nextCheckDelay({ ok: true, indiaJobs: 3, relevantJobs: 3, totalJobs: 10 });
  const empty = nextCheckDelay({ ok: true, indiaJobs: 0, relevantJobs: 0, totalJobs: 0 });
  const dead = nextCheckDelay({ ok: false, status: 404, failCount: 1 });
  assert.ok(india < empty && empty < dead);
});

test("test, mobile and specialist-platform titles are rejected even when the title says software engineer", () => {
  const cases = {
    "Software Development Engineer in Test": "role",
    "Software engineer test": "role",
    "Software Engineer 2 Android": "role",
    "Software Engineer_iOS": "role",
    "Guidewire Integration Developer": "platform",
    "Business Central Developer (Remote)": "platform",
    "NICE CXOne Developer": "platform",
    "Developer MDM (Master Data Management)": "platform",
    "Software Design Engineer - LabVIEW": "platform",
    "Playable Ads Developer": "platform",
  };
  for (const [title, stage] of Object.entries(cases)) {
    const result = evaluateJob(row({ title }), profile(), NOW);
    assert.equal(result.ok, false, title);
    assert.equal(result.stage, stage, `${title}: ${result.why}`);
  }
  assert.equal(evaluateJob(row({ title: "Software Development Engineer 1" }), profile(), NOW).ok, true);
});

test("the same posting under two company names is shown once", () => {
  const description = "We are hiring a backend engineer to build APIs in JavaScript and SQL. ".repeat(6);
  const a = evaluateJob(row({ id: "oracle:a:1", company: "Oracle", description }), profile(), NOW);
  const b = evaluateJob(row({ id: "oracle:b:1", company: "Eeho", description }), profile(), NOW);
  const other = evaluateJob(row({ id: "x:1", company: "Other Co", description: "A different job. ".repeat(20) }), profile(), NOW);
  assert.equal(dedupeEvaluations([a, b, other]).length, 2);
});

test("apply-link liveness only closes on clear signals", () => {
  const { liveStatusFromPage } = require("../lib/crawl");
  assert.equal(liveStatusFromPage(404), "closed");
  assert.equal(liveStatusFromPage(410), "closed");
  assert.equal(liveStatusFromPage(403), "unknown");
  assert.equal(liveStatusFromPage(200, "<h1>Sorry, this position is no longer accepting applications</h1>"), "closed");
  assert.equal(liveStatusFromPage(200, "<h1>Backend Engineer</h1><p>Apply now. Remote position.</p>"), "live");
});

test("strict: gigs, contracts, non-engineering roles and postings with none of your skills are not matches", () => {
  const p = profile();
  const verdict = (overrides, prof = p) => {
    const item = evaluateJob(row(overrides), prof, NOW);
    return item.ok ? "ok" : `${item.stage}: ${item.why}`;
  };
  // Real titles from a November 2026 list.
  assert.match(verdict({ title: "C Software Developer - Fully Remote | Upto $130/task Task base" }), /^strict: Gig/);
  assert.match(verdict({ title: "Software Engineer – AI Evaluation Expert (Contractual)" }), /^strict: Contract/);
  assert.match(verdict({ title: "Developer Research Coordinator" }), /^strict: Not a software engineering role|^role/);
  assert.match(verdict({ title: "Fractional Ruby Developer - India - Remote" }), /^strict: Contract|^strict|^role|^platform/);
  // "Smart contract" is a technology, not a contract role.
  assert.doesNotMatch(verdict({ title: "Backend Engineer (Smart Contract tooling)" }), /Contract, freelance/);
  // A backend posting we could read that names none of your skills.
  const unrelated = "We build trading systems in Haskell and OCaml on bare metal. ".repeat(12);
  assert.equal(verdict({ title: "Backend Engineer", description: unrelated }), "strict: None of your skills in the posting");
  // A general "Software Engineer" posting is language-neutral on purpose: kept.
  assert.equal(verdict({ title: "Software Engineer", description: unrelated }), "ok");
  // Strict off (a profile can opt out), and contracts allowed by choice.
  assert.equal(verdict({ title: "Backend Engineer", description: unrelated }, { ...p, strict: false }), "ok");
  assert.equal(verdict({ title: "Backend Engineer (Contract)" }, { ...p, allowContract: true }), "ok");
});
