"use strict";

// Writes answers to a form's open questions ("Tell us about your experience
// working remotely", "Why are you interested in this role?") from the person's
// own resume and profile, with a free AI model. On 26 Nov 2026 such questions
// held 9 of one person's 13 waiting applications.
//
// Grounded by design:
//  - The model sees only the person's resume, profile facts and the job posting,
//    and may use nothing else. A question that needs a fact it wasn't given comes
//    back as "needs you" (needs_person), never as a guess.
//  - Personal facts are never asked of it at all (dates, pay, visa, grades,
//    links, identity): those stay with the person.
//  - A form that asks for answers in your own words / without AI gets no AI answer.
//
// Providers, free tiers, first one configured wins:
//   GEMINI_API_KEY      Google AI Studio  (GEMINI_MODEL, default gemini-flash-latest, falling
//                       back to gemini-flash-lite-latest: aliases, so a retired model never breaks it.
//                       Seen 26 Nov 2026: gemini-2.5-flash "no longer available to new users".)
//   GROQ_API_KEY        Groq              (GROQ_MODEL, default llama-3.3-70b-versatile)
//   OPENROUTER_API_KEY  OpenRouter        (OPENROUTER_MODEL, a ":free" model)

const PERSONAL_FACT = /salary|ctc|compensation|pay\b|notice|visa|sponsor|authori[sz]|relocat|\bdate\b|when can you|earliest|start(?:ing)? date|(?:employment|career) gaps?|gaps? in (?:your )?(?:employment|work|career|resume)|gender|pronoun|race|ethnic|veteran|disab|criminal|convict|\bage\b|birth|citizen|nationality|passport|referen|referr|video|loom|youtube|\burl\b|\blink\b|phone|e-?mail|address|c?gpa|grade|percentage|marks|\bscore|password|social security|aadhaar|\bpan\b|bank|signature|full name/i;
// "Please use only your own words... the use of AI will disqualify you." Only an
// instruction about how to answer counts: a question that merely mentions AI
// ("tell us about something you've built on LLMs; AI-assisted coding doesn't
// count", seen 30 Nov 2026) used to switch the writer off for the whole form.
const NO_AI_PLEDGE = /own words|without (?:the )?(?:use of |using |help of |assistance (?:of|from) )?(?:any )?(?:ai|chatgpt|generative)\b|(?:do not|don'?t|refrain from) (?:use|using) (?:any )?(?:ai|chatgpt|generative|llms?)\b|\bno (?:ai|chatgpt) (?:tools?|assistance|help|answers?|responses?)\b|use of (?:ai|generative|chatgpt|llms?)\b.{0,100}\b(?:disqualif|reject|not (?:be )?(?:allowed|permitted|accepted|tolerated|considered)|prohibit)|(?:answers?|responses?|applications?|submissions?)\b.{0,80}\b(?:ai|chatgpt|llm)[- ](?:generated|written|assisted)|\b(?:ai|chatgpt|llm)[- ](?:generated|written|assisted) (?:answers?|responses?|applications?|submissions?|content|text)|plagiari/i;

const SYSTEM = [
  "You answer job application questions for one candidate, in the first person, as the candidate.",
  "Rules:",
  "- Use ONLY facts from CANDIDATE, RESUME and JOB below. Never invent employers, titles, dates, numbers, degrees,",
  "  certifications, projects, tools, people or experiences, and never claim a skill the resume doesn't show.",
  "- If a truthful answer needs a fact that isn't there (a personal circumstance, a preference, a date, a yes/no about",
  "  the candidate's life), set needs_person to true and leave answer empty.",
  "- A yes/no question about experience: answer Yes only when the resume clearly shows it; otherwise needs_person.",
  "- If CHOICES are given, the answer must be exactly one of them, copied character for character.",
  "- Plain and specific, no cliches, no flattery, no exclamation marks, no markdown. A short question gets one",
  "  sentence; an open question 60 to 120 words unless it asks for a length.",
  'Reply with only JSON: {"answer": "...", "needs_person": false}',
].join("\n");

function providerFrom(env = process.env) {
  if (env.GEMINI_API_KEY) return { name: "gemini", model: env.GEMINI_MODEL || "gemini-flash-latest", fallbacks: ["gemini-flash-lite-latest"] };
  if (env.GROQ_API_KEY) return { name: "groq", model: env.GROQ_MODEL || "llama-3.3-70b-versatile" };
  if (env.OPENROUTER_API_KEY) return { name: "openrouter", model: env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free" };
  return null;
}

// A model that doesn't answer in time counts as busy (503): the next one is tried.
async function callModel(provider, system, user, options = {}) {
  try {
    return await callModelOnce(provider, system, user, options);
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") throw Object.assign(new Error(`${provider.model} took too long`), { status: 503, timedOut: true });
    throw error;
  }
}

async function callModelOnce(provider, system, user, { env = process.env, fetchImpl = fetch, timeoutMs = 25000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  if (provider.name === "gemini") {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`, {
      signal,
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`Gemini answered ${res.status}: ${data.error?.message || ""}`.trim()), { status: res.status });
    return (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("");
  }
  const url = provider.name === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions";
  const key = provider.name === "groq" ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY;
  const res = await fetchImpl(url, {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: provider.model, temperature: 0.3, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`${provider.name} answered ${res.status}: ${data.error?.message || ""}`.trim()), { status: res.status });
  return data.choices?.[0]?.message?.content || "";
}

function parseReply(text) {
  const json = String(text || "").match(/\{[\s\S]*\}/);
  if (!json) return null;
  try {
    return JSON.parse(json[0]);
  } catch (_) {
    return null;
  }
}

// May the AI be asked this at all?
function eligible(question) {
  const label = String(question.label || "");
  if (!label || PERSONAL_FACT.test(label)) return false;
  if (question.type === "file" || question.type === "checkbox") return false;
  // A choice question only when it's about experience ("Do you have experience with microservices?").
  if (question.type === "choice" || question.options?.length) return /experience|worked with|familiar|used\b|knowledge of|proficien/i.test(label);
  return question.type === "text" || question.type === "long_text";
}

// The pledge can be a checkbox's own text (an option), not only a question.
const formForbidsAi = (questions = []) => questions.some((q) => NO_AI_PLEDGE.test([q.label, ...(q.options || [])].join(" ")));

// Answers worth reusing on other forms: not about this company in particular.
function reusable(question, company) {
  const label = String(question.label || "").toLowerCase();
  const name = String(company || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)[0];
  if (name && label.includes(name)) return false;
  return !/\bwhy\b.*\b(?:us|our|join|company|this (?:role|position|team|job))\b|interest(?:ed)? in (?:this|the|our)/i.test(label);
}

// Contact details never leave: the answers don't need them, and free tiers may keep prompts.
const withoutContacts = (text) =>
  String(text || "")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\bhttps?:\/\/\S+|\b(?:www\.)?(?:linkedin|github)\.com\/\S*/gi, "[link]")
    .replace(/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?){2,4}\d{2,5}/g, (match) => (match.replace(/\D/g, "").length >= 10 ? "[phone]" : match));

// facts: { profile, skills, resumeText, job: { title, company, description } }
// Returns { answer, provider } or { needsPerson: true, why }.
async function writeAnswer(question, facts, { env = process.env, fetchImpl = fetch, provider = providerFrom(env), retryPauseMs = 6000 } = {}) {
  if (!provider) return { needsPerson: true, why: "No AI key set (GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY)" };
  if (!eligible(question)) return { needsPerson: true, why: "A personal fact: only you can answer it" };
  if (!facts.resumeText) return { needsPerson: true, why: "Your resume's text isn't available" };
  const p = facts.profile || {};
  const user = [
    `JOB: ${facts.job?.title || ""} at ${facts.job?.company || ""}`,
    facts.job?.description ? `JOB POSTING (excerpt):\n${String(facts.job.description).slice(0, 3000)}` : "",
    `CANDIDATE: ${[p.fullName, p.currentTitle && `currently ${p.currentTitle}`, p.currentCompany && `at ${p.currentCompany}`, p.totalYears && `${p.totalYears} years of experience`, p.city, p.country].filter(Boolean).join(", ")}`,
    facts.skills?.length ? `SKILLS: ${facts.skills.join(", ")}` : "",
    `RESUME:\n${withoutContacts(facts.resumeText).slice(0, 6000)}`,
    `QUESTION: ${question.label}`,
    question.options?.length ? `CHOICES: ${question.options.join(" | ")}` : "",
    question.maxLength ? `MAX LENGTH: ${question.maxLength} characters` : "",
  ].filter(Boolean).join("\n\n");
  // Busy or rate-limited (429/503): one more try after a pause. Busy, gone (404) or
  // still limited: the next model in line. Anything else: the question stays with you.
  let reply;
  let used = provider;
  let lastError = null;
  models: for (const model of [provider.model, ...(provider.fallbacks || [])].filter((m, i, all) => m && all.indexOf(m) === i)) {
    used = { ...provider, model };
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        reply = parseReply(await callModel(used, SYSTEM, user, { env, fetchImpl }));
        lastError = null;
        break models;
      } catch (error) {
        lastError = error;
        if (![404, 429, 500, 503].includes(error.status)) break models;
        // Gone, or so slow it timed out: don't wait on it twice.
        if (error.status === 404 || error.timedOut || attempt === 2) continue models;
        await new Promise((resolve) => setTimeout(resolve, retryPauseMs));
      }
    }
  }
  if (lastError) return { needsPerson: true, why: `AI unavailable: ${String(lastError.message).slice(0, 120)}` };
  if (!reply || reply.needs_person || !String(reply.answer || "").trim()) return { needsPerson: true, why: "The AI found nothing in your resume to answer it with" };
  let answer = String(reply.answer).replace(/\s+\n/g, "\n").trim();
  if (question.options?.length) {
    const exact = question.options.find((option) => option.trim().toLowerCase() === answer.toLowerCase());
    if (!exact) return { needsPerson: true, why: "The AI's answer wasn't one of the choices" };
    answer = exact;
  }
  if (question.maxLength && answer.length > question.maxLength) answer = answer.slice(0, question.maxLength).replace(/\s+\S*$/, "");
  return { answer, provider: `${used.name}/${used.model}` };
}

module.exports = { NO_AI_PLEDGE, PERSONAL_FACT, eligible, formForbidsAi, providerFrom, reusable, withoutContacts, writeAnswer };
