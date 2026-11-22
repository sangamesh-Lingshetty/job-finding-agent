"use strict";

const { analyzeLocation, normalizeText } = require("./location");
const { canonicalKey } = require("./canonical");
const { freshnessOf } = require("./freshness");
const { FEED_SOURCES } = require("./feeds");
const { skillGap } = require("./skillGap");
const { classifyFamily, classifySeniority, experienceRange, matchSkills, skillTerms } = require("./classify");

// Titles that require a specific spoken language other than English.
const LANGUAGE_GATED_TITLE =
  /\b(mandarin|chinese|cantonese|japanese|korean|german|french|spanish|portuguese|italian|dutch|arabic|russian|polish|turkish|vietnamese|thai|indonesian|hebrew|swedish|norwegian|danish|finnish)[- ]?(speaking|speaker|fluent)\b|\b(fluent|native)\s+(mandarin|chinese|japanese|korean|german|french|spanish|portuguese|italian|dutch|arabic|russian)\b/i;
const LANGUAGE_REQUIRED_TEXT =
  /\b(fluen(t|cy)|native|proficien(t|cy)|business[- ]level)\s+(in\s+)?(mandarin|chinese|japanese|korean|german|french|spanish|portuguese|italian|dutch|arabic|russian)\b[^.]{0,40}\b(required|must|mandatory)\b/i;

// Night-shift style roles: workable from India, but worth flagging.
const US_HOURS_TITLE = /\b(pst|est|cst|mst|us time ?zones?|us hours|us shift|night shift)\b/i;
const US_HOURS_TEXT =
  /\b(overlap|work|working|available)\b[^.]{0,40}\b(pst|est|cst|pt|et|us (?:time ?zones?|hours|business hours)|eastern time|pacific time|cet|european hours)\b/i;

const KEYWORD_RESCUABLE_FAMILIES = new Set(["software", "other_engineer", "other"]);

// Product-specialist roles: the title names a vendor platform you must already
// know. Rejected unless that platform is one of your profile skills.
const PLATFORM_TITLES = {
  Guidewire: /\bguidewire\b/i,
  "Business Central / Dynamics": /\bbusiness central\b|\bdynamics\s*365\b|\bnavision\b|\bnav\b(?=\s*developer)/i,
  "NICE CXOne": /\bcxone\b|\bnice\s+in?contact\b/i,
  MDM: /\bmdm\b|\bmaster data\b/i,
  LabVIEW: /\blabview\b/i,
  "Google Workspace": /\bgoogle workspace\b|\bapps script\b/i,
  ServiceNow: /\bservicenow\b/i,
  Pega: /\bpega\b/i,
  Appian: /\bappian\b/i,
  MuleSoft: /\bmulesoft\b/i,
  SharePoint: /\bsharepoint\b|\bpower (?:platform|apps|automate)\b/i,
  Sitecore: /\bsitecore\b|\baem\b|\badobe experience manager\b/i,
  "Oracle Apps": /\boracle (?:apex|ebs|fusion|apps)\b|\boic\b/i,
  "Unity / game": /\bunity\b|\bunreal\b|\bplayable ads?\b|\bgame (?:developer|engineer)\b/i,
  Mainframe: /\bmainframe\b|\bcobol\b|\bas\/?400\b/i,
};

function platformConflict(title, profile) {
  const skills = normalizeText([...profile.skills.primary, ...profile.skills.secondary].join(" "));
  for (const [name, pattern] of Object.entries(PLATFORM_TITLES)) {
    if (pattern.test(title) && !pattern.test(skills)) return name;
  }
  return null;
}

// Primary stacks a title can name. When a title names stacks and none of them
// are in the profile, the role is likely a different specialization.
const TITLE_STACKS = {
  "node.js": /\bnode(\.?js)?\b/i,
  typescript: /\btypescript\b/i,
  javascript: /\bjavascript\b|\bjs\b/i,
  react: /\breact\b/i,
  python: /\bpython\b|\bdjango\b|\bfastapi\b/i,
  java: /\bjava\b(?!\s*script)|\bspring\b/i,
  ".net": /\.net\b|\bc#|\bdotnet\b/i,
  golang: /\bgolang\b|\bgo\s+(developer|engineer)\b/i,
  ruby: /\bruby\b|\brails\b/i,
  php: /\bphp\b|\blaravel\b/i,
  "c++": /c\+\+/i,
  rust: /\brust\b/i,
  scala: /\bscala\b/i,
  kotlin: /\bkotlin\b/i,
  swift: /\bswift\b/i,
  angular: /\bangular\b/i,
  vue: /\bvue\b/i,
  flutter: /\bflutter\b/i,
  elixir: /\belixir\b/i,
};

