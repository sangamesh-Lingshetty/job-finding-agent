# ADR 0003: Measuring ranking quality with pooled human labels

Status: accepted

## Context

The ranker (`agent/lib/rank.js`) orders matches with hand-weighted points: title fit, skills mentioned,
experience fit, India eligibility, freshness. Whether that order is *good* was never measured; "the top 10
looks right" was the only check. Any change to the ranker (a new signal, a text-relevance score, embeddings)
needs a number that says whether it helped.

There is no labelled dataset of "this job fits this person". Synthetic labels (rules or a language model
deciding relevance) would measure agreement with the labeller, not usefulness to a person, so they are not used.

## Decision

1. **Labels come from people.** A label is a person's own judgement of a job in their matches: "Fits" (1) or
   "Not for me" (0) from the Rate page (`#/rate`), or implied by what they did: Applied or Saved = 1,
   Hidden = 0. An explicit rating overrides an implied label. Stored per user in `relevance_labels`
   (deleted with the account).
2. **Pooling** (the TREC method). The jobs offered for rating are the union of each ranker's top 20,
   unjudged ones only, in a stable shuffled order (hash of user + day + job), so the person can't tell
   which ranker proposed a job and both rankers' top 10 end up judged.
3. **Metric: precision@10 on judged jobs** ("condensed" lists): of each ranker's 10 best-ranked judged jobs,
   the share that fit. The report states how many labels it rests on and whether both top-10 lists are
   fully judged; until they are, it says "not conclusive" instead of printing a winner.
4. **Rankers compared.** `rules` (production) and `hybrid`: 60% rules score + 40% BM25 text relevance of the
   posting to the person's skills (core skills weighted 2, others 1) and target-role words, title counted three
   times. Both rank the same jobs that passed the hard gates; only the order differs.
   (`agent/lib/rankers.js`, `agent/lib/rankEval.js`, `node agent/run.js eval-ranking --user=<id>`.)

## Alternatives considered

- **Language-model judge.** Cheap labels at scale, but they measure the judge. Kept out of the metric.
- **Click-through.** Needs traffic this product doesn't have yet, and clicks reward catchy titles.
- **Embeddings in the hybrid now.** A local sentence-embedding model adds a ~25 MB model download to every
  daily run and a native dependency. Decided against until BM25's result on real labels shows whether text
  relevance helps at all; if it does, embeddings are the next candidate behind the same harness.

## Consequences

- The result is honest but slow to arrive: it needs roughly 30 ratings from a person before both top-10
  lists are judged. With one active user, it is a measurement for that user, not for "people in general".
- Whichever ranker wins on enough labels becomes the production order; the harness stays for the next change.

## Measured

Not yet: awaiting labels. Run `node agent/run.js eval-ranking --user=<id> --out=docs/measurements/ranking.md`
after rating; the file records the date, label count and precision@10 of both rankers.
