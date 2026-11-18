"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { openDb } = require("../lib/db");
const { ensureOwnerSchema, localStore, deleteUserData } = require("../lib/store");
const { setFeedback } = require("../lib/feedback");
const { buildProfile } = require("../lib/match");
const { bm25Scores, queryTerms, rankings } = require("../lib/rankers");
const rankEval = require("../lib/rankEval");

const profile = buildProfile({ families: ["backend"], years: 2, skillsPrimary: ["Node.js", "PostgreSQL"], skillsSecondary: ["Redis"], modes: { remote: true } });
const item = (id, score, title, description) => ({ job: { id, title, description, company: "Co" }, score, freshness: { ageDays: 1 } });

test("BM25: postings that talk about your stack score higher; common words count less", () => {
  const items = [
    item("a", 70, "Backend Engineer", "Node.js services on PostgreSQL. Node.js and Redis daily. node js everywhere."),
    item("b", 70, "Backend Engineer", "Java and Spring. Some PostgreSQL."),
    item("c", 70, "Office Manager", "Run the office."),
  ];
  const scores = bm25Scores(items, queryTerms(profile));
  assert.ok(scores[0] > scores[1] && scores[1] > scores[2], JSON.stringify(scores));
  assert.equal(scores[2], 0);
  const terms = queryTerms(profile).map((term) => term.term);
  assert.ok(terms.includes("node js") && terms.includes("postgresql") && terms.includes("backend"));
  assert.equal(queryTerms(profile).find((term) => term.term === "redis").weight, 1, "secondary skills weigh less");
});

test("rankers: same jobs, different order; hybrid lifts the stack-heavy posting", () => {
  const items = [
    item("rules-top", 80, "Software Engineer", "General engineering role."),
    item("stack-heavy", 76, "Backend Engineer", "Node.js, PostgreSQL, Redis. Node.js APIs on PostgreSQL with Redis caching. Backend backend backend."),
  ];
  const order = rankings(items, profile);
  assert.deepEqual(order.rules, ["rules-top", "stack-heavy"]);
  assert.deepEqual(order.hybrid, ["stack-heavy", "rules-top"]);
  assert.deepEqual([...order.rules].sort(), [...order.hybrid].sort(), "only the order differs");
});

test("labels: ratings and marks combine, a rating wins; deleting the account removes them", async () => {
  const store = localStore(openDb(":memory:"));
  await ensureOwnerSchema(store);
  await setFeedback(store, "u1", "applied-job", "applied", { company: "Co", title: "Engineer", url: "https://x" });
  await setFeedback(store, "u1", "hidden-job", "hidden", { company: "Co", title: "Engineer", url: "https://x" });
  await setFeedback(store, "u1", "both", "saved", { company: "Co", title: "Engineer", url: "https://x" });
  await rankEval.saveLabel(store, "u1", "both", 0);
  await rankEval.saveLabel(store, "u1", "rated", 1);
  await rankEval.saveLabel(store, "u2", "rated", 0);
  const labels = await rankEval.labelsFor(store, "u1");
  assert.deepEqual(Object.fromEntries([...labels].map(([id, value]) => [id, [value.label, value.source]])), {
    "applied-job": [1, "applied"],
    "hidden-job": [0, "hidden"],
    both: [0, "rated"],
    rated: [1, "rated"],
  });
  await rankEval.saveLabel(store, "u1", "rated", null);
  assert.equal((await rankEval.labelsFor(store, "u1")).has("rated"), false, "a rating can be withdrawn");
  await deleteUserData(store, "u1");
  assert.equal((await store.all("SELECT * FROM relevance_labels WHERE user_key = 'u1'")).length, 0);
  assert.equal((await store.all("SELECT * FROM relevance_labels WHERE user_key = 'u2'")).length, 1);
});

test("rating pool: both rankers' top 20, unjudged only, shuffled the same way all day", () => {
  const items = Array.from({ length: 40 }, (_, i) => item(`j${i}`, 100 - i, "Backend Engineer", i % 2 ? "Node.js PostgreSQL Redis" : "Java"));
  const labels = new Map([["j0", { label: 1, source: "rated" }]]);
  const pool = rankEval.ratingPool(items, profile, labels, { user: "u1", day: "2026-11-18", size: 50 });
  const order = rankings(items, profile);
  const expected = new Set([...order.rules.slice(0, 20), ...order.hybrid.slice(0, 20)]);
  assert.equal(pool.pooled, expected.size);
  assert.equal(pool.judged, 1);
  assert.equal(pool.items.length, expected.size - 1);
  assert.ok(pool.items.every((entry) => expected.has(entry.job.id) && entry.job.id !== "j0"));
  const again = rankEval.ratingPool(items, profile, labels, { user: "u1", day: "2026-11-18", size: 50 });
  assert.deepEqual(again.items.map((entry) => entry.job.id), pool.items.map((entry) => entry.job.id), "stable within a day");
  assert.notDeepEqual(pool.items.map((entry) => entry.job.id), order.rules.filter((id) => id !== "j0").slice(0, pool.items.length), "not in either ranker's order");
});

test("precision@10 on judged jobs, and it says when the result isn't conclusive", () => {
  // 12 jobs; rules order j0..j11. Hybrid prefers the odd ones (stack words).
  const items = Array.from({ length: 12 }, (_, i) => item(`j${i}`, 100 - i, "Backend Engineer", i % 2 ? "Node.js PostgreSQL Redis Node.js PostgreSQL" : "Java"));
  // The person likes the odd ones.
  const labels = new Map(items.map((entry, i) => [entry.job.id, { label: i % 2, source: "rated" }]));
  const result = rankEval.evaluate(items, profile, labels);
  assert.equal(result.labels, 12);
  assert.equal(result.rankers.rules.precision, 0.5, "rules: alternating, 5 of the top 10");
  assert.equal(result.rankers.hybrid.precision, 0.6, "hybrid: all 6 liked ones in its top 10");
  assert.equal(result.conclusive, true);
  const few = rankEval.evaluate(items, profile, new Map([["j1", { label: 1, source: "rated" }]]));
  assert.equal(few.conclusive, false);
  assert.match(rankEval.renderEval(few, { at: "now", profileNote: "" }), /Not conclusive yet/);
});
