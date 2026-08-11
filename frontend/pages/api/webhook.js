const recruiterEngine = require("../../lib/jobEngine");
const { fetchVerifiedIndiaGrowthJobs } = require("../../lib/jobSources");
const { fetchProductCompanyJobs } = require("../../lib/sources/productCompanyRadar");

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function getTelegramToken() {
  const token = process.env.TELEGRAM_TOKEN;

  if (!token) {
    throw new Error("TELEGRAM_TOKEN is not configured.");
  }

  return token;
}

function supabaseHeaders(key, prefer) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function sendTelegramMessage(chatId, text) {
  const token = getTelegramToken();

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || "Telegram sendMessage failed.");
  }
}

async function answerCallbackQuery(callbackQueryId, text) {
  const token = getTelegramToken();

  const response = await fetch(
    `https://api.telegram.org/bot${token}/answerCallbackQuery`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: false,
      }),
    },
  );

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || "Telegram answerCallbackQuery failed.");
  }
}

function readStartToken(text) {
  const match = String(text || "").match(/^\/start(?:@\w+)?\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

function isBareStart(text) {
  return /^\/start(?:@\w+)?\s*$/i.test(String(text || "").trim());
}

function readTokenCandidate(text) {
  const clean = String(text || "").trim();
  return /^[a-zA-Z0-9_-]{16,80}$/.test(clean) ? clean : "";
}

async function readJson(response) {
  return response.json().catch(() => null);
}

async function readTelegramUser(chatId) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(
    `${url}/rest/v1/users?telegram_chat_id=eq.${encodeURIComponent(
      chatId,
    )}&select=id,email,job_role,experience_level,location&limit=1`,
    { headers: supabaseHeaders(key) },
  );
  const users = await readJson(response);

  if (!response.ok) {
    throw new Error(users?.message || "Could not read Telegram user.");
  }

  return users?.[0] || null;
}

async function saveLandingFeedback({ rating, message, page = "telegram", context = {} }) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/landing_feedback`, {
    method: "POST",
    headers: supabaseHeaders(key, "return=minimal"),
    body: JSON.stringify({
      rating,
      message,
      page,
      context,
    }),
  });
  const data = await readJson(response);

  if (!response.ok) {
    throw new Error(data?.message || "Could not save feedback.");
  }
}

async function sendTelegramFeedbackPrompt(chatId, scope = "daily") {
  await sendTelegram(
    chatId,
    "Quick check: did today's jobs look correct for your profile?",
    {
      reply_markup: JSON.stringify({
        inline_keyboard: [
          [
            { text: "Yes", callback_data: `fq:y:${scope}` },
            { text: "No", callback_data: `fq:n:${scope}` },
          ],
        ],
      }),
    },
  );
}

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  FINDWORK_API_KEY: process.env.FINDWORK_API_KEY,
  ADZUNA_APP_ID: process.env.ADZUNA_APP_ID,
  ADZUNA_APP_KEY: process.env.ADZUNA_APP_KEY,

  MAX_JOBS_PER_USER: 5,
  FIRST_RUN_JOBS_PER_USER: 5,
  FIRST_RUN_MIN_JOBS_PER_USER: 3,
  FIRST_RUN_CACHE_SCAN_LIMIT: 8000,
  FIRST_RUN_CACHE_WINDOW_DAYS: 4,
  FIRST_RUN_CACHE_PAGE_SIZE: 1000,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: process.env.CRON_SCHEDULE || "0 8 * * *",
  CRON_TIMEZONE: process.env.CRON_TIMEZONE || "Asia/Kolkata",
  MAX_JOB_AGE_DAYS: 2,
  MAX_FIRST_SEEN_AGE_DAYS: 2,
  ACTIVE_CACHE_WINDOW_HOURS: 36,
  MIN_SCORE: 70,
  SOURCE_COUNT: 4,
  SENT_JOB_TTL_DAYS: 90,

  DEFAULT_KEYWORDS: [
    "node",
    "node.js",
    "nodejs",
    "backend",
    "backend engineer",
    "typescript",
    "javascript",
    "api",
    "software engineer",
    "full stack",
    "fullstack",
    "express",
    "nestjs",
    "microservices",
  ],

  GREENHOUSE_BOARDS: [
    "stripe",
    "notion",
    "linear",
    "figma",
    "vercel",
    "planetscale",
    "supabase",
    "railway",
    "render",
    "loom",
    "mercury",
    "ramp",
    "arm",
    "latticesemi",
    "sifive",
    "ambiq",
    "onsemi",
    "cirruslogic",
    "silabs",
    "u-blox",
    "particle",
    "blues",
    "tulip",
    "fictiv",
    "tempo-automation",
    "instrumental",
    "samsara",
    "verkada",
    "ouster",
    "luminar",
    "mobileye",
    "andromeda",
    "gecko-robotics",
    "formfactor",
  ],

  ASHBY_BOARDS: [
    "posthog",
    "resend",
    "dub",
    "mintlify",
    "cal.com",
    "trigger.dev",
    "airbyte",
    "clerk",
  ],

  LEVER_BOARDS: [
    "acme",
    "flexport",
    "benchling",
    "gladly",
    "calm",
    "dutchie",
    "faire",
    "openai",
    "anthropic",
    "scale-ai",
    "huggingface",
    "brex",
    "rippling",
    "lattice",
    "carta",
    "gusto",
    "deel",
    "remote",
    "oyster",
    "loom",
    "pitch",
    "replit",
    "descript",
    "mercury",
    "ramp",
    "pilot",
    "runway",
    "watershed",
    "pave",
    "merge",
    "finch",
    "census",
    "hightouch",
    "rutter",
    "moov",
    "checkr",
    "persona",
    "alloy",
    "unit",
    "lithic",
    "column",
    "treasury-prime",
    "mainstreet",
    "leapsome",
    "personio",
    "workmotion",
    "remote-com",
    "multiplier",
    "papaya-global",
    "velocity-global",
    "omnipresent",
    "anduril",
    "joby-aviation",
    "relativity-space",
    "astranis",
    "skydio",
    "shield-ai",
    "kitty-hawk",
    "wisk",
    "archer-aviation",
    "beta-technologies",
    "amp-robotics",
    "covariant",
    "nuro",
    "cruise",
    "waymo",
    "zoox",
    "argo-ai",
    "aurora",
    "voltus",
    "stem",
    "sunrun",
    "enphase",
    "span-io",
  ],

  WORKABLE_BOARDS: [
    "whereby",
    "beat",
    "skroutz",
    "taxfix",
    "voi",
    "blinkist",
    "recharge",
    "primer",
    "omnipresent",
    "hopin",
    "phoebe-biomedical",
    "legalzoom",
    "aircall",
    "flo-health",
    "fonoa",
    "learnworlds",
    "talenthr",
    "workable",
    "spendesk",
    "pencil",
    "agora",
    "cloudbeds",
    "transifex",
    "epignosis",
    "wrike",
    "teamtailor",
    "recruitee",
    "personio",
    "factorial",
    "kenjo",
  ],

  BLOCKLIST: [
    "wordpress",
    "shopify",
    "sales",
    "marketing",
    "ios",
    "android",
    ".net",
    "php",
    "customer support",
    "graphic designer",
    "content writer",
    "seo specialist",
    "data entry",
  ],

  REMOTE_KEYWORDS: [
    "remote",
    "worldwide",
    "anywhere",
    "distributed",
    "work from home",
    "remote-first",
    "remote friendly",
    "global",
  ],

  TERM_ALIASES: {
    node: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    "node.js": ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodejs: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodjs: ["node", "node.js", "nodejs", "express", "nestjs"],
    "backend developer": ["backend", "back end", "api", "server", "microservices"],
    "backend engineer": ["backend", "back end", "api", "server", "microservices"],
    javascript: ["javascript", "js", "ecmascript", "react", "next.js"],
    js: ["javascript", "js", "react", "next.js"],
    typescript: ["typescript", "ts", "javascript"],
    ts: ["typescript", "ts", "javascript"],
    python: ["python", "django", "fastapi", "flask"],
    django: ["django", "python", "drf"],
    java: ["java", "spring", "spring boot"],
    go: ["go", "golang"],
    golang: ["go", "golang"],
    aws: ["aws", "amazon web services", "lambda", "ecs", "s3", "cloud"],
    llm: ["llm", "large language model", "ai", "ml", "machine learning", "openai"],
    ai: ["ai", "ml", "machine learning", "llm", "openai"],
    react: ["react", "react.js", "next.js", "frontend"],
    "frontend developer": ["frontend", "front end", "react", "javascript"],
    "frontend engineer": ["frontend", "front end", "react", "javascript"],
    nextjs: ["nextjs", "next.js", "react", "full stack"],
    backend: ["backend", "back end", "api", "server", "node"],
    frontend: ["frontend", "front end", "react", "javascript"],
    fullstack: ["fullstack", "full stack", "frontend", "backend"],
    "full stack": ["full stack", "fullstack", "frontend", "backend"],
    "full stack developer": ["full stack", "fullstack", "frontend", "backend"],
    "full stack engineer": ["full stack", "fullstack", "frontend", "backend"],
    embedded: ["embedded", "embedded systems", "embedded linux", "bare metal", "firmware"],
    firmware: ["firmware", "embedded", "bootloader", "device driver"],
    fpga: ["fpga", "vhdl", "verilog", "rtl", "xilinx", "altera"],
    iot: ["iot", "internet of things", "mqtt", "edge computing", "connected devices"],
    devops: [
      "devops",
      "dev ops",
      "devsecops",
      "platform engineer",
      "infrastructure engineer",
    ],
    sre: ["sre", "site reliability engineer", "reliability engineering"],
    kubernetes: ["kubernetes", "k8s", "kubectl", "helm"],
    terraform: ["terraform", "infrastructure as code", "iac", "pulumi"],
    "c++": ["c++", "cpp", "c plus plus"],
    rtos: ["rtos", "freertos", "zephyr", "threadx", "vxworks"],
  },

  ROLE_ALIASES: {
    "Backend Engineer": ["backend", "back end", "api", "server", "software engineer"],
    "Full Stack Engineer": [
      "full stack",
      "fullstack",
      "software engineer",
      "frontend",
      "backend",
      "react",
      "node",
    ],
    "Frontend Engineer": ["frontend", "front end", "react", "javascript"],
    "DevOps / SRE": ["devops", "sre", "cloud", "infrastructure", "platform"],
    "Data Engineer": ["data engineer", "etl", "pipeline", "sql", "python"],
    "Mobile Developer": ["mobile", "react native", "android", "ios"],
    "Software Engineer": ["software engineer", "software developer", "engineer"],
    "Embedded Engineer": [
      "embedded",
      "firmware",
      "rtos",
      "microcontroller",
      "arm",
      "cortex",
      "bare metal",
      "embedded linux",
      "device driver",
    ],
    "Firmware Engineer": [
      "firmware",
      "embedded",
      "bootloader",
      "rtos",
      "c",
      "c++",
      "arm",
      "stm32",
      "esp32",
    ],
    "FPGA Engineer": ["fpga", "vhdl", "verilog", "rtl", "xilinx", "altera", "intel fpga"],
    "Hardware Engineer": [
      "hardware",
      "pcb",
      "schematic",
      "altium",
      "cadence",
      "signal integrity",
      "emc",
      "rf",
    ],
    "IoT Engineer": [
      "iot",
      "mqtt",
      "embedded",
      "raspberry pi",
      "arduino",
      "edge computing",
      "lorawan",
      "zigbee",
    ],
    "DevOps Engineer": [
      "devops",
      "ci cd",
      "kubernetes",
      "docker",
      "terraform",
      "aws",
      "gcp",
      "azure",
      "helm",
      "jenkins",
      "gitlab ci",
    ],
    SRE: [
      "sre",
      "site reliability",
      "observability",
      "prometheus",
      "grafana",
      "on call",
      "incident",
      "kubernetes",
    ],
    "Data Center Engineer": [
      "data center",
      "datacenter",
      "network engineer",
      "rack",
      "colocation",
      "cabling",
      "power",
      "cooling",
    ],
  },

  GENERIC_PROFILE_TERMS: [
    "backend",
    "backend developer",
    "backend engineer",
    "front end",
    "frontend",
    "frontend developer",
    "frontend engineer",
    "full stack",
    "fullstack",
    "full stack developer",
    "full stack engineer",
    "software developer",
    "software engineer",
    "developer",
    "engineer",
    "devops",
    "devops engineer",
    "sre",
    "data engineer",
    "mobile developer",
    "embedded engineer",
    "firmware engineer",
    "fpga engineer",
    "hardware engineer",
    "iot engineer",
    "data center engineer",
  ],

  ROLE_STACK_HINTS: {
    "Backend Engineer": [
      "api",
      "server",
      "microservices",
      "node",
      "python",
      "java",
      "go",
      "sql",
      "postgres",
      "aws",
    ],
    "Full Stack Engineer": [
      "react",
      "next.js",
      "node",
      "typescript",
      "javascript",
      "api",
      "sql",
    ],
    "Frontend Engineer": ["react", "next.js", "typescript", "javascript", "css"],
    "DevOps / SRE": ["aws", "cloud", "kubernetes", "docker", "terraform", "ci cd"],
    "Data Engineer": ["python", "sql", "etl", "pipeline", "spark", "airflow"],
    "Mobile Developer": ["react native", "android", "ios", "flutter", "swift", "kotlin"],
    "Software Engineer": ["javascript", "typescript", "python", "java", "api", "sql"],
    "Embedded Engineer": [
      "c",
      "c++",
      "rtos",
      "arm",
      "linux",
      "microcontroller",
      "uart",
      "spi",
      "i2c",
      "can bus",
    ],
    "Firmware Engineer": [
      "c",
      "c++",
      "arm",
      "stm32",
      "esp32",
      "bootloader",
      "rtos",
      "bare metal",
    ],
    "FPGA Engineer": ["vhdl", "verilog", "fpga", "xilinx", "altera", "rtl", "synthesis"],
    "Hardware Engineer": ["pcb", "altium", "cadence", "schematic", "bom", "signal integrity"],
    "IoT Engineer": ["mqtt", "iot", "aws iot", "azure iot", "raspberry pi", "arduino", "lorawan"],
    "DevOps Engineer": [
      "kubernetes",
      "docker",
      "terraform",
      "aws",
      "gcp",
      "ci cd",
      "helm",
      "ansible",
    ],
    SRE: ["kubernetes", "prometheus", "grafana", "terraform", "python", "go", "observability"],
    "Data Center Engineer": ["network", "cisco", "juniper", "rack", "linux", "bash", "monitoring"],
  },

  LOCATION_RULES: {
    INDIA_USER_TERMS: [
      "india",
      "bengaluru",
      "bangalore",
      "mumbai",
      "delhi",
      "pune",
      "hyderabad",
      "chennai",
      "kolkata",
    ],

    INDIA_EXCLUDE_PATTERNS: [
      "us only",
      "u.s. only",
      "usa only",
      "us based only",
      "u.s. based only",
      "united states only",
      "must be authorized to work in the us",
      "must be authorized to work in the united states",
      "legally authorized to work in the us",
      "legally authorized to work in the united states",
      "us citizens only",
      "u.s. citizens only",
      "eu only",
      "europe only",
      "uk only",
      "united kingdom only",
      "canada only",
      "australia only",
      "must have right to work in",
    ],

    INDIA_FRIENDLY_PATTERNS: [
      "remote worldwide",
      "worldwide",
      "anywhere",
      "global",
      "india",
      "asia",
      "apac",
      "remote - india",
      "remote india",
      "open to india",
      "bengaluru",
      "bangalore",
      "mumbai",
      "delhi",
      "pune",
      "hyderabad",
      "chennai",
      "kolkata",
    ],
  },
};

Object.assign(CONFIG, {
  GREENHOUSE_BOARDS: recruiterEngine.CONFIG.GREENHOUSE_BOARDS,
  ASHBY_BOARDS: recruiterEngine.CONFIG.ASHBY_BOARDS,
  LEVER_BOARDS: recruiterEngine.CONFIG.LEVER_BOARDS,
  WORKABLE_BOARDS: recruiterEngine.CONFIG.WORKABLE_BOARDS,
});

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeText(str = "", max = 300) {
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeTerm(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/\bu\.s\.a?\.?/g, "us")
    .replace(/\bnode\s*js\b/g, "nodejs")
    .replace(/\bnext\s*js\b/g, "nextjs")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueTerms(terms) {
  return [...new Set(terms.map(normalizeTerm).filter(Boolean))];
}

function expandTerm(term) {
  const normalized = normalizeTerm(term);
  const compact = normalized.replace(/\s+/g, "");
  const aliases = [
    normalized,
    compact,
    ...(CONFIG.TERM_ALIASES[normalized] || []),
    ...(CONFIG.TERM_ALIASES[compact] || []),
  ];

  return uniqueTerms(aliases);
}

function getRoleTerms(role) {
  const roleText = String(role || "").trim();
  const configured = CONFIG.ROLE_ALIASES[roleText] || [];
  return uniqueTerms([roleText, ...configured].flatMap(expandTerm));
}

function getExplicitKeywordTerms(user) {
  const explicitKeywords = normalizeList(user.keywords);
  return uniqueTerms(explicitKeywords.flatMap(expandTerm));
}

function hasSpecificKeyword(user) {
  const genericTerms = new Set(CONFIG.GENERIC_PROFILE_TERMS.map(normalizeTerm));

  return normalizeList(user.keywords).some((keyword) => {
    const normalized = normalizeTerm(keyword);
    return normalized && !genericTerms.has(normalized);
  });
}

function getRoleStackTerms(role) {
  const hints = CONFIG.ROLE_STACK_HINTS[String(role || "").trim()] || [];
  return uniqueTerms(hints.flatMap(expandTerm));
}

function getStackTerms(user) {
  const explicitTerms = getExplicitKeywordTerms(user);

  if (hasSpecificKeyword(user)) {
    return explicitTerms;
  }

  const roleStackTerms = getRoleStackTerms(user.job_role);

  if (explicitTerms.length || roleStackTerms.length) {
    return uniqueTerms([...explicitTerms, ...roleStackTerms]);
  }

  return uniqueTerms(CONFIG.DEFAULT_KEYWORDS.flatMap(expandTerm));
}

function getUserKeywords(user) {
  return uniqueTerms([...getStackTerms(user), ...getRoleTerms(user.job_role)]);
}

function getUserLocations(user) {
  return normalizeList(user.location);
}

function hasAnyTerm(text, terms) {
  return terms.some((term) => includesTerm(text, term));
}

function getUserLocationText(user) {
  return normalizeTerm(getUserLocations(user).join(" "));
}

function getJobLocationText(job) {
  return normalizeTerm(`${job.location || ""} ${job.description || ""}`);
}

function isIndiaBasedUser(user) {
  return hasAnyTerm(
    getUserLocationText(user),
    CONFIG.LOCATION_RULES.INDIA_USER_TERMS,
  );
}

function isIndiaEligibleJob(job) {
  const jobLocationText = getJobLocationText(job);

  if (hasAnyTerm(jobLocationText, CONFIG.LOCATION_RULES.INDIA_EXCLUDE_PATTERNS)) {
    return false;
  }

  const indiaOfficePattern = [
    "bengaluru",
    "bangalore",
    "hyderabad",
    "pune",
    "chennai",
    "mumbai",
    "delhi",
    "noida",
    "gurgaon",
    "gurugram",
    "india",
  ];

  if (hasAnyTerm(jobLocationText, indiaOfficePattern)) {
    return true;
  }

  return (
    hasAnyTerm(jobLocationText, CONFIG.LOCATION_RULES.INDIA_FRIENDLY_PATTERNS) ||
    hasAnyTerm(jobLocationText, CONFIG.REMOTE_KEYWORDS)
  );
}

function isLocationEligibleForUser(job, user) {
  if (isIndiaBasedUser(user)) {
    return isIndiaEligibleJob(job);
  }

  return true;
}

function extractSalary(salaryText = "") {
  const nums = salaryText.match(/\d+/g);
  if (!nums) return null;
  return Math.max(...nums.map(Number));
}

function extractExperience(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();

  if (text.includes("entry level") || text.includes("new grad")) {
    return "Entry level";
  }

  const range = text.match(
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );
  if (range) return `${range[1]}-${range[2]} years`;

  const plus = text.match(/\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr)\b/);
  if (plus) return `${plus[1]}+ years`;

  const minimum = text.match(
    /\b(?:minimum|min|at least|over)\s+(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );
  if (minimum) return `${minimum[1]}+ years`;

  const exact = text.match(
    /\b(\d{1,2})\s*(?:years|year|yrs|yr)\s+(?:of\s+)?(?:experience|professional|relevant)\b/,
  );
  if (exact) return `${exact[1]} years`;

  return "Not listed";
}

function isRecentJob(date) {
  if (!date) return true;

  try {
    const diff = (Date.now() - new Date(date)) / (1000 * 60 * 60 * 24);
    return diff <= CONFIG.MAX_JOB_AGE_DAYS;
  } catch {
    return true;
  }
}

function makeJobFingerprint(job) {
  const title = String(job.title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = String(job.company || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${title}::${company}`;
}

