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

function cityKey(text = "") {
  const normalized = ` ${String(text).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return Object.entries(INDIA_CITIES).find(([, aliases]) => aliases.some((alias) => normalized.includes(` ${alias} `)))?.[0] || null;
}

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
const RULES = [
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
  { id: "notice", test: /notice period|how soon can you (?:join|start)|earliest (?:start|joining) date|when can you (?:join|start)/i, resolve: ({ profile }) => (has(profile.noticeDays) ? { answer: Number(profile.noticeDays) === 0 ? "Immediate" : `${profile.noticeDays} days` } : { missing: "Notice period" }) },
  { id: "current_ctc", test: /current (?:ctc|salary|compensation|annual|package)|present (?:ctc|salary)/i, resolve: ({ profile }) => (has(profile.currentCtcLpa) ? { answer: `${profile.currentCtcLpa} LPA` } : { missing: "Current CTC" }) },
  { id: "expected_ctc", test: /expected (?:ctc|salary|compensation|package)|salary expectation|desired (?:salary|compensation)/i, resolve: ({ profile }) => (has(profile.expectedCtcLpa) ? { answer: `${profile.expectedCtcLpa} LPA` } : { missing: "Expected CTC" }) },
  { id: "years", test: /years of (?:professional |relevant |total )?experience|how many years|total experience/i, resolve: ({ profile }) => (has(profile.totalYears) ? { answer: String(profile.totalYears) } : { missing: "Total experience (years)" }) },
  { id: "relocate", test: /relocat/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.willingToRelocate)) return { missing: "Willing to relocate?" };
      const option = pickOption(options, yes(profile.willingToRelocate) ? "yes" : "no");
      return option ? { answer: option } : { needsYou: "Couldn't match the answer options" };
    } },
  { id: "over_18", test: /over (?:the age of )?18|at least 18|18 years (?:of age )?or older/i,
    resolve: ({ profile, options }) => {
      if (!has(profile.over18)) return { missing: "Are you 18 or older?" };
      const option = pickOption(options, yes(profile.over18) ? "yes" : "no");
      return option ? { answer: option } : options.length ? { needsYou: "Couldn't match the answer options" } : { answer: yes(profile.over18) ? "checked" : "unchecked" };
    } },
  // Diversity questions: only ever answered with "prefer not to say", or your stated gender.
  { id: "gender", test: /gender|pronoun/i,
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
    resolve: ({ options }) => {
      const option = pickOption(options, "decline");
      return option ? { answer: option } : { needsYou: "Diversity question without a 'prefer not to say' option" };
    } },
  // Contact and identity fields; anchored so they only match the field itself.
  { id: "first_name", test: /^(?:preferred\s+)?first\s*name|^given name|^forename/i, resolve: ({ profile }) => (has(profile.fullName) ? { answer: nameParts(profile.fullName).first } : { missing: "Full name" }) },
  { id: "last_name", test: /^(?:please enter your\s+)?(?:preferred\s+)?(?:last\s*name|surname|family name)/i, resolve: ({ profile }) => (has(profile.fullName) && nameParts(profile.fullName).last ? { answer: nameParts(profile.fullName).last } : { missing: "Full name (first and last)" }) },
  { id: "full_name", test: /^(?:full\s+)?name$|^your name|^legal name|^full name/i, resolve: ({ profile }) => (has(profile.fullName) ? { answer: profile.fullName } : { missing: "Full name" }) },
  { id: "email", test: /^(?:personal |work |your |primary )?e-?mail(?: address| id)?\b/i, resolve: ({ profile }) => (has(profile.email) ? { answer: profile.email } : { missing: "Email" }) },
  { id: "phone", test: /^(?:your |primary |mobile |contact )?(?:phone|mobile|contact number|whatsapp|cell)(?: number| no.?)?\b/i, resolve: ({ profile }) => (has(profile.phone) ? { answer: profile.phone } : { missing: "Phone" }) },
  { id: "resume", test: /resume|\bcv\b|curriculum vitae/i, kind: "file", resolve: ({ resume }) => (resume ? { answer: `File: ${resume.name}`, file: true } : { missing: "Resume file" }) },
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
    const result = rule.resolve({ ...ctx, label, options });
    if (!result) continue;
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

module.exports = { PLACEHOLDER_LABEL, RULES, classifyForm, classifyQuestion, nameParts, pickOption };
