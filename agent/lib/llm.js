"use strict";

const { request, sleep } = require("./util");

// Optional AI screen of the top matches. Two providers:
//  - "openrouter": OpenRouter free models (no cost; ~20 requests/min, 50/day
//    unless the account ever bought credits), via plain HTTP.
//  - "anthropic": Claude via the official SDK (paid).
// Verdicts are cached per job, so every job is checked at most once.

const VERDICT_SCHEMA = {
  type: "object",
  properties: {
    india_eligible: {
      type: "string",
      enum: ["yes", "no", "unclear"],
      description: "Can a candidate living in India be hired for this role as posted?",
    },
    work_mode: { type: "string", enum: ["remote", "hybrid", "onsite", "unclear"] },
    min_years: {
      type: "integer",
      description: "Minimum years of professional experience the posting requires; -1 if not stated.",
    },
    seniority: { type: "string", enum: ["intern", "junior", "mid", "senior", "lead", "unclear"] },
    fit: {
      type: "string",
      enum: ["strong", "ok", "weak"],
      description: "How well the role fits the candidate profile.",
    },
    reason: { type: "string", description: "One short sentence explaining the most important factor." },
  },
  required: ["india_eligible", "work_mode", "min_years", "seniority", "fit", "reason"],
  additionalProperties: false,
};

function buildSystemPrompt(profile) {
  const cities = [...new Set([...profile.location.hybrid.cities, ...profile.location.onsite.cities])];
  return [
    "You screen job postings for one job seeker based in India and return a structured verdict.",
    "Judge only from the posting text. Hiring restrictions often hide in the body: work authorization,",
    "required residency or time zone, payroll countries, or 'remote (US)' style scoping. A remote role",
    "with no stated restriction from a company that hires globally is 'yes'; if the text is silent and",
    "the company appears to hire only in one foreign country, answer 'unclear' rather than guessing.",
    "",
    "Candidate profile:",
    `- Target roles: ${[...profile.roles.families, ...profile.roles.titleKeywords].join(", ")}`,
    `- Experience: ${profile.experience.years} years; can stretch to roles asking up to ${profile.experience.maxRequiredYears} years`,
    `- Core skills: ${profile.skills.primary.join(", ") || "not specified"}`,
    `- Other skills: ${profile.skills.secondary.join(", ") || "not specified"}`,
    `- Accepts: ${profile.location.remote.accept ? "remote roles open to India" : "no remote roles"}${
      cities.length ? `; hybrid/onsite in ${cities.join(", ")}` : ""
    }`,
    "",
    "fit is 'strong' when role, stack and experience all line up, 'weak' when the role is a poor match",
    "even though it passed basic filters (for example a mostly different stack, or real seniority).",
    "",
    "Reply with only a JSON object with keys: india_eligible (yes|no|unclear), work_mode",
    "(remote|hybrid|onsite|unclear), min_years (integer, -1 if not stated), seniority",
    "(intern|junior|mid|senior|lead|unclear), fit (strong|ok|weak), reason (one sentence).",
  ].join("\n");
}

function jobPrompt(job) {
  return [
    `Title: ${job.title}`,
    `Company: ${job.company}`,
    `Listed location: ${[job.location, ...(job.locations || [])].filter(Boolean).join(" | ") || "not stated"}`,
    `ATS workplace type: ${job.workplaceType || "not stated"}`,
    "",
    "Posting:",
    job.description || "(no description available)",
  ].join("\n");
}

const ENUMS = {
  india_eligible: ["yes", "no", "unclear"],
  work_mode: ["remote", "hybrid", "onsite", "unclear"],
  seniority: ["intern", "junior", "mid", "senior", "lead", "unclear"],
  fit: ["strong", "ok", "weak"],
};

// Free models do not always honor a JSON schema, so parse leniently and
// coerce anything unexpected to the neutral value.
function parseVerdict(text = "") {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in model reply");
  const raw = JSON.parse(text.slice(start, end + 1));
  const verdict = {};
  for (const [key, allowed] of Object.entries(ENUMS)) {
    const value = String(raw[key] ?? "").toLowerCase().trim();
    verdict[key] = allowed.includes(value) ? value : key === "fit" ? "ok" : "unclear";
  }
  const years = Number(raw.min_years);
  verdict.min_years = Number.isFinite(years) && years >= 0 && years <= 20 ? Math.round(years) : null;
  verdict.reason = String(raw.reason || "").slice(0, 240);
  return verdict;
}

// ---- OpenRouter (free) -------------------------------------------------

let freeModelCache = null;
async function freeModels() {
  if (freeModelCache) return freeModelCache;
  const data = await request("https://openrouter.ai/api/v1/models", { timeoutMs: 30000 });
  freeModelCache = (data?.data || [])
    .filter((model) => model.id.endsWith(":free") && Number(model.context_length || 0) >= 32000)
    .map((model) => {
      const params = model.supported_parameters || [];
      return {
        id: model.id,
        structured: params.includes("structured_outputs"),
        jsonMode: params.includes("response_format"),
        context: Number(model.context_length || 0),
      };
    })
    // Prefer models that enforce our schema, then larger context windows.
    .sort((a, b) => Number(b.structured) - Number(a.structured) || Number(b.jsonMode) - Number(a.jsonMode) || b.context - a.context);
  return freeModelCache;
}

async function openRouterCandidates(profile) {
  if (profile.llm.model && profile.llm.model !== "auto-free") {
    const known = (await freeModels().catch(() => [])).find((model) => model.id === profile.llm.model);
    return [known || { id: profile.llm.model, structured: false, jsonMode: true }];
  }
  return (await freeModels()).slice(0, 4);
}

