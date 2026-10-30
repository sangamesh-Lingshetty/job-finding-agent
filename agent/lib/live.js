"use strict";

// Is a posting still open? Re-opens apply pages before jobs are shown. Has no
// database dependency of its own, so the hosted site can use it too.

const { htmlToText, pool, request, withDeadline } = require("./util");

const HOUR = 3600000;

// Before a job is shown, re-open its apply page (at most once a day). A board
// feed can lag behind the real posting, so this catches jobs closed since the
// last crawl. Only clear signals close a job: 404/410, or explicit closed text.
const CLOSED_PAGE_TEXT =
  /\b(no longer (?:accepting (?:applications|candidates)|available|open)|(?:job|position|posting|vacancy|requisition) (?:is |has been )?(?:closed|expired|filled|no longer (?:available|active))|this job (?:has )?expired|job not found|couldn['’]t find (?:that|this) job)\b/i;
const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
};

function liveStatusFromPage(status, html = "") {
  if (status === 404 || status === 410) return "closed";
  if (status >= 400) return "unknown";
  const text = htmlToText(html, 60000);
  return CLOSED_PAGE_TEXT.test(text) ? "closed" : "live";
}

// db may be null (the hosted site): then results only update the rows passed in.
async function checkLiveness(db, rows, { concurrency = 8, maxAgeHours = 24, log = console.log } = {}) {
  const cutoff = new Date(Date.now() - maxAgeHours * HOUR).toISOString();
  const due = rows.filter((row) => !row.live_checked_at || row.live_checked_at < cutoff);
  const noop = { run() {} };
  const save = db ? db.prepare("UPDATE jobs SET live_status = ?, live_checked_at = ? WHERE id = ?") : noop;
  const close = db ? db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?") : noop;
  const counts = { live: 0, closed: 0, unknown: 0 };
  await pool(due, concurrency, async (row) => {
    let status = "unknown";
    try {
      const html = await withDeadline(
        request(row.url, { headers: BROWSER_HEADERS, as: "text", timeoutMs: 20000 }),
        30000,
        `${row.id} liveness`,
      );
      status = liveStatusFromPage(200, html);
    } catch (error) {
      status = error.status ? liveStatusFromPage(error.status) : "unknown";
    }
    const checkedAt = new Date().toISOString();
    save.run(status, checkedAt, row.id);
    if (status === "closed") close.run(row.id);
    row.live_status = status;
    row.live_checked_at = checkedAt;
    counts[status] += 1;
  });
  if (due.length) log(`Checked ${due.length} apply links: ${counts.live} live, ${counts.closed} closed, ${counts.unknown} unreachable (kept)`);
  return counts;
}

module.exports = { checkLiveness, liveStatusFromPage };
