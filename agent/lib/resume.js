"use strict";

// Resume -> profile draft. Rules only: no network calls, so resumes never leave
// this machine. Name, email and phone are deliberately not extracted.

const { classifyFamily } = require("./classify");
const { INDIA_CITIES } = require("./location");
const { AMBIGUOUS_ALIASES, SKILL_LIST } = require("./skills");
const { withDeadline } = require("./util");

const MAX_BYTES = 5 * 1024 * 1024;

// ---------- file -> text ----------

// pdf.js returns positioned text items; rebuild lines from their y position so
// section headings and "Title | Company | Dates" rows stay intact.
async function pdfToText(buffer) {
  const { getDocumentProxy } = await import("unpdf");
  // Untrusted input: never let a PDF run code (font eval) or fetch anything.
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  const pages = [];
  for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 10); pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items
      .filter((item) => typeof item.str === "string")
      .map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width || 0, eol: item.hasEOL }));
    const lines = [];
    for (const item of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const line = lines.find((candidate) => Math.abs(candidate.y - item.y) < 2.5);
      if (line) line.items.push(item);
      else lines.push({ y: item.y, items: [item] });
    }
    pages.push(
      lines
        .sort((a, b) => b.y - a.y)
        .map((line) => {
          let out = "";
          let lastEnd = null;
          for (const item of line.items.sort((a, b) => a.x - b.x)) {
            if (lastEnd !== null && item.x - lastEnd > 1.5 && !out.endsWith(" ") && !item.text.startsWith(" ")) out += " ";
            out += item.text;
            lastEnd = item.x + item.width;
          }
          return out.replace(/\s+/g, " ").trim();
        })
        .filter(Boolean)
        .join("\n"),
    );
  }
  return pages.join("\n");
}

async function docxToText(buffer) {
  const mammoth = require("mammoth");
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
}

async function extractResumeText(buffer, filename = "") {
  if (!buffer || !buffer.length) throw Object.assign(new Error("The file is empty."), { userFacing: true });
  if (buffer.length > MAX_BYTES) throw Object.assign(new Error("Please upload a file under 5 MB."), { userFacing: true });
  const name = String(filename).toLowerCase();
  const head = buffer.subarray(0, 5).toString("latin1");
  let text;
  const deadline = (promise) => withDeadline(promise, 20000, "resume parsing").catch((error) => {
    throw Object.assign(new Error(error.deadline ? "This file took too long to read. Please try a simpler PDF or a DOCX." : "We couldn't read this file. Please try another PDF or DOCX."), { userFacing: true });
  });
  if (head.startsWith("%PDF") || name.endsWith(".pdf")) text = await deadline(pdfToText(buffer));
  else if (head.startsWith("PK") || name.endsWith(".docx")) text = await deadline(docxToText(buffer));
  else if (name.endsWith(".txt") || name.endsWith(".md") || /^[\x09\x0a\x0d\x20-\x7e -￿]*$/.test(buffer.subarray(0, 2000).toString("utf8"))) {
    text = buffer.toString("utf8");
  } else {
    throw Object.assign(new Error("Please upload a PDF, DOCX or TXT resume."), { userFacing: true });
  }
  text = String(text || "").replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\r/g, "");
  if (text.replace(/\s/g, "").length < 80) {
    throw Object.assign(new Error("We couldn't read text from this file. If it's a scanned image, please upload a text-based PDF or DOCX."), { userFacing: true });
  }
  return text;
}

// ---------- sections ----------

const SECTION_RULES = [
  ["experience", /^(?:professional |work |relevant |industry )?(?:experience|employment(?: history)?|work history|career history|internships?(?: experience)?)$/i],
  ["projects", /^(?:personal |academic |key |side |selected )?projects?(?: experience)?$/i],
  ["education", /^(?:education(?:al)?(?: background| qualifications?)?|academic(?:s| background| qualifications?)?|qualifications?)$/i],
  ["skills", /^(?:technical |core |key |professional )?(?:skills?(?: (?:&|and) (?:tools|technologies))?|technologies|tech(?:nical)? stack|competencies|tools(?: (?:&|and) technologies)?|expertise)$/i],
  ["summary", /^(?:professional |career )?(?:summary|profile|objective|about(?: me)?|overview)$/i],
  ["other", /^(?:achievements?|awards?(?: (?:&|and) achievements?)?|certifications?(?: (?:&|and) (?:courses|training))?|publications?|languages|interests|hobbies|extra[- ]?curricular(?: activities)?|positions? of responsibility|volunteering|references|declaration|honou?rs?|activities|leadership)$/i],
];

function headingType(line) {
  const clean = line.replace(/[:\-–—_•|]+$/g, "").replace(/^[•\-–—\s]+/, "").trim();
  if (!clean || clean.length > 45) return null;
  for (const [type, pattern] of SECTION_RULES) if (pattern.test(clean)) return type;
  return null;
}

