"use strict";

const { freshnessOf } = require("./freshness");
// Multi-user matching on top of the single-profile engine:
//   resume draft + answers -> profile (same shape as profile.json)
//   profile -> ranked jobs from the shared pool, in about a second.
// The ranking itself is evaluateJob() from rank.js, unchanged. This file only
// builds profiles, narrows candidates cheaply and adds per-user preferences
// (notice period, salary) that the core engine does not know about.

const { DEFAULTS, validate } = require("./profile");
const { classifyFamily, classifySeniority } = require("./classify");
const { evaluateJob, dedupeEvaluations, employerVetoes } = require("./rank");
const { INDIA_CITIES, normalizeText } = require("./location");
const { profileSkillName } = require("./skills");
const { canonicalKey } = require("./canonical");
const { FEED_SOURCES } = require("./feeds");

const FAMILY_TITLE_KEYWORDS = {
  backend: ["backend", "back end", "software engineer", "software developer", "software development engineer", "sde", "api", "integration engineer", "product engineer"],
  fullstack: ["full stack", "fullstack", "software engineer", "software developer", "software development engineer", "sde", "product engineer"],
  frontend: ["frontend", "front end", "ui engineer", "web developer", "software engineer", "software developer"],
  software: ["software engineer", "software developer", "software development engineer", "sde", "product engineer", "member of technical staff"],
  mobile: ["mobile", "android", "ios", "react native", "flutter"],
  devops: ["devops", "sre", "site reliability", "platform engineer", "cloud engineer", "infrastructure"],
  data_eng: ["data engineer", "analytics engineer", "etl"],
  data_science: ["machine learning", "ml engineer", "data scientist", "ai engineer", "applied scientist"],
  qa: ["qa", "sdet", "test", "quality"],
  security: ["security engineer", "application security", "appsec"],
};

const KNOWN_FAMILIES = Object.keys(FAMILY_TITLE_KEYWORDS);
const KEYWORD_RESCUABLE = new Set(["software", "other_engineer", "other"]);
const NOTICE_OPTIONS = [0, 15, 30, 60, 90];

function seniorityFor(years) {
  if (years < 1) return ["intern", "junior", "unspecified"];
  if (years < 3) return ["junior", "mid", "unspecified"];
  if (years < 6) return ["junior", "mid", "senior", "unspecified"];
  return ["mid", "senior", "lead", "unspecified"];
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function cleanList(values, max = 30) {
  return [...new Set((Array.isArray(values) ? values : []).map((value) => String(value).trim()).filter(Boolean))].slice(0, max);
}

// answers: { families, skillsPrimary, skillsSecondary, years, modes: {remote, hybrid, onsite},
//            cities, noticeDays, salaryMinLpa }
function buildProfile(answers = {}) {
  const families = cleanList(answers.families).filter((family) => KNOWN_FAMILIES.includes(family));
  const years = clampNumber(answers.years, 0, 40, 0);
  const modes = answers.modes || {};
  const cities = cleanList(answers.cities).filter((city) => city === "any" || INDIA_CITIES[city]);
  const anyCityOk = cities.length ? cities : ["any"];
  const titleKeywords = cleanList(families.flatMap((family) => FAMILY_TITLE_KEYWORDS[family] || []), 40);
  const primary = cleanList(answers.skillsPrimary, 12).map(profileSkillName);
  const secondary = cleanList(answers.skillsSecondary, 20).map(profileSkillName).filter((skill) => !primary.includes(skill));

  const profile = JSON.parse(JSON.stringify(DEFAULTS));
  Object.assign(profile, {
    profileKey: "guest",
    roles: { families: families.length ? families : ["software"], titleKeywords },
    skills: { primary, secondary },
    experience: {
      years,
      // Allow a realistic stretch: roles asking up to about a year more than you have.
      maxRequiredYears: Math.max(1, Math.ceil(years + 1)),
      acceptSeniority: seniorityFor(years),
    },
    location: {
      remote: { accept: modes.remote !== false, scopes: ["india", "global", "apac", "unspecified"] },
      hybrid: { accept: Boolean(modes.hybrid), cities: anyCityOk },
      onsite: { accept: Boolean(modes.onsite), cities: anyCityOk },
    },
    // Still listed on the employer's own careers page: open, whatever its posting date (up to 90 days).
    freshness: { maxAgeDays: 21, stillOpenMaxAgeDays: 90, undatedMaxSeenDays: 3 },
    // Internships and campus programs only make sense before your first full-time job.
    exclude: {
      titleKeywords: years >= 1 ? ["intern", "internship", "trainee", "campus", "graduate program", "new grad", "new graduate"] : [],
      companies: [],
    },
    // 45+: generic "Software Engineer II" roles in your city that don't name your stack
    // score 45-54 and are real fits (Amex, Zscaler, Rubrik, Nov 2026); the strict gates,
    // not this number, keep weak fits out now. Ranked by score, so stack matches lead.
    digest: { minScore: 45, maxJobs: 200 },
    llm: { ...DEFAULTS.llm, enabled: false },
    telegram: { ...DEFAULTS.telegram, enabled: false },
  });
  profile.preferences = {
    noticeDays: NOTICE_OPTIONS.includes(Number(answers.noticeDays)) ? Number(answers.noticeDays) : null,
    salaryMinLpa: Number(answers.salaryMinLpa) > 0 ? clampNumber(answers.salaryMinLpa, 1, 500, null) : null,
  };
  return validate(profile);
}

// ---------- preferences the core engine doesn't score ----------

const IMMEDIATE_JOINER = /\b(immediate(?:ly)? (?:joiners?|joining|start)|join immediately|available immediately|notice period[^.]{0,20}\b(?:0|15|immediate)\b|serving notice)/i;
const LPA_RANGE = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:-|–|to)\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:lpa|lakhs?(?: per annum)?|l\.p\.a)/i;
const LPA_UPTO = /(?:up ?to|upto|max(?:imum)?)\s*(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:lpa|lakhs?)/i;