function getJobText(job) {
  return normalizeTerm(`${job.title} ${job.company} ${job.description}`);
}

function includesTerm(text, term) {
  const normalized = normalizeTerm(term);
  if (!normalized) return false;

  if (normalized.length <= 2) {
    return new RegExp(`\\b${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text);
  }

  return text.includes(normalized);
}

function matchesJobForUser(job, user) {
  if (!isLocationEligibleForUser(job, user)) return false;

  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const stackMatches = stackTerms.filter((term) => includesTerm(text, term));
  const titleStackMatches = stackTerms.filter((term) => includesTerm(title, term));
  const titleRoleMatches = roleTerms.filter((term) => includesTerm(title, term));

  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) return false;
  if (!isRecentJob(job.posted)) return false;
  if (!stackMatches.length) return false;
  if (!roleTerms.length) return true;

  return Boolean(titleRoleMatches.length || titleStackMatches.length);
}

function scoreJobForUser(job, user) {
  let score = 0;
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const userLocations = getUserLocations(user).map(normalizeTerm);
  const roleTerms = getRoleTerms(user.job_role);

  for (const term of stackTerms) {
    if (includesTerm(title, term)) score += 12;
    else if (includesTerm(text, term)) score += 7;
  }

  if (roleTerms.some((term) => includesTerm(title, term))) score += 10;
  else if (roleTerms.some((term) => includesTerm(text, term))) score += 5;

  if (CONFIG.REMOTE_KEYWORDS.some((remote) => includesTerm(location, remote))) score += 10;
  if (userLocations.some((preferred) => includesTerm(location, preferred))) score += 8;

  if (job.salary && job.salary !== "-") {
    const salary = extractSalary(job.salary);
    if (salary) {
      if (salary >= 150000) score += 10;
      else if (salary >= 100000) score += 8;
      else if (salary >= 70000) score += 6;
      else if (salary >= 40000) score += 4;
      else score += 2;
    }
  }

  if (includesTerm(text, "startup")) score += 4;
  if (includesTerm(text, "saas")) score += 3;
  if (includesTerm(text, "ai")) score += 2;

  if (job.posted) {
    try {
      const days = (Date.now() - new Date(job.posted)) / (1000 * 60 * 60 * 24);
      if (days <= 1) score += 8;
      else if (days <= 3) score += 5;
      else if (days <= 7) score += 2;
    } catch (_) {}
  }

  if (includesTerm(text, "senior architect")) score -= 5;
  if (includesTerm(text, "principal")) score -= 5;
  if (includesTerm(text, "vp of engineering")) score -= 8;

  return score;
}

function getMatchDetails(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const userLocations = getUserLocations(user).map(normalizeTerm);
  const stackMatches = stackTerms.filter((term) => includesTerm(text, term));
  const roleMatches = roleTerms.filter((term) => includesTerm(text, term));
  const titleMatches = [...stackTerms, ...roleTerms].filter((term) =>
    includesTerm(title, term),
  );
  const locationMatches = [
    ...CONFIG.REMOTE_KEYWORDS.filter((term) => includesTerm(location, term)),
    ...userLocations.filter((term) => includesTerm(location, term)),
  ];

  return {
    keywords: uniqueTerms(stackMatches).slice(0, 8),
    role: uniqueTerms(roleMatches).slice(0, 6),
    title: uniqueTerms(titleMatches).slice(0, 6),
    location: uniqueTerms(locationMatches).slice(0, 4),
  };
}

function formatMatchDetails(details) {
  const parts = [];
  if (details.title.length) parts.push(`title: ${details.title.join(", ")}`);
  if (details.keywords.length) parts.push(`stack: ${details.keywords.join(", ")}`);
  if (details.role.length) parts.push(`role: ${details.role.join(", ")}`);
  if (details.location.length) parts.push(`location: ${details.location.join(", ")}`);
  return parts.length ? parts.join("\n") : "profile fit";
}

function dedupeJobs(jobs) {
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const unique = [];

  for (const job of jobs) {
    if (!job.url || seenUrls.has(job.url)) continue;

    const fingerprint = makeJobFingerprint(job);
    if (seenFingerprints.has(fingerprint)) continue;

    seenUrls.add(job.url);
    seenFingerprints.add(fingerprint);
    unique.push(job);
  }

  return unique;
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getTelegramSourceLabel(job = {}) {
  if (typeof recruiterEngine.getSourceTrustLabel === "function") {
    return recruiterEngine.getSourceTrustLabel(job);
  }

  return recruiterEngine.isDirectAtsJob?.(job) ? "Direct ATS" : "Verified Startup Source";
}

async function sendTelegram(chatId, message, extraPayload = {}) {
  const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM_TOKEN}/sendMessage`;
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...extraPayload,
    }),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || "Telegram sendMessage failed.");
  }
}