function splitSections(lines) {
  let current = "header";
  return lines.map((text, index) => {
    const type = headingType(text);
    if (type) current = type;
    return { text, index, section: current, heading: Boolean(type) };
  });
}

// ---------- dates and experience ----------

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = `(?:${MON}\\.?,?\\s*'?\\d{2,4}|\\d{1,2}\\s*[/.\\-]\\s*\\d{4}|(?:19|20)\\d{2})`;
const END = `(?:${DATE}|present|current(?:ly)?|now|till date|to date|ongoing|today)`;
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until|till|→)\\s*(${END})`, "gi");

function monthIndex(year, month) {
  return year * 12 + month;
}

function parseDatePart(raw, isEnd, now) {
  const text = raw.toLowerCase().trim();
  if (/present|current|now|till date|to date|ongoing|today/.test(text)) return monthIndex(now.getFullYear(), now.getMonth());
  let match = text.match(new RegExp(`^(${MON})\\.?,?\\s*'?(\\d{2,4})$`));
  if (match) {
    let year = Number(match[2]);
    if (year < 100) year += 2000;
    return monthIndex(year, MONTHS[match[1].slice(0, 3)]);
  }
  match = text.match(/^(\d{1,2})\s*[/.\-]\s*(\d{4})$/);
  if (match && Number(match[1]) >= 1 && Number(match[1]) <= 12) return monthIndex(Number(match[2]), Number(match[1]) - 1);
  match = text.match(/^((?:19|20)\d{2})$/);
  if (match) return monthIndex(Number(match[1]), isEnd ? 11 : 0);
  return null;
}

const INTERN_PATTERN = /\b(intern(?:ship)?|trainee|apprentice(?:ship)?|summer (?:analyst|associate))\b/i;
const ROLE_NOUN = /\b(engineer|developer|sde|swe|programmer|architect|analyst|scientist|consultant|designer|manager|lead|intern|administrator|specialist|tester|associate|founder|co-?founder|cto|freelancer?|trainee)\b/i;

function titleFromLine(line) {
  const parts = line.split(/\s+[|•·]\s+|\s+[-–—]\s+|\s+at\s+|,\s+/i).map((part) => part.trim()).filter(Boolean);
  const titled = parts.find((part) => ROLE_NOUN.test(part) && !new RegExp(DATE, "i").test(part) && part.length <= 80);
  return titled ? titled.replace(/[()]/g, "").trim() : null;
}

function experienceFromSections(rows, now) {
  const hasExperienceSection = rows.some((row) => row.section === "experience");
  const relevant = rows.filter((row) => (hasExperienceSection ? row.section === "experience" : !["education", "projects", "other"].includes(row.section)));
  const jobs = [];
  for (const row of relevant) {
    for (const match of row.text.matchAll(RANGE)) {
      const start = parseDatePart(match[1], false, now);
      const end = parseDatePart(match[2], true, now);
      const nowIndex = monthIndex(now.getFullYear(), now.getMonth());
      if (start === null || end === null || end < start || end > nowIndex + 1 || end - start > 45 * 12) continue;
      // The role title is on this line or one of the two lines above it.
      const context = rows.slice(Math.max(0, row.index - 2), row.index + 1).map((item) => item.text);
      const title = [row.text, context[1], context[0]].filter(Boolean).map(titleFromLine).find(Boolean) || null;
      jobs.push({
        title,
        start,
        end,
        months: end - start + 1,
        intern: INTERN_PATTERN.test(`${title || ""} ${row.text}`),
        evidence: row.text.slice(0, 160),
      });
    }
  }
  const union = (list) => {
    const months = new Set();
    for (const job of list) for (let m = job.start; m <= job.end; m += 1) months.add(m);
    return months.size;
  };
  const work = jobs.filter((job) => !job.intern);
  return {
    jobs,
    workMonths: union(work),
    internMonths: union(jobs.filter((job) => job.intern)),
    hasExperienceSection,
  };
}

function statedYears(text) {
  const match = text.match(/(\d{1,2}(?:\.\d{1,2})?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:professional\s+|industry\s+|hands[- ]on\s+|work\s+|relevant\s+)?experience/i);
  return match ? Number(match[1]) : null;
}

// ---------- skills ----------

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ALIAS_PATTERNS = SKILL_LIST.map((skill) => ({
  skill,
  patterns: skill.aliases.map((alias) => ({
    alias,
    ambiguous: AMBIGUOUS_ALIASES.has(alias),
    re: new RegExp(`(^|[^a-z0-9+#])${escapeRegex(alias)}(?=$|[^a-z0-9+#]|\\.(?:\\s|$))`, "i"),
  })),
}));