function rowToJob(row) {
  return {
    ...row,
    locations: row.locations_json ? JSON.parse(row.locations_json) : [],
    countryCodes: row.country_codes ? row.country_codes.split(",").filter(Boolean) : [],
    workplaceType: row.workplace_type || null,
    remote: row.remote_flag === null || row.remote_flag === undefined ? null : Boolean(row.remote_flag),
    llm: row.llm_json ? JSON.parse(row.llm_json) : null,
  };
}

function cityAccepted(cities, accepted = []) {
  if (accepted.includes("any")) return cities.length > 0;
  return cities.some((city) => accepted.includes(city));
}

// Returns the effective work mode the profile can accept, or a rejection.
function locationGate(location, profile) {
  const prefs = profile.location;
  if (location.mode === "remote") {
    if (!prefs.remote.accept) return { ok: false, why: "Remote roles are turned off in your profile" };
    if (location.indiaEligible === "no") return { ok: false, why: location.reason };
    if (location.remoteScope && !prefs.remote.scopes.includes(location.remoteScope)) {
      return { ok: false, why: `Remote scope "${location.remoteScope}" not in your profile` };
    }
    return { ok: true, mode: "remote" };
  }
  if (!location.inIndia) return { ok: false, why: location.reason };
  const mode = location.mode === "hybrid" ? "hybrid" : "onsite";
  if (!prefs[mode].accept) return { ok: false, why: `${mode} roles are turned off in your profile` };
  // "India, Multiple Locations": the city may well be yours, so keep it and flag it.
  if (!location.cities.length) return { ok: true, mode, cityUnknown: true };
  if (!cityAccepted(location.cities, prefs[mode].cities)) {
    return {
      ok: false,
      why: `${mode} in ${location.cities.join(", ") || "unspecified India city"}, not one of your ${mode} cities`,
    };
  }
  return { ok: true, mode };
}

function freshness(job, profile, now) {
  return freshnessOf(job, profile.freshness, now);
}

function titleKeywordHit(title, keywords) {
  const normalized = normalizeText(title);
  return keywords.find((keyword) => normalized.includes(` ${normalizeText(keyword).trim()} `)) || null;
}

const profileStackCache = new WeakMap();
function profileStacks(profile) {
  if (!profileStackCache.has(profile)) {
    const skills = [...profile.skills.primary, ...profile.skills.secondary].map((skill) => skill.toLowerCase());
    const terms = new Set(skills.flatMap((skill) => skillTerms(skill)));
    profileStackCache.set(
      profile,
      Object.keys(TITLE_STACKS).filter((stack) => skills.includes(stack) || skillTerms(stack).some((term) => terms.has(term))),
    );
  }
  return profileStackCache.get(profile);
}

function titleStackConflict(title, profile) {
  const named = Object.entries(TITLE_STACKS)
    .filter(([, pattern]) => pattern.test(title))
    .map(([stack]) => stack);
  if (!named.length) return null;
  const known = profileStacks(profile);
  return named.some((stack) => known.includes(stack)) ? null : named;
}

// Gates run cheapest first: ~90% of stored jobs fail on the title alone, so
// description parsing only happens for the survivors.
// context.hiddenByCompany: Map of normalized company -> jobs you hid there.
// Strict mode (on unless profile.strict === false): only roles that fit how you
// want to work and what you know. Each was a real match before (Nov 2026 list):
// "C Software Developer | Upto $130/task", "Full-Stack AI Logic Expert (AI
// Community)", "Developer Research Coordinator (Contract)", "Specialist,
// Editorial Developer", "Solidity Smart Contract Developer" for a Node.js profile.
const GIG_TITLE = /\/\s*task\b|\btask[- ]?based?\b|\bper task\b|\bai (?:trainer|tutor|community)\b|\bannotat|\brlhf\b/i;
const GIG_TEXT = /\bpaid per (?:task|hour)\b|\$\s?\d+\s*(?:\/|per)\s*task\b|\btask[- ]based (?:pay|work|compensation|role)\b/i;
const NOT_FULL_TIME = /(?<!smart )\bcontract(?:ual|or)?\b|\bfreelance\b|\bfractional\b|\bpart[- ]time\b|\binternship\b|\bc2c\b|\b1099\b|\btemporary\b/i;
const NOT_ENGINEERING = /\b(?:coordinator|editorial|instructor|trainer|tutor|writer|recruiter|evangelist|advocate|specialist)\b|\bdeveloper relations\b|\bdevrel\b/i;