async function callOpenRouter(model, system, user) {
  const body = {
    model: model.id,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: 0,
    max_tokens: 800,
  };
  if (model.structured) {
    body.response_format = { type: "json_schema", json_schema: { name: "job_verdict", strict: true, schema: VERDICT_SCHEMA } };
  } else if (model.jsonMode) {
    body.response_format = { type: "json_object" };
  }
  const data = await request("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    timeoutMs: 90000,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "X-Title": "NextOffer personal job agent",
    },
    body: JSON.stringify(body),
  });
  if (data?.error) throw Object.assign(new Error(data.error.message || "OpenRouter error"), { status: data.error.code });
  return data?.choices?.[0]?.message?.content || "";
}

// ---- Anthropic (paid) ---------------------------------------------------

function anthropicClient() {
  const sdk = require("@anthropic-ai/sdk");
  const Anthropic = sdk.default || sdk;
  return { Anthropic, client: new Anthropic() };
}

async function callAnthropic(client, profile, system, user) {
  const response = await client.beta.messages.create({
    model: profile.llm.model,
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    output_config: { effort: profile.llm.effort, format: { type: "json_schema", schema: VERDICT_SCHEMA } },
    messages: [{ role: "user", content: user }],
  });
  if (response.stop_reason === "refusal") throw new Error("Model declined");
  const text = response.content.find((block) => block.type === "text")?.text;
  if (!text) throw new Error(`No text block (stop_reason ${response.stop_reason})`);
  return { text, model: response.model || profile.llm.model };
}

// ---- Shared driver --------------------------------------------------------

function checkedToday(db, provider) {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  return db
    .prepare("SELECT COUNT(*) AS n FROM jobs WHERE llm_checked_at >= ? AND llm_model LIKE ?")
    .get(since.toISOString(), `${provider}:%`).n;
}

function providerOf(profile) {
  if (profile.llm.provider) return profile.llm.provider;
  if (process.env.OPENROUTER_API_KEY) return "openrouter";
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "anthropic";
  return null;
}

async function verifyJobs(db, evaluations, profile, { log = console.log } = {}) {
  if (!profile.llm.enabled) return { skipped: "disabled in profile" };
  const provider = providerOf(profile);
  if (provider === "openrouter" && !process.env.OPENROUTER_API_KEY) return { skipped: "OPENROUTER_API_KEY not set" };
  if (provider === "anthropic" && !(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)) {
    return { skipped: "ANTHROPIC_API_KEY not set" };
  }
  if (!provider) return { skipped: "no OPENROUTER_API_KEY or ANTHROPIC_API_KEY in .env" };

  const remainingToday = Math.max(0, profile.llm.maxPerDay - checkedToday(db, provider));
  const pending = evaluations
    .filter((item) => !item.job.llm && item.job.description)
    .slice(0, Math.min(profile.llm.maxJobsPerRun, remainingToday));
  if (!pending.length) return { checked: 0, skipped: remainingToday ? undefined : `daily limit of ${profile.llm.maxPerDay} reached` };

  const system = buildSystemPrompt(profile);
  const save = db.prepare("UPDATE jobs SET llm_json = ?, llm_model = ?, llm_checked_at = ? WHERE id = ?");
  const stats = { checked: 0, failed: 0 };
  let models = [];
  let anthropic = null;
  if (provider === "openrouter") {
    models = await openRouterCandidates(profile);
    if (!models.length) return { skipped: "no free OpenRouter models available right now" };
    log(`AI check (OpenRouter free: ${models[0].id}) on ${pending.length} top matches, ${remainingToday} left today...`);
  } else {
    anthropic = anthropicClient();
    log(`AI check (${profile.llm.model}) on ${pending.length} top matches...`);
  }

  // Sequential and paced: free tiers allow ~20 requests/minute.
  for (const item of pending) {
    const started = Date.now();
    try {
      let text;
      let model;
      if (provider === "openrouter") {
        let lastError;
        for (const candidate of models) {
          try {
            text = await callOpenRouter(candidate, system, jobPrompt(item.job));
            model = candidate.id;
            break;
          } catch (error) {
            lastError = error;
            if (error.status === 401 || error.status === 402) throw error;
            // 429 / provider errors: fall through to the next free model.
          }
        }
        if (!text) throw lastError || new Error("All free models failed");
      } else {
        ({ text, model } = await callAnthropic(anthropic.client, profile, system, jobPrompt(item.job)));
      }
      const verdict = parseVerdict(text);
      save.run(JSON.stringify(verdict), `${provider}:${model}`, new Date().toISOString(), item.job.id);
      item.job.llm = verdict;
      stats.checked += 1;
    } catch (error) {
      stats.failed += 1;
      // Bad key or no credit will fail every remaining call, so stop early.
      if (error.status === 401 || error.status === 402) {
        log(`AI check stopped: ${error.message}`);
        break;
      }
      if (stats.failed <= 3) log(`  AI check failed for ${item.job.title}: ${error.message}`);
      if (stats.failed >= 6 && stats.checked === 0) {
        log("AI check stopped after repeated failures.");
        break;
      }
    }
    const wait = profile.llm.minIntervalMs - (Date.now() - started);
    if (wait > 0) await sleep(wait);
  }

  log(`AI check: ${stats.checked} checked, ${stats.failed} failed`);
  return stats;
}

module.exports = { VERDICT_SCHEMA, buildSystemPrompt, parseVerdict, verifyJobs };