async function sendJob(user, job, score, details) {
  const sentJob = await createSentJob(user.id, job.id);
  const salary = job.salary && job.salary !== "-" ? job.salary : "Not listed";
  const experience = extractExperience(job);
  const baseMatched = recruiterEngine.formatMatchDetails(details);
  const applyWindow = recruiterEngine.getApplyWindow(job, user, score);
  const applyWindowWhy = [
    ...applyWindow.reasons.map((reason) => `+ ${reason}`),
    ...applyWindow.risks.map((risk) => `- ${risk}`),
  ]
    .slice(0, 4)
    .join("\n");
  const matched = `Apply Window: ${applyWindow.label} (${applyWindow.score}/100)\n${applyWindowWhy || baseMatched}\n\nMatch details: ${baseMatched}`;
  const freshTime = job.first_seen || job.cached_at || job.posted;
  const sourceLabel = getTelegramSourceLabel(job);
  const hoursAgo = freshTime
    ? Math.round((Date.now() - new Date(freshTime)) / (1000 * 60 * 60))
    : null;

  const freshnessLine =
    hoursAgo !== null && hoursAgo <= 6
      ? `⚡ <b>Seen by NextOffer ${hoursAgo}h ago — apply early</b>\n\n`
      : hoursAgo !== null && hoursAgo <= 24
        ? `🕐 Seen by NextOffer ${hoursAgo}h ago\n\n`
        : "";

  const message = `${freshnessLine}💼 <b>${escapeHtml(job.title)}</b>
🏢 ${escapeHtml(job.company || "Not listed")}
📍 ${escapeHtml(job.location || "Remote")}
💰 ${escapeHtml(salary)}
🧠 ${escapeHtml(experience)}
⭐ Opportunity: ${score} · ${escapeHtml(sourceLabel)}

🎯 Why matched: ${escapeHtml(matched)}

🔗 <a href="${escapeHtml(job.url)}">Apply directly →</a>`;

  try {
    await sendTelegram(user.telegram_chat_id || user.chat_id, message, {
      reply_markup: JSON.stringify({
        inline_keyboard: [
          [
            { text: "✅ Applied", callback_data: `a:${sentJob.id}` },
            { text: "⏭ Skip", callback_data: `s:${sentJob.id}` },
          ],
        ],
      }),
    });
  } catch (err) {
    try {
      await deleteSentJob(sentJob.id);
    } catch (deleteErr) {
      console.error(
        `Could not rollback sent job ${sentJob.id}:`,
        deleteErr.message,
      );
    }

    throw err;
  }
}

