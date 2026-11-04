"use strict";

// What a posting asks for that your resume doesn't say: the tech skills named in
// the job text, split into ones you have and ones you don't. Plain keyword
// matching against the same skill dictionary the resume reader uses (no AI, no
// paid API), so it is fast, free and explainable. Only the skills that define a
// stack (languages, frameworks, cloud, databases) are listed, and spellings that
// are also ordinary words ("go", "rest", "spring") are left out to avoid noise.

const { AMBIGUOUS_ALIASES, SKILL_LIST } = require("./skills");
const { normalizeText } = require("./location");

const KINDS = new Set(["lang", "framework", "cloud", "db"]);
const MAX_LISTED = 8;
// The text normalizer drops # and +, so C, C# and C++ all read as "c"; and "net" is a word.
// Better to skip those skills than to invent them.
const PLAIN_WORDS = new Set(["net", "dot net"]);

const wanted = SKILL_LIST.filter((skill) => KINDS.has(skill.kind)).map((skill) => {
  const spellings = [skill.name, ...skill.aliases]
    .map((alias) => normalizeText(alias).trim())
    .filter((alias) => alias.length >= 3 && !AMBIGUOUS_ALIASES.has(alias) && !PLAIN_WORDS.has(alias));
  return { name: skill.name, spellings: [...new Set(spellings)] };
});

const clean = (value) => normalizeText(value).trim();

// text: the posting's title and description. have: skill names from the profile.
function skillGap(text, have = []) {
  const normalized = normalizeText(text);
  if (normalized.trim().length < 80) return { have: [], missing: [] };
  const mine = new Set(have.map(clean));
  const owned = [];
  const missing = [];
  for (const skill of wanted) {
    if (!skill.spellings.some((alias) => normalized.includes(` ${alias} `))) continue;
    const iHaveIt = mine.has(clean(skill.name)) || skill.spellings.some((alias) => mine.has(alias));
    (iHaveIt ? owned : missing).push(skill.name);
  }
  return { have: owned.slice(0, MAX_LISTED), missing: missing.slice(0, MAX_LISTED) };
}

module.exports = { skillGap };
