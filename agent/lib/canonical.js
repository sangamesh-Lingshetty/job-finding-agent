"use strict";

// One job, many listings. The same opening shows up on the employer's ATS, on
// remote-job feeds, and sometimes twice on one board (per city, or under two
// tenant names). A canonical key says "these are the same job":
//
//   normalized company | normalized title | work mode
//
// Company: lower case, no punctuation, no legal or filler words (Inc, Ltd,
// Technologies, ...), no domain endings ("mindly.io" -> "mindly").
// Title: no bracketed asides, no location or contract-type segments
// ("Backend Engineer - Remote (India)" -> "backend engineer"), common spellings
// unified ("Sr." -> "senior", "Full-Stack" -> "fullstack").
//
// Conservative on purpose: a wrong merge hides a real job, a missed merge only
// shows a duplicate. So seniority words, numbers ("Engineer II") and team names
// are kept.

const LEGAL_AND_FILLER = /\b(the|inc|incorporated|llc|llp|ltd|limited|pvt|private|plc|gmbh|ag|sa|sas|srl|bv|oy|ab|as|co|corp|corporation|company|holdings?|group|technologies|technology|labs|software|solutions|systems|global|india)\b/g;
const PLACE_OR_TERMS = /^(remote|hybrid|onsite|on site|in office|worldwide|anywhere|global|india|apac|emea|latam|americas|europe|eu|uk|us|usa|united states|canada|germany|asia|ist|cet|est|pst|contract|contractor|freelance|full time|part time|permanent|temporary|internship)\b/;
const CITY = /^(bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|jaipur|london|berlin|amsterdam|paris|dublin|toronto|singapore|new york|san francisco|seattle|austin)\b/;

function base(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ");
}

function canonicalCompany(name) {
  return base(name)
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\.(com|io|ai|co|dev|app|tech|net|org)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL_AND_FILLER, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// "(Storage)" names a team and stays; "(Remote)", "(India)", "(Node.js / TypeScript)"
// and "(m/f/d)" are asides one listing has and another doesn't, so they go.
function bracket(inner) {
  const text = inner.trim();
  if (!text || /[/,&+]/.test(text) || text.split(/\s+/).length > 2) return " ";
  if (PLACE_OR_TERMS.test(text) || CITY.test(text) || /\d/.test(text)) return " ";
  return ` ${text} `;
}

function canonicalTitle(title) {
  const text = base(title)
    .replace(/\(([^)]*)\)|\[([^\]]*)\]/g, (_, round, square) => bracket(round ?? square))
    .replace(/\bsr\b\.?/g, "senior")
    .replace(/\bjr\b\.?/g, "junior")
    .replace(/\bengg\b/g, "engineer")
    .replace(/\bfull[\s-]?stack\b/g, "fullstack")
    .replace(/\bback[\s-]?end\b/g, "backend")
    .replace(/\bfront[\s-]?end\b/g, "frontend")
    .replace(/\bnode\.?js\b/g, "node");
  const segments = text.split(/\s+[-–—|]\s+|\s*\|\s*|,\s+|\s+@\s+/).map((part) => part.replace(/[^a-z0-9+#]+/g, " ").trim()).filter(Boolean);
  const kept = segments.filter((part) => !PLACE_OR_TERMS.test(part) && !CITY.test(part));
  return (kept.length ? kept : segments.slice(0, 1)).join(" ").replace(/\s+/g, " ").trim();
}

function canonicalKey({ company, title, mode = "" }) {
  return `${canonicalCompany(company)}|${canonicalTitle(title)}|${String(mode || "").toLowerCase()}`;
}

module.exports = { canonicalCompany, canonicalKey, canonicalTitle };
