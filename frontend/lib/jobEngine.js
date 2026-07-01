const COMPANY_REGISTRY = require("./companyRegistry");

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  FINDWORK_API_KEY: process.env.FINDWORK_API_KEY,
  ADZUNA_APP_ID: process.env.ADZUNA_APP_ID,
  ADZUNA_APP_KEY: process.env.ADZUNA_APP_KEY,

  MAX_JOBS_PER_USER: 5,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: process.env.CRON_SCHEDULE || "0 8 * * *",
  CRON_TIMEZONE: process.env.CRON_TIMEZONE || "Asia/Kolkata",
  MAX_JOB_AGE_DAYS: 7,
  MAX_FIRST_SEEN_AGE_DAYS: 7,
  ACTIVE_CACHE_WINDOW_HOURS: 36,
  MIN_SCORE: 70,
  SOURCE_COUNT: 15,
  SENT_JOB_TTL_DAYS: 90,
  CLASSIFICATION_VERSION: 1,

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
    jvaa: ["java"],
    jav: ["java"],
    go: ["go", "golang"],
    golang: ["go", "golang"],
    aws: ["aws", "amazon web services", "lambda", "ecs", "s3", "cloud"],
    mongodb: ["mongodb", "mongo", "database", "nosql"],
    database: ["database", "sql", "postgres", "postgresql", "mysql", "mongodb", "nosql"],
    llm: ["llm", "large language model", "openai"],
    ai: ["ai", "ml", "machine learning", "llm", "openai"],
    react: ["react", "react.js", "next.js", "frontend"],
    "express.js": ["express", "node"],
    expressjs: ["express", "node"],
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
    springboot: ["springboot", "spring boot", "spring", "java"],
    "spring boot": ["springboot", "spring boot", "spring", "java"],
    springbooot: ["springboot", "spring boot", "spring"],
    sprinboot: ["springboot", "spring boot", "spring"],
    "spring bot": ["springboot", "spring boot", "spring"],
    restapi: ["restapi", "rest api", "api"],
    "rest api": ["restapi", "rest api", "api"],
    restapis: ["restapi", "rest api", "api"],
    "springboot and restapi": [
      "springboot",
      "spring boot",
      "spring",
      "restapi",
      "rest api",
      "api",
      "java",
    ],
    springbootandrestapi: [
      "springboot",
      "spring boot",
      "spring",
      "restapi",
      "rest api",
      "api",
      "java",
    ],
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
    "Platform Engineer": ["platform", "infrastructure", "devops", "sre", "kubernetes"],
    "Cloud Engineer": ["cloud", "aws", "gcp", "azure", "infrastructure", "devops"],
    "Data Engineer": ["data engineer", "etl", "pipeline", "sql", "python"],
    "AI / ML Engineer": ["ai", "ml", "machine learning", "llm", "python", "software engineer"],
    "QA / SDET": ["qa", "sdet", "quality assurance", "test automation", "automation engineer"],
    "Security Engineer": ["security", "application security", "cloud security", "devsecops"],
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
    "Platform Engineer": ["kubernetes", "docker", "terraform", "aws", "gcp", "ci cd", "helm"],
    "Cloud Engineer": ["aws", "gcp", "azure", "terraform", "kubernetes", "docker"],
    "Data Engineer": ["python", "sql", "etl", "pipeline", "spark", "airflow"],
    "AI / ML Engineer": ["python", "llm", "machine learning", "ai", "ml", "openai", "pytorch"],
    "QA / SDET": ["qa", "sdet", "test automation", "selenium", "playwright", "api testing"],
    "Security Engineer": ["security", "appsec", "cloud security", "devsecops", "iam", "kubernetes"],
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
      "remote us",
      "remote usa",
      "remote united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote taiwan",
      "remote israel",
      "remote europe",
      "remote eu",
      "united states",
      "usa",
      "california",
      "san francisco",
      "new york",
      "canada",
      "toronto",
      "vancouver",
      "ontario",
      "united kingdom",
      "london",
      "taiwan",
      "taipei",
      "israel",
      "tel aviv",
      "north america",
      "americas",
      "united states only",
      "must be authorized to work in the us",
      "must be authorized to work in the united states",
      "authorized to work in the us",
      "authorized to work in the united states",
      "legally authorized to work in the us",
      "legally authorized to work in the united states",
      "us citizens only",
      "u.s. citizens only",
      "eu only",
      "europe only",
      "emea only",
      "uk only",
      "united kingdom only",
      "canada only",
      "australia only",
      "must have right to work in",
    ],

    INDIA_LOCATION_EXCLUDE_PATTERNS: [
      "remote us",
      "remote usa",
      "remote united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote taiwan",
      "remote israel",
      "remote europe",
      "remote eu",
      "united states",
      "usa",
      "california",
      "san francisco",
      "new york",
      "canada",
      "toronto",
      "vancouver",
      "ontario",
      "united kingdom",
      "london",
      "taiwan",
      "taipei",
      "israel",
      "tel aviv",
      "north america",
      "americas",
      "europe",
      "emea",
      "australia",
    ],

    INDIA_RESTRICTION_PATTERNS: [
      "us only",
      "u.s. only",
      "usa only",
      "us based only",
      "u.s. based only",
      "united states only",
      "must be authorized to work in the us",
      "must be authorized to work in the united states",
      "authorized to work in the us",
      "authorized to work in the united states",
      "legally authorized to work in the us",
      "legally authorized to work in the united states",
      "us citizens only",
      "u.s. citizens only",
      "eu only",
      "europe only",
      "emea only",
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

    INDIA_OFFICE_PATTERNS: [
      "india",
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
      "kolkata",
    ],

    INDIA_WORLDWIDE_PATTERNS: [
      "remote worldwide",
      "worldwide remote",
      "remote anywhere",
      "anywhere in the world",
      "work from anywhere",
      "fully remote worldwide",
      "global remote",
      "remote global",
    ],

    INDIA_POSSIBLE_PATTERNS: [
      "remote",
      "distributed",
      "remote first",
      "remote-first",
      "apac",
      "asia",
      "asia pacific",
    ],

    INDIA_HARD_REJECT_PATTERNS: [
      "us only",
      "u.s. only",
      "usa only",
      "united states only",
      "remote us",
      "remote usa",
      "remote united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote europe",
      "remote eu",
      "remote taiwan",
      "remote israel",
      "remote within the us",
      "remote within united states",
      "must be based in the us",
      "must be based in united states",
      "must be authorized to work in the us",
      "must be authorized to work in the united states",
      "authorized to work in the us",
      "authorized to work in the united states",
      "requires us work authorization",
      "legally authorized to work in the us",
      "legally authorized to work in the united states",
      "us citizens only",
      "u.s. citizens only",
      "uk only",
      "united kingdom only",
      "must be based in uk",
      "europe only",
      "eu only",
      "emea only",
      "must be based in europe",
      "canada only",
      "australia only",
      "must have right to work in",
      "est timezone",
      "edt timezone",
      "pst timezone",
      "pdt timezone",
      "cst timezone",
      "cdt timezone",
      "mst timezone",
      "mdt timezone",
      "us timezone",
      "usa timezone",
      "united states timezone",
      "north america timezone",
      "americas timezone",
      "europe timezone",
      "uk timezone",
      "emea timezone",
      "dublin",
      "ireland",
      "london",
      "berlin",
      "germany",
      "paris",
      "france",
      "toronto",
      "vancouver",
      "sydney",
      "melbourne",
      "new york",
      "san francisco",
      "seattle",
      "austin",
      "chicago",
      "boston",
    ],

    VAGUE_REGION_PATTERNS: [
      "apac",
      "asia pacific",
      "emea",
      "latam",
      "europe",
      "north america",
      "south america",
      "middle east",
    ],
  },

  ROLE_FAMILIES: {
    backend: [
      "backend",
      "back end",
      "api engineer",
      "server engineer",
      "node engineer",
      "java backend",
      "python backend",
      "golang backend",
    ],
    frontend: [
      "frontend",
      "front end",
      "react engineer",
      "ui engineer",
      "web engineer",
      "javascript engineer",
    ],
    fullstack: ["full stack", "fullstack"],
    devops: [
      "devops",
      "dev ops",
      "sre",
      "site reliability",
      "platform engineer",
      "infrastructure engineer",
      "cloud engineer",
    ],
    ai: [
      "ai engineer",
      "ml engineer",
      "machine learning engineer",
      "llm engineer",
      "applied ai",
      "applied machine learning",
    ],
    security: [
      "security engineer",
      "application security",
      "appsec",
      "cloud security",
      "devsecops",
    ],
    data: ["data engineer", "etl", "analytics engineer", "pipeline engineer"],
    qa: ["qa engineer", "quality assurance", "sdet", "automation engineer", "test engineer"],
    mobile: ["mobile", "android", "ios", "react native", "flutter", "swift", "kotlin"],
    embedded: ["embedded", "firmware", "rtos", "bare metal", "device driver"],
    fpga: ["fpga", "rtl", "vhdl", "verilog"],
    hardware: ["hardware engineer", "pcb", "schematic", "electronics engineer"],
    iot: ["iot engineer", "internet of things", "edge engineer"],
    software: ["software engineer", "software developer"],
    management: ["engineering manager", "software engineering manager", "director", "head of", "vp engineering"],
    design: ["product designer", "ux designer", "ui designer", "visual designer", "graphic designer"],
    product: ["product manager", "project manager", "program manager", "scrum master"],
    sales: [
      "sales",
      "account executive",
      "business development",
      "partnerships",
      "partner manager",
      "startup partnerships",
    ],
    marketing: ["marketing", "seo", "growth marketer", "content marketer"],
    support: ["customer support", "technical support", "support engineer", "customer success"],
    content: ["content writer", "copywriter", "editor"],
    hr: ["recruiter", "talent acquisition", "people operations", "hr "],
    finance: [
      "accountant",
      "finance",
      "payroll",
      "bookkeeper",
      "tax",
      "tax analyst",
      "indirect tax",
      "financial analyst",
      "accounting",
    ],
  },

  USER_ROLE_FAMILIES: {
    "Backend Engineer": ["backend", "fullstack", "software"],
    "Full Stack Engineer": ["fullstack", "backend", "frontend", "software"],
    "Frontend Engineer": ["frontend", "fullstack", "software"],
    "DevOps / SRE": ["devops"],
    "DevOps Engineer": ["devops"],
    "Platform Engineer": ["devops", "software"],
    "Cloud Engineer": ["devops", "software"],
    SRE: ["devops"],
    "Data Engineer": ["data", "software"],
    "AI / ML Engineer": ["ai", "software", "data"],
    "QA / SDET": ["qa", "software"],
    "Security Engineer": ["security", "devops", "software"],
    "Mobile Developer": ["mobile"],
    "Software Engineer": ["software", "backend", "frontend", "fullstack"],
    "Embedded Engineer": ["embedded", "firmware", "iot"],
    "Firmware Engineer": ["firmware", "embedded", "iot"],
    "FPGA Engineer": ["fpga", "hardware", "embedded"],
    "Hardware Engineer": ["hardware", "fpga", "iot"],
    "IoT Engineer": ["iot", "embedded", "firmware", "hardware"],
    "Data Center Engineer": ["hardware", "devops", "software"],
  },

  KEYWORD_ROLE_FAMILIES: {
    backend: ["backend"],
    "back end": ["backend"],
    api: ["backend"],
    server: ["backend"],
    frontend: ["frontend"],
    "front end": ["frontend"],
    react: ["frontend"],
    "next.js": ["frontend", "fullstack"],
    nextjs: ["frontend", "fullstack"],
    fullstack: ["fullstack", "backend", "frontend"],
    "full stack": ["fullstack", "backend", "frontend"],
    "software engineer": ["software", "backend", "frontend", "fullstack"],
    "software developer": ["software", "backend", "frontend", "fullstack"],
    devops: ["devops"],
    sre: ["devops"],
    "data engineer": ["data"],
    "machine learning": ["ai", "data"],
    ml: ["ai", "data"],
    ai: ["ai"],
    qa: ["qa"],
    sdet: ["qa"],
    mobile: ["mobile"],
    android: ["mobile"],
    ios: ["mobile"],
    embedded: ["embedded"],
    firmware: ["embedded"],
    fpga: ["fpga"],
  },

  REJECT_ROLE_FAMILIES: [
    "design",
    "management",
    "product",
    "sales",
    "marketing",
    "support",
    "content",
    "hr",
    "finance",
  ],
};