const SECTION_WEIGHT = { skills: 3, experience: 2, summary: 2, header: 2, projects: 1, other: 0.5, education: 0.5 };

function extractSkills(rows) {
  const scores = new Map();
  for (const row of rows) {
    if (row.heading) continue;
    const weight = SECTION_WEIGHT[row.section] ?? 1;
    for (const { skill, patterns } of ALIAS_PATTERNS) {
      // Ambiguous words ("go", "node", "rest") only count where tech is listed.
      const hit = patterns.find((p) => (!p.ambiguous || row.section === "skills" || row.section === "header" || /[,|:]/.test(row.text)) && p.re.test(row.text));
      if (!hit) continue;
      const entry = scores.get(skill.name) || { name: skill.name, kind: skill.kind, families: skill.families, weight: 0, sections: new Set() };
      entry.weight += weight;
      entry.sections.add(row.section);
      scores.set(skill.name, entry);
    }
  }
  return [...scores.values()]
    .map((entry) => ({ ...entry, sections: [...entry.sections], weight: Math.round(entry.weight * 10) / 10 }))
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}

// ---------- role ----------

const RELATED_FAMILIES = {
  backend: ["backend", "fullstack", "software"],
  fullstack: ["fullstack", "backend", "frontend", "software"],
  frontend: ["frontend", "fullstack", "software"],
  software: ["software", "backend", "fullstack"],
  mobile: ["mobile", "software"],
  devops: ["devops", "software"],
  data_eng: ["data_eng", "software"],
  data_science: ["data_science", "data_eng", "software"],
  qa: ["qa", "software"],
  security: ["security", "devops"],
};

function familyFromSkills(skills) {
  const votes = {};
  for (const skill of skills.slice(0, 15)) {
    if (!["lang", "framework", "cloud", "db"].includes(skill.kind)) continue;
    for (const family of skill.families) votes[family] = (votes[family] || 0) + skill.weight;
  }
  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [top] = ranked;
  // Strong frontend and backend signals together read as full stack.
  const backend = votes.backend || 0;
  const frontend = votes.frontend || 0;
  if (backend && frontend && Math.min(backend, frontend) / Math.max(backend, frontend) > 0.6) return "fullstack";
  return top[0];
}

function decideRole(headlineTitle, jobs, skills) {
  const current = [...jobs].filter((job) => job.title && !job.intern).sort((a, b) => b.end - a.end || b.start - a.start)[0];
  const candidates = [headlineTitle, current?.title, ...jobs.map((job) => job.title)].filter(Boolean);
  for (const title of candidates) {
    const family = classifyFamily(title);
    if (RELATED_FAMILIES[family] && family !== "software") return { family, title, source: "title", confidence: "high" };
  }
  const fromSkills = familyFromSkills(skills);
  if (fromSkills && RELATED_FAMILIES[fromSkills]) {
    return { family: fromSkills, title: candidates[0] || null, source: "skills", confidence: candidates.length ? "medium" : "low" };
  }
  if (candidates.length && classifyFamily(candidates[0]) === "software") return { family: "software", title: candidates[0], source: "title", confidence: "medium" };
  return { family: "software", title: null, source: "default", confidence: "low" };
}

// ---------- location ----------

function findCities(text) {
  const normalized = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return Object.entries(INDIA_CITIES)
    .filter(([, aliases]) => aliases.some((alias) => normalized.includes(` ${alias} `)))
    .map(([city]) => city);
}

// ---------- main ----------

