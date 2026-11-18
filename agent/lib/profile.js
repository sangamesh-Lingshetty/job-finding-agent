"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { INDIA_CITIES } = require("./location");

const AGENT_DIR = path.join(__dirname, "..");
const PROFILE_PATH = path.join(AGENT_DIR, "profile.json");
const EXAMPLE_PATH = path.join(AGENT_DIR, "profile.example.json");

const FAMILIES = [
  "backend", "fullstack", "frontend", "software", "mobile", "devops", "data_eng",
  "data_science", "qa", "security", "customer_eng", "embedded_hw", "management", "non_engineering",
  "other_engineer", "other",
];
const SENIORITIES = ["intern", "junior", "mid", "unspecified", "senior", "lead", "staff", "manager"];
const REMOTE_SCOPES = ["india", "global", "apac", "unspecified"];

const DEFAULTS = {
  profileKey: "me",
  roles: { families: ["software"], titleKeywords: [] },
  skills: { primary: [], secondary: [] },
  experience: { years: 0, maxRequiredYears: 2, acceptSeniority: ["intern", "junior", "mid", "unspecified"] },
  location: {
    remote: { accept: true, scopes: ["india", "global", "apac", "unspecified"] },
    hybrid: { accept: true, cities: [] },
    onsite: { accept: false, cities: [] },
  },
  // stillOpenMaxAgeDays: older postings still listed on the employer's board (lib/freshness.js).
  freshness: { maxAgeDays: 21, stillOpenMaxAgeDays: 45, undatedMaxSeenDays: 3 },
  exclude: { titleKeywords: [], companies: [] },
  digest: { minScore: 55, maxJobs: 60 },
  // provider: "openrouter" (free models) or "anthropic"; null picks whichever key is in .env.
  llm: {
    enabled: false,
    provider: null,
    model: "auto-free",
    effort: "low",
    maxJobsPerRun: 25,
    maxPerDay: 45,
    minIntervalMs: 3500,
  },
  telegram: { enabled: false, maxJobsPerMessage: 10 },
  // Sent only when AGENT_EMAIL_USER and AGENT_EMAIL_APP_PASSWORD are set (lib/email.js).
  email: { enabled: true, maxJobsPerMessage: 20 },
};

function merge(base, override) {
  if (Array.isArray(base) || typeof base !== "object" || base === null) return override ?? base;
  const result = { ...base };
  for (const [key, value] of Object.entries(override || {})) {
    result[key] = key in base ? merge(base[key], value) : value;
  }
  return result;
}

function validate(profile) {
  const problems = [];
  for (const family of profile.roles.families) {
    if (!FAMILIES.includes(family)) problems.push(`roles.families: unknown "${family}" (allowed: ${FAMILIES.join(", ")})`);
  }
  for (const level of profile.experience.acceptSeniority) {
    if (!SENIORITIES.includes(level)) problems.push(`experience.acceptSeniority: unknown "${level}"`);
  }
  for (const scope of profile.location.remote.scopes) {
    if (!REMOTE_SCOPES.includes(scope)) problems.push(`location.remote.scopes: unknown "${scope}"`);
  }
  for (const mode of ["hybrid", "onsite"]) {
    for (const city of profile.location[mode].cities) {
      if (city !== "any" && !INDIA_CITIES[city]) {
        problems.push(`location.${mode}.cities: unknown "${city}" (use ${Object.keys(INDIA_CITIES).join(", ")} or "any")`);
      }
    }
  }
  if (problems.length) throw new Error(`Invalid profile:\n- ${problems.join("\n- ")}`);
  return profile;
}

function loadProfile(filePath) {
  const target = filePath || (fs.existsSync(PROFILE_PATH) ? PROFILE_PATH : EXAMPLE_PATH);
  const raw = JSON.parse(fs.readFileSync(target, "utf8"));
  const profile = validate(merge(DEFAULTS, raw));
  profile.sourcePath = target;
  return profile;
}

module.exports = { DEFAULTS, FAMILIES, PROFILE_PATH, REMOTE_SCOPES, SENIORITIES, loadProfile, validate };
