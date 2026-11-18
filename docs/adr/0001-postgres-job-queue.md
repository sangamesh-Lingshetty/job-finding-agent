# ADR 0001: A Postgres-backed queue for auto-apply

Status: accepted

## Context

Auto-apply used to loop over a person's waiting applications inside one workflow run. That has four
problems once more than one person (or more than one runner) is involved:

1. Two runs (a manual "Apply now" and the morning run) can reach the same application and fill the same
   form twice. GitHub's `concurrency:` group prevents that today, but only by serializing *everything*,
   which will not scale past one runner.
2. A site hiccup (a timeout, a page that didn't load) was shown to the person as a failure straight away,
   and retrying meant waiting for the next day.
3. If a worker died mid-form, nothing knew; the application sat in limbo.
4. Nothing limited how hard we hit one site, or let a person stop their own automation instantly.

## Decision

Add a table, `apply_jobs`, and treat each application attempt as a job in it (`agent/lib/queue.js`).

- **Idempotency.** `enqueue` returns the existing job while one is pending or running. Keys are
  `apply:<application>:g<generation>` and are `UNIQUE`, so two enqueuers racing for the same application
  cannot both insert. A finished job can be queued again (e.g. after the person answers a question).
- **Claiming.** On Postgres, `claim` is `SELECT ... FOR UPDATE SKIP LOCKED` in a transaction: concurrent
  workers never receive the same row and never block each other.
- **Leases + fencing.** A claim sets `locked_until` (10 minutes). A worker that dies loses the job when the
  lease expires. `complete` and `fail` only act if the caller still holds the lease (`locked_by`), so a slow
  worker whose job was re-claimed cannot overwrite the newer result.
- **Retries.** Only transient failures (timeouts, a page that won't load, no form found) are retried:
  exponential backoff with equal jitter, 1 min doubling to a 1 hour cap, 3 attempts. Outcomes where a
  retry could be harmful, above all `submit_unconfirmed`, are final: **never retried automatically.**
- **Dead-letter queue.** After the last attempt a job is `dead`, the person sees the failure, and only they
  can put it back (`requeueDead`). A job whose worker keeps dying (lease expires with every attempt used)
  is dead-lettered too, so a poison job can't loop forever.
- **Kill switch.** `applyPaused` in the person's settings removes their jobs from every claim, including the
  morning run; one switch, effective on the next claim.
- **Per-host concurrency.** At most N jobs run on one site host at once (default 2, 1 for Workday). To make
  this exact under concurrency without deadlocks, each claim takes `pg_try_advisory_xact_lock(hashtext(host))`
  and a worker that can't get the lock *skips* that candidate instead of waiting.

## Alternatives considered

- **Redis / SQS / a managed queue.** Another service to run, pay for and keep consistent with the database.
  The data we need to lock (applications) is already in Postgres, and a job and its application are updated
  in the same transaction when a person requeues, which a separate queue can't give.
- **Leave it to GitHub's `concurrency:` group.** Correct today, but it serializes all work and gives no
  retries, leases, per-host limits or dead letters.
- **pg-boss / graphile-worker.** Good libraries, but they bring their own schema and a long-running worker
  process. Our workers are short-lived CI jobs, and we need the host and kill-switch rules in the claim itself.

## Consequences

- Several workers (for example a GitHub Actions matrix) can drain the same queue safely. Today one worker runs.
- SQLite/libSQL (the laptop and tests) use the same code without row locks; there, transactions already run
  one at a time. That path is for a single machine only.
- A retry waits for the next run (daily, or the person pressing Apply now) rather than a long-lived worker
  sleeping; this keeps CI minutes down at the cost of slower retries.
- `at-least-once` delivery of a job, `at-most-once` submission of an application: the lease can hand the same
  job to a second worker after a crash, but a form that was submitted without confirmation is flagged
  `submit_unconfirmed` and never retried.

## Measured

From `agent/test/queue.test.js` run against a throwaway schema in the real Supabase Postgres (Tokyo), from a
Windows laptop in India, on 2026-11-05. Each worker was its own database connection.

| Test | Result |
|---|---|
| 8 workers draining 120 pending jobs across 6 users and 12 hosts | all 120 claimed, **0 duplicates** |
| 8 workers x 6 attempts racing for one host whose limit is 3 (nobody finishing) | **exactly 3 running**, never more |
| Same 8 behaviour tests as the local backends (idempotency, lease expiry + fencing, backoff, dead letter, kill switch, host cap, cleanup) | pass on Postgres, libSQL and local SQLite |

Throughput in that run was 1.4 claims per second in total (84 s for 120 claims). **That is not a capacity
figure.** Every claim is a transaction of about ten round trips, and each round trip here crossed the network to
another country; the run measures latency, not the queue. What the tests establish is correctness under
contention. A throughput benchmark belongs next to the database (a CI runner in the same region) and has not been done.

Apply itself is dominated by the browser (about a minute per form), so the queue is not the bottleneck at the
scale this project targets.