async function supabaseRequest(path, options = {}) {
  const { url, key } = getSupabaseConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);
  let response;

  try {
    response = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...supabaseHeaders(key, options.prefer),
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed: ${path}`);
  }

  return data;
}

async function supabasePagedRequest(
  path,
  maxRows,
  pageSize = CONFIG.FIRST_RUN_CACHE_PAGE_SIZE,
) {
  const rows = [];

  for (let start = 0; start < maxRows; start += pageSize) {
    const end = Math.min(start + pageSize, maxRows) - 1;
    const page = await supabaseRequest(path, {
      headers: {
        Range: `${start}-${end}`,
      },
    });

    if (!Array.isArray(page) || page.length === 0) break;

    rows.push(...page);

    if (page.length < pageSize) break;
  }

  return rows;
}

async function getSentJobIds(userId) {
  const rows = await supabaseRequest(
    `sent_jobs?user_id=eq.${encodeURIComponent(userId)}&select=job_id`,
  );
  return new Set(rows.map((row) => row.job_id));
}

async function createSentJob(userId, jobId) {
  const rows = await supabaseRequest("sent_jobs?select=id,job_id", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({ user_id: userId, job_id: jobId, status: "sent" }),
  });
  const sentJob = Array.isArray(rows) ? rows[0] : null;

  if (!sentJob?.id) {
    throw new Error(`Could not create sent job row for ${jobId}.`);
  }

  return sentJob;
}

async function deleteSentJob(sentJobId) {
  await supabaseRequest(`sent_jobs?id=eq.${encodeURIComponent(sentJobId)}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
}