function evaluateJob(row, profile, now = Date.now(), context = {}) {
  const job = rowToJob(row);
  const family = classifyFamily(job.title);
  const seniority = classifySeniority(job.title);
  const result = { job, family, seniority, location: null, experience: null, freshness: null };
  const reject = (why, stage) => ({ ...result, ok: false, stage, why });

  const excludedTitle = titleKeywordHit(job.title, profile.exclude.titleKeywords);
  if (excludedTitle) return reject(`Title contains excluded "${excludedTitle}"`, "title");
  if (profile.exclude.companies.some((name) => normalizeText(job.company).includes(normalizeText(name)))) {
    return reject("Company excluded in profile", "company");
  }
  const titleHit = titleKeywordHit(job.title, profile.roles.titleKeywords);
  const targeted = profile.roles.families.includes(family);
  // A title keyword like "software engineer" can rescue a generic title, but not a
  // job whose title names a specific family you did not pick (QA, mobile, data...).
  const rescuable = KEYWORD_RESCUABLE_FAMILIES.has(family);
  if (!targeted && (!titleHit || !rescuable)) return reject(`Role family "${family}" not targeted`, "role");
  if (!profile.experience.acceptSeniority.includes(seniority)) return reject(`Seniority "${seniority}" from title`, "seniority");
  if (LANGUAGE_GATED_TITLE.test(job.title)) return reject("Requires a non-English language", "language");
  const platform = platformConflict(job.title, profile);
  if (platform) return reject(`Specialist ${platform} role`, "platform");

  result.freshness = freshness(job, profile, now);
  if (!result.freshness.ok) {
    const age = result.freshness.ageDays;
    return reject(age === null ? "No posted date and not newly seen" : `${Math.round(age)} days old (${result.freshness.basis})`, "freshness");
  }

  result.location = analyzeLocation(job);
  const gate = locationGate(result.location, profile);
  if (!gate.ok) return reject(gate.why, "location");

  if (profile.strict !== false) {
    if (GIG_TITLE.test(job.title) || GIG_TEXT.test(String(job.description || "").slice(0, 4000))) return reject("Gig or per-task work, not a job", "strict");
    if (!profile.allowContract && NOT_FULL_TIME.test(job.title)) return reject("Contract, freelance, part-time or internship role", "strict");
    if (NOT_ENGINEERING.test(job.title)) return reject("Not a software engineering role", "strict");
  }

  result.experience = experienceRange(job);
  const experience = result.experience;
  if (experience.min !== null && experience.min > profile.experience.maxRequiredYears) {
    return reject(`Needs ${experience.min}+ years (your max is ${profile.experience.maxRequiredYears})`, "experience");
  }

  // The AI verdict only fills gaps the structured data leaves open: an India
  // office location is authoritative, and a stated year count beats a model guess.
  const llm = job.llm;
  if (llm) {
    if (llm.india_eligible === "no" && !result.location.inIndia) {
      return reject(`AI check: ${llm.reason || "not open to India-based candidates"}`, "ai");
    }
    if (experience.min === null && Number.isFinite(llm.min_years) && llm.min_years > profile.experience.maxRequiredYears) {
      return reject(`AI check: needs ${llm.min_years}+ years`, "ai");
    }
  }

  // Scoring. Every component explains itself so the digest can show "why".
  const reasons = [];
  const cautions = [];
  let score = 0;

  if (titleHit) {
    score += 22;
    reasons.push(`Title matches "${titleHit}"`);
  } else {
    score += profile.roles.families.indexOf(family) === 0 ? 18 : 14;
  }

  const text = `${job.title}\n${job.description || ""}`;
  const primary = matchSkills(text, profile.skills.primary);
  const secondary = matchSkills(text, profile.skills.secondary);
  score += Math.min(24, primary.length * 6) + Math.min(6, secondary.length * 2);
  if (primary.length || secondary.length) reasons.push(`Skills: ${[...primary, ...secondary].slice(0, 6).join(", ")}`);
  // Generic SWE roles (common at big tech) are language-agnostic, so missing
  // stack words only count against stack-specific roles like backend/frontend.
  if (!job.description) {
    cautions.push("Description not fetched; skills and restrictions unchecked");
  } else if (!primary.length && profile.skills.primary.length && family !== "software") {
    score -= 10;
    cautions.push("None of your core skills mentioned");
  }

  const conflict = titleStackConflict(job.title, profile);
  // Strict: a posting we could read that shares none of your skills, or whose title
  // names a stack you don't have with none of your core skills, isn't a match.
  const hasSkills = profile.skills.primary.length + profile.skills.secondary.length > 0;
  if (profile.strict !== false && hasSkills && String(job.description || "").length > 400) {
    // General "Software Engineer" postings (big companies) are language-neutral on purpose: not this rule.
    if (!primary.length && !secondary.length && family !== "software") return reject("None of your skills in the posting", "strict");
    if (conflict && !primary.length) return reject(`Title asks for ${conflict.join("/")}; none of your core skills`, "strict");
  }
  if (conflict) {
    score -= 18;
    cautions.push(`Title asks for ${conflict.join("/")}`);
  }
  if (LANGUAGE_REQUIRED_TEXT.test(job.description || "")) {
    score -= 15;
    cautions.push("Description requires a non-English language");
  }
  if (US_HOURS_TITLE.test(job.title)) {
    score -= 10;
    cautions.push("Title asks for US time-zone hours");
  } else if (US_HOURS_TEXT.test(job.description || "")) {
    score -= 5;
    cautions.push("Needs overlap with US/EU hours");
  }

  const years = profile.experience.years;
  if (experience.min !== null) {
    if (experience.min <= years + 0.5) {
      score += 15;
      reasons.push(`Asks ${experience.min}${experience.max !== null ? `-${experience.max}` : "+"} yrs, fits you`);
    } else {
      score += 8;
      cautions.push(`Asks ${experience.min}+ yrs (stretch)`);
    }
  } else {
    score += seniority === "junior" || seniority === "intern" ? 13 : 9;
    if (seniority === "unspecified") cautions.push("Experience not stated");
  }

  const location = result.location;
  const homeCities = profile.location.onsite.cities.concat(profile.location.hybrid.cities);
  if (gate.mode === "remote") {
    score += location.remoteScope === "india" || location.indiaEligible === "yes" ? 15 : 10;
    reasons.push(location.reason);
    if (location.indiaEligible !== "yes") cautions.push("Confirm the company hires in India");
  } else {
    score += gate.mode === "hybrid" ? 12 : 9;
    if (gate.cityUnknown) {
      score -= 4;
      reasons.push(`${gate.mode === "hybrid" ? "Hybrid" : "Onsite"} in India`);
      cautions.push("City not stated; check it is one you can work from");
    } else {
      reasons.push(`${gate.mode === "hybrid" ? "Hybrid" : "Onsite"}: ${location.cities.join(", ")}`);
      if (!cityAccepted(location.cities, homeCities)) cautions.push("Outside your home city");
    }
  }

  const age = result.freshness.ageDays;
  if (result.freshness.stillOpen) cautions.push(`Posted ${Math.round(age)} days ago; still open on the company's careers page`);
  score += age === null ? 5 : age <= 1 ? 15 : age <= 3 ? 12 : age <= 7 ? 9 : age <= 14 ? 5 : 2;

  // Learn from Hide: two or more hidden jobs at a company push its others down.
  const hiddenHere = context.hiddenByCompany?.get(normalizeText(job.company)) || 0;
  if (hiddenHere >= 2) {
    score -= Math.min(20, 8 * (hiddenHere - 1));
    cautions.push(`You hid ${hiddenHere} jobs from this company`);
  }

  if (llm?.fit === "strong") score += 5;
  if (llm?.fit === "weak") {
    score -= 15;
    cautions.push(`AI check: ${llm.reason || "weak fit"}`);
  }
  if (llm?.india_eligible === "yes" && gate.mode === "remote") reasons.push("AI check: open to India");

  const gap = skillGap(text, [...profile.skills.primary, ...profile.skills.secondary]);
  return { ...result, ok: true, mode: gate.mode, score: Math.max(0, Math.min(100, Math.round(score))), reasons, cautions, skillGap: gap };
}