function salaryRangeLpa(text = "") {
  const range = text.match(LPA_RANGE);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const upto = text.match(LPA_UPTO);
  if (upto) return { min: null, max: Number(upto[1]) };
  return null;
}

function applyPreferences(item, preferences = {}) {
  const text = `${item.job.title}\n${item.job.description || ""}`;
  const reasons = [...item.reasons];
  const cautions = [...item.cautions];
  let score = item.score;
  if (preferences.noticeDays !== null && preferences.noticeDays !== undefined && IMMEDIATE_JOINER.test(text)) {
    if (preferences.noticeDays <= 15) {
      score += 4;
      reasons.push("Wants immediate joiners, and you can start soon");
    } else {
      score -= 6;
      cautions.push(`Prefers immediate joiners; your notice is ${preferences.noticeDays} days`);
    }
  }
  const salary = salaryRangeLpa(text);
  if (salary && preferences.salaryMinLpa) {
    if (salary.max !== null && salary.max < preferences.salaryMinLpa) {
      score -= 10;
      cautions.push(`Pays up to ${salary.max} LPA, below your ${preferences.salaryMinLpa} LPA`);
    } else {
      score += 3;
      reasons.push(`Salary ${salary.min ?? "up to"}${salary.min !== null ? "-" : " "}${salary.max} LPA fits your range`);
    }
  }
  return { ...item, score: Math.max(0, Math.min(100, Math.round(score))), reasons, cautions };
}

// ---------- the shared pool ----------

const OPEN_JOB_MAX_UNSEEN_DAYS = 3;
const LIGHT_COLUMNS = "id, ats, title, company, posted_at, first_seen, last_seen, live_status, canonical_key";

// In memory: only the title-level facts of every open job (~130k rows). Each
// user's request narrows that with cheap checks that mirror evaluateJob's first
// gates (family, title keyword, seniority, freshness), then runs the full
// engine on the few thousand survivors with their descriptions loaded.
// A job any guest profile could be shown: a known role family, or a title with
// one of the role keywords. The same test prefilter() applies per profile.
const ANY_TITLE_KEYWORD = [...new Set(Object.values(FAMILY_TITLE_KEYWORDS).flat())].map((keyword) => ` ${normalizeText(keyword).trim()} `);
function couldMatchAnyProfile(title) {
  const family = classifyFamily(title);
  if (FAMILY_TITLE_KEYWORDS[family]) return true;
  const padded = ` ${normalizeText(title).trim()} `;
  return KEYWORD_RESCUABLE.has(family) && ANY_TITLE_KEYWORD.some((keyword) => padded.includes(keyword));
}

