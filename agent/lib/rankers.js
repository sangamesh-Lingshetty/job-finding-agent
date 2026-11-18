"use strict";

// Two ways to order the same matches, so they can be compared on real labels
// (lib/rankEval.js):
//
//   rules    the production score (lib/rank.js): title, skills, experience fit,
//            India eligibility, freshness, as hand-weighted points
//   hybrid   rules blended with BM25, a standard text-relevance score of the
//            posting against your skills and target roles. It rewards postings
//            that talk about your stack a lot, which the rules only count once.
//
// Both rank the jobs that already passed the hard gates; only the order differs.

const { skillTerms } = require("./classify");
const { normalizeText } = require("./location");

const K1 = 1.2;
const B = 0.75;
const HYBRID_TEXT_WEIGHT = 0.4;
// Words of the target roles (lib/match.js families) worth looking for in a posting.
const FAMILY_WORDS = {
  backend: ["backend", "back end", "api", "microservices", "distributed systems"],
  fullstack: ["full stack", "fullstack", "frontend", "backend"],
  frontend: ["frontend", "front end", "ui", "web"],
  software: ["software engineer", "software development"],
  mobile: ["mobile", "android", "ios"],
  devops: ["devops", "infrastructure", "kubernetes", "ci cd"],
  data_eng: ["data pipelines", "etl", "data engineering"],
  data_science: ["machine learning", "models", "ml"],
};

// The query: your skills (core ones count double) and words of your target roles.
function queryTerms(profile) {
  const terms = new Map();
  const add = (phrase, weight) => {
    const term = normalizeText(phrase).trim();
    if (term && term.length > 1) terms.set(term, Math.max(terms.get(term) || 0, weight));
  };
  for (const skill of profile.skills.primary) for (const term of skillTerms(skill)) add(term, 2);
  for (const skill of profile.skills.secondary) for (const term of skillTerms(skill)) add(term, 1);
  for (const keyword of profile.roles.titleKeywords || []) add(keyword, 1.5);
  for (const family of profile.roles.families) for (const word of FAMILY_WORDS[family] || []) add(word, 1);
  return [...terms.entries()].map(([term, weight]) => ({ term, weight }));
}

const occurrences = (text, term) => {
  let count = 0;
  for (let at = text.indexOf(` ${term} `); at !== -1; at = text.indexOf(` ${term} `, at + term.length + 1)) count += 1;
  return count;
};

// BM25 over the candidate set. The title is counted three times: a stack named in
// the title matters more than one listed in "nice to have".
function bm25Scores(items, terms) {
  const docs = items.map((item) => {
    const text = normalizeText(`${item.job.title} ${item.job.title} ${item.job.title} ${item.job.description || ""}`);
    return { text, length: text.split(" ").length };
  });
  const N = docs.length || 1;
  const avg = docs.reduce((sum, doc) => sum + doc.length, 0) / N || 1;
  const idf = new Map(terms.map(({ term }) => {
    const df = docs.filter((doc) => doc.text.includes(` ${term} `)).length;
    return [term, Math.log(1 + (N - df + 0.5) / (df + 0.5))];
  }));
  return docs.map((doc) =>
    terms.reduce((sum, { term, weight }) => {
      const tf = occurrences(doc.text, term);
      if (!tf) return sum;
      return sum + weight * idf.get(term) * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.length) / avg)));
    }, 0),
  );
}

// items: evaluations that passed the gates. Returns each ranker's ordering (job ids).
function rankings(items, profile) {
  const byRules = [...items].sort((a, b) => b.score - a.score || (a.freshness.ageDays ?? 99) - (b.freshness.ageDays ?? 99));
  const text = bm25Scores(items, queryTerms(profile));
  const max = Math.max(...text, 0) || 1;
  const blended = items.map((item, index) => ({ item, score: (1 - HYBRID_TEXT_WEIGHT) * item.score + HYBRID_TEXT_WEIGHT * ((text[index] / max) * 100) }));
  const byHybrid = blended.sort((a, b) => b.score - a.score || (a.item.freshness.ageDays ?? 99) - (b.item.freshness.ageDays ?? 99)).map((entry) => entry.item);
  return { rules: byRules.map((item) => item.job.id), hybrid: byHybrid.map((item) => item.job.id) };
}

module.exports = { HYBRID_TEXT_WEIGHT, bm25Scores, queryTerms, rankings };
