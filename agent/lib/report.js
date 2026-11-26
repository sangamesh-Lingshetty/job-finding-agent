"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { ageDays, request } = require("./util");

const OUT_DIR = path.join(__dirname, "..", "out");

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeUrl(value = "") {
  return /^https?:\/\//i.test(String(value)) ? String(value) : "#";
}

function ageLabel(days) {
  if (days === null || days === undefined) return "date unknown";
  if (days < 1) return "today";
  if (days < 2) return "1 day ago";
  return `${Math.floor(days)} days ago`;
}

// "Remote in India" for a role based in India, "Open to India" for a posting that states it, "Likely open to India" for worldwide
// or unrestricted remote roles. Empty when it isn't a remote job or can't tell.
function eligibilityLabel(card) {
  if (card.mode !== "remote") return "";
  if (card.eligibility === "yes" && card.remoteScope === "india") return "Remote in India";
  return card.eligibility === "yes" ? "Open to India" : card.eligibility === "likely" ? "Likely open to India" : "";
}

function toCard(item, now) {
  const firstSeenDays = ageDays(item.job.first_seen, now);
  return {
    id: item.job.id,
    title: item.job.title,
    company: item.job.company,
    location: [item.job.location, ...(item.location.cities || [])].filter(Boolean)[0] || "",
    mode: item.mode,
    score: item.score,
    age: ageLabel(item.freshness.ageDays),
    ageDays: item.freshness.ageDays,
    ageBasis: item.freshness.basis,
    cities: item.location.cities || [],
    live: item.job.live_status === "live",
    liveCheckedAt: item.job.live_checked_at || null,
    isNew: firstSeenDays !== null && firstSeenDays <= 1 && !item.job.reposted_from,
    // First listed earlier on the same board (see lib/crawl.js): not really new.
    reposted: item.job.reposted_from || null,
    firstSeen: item.job.first_seen || null,
    // Can someone in India take this remote job? yes / likely / unknown, and why.
    eligibility: item.location.indiaEligible || "",
    remoteScope: item.location.remoteScope || "",
    eligibilityNote: item.location.reason || "",
    // Skills the posting names that your resume has / doesn't mention.
    skillsHave: item.skillGap?.have || [],
    skillsMissing: item.skillGap?.missing || [],
    // Remote-job feeds that also listed this job (it is shown once).
    alsoOn: item.alsoOn || [],
    url: safeUrl(item.job.url),
    reasons: item.reasons,
    cautions: item.cautions,
    ats: item.job.ats,
    experience: item.experience.min !== null ? `${item.experience.min}${item.experience.max !== null ? `-${item.experience.max}` : "+"} yrs` : "",
    ai: item.job.llm ? item.job.llm.fit : "",
  };
}

const { FEED_LABELS } = require("./feeds");

const WEB_DIR = path.join(__dirname, "..", "web");

const ATS_LABELS = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  workable: "Workable",
  recruitee: "Recruitee",
  workday: "Workday",
  oracle: "Oracle Cloud",
  keka: "Keka",
  darwinbox: "Darwinbox",
  zoho: "Zoho Recruit",
  freshteam: "Freshteam",
  amazon: "Amazon",
  microsoft: "Microsoft",
  google: "Google",
  ...FEED_LABELS,
};

// Read-only registry numbers for the "How it works" story. Never writes.
function registryStats(db) {
  if (!db) return null;
  const one = (sql) => db.prepare(sql).get();
  const byAts = db
    .prepare(
      `SELECT ats, COUNT(*) AS total, SUM(last_ok_at IS NOT NULL) AS reachable, SUM(india_jobs > 0) AS india
       FROM boards GROUP BY ats ORDER BY india DESC, total DESC`,
    )
    .all()
    .map((row) => ({ ats: row.ats, label: ATS_LABELS[row.ats] || row.ats, total: row.total, reachable: row.reachable || 0, india: row.india || 0 }));
  return {
    boardsTotal: one("SELECT COUNT(*) AS n FROM boards").n,
    boardsReachable: one("SELECT COUNT(*) AS n FROM boards WHERE last_ok_at IS NOT NULL").n,
    boardsWithIndia: one("SELECT COUNT(*) AS n FROM boards WHERE india_jobs > 0").n,
    indiaJobs: one("SELECT COALESCE(SUM(india_jobs), 0) AS n FROM boards").n,
    lastCrawlAt: one("SELECT MAX(last_checked_at) AS t FROM boards").t,
    byAts,
  };
}

function profileSummary(profile = {}) {
  return {
    families: profile.roles?.families || [],
    titleKeywords: profile.roles?.titleKeywords || [],
    skillsPrimary: profile.skills?.primary || [],
    skillsSecondary: profile.skills?.secondary || [],
    years: profile.experience?.years ?? null,
    maxRequiredYears: profile.experience?.maxRequiredYears ?? null,
    acceptSeniority: profile.experience?.acceptSeniority || [],
    remote: profile.location?.remote || { accept: false, scopes: [] },
    hybrid: profile.location?.hybrid || { accept: false, cities: [] },
    onsite: profile.location?.onsite || { accept: false, cities: [] },
    maxAgeDays: profile.freshness?.maxAgeDays ?? null,
    excludedTitles: profile.exclude?.titleKeywords || [],
    source: profile.sourcePath ? path.basename(profile.sourcePath) : "profile.json",
  };
}