// The same opening is often cross-posted under several locations or boards,
// sometimes under two tenant names of one employer (e.g. "Oracle" and "Eeho"),
// and on remote-job feeds as well as the employer's own ATS. Two keys catch it:
// the canonical company + title + mode (lib/canonical.js), and title + description.
// The employer's own listing wins over a feed's copy (it is the source of truth
// and the one auto-apply can fill); otherwise the better score wins. The winner
// remembers which feeds also listed it.
function dedupeEvaluations(evaluations) {
  const best = new Map();
  const groupOf = new Map();
  const members = new Map();
  const keysFor = (item) => {
    const keys = [`k|${canonicalKey({ company: item.job.company, title: item.job.title, mode: item.mode })}`];
    const description = normalizeText(item.job.description || "").slice(0, 400);
    if (description.length >= 200) keys.push(`d|${normalizeText(item.job.title)}|${description}`);
    return keys;
  };
  const better = (candidate, current) => {
    const feedCandidate = FEED_SOURCES.has(candidate.job.ats);
    const feedCurrent = FEED_SOURCES.has(current.job.ats);
    if (feedCandidate !== feedCurrent) return !feedCandidate;
    return candidate.score > current.score;
  };
  for (const item of evaluations) {
    const keys = keysFor(item);
    const group = keys.map((key) => groupOf.get(key)).find(Boolean) || keys[0];
    for (const key of keys) groupOf.set(key, group);
    if (!members.has(group)) members.set(group, []);
    members.get(group).push(item);
    const existing = best.get(group);
    if (!existing || better(item, existing)) best.set(group, item);
  }
  // Shown: the winner's listing (link, source). Scored: the best-informed member
  // (a feed often says outright "open to India" where the employer's page doesn't),
  // so merging never pushes a job below the cut-off that one copy alone would pass.
  return [...best.entries()].map(([group, item]) => {
    const all = members.get(group);
    const alsoOn = [...new Set(all.filter((other) => other !== item && other.job.ats !== item.job.ats && FEED_SOURCES.has(other.job.ats)).map((other) => other.job.ats))];
    if (!alsoOn.length) return item;
    const strongest = all.reduce((top, other) => (other.score > top.score ? other : top), item);
    return { ...strongest, job: item.job, alsoOn };
  });
}

