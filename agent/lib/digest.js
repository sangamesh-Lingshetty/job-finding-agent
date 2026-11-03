"use strict";

// Today's ranked list for you, kept in the owner store so the live site (which
// can't run the ranker) shows exactly what your laptop shows. Written by every
// rank; agent/out/digest.json stays as the laptop's own copy.

async function saveDigest(store, userKey, digest) {
  await store.run(
    `INSERT INTO owner_digest (user_key, generated_at, json) VALUES (?, ?, ?)
     ON CONFLICT(user_key) DO UPDATE SET generated_at = excluded.generated_at, json = excluded.json`,
    [userKey, digest.generatedAt, JSON.stringify(digest)],
  );
}

async function loadDigest(store, userKey) {
  const row = await store.get("SELECT json FROM owner_digest WHERE user_key = ?", [userKey]);
  if (!row) return null;
  try {
    return JSON.parse(row.json);
  } catch (_) {
    return null;
  }
}

// The job details a Jobs-page mark needs, from today's list.
function cardJob(digest, jobId) {
  const card = (digest?.jobs || []).find((item) => item.id === jobId);
  return card ? { company: card.company, title: card.title, url: card.url, ats: card.ats, mode: card.mode, location: card.location } : null;
}

module.exports = { cardJob, loadDigest, saveDigest };
