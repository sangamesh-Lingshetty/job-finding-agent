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
    freshness: { maxAgeDays: 21, stillOpenMaxAgeDays: 45, undatedMaxSeenDays: 3 },
    // Internships and campus programs only make sense before your first full-time job.
    exclude: {
      titleKeywords: years >= 1 ? ["intern", "internship", "trainee", "campus", "graduate program", "new grad", "new graduate"] : [],
      companies: [],
    },
    digest: { minScore: 45, maxJobs: 150 },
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
const LIGHT_COLUMNS = "id, ats, title, company, posted_at, first_seen, last_seen, live_status";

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
  return db
    .prepare("SELECT * FROM jobs WHERE status = 'open' AND last_seen >= ? AND (live_status IS NULL OR live_status != 'closed')")
    .all(cutoff)
    .filter((row) => freshnessOf(row, slack, now).ok && couldMatchAnyProfile(row.title))
    .map((row) => ({ ...row, description: row.description ? row.description.slice(0, descriptionChars) : row.description }));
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
    if (vetoed.size) rejectedByStage["employer's listing disagrees"] = vetoed.size;
    const ranked = dedupeEvaluations(passed.filter((item) => !vetoed.has(item.job.id)))
      .filter((item) => item.score >= profile.digest.minScore)
      .sort((a, b) => b.score - a.score || (a.freshness.ageDays ?? 99) - (b.freshness.ageDays ?? 99));
    return {
      matches: ranked.slice(0, limit),
      summary: {
        openJobs: this.light.length,
        candidates: candidates.length,
        passedGates: passed.length,
        shown: Math.min(limit, ranked.length),
        rejectedByStage,
        ms: Date.now() - started,
      },
    };
  }
}

module.exports = { FAMILY_TITLE_KEYWORDS, JobPool, KNOWN_FAMILIES, applyPreferences, buildProfile, couldMatchAnyProfile, exportPoolRows, salaryRangeLpa, seniorityFor };