// Open, fresh jobs for the hosted site, where there is no database: every
// row the guest flow could match, with long descriptions trimmed. One extra
// day of freshness covers the hours until the next export.
function exportPoolRows(db, { now = Date.now(), descriptionChars = 8000 } = {}) {
  const { freshness } = buildProfile({});
  const slack = { maxAgeDays: freshness.maxAgeDays + 1, stillOpenMaxAgeDays: freshness.stillOpenMaxAgeDays + 1, undatedMaxSeenDays: freshness.undatedMaxSeenDays + 1 };
  const cutoff = new Date(now - OPEN_JOB_MAX_UNSEEN_DAYS * 86400000).toISOString();
  const open = db.prepare("SELECT * FROM jobs WHERE status = 'open' AND last_seen >= ? AND (live_status IS NULL OR live_status != 'closed')").all(cutoff);
  const kept = open.filter((row) => freshnessOf(row, slack, now).ok && couldMatchAnyProfile(row.title));
  // The employer's own copy of an exported feed job, even when its own posting
  // date is old: JobPool.match then shows the employer's listing for it.
  const feedKeys = new Set(kept.filter((row) => FEED_SOURCES.has(row.ats) && row.canonical_key).map((row) => row.canonical_key));
  const keptIds = new Set(kept.map((row) => row.id));
  const twins = open.filter((row) => !keptIds.has(row.id) && !FEED_SOURCES.has(row.ats) && feedKeys.has(row.canonical_key));
  return [...kept, ...twins].map((row) => ({ ...row, description: row.description ? row.description.slice(0, descriptionChars) : row.description }));
}

// Feeds re-date evergreen roles, so a feed copy looks new while the employer's
// own listing of the same job fails the age check on its original date, though
// the employer still lists it (seen on its board in the last few days). The
// employer's listing is the truth and has the real apply link, which auto-apply
// can fill. So for a feed copy that passed: check the employer's copy against the
// profile with the age rule lifted; if it fits, show it instead (scored like the
// stronger of the two, the feed noted in alsoOn); if its location or mode doesn't
// fit, drop the feed copy (the employer's listing disagrees).
const NO_AGE_LIMIT = { maxAgeDays: 100000, stillOpenMaxAgeDays: 100000, undatedMaxSeenDays: 100000 };
const STILL_OPEN_SINCE = (date) => `Posted on the company's own site on ${String(date).slice(0, 10)}; still open there`;

function employerListings(pool, passed, profile, now) {
  const passedIds = new Set(passed.map((item) => item.job.id));
  const lifted = { ...profile, freshness: { ...profile.freshness, ...NO_AGE_LIMIT } };
  const out = [];
  let swapped = 0;
  let dropped = 0;
  for (const item of passed) {
    const ids = FEED_SOURCES.has(item.job.ats) ? pool.employerByKey.get(canonicalKey({ company: item.job.company, title: item.job.title })) || [] : [];
    // No employer copy, or it passed on its own (the usual merge handles that).
    if (!ids.length || ids.some((id) => passedIds.has(id))) {
      out.push(item);
      continue;
    }
    const twin = pool.loadRows(ids).filter((row) => row.status === "open").sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen)))[0];
    if (!twin) {
      out.push(item);
      continue;
    }
    const own = evaluateJob(twin, lifted, now);
    if (!own.ok) {
      dropped += 1;
      continue;
    }
    const shown = applyPreferences(own, profile.preferences);
    const dated = twin.posted_at && (now - Date.parse(twin.posted_at)) / 86400000 > profile.freshness.maxAgeDays;
    out.push({
      ...shown,
      score: Math.max(shown.score, item.score),
      alsoOn: [...new Set([...(shown.alsoOn || []), item.job.ats])],
      cautions: dated ? [...(shown.cautions || []), STILL_OPEN_SINCE(twin.posted_at)] : shown.cautions,
    });
    swapped += 1;
  }
  return { items: out, swapped, dropped };
}

class JobPool {
  // Reads jobs from the SQLite database, or (hosted site) from rows exported
  // by exportPoolRows: new JobPool(null, { rows, version }).
  constructor(db, { rows = null, version = null } = {}) {
    this.db = db;
    this.memory = rows ? new Map(rows.map((row) => [row.id, row])) : null;
    this.memoryVersion = version;
    this.loadedAt = 0;
    this.version = null;
    this.light = [];
    this.byFamily = new Map();
  }

  currentVersion() {
    if (this.memory) return this.memoryVersion;
    const row = this.db.prepare("SELECT MAX(finished_at) AS t FROM runs WHERE command IN ('daily','crawl','rank')").get();
    return row?.t || null;
  }

