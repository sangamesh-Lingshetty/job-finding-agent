"use strict";

// Is the ranking any good? Measured, not assumed:
//
//   labels   a person's own judgement of a job: "fits" (1) or "not for me" (0).
//            Rated on the Rate page, or implied by what they did: Applied or
//            Saved = 1, Hidden = 0. A rating beats an implied label.
//   pooling  the jobs to rate are the top 20 of each ranker, merged and shuffled
//            (the TREC method), so whichever ranker is better, its top 10 gets
//            judged, and the person can't tell which list a job came from.
//   metric   precision@10 on the judged jobs: of each ranker's 10 best-ranked
//            judged jobs, how many fit. Reported with how many labels it rests on.

const crypto = require("node:crypto");
const { readFeedback } = require("./feedback");
const { rankings } = require("./rankers");

const POOL_DEPTH = 20;
const now = () => new Date().toISOString();

async function saveLabel(store, user, jobId, label) {
  if (!jobId) throw Object.assign(new Error("Missing job"), { status: 400 });
  if (label === null) return store.run("DELETE FROM relevance_labels WHERE user_key = ? AND job_id = ?", [user, String(jobId)]);
  return store.run(
    `INSERT INTO relevance_labels (user_key, job_id, label, at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_key, job_id) DO UPDATE SET label = excluded.label, at = excluded.at`,
    [user, String(jobId), label ? 1 : 0, now()],
  );
}

// jobId -> { label: 0 | 1, source: "rated" | "applied" | "saved" | "hidden" }
async function labelsFor(store, user) {
  const labels = new Map();
  for (const [jobId, action] of Object.entries(await readFeedback(store, user))) {
    if (action === "applied" || action === "saved") labels.set(jobId, { label: 1, source: action });
    if (action === "hidden") labels.set(jobId, { label: 0, source: action });
  }
  for (const row of await store.all("SELECT job_id, label FROM relevance_labels WHERE user_key = ?", [user])) {
    labels.set(row.job_id, { label: Number(row.label), source: "rated" });
  }
  return labels;
}

// A stable shuffle: the same person sees the same order today, and it says
// nothing about which ranker put a job there.
function shuffle(ids, seed) {
  const key = (id) => crypto.createHash("sha1").update(`${seed}:${id}`).digest("hex");
  return [...ids].sort((a, b) => key(a).localeCompare(key(b)));
}

// The jobs still to rate: both rankers' top POOL_DEPTH, minus what's judged.
function ratingPool(items, profile, labels, { user = "", day = now().slice(0, 10), size = 30 } = {}) {
  const order = rankings(items, profile);
  const pooled = [...new Set([...order.rules.slice(0, POOL_DEPTH), ...order.hybrid.slice(0, POOL_DEPTH)])];
  const todo = pooled.filter((id) => !labels.has(id));
  const byId = new Map(items.map((item) => [item.job.id, item]));
  return {
    items: shuffle(todo, `${user}:${day}`).slice(0, size).map((id) => byId.get(id)),
    pooled: pooled.length,
    judged: pooled.length - todo.length,
  };
}

// Precision@k for each ranker, on judged jobs only ("condensed" lists).
function evaluate(items, profile, labels, { k = 10 } = {}) {
  const order = rankings(items, profile);
  const result = {};
  for (const [name, ids] of Object.entries(order)) {
    const judged = ids.filter((id) => labels.has(id));
    const top = judged.slice(0, k);
    const relevant = top.filter((id) => labels.get(id).label === 1).length;
    result[name] = { judgedInList: judged.length, top: top.length, relevant, precision: top.length ? relevant / top.length : null };
  }
  const usable = items.filter((item) => labels.has(item.job.id));
  return {
    k,
    labels: usable.length,
    relevantLabels: usable.filter((item) => labels.get(item.job.id).label === 1).length,
    bySource: usable.reduce((counts, item) => ({ ...counts, [labels.get(item.job.id).source]: (counts[labels.get(item.job.id).source] || 0) + 1 }), {}),
    rankers: result,
    // Enough to compare? Both top-k lists fully judged.
    conclusive: Object.values(result).every((entry) => entry.top >= k),
  };
}

function renderEval(evaluation, { at, profileNote }) {
  const pct = (value) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
  const lines = [
    "# Ranking evaluation: rules vs hybrid (rules + BM25)",
    "",
    `Measured ${at}. ${profileNote}`,
    "",
    `Labels: ${evaluation.labels} judged jobs among the current matches (${evaluation.relevantLabels} "fits"); ${Object.entries(evaluation.bySource).map(([source, n]) => `${source} ${n}`).join(", ") || "none yet"}.`,
    "",
    `| Ranker | Judged jobs in its list | Top ${evaluation.k} judged | Fit | Precision@${evaluation.k} |`,
    "|---|---:|---:|---:|---:|",
    ...Object.entries(evaluation.rankers).map(([name, entry]) => `| ${name} | ${entry.judgedInList} | ${entry.top} | ${entry.relevant} | ${pct(entry.precision)} |`),
    "",
    evaluation.conclusive
      ? "Both top-10 lists are fully judged, so the comparison is fair."
      : `Not conclusive yet: rate the jobs on the Rate page until both rankers' top ${evaluation.k} are judged.`,
  ];
  return `${lines.join("\n")}\n`;
}

module.exports = { POOL_DEPTH, evaluate, labelsFor, ratingPool, renderEval, saveLabel };