async function readJsonResponse(response, sourceName) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }

  try {
    return text ? JSON.parse(text) : null;
  } catch (err) {
    throw new Error(`${sourceName} returned invalid JSON: ${err.message}`);
  }
}

async function readTextResponse(response, sourceName) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }
  return text;
}

function parseRemoteOkDate(value) {
  if (!value) return "";

  try {
    const date =
      typeof value === "number" || /^\d+$/.test(String(value))
        ? new Date(Number(value) * 1000)
        : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  } catch (_) {
    return "";
  }
}

function formatCompanySlug(slug = "") {
  return String(slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getSearchQueries(users = []) {
  const baseQueries = ["nodejs", "backend", "typescript", "javascript", "full stack"];
  const userTerms = users.flatMap((user) => getUserKeywords(user)).slice(0, 40);
  const queries = uniqueTerms([...baseQueries, ...userTerms])
    .filter((term) => term.length >= 3)
    .filter((term) => !["software", "engineer", "developer"].includes(term))
    .slice(0, 10);

  return queries.length ? queries : baseQueries;
}

const JUNIOR_INDIA_SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "backend",
  "junior software engineer",
  "full stack",
  "software engineer i",
  "frontend",
  "graduate engineer trainee",
  "trainee software engineer",
  "entry level software engineer",
  "implementation engineer",
  "qa engineer",
  "sales development representative",
  "business development representative",
  "growth associate",
  "marketing associate",
];

function getIndiaSearchQueries(users = []) {
  const userTerms = users.flatMap((user) => getUserKeywords(user)).slice(0, 40);
  const queries = uniqueTerms([
    ...JUNIOR_INDIA_SEARCH_QUERIES,
    ...userTerms,
    "software engineer",
    "full stack",
    "backend",
    "frontend",
    "node",
    "react",
    "typescript",
  ])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer", "software"].includes(term))
    .slice(0, 18);

  return queries.length ? queries : ["software engineer", "full stack", "backend"];
}

function hasIndiaUsers(users = []) {
  return users.some((user) => isIndiaBasedUser(user));
}

async function fetchRemotive() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://remotive.com/api/remote-jobs?category=software-dev",
    );
    const data = await readJsonResponse(res, "Remotive");

    for (const j of data.jobs || []) {
      jobs.push({
        id: `remotive-${j.id}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.candidate_required_location || "Remote"),
        salary: safeText(j.salary),
        url: j.url,
        source: "Remotive",
        description: safeText(j.description, 500),
        posted: j.publication_date?.slice(0, 10),
      });
    }
  } catch (err) {
    console.error("Remotive failed:", err.message);
  }

  return jobs;
}

async function fetchRemotiveIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?category=software-dev&search=${encodeURIComponent(
          `${query} india`,
        )}`,
      );
      const data = await readJsonResponse(res, `Remotive India ${query}`);

      for (const j of data.jobs || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        jobs.push({
          id: `remotive-india-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company_name),
          location: safeText(j.candidate_required_location || "Remote India"),
          salary: safeText(j.salary),
          url: j.url,
          source: "RemotiveIndia",
          description: safeText(j.description, 500),
          posted: j.publication_date?.slice(0, 10),
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Remotive India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchRemoteOK() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout("https://remoteok.com/api");
    const data = await readJsonResponse(res, "RemoteOK");

    for (const j of data.slice(1)) {
      if (!j.id || !j.position) continue;

      const salary = [];
      if (j.salary_min) salary.push(`$${j.salary_min}`);
      if (j.salary_max) salary.push(`$${j.salary_max}`);

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted: parseRemoteOkDate(j.date),
      });
    }
  } catch (err) {
    console.error("RemoteOK failed:", err.message);
  }

  return jobs;
}

async function fetchArbeitnow() {
  const jobs = [];

  try {
    const res = await fetchWithTimeout(
      "https://www.arbeitnow.com/api/job-board-api",
    );
    const data = await readJsonResponse(res, "Arbeitnow");

    for (const j of data.data || []) {
      jobs.push({
        id: `arbeit-${j.slug}`,
        title: safeText(j.title),
        company: safeText(j.company_name),
        location: safeText(j.location || "Remote"),
        salary: "",
        url: j.url,
        source: "Arbeitnow",
        description: safeText(j.description, 500),
        posted: j.created_at
          ? new Date(j.created_at * 1000).toISOString().slice(0, 10)
          : "",
      });
    }
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

async function fetchHimalayas(queries) {
  const jobs = [];

  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(query)}`,
      );
      const data = await readJsonResponse(res, `Himalayas ${query}`);

      for (const j of data.jobs || []) {
        jobs.push({
          id: `himalayas-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "Himalayas",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas ${query} failed:`, err.message);
    }
  }

  return jobs;
}

function hasHimalayasIndiaSignal(job) {
  const restrictions = Array.isArray(job.locationRestrictions)
    ? job.locationRestrictions.join(" ")
    : "";
  const text = `${restrictions} ${job.title || ""} ${job.description || ""}`.toLowerCase();
  const hasIndiaSignal = /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram)\b/.test(text);
  const hasRemoteSignal = /\b(remote|work from home|distributed)\b/.test(text);

  return hasIndiaSignal && (hasRemoteSignal || restrictions);
}

async function fetchHimalayasIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://himalayas.app/jobs/api?q=${encodeURIComponent(`${query} india`)}`,
      );
      const data = await readJsonResponse(res, `Himalayas India ${query}`);

      for (const j of data.jobs || []) {
        if (!j.id || seenIds.has(j.id) || !hasHimalayasIndiaSignal(j)) continue;

        seenIds.add(j.id);
        jobs.push({
          id: `himalayas-india-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName),
          location: safeText(j.locationRestrictions?.join(", ") || "Remote India"),
          salary:
            j.minSalary && j.maxSalary
              ? `$${j.minSalary} - $${j.maxSalary}`
              : "",
          url: `https://himalayas.app/jobs/${j.slug}`,
          source: "HimalayasIndia",
          description: safeText(j.description, 500),
          posted: j.publicationDate?.slice(0, 10),
        });
      }
    } catch (err) {
      console.error(`Himalayas India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchJobicy(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(query)}`;
      const res = await fetchWithRetry(url);
      const data = await readJsonResponse(res, `Jobicy ${query}`);

      for (const j of data.jobs || []) {
        const salary =
          j.annualSalaryMin && j.annualSalaryMax
            ? `${j.salaryCurrency || "$"}${j.annualSalaryMin} - ${j.annualSalaryMax}`
            : "";

        jobs.push({
          id: `jobicy-${j.id}`,
          title: safeText(j.jobTitle),
          company: safeText(j.companyName),
          location: safeText(j.jobGeo || "Remote"),
          salary,
          url: j.url,
          source: "Jobicy",
          description: safeText(j.jobDescription, 500),
          posted: j.pubDate ? j.pubDate.slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`Jobicy ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchGreenhouse() {
  const jobs = [];

  for (const board of CONFIG.GREENHOUSE_BOARDS) {
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Greenhouse ${board}`);

      for (const j of data.jobs || []) {
        const location =
          j.location?.name ||
          j.offices?.map((office) => office.name).join(", ") ||
          "Remote";

        jobs.push({
          id: `greenhouse-${j.id}`,
          title: safeText(j.title),
          company: board.charAt(0).toUpperCase() + board.slice(1),
          location: safeText(location),
          salary: "",
          url: j.absolute_url,
          source: "Greenhouse",
          description: safeText(j.content, 500),
          posted: j.updated_at ? j.updated_at.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchAshby() {
  const jobs = [];

  for (const slug of CONFIG.ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Ashby ${slug}`);

      for (const j of data.jobs || []) {
        const comp = j.compensation;
        const salary =
          comp?.min && comp?.max
            ? `${comp.currency || "$"}${comp.min} - ${comp.max}`
            : "";

        jobs.push({
          id: `ashby-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.companyName || slug),
          location: safeText(j.isRemote ? "Remote" : j.location || "Remote"),
          salary,
          url: j.jobUrl,
          source: "Ashby",
          description: safeText(j.descriptionPlain || j.description, 500),
          posted: j.publishedAt ? j.publishedAt.slice(0, 10) : "",
        });
      }

      await sleep(250);
    } catch (_) {}
  }

  return jobs;
}

async function fetchLever() {
  const jobs = [];

  for (const company of CONFIG.LEVER_BOARDS) {
    try {
      const url = `https://api.lever.co/v0/postings/${company}?mode=json`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Lever ${company}`);

      for (const posting of Array.isArray(data) ? data : []) {
        const salary = posting.salaryRange
          ? `${posting.salaryRange.currency || "$"}${posting.salaryRange.min} - ${
              posting.salaryRange.max
            }`
          : "";

        jobs.push({
          id: `lever-${posting.id}`,
          title: safeText(posting.text),
          company: formatCompanySlug(company),
          location: safeText(
            posting.categories?.location || posting.workplaceType || "Remote",
          ),
          salary,
          url: posting.hostedUrl,
          source: "Lever",
          description: safeText(
            posting.description || posting.descriptionPlain || "",
            500,
          ),
          posted: posting.createdAt
            ? new Date(posting.createdAt).toISOString().slice(0, 10)
            : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchWorkable() {
  const jobs = [];
  const requestBody = {
    query: "",
    location: [],
    workplace: ["remote"],
    department: [],
  };

  for (const company of [...new Set(CONFIG.WORKABLE_BOARDS)]) {
    try {
      const url = `https://apply.workable.com/api/v3/accounts/${company}/jobs`;
      const res = await fetchWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Workable ${company}`);

      for (const job of data?.results || []) {
        jobs.push({
          id: `workable-${job.shortcode}`,
          title: safeText(job.title),
          company: safeText(job.account?.name || company),
          location: safeText(job.location?.city || job.location?.country || "Remote"),
          salary: "",
          url: `https://apply.workable.com/${company}/j/${job.shortcode}`,
          source: "Workable",
          description: safeText(job.description || "", 500),
          posted: job.published_on ? job.published_on.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(200);
    }
  }

  return jobs;
}

async function fetchFindWork() {
  const jobs = [];
  const seenJobIds = new Set();
  const searchTerms = ["node.js", "typescript", "backend", "fullstack", "python", "react"];

  if (!CONFIG.FINDWORK_API_KEY) {
    return jobs;
  }

  for (const term of searchTerms) {
    try {
      const res = await fetchWithRetry(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(term)}&remote=true&sort_by=date_posted`,
        { headers: { Authorization: `Token ${CONFIG.FINDWORK_API_KEY}` } },
      );
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `FindWork ${term}`);

      for (const job of data?.results || []) {
        if (!job.id || seenJobIds.has(job.id)) continue;

        seenJobIds.add(job.id);
        jobs.push({
          id: `findwork-${job.id}`,
          title: safeText(job.role),
          company: safeText(job.company_name),
          location: safeText(job.location || "Remote"),
          salary: "",
          url: job.url || `https://findwork.dev/jobs/${job.id}`,
          source: "FindWork",
          description: safeText(job.text || job.keywords?.join(", ") || "", 500),
          posted: job.date_posted ? job.date_posted.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(1000);
    }
  }

  return jobs;
}

function decodeXmlEntities(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readXmlTag(item, tag) {
  const match = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return decodeXmlEntities(match?.[1] || "").trim();
}

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await readTextResponse(res, "WeWorkRemotely");
      const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

      for (const item of items) {
        const title = safeText(readXmlTag(item, "title"));
        const link = readXmlTag(item, "link") || readXmlTag(item, "guid");
        const desc = safeText(readXmlTag(item, "description"), 500);
        const pubDate = readXmlTag(item, "pubDate");
        const colonIdx = title.indexOf(": ");
        const company = colonIdx > -1 ? title.slice(0, colonIdx) : "Unknown";
        const jobTitle = colonIdx > -1 ? title.slice(colonIdx + 2) : title;

        if (!link) continue;

        jobs.push({
          id: `wwr-${Buffer.from(link).toString("base64").slice(0, 24)}`,
          title: jobTitle,
          company,
          location: "Remote",
          salary: "",
          url: link,
          source: "WeWorkRemotely",
          description: desc,
          posted: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error("WeWorkRemotely failed:", err.message);
    }
  }

  return jobs;
}

async function fetchTheMuse() {
  const jobs = [];
  const pages = [1, 2, 3];

  for (const page of pages) {
    try {
      const url = `https://www.themuse.com/api/public/jobs?page=${page}&category=${encodeURIComponent(
        "Software Engineering",
      )}`;
      const res = await fetchWithRetry(url);
      const data = await readJsonResponse(res, `TheMuse page ${page}`);

      for (const j of data?.results || []) {
        const location =
          j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
          "Remote";

        jobs.push({
          id: `themuse-${j.id}`,
          title: safeText(j.name),
          company: safeText(j.company?.name || ""),
          location: safeText(location),
          salary: "",
          url: j.refs?.landing_page || j.refs?.landingPage || "",
          source: "TheMuse",
          description: safeText(j.contents, 500),
          posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
        });
      }

      await sleep(300);
    } catch (err) {
      console.error(`TheMuse page ${page} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchTheMuseIndia(queries) {
  const jobs = [];
  const seenIds = new Set();
  const locations = [
    "India",
    "Bengaluru, India",
    "Hyderabad, India",
    "Pune, India",
    "Mumbai, India",
    "Chennai, India",
    "Delhi, India",
    "Remote",
  ];

  for (const query of queries.slice(0, 4)) {
    for (const location of locations) {
      try {
        const url = `https://www.themuse.com/api/public/jobs?page=1&category=${encodeURIComponent(
          "Software Engineering",
        )}&location=${encodeURIComponent(location)}&q=${encodeURIComponent(query)}`;
        const res = await fetchWithRetry(url);
        const data = await readJsonResponse(res, `TheMuse India ${query}`);

        for (const j of data?.results || []) {
          if (!j.id || seenIds.has(j.id)) continue;

          seenIds.add(j.id);
          const jobLocation =
            j.locations?.map((item) => item.name).filter(Boolean).join(", ") ||
            location;

          jobs.push({
            id: `themuse-india-${j.id}`,
            title: safeText(j.name),
            company: safeText(j.company?.name || ""),
            location: safeText(jobLocation),
            salary: "",
            url: j.refs?.landing_page || j.refs?.landingPage || "",
            source: "TheMuseIndia",
            description: safeText(j.contents, 500),
            posted: j.publication_date ? j.publication_date.slice(0, 10) : "",
          });
        }

        await sleep(250);
      } catch (err) {
        console.error(`TheMuse India ${query}/${location} failed:`, err.message);
      }
    }
  }

  return jobs;
}

async function fetchAdzunaIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    return jobs;
  }

  for (const query of queries.slice(0, 6)) {
    try {
      const params = new URLSearchParams({
        app_id: CONFIG.ADZUNA_APP_ID,
        app_key: CONFIG.ADZUNA_APP_KEY,
        results_per_page: "50",
        what: query,
        where: "India",
        category: "it-jobs",
        sort_by: "date",
        "content-type": "application/json",
      });
      const res = await fetchWithRetry(
        `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`,
      );
      const data = await readJsonResponse(res, `Adzuna India ${query}`);

      for (const j of data?.results || []) {
        if (!j.id || seenIds.has(j.id)) continue;

        seenIds.add(j.id);
        const salary =
          j.salary_min && j.salary_max
            ? `${j.salary_min} - ${j.salary_max} ${j.salary_is_predicted ? "estimated" : ""}`.trim()
            : "";

        jobs.push({
          id: `adzuna-in-${j.id}`,
          title: safeText(j.title),
          company: safeText(j.company?.display_name || ""),
          location: safeText(j.location?.display_name || "India"),
          salary,
          url: j.redirect_url,
          source: "AdzunaIndia",
          description: safeText(j.description, 500),
          posted: j.created ? j.created.slice(0, 10) : "",
        });
      }

      await sleep(400);
    } catch (err) {
      console.error(`Adzuna India ${query} failed:`, err.message);
    }
  }

  return jobs;
}

async function fetchAllJobs(users = []) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  const results = await Promise.all([
    fetchProductCompanyJobs(),
    fetchRemotiveIndia(indiaSearchQueries),
    fetchTheMuseIndia(indiaSearchQueries),
    fetchAdzunaIndia(indiaSearchQueries),
  ]);

  return results.flat();
}

async function loadFirstRunCacheJobs() {
  const activeCutoff = new Date(
    Date.now() - CONFIG.FIRST_RUN_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  return supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    CONFIG.FIRST_RUN_CACHE_SCAN_LIMIT,
  );
}

function scoreFirstRunJobs(jobs, user, sentIds) {
  const queue = recruiterEngine.buildUserDecisionQueue(jobs, user, {
    applyTodayLimit: CONFIG.FIRST_RUN_JOBS_PER_USER,
    goodBackupLimit: CONFIG.FIRST_RUN_JOBS_PER_USER,
    verifiedWebLimit: CONFIG.FIRST_RUN_JOBS_PER_USER,
    maxPerCompany: 1,
    excludeJobIds: sentIds,
    freshnessWindow: "preview",
  });

  return [
    ...queue.applyToday,
    ...queue.goodBackup,
    ...(queue.verifiedWeb || []),
  ]
    .sort(compareFirstRunRemoteFirstItems)
    .slice(0, CONFIG.FIRST_RUN_JOBS_PER_USER);
}

async function loadFirstRunTopUpJobs(user) {
  const results = await Promise.allSettled([
    fetchProductCompanyJobs(),
    fetchVerifiedIndiaGrowthJobs([user], {
      fastOnly: process.env.TELEGRAM_VERIFIED_GROWTH_FAST_ONLY === "1",
    }),
  ]);

  return recruiterEngine.dedupeJobs(
    results.flatMap((result) =>
      result.status === "fulfilled" && Array.isArray(result.value) ? result.value : [],
    ),
  );
}

function compareFirstRunRemoteFirstItems(a, b) {
  const locationDiff = (b.locationPriority || 0) - (a.locationPriority || 0);
  if (locationDiff !== 0) return locationDiff;

  const freshnessDiff = (b.freshness?.rank || 0) - (a.freshness?.rank || 0);
  if (freshnessDiff !== 0) return freshnessDiff;

  const aAge =
    a.freshness?.posted_age_days === null || a.freshness?.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : a.freshness.posted_age_days;
  const bAge =
    b.freshness?.posted_age_days === null || b.freshness?.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : b.freshness.posted_age_days;
  const ageDiff = aAge - bAge;
  if (ageDiff !== 0) return ageDiff;

  const directDiff = Number(b.directAts) - Number(a.directAts);
  if (directDiff !== 0) return directDiff;

  return (b.score || 0) - (a.score || 0);
}

async function runFirstJobsForUser(user, chatId) {
  const cachedJobs = await loadFirstRunCacheJobs();
  const sentIds = await getSentJobIds(user.id);
  let scored = scoreFirstRunJobs(cachedJobs, user, sentIds);

  if (scored.length < CONFIG.FIRST_RUN_MIN_JOBS_PER_USER) {
    try {
      const topUpJobs = await loadFirstRunTopUpJobs(user);
      if (topUpJobs.length > 0) {
        scored = scoreFirstRunJobs(
          recruiterEngine.dedupeJobs([...cachedJobs, ...topUpJobs]),
          user,
          sentIds,
        );
      }
    } catch (err) {
      console.error("First-run live top-up failed:", err.message);
    }
  }

  const toSend = scored.slice(0, CONFIG.FIRST_RUN_JOBS_PER_USER);

  if (toSend.length === 0) {
    await sendTelegram(
      chatId,
      "✅ Scan complete.\n\nNo fresh exact-role match cleared the strict queue yet. We will keep watching and alert you when one does.",
    );
    return;
  }

  let sent = 0;
  for (const item of toSend) {
    try {
      await sendJob(user, item.job, item.score, item.details);
      sent++;
      await sleep(150);
    } catch (err) {
      console.error("Send failed:", item.job.id, err.message);
    }
  }

  await sendTelegram(
    chatId,
    `✅ Done! Sent ${sent} fresh strong match${sent === 1 ? "" : "es"}.\n\n` +
      "Future alerts arrive only when a new job clears the strict queue.\n" +
      "Tap ✅ Applied or ⏭ Skip on each job to track your progress.",
  );
  await sendTelegramFeedbackPrompt(chatId, "first");
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      endpoint: "telegram-webhook",
      telegramConfigured: Boolean(process.env.TELEGRAM_TOKEN),
      supabaseConfigured: Boolean(
        process.env.SUPABASE_URL && process.env.SUPABASE_KEY,
      ),
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const update = req.body || {};
    const callbackQuery = update.callback_query;

    if (callbackQuery) {
      const callbackId = callbackQuery.id;
      const data = callbackQuery.data || "";
      const chatId = String(callbackQuery.message?.chat?.id || callbackQuery.from?.id || "");
      const feedbackMatch = String(data).match(/^fq:([yn]):(daily|first)$/);

      if (feedbackMatch) {
        const response = feedbackMatch[1] === "y" ? "yes" : "no";
        const scope = feedbackMatch[2];
        let user = null;

        try {
          user = await readTelegramUser(chatId);
          await saveLandingFeedback({
            rating: response === "yes" ? 4 : 1,
            message:
              response === "yes"
                ? "telegram_jobs_correct_yes"
                : "telegram_jobs_correct_no",
            page: "telegram",
            context: {
              type: "telegram_job_quality_feedback",
              response,
              scope,
              question: "Did today's jobs look correct for your profile?",
              userId: user?.id || "",
              email: user?.email || "",
              role: user?.job_role || "",
              experienceLevel: user?.experience_level || "",
              location: user?.location || "",
              telegramChatId: chatId,
            },
          });
          if (callbackId) {
            await answerCallbackQuery(
              callbackId,
              response === "yes"
                ? "Thanks. We will keep tuning your jobs."
                : "Thanks. We will improve the matching.",
            );
          }
        } catch (err) {
          console.error("Telegram feedback save failed:", err.message);
          if (callbackId) {
            await answerCallbackQuery(callbackId, "Could not save feedback.");
          }
        }

        return res.status(200).json({ ok: true });
      }

      const match = String(data).match(/^([as]):(.+)$/);
      const action = match?.[1] || "";
      const sentJobId = match?.[2] || "";
      const status = action === "a" ? "applied" : action === "s" ? "skipped" : "";

      if (!status || !sentJobId) {
        if (callbackId) {
          await answerCallbackQuery(callbackId, "Invalid");
        }

        return res.status(200).json({ ok: true });
      }

      const { url, key } = getSupabaseConfig();
      const userResponse = await fetch(
        `${url}/rest/v1/users?telegram_chat_id=eq.${encodeURIComponent(
          chatId,
        )}&select=id&limit=1`,
        { headers: supabaseHeaders(key) },
      );
      const users = await readJson(userResponse);

      if (!userResponse.ok || !users?.[0]) {
        if (callbackId) {
          await answerCallbackQuery(callbackId, "");
        }

        return res.status(200).json({ ok: true });
      }

      const userId = users[0].id;
      const updateResponse = await fetch(
        `${url}/rest/v1/sent_jobs?user_id=eq.${encodeURIComponent(
          userId,
        )}&id=eq.${encodeURIComponent(sentJobId)}`,
        {
          method: "PATCH",
          headers: supabaseHeaders(key, "return=minimal"),
          body: JSON.stringify({ status }),
        },
      );

      if (!updateResponse.ok) {
        const error = await readJson(updateResponse);
        throw new Error(
          error?.message || `Could not update sent job status (${updateResponse.status}).`,
        );
      }

      await answerCallbackQuery(
        callbackId,
        status === "applied" ? "✅ Marked as Applied" : "⏭ Skipped",
      );

      return res.status(200).json({ ok: true });
    }

    const message = req.body?.message || req.body?.edited_message;
    const chatId = message?.chat?.id;
    const text = message?.text || "";
    const token = readStartToken(text) || readTokenCandidate(text);

    console.log("Telegram webhook received", {
      hasMessage: Boolean(message),
      chatId: chatId ? String(chatId) : null,
      hasStartToken: Boolean(token),
      tokenPrefix: token ? token.slice(0, 8) : null,
    });

    if (!chatId) {
      return res.status(200).json({ ok: true });
    }

    if (!token) {
      if (isBareStart(text)) {
        await sendTelegramMessage(
          chatId,
          "Almost there. Telegram opened the bot without your signup token. Please go back to the signup page and use the Telegram button again, or paste the manual /start command shown there.",
        );
      }

      return res.status(200).json({ ok: true });
    }

    const { url, key } = getSupabaseConfig();
    const encodedToken = encodeURIComponent(token);
    const userResponse = await fetch(
      `${url}/rest/v1/users?signup_token=eq.${encodedToken}&select=id,name,email,keywords,job_role,experience_level,location`,
      { headers: supabaseHeaders(key) },
    );

    const users = await readJson(userResponse);

    if (!userResponse.ok) {
      throw new Error(
        users?.message || `Could not read signup token (${userResponse.status}).`,
      );
    }

    const user = users[0];

    if (!user) {
      await sendTelegramMessage(
        chatId,
        "I could not find that signup token. Please sign up again and use the latest Telegram link.",
      );

      return res.status(200).json({ ok: true });
    }

    if (!isIndiaBasedUser(user)) {
      await sendTelegramMessage(
        chatId,
        "NextOffer beta supports only India / Remote profiles right now. Please sign up again with India / Remote selected.",
      );

      return res.status(200).json({ ok: true });
    }

    const updateResponse = await fetch(
      `${url}/rest/v1/users?id=eq.${encodeURIComponent(
        user.id,
      )}&select=id,telegram_chat_id,active`,
      {
        method: "PATCH",
        headers: supabaseHeaders(key, "return=representation"),
        body: JSON.stringify({
          telegram_chat_id: String(chatId),
          active: true,
        }),
      },
    );

    const updatedUsers = await readJson(updateResponse);

    if (!updateResponse.ok) {
      throw new Error(
        updatedUsers?.message ||
          `Could not activate Telegram alerts (${updateResponse.status}).`,
      );
    }

    if (!Array.isArray(updatedUsers) || updatedUsers.length !== 1) {
      throw new Error("Telegram activation did not update any user row.");
    }

    console.log("Telegram user activated", {
      userId: user.id,
      chatId: String(chatId),
    });

    const activatedUser = {
      ...user,
      telegram_chat_id: String(chatId),
      active: true,
    };

    await sendTelegram(
      chatId,
      `👋 Welcome ${user.name}!\n\nYour profile is saved. Scanning jobs for your stack now — first results land in a few minutes.`,
    );

    await runFirstJobsForUser(activatedUser, chatId);

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Telegram webhook failed:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
