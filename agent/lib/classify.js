"use strict";

const path = require("node:path");
const { normalizeText } = require("./location");

const { extractRequiredYears } = require("./legacy/jobEngine");

// Ordered: the first family whose pattern matches the title wins. Engineering
// families are checked before the non-engineering catch-all so a word like
// "Retail" or "Marketing" in "Backend Engineer (Retail)" cannot hide a dev role.
const FAMILY_RULES = [
  ["management", /\b(engineering manager|manager,? engineering|director|head of|vp|vice president|chief|cto)\b/],
  ["customer_eng", /\b(support engineer|technical support|customer engineer|solutions? engineer|solutions? architect|sales engineer|pre-?sales|field engineer|implementation engineer|implementation consultant|professional services|technical account manager|forward deployed)\b/],
  ["embedded_hw", /\b(embedded|firmware|vlsi|asic|rtl|fpga|soc|silicon|analog|hardware|pcb|physical design|dft|verification engineer|mechanical|electrical|civil)\b/],
  ["data_science", /\b(data scientist|machine learning|ml engineer|mlops|ai engineer|ai\/ml engineer|applied scientist|research scientist|research engineer|(?:llm|nlp|computer vision|deep learning|perception) (?:engineer|scientist))\b/],
  ["data_eng", /\b(data engineer|analytics engineer|etl|data platform|big data|data warehouse)\b/],
  ["devops", /\b(devops|sre|site reliability|platform engineer|infrastructure|cloud engineer|devsecops|build engineer|release engineer|kubernetes)\b/],
  ["security", /\b(security engineer|application security|appsec|cyber ?security|penetration|soc analyst)\b/],
  ["qa", /\b(qa|sdet|quality assurance|quality engineer|test engineer|automation tester|tester|testing|test automation|(?:engineer|engineering|developer)s?,?\s+(?:in\s+)?test)\b/],
  ["mobile", /\b(android|ios|mobile|flutter|react native|swift|kotlin)\b/],
  // "Full-Stack Engineer" too (it fell through to other_engineer, Nov 2026).
  ["fullstack", /\b(full[ -]?stack|mern|mean[ -]stack)\b/],
  ["backend", /\b(back ?-?end|backend|api|server[- ]side|node(?:\.?js)?|golang|ruby|rails|django|spring|microservices?|integration engineer|(?:python|java|go|scala|typescript|javascript|\.net|c#|kotlin|elixir|rust) (?:engineer|developer))\b/],
  ["frontend", /\b(front ?-?end|react(?:\.?js)? developer|angular|vue|ui engineer|ui developer|web developer)\b/],
  ["software", /\b(software|sde|swe|developer|programmer|member of technical staff|mts|product engineer|founding engineer|web engineer|open source engineer|engineer,? (?:applications|product|platform|tools))\b/],
  ["non_engineering", /\b(sales|account executive|account manager|business development|bdr|sdr|marketing|growth|seo|content|copywriter|recruit\w*|talent|hr|human resources|people partner|finance|accountant|accounting|payroll|legal|counsel|paralegal|customer success|customer support|support specialist|operations (?:manager|associate|executive)|office manager|executive assistant|designer|ux|product manager|program manager|project manager|scrum master|business analyst|consultant|teacher|tutor|instructor|trainer|faculty|lecturer|nurse|doctor|driver|warehouse|store|retail|delivery|development (?:representative|manager|executive|associate|specialist))\b/],
  // A bare "Engineer" title is too ambiguous (civil, field, process...) to call software.
  ["other_engineer", /\bengineer(ing)?\b/],
];

const SENIORITY_RULES = [
  ["intern", /\b(intern|internship|trainee|apprentice|co-?op)\b/],
  ["manager", /\b(manager|director|head of|vp|vice president|chief)\b/],
  ["staff", /\b(staff|principal|distinguished|architect|fellow)\b/],
  ["lead", /\b(lead|tech lead|team lead)\b/],
  ["senior", /\b(senior|sr|snr|iii|iv|level 3|level 4|l5|l6|sde 3|sde iii|sse)\b/],
  ["junior", /\b(junior|jr|entry|entry level|graduate|grad|fresher|new grad|associate|sde 1|sde i|engineer i|engineer 1|level 1|l1|l2)\b/],
  ["mid", /\b(ii|sde 2|sde ii|engineer 2|level 2|intermediate|mid level|mid-level|middle)\b/],
];

// Teaching roles often list technologies in brackets ("Instructor (APIs, Node...)"),
// so the main title before any bracket or dash decides.
const TEACHING_TITLE = /\b(instructor|trainer|teacher|tutor|faculty|lecturer|professor|mentor|coach)\b/;

function classifyFamily(title = "") {
  // "Software Engineer_iOS": underscores are word characters, so treat them as spaces.
  const text = String(title).toLowerCase().replace(/_/g, " ");
  const mainTitle = text.split(/[(\[|–—]|\s-\s/)[0];
  if (TEACHING_TITLE.test(mainTitle)) return "non_engineering";
  for (const [family, pattern] of FAMILY_RULES) {
    if (pattern.test(text)) return family;
  }
  return "other";
}

// "Software Developer 4", "Engineer - III", "SDE II": the level number after
// the role noun. 3+ is senior at most companies, 2 is mid, 1 is junior.
const ROLE_LEVEL = /\b(engineer|developer|sde|swe|programmer|analyst)\s+(iv|v|vi|iii|ii|i|[1-6])\b/;
const LEVEL_TO_SENIORITY = { i: "junior", 1: "junior", ii: "mid", 2: "mid" };

function classifySeniority(title = "") {
  const text = String(title).toLowerCase().replace(/[-_/,]/g, " ").replace(/\s+/g, " ");
  for (const [level, pattern] of SENIORITY_RULES.slice(0, 5)) {
    if (pattern.test(text)) return level; // intern, manager, staff, lead, senior win outright
  }
  const levelMatch = text.match(ROLE_LEVEL);
  if (levelMatch) return LEVEL_TO_SENIORITY[levelMatch[2]] || "senior";
  for (const [level, pattern] of SENIORITY_RULES.slice(5)) {
    if (pattern.test(text)) return level;
  }
  return "unspecified";
}

// Lines about the company's own history ("For over 20 years, Acme has...") or
// optional extras ("5+ years preferred") are not the hiring bar.
const NON_REQUIREMENT_LINE =
  /\b(for (over|more than) \d+ years|founded|since \d{4}|decades?|our history|has been (helping|serving|building|empowering)|trusted by|preferred|nice[- ]to[- ]have|bonus|is a plus|would be a plus|ideally|good to have)\b/i;
const MAX_PLAUSIBLE_REQUIRED_YEARS = 15;

function requirementText(description = "") {
  return String(description)
    .split(/\n|(?<=[.!?])\s+/)
    .filter((line) => !NON_REQUIREMENT_LINE.test(line))
    .join("\n");
}

// Structured min/max from the ATS (Darwinbox) wins over text extraction.
function experienceRange(job) {
  const structuredMin = Number.isFinite(job.exp_min ?? job.expMin) ? Number(job.exp_min ?? job.expMin) : null;
  const structuredMax = Number.isFinite(job.exp_max ?? job.expMax) ? Number(job.exp_max ?? job.expMax) : null;
  if (structuredMin !== null) return { min: structuredMin, max: structuredMax, source: "ats" };
  const extracted = extractRequiredYears({ title: job.title || "", description: requirementText(job.description) });
  if (extracted.min === null || extracted.min > MAX_PLAUSIBLE_REQUIRED_YEARS) return { min: null, max: null, source: "none" };
  return { min: extracted.min, max: extracted.max, source: "text" };
}

// Skill aliases let "Node.js", "NodeJS" and "node" all hit the same profile skill.
const SKILL_ALIASES = {
  "node.js": ["node js", "nodejs", "node"],
  typescript: ["typescript", "ts"],
  javascript: ["javascript", "js", "es6"],
  "next.js": ["next js", "nextjs"],
  "react": ["react", "react js", "reactjs"],
  "react native": ["react native"],
  postgresql: ["postgresql", "postgres"],
  mongodb: ["mongodb", "mongo"],
  "express.js": ["express", "express js", "expressjs"],
  nestjs: ["nestjs", "nest js"],
  aws: ["aws", "amazon web services"],
  "rest api": ["restful", "rest api", "rest apis"],
  microservices: ["microservices", "microservice"],
  "event-driven": ["event driven", "event sourcing", "kafka", "sqs", "sns", "pub sub"],
  llm: ["llm", "llms", "large language model", "genai", "gen ai", "generative ai", "openai", "anthropic"],
};

function skillTerms(skill) {
  const key = String(skill).toLowerCase().trim();
  const aliases = SKILL_ALIASES[key] || [key];
  return [...new Set([key, ...aliases].map((term) => normalizeText(term).trim()).filter(Boolean))];
}

function matchSkills(text, skills = []) {
  const normalized = normalizeText(text);
  return skills.filter((skill) => skillTerms(skill).some((term) => normalized.includes(` ${term} `)));
}

module.exports = { classifyFamily, classifySeniority, experienceRange, matchSkills, skillTerms };
