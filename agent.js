"use strict";

require("dotenv").config();

// Environment variables:
// Required: TELEGRAM_TOKEN, SUPABASE_URL, SUPABASE_KEY
// Optional: FINDWORK_API_KEY, ADZUNA_APP_ID, ADZUNA_APP_KEY, SOURCE_DIAGNOSTICS

const cron = require("node-cron");
const fs = require("node:fs");
const path = require("node:path");
const xml2js = require("xml2js");
const recruiterEngine = require("./frontend/lib/jobEngine");
const {
  fetchProductCompanyJobs,
  isStartupRadarCompany,
} = require("./frontend/lib/sources/productCompanyRadar");

const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  FINDWORK_API_KEY: process.env.FINDWORK_API_KEY,
  ADZUNA_APP_ID: process.env.ADZUNA_APP_ID,
  ADZUNA_APP_KEY: process.env.ADZUNA_APP_KEY,

  MAX_JOBS_PER_USER: Number(process.env.MAX_JOBS_PER_USER || 10),
  TELEGRAM_MIN_JOBS: Number(process.env.TELEGRAM_MIN_JOBS || 6),
  TELEGRAM_MIN_SCORE: Number(process.env.TELEGRAM_MIN_SCORE || 76),
  TELEGRAM_MIN_APPLY_WINDOW_SCORE: Number(
    process.env.TELEGRAM_MIN_APPLY_WINDOW_SCORE || 65,
  ),
  TELEGRAM_CACHE_SCAN_LIMIT: Number(process.env.TELEGRAM_CACHE_SCAN_LIMIT || 3000),
  TELEGRAM_CACHE_PAGE_SIZE: Number(process.env.TELEGRAM_CACHE_PAGE_SIZE || 1000),
  TELEGRAM_CACHE_WINDOW_DAYS: Number(
    process.env.TELEGRAM_CACHE_WINDOW_DAYS ||
      recruiterEngine.CONFIG.TELEGRAM_MAX_JOB_AGE_DAYS ||
      7,
  ),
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
    "gitlab",
    "hashicorp",
    "mongodb",
    "elastic",
    "confluent",
    "databricks",
    "snowflake",
    "airbyte",
    "segment",
    "mixpanel",
    "amplitude",
    "retool",
    "airtable",
    "coda",
    "webflow",
    "clickup",
    "sentry",
    "datadog",
    "grafana",
    "pagerduty",
    "cloudflare",
    "fastly",
    "netlify",
    "clerk",
    "workos",
    "stytch",
    "brex",
    "deel",
    "remote",
    "rippling",
    "lattice",
    "carta",
    "gusto",
    "pilot",
    "openai",
    "cohere",
    "scale",
    "weights-biases",
    "labelbox",
    "descript",
    "mmhmm",
    "sourcegraph",
    "codeium",
    "tabnine",
    "replit",
    "codesandbox",
    "stackblitz",
    "cockroachdb",
    "yugabyte",
    "timescale",
    "clickhouse",
    "firebolt",
    "starburst",
    "dbtlabs",
    "fivetran",
    "stitch",
    "hightouch",
    "census",
    "rudderstack",
    "mparticle",
    "heap",
    "june",
    "posthog",
    "fullstory",
    "logrocket",
    "rollbar",
    "bugsnag",
    "newrelic",
    "dynatrace",
    "pulumi",
    "weaveworks",
    "temporal",
    "dagster",
    "prefect",
    "mage",
    "lightdash",
    "metabase",
    "contentful",
    "sanity",
    "strapi",
    "prismic",
    "storyblok",
    "shopify",
    "bigcommerce",
    "commercetools",
    "chargebee",
    "paddle",
    "recurly",
    "intercom",
    "zendesk",
    "freshdesk",
    "helpscout",
    "hubspot",
    "pipedrive",
    "close",
    "outreach",
    "salesloft",
    "apollo",
    "clearbit",
    "zoominfo",
    "lusha",
    "zapier",
    "workato",
    "tray",
    "plaid",
    "marqeta",
    "lithic",
    "unit",
    "column",
    "moov",
    "airbase",
    "divvy",
    "expensify",
    "navan",
    "justworks",
    "bamboohr",
    "culture-amp",
    "leapsome",
    "greenhouse",
    "ashbyhq",
    "workable",
    "teamtailor",
    "recruitee",
    "breezyhr",
    "glean",
    "guru",
    "1password",
    "bitwarden",
    "dashlane",
    "snyk",
    "veracode",
    "sonarqube",
    "crowdstrike",
    "sentinelone",
    "okta",
    "jumpcloud",
    "duo",
    "wiz",
    "orca",
    "lacework",
    "algolia",
    "typesense",
    "meilisearch",
    "twilio",
    "vonage",
    "bandwidth",
    "telnyx",
    "sendbird",
    "stream",
    "pubnub",
    "pusher",
    "agora",
    "livekit",
    "samsara",
    "verkada",
    "incident-io",
    "rootly",
    "firehydrant",
    "gleanwork",
    "coveo",
    "seamlessai",
    "procore",
    "autodesk",
    "bentley",
    "palantir",
    "c3ai",
    "datarobot",
    "h2oai",
    "domino",
    "dremio",
    "cloudera",
    "talend",
    "informatica",
    "matillion",
    "mulesoft",
    "boomi",
    "jitterbit",
    "apigee",
    "kong",
    "tyk",
    "gravitee",
    "hasura",
    "graphcms",
    "fauna",
    "nhost",
    "appwrite",
    "pocketbase",
    "convex",
    "deno",
    "bun",
    "flyio",
    "northflank",
    "qovery",
    "coherence",
    "zeet",
    "porter",
    "inngest",
    "trigger",
    "windmill",
    "n8n",
    "activepieces",
    "automatisch",
    "cal",
    "savvycal",
    "calendly",
    "liveblocks",
    "tiptap",
    "slate",
    "uploadthing",
    "cloudinary",
    "imgix",
    "mux",
    "api-video",
    "coconut",
    "deepgram",
    "assemblyai",
    "rev",
    "elevenlabs",
    "murf",
    "speechify",
    "browserless",
    "apify",
    "zyte",
    "scrapeops",
    "brightdata",
    "oxylabs",
    "proxycrawl",
    "serpapi",
    "zenserp",
    "anthropic",
    "mistral",
    "together",
    "anyscale",
    "modal",
    "replicate",
    "banana",
    "baseten",
    "beam",
    "cerebrium",
    "mystic",
    "pinecone",
    "weaviate",
    "qdrant",
    "chroma",
    "milvus",
    "vald",
    "langchain",
    "llamaindex",
    "haystack",
    "gptscript",
    "superagent",
    "flowise",
    "dify",
    "bisheng",
    "fastgpt",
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
    "zoox",
    "outreach",
    "secureframe",
    "logrocket",
    "neon",
    "voltus",
    "finch",
    "alloy",
    "flexport",
    "benchling",
    "gladly",
    "calm",
    "dutchie",
    "faire",
    "rippling",
    "lattice",
    "carta",
    "gusto",
    "pitch",
    "replit",
    "descript",
    "runway",
    "watershed",
    "pave",
    "checkr",
    "persona",
    "unit",
    "lithic",
    "leapsome",
    "personio",
    "multiplier",
    "oysterhr",
    "omnipresent",
    "remote-com",
    "plane",
    "remofirst",
    "hibob",
    "factorial",
    "humaans",
    "keka",
    "darwinbox",
    "springworks",
    "smallcase",
    "groww",
    "dhan",
    "upstox",
    "angelone",
    "curefit",
    "healthifyme",
    "practo",
    "pharmeasy",
    "1mg",
    "delhivery",
    "shiprocket",
    "blackbuck",
    "porter",
    "shadowfax",
    "rivigo",
    "ecom",
    "xpressbees",
    "clickpost",
    "aftership",
    "ixigo",
    "cleartrip",
    "oyo",
    "treebo",
    "zostel",
    "alpaca",
    "drivewealth",
    "tradier",
    "betterment",
    "wealthfront",
    "acorns",
    "m1finance",
    "sofi",
    "chime",
    "current",
    "varo",
    "dave",
    "brigit",
    "albert",
    "earnin",
    "dailypay",
    "payactiv",
    "wagestream",
    "salary-finance",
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
    "customer support",
    "graphic designer",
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
    "Remote India Engineering": [
      "software engineer",
      "software developer",
      "backend",
      "frontend",
      "full stack",
      "fullstack",
      "devops",
      "sre",
      "platform",
      "cloud",
      "data engineer",
      "ai engineer",
      "ml engineer",
      "qa",
      "sdet",
      "mobile",
      "embedded",
      "firmware",
      "security engineer",
    ],
    "Sales / Business Development": [
      "sales",
      "account executive",
      "account manager",
      "business development",
      "sales development representative",
      "business development representative",
      "bdr",
      "sdr",
      "partnerships",
      "partner manager",
      "sales engineer",
      "solutions consultant",
    ],
    "Marketing / Growth": [
      "marketing",
      "growth",
      "growth marketer",
      "product marketing",
      "content marketer",
      "content marketing",
      "seo",
      "demand generation",
      "performance marketing",
      "social media",
      "community",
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
    "remote india engineering",
    "sales",
    "account executive",
    "business development",
    "bdr",
    "sdr",
    "marketing",
    "growth",
    "growth marketer",
    "product marketing",
    "content marketer",
    "seo",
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
    "Remote India Engineering": [
      "javascript",
      "typescript",
      "python",
      "java",
      "react",
      "node",
      "api",
      "sql",
      "aws",
      "cloud",
      "kubernetes",
      "machine learning",
      "security",
      "mobile",
    ],
    "Sales / Business Development": [
      "sales",
      "account executive",
      "business development",
      "bdr",
      "sdr",
      "partnerships",
      "saas",
      "crm",
      "revenue",
    ],
    "Marketing / Growth": [
      "marketing",
      "growth",
      "product marketing",
      "content marketing",
      "seo",
      "performance marketing",
      "demand generation",
      "community",
      "analytics",
    ],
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

function requireConfig() {
  const missing = [
    ["TELEGRAM_TOKEN", CONFIG.TELEGRAM_TOKEN],
    ["SUPABASE_URL", CONFIG.SUPABASE_URL],
    ["SUPABASE_KEY", CONFIG.SUPABASE_KEY],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }
}

function supabaseHeaders(prefer) {
  return {
    apikey: CONFIG.SUPABASE_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseRequest(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT);
  let response;

  try {
    response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...supabaseHeaders(options.prefer),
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

async function supabasePagedRequest(path, maxRows, pageSize = CONFIG.TELEGRAM_CACHE_PAGE_SIZE) {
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

async function readJsonResponse(response, sourceName) {
  const text = await response.text();

  if (!response.ok) {
    throw new Error(
      `${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`,
    );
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
    throw new Error(
      `${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`,
    );
  }

  return text;
}

async function runSource(name, fetcher) {
  const startedAt = Date.now();

  try {
    const jobs = await fetcher();
    const safeJobs = Array.isArray(jobs) ? jobs : [];
    console.log(
      `[source] ${name}: ok, jobs=${safeJobs.length}, ms=${Date.now() - startedAt}`,
    );

    return { name, jobs: safeJobs, ok: true, ms: Date.now() - startedAt };
  } catch (err) {
    console.error(
      `[source] ${name}: failed, jobs=0, ms=${Date.now() - startedAt}, error=${err.message}`,
    );

    return {
      name,
      jobs: [],
      ok: false,
      error: err.message,
      ms: Date.now() - startedAt,
    };
  }
}

function logSourceSummary(results) {
  console.log("\nSource health summary:");

  for (const result of results) {
    const status = result.ok ? "OK" : "FAILED";
    const error = result.error ? ` | ${result.error}` : "";
    console.log(
      `- ${result.name}: ${status} | jobs=${result.jobs.length} | ms=${result.ms}${error}`,
    );
  }

  const totalJobs = results.reduce((sum, result) => sum + result.jobs.length, 0);
  const failed = results.filter((result) => !result.ok).length;
  console.log(`Total raw jobs pulled: ${totalJobs}; failed sources: ${failed}\n`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeXml(xml) {
  return xml.replace(
    /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-fA-F]+;)/g,
    "&amp;",
  );
}

async function parseXml(xml) {
  return xml2js.parseStringPromise(sanitizeXml(xml), {
    explicitArray: false,
    strict: false,
  });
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

function formatCompanySlug(slug = "") {
  return String(slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function isIndiaBasedUser(user) {
  return hasAnyTerm(
    getUserLocationText(user),
    CONFIG.LOCATION_RULES.INDIA_USER_TERMS,
  );
}

function isIndiaEligibleJob(job) {
  const jobLocationText = getJobLocationText(job);

  if (
    hasAnyTerm(
      jobLocationText,
      CONFIG.LOCATION_RULES.INDIA_EXCLUDE_PATTERNS,
    )
  ) {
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

  const isIndiaFriendly =
    hasAnyTerm(
      jobLocationText,
      CONFIG.LOCATION_RULES.INDIA_FRIENDLY_PATTERNS,
    ) || hasAnyTerm(jobLocationText, CONFIG.REMOTE_KEYWORDS);

  return isIndiaFriendly;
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

  if (range) {
    return `${range[1]}-${range[2]} years`;
  }

  const plus = text.match(/\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr)\b/);

  if (plus) {
    return `${plus[1]}+ years`;
  }

  const minimum = text.match(
    /\b(?:minimum|min|at least|over)\s+(\d{1,2})\s*(?:years|year|yrs|yr)\b/,
  );

  if (minimum) {
    return `${minimum[1]}+ years`;
  }

  const exact = text.match(
    /\b(\d{1,2})\s*(?:years|year|yrs|yr)\s+(?:of\s+)?(?:experience|professional|relevant)\b/,
  );

  if (exact) {
    return `${exact[1]} years`;
  }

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
  const title = job.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = job.company.toLowerCase().replace(/[^a-z0-9]/g, "");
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
  if (!isLocationEligibleForUser(job, user)) {
    return false;
  }

  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const stackMatches = stackTerms.filter((term) => includesTerm(text, term));
  const titleStackMatches = stackTerms.filter((term) => includesTerm(title, term));
  const titleRoleMatches = roleTerms.filter((term) => includesTerm(title, term));

  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) {
    return false;
  }

  if (!isRecentJob(job.posted)) {
    return false;
  }

  if (!stackMatches.length) {
    return false;
  }

  if (!roleTerms.length) {
    return true;
  }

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

  if (CONFIG.REMOTE_KEYWORDS.some((remote) => includesTerm(location, remote))) {
    score += 10;
  }

  if (userLocations.some((preferred) => includesTerm(location, preferred))) {
    score += 8;
  }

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

  if (details.title.length) {
    parts.push(`title: ${details.title.join(", ")}`);
  }

  if (details.keywords.length) {
    parts.push(`stack: ${details.keywords.join(", ")}`);
  }

  if (details.role.length) {
    parts.push(`role: ${details.role.join(", ")}`);
  }

  if (details.location.length) {
    parts.push(`location: ${details.location.join(", ")}`);
  }

  return parts.length ? parts.join("\n") : "profile fit";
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

async function fetchRemotive() {
  const jobs = [];
  const categories = ["software-dev", "sales", "marketing"];

  for (const category of categories) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}`,
      );
      const data = await readJsonResponse(res, `Remotive ${category}`);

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
      console.error(`Remotive ${category} failed:`, err.message);
    }

    await sleep(300);
  }

  console.log(`Remotive: ${jobs.length}`);
  return jobs;
}

async function fetchRemotiveIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  for (const query of queries.slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(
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

  console.log(`RemotiveIndia: ${jobs.length}`);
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

      let posted = "";
      posted = parseRemoteOkDate(j.date);

      jobs.push({
        id: `remoteok-${j.id}`,
        title: safeText(j.position),
        company: safeText(j.company),
        location: safeText(j.location || "Remote"),
        salary: salary.join(" - "),
        url: j.url,
        source: "RemoteOK",
        description: safeText(j.description, 500),
        posted,
      });
    }

    console.log(`RemoteOK: ${jobs.length}`);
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

    console.log(`Arbeitnow: ${jobs.length}`);
  } catch (err) {
    console.error("Arbeitnow failed:", err.message);
  }

  return jobs;
}

function getSearchQueries(users = []) {
  const baseQueries = [
    "software engineer",
    "backend",
    "frontend",
    "full stack",
    "ai engineer",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
  ];
  const userTerms = users.flatMap((user) => getUserKeywords(user)).slice(0, 40);
  const queries = uniqueTerms([...baseQueries, ...userTerms])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 14);

  return queries.length ? queries : baseQueries;
}

const JUNIOR_INDIA_SEARCH_QUERIES = [
  "software engineer",
  "associate software engineer",
  "backend",
  "junior software engineer",
  "full stack",
  "software engineer i",
  "software development engineer i",
  "sde 1",
  "sde-1",
  "frontend",
  "new grad software engineer",
  "early career software engineer",
  "graduate engineer trainee",
  "trainee software engineer",
  "entry level software engineer",
  "product engineer",
  "founding engineer",
  "1-3 years software engineer",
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
    "remote india",
    "full stack",
    "backend",
    "frontend",
    "ai engineer",
    "machine learning",
    "data engineer",
    "sales",
    "account executive",
    "business development",
    "marketing",
    "growth",
    "product marketing",
    "node",
    "react",
    "typescript",
  ])
    .filter((term) => term.length >= 3)
    .filter((term) => !["engineer", "developer"].includes(term))
    .slice(0, 22);

  return queries.length
    ? queries
    : ["software engineer", "sales", "marketing", "ai engineer"];
}

function hasIndiaUsers(users = []) {
  return users.some((user) => isIndiaBasedUser(user));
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

  console.log(`Himalayas: ${jobs.length}`);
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

  console.log(`HimalayasIndia: ${jobs.length}`);
  return jobs;
}

async function fetchJobicy(queries) {
  const jobs = [];
  const searches = queries.slice(0, 5);

  for (const query of searches) {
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

  console.log(`Jobicy: ${jobs.length}`);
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

  console.log(`Greenhouse: ${jobs.length}`);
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

  console.log(`Ashby: ${jobs.length}`);
  return jobs;
}

async function fetchLever() {
  const jobs = [];
  let successCount = 0;

  for (const company of CONFIG.LEVER_BOARDS) {
    try {
      const url = `https://api.lever.co/v0/postings/${company}?mode=json`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `Lever ${company}`);
      const postings = Array.isArray(data) ? data : [];

      if (postings.length) {
        successCount++;
      }

      console.log(`Lever ${company}: ${postings.length}`);

      for (const posting of postings) {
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

  console.log(
    `Lever: ${jobs.length} jobs from ${successCount}/${CONFIG.LEVER_BOARDS.length} companies`,
  );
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
          location: safeText(
            job.location?.city || job.location?.country || "Remote",
          ),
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

  console.log(`Workable: ${jobs.length}`);
  return jobs;
}

async function fetchFindWork() {
  const jobs = [];
  const seenJobIds = new Set();
  const searchTerms = [
    "node.js",
    "typescript",
    "backend",
    "fullstack",
    "python",
    "react",
  ];

  if (!CONFIG.FINDWORK_API_KEY) {
    console.warn("FindWork skipped: FINDWORK_API_KEY is not set.");
    console.log(`FindWork: ${jobs.length}`);
    return jobs;
  }

  for (const term of searchTerms) {
    try {
      const res = await fetchWithRetry(
        `https://findwork.dev/api/jobs/?search=${encodeURIComponent(term)}&remote=true&sort_by=date_posted`,
        {
          headers: {
            Authorization: `Token ${CONFIG.FINDWORK_API_KEY}`,
          },
        },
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
          description: safeText(
            job.text || job.keywords?.join(", ") || "",
            500,
          ),
          posted: job.date_posted ? job.date_posted.slice(0, 10) : "",
        });
      }
    } catch (_) {
    } finally {
      await sleep(1000);
    }
  }

  console.log(`FindWork: ${jobs.length}`);
  return jobs;
}

async function fetchWeWorkRemotely() {
  const jobs = [];
  const feeds = [
    "https://weworkremotely.com/categories/remote-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss",
    "https://weworkremotely.com/categories/remote-sales-and-marketing-jobs.rss",
  ];

  for (const feedUrl of feeds) {
    try {
      const res = await fetchWithRetry(feedUrl);
      const xml = await readTextResponse(res, "WeWorkRemotely");
      const parsed = await parseXml(xml);
      const channel =
        parsed?.rss?.channel || parsed?.RSS?.CHANNEL || parsed?.rss?.CHANNEL;
      const items = channel?.item || channel?.ITEM;
      if (!items) continue;

      const list = Array.isArray(items) ? items : [items];

      for (const item of list) {
        const raw = (value) =>
          (value?._?.trim?.() || value || "").toString().trim();
        const title = safeText(raw(item.title || item.TITLE || ""));
        const link = raw(item.link || item.LINK || item.guid || "");
        const desc = safeText(raw(item.description || item.DESCRIPTION || ""), 500);
        const pubDate = raw(item.pubDate || item.PUBDATE || "");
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

  console.log(`WeWorkRemotely: ${jobs.length}`);
  return jobs;
}

async function fetchJobsCollider(queries) {
  const jobs = [];

  for (const query of queries.slice(0, 5)) {
    try {
      const url = `https://jobscollider.com/api/jobs?search=${encodeURIComponent(query)}&remote=true&page=1`;
      const res = await fetchWithRetry(url);
      if (!res.ok) continue;
      const data = await readJsonResponse(res, `JobsCollider ${query}`);

      for (const j of data.jobs || data.data || []) {
        jobs.push({
          id: `jobscollider-${j.id || j.slug}`,
          title: safeText(j.title || j.job_title || ""),
          company: safeText(j.company?.name || j.company_name || ""),
          location: safeText(j.location || "Remote"),
          salary: j.salary_range ? safeText(j.salary_range) : "",
          url: j.url || j.job_url || `https://jobscollider.com/jobs/${j.slug}`,
          source: "JobsCollider",
          description: safeText(j.description || j.job_description || "", 500),
          posted: j.published_at
            ? new Date(j.published_at).toISOString().slice(0, 10)
            : "",
        });
      }

      await sleep(500);
    } catch (err) {
      console.error(`JobsCollider ${query} failed:`, err.message);
    }
  }

  console.log(`JobsCollider: ${jobs.length}`);
  return jobs;
}

async function fetchMuse() {
  const jobs = [];
  const pages = [1, 2, 3];
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const category of categories) {
    for (const page of pages) {
      try {
        const url = `https://www.themuse.com/api/public/jobs?page=${page}&category=${encodeURIComponent(
          category,
        )}`;
        const res = await fetchWithRetry(url);
        const data = await readJsonResponse(res, `TheMuse ${category} page ${page}`);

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
        console.error(`TheMuse ${category} page ${page} failed:`, err.message);
      }
    }
  }

  console.log(`TheMuse: ${jobs.length}`);
  return jobs;
}

async function fetchMuseIndia(queries) {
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
  const categories = ["Software Engineering", "Sales", "Marketing"];

  for (const query of queries.slice(0, 4)) {
    for (const category of categories) {
      for (const location of locations) {
        try {
          const url = `https://www.themuse.com/api/public/jobs?page=1&category=${encodeURIComponent(
            category,
          )}&location=${encodeURIComponent(location)}&q=${encodeURIComponent(query)}`;
          const res = await fetchWithRetry(url);
          const data = await readJsonResponse(res, `TheMuse India ${category} ${query}`);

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
          console.error(`TheMuse India ${category} ${query}/${location} failed:`, err.message);
        }
      }
    }
  }

  console.log(`TheMuseIndia: ${jobs.length}`);
  return jobs;
}

async function fetchAdzunaIndia(queries) {
  const jobs = [];
  const seenIds = new Set();

  if (!CONFIG.ADZUNA_APP_ID || !CONFIG.ADZUNA_APP_KEY) {
    console.warn("AdzunaIndia skipped: ADZUNA_APP_ID/ADZUNA_APP_KEY not set.");
    console.log(`AdzunaIndia: ${jobs.length}`);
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

  console.log(`AdzunaIndia: ${jobs.length}`);
  return jobs;
}

async function fetchAllJobs(users = []) {
  const indiaSearchQueries = getIndiaSearchQueries(users);
  console.log(`Remote India search queries: ${indiaSearchQueries.join(", ")}`);

  const results = await Promise.all([
    runSource("ProductCompanyRadar", fetchProductCompanyJobs),
    runSource("RemotiveIndia", () => fetchRemotiveIndia(indiaSearchQueries)),
    runSource("TheMuseIndia", () => fetchMuseIndia(indiaSearchQueries)),
    runSource("AdzunaIndia", () => fetchAdzunaIndia(indiaSearchQueries)),
  ]);

  logSourceSummary(results);

  return results.flatMap((result) => result.jobs);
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

async function getActiveUsers() {
  return supabaseRequest(
    "users?active=is.true&telegram_chat_id=not.is.null&select=id,name,email,telegram_chat_id,keywords,job_role,experience_level,location",
  );
}

async function loadRecentDeliveryCacheJobs() {
  const activeCutoff = new Date(
    Date.now() - CONFIG.TELEGRAM_CACHE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  return supabasePagedRequest(
    `job_cache?last_seen=gte.${encodeURIComponent(
      activeCutoff,
    )}&select=id,title,company,location,salary,url,source,description,posted,cached_at,first_seen,last_seen,status,role,level,skills,remote_scope,confidence,classification_version&order=first_seen.desc`,
    CONFIG.TELEGRAM_CACHE_SCAN_LIMIT,
  );
}

const CACHE_AUDIT_USER = { location: "India / Remote" };

function incrementCount(map, key, amount = 1) {
  const cleanKey = key || "unknown";
  map[cleanKey] = (map[cleanKey] || 0) + amount;
}

function topCounts(counts, limit = 8) {
  return Object.entries(counts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function summarizeSavedRows(rows) {
  const summary = {
    total: rows.length,
    previewReady: 0,
    freshActive: 0,
    directAts: 0,
    productCompanyRadar: 0,
    startupRadar: 0,
    startupRadarFresh: 0,
    bySource: {},
    byLocationStatus: {},
    byFreshness: {},
    byRole: {},
    startupByCompany: {},
  };

  for (const row of rows) {
    const locationFit = recruiterEngine.getLocationFit(row, CACHE_AUDIT_USER);
    const freshness = recruiterEngine.getFreshnessBucket(row);

    if (recruiterEngine.isPreviewFreshnessEligible(row)) summary.previewReady += 1;
    if (recruiterEngine.isFreshActiveJob(row)) summary.freshActive += 1;
    if (recruiterEngine.isDirectAtsJob(row)) summary.directAts += 1;
    if (row.source === "ProductCompanyRadar") summary.productCompanyRadar += 1;

    incrementCount(summary.bySource, row.source);
    incrementCount(summary.byLocationStatus, locationFit.status);
    incrementCount(summary.byFreshness, freshness);
    incrementCount(summary.byRole, row.role || "unknown");

    if (isStartupRadarCompany(row.company)) {
      summary.startupRadar += 1;
      incrementCount(summary.startupByCompany, row.company);
      if (recruiterEngine.isFreshActiveJob(row)) summary.startupRadarFresh += 1;
    }
  }

  return summary;
}

function writeCacheQualityReport(report) {
  try {
    const reportPath = path.join(process.cwd(), "reports", "latest-cache-quality.json");
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    return reportPath;
  } catch (err) {
    console.warn("Cache quality report write skipped:", err.message);
    return "";
  }
}

function printCacheQualityReport(report) {
  const saved = report.saved;

  console.log("\nCache quality proof:");
  console.log(`- Raw pulled: ${report.rawTotal}`);
  console.log(`- Cache saved: ${saved.total}`);
  console.log(`- Preview-ready saved: ${saved.previewReady}`);
  console.log(`- Fresh active saved: ${saved.freshActive}`);
  console.log(`- ProductCompanyRadar saved: ${saved.productCompanyRadar}`);
  console.log(
    `- Startup radar saved: ${saved.startupRadar} (${saved.startupRadarFresh} fresh-active)`,
  );
  console.log(
    `- Rejected: missing=${report.rejected.missing}, duplicate=${report.rejected.duplicate}, location=${report.rejected.location}, freshness=${report.rejected.freshness}`,
  );
  console.log(
    `- Saved locations: ${topCounts(saved.byLocationStatus)
      .map((item) => `${item.name} ${item.count}`)
      .join(", ") || "none"}`,
  );
  console.log(
    `- Saved sources: ${topCounts(saved.bySource)
      .map((item) => `${item.name} ${item.count}`)
      .join(", ") || "none"}`,
  );
  console.log(
    `- Startup companies: ${topCounts(saved.startupByCompany, 10)
      .map((item) => `${item.name} ${item.count}`)
      .join(", ") || "none"}`,
  );

  if (report.reportPath) {
    console.log(`- Report: ${report.reportPath}`);
  }
}

function getReportTime(value) {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) && time > 0 ? time : 0;
}

function writeDeliveryQualityReport(report) {
  try {
    const reportPath = path.join(process.cwd(), "reports", "delivery-quality-latest.json");
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    return reportPath;
  } catch (err) {
    console.warn("Delivery quality report write skipped:", err.message);
    return "";
  }
}

function buildDeliveryQualityReport(allJobs, cachedJobs, userRuns) {
  const now = Date.now();
  const sourceMap = new Map();
  const detectionLatencyHours = [];
  const directJobs = dedupeJobs(cachedJobs || []).filter(recruiterEngine.isDirectAtsJob);
  const assignedBySource = {};

  for (const job of directJobs) {
    const source = String(job.source || "Unknown");
    const stats = sourceMap.get(source) || {
      source,
      freshDirectJobs: 0,
      firstSeen2h: 0,
      firstSeen24h: 0,
      remote: 0,
      hybrid: 0,
      onsite: 0,
    };
    sourceMap.set(source, stats);
    stats.freshDirectJobs += 1;

    const firstSeenAt = getReportTime(job.first_seen || job.cached_at);
    const firstSeenAgeHours = firstSeenAt ? Math.max(0, (now - firstSeenAt) / 3600000) : null;
    if (firstSeenAgeHours !== null && firstSeenAgeHours <= 2) stats.firstSeen2h += 1;
    if (firstSeenAgeHours !== null && firstSeenAgeHours <= 24) stats.firstSeen24h += 1;

    const status = recruiterEngine.getLocationFit(job, CACHE_AUDIT_USER).status;
    if (["india_remote_verified", "india_verified", "global_india_eligible", "no_restriction_remote"].includes(status)) {
      stats.remote += 1;
    } else if (status === "india_hybrid_verified") {
      stats.hybrid += 1;
    } else if (status === "india_onsite_verified") {
      stats.onsite += 1;
    }

    const postedAt = getReportTime(job.posted);
    if (postedAt && firstSeenAt) {
      const latencyHours = (firstSeenAt - postedAt) / 3600000;
      if (latencyHours >= -30 && latencyHours <= 72) {
        detectionLatencyHours.push(Math.max(0, latencyHours));
      }
    }
  }

  const users = userRuns.map((run) => {
    for (const source of run.applyTodaySources) {
      assignedBySource[source] = (assignedBySource[source] || 0) + 1;
    }

    return {
      userId: run.userId,
      role: run.role,
      experience: run.experience,
      newApplyToday: run.newApplyToday,
      newGoodBackup: run.newGoodBackup,
      freshQualified: run.freshQualified,
      sentNow: run.sentCount,
      alreadySentBlocked: run.alreadySentBlocked,
      rejectionBreakdown: run.rejectionBreakdown,
    };
  });
  const usersWithNewApplyToday = users.filter((user) => user.newApplyToday > 0).length;
  const sortedLatency = detectionLatencyHours.sort((a, b) => a - b);
  const percentile = (fraction) => {
    if (!sortedLatency.length) return null;
    return Number(
      sortedLatency[Math.min(sortedLatency.length - 1, Math.floor(sortedLatency.length * fraction))].toFixed(1),
    );
  };

  return {
    generatedAt: new Date(now).toISOString(),
    purpose:
      "Run-local evidence for new direct-job supply and user-level novelty. It is generated from the existing scanner state and never adds a database crawl or changes delivery.",
    scan: {
      rawJobs: allJobs.length,
      cacheEligibleJobs: (cachedJobs || []).length,
      freshDirectJobs: directJobs.length,
      activeUsers: users.length,
      usersWithNewApplyToday,
      usersWithoutNewApplyToday: Math.max(0, users.length - usersWithNewApplyToday),
    },
    detectionLatency: {
      samples: sortedLatency.length,
      medianHours: percentile(0.5),
      p90Hours: percentile(0.9),
      within2h: sortedLatency.filter((hours) => hours <= 2).length,
      within6h: sortedLatency.filter((hours) => hours <= 6).length,
      within24h: sortedLatency.filter((hours) => hours <= 24).length,
    },
    sourceYield: [...sourceMap.values()].sort((a, b) => {
      if (b.freshDirectJobs !== a.freshDirectJobs) return b.freshDirectJobs - a.freshDirectJobs;
      return b.firstSeen24h - a.firstSeen24h;
    }),
    applyTodayAssignmentsBySource: assignedBySource,
    users: users.sort((a, b) => {
      if (a.newApplyToday !== b.newApplyToday) return a.newApplyToday - b.newApplyToday;
      return a.freshQualified - b.freshQualified;
    }),
    decision:
      "Review seven consecutive reports before promoting another source cohort. Source growth is justified only by additional new Apply Today jobs for target users, never raw board volume.",
  };
}

function printDeliveryQualityReport(report, reportPath) {
  console.log("\nDelivery quality proof:");
  console.log(
    `- Fresh direct jobs: ${report.scan.freshDirectJobs}; users with new Apply Today: ${report.scan.usersWithNewApplyToday}/${report.scan.activeUsers}`,
  );
  console.log(
    `- Detection latency: median=${report.detectionLatency.medianHours ?? "n/a"}h, p90=${report.detectionLatency.p90Hours ?? "n/a"}h, samples=${report.detectionLatency.samples}`,
  );
  console.log(
    `- Apply Today source assignments: ${topCounts(report.applyTodayAssignmentsBySource)
      .map((item) => `${item.name} ${item.count}`)
      .join(", ") || "none"}`,
  );
  if (reportPath) console.log(`- Report: ${reportPath}`);
}

async function saveToJobCache(jobs) {
  const seenUrls = new Set();
  const seenIds = new Set();
  const now = new Date().toISOString();
  const audit = {
    generatedAt: now,
    rawTotal: jobs.length,
    rawBySource: {},
    rawStartupRadar: 0,
    rejected: {
      missing: 0,
      duplicate: 0,
      location: 0,
      freshness: 0,
    },
    rejectedLocationStatuses: {},
    saved: {},
    reportPath: "",
  };
  const unique = [];

  for (const job of jobs) {
    incrementCount(audit.rawBySource, job.source);
    if (isStartupRadarCompany(job.company)) audit.rawStartupRadar += 1;

    if (
      !job.id ||
      !job.url
    ) {
      audit.rejected.missing += 1;
      continue;
    }

    if (seenIds.has(job.id) || seenUrls.has(job.url)) {
      audit.rejected.duplicate += 1;
      continue;
    }

    if (!recruiterEngine.isStrictIndiaCacheJob(job)) {
      const locationFit = recruiterEngine.getLocationFit(job, CACHE_AUDIT_USER);
      audit.rejected.location += 1;
      incrementCount(audit.rejectedLocationStatuses, locationFit.status);
      continue;
    }

    seenIds.add(job.id);
    seenUrls.add(job.url);
    unique.push(job);
  }

  const existingRows = await getCachedJobs(unique.map((job) => job.id));
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const enrichedRows = unique.map((job) =>
    recruiterEngine.enrichJobForCache(job, now, existingById.get(job.id)),
  );
  const freshnessEligibleRows = enrichedRows.filter((row) => {
    const ok = recruiterEngine.isCacheFreshnessEligible(row);
    if (!ok) audit.rejected.freshness += 1;
    return ok;
  });
  const rows = freshnessEligibleRows
    .map((enriched) => ({
      id: enriched.id,
      title: enriched.title || "",
      company: enriched.company || "",
      location: enriched.location || "",
      salary: enriched.salary || "",
      url: enriched.url,
      source: enriched.source || "",
      description: enriched.description || "",
      posted: enriched.posted || "",
      cached_at: now,
      first_seen: enriched.first_seen,
      last_seen: enriched.last_seen,
      status: enriched.status,
      role: enriched.role,
      level: enriched.level,
      skills: enriched.skills,
      remote_scope: enriched.remote_scope,
      confidence: enriched.confidence,
      classification_version: enriched.classification_version,
    }));

  audit.saved = summarizeSavedRows(freshnessEligibleRows);

  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);

    try {
      await supabaseRequest("job_cache", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify(batch),
      });
    } catch (err) {
      console.error(`Cache batch ${i} failed:`, err.message);
    }
  }

  const cutoff = new Date(
    Date.now() - CONFIG.ACTIVE_CACHE_WINDOW_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const archiveCutoff = new Date(
    Date.now() - recruiterEngine.CONFIG.PREVIEW_MAX_JOB_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    await supabaseRequest(`job_cache?last_seen=lt.${encodeURIComponent(cutoff)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: JSON.stringify({ status: "stale" }),
    });

    await supabaseRequest(`job_cache?posted=lt.${encodeURIComponent(archiveCutoff)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: JSON.stringify({ status: "stale" }),
    });
  } catch (err) {
    console.error("Cache stale marking failed:", err.message);
  }

  console.log(`Job cache saved: ${rows.length} jobs`);
  audit.reportPath = writeCacheQualityReport(audit);
  printCacheQualityReport(audit);

  return rows;
}

async function getCachedJobs(ids) {
  const rows = [];

  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    if (!batch.length) continue;

    const encodedIds = batch
      .map((id) => `"${String(id).replace(/"/g, '\\"')}"`)
      .join(",");

    try {
      const data = await supabaseRequest(
        `job_cache?id=in.(${encodedIds})&select=id,first_seen,cached_at`,
      );
      rows.push(...(Array.isArray(data) ? data : []));
    } catch (_) {}
  }

  return rows;
}

async function getSentJobIds(userId) {
  const rows = await supabaseRequest(
    `sent_jobs?user_id=eq.${encodeURIComponent(userId)}&select=job_id`,
  );

  return new Set(rows.map((row) => row.job_id));
}

async function cleanupExpiredSentJobs() {
  const cutoff = new Date(
    Date.now() - CONFIG.SENT_JOB_TTL_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    await supabaseRequest(
      `sent_jobs?sent_at=lt.${encodeURIComponent(cutoff)}&status=eq.sent`,
      {
        method: "DELETE",
        prefer: "return=minimal",
      },
    );
    console.log(`Cleaned up unreviewed sent_jobs older than ${cutoff}`);
  } catch (err) {
    console.error("Could not cleanup expired sent_jobs:", err.message);
  }
}

async function createSentJob(userId, jobId) {
  const rows = await supabaseRequest("sent_jobs?select=id,job_id", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({
      user_id: userId,
      job_id: jobId,
      status: "sent",
    }),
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

async function sendTelegramSafe(chatId, message, context = "telegram", extraPayload = {}) {
  try {
    await sendTelegram(chatId, message, extraPayload);
    return true;
  } catch (err) {
    console.error(`${context} failed:`, err.message);
    return false;
  }
}

async function sendTelegramFeedbackPrompt(chatId, scope = "daily") {
  return sendTelegramSafe(
    chatId,
    "Quick check: did today's jobs look correct for your profile?",
    `Feedback prompt failed for ${chatId}`,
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
  const freshness = recruiterEngine.getFreshnessInfo(job);

  const freshnessLine =
    freshness.bucket === "hot"
      ? `⚡ <b>${escapeHtml(freshness.label)} — apply early</b>\n\n`
      : ["fresh", "recent", "newly_discovered"].includes(freshness.bucket)
        ? `🕐 ${escapeHtml(freshness.label)}\n\n`
        : ``;

  const message = `${freshnessLine}💼 <b>${escapeHtml(job.title)}</b>
🏢 ${escapeHtml(job.company || "Not listed")}
📍 ${escapeHtml(job.location || "Remote")}
💰 ${escapeHtml(salary)}
🧠 ${escapeHtml(experience)}
⭐ Opportunity: ${score} · via ${escapeHtml(job.source)}

🎯 Why matched: ${escapeHtml(matched)}

🔗 <a href="${escapeHtml(job.url)}">Apply directly →</a>`;

  try {
    await sendTelegram(user.telegram_chat_id, message, {
      reply_markup: JSON.stringify({
        inline_keyboard: [
          [
            {
              text: "✅ Applied",
              callback_data: `a:${sentJob.id}`,
            },
            {
              text: "⏭ Skip",
              callback_data: `s:${sentJob.id}`,
            },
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

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function runForUser(user, jobs) {
  const sentJobs = await getSentJobIds(user.id);
  const uniqueJobs = dedupeJobs(jobs);
  const applyTodayLimit = Math.min(CONFIG.MAX_JOBS_PER_USER, 5);
  const freshActive = uniqueJobs.filter(recruiterEngine.isFreshActiveJob);
  const locationEligible = freshActive.filter((job) =>
    recruiterEngine.isLocationEligibleForUser(job, user),
  );
  const verifiedLocationEligible = locationEligible.filter((job) =>
    recruiterEngine.isVerifiedLocationEligibleForUser(job, user),
  );
  const indiaPossible = locationEligible.length - verifiedLocationEligible.length;
  const experienceHidden = locationEligible.filter((job) =>
    recruiterEngine.getExperienceFit(job, user).hidden,
  );
  const experienceEligible = verifiedLocationEligible.filter((job) =>
    recruiterEngine.isExperienceEligibleForUser(job, user),
  );
  const matched = verifiedLocationEligible.filter((job) =>
    recruiterEngine.matchesJobForUser(job, user),
  );
  const decisionQueue = recruiterEngine.buildUserDecisionQueue(uniqueJobs, user, {
    applyTodayLimit,
    goodBackupLimit: CONFIG.MAX_JOBS_PER_USER,
    verifiedWebLimit: CONFIG.MAX_JOBS_PER_USER,
    verifiedWebFreshnessWindow: "preview",
    freshnessWindow: "preview",
    maxPerCompany: 1,
    excludeJobIds: sentJobs,
  });
  const shortlisted = [
    ...decisionQueue.applyToday,
    ...decisionQueue.goodBackup,
    ...decisionQueue.verifiedWeb,
  ]
    .sort(recruiterEngine.compareDecisionQueueItems)
    .slice(0, CONFIG.MAX_JOBS_PER_USER);
  const finalJobs = shortlisted;
  let sentCount = 0;

  console.log(
    `${user.email || user.id}: raw=${jobs.length}, unique=${uniqueJobs.length}, freshActive=${freshActive.length}, locationEligible=${locationEligible.length}, indiaPossible=${indiaPossible}, verifiedLocation=${verifiedLocationEligible.length}, experienceHidden=${experienceHidden.length}, experienceEligible=${experienceEligible.length}, matched=${matched.length}, freshQualified=${decisionQueue.totalQualified}, applyToday=${decisionQueue.applyToday.length}, goodBackup=${decisionQueue.goodBackup.length}, verifiedWeb=${decisionQueue.verifiedWeb.length}, telegramShortlist=${shortlisted.length}, alreadySent=${decisionQueue.breakdown.alreadySent}, telegramCap=${CONFIG.MAX_JOBS_PER_USER}`,
  );

  for (const item of finalJobs) {
    try {
      await sendJob(user, item.job, item.score, item.details);
      sentCount++;
      await sleep(1200);
    } catch (err) {
      console.error(`Send failed for ${user.email || user.id}:`, err.message);
    }
  }

  if (sentCount > 0) {
    const summary = `📊 <b>Next Offer — Apply Today</b>

📦 Fresh direct matches: ${shortlisted.length}
🆕 Sent now: ${sentCount}
🛡️ Only exact-role, India-eligible, direct-company jobs cleared this alert.`;

    await sendTelegramSafe(
      user.telegram_chat_id,
      summary
        .replace("Fresh direct matches", "Fresh strong matches")
        .replace(
          "Only exact-role, India-eligible, direct-company jobs cleared this alert.",
          "Remote-first, India-eligible jobs from direct company sources and verified startup sources only.",
        ),
      `Summary send failed for ${user.email || user.id}`,
    );
    await sendTelegramFeedbackPrompt(user.telegram_chat_id, "daily");
  }

  return {
    sentCount,
    userId: user.id,
    role: user.job_role || "",
    experience: user.experience_level || "",
    newApplyToday: decisionQueue.applyToday.length,
    newGoodBackup: decisionQueue.goodBackup.length,
    newVerifiedWeb: decisionQueue.verifiedWeb.length,
    freshQualified: decisionQueue.totalQualified,
    alreadySentBlocked: decisionQueue.breakdown.alreadySent,
    applyTodaySources: decisionQueue.applyToday.map((item) => item.job.source || "Unknown"),
    rejectionBreakdown: {
      freshness: decisionQueue.breakdown.freshness,
      location: decisionQueue.breakdown.location,
      role: decisionQueue.breakdown.role,
      level: decisionQueue.breakdown.level,
      lowScore: decisionQueue.breakdown.lowScore,
    },
  };
}

async function run() {
  console.log("\nNext Offer multi-user run started\n");
  requireConfig();
  await cleanupExpiredSentJobs();

  const activeUsers = await getActiveUsers();
  const users = activeUsers.filter(isIndiaBasedUser);
  const skippedUsers = activeUsers.length - users.length;
  console.log(`Active users: ${activeUsers.length}; Remote India users: ${users.length}`);
  if (skippedUsers > 0) {
    console.log(`Skipped ${skippedUsers} non-India users because beta is India / Remote only.`);
  }

  if (!users.length) {
    console.log("No active India / Remote users with Telegram chat IDs.");
    return;
  }

  let warmCacheJobs = [];
  try {
    warmCacheJobs = await loadRecentDeliveryCacheJobs();
    console.log(
      `Warm delivery cache loaded: ${warmCacheJobs.length} jobs from last ${CONFIG.TELEGRAM_CACHE_WINDOW_DAYS} days`,
    );
  } catch (err) {
    console.error("Warm delivery cache load failed:", err.message);
  }

  const allJobs = await fetchAllJobs(users);
  const cachedJobs = await saveToJobCache(allJobs);
  const deliveryJobs = dedupeJobs([
    ...warmCacheJobs,
    ...((cachedJobs && cachedJobs.length ? cachedJobs : allJobs) || []),
  ]);
  console.log(`Raw jobs: ${allJobs.length}; delivery pool=${deliveryJobs.length}`);

  let totalSent = 0;
  const userRuns = [];

  for (const user of users) {
    const userRun = await runForUser(user, deliveryJobs);
    totalSent += userRun.sentCount;
    userRuns.push(userRun);
  }

  const deliveryQuality = buildDeliveryQualityReport(allJobs, deliveryJobs, userRuns);
  const deliveryReportPath = writeDeliveryQualityReport(deliveryQuality);
  printDeliveryQualityReport(deliveryQuality, deliveryReportPath);

  console.log(`\nComplete. Sent ${totalSent} jobs across ${users.length} users.\n`);
}

async function runSourceDiagnostics() {
  console.log("\nNext Offer source diagnostics started\n");
  const allJobs = await fetchAllJobs([]);
  const uniqueJobs = dedupeJobs(allJobs);
  console.log(
    `Source diagnostics complete. Raw jobs=${allJobs.length}; unique jobs=${uniqueJobs.length}. No Telegram messages sent.\n`,
  );
}

async function start() {
  if (process.env.SOURCE_DIAGNOSTICS === "true") {
    await runSourceDiagnostics();
    return;
  }

  await run();

  if (process.env.GITHUB_ACTIONS === "true" || process.env.RUN_ONCE === "true") {
    console.log("Run-once mode complete.");
    return;
  }

  cron.schedule(
    CONFIG.CRON_SCHEDULE,
    async () => {
      try {
        await run();
      } catch (err) {
        console.error("Scheduled run failed:", err.message);
      }
    },
    {
      timezone: CONFIG.CRON_TIMEZONE,
    },
  );

  console.log(`Cron running: ${CONFIG.CRON_SCHEDULE} ${CONFIG.CRON_TIMEZONE}`);
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