  getRow(id) {
    return this.memory ? this.memory.get(id) || null : this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) || null;
  }

  // Reload when a crawl or rank finished since the last load, or every 30 minutes.
  ensureFresh() {
    const version = this.currentVersion();
    if (this.light.length && version === this.version && Date.now() - this.loadedAt < 30 * 60000) return false;
    const cutoff = new Date(Date.now() - OPEN_JOB_MAX_UNSEEN_DAYS * 86400000).toISOString();
    const rows = this.memory
      ? [...this.memory.values()].filter((row) => row.status === "open" && row.last_seen >= cutoff)
      : this.db.prepare(`SELECT ${LIGHT_COLUMNS} FROM jobs WHERE status = 'open' AND last_seen >= ?`).all(cutoff);
    this.byFamily = new Map();
    // Employers' own listings by job identity (company|title), whatever their age,
    // so a feed copy can show the employer's listing (employerListings).
    this.employerByKey = new Map();
    this.light = rows.map((row) => {
      const entry = {
        id: row.id,
        family: classifyFamily(row.title),
        seniority: classifySeniority(row.title),
        title: ` ${normalizeText(row.title).trim()} `,
        ats: row.ats,
        postedAt: row.posted_at,
        firstSeen: row.first_seen,
        lastSeen: row.last_seen,
        closed: row.live_status === "closed",
      };
      if (!this.byFamily.has(entry.family)) this.byFamily.set(entry.family, []);
      this.byFamily.get(entry.family).push(entry);
      if (row.canonical_key && !entry.closed && !FEED_SOURCES.has(row.ats)) {
        if (!this.employerByKey.has(row.canonical_key)) this.employerByKey.set(row.canonical_key, []);
        this.employerByKey.get(row.canonical_key).push(row.id);
      }
      return entry;
    });
    this.version = version;
    this.loadedAt = Date.now();
    return true;
  }

  // Must never be stricter than evaluateJob: anything it drops, the engine drops too.
  prefilter(profile, now) {
    const keywords = profile.roles.titleKeywords.map((keyword) => ` ${normalizeText(keyword).trim()} `);
    const seniority = new Set(profile.experience.acceptSeniority);
    const families = new Set(profile.roles.families);
    const out = [];
    for (const family of new Set([...families, ...KEYWORD_RESCUABLE])) {
      for (const entry of this.byFamily.get(family) || []) {
        if (!families.has(family) && !keywords.some((keyword) => entry.title.includes(keyword))) continue;
        if (!seniority.has(entry.seniority)) continue;
        if (freshnessOf(entry, profile.freshness, now).ok) out.push(entry.id);
      }
    }
    return out;
  }

  loadRows(ids) {
    if (this.memory) return ids.map((id) => this.memory.get(id)).filter(Boolean);
    const rows = [];
    for (let i = 0; i < ids.length; i += 500) {
      const batch = ids.slice(i, i + 500);
      rows.push(...this.db.prepare(`SELECT * FROM jobs WHERE id IN (${batch.map(() => "?").join(",")})`).all(...batch));
    }
    return rows;
  }

  match(profile, { now = Date.now(), limit = profile.digest.maxJobs } = {}) {
    this.ensureFresh();
    const started = Date.now();
    const candidates = this.loadRows(this.prefilter(profile, now));
    const rejectedByStage = { "role, level or age": this.light.length - candidates.length };
    const passed = [];
    const evaluated = [];
    for (const row of candidates) {
      const item = evaluateJob(row, profile, now);
      evaluated.push(item);
      if (!item.ok) {
        rejectedByStage[item.stage] = (rejectedByStage[item.stage] || 0) + 1;
        continue;
      }
      if (row.live_status === "closed") {
        rejectedByStage["closed (apply link)"] = (rejectedByStage["closed (apply link)"] || 0) + 1;
        continue;
      }
      passed.push(applyPreferences(item, profile.preferences));
    }
    // A feed copy the employer's own listing contradicts (location, mode) is dropped.
    const vetoed = employerVetoes(evaluated);
    // A feed copy whose employer still lists the job shows the employer's listing.
    const employer = employerListings(this, passed.filter((item) => !vetoed.has(item.job.id)), profile, now);
    if (vetoed.size + employer.dropped) rejectedByStage["employer's listing disagrees"] = vetoed.size + employer.dropped;
    const ranked = dedupeEvaluations(employer.items)
      .filter((item) => item.score >= profile.digest.minScore)
      .sort((a, b) => b.score - a.score || (a.freshness.ageDays ?? 99) - (b.freshness.ageDays ?? 99));
    return {
      matches: ranked.slice(0, limit),
      summary: {
        openJobs: this.light.length,
        candidates: candidates.length,
        passedGates: passed.length,
        employerListings: employer.swapped,
        shown: Math.min(limit, ranked.length),
        rejectedByStage,
        ms: Date.now() - started,
      },
    };
  }
}

module.exports = { FAMILY_TITLE_KEYWORDS, JobPool, KNOWN_FAMILIES, applyPreferences, buildProfile, couldMatchAnyProfile, exportPoolRows, salaryRangeLpa, seniorityFor };
