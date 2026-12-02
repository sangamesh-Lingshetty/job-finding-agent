"use strict";

// Decides, for each application-form question, where a truthful answer comes
// from: your apply profile, your answer bank, or nowhere (-> "needs you").
// It never guesses. A yes/no about you is only answered when it follows
// directly from a fact you entered.

const { questionKey } = require("./applications");
const { INDIA_CITIES } = require("./location");

const yes = (v) => String(v).toLowerCase() === "yes";

function nameParts(fullName = "") {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { first: parts[0] || "", last: "" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
}

function citiesIn(text = "") {
  const normalized = ` ${String(text).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return Object.entries(INDIA_CITIES).filter(([, aliases]) => aliases.some((alias) => normalized.includes(` ${alias} `))).map(([city]) => city);
}

const cityKey = (text) => citiesIn(text)[0] || null;

function employers(profile) {
  return [profile.currentCompany, ...String(profile.pastEmployers || "").split(/[,;\n]/)]
    .map((name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, ""))
    .filter((name) => name.length >= 2);
}

// Picks the option that means yes/no/decline, so selects get a valid value.
function pickOption(options = [], wanted) {
  const tests = {
    yes: /^(yes|y|true|i am|i do|i have)\b/i,
    no: /^(no|n|false|i am not|i do not|i don't|i have not)\b/i,
    decline: /(decline|prefer not|rather not|do not wish|don't wish|not to (say|answer|disclose)|choose not)/i,
  };
  if (!options.length) return wanted === "decline" ? null : wanted === "yes" ? "Yes" : "No";
  const hit = options.find((option) => tests[wanted]?.test(String(option).trim()));
  return hit || null;
}

const has = (v) => v !== undefined && v !== null && String(v).trim() !== "";

// Each rule: test(label) -> resolve(ctx) returning { answer } | { missing: "profile field label" } | { needsYou: reason }.
// Questions about you run first, so a yes/no question that happens to mention
// "email" or "company" is never answered with a contact detail.
// Helpers for the one-time-facts rules.
const AFFIRM = /^(?:yes|i agree|agree|i acknowledge|acknowledged?|i confirm|confirm(?:ed)?|i understand|understood|accept(?:ed)?|i have read|i accept|i consent)\b/i;
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// A skill that names (or implies) a programming language.
const LANGUAGE_OF = {
  javascript: "JavaScript", "node.js": "JavaScript", nodejs: "JavaScript", node: "JavaScript", typescript: "TypeScript",
  python: "Python", java: "Java", go: "Go", golang: "Go", "c#": "C#", ".net": "C#", "c++": "C++", ruby: "Ruby",
  kotlin: "Kotlin", rust: "Rust", php: "PHP", scala: "Scala", swift: "Swift", elixir: "Elixir",
};
const COUNTRY_NAMES = {
  india: ["india"],
  "united kingdom": ["uk", "u k", "united kingdom", "england", "britain", "great britain", "scotland", "wales"],
  "united states": ["us", "u s", "usa", "united states", "america"],
  canada: ["canada"], germany: ["germany"], singapore: ["singapore"], australia: ["australia"], ireland: ["ireland"],
  netherlands: ["netherlands"], france: ["france"], spain: ["spain"], uae: ["uae", "united arab emirates", "dubai"],
};
function countryKey(text) {
  const words = ` ${String(text).toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  return Object.entries(COUNTRY_NAMES).find(([, names]) => names.some((name) => words.includes(` ${name} `)))?.[0] || null;
}

// "How did you hear about us?": the agent applies from the company's own careers
// page. The closest choice a list offers, in this order; null if none is close.
const HOW_HEARD = "Company careers page";
function howHeardOption(options = []) {
  for (const prefer of [/company (?:web ?site|careers?)|careers? (?:page|site|website)|corporate (?:web)?site/i, /web ?site/i, /job board|online|internet/i, /^other\b/i]) {
    const hit = options.find((option) => prefer.test(option));
    if (hit) return hit;
  }
  return null;
}

const RULES = [
  // ---- One-time facts and consents. On 26 Nov 2026 these were most of the 47
  // questions holding 13 real applications: privacy acknowledgements, "do you know
  // anyone here", education, "how did you hear about us", "over 5 years of Java?".
  { id: "consent", test: /\bi (?:have read|acknowledge|agree|consent|confirm|certify|understand)\b|please (?:confirm|acknowledge|review)\b.*\b(?:agree|privacy|policy|notice|terms|nda|declaration)|\backnowledg|privacy (?:notice|policy|statement)|^privacy$|terms (?:and|&) conditions|lie detector|indicate your agreement|^(?:applicant |application |candidate )?declaration\b|please (?:only )?(?:submit|upload|attach)\b.{0,40}\bpdf\b/i,
    resolve: ({ profile, options, label, question, resume }) => {
      // "Please only submit a PDF version of your resume above" is a box to agree
      // to, true only when your resume is a PDF. On the upload field itself, it
      // is just the resume.
      if (/please (?:only )?(?:submit|upload|attach)\b.{0,40}\bpdf\b/i.test(label)) {
        if (question?.type === "file") return null;
        if (!/\.pdf$/i.test(String(resume?.name || ""))) return { needsYou: "Asks for a PDF resume: yours isn't one" };
      }
      if (!has(profile.acceptConsents)) return { missing: "Agree to standard privacy notices (apply profile)" };
      if (!yes(profile.acceptConsents)) return { needsYou: "Asks for your agreement" };
      if (/typ(?:e|ing) your (?:full )?name|full name below|signature/i.test(label)) return has(profile.fullName) ? { answer: profile.fullName } : { missing: "Full name" };
      if (options.length) {
        const agree = options.find((option) => AFFIRM.test(String(option).trim()));
        return agree ? { answer: agree } : { needsYou: "Couldn't find the option that agrees" };
      }
      return { answer: "Yes" };
    } },
  { id: "knows_employees", test: /\b(?:do you (?:know|have)|are you (?:related|friends?)|any (?:family|friends|relatives))\b.*\b(?:employ|work(?:s|ing)? (?:at|for|with)|current|former|staff|consultant)|\brelatives? (?:employed|working)|referred by (?:a|an) (?:current )?employee/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.knowsEmployees)) return { missing: "Do you know anyone at the companies you apply to? (apply profile)" };
      if (yes(profile.knowsEmployees)) return { needsYou: "You know people at some companies: answer this one yourself" };
      const option = pickOption(options, "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  // "Have you been working with Java for over five years?" with 1.8 years in total
  // is a plain no. Asked for fewer years than you have, it's yours to answer.
  { id: "years_over", test: /\b(?:over|more than|at least|minimum of|in excess of)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*\+?\s*years?|\b\d+\s*\+\s*years?/i,
    resolve: ({ profile, options, label }) => {
      if (!YES_NO_QUESTION.test(label)) return null;
      const said = (label.match(/\b(?:over|more than|at least|minimum of|in excess of)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)|\b(\d+)\s*\+\s*years?/i) || []).slice(1).find(Boolean);
      const wanted = Number(NUMBER_WORDS[String(said).toLowerCase()] ?? said);
      if (!Number.isFinite(wanted)) return null;
      if (!has(profile.totalYears)) return { missing: "Total experience (years)" };
      if (wanted <= Number(profile.totalYears)) return null;
      const option = pickOption(options, "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  // The agent applies from the company's own careers page, so that is the true answer.
  { id: "how_heard", test: /how did you (?:first )?(?:hear|learn|find out|come across|find|discover|get to know)|where did you (?:first )?(?:hear|find|see|learn)|source of (?:your )?application|referral source/i,
    resolve: ({ options }) => {
      if (!options.length) return { answer: HOW_HEARD };
      const hit = howHeardOption(options);
      return hit ? { answer: hit } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "university", test: /^(?:name of (?:your )?)?(?:university|college|institution)(?: name| attended)?\b|which (?:university|college)|where did you (?:study|graduate)/i,
    resolve: ({ profile }) => (has(profile.university) ? { answer: profile.university } : { missing: "University / college" }) },
  { id: "degree", test: /^(?:highest )?(?:degree|qualification|level of education|education level)\b|field of study|^major\b|what (?:is|was) your degree/i,
    resolve: ({ profile }) => (has(profile.degree) ? { answer: profile.degree } : { missing: "Degree and field" }) },
  { id: "graduation_year", test: /graduation (?:year|date)|year of (?:graduation|passing)|(?:when|what year) did you graduate|passing year/i,
    resolve: ({ profile }) => (has(profile.graduationYear) ? { answer: String(profile.graduationYear) } : { missing: "Graduation year" }) },
  { id: "cgpa", test: /\bc?gpa\b|grade point average|degree (?:result|classification|grade)|indicate your result|score degrees/i,
    resolve: ({ profile }) => (has(profile.cgpa) ? { answer: `${profile.cgpa}/10` } : { missing: "CGPA (10-point scale)" }) },
  // A short "strongest language?" comes from your skills; a long one is an essay.
  { id: "strongest_language", test: /(?:strongest|primary|main|preferred|best|favou?rite|most (?:comfortable|proficient|experienced|familiar))\s+(?:programming |coding )?languages?/i,
    resolve: ({ skills = [], question }) => {
      if (question?.type === "long_text") return null;
      const languages = skills.map((skill) => LANGUAGE_OF[String(skill).toLowerCase()]).filter(Boolean);
      const unique = [...new Set(languages)];
      if (!unique.length) return { needsYou: "No programming language in your skills" };
      return { answer: unique.slice(0, 2).join(" / ") };
    } },
  { id: "country_work", test: /(?:which|what) country (?:do|are) you (?:currently )?(?:work|live|reside|based|located)|in which country do you (?:currently )?(?:work|live|reside)|where will you be (?:located|based|working)|where are you (?:currently )?(?:located|based|working) from/i,
    resolve: ({ profile, label }) => {
      if (!has(profile.country)) return { missing: "Country you live in" };
      if (/^where/i.test(label) || /where will you be/i.test(label)) return { answer: [profile.city, profile.country].filter(Boolean).join(", ") };
      return { answer: profile.country };
    } },
  // "Are you based in the UK?" follows from the country you live in (cities: based_in_city).
  { id: "based_in_country", test: /^(?:are you|do you)\s+(?:currently\s+)?(?:based|located|living|residing|live|reside)\s+in\s+(?:the\s+)?[a-z .]+\??$/i,
    resolve: ({ profile, options, label }) => {
      const asked = countryKey(label.replace(/^(?:are you|do you)\s+(?:currently\s+)?(?:based|located|living|residing|live|reside)\s+in\s+/i, ""));
      if (!asked) return null;
      if (!has(profile.country)) return { missing: "Country you live in" };
      const option = pickOption(options, countryKey(profile.country) === asked ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "based_in_city", test: /are you (?:currently )?(?:based|located|living) in|do you (?:currently )?live in|willing to work from (?:our )?(\w+) office/i,
    resolve: ({ profile, label, options }) => {
      const asked = cityKey(label);
      // "What city do you live in?" names no city: let the plain city rule answer it.
      if (!asked) return null;
      if (!has(profile.city)) return { missing: "Current city" };
      const option = pickOption(options, cityKey(profile.city) === asked ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "authorized", test: /(?:eligible|authori[sz]ed|legally (?:able|allowed)|right) to work|work authori[sz]ation|work permit/i,
    resolve: ({ profile, options, job, label }) => {
      const otherCountry = /\b(?:us|usa|u\.s\.?|united states|uk|united kingdom|canada|eu|europe|australia|singapore|germany)\b/i.test(label);
      // "...authorized to work in India?" names the country itself.
      const inIndia = (/\bindia\b/i.test(label) && !otherCountry) || (!otherCountry && /india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|gurugram|gurgaon|noida/i.test(job.location || ""));
      if (!inIndia && job.mode !== "remote") return { needsYou: "Work authorization for a country other than India" };
      if (!inIndia) return { needsYou: "Work authorization for a remote role; the country isn't clear" };
      if (!has(profile.authorizedIndia)) return { missing: "Authorized to work in India?" };
      const option = pickOption(options, yes(profile.authorizedIndia) ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  // "Are you an OCI cardholder (holding a foreign passport)?" An Indian passport
  // holder can't be one, so "no" follows from your nationality; anyone else answers it.
  { id: "oci", test: /\bOCI\b|overseas citizen(?:ship)? of india/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.nationality)) return { missing: "Nationality (passport country)" };
      if (!/^\s*india(n)?\s*$/i.test(profile.nationality)) return { needsYou: "OCI status depends on your passport" };
      const option = pickOption(options, "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "sponsorship", test: /sponsor|visa|immigration/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.needsSponsorship)) return { missing: "Need visa sponsorship?" };
      const option = pickOption(options, yes(profile.needsSponsorship) ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  // "Have you previously worked at X" / "Are you currently an employee at X" follow from your employer list.
  { id: "worked_here", test: /(?:previously|ever|currently|before) (?:been )?(?:worked|employed|an employee|a contractor|employee or contractor)|(?:current|former|past) employee/i,
    resolve: ({ profile, options, job, label }) => {
      if (!has(profile.pastEmployers) && !has(profile.currentCompany)) return { missing: "Companies you've worked at" };
      if (!has(profile.pastEmployers)) return { missing: "Companies you've worked at (past employers)" };
      const company = String(job.company || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
      const mentions = String(label).toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (!company || !mentions.includes(company.slice(0, 6))) return { needsYou: "Asks about an employer we couldn't identify" };
      const worked = employers(profile).some((name) => name.includes(company) || company.includes(name));
      const option = pickOption(options, worked ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "notice", test: /notice period|earliest (?:by when |date )?(?:you )?can (?:you )?(?:join|start)|how (?:soon|quickly) (?:can|could|would) you (?:be able to )?(?:join|start)|earliest (?:start|joining) date|when can you (?:join|start)|when (?:are|would) you (?:be )?available to (?:start|join)|(?:availability|available) to (?:start|join)/i, resolve: ({ profile }) => (has(profile.noticeDays) ? { answer: Number(profile.noticeDays) === 0 ? "Immediate" : `${profile.noticeDays} days` } : { missing: "Notice period" }) },
  { id: "current_ctc", test: /current (?:total )?(?:annual |yearly )?(?:ctc|salary|compensation|package|pay)|current annual|present (?:ctc|salary)/i, resolve: ({ profile }) => (has(profile.currentCtcLpa) ? { answer: `${profile.currentCtcLpa} LPA` } : { missing: "Current CTC" }) },
  { id: "expected_ctc", test: /(?:expected|desired) (?:total )?(?:annual |yearly )?(?:ctc|salary|compensation|package|pay)|salary expectation/i, resolve: ({ profile }) => (has(profile.expectedCtcLpa) ? { answer: `${profile.expectedCtcLpa} LPA` } : { missing: "Expected CTC" }) },
  { id: "years", test: /duration of (?:your )?(?:relevant |total )?(?:work )?experience|experience \(in years\)|years of (?:professional |relevant |total )?experience|how many years|total experience/i, resolve: ({ profile }) => (has(profile.totalYears) ? { answer: String(profile.totalYears) } : { missing: "Total experience (years)" }) },
  { id: "relocate", test: /relocat/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.willingToRelocate)) return { missing: "Willing to relocate?" };
      const option = pickOption(options, yes(profile.willingToRelocate) ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  // "This role requires you to be in Bengaluru. Are you okay with that?",
  // "Comfortable working from office 3 days a week (Pune)?": yes when you live
  // there, or said you'd relocate. Otherwise the answer stays yours.
  { id: "office_city", test: /(?:requires? you to (?:be|work)|\b(?:comfortable|okay|ok|fine|willing|open)\b.{0,60}\b(?:work(?:ing)?|com(?:e|ing)|office|on[- ]?site|hybrid))/i,
    resolve: ({ profile, options, label }) => {
      const asked = citiesIn(label);
      // Hours and shifts are a different question, whatever city they mention.
      if (!asked.length || /\b(?:hours|shifts?|time ?zones?|night)\b/i.test(label)) return null;
      if (!YES_NO_QUESTION.test(label) && !/\bare you (?:okay|ok|comfortable|fine|willing|open)\b/i.test(label)) return null;
      if (!has(profile.city)) return { missing: "Current city" };
      if (!asked.includes(cityKey(profile.city))) {
        if (!has(profile.willingToRelocate)) return { missing: "Willing to relocate?" };
        if (!yes(profile.willingToRelocate)) return { needsYou: "Asks you to work in a city you don't live in" };
      }
      const option = pickOption(options, "yes");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "over_18", test:/over (?:the age of )?18|at least 18|18 years (?:of age )?or older/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.over18)) return { missing: "Are you 18 or older?" };
      const option = pickOption(options, yes(profile.over18) ? "yes" : "no");
      return option ? { answer: option } : options.length ? { needsYou: "Couldn't match the answer options" } : { answer: yes(profile.over18) ? "checked" : "unchecked" };
    } },
  // Diversity questions: only ever answered with "prefer not to say", or your stated gender.
  // \b: "transgender" is not a question about your gender (30 Nov 2026 it was
  // answered "male"); the diversity rule below declines it.
  { id: "gender", test: /\bgender|pronoun/i,
    resolve: ({ profile, options }) => {
      const choice = profile.gender || "prefer not to say";
      if (choice === "prefer not to say") {
        const option = pickOption(options, "decline");
        return option ? { answer: option } : { needsYou: "No 'prefer not to say' option" };
      }
      const option = options.find((o) => o.toLowerCase().startsWith(choice.toLowerCase()));
      return option ? { answer: option } : options.length ? { needsYou: "Couldn't match the answer options" } : { answer: choice };
    } },
  { id: "diversity", test: /race|ethnic|veteran|disabilit|sexual orientation|transgender|hispanic|latino/i,
    resolve: ({ options, profile, label }) => {
      const option = pickOption(options, "decline");
      if (option) return { answer: option };
      // Veteran status is also a fact: "not a veteran" when you said so.
      if (/veteran/i.test(label) && profile.veteran === "no") {
        const not = options.find((o) => /not a (?:protected )?veteran|^i am not\b|^no\b/i.test(String(o).trim()));
        if (not) return { answer: not };
        if (!options.length) return { answer: "I am not a protected veteran" };
      }
      // A searchable dropdown's choices are only known once it opens: the filler
      // picks its "decline" choice there, and stops if there isn't one.
      if (!options.length) return { answer: "Prefer not to say" };
      return { needsYou: "Diversity question without a 'prefer not to say' option" };
    } },
  // Contact and identity fields; anchored so they only match the field itself.
  { id: "first_name", test: /^(?:preferred\s+)?first\s*name|^given name|^forename/i, resolve: ({ profile }) => (has(profile.fullName) ? { answer: nameParts(profile.fullName).first } : { missing: "Full name" }) },
  { id: "last_name", test: /^(?:please enter your\s+)?(?:preferred\s+)?(?:last\s*name|surname|family name)/i, resolve: ({ profile }) => (has(profile.fullName) && nameParts(profile.fullName).last ? { answer: nameParts(profile.fullName).last } : { missing: "Full name (first and last)" }) },
  { id: "full_name", test: /^(?:full\s+)?name$|^your name|^legal name|^full name/i, resolve: ({ profile }) => (has(profile.fullName) ? { answer: profile.fullName } : { missing: "Full name" }) },
  { id: "email", test: /^(?:personal |work |your |primary )?e-?mail(?: address| id)?\b/i, resolve: ({ profile }) => (has(profile.email) ? { answer: profile.email } : { missing: "Email" }) },
  { id: "phone", test: /^(?:your |primary |mobile |contact )?(?:phone|mobile|contact number|whatsapp|cell)(?: number| no.?)?\b/i, resolve: ({ profile }) => (has(profile.phone) ? { answer: profile.phone } : { missing: "Phone" }) },
  // A long written question that mentions your resume isn't the upload field.
  { id: "resume", test: /resume|\bcv\b|curriculum vitae/i, kind: "file", resolve: ({ resume, question, label }) => (question?.type && question.type !== "file" && label.length > 60 ? null : resume ? { answer: `File: ${resume.name}`, file: true } : { missing: "Resume file" }) },
  { id: "cover_letter", test: /cover letter/i, resolve: () => ({ needsYou: "Cover letter" }) },
  { id: "linkedin", test: /linked\s*in/i, resolve: ({ profile }) => (has(profile.linkedin) ? { answer: profile.linkedin } : { missing: "LinkedIn URL" }) },
  { id: "github", test: /git\s*hub/i, resolve: ({ profile }) => (has(profile.github) ? { answer: profile.github } : { missing: "GitHub URL" }) },
  { id: "portfolio", test: /portfolio|personal (?:web)?site|^website/i, resolve: ({ profile }) => (has(profile.portfolio) ? { answer: profile.portfolio } : { missing: "Portfolio / website" }) },
  { id: "current_company", test: /current (?:company|employer|organi[sz]ation)|present employer/i, resolve: ({ profile }) => (has(profile.currentCompany) ? { answer: profile.currentCompany } : { missing: "Current company" }) },
  { id: "current_title", test: /current (?:job )?(?:title|role|designation|position)/i, resolve: ({ profile }) => (has(profile.currentTitle) ? { answer: profile.currentTitle } : { missing: "Current job title" }) },
  { id: "postal", test: /zip|postal|post\s*code|pin\s*code/i, resolve: ({ profile }) => (has(profile.postalCode) ? { answer: profile.postalCode } : { missing: "Postal / PIN code" }) },
  { id: "residence", test: /country (?:of|\/|or) (?:place of )?residence|place of residence|where do you (?:currently )?live|residing country|^country$/i, resolve: ({ profile }) => (has(profile.country) ? { answer: profile.country } : { missing: "Country you live in" }) },
  { id: "passport", test: /passport|citizenship|nationality/i, resolve: ({ profile }) => (has(profile.nationality) ? { answer: profile.nationality } : { missing: "Nationality (passport country)" }) },
  { id: "city", test: /^(?:current )?(?:city|location)\b|where are you (?:currently )?(?:located|based)\?*$|current location|(?:what|which) city (?:do you|are you)/i, resolve: ({ profile }) => (has(profile.city) ? { answer: profile.city } : { missing: "Current city" }) },
  { id: "address", test: /^address/i, resolve: ({ profile }) => (has(profile.city) ? { answer: [profile.city, profile.country].filter(Boolean).join(", ") } : { missing: "Current city" }) },
  // "Are you based in Bangalore?" follows from your city.
];

// A "label" that is only a dropdown's placeholder says nothing about the question.
const PLACEHOLDER_LABEL = /^(?:select|choose|pick|please (?:select|choose)|select an? (?:option|answer)|--+)\W*$/i;

// "Have you resigned from your current employer?" is a yes/no question, never
// answered with a stored fact (seen live: it matched the current-company rule).
const YES_NO_QUESTION = /^(?:have|has|are|is|do|does|did|will|would|can|could|were|was|shall|should)\b/i;
const FACT_RULES = new Set(["first_name", "last_name", "full_name", "email", "phone", "linkedin", "github", "portfolio", "current_company", "current_title", "postal", "residence", "passport", "city", "address", "years", "current_ctc", "expected_ctc", "notice"]);

// "1-3 years" -> [1, 3]; "30 days or less" -> [-inf, 30]; "5+" -> [5, inf]; "Immediately" -> [0, 0].
function numericRange(text) {
  const t = String(text).toLowerCase().replace(/,/g, "").trim();
  const num = "(\\d+(?:\\.\\d+)?)";
  let m;
  if (/^(?:immediate|right away|asap)/.test(t)) return [0, 0];
  if ((m = t.match(new RegExp(`${num}\\s*(?:-|–|—|to)\\s*${num}`)))) return [Number(m[1]), Number(m[2])];
  if ((m = t.match(new RegExp(`(?:less than|fewer than|under|below|<)\\s*${num}`)))) return [-Infinity, Number(m[1]) - 1e-9];
  if ((m = t.match(new RegExp(`(?:up ?to|within|<=|≤)\\s*${num}`))) || (m = t.match(new RegExp(`${num}\\s*[a-z]*\\s*(?:or less|or fewer|or below|and below|and under)`)))) return [-Infinity, Number(m[1])];
  if ((m = t.match(new RegExp(`(?:more than|greater than|over|above|>)\\s*${num}`)))) return [Number(m[1]) + 1e-9, Infinity];
  if ((m = t.match(new RegExp(`${num}\\s*\\+`))) || (m = t.match(new RegExp(`(?:at least|minimum|>=|≥)\\s*${num}`))) || (m = t.match(new RegExp(`${num}\\s*[a-z]*\\s*(?:or more|and above|or above|and more|plus)`)))) return [Number(m[1]), Infinity];
  if ((m = t.match(new RegExp(`^${num}\\b`)))) return [Number(m[1]), Number(m[1])];
  return null;
}

// The choice whose range holds the number, the tightest one: 1.8 years -> "1-3
// years", a 30-day notice -> "30 days or less" (not "90 days or less"). Never rounds:
// 1.8 against "1", "2", "3" matches nothing.
// unitDays: the value is in days and choices may say weeks or months ("Within 1
// month" holds a 30-day notice).
function numericOption(options = [], value, { unitDays = false } = {}) {
  if (!Number.isFinite(value)) return null;
  // Tightest fit: a range's width; "N or less" by how close N is (30 days -> "Within
  // 1 month", not "1-2 months"); "N or more" only when nothing else fits.
  const span = (r) => (Number.isFinite(r[0]) && Number.isFinite(r[1]) ? r[1] - r[0] : Number.isFinite(r[1]) ? r[1] - value : 1e6 + value - r[0]);
  const inDays = (option, range) => {
    if (!range || !unitDays) return range;
    const factor = /week/i.test(option) ? 7 : /month/i.test(option) ? 30 : /year/i.test(option) ? 365 : 1;
    return range.map((bound) => bound * factor);
  };
  const fits = options.map((option) => ({ option, range: inDays(option, numericRange(option)) })).filter(({ range }) => range && value >= range[0] && value <= range[1]);
  fits.sort((a, b) => span(a.range) - span(b.range));
  return fits[0]?.option ?? null;
}

const DEMONYMS = { india: "indian", "united states": "american", "united kingdom": "british", canada: "canadian", australia: "australian", germany: "german", singapore: "singaporean" };

// The number in a stored answer: "1.8" -> 1.8, "30 days" -> 30, "Immediate" -> 0.
const numberIn = (answer) => (/^immediate/i.test(String(answer)) ? 0 : Number((String(answer).match(/\d+(?:\.\d+)?/) || [])[0]));

// Pay in lakhs a year (16 LPA) against a form's ranges: in lakhs ("10-15 LPA") or
// in rupees ("16,00,000 to 20,00,000 per year"). Other currencies are never
// converted: a dollar range is yours to answer.
function salaryOption(options = [], lpa) {
  if (!Number.isFinite(lpa) || !options.length) return null;
  if (options.some((option) => /[$€£]|\b(?:usd|eur|gbp|aud|cad|sgd)\b|\d\s*k\b/i.test(option))) return null;
  const inLakhs = options.some((option) => /\b(?:lpa|lakhs?|lacs?)\b/i.test(option));
  const inRupees = options.some((option) => /\d{1,2},\d{2},\d{3}|\d{6,}/.test(option));
  if (inLakhs === inRupees) return null; // neither, or a mix: unsure
  return numericOption(options, inLakhs ? lpa : lpa * 100000);
}

// question: { label, required, type, options[] }
function classifyQuestion(question, ctx) {
  const label = String(question.label || "").replace(/\s+/g, " ").trim();
  const options = question.options || [];
  const base = { label, required: Boolean(question.required), type: question.type, options };

  // Never answered from a fact or the answer bank: nobody knows what it asks.
  if (PLACEHOLDER_LABEL.test(label)) return { ...base, status: question.required ? "needs_you" : "optional_skip", source: "none", need: "The form doesn't say what this field asks" };

  const banked = ctx.answerBank.get(questionKey(label));
  if (banked) return { ...base, status: "answered", source: "answer bank", answer: banked };

  for (const rule of RULES) {
    if (!rule.test.test(label)) continue;
    // A yes/no question about a fact ("Have you resigned from your current employer?",
    // "Do you have 3+ years of experience?") isn't answered with the fact itself.
    if (FACT_RULES.has(rule.id) && YES_NO_QUESTION.test(label)) continue;
    const result = rule.resolve({ ...ctx, label, options, question });
    if (!result) continue;
    // Pay: the choice whose range holds your figure ("16,00,000 to 20,00,000 per year").
    if (result.answer !== undefined && options.length && (rule.id === "current_ctc" || rule.id === "expected_ctc")
        && !options.some((option) => option.toLowerCase() === String(result.answer).toLowerCase())) {
      const ranged = salaryOption(options, numberIn(result.answer));
      if (ranged) result.answer = ranged;
    }
    // A country asked as a nationality: "India" is the choice "Indian".
    if (result.answer !== undefined && options.length && (rule.id === "passport" || rule.id === "residence")
        && !options.some((option) => option.toLowerCase() === String(result.answer).toLowerCase())) {
      const people = DEMONYMS[String(result.answer).trim().toLowerCase()];
      const hit = people && options.find((option) => option.trim().toLowerCase() === people);
      if (hit) result.answer = hit;
    }
    // Years and notice: the choice whose range holds your number ("1-3 years").
    if (result.answer !== undefined && options.length && (rule.id === "years" || rule.id === "notice")
        && !options.some((option) => option.toLowerCase() === String(result.answer).toLowerCase())) {
      const ranged = numericOption(options, numberIn(result.answer), { unitDays: rule.id === "notice" });
      if (ranged) result.answer = ranged;
    }
    // A stored fact that isn't one of the form's choices ("30 days" for a YES/NO
    // question) is never forced into an option.
    if (result.answer !== undefined && options.length && question.type !== "file" && !result.file
        && !options.some((option) => option.toLowerCase() === String(result.answer).toLowerCase())) {
      return { ...base, status: question.required ? "needs_you" : "optional_skip", source: rule.id, need: "Your stored answer doesn't match this question's options" };
    }
    if (result.answer !== undefined) return { ...base, status: "answered", source: `profile (${rule.id.replace(/_/g, " ")})`, answer: result.answer };
    if (result.missing) return { ...base, status: question.required ? "missing_fact" : "optional_skip", source: "profile", need: result.missing };
    return { ...base, status: question.required ? "needs_you" : "optional_skip", source: rule.id, need: result.needsYou };
  }
  return { ...base, status: question.required ? "needs_you" : "optional_skip", source: "none", need: "Not covered by your profile or answer bank" };
}

function classifyForm(questions, ctx) {
  const items = questions.map((q) => classifyQuestion(q, ctx));
  const blocking = items.filter((item) => item.status === "missing_fact" || item.status === "needs_you");
  return {
    items,
    ready: blocking.length === 0,
    missingFacts: [...new Set(items.filter((i) => i.status === "missing_fact").map((i) => i.need))],
    needsYou: items.filter((i) => i.status === "needs_you").map((i) => i.label),
    answered: items.filter((i) => i.status === "answered").length,
    optionalSkipped: items.filter((i) => i.status === "optional_skip").length,
  };
}

module.exports = { HOW_HEARD, PLACEHOLDER_LABEL, RULES, classifyForm, classifyQuestion, howHeardOption, nameParts, numberIn, numericOption, pickOption, salaryOption };