Object.assign(CONFIG, COMPANY_REGISTRY);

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
    return value.flatMap(normalizeList).filter(Boolean);
  }

  const raw = String(value || "");
  const primaryParts = raw
    .split(/[,;\n|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const parts = primaryParts.length ? primaryParts : [raw.trim()].filter(Boolean);

  return parts.flatMap((part) => {
    const connectorParts = part
      .split(/\s+(?:and|with)\s+|&|\+/i)
      .map((item) => item.trim())
      .filter(Boolean);

    return connectorParts.length > 1 ? [part, ...connectorParts] : [part];
  });
}

function normalizeTerm(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/\bu\.s\.a?\.?/g, "us")
    .replace(/\bnode\s*[-.]?\s*js\b/g, "nodejs")
    .replace(/\bnext\s*[-.]?\s*js\b/g, "nextjs")
    .replace(/\bexpress\s*[-.]?\s*js\b/g, "express")
    .replace(/\bspring\s*[-.]?\s*boot\b/g, "springboot")
    .replace(/\bspringbo+t\b/g, "springboot")
    .replace(/\bsprinboot\b/g, "springboot")
    .replace(/\bspring\s+bot\b/g, "springboot")
    .replace(/\brest\s*[-.]?\s*api\b/g, "restapi")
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

function getStackTerms(user) {
  const explicitKeywords = normalizeList(user.keywords);
  const explicitTerms = uniqueTerms(explicitKeywords.flatMap(expandTerm));
  const hasSpecificKeyword = hasSpecificStackKeywords(user);

  if (hasSpecificKeyword) {
    return explicitTerms;
  }

  const roleStackTerms = uniqueTerms(
    (CONFIG.ROLE_STACK_HINTS[String(user.job_role || "").trim()] || []).flatMap(
      expandTerm,
    ),
  );

  if (explicitTerms.length || roleStackTerms.length) {
    return uniqueTerms([...explicitTerms, ...roleStackTerms]);
  }

  return uniqueTerms(CONFIG.DEFAULT_KEYWORDS.flatMap(expandTerm));
}

function getKeywordRoleFamilies(user) {
  const keywordTerms = uniqueTerms(normalizeList(user.keywords).flatMap(expandTerm));
  const families = [];

  for (const term of keywordTerms) {
    for (const [keyword, roleFamilies] of Object.entries(CONFIG.KEYWORD_ROLE_FAMILIES)) {
      if (includesTerm(term, keyword) || includesTerm(keyword, term)) {
        families.push(...roleFamilies);
      }
    }
  }

  return uniqueTerms(families);
}

function hasSpecificStackKeywords(user) {
  const genericTerms = new Set(CONFIG.GENERIC_PROFILE_TERMS.map(normalizeTerm));

  return normalizeList(user.keywords).some((keyword) => {
    const normalized = normalizeTerm(keyword);
    return normalized && !genericTerms.has(normalized);
  });
}

function getJobText(job) {
  return normalizeTerm(`${job.title || ""} ${job.company || ""} ${job.description || ""}`);
}

function includesTerm(text, term) {
  const normalized = normalizeTerm(term);
  if (!normalized) return false;
  const normalizedText = normalizeTerm(text);
  const escaped = normalized
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const boundaryPattern = new RegExp(
    `(^|[^a-z0-9+#.])${escaped}($|[^a-z0-9+#.])`,
  );

  return boundaryPattern.test(normalizedText);
}

function hasAnyTerm(text, terms) {
  return terms.some((term) => includesTerm(text, term));
}

function makeJobFingerprint(job) {
  const title = String(job.title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const company = String(job.company || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${title}::${company}`;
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

function isIndiaBasedUser(user) {
  const locationText = normalizeTerm(normalizeList(user.location).join(" "));
  return CONFIG.LOCATION_RULES.INDIA_USER_TERMS.some((term) =>
    includesTerm(locationText, term),
  );
}

function getIndiaEligibility(job) {
  const locationText = normalizeTerm(job.location || "");
  const fullText = normalizeTerm(
    `${job.title || ""} ${job.location || ""} ${job.description || ""}`,
  );
  const hasIndiaSignal = hasAnyTerm(
    fullText,
    CONFIG.LOCATION_RULES.INDIA_OFFICE_PATTERNS,
  );
  const hasWorldwideSignal = hasAnyTerm(
    fullText,
    CONFIG.LOCATION_RULES.INDIA_WORLDWIDE_PATTERNS,
  );
  const hardReject = CONFIG.LOCATION_RULES.INDIA_HARD_REJECT_PATTERNS.find((term) =>
    includesTerm(fullText, term),
  );

  if (hardReject && !hasIndiaSignal) {
    return {
      status: "india_rejected",
      reason: `Restricted location: ${hardReject}`,
      verified: false,
      possible: false,
    };
  }

  if (hasIndiaSignal) {
    return {
      status: "india_verified",
      reason: "India mentioned directly",
      verified: true,
      possible: false,
    };
  }

  if (hasWorldwideSignal) {
    return {
      status: "india_verified",
      reason: "Worldwide remote",
      verified: true,
      possible: false,
    };
  }

  const vagueRegion = CONFIG.LOCATION_RULES.VAGUE_REGION_PATTERNS.find((term) =>
    includesTerm(fullText, term),
  );
  if (vagueRegion) {
    return {
      status: "india_possible",
      reason: `${vagueRegion.toUpperCase()} mentioned, India not confirmed`,
      verified: false,
      possible: true,
    };
  }

  const possibleSignal = CONFIG.LOCATION_RULES.INDIA_POSSIBLE_PATTERNS.find((term) =>
    includesTerm(fullText, term) || includesTerm(locationText, term),
  );
  if (possibleSignal) {
    return {
      status: "india_possible",
      reason: "Remote mentioned, India not confirmed",
      verified: false,
      possible: true,
    };
  }

  return {
    status: "india_rejected",
    reason: "No India or worldwide remote signal",
    verified: false,
    possible: false,
  };
}

function isIndiaEligibleJob(job) {
  return getIndiaEligibility(job).status !== "india_rejected";
}

function isLocationEligibleForUser(job, user) {
  if (isIndiaBasedUser(user)) {
    return isIndiaEligibleJob(job);
  }

  return true;
}

function isVerifiedLocationEligibleForUser(job, user) {
  if (isIndiaBasedUser(user)) {
    return getIndiaEligibility(job).status === "india_verified";
  }

  return isLocationEligibleForUser(job, user);
}

function getDateTime(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function getAgeDays(value) {
  const time = getDateTime(value);
  if (!time) return null;
  return (Date.now() - time) / (1000 * 60 * 60 * 24);
}

function isFreshActiveJob(job) {
  if (String(job.status || "active").toLowerCase() !== "active") {
    return false;
  }

  const postedAge = getAgeDays(job.posted);
  if (postedAge !== null && postedAge > CONFIG.MAX_JOB_AGE_DAYS) {
    return false;
  }

  const firstSeenAge = getAgeDays(job.first_seen || job.cached_at);
  if (firstSeenAge !== null && firstSeenAge > CONFIG.MAX_FIRST_SEEN_AGE_DAYS) {
    return false;
  }

  const lastSeenAgeHours =
    getAgeDays(job.last_seen || job.cached_at) !== null
      ? getAgeDays(job.last_seen || job.cached_at) * 24
      : null;

  if (lastSeenAgeHours !== null && lastSeenAgeHours > CONFIG.ACTIVE_CACHE_WINDOW_HOURS) {
    return false;
  }

  return true;
}

function getFreshnessBucket(job) {
  const age = getAgeDays(job.first_seen || job.posted || job.cached_at);

  if (age === null) return "unknown";
  if (age <= 0.25) return "very_high";
  if (age <= 3) return "high";
  if (age <= 7) return "medium";
  return "hidden";
}

function isDirectAtsJob(job) {
  return ["greenhouse", "ashby", "lever", "workable"].includes(
    normalizeTerm(job.source || ""),
  );
}

function getRoleFamilyScores(job) {
  const title = normalizeTerm(job.title || "");
  const text = getJobText(job);
  const scores = {};

  for (const [family, terms] of Object.entries(CONFIG.ROLE_FAMILIES)) {
    let score = 0;

    for (const term of terms) {
      if (includesTerm(title, term)) score += 4;
      else if (includesTerm(text, term)) score += 1;
    }

    if (score > 0) scores[family] = score;
  }

  return scores;
}

function classifyJob(job) {
  if (job.role && job.confidence) {
    return {
      role: String(job.role),
      confidence: Number(job.confidence) || 0.5,
      level: job.level || classifyLevel(job),
      experience_level: job.experience_level || classifyExperienceLevel(job),
      skills: normalizeList(job.skills),
      remote_scope: job.remote_scope || classifyRemoteScope(job),
    };
  }

  const scores = getRoleFamilyScores(job);
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [role = "unknown", rawScore = 0] = ranked[0] || [];
  const confidence = Math.min(0.98, rawScore >= 6 ? 0.9 : rawScore >= 4 ? 0.75 : 0.55);

  return {
    role,
    confidence,
    level: classifyLevel(job),
    experience_level: classifyExperienceLevel(job),
    skills: extractJobSkills(job),
    remote_scope: classifyRemoteScope(job),
  };
}

function isClearlyRejectedRole(job) {
  const classification = classifyJob(job);
  return CONFIG.REJECT_ROLE_FAMILIES.includes(classification.role);
}

function classifyLevel(job) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title || "");

  if (hasAnyTerm(title, ["intern", "internship", "new grad", "graduate", "entry level"])) {
    return "entry";
  }

  if (hasAnyTerm(title, ["staff", "principal", "lead", "architect", "head of", "director"])) {
    return "lead";
  }

  if (hasAnyTerm(title, ["senior", "sr "]) || hasAnyTerm(text, ["5+ years", "6+ years"])) {
    return "senior";
  }

  if (hasAnyTerm(text, ["2+ years", "3+ years", "4+ years"])) {
    return "mid";
  }

  return "unknown";
}

function normalizeExperienceLevel(value = "") {
  const text = normalizeTerm(value);

  if (
    text.includes("senior") ||
    text.includes("manager") ||
    text.includes("lead")
  ) {
    return "senior_manager";
  }

  if (text.includes("4+")) return "4_plus";
  if (text.includes("4 plus")) return "4_plus";
  if (text.includes("4 years")) return "4_plus";
  if (text.includes("2-4")) return "2_4";
  if (text.includes("2 to 4")) return "2_4";
  if (text.includes("0-2")) return "0_2";
  if (text.includes("0 to 2")) return "0_2";
  if (text.includes("entry") || text.includes("junior")) return "0_2";

  return "0_2";
}

function getUserExperienceLevel(user = {}) {
  if (user.experience_level) {
    return normalizeExperienceLevel(user.experience_level);
  }

  const years = Number(user.years_experience);

  if (Number.isFinite(years)) {
    if (years < 2) return "0_2";
    if (years < 4) return "2_4";
    return "4_plus";
  }

  return "0_2";
}

function extractRequiredYears(job) {
  const text = normalizeTerm(`${job.title || ""} ${job.description || ""}`);
  const signals = [];
  const patterns = [
    /\b(\d{1,2})\s*\+\s*(?:years|year|yrs|yr|yoe)\b/g,
    /\b(?:minimum|min|at least|over)\s+(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/g,
    /\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\s+(?:of\s+)?(?:experience|professional|relevant)\b/g,
    /\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/g,
  ];
  const rangePattern =
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/g;

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      signals.push({
        min: Number(match[1]),
        max: null,
      });
    }
  }

  for (const match of text.matchAll(rangePattern)) {
    signals.push({
      min: Number(match[1]),
      max: Number(match[2]),
    });
  }

  const cleanSignals = signals.filter((item) => Number.isFinite(item.min));

  if (!cleanSignals.length) {
    return { min: null, max: null };
  }

  return cleanSignals.sort((a, b) => a.min - b.min)[0];
}

function getExperienceSignals(job) {
  const title = normalizeTerm(job.title || "");
  const text = getJobText(job);
  const requiredYears = extractRequiredYears(job);
  const managerTitle = hasAnyTerm(title, [
    "manager",
    "director",
    "head of",
    "vp",
    "chief",
  ]);
  const seniorTitle = hasAnyTerm(title, [
    "senior",
    "sr",
    "staff",
    "principal",
    "lead",
    "architect",
  ]);
  const staffPlusTitle = hasAnyTerm(title, [
    "staff",
    "principal",
    "architect",
    "director",
    "head of",
    "vp",
  ]);
  const sde2PlusTitle = hasAnyTerm(title, [
    "sde 2",
    "sde ii",
    "software engineer 2",
    "software engineer ii",
    "software engineer 3",
    "software engineer iii",
    "engineer 3",
    "engineer iii",
  ]);
  const entryTitle = hasAnyTerm(title, [
    "junior",
    "associate",
    "entry level",
    "new grad",
    "graduate",
    "intern",
    "software engineer i",
    "engineer i",
    "sde 1",
    "sde i",
  ]);
  const earlyText = hasAnyTerm(text, [
    "0+ years",
    "1+ years",
    "2+ years",
    "0 to 2 years",
    "1 to 2 years",
  ]);

  return {
    title,
    requiredYears,
    managerTitle,
    seniorTitle,
    staffPlusTitle,
    sde2PlusTitle,
    entryTitle,
    earlyText,
  };
}

function classifyExperienceLevel(job) {
  const signals = getExperienceSignals(job);
  const minYears = signals.requiredYears.min;

  if (signals.managerTitle) return "manager";
  if (signals.staffPlusTitle || signals.seniorTitle) return "senior";
  if (signals.sde2PlusTitle) return "mid";
  if (signals.entryTitle || signals.earlyText) return "early";
  if (minYears !== null && minYears >= 5) return "senior";
  if (minYears !== null && minYears >= 3) return "mid";
  if (minYears !== null && minYears <= 2) return "early";

  return "unknown";
}

function getStackHitWeight(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title || "");

  return getStackTerms(user).reduce((score, term) => {
    if (includesTerm(title, term)) return score + 2;
    if (includesTerm(text, term)) return score + 1;
    return score;
  }, 0);
}

function getExperienceFit(job, user) {
  const stage = getUserExperienceLevel(user);
  const signals = getExperienceSignals(job);
  const minYears = signals.requiredYears.min;
  const stackHitWeight = getStackHitWeight(job, user);
  const level = classifyExperienceLevel(job);
  const seniorOrManager =
    signals.managerTitle ||
    signals.staffPlusTitle ||
    signals.seniorTitle ||
    level === "senior" ||
    level === "manager";

  if (stage === "senior_manager") {
    return {
      eligible: true,
      hidden: false,
      label: "senior/manager fit",
      status: "experience_verified",
      reason: "Senior track selected",
    };
  }

  if (stage === "4_plus") {
    if (signals.managerTitle) {
      return {
        eligible: false,
        hidden: true,
        label: "management role hidden",
        status: "experience_rejected",
        reason: "Management role",
      };
    }

    return {
      eligible: true,
      hidden: false,
      label: "4+ fit",
      status: "experience_verified",
      reason: "Fits selected experience",
    };
  }

  if (stage === "2_4") {
    if (
      signals.managerTitle ||
      signals.staffPlusTitle ||
      minYears >= 6 ||
      level === "manager"
    ) {
      return {
        eligible: false,
        hidden: true,
        label: "senior/manager role hidden",
        status: "experience_rejected",
        reason: "Too senior for selected experience",
      };
    }

    if (signals.seniorTitle && minYears !== null && minYears > 4) {
      return {
        eligible: false,
        hidden: true,
        label: "senior role hidden",
        status: "experience_rejected",
        reason: "Senior role asks more than selected experience",
      };
    }

    return {
      eligible: true,
      hidden: false,
      label: "2-4 fit",
      status: "experience_verified",
      reason: "Fits selected experience",
    };
  }

  if (seniorOrManager || signals.sde2PlusTitle) {
    return {
      eligible: false,
      hidden: true,
      label: "senior/manager role hidden",
      status: "experience_rejected",
      reason: "Too senior for selected experience",
    };
  }

  if (minYears !== null && minYears >= 4) {
    return {
      eligible: false,
      hidden: true,
      label: `${minYears}+ years hidden`,
      status: "experience_rejected",
      reason: `Requires ${minYears}+ years`,
    };
  }

  if (minYears === 3) {
    return {
      eligible: true,
      hidden: false,
      label: stackHitWeight >= 2 ? "stretch 3+ years fit" : "stretch 3+ years",
      status: "stretch",
      reason: "Asks for 3+ years",
    };
  }

  if (signals.entryTitle || signals.earlyText || minYears === 1 || minYears === 2) {
    return {
      eligible: true,
      hidden: false,
      label: "0-2 fit",
      status: "experience_verified",
      reason: "Fits selected experience",
    };
  }

  if (level === "unknown") {
    return {
      eligible: true,
      hidden: false,
      label: "open level",
      status: "open_level",
      reason: "No hard experience requirement found",
    };
  }

  return {
    eligible: true,
    hidden: false,
    label: "experience fit",
    status: "experience_verified",
    reason: "Experience requirement fits",
  };
}

function isExperienceEligibleForUser(job, user) {
  return getExperienceFit(job, user).eligible;
}

function getLocationFit(job, user) {
  if (isIndiaBasedUser(user)) {
    return getIndiaEligibility(job);
  }

  return {
    status: "location_accepted",
    reason: "No India-specific gate applied",
    verified: true,
    possible: false,
  };
}

function getTrustBadges(job, user) {
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  const badges = [];

  if (locationFit.status === "india_verified") {
    badges.push({
      type: "location",
      level: "verified",
      label: "India Remote Verified",
      detail: locationFit.reason,
    });
  } else if (locationFit.status === "india_possible") {
    badges.push({
      type: "location",
      level: "possible",
      label: "India Possible",
      detail: locationFit.reason,
    });
  }

  if (experienceFit.status === "experience_verified") {
    badges.push({
      type: "experience",
      level: "verified",
      label:
        experienceFit.label === "0-2 fit"
          ? "Fits 0-2 YOE"
          : "Experience Verified",
      detail: experienceFit.reason,
    });
  } else if (experienceFit.status === "open_level") {
    badges.push({
      type: "experience",
      level: "open",
      label: "Open-Level Role",
      detail: experienceFit.reason,
    });
  } else if (experienceFit.status === "stretch") {
    badges.push({
      type: "experience",
      level: "stretch",
      label: "Stretch Role",
      detail: experienceFit.reason,
    });
  }

  return badges;
}

function classifyRemoteScope(job) {
  const locationText = normalizeTerm(job.location || "");
  const descriptionText = normalizeTerm(job.description || "");
  const text = normalizeTerm(`${job.location || ""} ${job.description || ""}`);

  if (
    hasAnyTerm(locationText, CONFIG.LOCATION_RULES.INDIA_LOCATION_EXCLUDE_PATTERNS) ||
    hasAnyTerm(descriptionText, CONFIG.LOCATION_RULES.INDIA_RESTRICTION_PATTERNS)
  ) {
    return "restricted";
  }

  if (hasAnyTerm(text, ["india", "remote india", "open to india"])) {
    return "india";
  }

  if (hasAnyTerm(text, ["worldwide", "anywhere", "global", "remote worldwide"])) {
    return "worldwide";
  }

  if (hasAnyTerm(text, ["apac", "asia"])) {
    return "apac";
  }

  if (hasAnyTerm(text, CONFIG.REMOTE_KEYWORDS)) {
    return "remote";
  }

  return "unknown";
}

function extractJobSkills(job) {
  const text = getJobText(job);
  const skillTerms = [
    "node",
    "nodejs",
    "typescript",
    "javascript",
    "react",
    "nextjs",
    "python",
    "django",
    "fastapi",
    "java",
    "spring",
    "go",
    "golang",
    "postgres",
    "sql",
    "redis",
    "aws",
    "gcp",
    "azure",
    "docker",
    "kubernetes",
    "terraform",
    "graphql",
    "rest",
    "microservices",
    "c",
    "c++",
    "rtos",
    "fpga",
    "verilog",
    "vhdl",
  ];

  return uniqueTerms(skillTerms.filter((term) => includesTerm(text, term)));
}

function getAllowedRoleFamilies(user) {
  const role = String(user.job_role || "").trim();
  const baseFamilies = CONFIG.USER_ROLE_FAMILIES[role] || uniqueTerms(getRoleTerms(role));

  return uniqueTerms([...baseFamilies, ...getKeywordRoleFamilies(user)]);
}

function isRoleEligibleForUser(job, user) {
  const classification = classifyJob(job);
  const allowed = getAllowedRoleFamilies(user);
  const title = normalizeTerm(job.title || "");
  const roleTerms = getRoleTerms(user.job_role);
  const hasRoleTitleSignal = roleTerms.some((term) => includesTerm(title, term));
  const hasEngineeringTitleSignal = hasAnyTerm(title, [
    "engineer",
    "developer",
    "software",
    "frontend",
    "front end",
    "backend",
    "back end",
    "full stack",
    "fullstack",
  ]);
  const stackWeight = getStackMatchWeight(job, user);

  if (CONFIG.REJECT_ROLE_FAMILIES.includes(classification.role)) {
    return false;
  }

  if (classification.role === "unknown") {
    return hasRoleTitleSignal || (hasEngineeringTitleSignal && stackWeight >= 3);
  }

  return allowed.includes(classification.role) || classification.role === "software";
}

function getStackMatchWeight(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);

  return getStackTerms(user).reduce((score, term) => {
    if (includesTerm(title, term)) return score + 2;
    if (includesTerm(text, term)) return score + 1;
    return score;
  }, 0);
}

function getProfileRejectionReason(job, user, options = {}) {
  if (!options.skipFresh && !isFreshActiveJob(job)) return "stale";
  if (!isLocationEligibleForUser(job, user)) return "location";

  const text = getJobText(job);
  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) {
    return "blocked";
  }

  if (isClearlyRejectedRole(job)) return "role";
  if (!isRoleEligibleForUser(job, user)) return "role";
  if (!isExperienceEligibleForUser(job, user)) return "level";
  if (hasSpecificStackKeywords(user) && getStackMatchWeight(job, user) === 0) {
    return "stack";
  }

  return "";
}

function extractSalary(salaryText = "") {
  const nums = salaryText.match(/\d+/g);
  if (!nums) return null;
  return Math.max(...nums.map(Number));
}

function matchesJobForUser(job, user) {
  if (getProfileRejectionReason(job, user)) {
    return false;
  }

  return scoreJobForUser(job, user) >= CONFIG.MIN_SCORE;
}

function scoreJobForUser(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const userLocations = normalizeList(user.location).map(normalizeTerm);
  const classification = classifyJob(job);
  const allowedRoles = getAllowedRoleFamilies(user);
  const locationFit = getLocationFit(job, user);

  let roleScore = 0;
  if (allowedRoles[0] === classification.role) roleScore = 50;
  else if (allowedRoles.includes(classification.role)) roleScore = 42;
  else if (classification.role === "software") roleScore = 32;
  else if (classification.role === "unknown") roleScore = 18;

  let weightedSkillHits = 0;
  const matchedStackTerms = [];
  for (const term of stackTerms) {
    if (includesTerm(title, term)) {
      weightedSkillHits += 2;
      matchedStackTerms.push(term);
    } else if (includesTerm(text, term)) {
      weightedSkillHits += 1;
      matchedStackTerms.push(term);
    }
  }

  const skillScore = Math.min(30, weightedSkillHits * 6);

  if (hasSpecificStackKeywords(user) && !matchedStackTerms.length) {
    return 0;
  }

  let locationScore = 0;
  if (CONFIG.REMOTE_KEYWORDS.some((remote) => includesTerm(location, remote))) {
    locationScore = Math.max(locationScore, 16);
  }

  if (userLocations.some((preferred) => includesTerm(location, preferred))) {
    locationScore = Math.max(locationScore, 20);
  }

  if (isIndiaBasedUser(user) && locationFit.status === "india_verified") {
    locationScore = Math.max(locationScore, 20);
  } else if (isIndiaBasedUser(user) && locationFit.status === "india_possible") {
    locationScore = Math.max(locationScore, 8);
  }

  if (classification.remote_scope === "worldwide" || classification.remote_scope === "india") {
    locationScore = Math.max(locationScore, 20);
  } else if (classification.remote_scope === "apac" || classification.remote_scope === "remote") {
    locationScore = Math.max(locationScore, 16);
  }

  let freshnessBonus = 0;
  const freshness = getFreshnessBucket(job);
  if (freshness === "high") freshnessBonus = 5;
  else if (freshness === "very_high") freshnessBonus = 8;
  else if (freshness === "medium") freshnessBonus = 2;

  const penalty =
    CONFIG.REJECT_ROLE_FAMILIES.includes(classification.role) ||
    includesTerm(text, "vp of engineering")
      ? 100
      : 0;
  const experienceFit = getExperienceFit(job, user);
  const experienceBonus =
    experienceFit.label === "0-2 fit"
      ? 6
      : experienceFit.label === "stretch 3+ years fit"
        ? -6
        : experienceFit.label === "stretch 3+ years"
          ? -12
          : experienceFit.label === "unknown level"
            ? -10
        : 0;

  if (!matchedStackTerms.length && classification.role !== allowedRoles[0]) {
    return Math.max(0, roleScore + locationScore + experienceBonus - 15);
  }

  return Math.max(
    0,
    Math.min(
      100,
      roleScore + skillScore + locationScore + freshnessBonus + experienceBonus - penalty,
    ),
  );
}

function scoreOpportunityForUser(job, user, options = {}) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const classification = classifyJob(job);
  const allowedRoles = getAllowedRoleFamilies(user);
  const locationFit = getLocationFit(job, user);

  if ((!options.skipFresh && !isFreshActiveJob(job)) || !isLocationEligibleForUser(job, user)) {
    return 0;
  }

  if (
    CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked)) ||
    isClearlyRejectedRole(job) ||
    !isExperienceEligibleForUser(job, user)
  ) {
    return 0;
  }

  const titleSkillHits = stackTerms.filter((term) => includesTerm(title, term));
  const textSkillHits = stackTerms.filter((term) => includesTerm(text, term));
  const skillScore = Math.min(
    25,
    titleSkillHits.length * 8 + textSkillHits.length * 4,
  );

  if (hasSpecificStackKeywords(user) && skillScore === 0) {
    return 0;
  }

  let roleScore = 0;
  if (allowedRoles[0] === classification.role) roleScore = 20;
  else if (allowedRoles.includes(classification.role)) roleScore = 17;
  else if (classification.role === "software") roleScore = 14;
  else if (classification.role === "unknown") {
    const hasRoleTerm =
      roleTerms.some((term) => includesTerm(title, term)) ||
      roleTerms.some((term) => includesTerm(text, term));
    roleScore = hasRoleTerm || skillScore >= 12 ? 12 : 6;
  }

  let locationScore = 12;
  if (isIndiaBasedUser(user) && locationFit.status === "india_verified") locationScore = 20;
  else if (isIndiaBasedUser(user) && locationFit.status === "india_possible") {
    locationScore = 8;
  }
  else if (classification.remote_scope === "worldwide" || classification.remote_scope === "india") {
    locationScore = 20;
  } else if (classification.remote_scope === "apac" || classification.remote_scope === "remote") {
    locationScore = 16;
  }

  const freshness = getFreshnessBucket(job);
  let freshnessScore = 0;
  if (freshness === "very_high") freshnessScore = 20;
  else if (freshness === "high") freshnessScore = 16;
  else if (freshness === "medium") freshnessScore = 8;
  else if (freshness === "unknown") freshnessScore = 6;

  const sourceScore = isDirectAtsJob(job) ? 15 : 7;
  const experienceFit = getExperienceFit(job, user);
  const experienceScore =
    experienceFit.status === "experience_verified" && experienceFit.label === "0-2 fit"
      ? 8
      : experienceFit.status === "stretch" && experienceFit.label === "stretch 3+ years fit"
        ? -8
        : experienceFit.status === "stretch"
          ? -14
          : experienceFit.status === "open_level"
            ? -10
            : 4;
  const baseScore =
    roleScore + skillScore + locationScore + freshnessScore + sourceScore + experienceScore;

  return Math.max(0, Math.min(100, baseScore));
}

function scorePreviewOpportunity(job, user, options = {}) {
  const locationFit = getLocationFit(job, user);
  const score = scoreOpportunityForUser(job, user, options);
  const isIndiaPossible = locationFit.status === "india_possible";

  if (score >= CONFIG.MIN_SCORE) {
    return {
      score: isIndiaPossible ? Math.min(score, 69) : score,
      tier: isIndiaPossible ? "Explore" : "Strong",
    };
  }

  const rejectionReason = getProfileRejectionReason(job, user, options);
  if (rejectionReason) {
    return { score: 0, tier: "" };
  }

  const baseScore = scoreJobForUser(job, user);
  const stackWeight = getStackMatchWeight(job, user);
  const experienceFit = getExperienceFit(job, user);
  let previewScore = Math.max(score, baseScore);

  if (stackWeight > 0) previewScore = Math.max(previewScore, 55 + Math.min(12, stackWeight * 3));
  if (experienceFit.label === "0-2 fit") previewScore += 4;
  if (experienceFit.status === "open_level") previewScore -= 4;
  if (isDirectAtsJob(job)) previewScore += 3;
  if (isIndiaPossible) previewScore = Math.min(previewScore, 58);

  previewScore = Math.max(1, Math.min(99, Math.round(previewScore)));

  if (previewScore >= 52) {
    return { score: previewScore, tier: "Stretch" };
  }

  if (stackWeight > 0 || isRoleEligibleForUser(job, user)) {
    return { score: Math.max(previewScore, 45), tier: "Explore" };
  }

  return { score: 0, tier: "" };
}

function getMatchDetails(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const userLocations = normalizeList(user.location).map(normalizeTerm);
  const stackMatches = stackTerms.filter((term) => includesTerm(text, term));
  const roleMatches = roleTerms.filter((term) => includesTerm(text, term));
  const titleMatches = [...stackTerms, ...roleTerms].filter((term) =>
    includesTerm(title, term),
  );
  const locationMatches = [
    ...CONFIG.REMOTE_KEYWORDS.filter((term) => includesTerm(location, term)),
    ...userLocations.filter((term) => includesTerm(location, term)),
  ];
  const opportunity = [];
  const freshness = getFreshnessBucket(job);
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  const trustBadges = getTrustBadges(job, user);

  if (freshness === "very_high") opportunity.push("seen by NextOffer today");
  else if (freshness === "high") opportunity.push("fresh in cache");

  if (isDirectAtsJob(job)) opportunity.push("direct ats");
  if (locationFit.status === "india_verified") opportunity.push("india verified");
  else if (locationFit.status === "india_possible") opportunity.push("india possible");
  else if (isLocationEligibleForUser(job, user)) opportunity.push("location eligible");
  opportunity.push(experienceFit.label);

  return {
    trust: trustBadges,
    keywords: uniqueTerms(stackMatches).slice(0, 8),
    role: uniqueTerms([classifyJob(job).role, ...roleMatches]).slice(0, 6),
    title: uniqueTerms(titleMatches).slice(0, 6),
    location: uniqueTerms(locationMatches).slice(0, 4),
    opportunity: uniqueTerms(opportunity).slice(0, 4),
  };
}

function formatMatchDetails(details) {
  const parts = [];

  if (details.trust?.length) {
    const trustLines = details.trust.map((badge) =>
      `${badge.type}: ${badge.label}${badge.detail ? ` - ${badge.detail}` : ""}`,
    );
    parts.push(...trustLines);
  }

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

  if (details.opportunity?.length) {
    parts.push(`opportunity: ${details.opportunity.join(", ")}`);
  }

  return parts.length ? parts.join("\n") : "profile fit";
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function matchesForPreview(job, user) {
  return matchesJobForUser(job, user);
}

function enrichJobForCache(job, now = new Date().toISOString(), existing = {}) {
  const classification = classifyJob(job);

  return {
    ...job,
    first_seen: existing.first_seen || existing.cached_at || job.first_seen || now,
    last_seen: now,
    status: "active",
    role: classification.role,
    level: classification.level,
    experience_level: classification.experience_level,
    skills: classification.skills,
    remote_scope: classification.remote_scope,
    confidence: classification.confidence,
    classification_version: CONFIG.CLASSIFICATION_VERSION,
  };
}

module.exports = {
  CONFIG,
  normalizeTerm,
  normalizeList,
  uniqueTerms,
  expandTerm,
  getStackTerms,
  getRoleTerms,
  getJobText,
  includesTerm,
  makeJobFingerprint,
  dedupeJobs,
  matchesJobForUser,
  scoreJobForUser,
  scoreOpportunityForUser,
  getMatchDetails,
  formatMatchDetails,
  extractSalary,
  escapeHtml,
  isLocationEligibleForUser,
  isVerifiedLocationEligibleForUser,
  isIndiaBasedUser,
  isIndiaEligibleJob,
  getIndiaEligibility,
  getLocationFit,
  isFreshActiveJob,
  getFreshnessBucket,
  normalizeExperienceLevel,
  getUserExperienceLevel,
  extractRequiredYears,
  classifyExperienceLevel,
  getExperienceFit,
  getTrustBadges,
  isExperienceEligibleForUser,
  getStackMatchWeight,
  getProfileRejectionReason,
  scorePreviewOpportunity,
  classifyJob,
  classifyLevel,
  classifyRemoteScope,
  extractJobSkills,
  isRoleEligibleForUser,
  isDirectAtsJob,
  enrichJobForCache,
  safeText,
  matchesForPreview,
};