// The employer's own listing is the source of truth. A feed copy of a job whose
// employer listing was evaluated and did not pass in the same work mode is dropped:
// e.g. a feed says "remote, anywhere" while the company's page says "Remote, Mexico
// only" or "Bangalore office". evaluations: every evaluated item, passed or not.
// Returns the ids of feed jobs to drop.
function employerVetoes(evaluations) {
  const direct = new Map();
  for (const item of evaluations) {
    if (FEED_SOURCES.has(item.job.ats)) continue;
    const key = canonicalKey({ company: item.job.company, title: item.job.title });
    if (!direct.has(key)) direct.set(key, []);
    direct.get(key).push(item);
  }
  const vetoed = new Set();
  for (const item of evaluations) {
    if (!item.ok || !FEED_SOURCES.has(item.job.ats)) continue;
    const twins = direct.get(canonicalKey({ company: item.job.company, title: item.job.title }));
    if (twins && !twins.some((twin) => twin.ok && twin.mode === item.mode)) vetoed.add(item.job.id);
  }
  return vetoed;
}

// marks: your Jobs-page marks (lib/feedback.js trackerRows), newest first.
function hiddenByCompany(marks) {
  const counts = new Map();
  for (const row of marks) {
    if (row.action !== "hidden") continue;
    const key = normalizeText(row.company);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

module.exports = { employerVetoes, dedupeEvaluations, evaluateJob, hiddenByCompany, locationGate, rowToJob, titleStackConflict };