// tracker: your marks (lib/feedback.js trackerRows). stats: registry numbers,
// computed from the crawl database when it's at hand, else passed in.
function buildAppState({ cards, summary, profile, generatedAt, feedback = {}, tracker = [], db = null, stats = null }) {
  return {
    generatedAt,
    jobs: cards,
    summary,
    feedback,
    stats: stats || registryStats(db),
    tracker,
    profile: profileSummary(profile),
  };
}

// Your full app state from a stored digest: the live site has no profile.json
// or crawl database, so everything it shows comes from the digest itself.
function stateFromDigest(digest, { feedback = {}, tracker = [] } = {}) {
  return {
    generatedAt: digest?.generatedAt || null,
    jobs: digest?.jobs || [],
    summary: digest?.summary || {},
    feedback,
    stats: digest?.stats || null,
    tracker,
    profile: digest?.profile || profileSummary({}),
  };
}

// Inlines agent/web (index.html + styles.css + app.js) with the state, so the
// same page works served by `run.js serve` and as an offline digest.html.
function renderHtml(state) {
  const read = (name) => fs.readFileSync(path.join(WEB_DIR, name), "utf8");
  const json = JSON.stringify(state).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, " ");
  return read("index.html")
    .replace("/*__STYLES__*/", () => read("styles.css"))
    .replace("/*__STATE__*/", () => `window.__STATE__ = ${json};`)
    .replace("/*__APP__*/", () => read("app.js"));
}

// The page for anyone (public mode, the hosted site): only the guest flow.
// Nothing about the owner is embedded: no digest, tracker, feedback or profile.
function renderPublicPage({ db = null, openJobs = 0, generatedAt = null, maxUploadMb = 5 } = {}) {
  const state = buildAppState({ cards: [], summary: { openJobs }, profile: {}, generatedAt, db });
  Object.assign(state, { mode: "public", tracker: [], feedback: {}, profile: {}, maxUploadMb });
  return renderHtml(state);
}

// Writes today's list to agent/out (laptop) and returns it, so the caller can
// also save it to the owner store for the live site.
function writeDigest({ evaluations, summary, profile, feedback = {}, tracker = [], db = null, now = Date.now() }) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cards = evaluations.map((item) => toCard(item, now));
  const generatedAt = new Date(now).toISOString();
  const stats = registryStats(db);
  const htmlPath = path.join(OUT_DIR, "digest.html");
  fs.writeFileSync(htmlPath, renderHtml(buildAppState({ cards, summary, profile, generatedAt, feedback, tracker, stats })));
  const digest = { generatedAt, summary, stats, profile: profileSummary(profile), jobs: cards };
  fs.writeFileSync(path.join(OUT_DIR, "digest.json"), `${JSON.stringify(digest, null, 2)}\n`);
  return { htmlPath, cards, digest };
}

// What a morning alert may contain: matches never sent on this channel, and
// discovered in the last ALERT_WINDOW_HOURS. Without the window, every alert
// would top up with the best *older* matches not yet sent, so each morning
// would drip out stale jobs labelled "new". With it, a quiet day sends nothing.
const ALERT_WINDOW_HOURS = 48;

function alertable(db, evaluations, profile, channel, max, now = Date.now()) {
  const delivered = db.prepare("SELECT 1 FROM deliveries WHERE job_id = ? AND profile_key = ? AND channel = ?");
  const since = now - ALERT_WINDOW_HOURS * 3600000;
  return evaluations
    .filter((item) => {
      const firstSeen = Date.parse(item.job.first_seen || "");
      return Number.isFinite(firstSeen) && firstSeen >= since && !item.job.reposted_from;
    })
    .filter((item) => !delivered.get(item.job.id, profile.profileKey, channel))
    .slice(0, max);
}

async function sendTelegram(db, evaluations, profile, { log = console.log, now = Date.now() } = {}) {
  const token = process.env.TELEGRAM_TOKEN;
  const chatId = process.env.AGENT_TELEGRAM_CHAT_ID;
  if (!profile.telegram.enabled) return { skipped: "disabled in profile" };
  if (!token || !chatId) return { skipped: "TELEGRAM_TOKEN or AGENT_TELEGRAM_CHAT_ID not set" };

  const fresh = alertable(db, evaluations, profile, "telegram", profile.telegram.maxJobsPerMessage, now);
  if (!fresh.length) return { sent: 0 };

  const lines = fresh.map(
    (item, index) =>
      `${index + 1}. <b>${escapeHtml(item.job.title)}</b> · ${escapeHtml(item.job.company)}\n` +
      `${escapeHtml(item.mode)} · ${escapeHtml(item.location.cities.join(", ") || item.job.location || "")} · score ${item.score}\n` +
      `<a href="${escapeHtml(safeUrl(item.job.url))}">Apply</a>`,
  );
  await request(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: `<b>${fresh.length} new matches</b>\n\n${lines.join("\n\n")}`,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  const insert = db.prepare("INSERT OR IGNORE INTO deliveries (job_id, profile_key, channel, delivered_at) VALUES (?, ?, 'telegram', ?)");
  const stamp = new Date(now).toISOString();
  for (const item of fresh) insert.run(item.job.id, profile.profileKey, stamp);
  log(`Telegram: sent ${fresh.length} new matches`);
  return { sent: fresh.length };
}

module.exports = { eligibilityLabel, ALERT_WINDOW_HOURS, OUT_DIR, alertable, buildAppState, escapeHtml, profileSummary, renderHtml, renderPublicPage, sendTelegram, stateFromDigest, toCard, writeDigest };
