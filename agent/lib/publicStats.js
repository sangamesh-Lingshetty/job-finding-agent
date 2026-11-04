"use strict";

// Anonymous totals for the public Numbers page: how big the search is and what
// the product has done. Counts only, never a name, email, company or job a
// person applied to. Built into the site (public/stats.json) by export-site.

async function publicStats(db, store = null, { now = Date.now() } = {}) {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const day = new Date(now - 86400000).toISOString();
  const week = new Date(now - 7 * 86400000).toISOString();
  const stats = {
    generatedAt: new Date(now).toISOString(),
    search: {
      boards: one("SELECT COUNT(*) AS n FROM boards").n,
      boardsReachable: one("SELECT COUNT(*) AS n FROM boards WHERE last_ok_at IS NOT NULL").n,
      openJobs: one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'open'").n,
      newToday: one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'open' AND first_seen >= ?", day).n,
      newThisWeek: one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'open' AND first_seen >= ?", week).n,
      lastCrawlAt: one("SELECT MAX(last_checked_at) AS t FROM boards").t,
      sources: one("SELECT COUNT(DISTINCT ats) AS n FROM boards").n,
    },
    product: null,
  };
  if (store) {
    const n = async (sql, args = []) => Number((await store.get(sql, args))?.n || 0);
    const applied = await n("SELECT COUNT(*) AS n FROM applications WHERE status = 'applied'");
    const outcomes = async (outcome) => n("SELECT COUNT(*) AS n FROM applications WHERE status = 'applied' AND outcome = ?", [outcome]);
    const [interviews, offers] = [await outcomes("interview"), await outcomes("offer")];
    stats.product = {
      accounts: await n("SELECT COUNT(DISTINCT user_key) AS n FROM user_settings WHERE key = 'applyProfile'"),
      applications: applied,
      sentByTheAgent: await n("SELECT COUNT(DISTINCT application_id) AS n FROM application_events WHERE type = 'auto_submitted'"),
      interviews,
      offers,
      // Of applications that have an answer yet, how many were a yes.
      answered: await n("SELECT COUNT(*) AS n FROM applications WHERE status = 'applied' AND outcome IN ('interview', 'offer', 'rejected')"),
    };
  }
  return stats;
}

module.exports = { publicStats };