function parseResume(rawText, { now = new Date() } = {}) {
  const lines = String(rawText || "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const rows = splitSections(lines);
  const warnings = [];

  const header = rows.filter((row) => row.section === "header").slice(0, 10);
  const headlineTitle = header.slice(0, 5).map((row) => (ROLE_NOUN.test(row.text) && !/@|\+?\d{10}|linkedin|github|http/i.test(row.text) ? titleFromLine(row.text) : null)).find(Boolean) || null;

  const experience = experienceFromSections(rows, now);
  const stated = statedYears(rows.filter((row) => ["summary", "header"].includes(row.section)).map((row) => row.text).join("\n"));
  let years = Math.round((experience.workMonths / 12) * 10) / 10;
  let yearsSource = "work history dates";
  let yearsConfidence = experience.jobs.some((job) => !job.intern) ? "high" : "low";
  if (!experience.jobs.some((job) => !job.intern)) {
    if (stated !== null) {
      years = stated;
      yearsSource = "summary";
      yearsConfidence = "medium";
    } else {
      years = 0;
      yearsSource = experience.internMonths ? "internships only" : "no work dates found";
      if (!experience.internMonths) warnings.push("We couldn't find dates in your work history. Please confirm your years of experience.");
    }
  } else if (stated !== null && Math.abs(stated - years) >= 1.5) {
    warnings.push(`Your summary says ${stated}+ years but your work dates add up to ${years}. Please confirm.`);
    yearsConfidence = "medium";
  }

  const skills = extractSkills(rows);
  const noise = new Set(["Git", "Agile"]);
  const ranked = skills.filter((skill) => !noise.has(skill.name));
  const primary = ranked.slice(0, 7).map((skill) => skill.name);
  const secondary = ranked.slice(7, 20).map((skill) => skill.name);
  if (skills.length < 3) warnings.push("We found very few skills. Add your main technologies below.");

  const role = decideRole(headlineTitle, experience.jobs, skills);
  const headerText = header.map((row) => row.text).join(" ");
  const cities = findCities(headerText);
  const currentJob = [...experience.jobs].filter((job) => !job.intern).sort((a, b) => b.end - a.end)[0];
  const jobCities = currentJob ? findCities(currentJob.evidence) : [];

  return {
    role: {
      family: role.family,
      families: RELATED_FAMILIES[role.family] || ["software"],
      title: role.title,
      confidence: role.confidence,
      source: role.source,
    },
    experience: {
      years,
      source: yearsSource,
      confidence: yearsConfidence,
      statedYears: stated,
      internshipMonths: experience.internMonths,
      jobs: experience.jobs
        .sort((a, b) => b.end - a.end)
        .slice(0, 8)
        .map((job) => ({ title: job.title, months: job.months, intern: job.intern, evidence: job.evidence })),
    },
    skills: {
      primary,
      secondary,
      all: skills.map((skill) => ({ name: skill.name, kind: skill.kind, weight: skill.weight })),
    },
    location: {
      cities: [...new Set([...cities, ...jobCities])],
      openToRemote: /\b(open to remote|remote[- ]friendly|willing to work remotely|remote work)\b/i.test(headerText),
    },
    warnings,
    stats: { lines: lines.length, sections: [...new Set(rows.map((row) => row.section))] },
  };
}

// ---------- your own apply profile ----------

// Contact details for the owner's apply profile (Auto-apply). Never used by
// the public guest flow, which deliberately reads no personal details. Every
// value is a suggestion shown in the profile form; nothing is saved until you
// check it and press Save.
const CITY_NAMES = { "delhi-ncr": "Delhi NCR" };

function phoneFrom(text) {
  for (const match of String(text).match(/\+?\d[\d\s().-]{8,17}\d/g) || []) {
    const digits = match.replace(/\D/g, "");
    if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
    if (digits.length === 12 && /^91[6-9]/.test(digits)) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
    // Other countries only when written with a "+", so year ranges never match.
    if (match.trim().startsWith("+") && digits.length >= 10 && digits.length <= 13) return `+${digits}`;
  }
  return null;
}

function contactFromResume(rawText, { now = new Date() } = {}) {
  const text = String(rawText || "");
  const lines = text.split(/\n+/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const header = splitSections(lines).filter((row) => row.section === "header").slice(0, 8).map((row) => row.text);
  const parsed = parseResume(text, { now });
  const titleCase = (value) => value.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap, c) => gap + c.toUpperCase());
  const out = {};

  // The name is the first header line made only of 2-4 name-like words.
  const nameLine = header.find((line) => /^[A-Za-z][A-Za-z.'-]*(?: [A-Za-z][A-Za-z.'-]*){1,3}$/.test(line) && !ROLE_NOUN.test(line) && !/resume|curriculum|vitae|profile|summary|contact/i.test(line));
  if (nameLine) out.fullName = nameLine === nameLine.toUpperCase() ? titleCase(nameLine) : nameLine;

  const email = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (email) out.email = email[0];
  const phone = phoneFrom(header.join("\n")) || phoneFrom(text.slice(0, 1500));
  if (phone) out.phone = phone;
  const linkedin = text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]+/i);
  if (linkedin) out.linkedin = linkedin[0].startsWith("http") ? linkedin[0] : `https://${linkedin[0]}`;
  const github = text.match(/(?:https?:\/\/)?github\.com\/[A-Za-z0-9-]+/i);
  if (github) out.github = github[0].startsWith("http") ? github[0] : `https://${github[0]}`;

  const city = parsed.location.cities[0];
  if (city) {
    out.city = CITY_NAMES[city] || titleCase(city);
    out.country = "India";
  }
  if (parsed.experience.confidence !== "low" && parsed.experience.years > 0) out.totalYears = String(parsed.experience.years);
  const current = parsed.experience.jobs.find((job) => !job.intern && job.title);
  if (current) out.currentTitle = current.title;
  return out;
}

module.exports = { MAX_BYTES, RELATED_FAMILIES, contactFromResume, extractResumeText, parseResume, parseDatePart, splitSections };
