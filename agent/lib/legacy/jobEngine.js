const COMPANY_REGISTRY = require("./companyRegistry");

const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  FINDWORK_API_KEY: process.env.FINDWORK_API_KEY,
  ADZUNA_APP_ID: process.env.ADZUNA_APP_ID,
  ADZUNA_APP_KEY: process.env.ADZUNA_APP_KEY,

  MAX_JOBS_PER_USER: 10,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: process.env.CRON_SCHEDULE || "0 8 * * *",
  CRON_TIMEZONE: process.env.CRON_TIMEZONE || "Asia/Kolkata",
  // Apply Today is deliberately very fresh. Preview and Telegram use separate
  // bounded windows so a useful direct-company backup never becomes an archive.
  MAX_JOB_AGE_DAYS: 2,
  PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS: 7,
  PREVIEW_MAX_JOB_AGE_DAYS: 21,
  RECENT_STRONG_REMOTE_MAX_JOB_AGE_DAYS: 21,
  RECENT_STRONG_REMOTE_REVERIFY_HOURS: 24,
  VERIFIED_WEB_BACKUP_MAX_JOB_AGE_DAYS: 7,
  TELEGRAM_MAX_JOB_AGE_DAYS: Number(process.env.TELEGRAM_MAX_JOB_AGE_DAYS || 7),
  MAX_CACHE_JOB_AGE_DAYS: 30,
  MAX_FIRST_SEEN_AGE_DAYS: 2,
  NEWLY_DISCOVERED_WINDOW_HOURS: 24,
  ACTIVE_CACHE_WINDOW_HOURS: 36,
  MIN_SCORE: 70,
  SOURCE_COUNT: 16,
  SENT_JOB_TTL_DAYS: 90,
  CLASSIFICATION_VERSION: 1,

  DEFAULT_KEYWORDS: [
    "associate software engineer",
    "software engineer i",
    "junior software engineer",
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
    "customer support",
    "graphic designer",
    "data entry",
  ],
  BLOCKED_COMPANY_NAMES: [
    "smart working solutions",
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

  HYBRID_KEYWORDS: ["hybrid", "hybrid work", "hybrid role"],

  ONSITE_KEYWORDS: [
    "onsite",
    "on-site",
    "on site",
    "in office",
    "office based",
    "work from office",
  ],

  EARLY_CAREER_TITLE_TERMS: [
    "software engineer i",
    "software engineer 1",
    "software development engineer i",
    "software development engineer 1",
    "sde i",
    "sde 1",
    "sde-1",
    "associate software engineer",
    "associate engineer",
    "engineer 1",
    "junior software engineer",
    "junior engineer",
    "junior developer",
    "software engineering intern",
    "software engineer intern",
    "software developer intern",
    "sde intern",
    "graduate engineer",
    "graduate engineer trainee",
    "new grad",
    "entry level",
    "trainee software engineer",
    "apprentice engineer",
    "product engineer",
    "founding engineer",
    "member of technical staff",
    "technology analyst",
    "programmer analyst",
  ],

  EARLY_CAREER_TEXT_TERMS: [
    "0-1 years",
    "0-2 years",
    "0 to 2 years",
    "no experience required",
    "no experience",
    "1+ years",
    "1-2 years",
    "1-3 years",
    "2+ years",
    "2-4 years",
    "early career",
    "fresh graduate",
    "new graduate",
    "campus",
    "internship",
    "apprenticeship",
    "intern to fte",
    "internship to full time",
    "junior friendly",
  ],

  MID_LEVEL_TITLE_TERMS: [
    "intermediate engineer",
    "intermediate software",
    "intermediate software engineer",
    "intermediate backend",
    "intermediate backend engineer",
    "intermediate frontend",
    "intermediate frontend engineer",
    "intermediate fullstack",
    "intermediate fullstack engineer",
    "intermediate full stack",
    "intermediate full stack engineer",
    "mid level",
    "midlevel",
    "mid level engineer",
    "midlevel engineer",
    "mid level software engineer",
    "midlevel software engineer",
  ],

  SOFTWARE_DOMAIN_MISMATCH_TITLE_TERMS: [
    "risk technology",
    "fund administration",
    "investment",
    "investor",
    "quantitative",
    "quant",
    "trading",
    "financial engineering",
  ],

  NON_SOFTWARE_ENGINEERING_TITLE_TERMS: [
    "field service",
    "field services",
    "mechanical",
    "electrical",
    "electronics",
    "structural",
    "civil",
    "bim",
    "data center mechanical",
    "thermal",
    "power systems",
    "manufacturing",
    "industrial",
    "production",
    "purchase",
    "procurement",
    "supply chain",
  ],

  TERM_ALIASES: {
    node: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    "node.js": ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodejs: ["node", "node.js", "nodejs", "nodjs", "express", "nestjs"],
    nodjs: ["node", "node.js", "nodejs", "express", "nestjs"],
    "nod js": ["node", "node.js", "nodejs", "express", "nestjs"],
    "backend developer": ["backend", "back end", "api", "server", "microservices"],
    "backend engineer": ["backend", "back end", "api", "server", "microservices"],
    javascript: ["javascript", "js", "ecmascript", "react", "next.js"],
    javscript: ["javascript", "js", "ecmascript"],
    javascrpt: ["javascript", "js", "ecmascript"],
    js: ["javascript", "js", "react", "next.js"],
    typescript: ["typescript", "ts", "javascript"],
    typescipt: ["typescript", "ts", "javascript"],
    "type script": ["typescript", "ts", "javascript"],
    ts: ["typescript", "ts", "javascript"],
    python: ["python", "django", "fastapi", "flask"],
    pyhton: ["python", "django", "fastapi", "flask"],
    py: ["python"],
    django: ["django", "python", "drf"],
    java: ["java", "spring", "spring boot"],
    jvaa: ["java"],
    jav: ["java"],
    go: ["go", "golang"],
    golang: ["go", "golang"],
    aws: ["aws", "amazon web services", "lambda", "ecs", "s3", "cloud"],
    mongodb: ["mongodb", "mongo", "database", "nosql"],
    mongo: ["mongodb", "mongo", "database", "nosql"],
    postgres: ["postgres", "postgresql", "sql", "database"],
    postgresql: ["postgres", "postgresql", "sql", "database"],
    database: ["database", "sql", "postgres", "postgresql", "mysql", "mongodb", "nosql"],
    llm: ["llm", "large language model", "openai"],
    ai: ["ai", "ml", "machine learning", "llm", "openai"],
    react: ["react", "react.js", "next.js", "frontend"],
    reactjs: ["react", "react.js", "next.js", "frontend"],
    "react.js": ["react", "react.js", "next.js", "frontend"],
    ract: ["react", "react.js", "frontend"],
    reactt: ["react", "react.js", "frontend"],
    "express.js": ["express", "node"],
    expressjs: ["express", "node"],
    exprss: ["express", "node"],
    "frontend developer": ["frontend", "front end", "react", "javascript"],
    "frontend engineer": ["frontend", "front end", "react", "javascript"],
    nextjs: ["nextjs", "next.js", "react", "full stack"],
    backend: ["backend", "back end", "api", "server", "node"],
    frontend: ["frontend", "front end", "react", "javascript"],
    fullstack: ["fullstack", "full stack", "mern stack", "mern", "frontend", "backend"],
    "full stack": ["full stack", "fullstack", "mern stack", "mern", "frontend", "backend"],
    "full stack developer": ["full stack", "fullstack", "mern stack", "mern", "frontend", "backend"],
    "full stack engineer": ["full stack", "fullstack", "mern stack", "mern", "frontend", "backend"],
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
    "Fresher / Associate Engineer": [
      "associate software engineer",
      "software engineer i",
      "sde i",
      "sde 1",
      "junior software engineer",
      "graduate engineer",
      "new grad",
      "entry level",
      "trainee software engineer",
      "software engineer",
      "software developer",
      "implementation engineer",
      "technology analyst",
      "programmer analyst",
    ],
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
    "Software Engineer": [
      "software engineer",
      "software developer",
      "software development engineer",
      "developer",
      "junior developer",
      "sde",
      "sde i",
      "sde 1",
      "software engineer i",
      "associate software engineer",
      "junior software engineer",
      "graduate engineer",
      "new grad",
      "product engineer",
      "founding engineer",
      "member of technical staff",
      "engineer",
      "technology analyst",
      "programmer analyst",
    ],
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
    "fresher",
    "fresher engineer",
    "associate engineer",
    "associate software engineer",
    "junior software engineer",
    "graduate engineer",
    "trainee software engineer",
    "software engineer i",
    "sde i",
    "sde 1",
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
    "Fresher / Associate Engineer": [
      "software engineer",
      "associate software engineer",
      "junior software engineer",
      "javascript",
      "typescript",
      "python",
      "java",
      "react",
      "node",
      "api",
      "sql",
    ],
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
      "remote in the us",
      "remote in us",
      "remote in the united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote taiwan",
      "remote israel",
      "remote europe",
      "remote eu",
      "remote spain",
      "remote france",
      "remote germany",
      "remote portugal",
      "remote netherlands",
      "remote poland",
      "remote romania",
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
      "austria",
      "taiwan",
      "taipei",
      "israel",
      "tel aviv",
      "spain",
      "madrid",
      "barcelona",
      "france",
      "paris",
      "germany",
      "berlin",
      "portugal",
      "netherlands",
      "amsterdam",
      "poland",
      "romania",
      "cluj",
      "cluj napoca",
      "korea",
      "seoul",
      "stockholm",
      "north america",
      "amer",
      "amer remote",
      "amer, remote",
      "americas",
      "amers",
      "amers remote",
      "united states only",
      "must be authorized to work in the us",
      "must be authorized to work in us",
      "must be authorized to work in the united states",
      "authorized to work in the us",
      "authorized to work in us",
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
      "remote within the us",
      "remote within united states",
      "must be based in the us",
      "must be based in united states",
      "must be based in europe",
      "must be based in uk",
      "remote americas",
      "remote amer",
      "remote amers",
      "remote - americas",
      "remote - amer",
      "remote - amers",
      "remote emea",
      "remote - emea",
      "americas timezone",
      "north america timezone",
      "us timezone",
      "usa timezone",
      "united states timezone",
      "europe timezone",
      "emea timezone",
      "uk timezone",
      "must have right to work in",
    ],

    INDIA_LOCATION_EXCLUDE_PATTERNS: [
      "us remote",
      "usa remote",
      "united states remote",
      "nyc",
      "new york city",
      "sf",
      "seattle",
      "austin",
      "chicago",
      "boston",
      "remote us",
      "remote usa",
      "remote united states",
      "remote in the us",
      "remote in us",
      "remote in the united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote taiwan",
      "remote israel",
      "remote europe",
      "remote eu",
      "remote spain",
      "remote france",
      "remote germany",
      "remote portugal",
      "remote netherlands",
      "remote poland",
      "remote romania",
      "united states",
      "usa",
      "california",
      "san francisco",
      "new york",
      "washington",
      "massachusetts",
      "texas",
      "illinois",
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
      "spain",
      "madrid",
      "barcelona",
      "france",
      "paris",
      "germany",
      "berlin",
      "portugal",
      "netherlands",
      "amsterdam",
      "poland",
      "romania",
      "cluj",
      "cluj napoca",
      "north america",
      "amer",
      "amer remote",
      "amer, remote",
      "americas",
      "amers",
      "amers remote",
      "europe",
      "emea",
      "australia",
      "dallas",
    ],

    COUNTRY_SCOPED_REMOTE_REJECT_PATTERNS: [
      "united states",
      "usa",
      "canada",
      "united kingdom",
      "australia",
      "new zealand",
      "japan",
      "korea",
      "south korea",
      "singapore",
      "malaysia",
      "philippines",
      "thailand",
      "vietnam",
      "indonesia",
      "hong kong",
      "china",
      "taiwan",
      "israel",
      "mexico",
      "brazil",
      "colombia",
      "united arab emirates",
      "morocco",
      "austria",
      "ireland",
      "italy",
      "sweden",
      "spain",
      "france",
      "germany",
      "portugal",
      "netherlands",
      "poland",
      "romania",
    ],

    INDIA_RESTRICTION_PATTERNS: [
      "us only",
      "u.s. only",
      "usa only",
      "us based only",
      "u.s. based only",
      "united states only",
      "must be authorized to work in the us",
      "must be authorized to work in us",
      "must be authorized to work in the united states",
      "authorized to work in the us",
      "authorized to work in us",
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
      "remote within the us",
      "remote within united states",
      "must be based in the us",
      "must be based in united states",
      "must be based in europe",
      "must be based in uk",
      "remote americas",
      "remote amer",
      "remote amers",
      "remote - americas",
      "remote - amer",
      "remote - amers",
      "remote emea",
      "remote - emea",
      "americas timezone",
      "north america timezone",
      "us timezone",
      "usa timezone",
      "united states timezone",
      "europe timezone",
      "emea timezone",
      "uk timezone",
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

    INDIA_EXPLICIT_ELIGIBILITY_PATTERNS: [
      "open to india",
      "india eligible",
      "eligible in india",
      "candidates in india",
      "applicants in india",
      "based in india",
      "available in india",
      "remote india",
      "india remote",
    ],

    INDIA_WORLDWIDE_PATTERNS: [
      "worldwide",
      "global",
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
      "us remote",
      "usa remote",
      "united states remote",
      "nyc",
      "new york city",
      "sf",
      "san francisco",
      "seattle",
      "austin",
      "chicago",
      "boston",
      "remote us",
      "remote usa",
      "remote united states",
      "remote in the us",
      "remote in us",
      "remote in the united states",
      "remote ca",
      "remote canada",
      "remote uk",
      "remote united kingdom",
      "remote europe",
      "remote eu",
      "remote taiwan",
      "remote israel",
      "remote mexico",
      "remote brazil",
      "remote spain",
      "remote france",
      "remote germany",
      "remote portugal",
      "remote netherlands",
      "remote poland",
      "remote romania",
      "united states",
      "usa",
      "canada",
      "united kingdom",
      "austria",
      "australia",
      "japan",
      "korea",
      "seoul",
      "singapore",
      "malaysia",
      "philippines",
      "thailand",
      "vietnam",
      "indonesia",
      "south korea",
      "hong kong",
      "china",
      "new zealand",
      "italy",
      "sweden",
      "stockholm",
      "dallas",
      "colombia",
      "united arab emirates",
      "remote latam",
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
      "mexico",
      "brazil",
      "latam",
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
      "remote americas",
      "remote - americas",
      "home based - americas",
      "home based americas",
      "americas",
      "europe timezone",
      "uk timezone",
      "emea timezone",
      "remote emea",
      "remote - emea",
      "home based - emea",
      "home based emea",
      "emea",
      "dublin",
      "ireland",
      "spain",
      "madrid",
      "barcelona",
      "london",
      "berlin",
      "germany",
      "paris",
      "france",
      "portugal",
      "netherlands",
      "amsterdam",
      "poland",
      "romania",
      "cluj",
      "cluj napoca",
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
    fullstack: ["full stack", "fullstack", "mern stack", "mern"],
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
    software: [
      "software engineer",
      "software developer",
      "software development engineer",
      "engineer i",
      "engineer 1",
      "junior developer",
      "software engineering intern",
      "software engineer intern",
      "software developer intern",
      "sde intern",
      "sde",
      "product engineer",
      "founding engineer",
      "member of technical staff",
      "technical staff",
      "implementation engineer",
      "graduate engineer",
      "associate engineer",
      "technology analyst",
      "programmer analyst",
    ],
    management: ["engineering manager", "software engineering manager", "director", "head of", "vp engineering"],
    design: ["product designer", "ux designer", "ui designer", "visual designer", "graphic designer"],
    product: ["product manager", "project manager", "program manager", "scrum master"],
    sales: [
      "sales",
      "account executive",
      "account manager",
      "business development",
      "sales development representative",
      "business development representative",
      "bdr",
      "sdr",
      "revenue",
      "go to market",
      "gtm",
      "partnerships",
      "partner manager",
      "startup partnerships",
      "sales engineer",
      "solutions consultant",
    ],
    marketing: [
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
      "community manager",
      "brand marketing",
    ],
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
    "Fresher / Associate Engineer": ["software", "backend", "frontend", "fullstack", "qa"],
    "Backend Engineer": ["backend", "fullstack", "software", "frontend"],
    "Full Stack Engineer": ["fullstack", "backend", "frontend", "software"],
    "Frontend Engineer": ["frontend", "fullstack", "software", "backend"],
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
    "Remote India Engineering": [
      "software",
      "backend",
      "frontend",
      "fullstack",
      "devops",
      "data",
      "ai",
      "qa",
      "security",
      "mobile",
      "embedded",
      "firmware",
      "fpga",
      "hardware",
      "iot",
    ],
    "Embedded Engineer": ["embedded", "firmware", "iot"],
    "Firmware Engineer": ["firmware", "embedded", "iot"],
    "FPGA Engineer": ["fpga", "hardware", "embedded"],
    "Hardware Engineer": ["hardware", "fpga", "iot"],
    "IoT Engineer": ["iot", "embedded", "firmware", "hardware"],
    "Data Center Engineer": ["hardware", "devops", "software"],
    "Sales / Business Development": ["sales"],
    "Marketing / Growth": ["marketing", "content"],
  },

  KEYWORD_ROLE_FAMILIES: {
    "associate software engineer": ["software", "backend", "frontend", "fullstack"],
    "associate engineer": ["software", "backend", "frontend", "fullstack"],
    "junior software engineer": ["software", "backend", "frontend", "fullstack"],
    "software engineer i": ["software", "backend", "frontend", "fullstack"],
    "engineer 1": ["software", "backend", "frontend", "fullstack"],
    "member of technical staff": ["software", "backend", "frontend", "fullstack"],
    "technology analyst": ["software", "backend", "frontend", "fullstack"],
    "programmer analyst": ["software", "backend", "frontend", "fullstack"],
    "sde i": ["software", "backend", "frontend", "fullstack"],
    "sde 1": ["software", "backend", "frontend", "fullstack"],
    "sde intern": ["software", "backend", "frontend", "fullstack"],
    "software engineering intern": ["software", "backend", "frontend", "fullstack"],
    "software engineer intern": ["software", "backend", "frontend", "fullstack"],
    "software developer intern": ["software", "backend", "frontend", "fullstack"],
    "graduate engineer": ["software", "backend", "frontend", "fullstack"],
    "trainee software engineer": ["software", "backend", "frontend", "fullstack"],
    "implementation engineer": ["software"],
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
    "mern stack": ["fullstack", "backend", "frontend", "software"],
    mern: ["fullstack", "backend", "frontend", "software"],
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
    sales: ["sales"],
    "account executive": ["sales"],
    ae: ["sales"],
    "business development": ["sales"],
    bdr: ["sales"],
    sdr: ["sales"],
    partnerships: ["sales"],
    "sales engineer": ["sales", "software"],
    "solutions consultant": ["sales", "software"],
    marketing: ["marketing"],
    growth: ["marketing"],
    "product marketing": ["marketing"],
    "content marketing": ["marketing", "content"],
    "content marketer": ["marketing", "content"],
    seo: ["marketing"],
    "demand generation": ["marketing"],
    "performance marketing": ["marketing"],
  },

  REJECT_ROLE_FAMILIES: [
    "design",
    "management",
    "product",
    "support",
    "hr",
    "finance",
  ],
};

const JOB_ANALYSIS_CACHE = new WeakMap();
const NORMALIZED_TEXT_CACHE = new Map();
const NORMALIZED_TEXT_CACHE_LIMIT = 5000;
const NORMALIZED_TEXT_CACHE_MAX_KEY_LENGTH = 30000;

function getCachedJobAnalysis(job, key, compute) {
  if (!job || typeof job !== "object") return compute();

  let cache = JOB_ANALYSIS_CACHE.get(job);
  if (!cache) {
    cache = new Map();
    JOB_ANALYSIS_CACHE.set(job, cache);
  }

  if (cache.has(key)) return cache.get(key);

  const value = compute();
  cache.set(key, value);
  return value;
}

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
  const raw = String(value);
  const shouldCache =
    raw.length > 0 && raw.length <= NORMALIZED_TEXT_CACHE_MAX_KEY_LENGTH;

  if (shouldCache && NORMALIZED_TEXT_CACHE.has(raw)) {
    return NORMALIZED_TEXT_CACHE.get(raw);
  }

  const normalized = raw
    .toLowerCase()
    .replace(/\bu\.s\.a?\.?/g, "us")
    .replace(/\bus\./g, "us")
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

  if (shouldCache) {
    if (NORMALIZED_TEXT_CACHE.size >= NORMALIZED_TEXT_CACHE_LIMIT) {
      NORMALIZED_TEXT_CACHE.delete(NORMALIZED_TEXT_CACHE.keys().next().value);
    }
    NORMALIZED_TEXT_CACHE.set(raw, normalized);
  }

  return normalized;
}

function uniqueTerms(terms) {
  return [...new Set(terms.map(normalizeTerm).filter(Boolean))];
}

function isBlockedCompany(job = {}) {
  const company = normalizeTerm(job.company || "");
  if (!company) return false;
  return CONFIG.BLOCKED_COMPANY_NAMES.some((blocked) => company === normalizeTerm(blocked));
}

function uniqueLabels(values) {
  const seen = new Set();
  const output = [];

  for (const value of values) {
    const label = String(value || "").trim();
    const key = normalizeTerm(label);
    if (!label || !key || seen.has(key)) continue;

    seen.add(key);
    output.push(label);
  }

  return output;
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
      if (includesTerm(term, keyword)) {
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
  return getCachedJobAnalysis(job, "jobText", () =>
    normalizeTerm(`${job.title || ""} ${job.company || ""} ${job.description || ""}`),
  );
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

function isNoRestrictionRemoteStatus(status) {
  return status === "no_restriction_remote";
}

function isIndiaVerifiedLocationStatus(status) {
  return [
    "india_verified",
    "india_remote_verified",
    "india_hybrid_verified",
    "india_onsite_verified",
    "global_india_eligible",
  ].includes(status);
}

function isSendableIndiaLocationStatus(status) {
  return isIndiaVerifiedLocationStatus(status) || isNoRestrictionRemoteStatus(status);
}

function userExplicitlyAllowsOnsite(user = {}) {
  const locationText = normalizeTerm(normalizeList(user.location).join(" "));
  return includesTerm(locationText, "onsite") || includesTerm(locationText, "on site");
}

function isSendableIndiaLocationStatusForUser(status, user = {}) {
  if (status === "india_onsite_verified" && !userExplicitlyAllowsOnsite(user)) {
    return false;
  }

  return isSendableIndiaLocationStatus(status);
}

function getIndiaLocationTier(status) {
  const order = {
    india_remote_verified: 5,
    india_verified: 5,
    global_india_eligible: 4,
    no_restriction_remote: 3,
    india_hybrid_verified: 2,
    india_onsite_verified: 1,
    india_possible: 0.5,
  };

  return order[status] || 0;
}

function hasExplicitIndiaEligibility(text = "") {
  return hasAnyTerm(text, CONFIG.LOCATION_RULES.INDIA_EXPLICIT_ELIGIBILITY_PATTERNS);
}

function getIndiaWorkMode(locationText = "", fullText = "") {
  if (
    hasAnyTerm(locationText, CONFIG.HYBRID_KEYWORDS) ||
    hasAnyTerm(fullText, CONFIG.HYBRID_KEYWORDS)
  ) {
    return "hybrid";
  }

  if (
    hasAnyTerm(locationText, CONFIG.REMOTE_KEYWORDS) ||
    hasAnyTerm(fullText, ["remote india", "india remote", "work from home", "wfh"])
  ) {
    return "remote";
  }

  if (
    hasAnyTerm(locationText, CONFIG.ONSITE_KEYWORDS) ||
    hasAnyTerm(fullText, CONFIG.ONSITE_KEYWORDS)
  ) {
    return "onsite";
  }

  return "onsite";
}

function getCountryScopedRemoteReject(location = "") {
  const raw = String(location || "");
  const locationText = normalizeTerm(raw);

  if (!/\bremote\b/i.test(raw)) return "";
  if (hasAnyTerm(locationText, CONFIG.LOCATION_RULES.INDIA_OFFICE_PATTERNS)) return "";
  if (
    hasAnyTerm(locationText, [
      "worldwide",
      "global",
      "anywhere",
      "apac",
      "asia",
      "asia pacific",
      "work from anywhere",
    ])
  ) {
    return "";
  }

  const match = raw.match(/\bremote\s*(?:,|-|–|—|\/|:)\s*([^;|]+)/i);
  if (!match) {
    const scopedTerm = CONFIG.LOCATION_RULES.COUNTRY_SCOPED_REMOTE_REJECT_PATTERNS.find(
      (term) => includesTerm(locationText, term),
    );
    if (scopedTerm) return scopedTerm;

    const countryBeforeRemote = raw.match(/\b([A-Za-z][A-Za-z\s.'()]+?)\s*(?:,|-|\/|:)\s*remote\b/i);
    if (countryBeforeRemote) {
      const prefix = normalizeTerm(countryBeforeRemote[1] || "");
      if (prefix && !hasAnyTerm(prefix, ["multiple locations", "all locations"])) return prefix;
    }

    return "";
  }

  const suffix = normalizeTerm(match[1] || "");
  if (!suffix) return "";

  if (hasAnyTerm(suffix, CONFIG.LOCATION_RULES.INDIA_OFFICE_PATTERNS)) return "";
  if (
    hasAnyTerm(suffix, [
      "worldwide",
      "global",
      "anywhere",
      "apac",
      "asia",
      "asia pacific",
      "work from anywhere",
    ])
  ) {
    return "";
  }

  return suffix;
}

function getIndiaEligibility(job) {
  return getCachedJobAnalysis(job, "indiaEligibility", () =>
    computeIndiaEligibility(job),
  );
}

function computeIndiaEligibility(job) {
  const locationText = normalizeTerm(job.location || "");
  const fullText = normalizeTerm(
    `${job.title || ""} ${job.location || ""} ${job.description || ""}`,
  );
  const hasIndiaSignal = hasAnyTerm(
    fullText,
    CONFIG.LOCATION_RULES.INDIA_OFFICE_PATTERNS,
  );
  const hasIndiaLocationSignal = hasAnyTerm(
    locationText,
    CONFIG.LOCATION_RULES.INDIA_OFFICE_PATTERNS,
  );
  const hasWorldwideSignal = hasAnyTerm(
    fullText,
    CONFIG.LOCATION_RULES.INDIA_WORLDWIDE_PATTERNS,
  );
  const hasOpenGlobalLocationSignal = hasAnyTerm(locationText, [
    "worldwide",
    "global",
    "anywhere",
    "work from anywhere",
  ]);
  const explicitIndiaEligibility = hasExplicitIndiaEligibility(fullText);
  // A generic mention of "remote" in a job description must not relabel an
  // India office role as remote. Require the location or an explicit India-WFH claim.
  const hasExplicitRemoteSignal =
    hasAnyTerm(locationText, CONFIG.REMOTE_KEYWORDS) ||
    hasAnyTerm(fullText, [
      "remote india",
      "india remote",
      "work from home",
      "wfh",
      "remote worldwide",
      "worldwide remote",
      "remote anywhere",
      "anywhere in the world",
      "work from anywhere",
      "fully remote worldwide",
      "global remote",
      "remote global",
    ]);
  const hasRemoteSignal = hasExplicitRemoteSignal;
  const hasVerifiedCompanyIndiaProof =
    job.india_hiring_verified === true ||
    normalizeTerm(job.company_india_hiring || "") === "verified";
  const countryScopedRemoteReject = getCountryScopedRemoteReject(job.location || "");
  const restrictionReject = CONFIG.LOCATION_RULES.INDIA_RESTRICTION_PATTERNS.find((term) =>
    includesTerm(fullText, term),
  );
  const hardReject = CONFIG.LOCATION_RULES.INDIA_HARD_REJECT_PATTERNS.find((term) =>
    includesTerm(fullText, term),
  );
  const locationHardReject = CONFIG.LOCATION_RULES.INDIA_HARD_REJECT_PATTERNS.find(
    (term) => includesTerm(locationText, term),
  );
  const locationExcludeReject = CONFIG.LOCATION_RULES.INDIA_LOCATION_EXCLUDE_PATTERNS.find(
    (term) => includesTerm(locationText, term),
  );
  const hasLocationRemoteSignal = hasAnyTerm(locationText, CONFIG.REMOTE_KEYWORDS);
  const hasVagueRegionLocationSignal = hasAnyTerm(
    locationText,
    CONFIG.LOCATION_RULES.VAGUE_REGION_PATTERNS,
  );
  const hasSpecificNonIndiaLocation =
    Boolean(locationText) &&
    !hasIndiaLocationSignal &&
    !hasOpenGlobalLocationSignal &&
    !hasLocationRemoteSignal &&
    !hasVagueRegionLocationSignal;

  if (
    (locationHardReject || locationExcludeReject) &&
    !hasIndiaLocationSignal &&
    !explicitIndiaEligibility &&
    !hasOpenGlobalLocationSignal
  ) {
    return {
      status: "india_rejected",
      reason: `Restricted job location: ${locationHardReject || locationExcludeReject}`,
      verified: false,
      possible: false,
    };
  }

  if (countryScopedRemoteReject && !explicitIndiaEligibility) {
    return {
      status: "india_rejected",
      reason: `Country-scoped remote location: ${countryScopedRemoteReject}`,
      verified: false,
      possible: false,
    };
  }

  if (restrictionReject && !explicitIndiaEligibility) {
    return {
      status: "india_rejected",
      reason: `Restricted location: ${restrictionReject}`,
      verified: false,
      possible: false,
    };
  }

  if (hardReject && !hasIndiaSignal && !explicitIndiaEligibility && !hasWorldwideSignal) {
    return {
      status: "india_rejected",
      reason: `Restricted location: ${hardReject}`,
      verified: false,
      possible: false,
    };
  }

  if (hasSpecificNonIndiaLocation && !explicitIndiaEligibility) {
    return {
      status: "india_rejected",
      reason: `Specific non-India job location: ${job.location || ""}`,
      verified: false,
      possible: false,
    };
  }

  if (hasIndiaSignal) {
    const workMode = getIndiaWorkMode(locationText, fullText);

    if (workMode === "hybrid") {
      return {
        status: "india_hybrid_verified",
        reason: "Hybrid India location confirmed",
        verified: true,
        possible: false,
      };
    }

    if (workMode === "onsite" && !hasRemoteSignal) {
      return {
        status: "india_onsite_verified",
        reason: "Onsite India location confirmed",
        verified: true,
        possible: false,
      };
    }

    return {
      status: "india_remote_verified",
      reason: "Remote India signal confirmed",
      verified: true,
      possible: false,
    };
  }

  if (hasWorldwideSignal) {
    if (!hasVerifiedCompanyIndiaProof) {
    return {
      status: "no_restriction_remote",
      reason: "Worldwide remote with no country restriction found",
      verified: false,
      possible: false,
      sendable: true,
    };
  }

    return {
      status: "global_india_eligible",
      reason: "Worldwide remote from India-verified company",
      verified: true,
      possible: false,
    };
  }

  if (explicitIndiaEligibility && hasRemoteSignal) {
    return {
      status: "global_india_eligible",
      reason: "Remote role explicitly open to India",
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
    const isPlainRemoteSignal =
      possibleSignal === "remote" ||
      possibleSignal === "distributed" ||
      possibleSignal === "remote first" ||
      possibleSignal === "remote-first";

    if (isPlainRemoteSignal) {
      return {
        status: "no_restriction_remote",
        reason: "Remote job with no country restriction found",
        verified: false,
        possible: false,
        sendable: true,
      };
    }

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
    return isSendableIndiaLocationStatusForUser(getIndiaEligibility(job).status, user);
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

function getAgeHours(value) {
  const time = getDateTime(value);
  if (!time) return null;
  return (Date.now() - time) / (1000 * 60 * 60);
}

function parseRelativePostedAt(value = "", now = Date.now()) {
  const text = normalizeTerm(value);
  if (!text) return "";

  if (/\b(just posted|posted today|today)\b/.test(text)) {
    return new Date(now).toISOString();
  }

  const match = text.match(
    /\bposted\s+(\d+)\+?\s*(minute|minutes|min|mins|hour|hours|hr|hrs|day|days|week|weeks)\s+ago\b/,
  );
  if (!match) return "";

  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return "";

  const unit = match[2];
  const multipliers = {
    minute: 60 * 1000,
    minutes: 60 * 1000,
    min: 60 * 1000,
    mins: 60 * 1000,
    hour: 60 * 60 * 1000,
    hours: 60 * 60 * 1000,
    hr: 60 * 60 * 1000,
    hrs: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    days: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    weeks: 7 * 24 * 60 * 60 * 1000,
  };
  const multiplier = multipliers[unit];
  if (!multiplier) return "";

  const boundaryBuffer =
    unit === "day" || unit === "days" || unit === "week" || unit === "weeks"
      ? 60 * 60 * 1000
      : 0;
  return new Date(now - Math.max(0, amount * multiplier - boundaryBuffer)).toISOString();
}

function formatAge(value, unit = "day") {
  const time = getDateTime(value);
  if (!time) return "";

  const diffMs = Math.max(0, Date.now() - time);
  const hours = Math.floor(diffMs / (1000 * 60 * 60));

  if (unit === "minute" && hours < 1) {
    const minutes = Math.max(0, Math.floor(diffMs / (1000 * 60)));
    return `${minutes}m ago`;
  }

  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getSourcePostedAt(job = {}) {
  const raw = job.source_posted_at || job.sourcePostedAt || job.posted_at || job.posted || "";
  if (!raw) return "";
  if (getDateTime(raw)) return raw;
  return parseRelativePostedAt(raw);
}

function getFirstSeenAt(job = {}) {
  return job.first_seen_at || job.firstSeenAt || job.first_seen || "";
}

function getLastSeenAt(job = {}) {
  return job.last_seen_at || job.lastSeenAt || job.last_seen || job.cached_at || "";
}

function isActiveJob(job = {}) {
  return String(job.status || "active").toLowerCase() === "active";
}

function getFreshnessInfo(job = {}) {
  const sourcePostedAt = getSourcePostedAt(job);
  const firstSeenAt = getFirstSeenAt(job);
  const lastSeenAt = getLastSeenAt(job);
  const postedAgeHours = getAgeHours(sourcePostedAt);
  const firstSeenAgeHours = getAgeHours(firstSeenAt);
  const lastSeenAgeHours = getAgeHours(lastSeenAt);

  if (postedAgeHours !== null) {
    const postedAgeDays = postedAgeHours / 24;

    if (postedAgeHours <= 24) {
      return {
        bucket: "hot",
        rank: 60,
        label: `Posted ${formatAge(sourcePostedAt, "minute")}`,
        source_posted_at: sourcePostedAt,
        first_seen_at: firstSeenAt,
        last_seen_at: lastSeenAt,
        first_seen_age_hours: firstSeenAgeHours,
        posted_age_days: postedAgeDays,
        last_seen_age_hours: lastSeenAgeHours,
      };
    }

    if (postedAgeDays <= CONFIG.MAX_JOB_AGE_DAYS) {
      return {
        bucket: "fresh",
        rank: 50,
        label: `Posted ${formatAge(sourcePostedAt)}`,
        source_posted_at: sourcePostedAt,
        first_seen_at: firstSeenAt,
        last_seen_at: lastSeenAt,
        first_seen_age_hours: firstSeenAgeHours,
        posted_age_days: postedAgeDays,
        last_seen_age_hours: lastSeenAgeHours,
      };
    }

    if (postedAgeDays <= CONFIG.PREVIEW_MAX_JOB_AGE_DAYS) {
      return {
        bucket: "recent",
        rank: 35,
        label: `Posted ${formatAge(sourcePostedAt)}`,
        source_posted_at: sourcePostedAt,
        first_seen_at: firstSeenAt,
        last_seen_at: lastSeenAt,
        first_seen_age_hours: firstSeenAgeHours,
        posted_age_days: postedAgeDays,
        last_seen_age_hours: lastSeenAgeHours,
      };
    }

    if (postedAgeDays <= CONFIG.MAX_CACHE_JOB_AGE_DAYS) {
      return {
        bucket: "older",
        rank: 20,
        label: `Posted ${formatAge(sourcePostedAt)}`,
        source_posted_at: sourcePostedAt,
        first_seen_at: firstSeenAt,
        last_seen_at: lastSeenAt,
        first_seen_age_hours: firstSeenAgeHours,
        posted_age_days: postedAgeDays,
        last_seen_age_hours: lastSeenAgeHours,
      };
    }

    return {
      bucket: "archive",
      rank: 0,
      label: `Posted ${formatAge(sourcePostedAt)}`,
      source_posted_at: sourcePostedAt,
      first_seen_at: firstSeenAt,
      last_seen_at: lastSeenAt,
      first_seen_age_hours: firstSeenAgeHours,
      posted_age_days: postedAgeDays,
      last_seen_age_hours: lastSeenAgeHours,
    };
  }

  if (
    firstSeenAgeHours !== null &&
    firstSeenAgeHours <= CONFIG.NEWLY_DISCOVERED_WINDOW_HOURS
  ) {
    return {
      bucket: "newly_discovered",
      rank: 45,
      label: "Discovered today",
      source_posted_at: "",
      first_seen_at: firstSeenAt,
      last_seen_at: lastSeenAt,
      first_seen_age_hours: firstSeenAgeHours,
      posted_age_days: null,
      last_seen_age_hours: lastSeenAgeHours,
    };
  }

  if (firstSeenAgeHours !== null) {
    return {
      bucket: "unknown_old",
      rank: 10,
      label: "Posted date unknown",
      source_posted_at: "",
      first_seen_at: firstSeenAt,
      last_seen_at: lastSeenAt,
      first_seen_age_hours: firstSeenAgeHours,
      posted_age_days: null,
      last_seen_age_hours: lastSeenAgeHours,
    };
  }

  return {
    bucket: "unknown",
    rank: 5,
    label: "Freshness unknown",
    source_posted_at: "",
    first_seen_at: firstSeenAt,
    last_seen_at: lastSeenAt,
    first_seen_age_hours: firstSeenAgeHours,
    posted_age_days: null,
    last_seen_age_hours: lastSeenAgeHours,
  };
}

function isWithinFreshnessWindow(job, maxAgeDays) {
  const freshness = getFreshnessInfo(job);

  if (freshness.bucket === "newly_discovered") return true;

  return (
    freshness.posted_age_days !== null &&
    freshness.posted_age_days <= maxAgeDays
  );
}

function isApplyTodayFreshnessEligible(job) {
  return isWithinFreshnessWindow(job, CONFIG.MAX_JOB_AGE_DAYS);
}

function isCacheFreshnessEligible(job) {
  return isWithinFreshnessWindow(job, CONFIG.PREVIEW_MAX_JOB_AGE_DAYS);
}

function isPreviewFreshnessEligible(job) {
  return isWithinFreshnessWindow(job, CONFIG.PREVIEW_MAX_JOB_AGE_DAYS);
}

function isPreviewGoodBackupFreshnessEligible(job) {
  return isWithinFreshnessWindow(job, CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS);
}

function isPreviewExploreOlderFreshnessEligible(job) {
  return (
    isWithinFreshnessWindow(job, CONFIG.PREVIEW_MAX_JOB_AGE_DAYS) &&
    !isWithinFreshnessWindow(job, CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS)
  );
}

function isRecentStrongRemoteFreshnessEligible(job) {
  const freshness = getFreshnessInfo(job);

  return (
    freshness.posted_age_days !== null &&
    freshness.posted_age_days > CONFIG.PREVIEW_GOOD_BACKUP_MAX_JOB_AGE_DAYS &&
    freshness.posted_age_days <= CONFIG.RECENT_STRONG_REMOTE_MAX_JOB_AGE_DAYS
  );
}

function isRecentlyVerifiedForRecentStrongRemote(job) {
  const freshness = getFreshnessInfo(job);

  return (
    freshness.last_seen_age_hours !== null &&
    freshness.last_seen_age_hours <= CONFIG.RECENT_STRONG_REMOTE_REVERIFY_HOURS
  );
}

function isDeliveryFreshnessEligible(job) {
  return isWithinFreshnessWindow(job, CONFIG.TELEGRAM_MAX_JOB_AGE_DAYS);
}

function isActiveWithinFreshnessWindow(job, isFreshnessEligible) {
  if (!isActiveJob(job)) {
    return false;
  }

  const freshness = getFreshnessInfo(job);

  if (
    freshness.last_seen_age_hours !== null &&
    freshness.last_seen_age_hours > CONFIG.ACTIVE_CACHE_WINDOW_HOURS
  ) {
    return false;
  }

  return isFreshnessEligible(job);
}

function isPreviewActiveJob(job) {
  return isActiveWithinFreshnessWindow(job, isPreviewFreshnessEligible);
}

function isFreshActiveJob(job) {
  return isActiveWithinFreshnessWindow(job, isDeliveryFreshnessEligible);
}

function getFreshnessBucket(job) {
  return getFreshnessInfo(job).bucket;
}

const DIRECT_COMPANY_SOURCE_NAMES = new Set([
  "productcompanyradar",
  "greenhouse",
  "ashby",
  "lever",
  "workable",
  "workday",
  "smartrecruiters",
  "recruitee",
  "personio",
  "keka",
  "kula",
  "rippling",
  "freshteam",
  "oracle cloud",
  "oraclecloud",
  "official jsonld",
  "officialjsonld",
]);

const OFFICIAL_COMPANY_PAGE_SOURCE_NAMES = new Set([
  "official jsonld",
  "officialjsonld",
]);

const VERIFIED_STARTUP_SOURCE_NAMES = new Set([
  "wellfoundverifiedresearch",
  "wellfoundverifiedresearchpreviewwindow",
  "cutshortverifiedindia",
]);

function isDirectAtsJob(job) {
  return DIRECT_COMPANY_SOURCE_NAMES.has(normalizeTerm(job.source || ""));
}

function isVerifiedWebSourceJob(job) {
  return [
    "adzunaverifiedindia",
    "cutshortverifiedindia",
    "himalayasverifiedindia",
    "jobicyverifiedindia",
    "remotiveverifiedindia",
    "wellfoundverifiedresearch",
  ].includes(normalizeTerm(job.source || ""));
}

function getSourceTrustLabel(jobOrSource = {}) {
  const source =
    typeof jobOrSource === "string" ? jobOrSource : jobOrSource?.source || "";
  const normalizedSource = normalizeTerm(source);

  if (OFFICIAL_COMPANY_PAGE_SOURCE_NAMES.has(normalizedSource)) {
    return "Official Company Page";
  }

  if (DIRECT_COMPANY_SOURCE_NAMES.has(normalizedSource)) {
    return "Direct ATS";
  }

  if (VERIFIED_STARTUP_SOURCE_NAMES.has(normalizedSource)) {
    return "Verified Startup Source";
  }

  if (isVerifiedWebSourceJob({ source })) {
    return "Verified Remote Source";
  }

  if (typeof source === "string" && source.trim()) return source.trim();

  if (source && typeof source === "object") {
    const label = source.label || source.name || source.type;
    if (typeof label === "string" && label.trim()) return label.trim();
  }

  return "Verified Source";
}

function hasVerifiedWebRemoteLocationLabel(job = {}) {
  const location = normalizeTerm(job.location || "");
  return hasAnyTerm(location, [
    "remote",
    "remote india",
    "india remote",
    "worldwide",
    "global",
    "anywhere",
    "work from anywhere",
    "work from home",
    "wfh",
  ]);
}

function isVerifiedJuniorBackupFreshnessEligible(job = {}) {
  const freshness = getFreshnessInfo(job);
  return (
    freshness.posted_age_days !== null &&
    freshness.posted_age_days <= CONFIG.VERIFIED_WEB_BACKUP_MAX_JOB_AGE_DAYS
  );
}

function getRoleFamilyScores(job) {
  const title = normalizeTerm(job.title || "");
  const text = getJobText(job);
  const titleScores = {};
  const textScores = {};

  for (const [family, terms] of Object.entries(CONFIG.ROLE_FAMILIES)) {
    let titleScore = 0;
    let textScore = 0;

    for (const term of terms) {
      if (includesTerm(title, term)) titleScore += 4;
      else if (includesTerm(text, term)) textScore += 1;
    }

    if (titleScore > 0) titleScores[family] = titleScore;
    if (textScore > 0) textScores[family] = textScore;
  }

  return Object.keys(titleScores).length ? titleScores : textScores;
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

  if (
    hasAnyTerm(title, [
      "staff engineer",
      "staff software engineer",
      "staff backend engineer",
      "staff frontend engineer",
      "staff fullstack engineer",
      "staff full stack engineer",
      "staff developer",
      "staff platform engineer",
      "staff data engineer",
      "staff application engineer",
      "staff systems engineer",
      "staff network engineer",
      "staff network performance engineer",
      "staff network reliability engineer",
      "staff infrastructure engineer",
      "staff cloud engineer",
      "staff security engineer",
      "staff mobile engineer",
      "principal",
      "lead",
      "architect",
      "head of",
      "director",
    ])
  ) {
    return "lead";
  }

  if (hasAnyTerm(title, CONFIG.MID_LEVEL_TITLE_TERMS)) {
    return "mid";
  }

  if (hasAnyTerm(title, ["senior", "sr", "sr."]) || hasAnyTerm(text, ["5+ years", "6+ years"])) {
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
    !text ||
    text.includes("any") ||
    text.includes("all") ||
    text.includes("not restricted") ||
    text.includes("no restriction")
  ) {
    return "any";
  }

  if (
    text.includes("senior") ||
    text.includes("manager") ||
    text.includes("lead")
  ) {
    return "senior_manager";
  }

  if (text.includes("0-4")) return "0_4";
  if (text.includes("0 to 4")) return "0_4";
  if (text.includes("0 4")) return "0_4";
  if (text.includes("junior friendly")) return "0_4";
  if (text.includes("2-4")) return "2_4";
  if (text.includes("2 to 4")) return "2_4";
  if (text.includes("2 4")) return "2_4";
  if (text.includes("4+")) return "4_plus";
  if (text.includes("4 plus")) return "4_plus";
  if (text.includes("4 years")) return "4_plus";
  if (text.includes("0-2")) return "0_4";
  if (text.includes("0 to 2")) return "0_4";
  if (text.includes("0 2")) return "0_4";
  if (text.includes("entry") || text.includes("junior")) return "0_4";

  return "any";
}

function getUserExperienceLevel(user = {}) {
  if (process.env.NEXTOFFER_ENABLE_EXPERIENCE_GATE === "false") {
    return "any";
  }

  if (user.experience_level) {
    return normalizeExperienceLevel(user.experience_level);
  }

  const years = Number(user.years_experience);

  if (Number.isFinite(years)) {
    if (years < 4) return "0_4";
    return "4_plus";
  }

  return "any";
}

function normalizeExperienceText(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/\bzero\b/g, "0")
    .replace(/\bone\b/g, "1")
    .replace(/\btwo\b/g, "2")
    .replace(/\bthree\b/g, "3")
    .replace(/\bfour\b/g, "4")
    .replace(/\bfive\b/g, "5")
    .replace(/\bsix\b/g, "6")
    .replace(/\bseven\b/g, "7")
    .replace(/\beight\b/g, "8")
    .replace(/\bnine\b/g, "9")
    .replace(/\bten\b/g, "10")
    .replace(/[–—]/g, "-")
    .replace(/\bu\.s\.a?\.?/g, "us")
    .replace(/\bus\./g, "us")
    .replace(/[^a-z0-9+#.\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractRequiredYears(job) {
  const text = normalizeExperienceText(`${job.title || ""} ${job.description || ""}`);
  const signals = [];
  const rangeSpans = [];
  const rangePattern =
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/g;
  const patterns = [
    /\b(\d{1,2})\s*(?:\+|plus)\s*(?:years|year|yrs|yr|yoe)\b/g,
    /\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\s*(?:\+|plus)/g,
    /\b(\d{1,2})\s*(?:or more|and above|or above)\s*(?:years|year|yrs|yr|yoe)\b/g,
    /\b(?:minimum|min|at least|over|more than)\s+(?:of\s+)?(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\b/g,
    /\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\s+(?:of\s+)?(?:experience|professional|relevant|hands-on|hands on|work experience)\b/g,
    /\b(\d{1,2})\s*(?:years|year|yrs|yr|yoe)\s+(?:building|developing|working|designing|shipping|with)\b/g,
    /\bexperience\s*(?:of|:)?\s*(\d{1,2})\s*(?:years|year|yrs|yr|yoe)?\b/g,
  ];

  for (const match of text.matchAll(rangePattern)) {
    rangeSpans.push({
      start: match.index || 0,
      end: (match.index || 0) + match[0].length,
    });
    signals.push({
      min: Number(match[1]),
      max: Number(match[2]),
    });
  }

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const matchIndex = match.index || 0;
      if (
        rangeSpans.some(
          (span) => matchIndex >= span.start && matchIndex < span.end,
        )
      ) {
        continue;
      }

      signals.push({
        min: Number(match[1]),
        max: null,
      });
    }
  }

  const cleanSignals = signals.filter((item) => Number.isFinite(item.min));

  if (!cleanSignals.length) {
    return { min: null, max: null };
  }

  return cleanSignals.sort((a, b) => {
    if (b.min !== a.min) return b.min - a.min;
    return (b.max || 0) - (a.max || 0);
  })[0];
}

function getExperienceSignals(job) {
  return getCachedJobAnalysis(job, "experienceSignals", () =>
    computeExperienceSignals(job),
  );
}

function computeExperienceSignals(job) {
  const title = normalizeTerm(job.title || "");
  const text = getJobText(job);
  const description = normalizeExperienceText(job.description || "");
  const requiredYears = extractRequiredYears(job);
  const managerTitle = hasAnyTerm(title, [
    "manager",
    "director",
    "head of",
    "vp",
    "chief",
  ]);
  const intermediateTitle = hasAnyTerm(title, CONFIG.MID_LEVEL_TITLE_TERMS);
  const genericStaffPlusTitle =
    /\bstaff\b.{0,80}\b(engineer|developer|scientist)\b/.test(title);
  const seniorTitle = genericStaffPlusTitle || hasAnyTerm(title, [
    "senior",
    "sr",
    "sr.",
    "staff engineer",
    "staff software engineer",
    "staff backend engineer",
    "staff frontend engineer",
    "staff fullstack engineer",
    "staff full stack engineer",
    "staff developer",
    "staff platform engineer",
    "staff data engineer",
    "staff data scientist",
    "staff machine learning scientist",
    "staff research scientist",
    "staff applied scientist",
    "staff application engineer",
    "staff systems engineer",
    "staff network engineer",
    "staff network performance engineer",
    "staff network reliability engineer",
    "staff infrastructure engineer",
    "staff cloud engineer",
    "staff security engineer",
    "staff mobile engineer",
    "principal",
    "lead",
    "engineering lead",
    "tech lead",
    "technical lead",
    "team lead",
    "architect",
    "sde 3",
    "sde iii",
    "sde 4",
    "sde iv",
    "software engineer 3",
    "software engineer iii",
    "software engineer 4",
    "software engineer iv",
    "engineer 3",
    "engineer iii",
    "engineer 4",
    "engineer iv",
    "l4",
    "l4+",
    "l5",
    "l6",
    "level 4",
    "level 5",
    "level 6",
    "p4",
    "p5",
    "p6",
    "ic4",
    "ic4+",
    "ic5",
    "ic6",
    "mts 3",
    "mts iii",
    "member of technical staff 3",
    "member of technical staff iii",
  ]);
  const staffPlusTitle = genericStaffPlusTitle || hasAnyTerm(title, [
    "staff engineer",
    "staff software engineer",
    "staff backend engineer",
    "staff frontend engineer",
    "staff fullstack engineer",
    "staff full stack engineer",
    "staff developer",
    "staff platform engineer",
    "staff data engineer",
    "staff data scientist",
    "staff machine learning scientist",
    "staff research scientist",
    "staff applied scientist",
    "staff application engineer",
    "staff systems engineer",
    "staff network engineer",
    "staff network performance engineer",
    "staff network reliability engineer",
    "staff infrastructure engineer",
    "staff cloud engineer",
    "staff security engineer",
    "staff mobile engineer",
    "principal",
    "lead",
    "engineering lead",
    "tech lead",
    "technical lead",
    "team lead",
    "architect",
    "sde 3",
    "sde iii",
    "sde 4",
    "sde iv",
    "software engineer 3",
    "software engineer iii",
    "software engineer 4",
    "software engineer iv",
    "engineer 3",
    "engineer iii",
    "engineer 4",
    "engineer iv",
    "l4",
    "l4+",
    "l5",
    "l6",
    "level 4",
    "level 5",
    "level 6",
    "p4",
    "p5",
    "p6",
    "ic4",
    "ic4+",
    "ic5",
    "ic6",
    "mts 3",
    "mts iii",
    "member of technical staff 3",
    "member of technical staff iii",
    "director",
    "head of",
    "vp",
  ]);
  const sde2PlusTitle = hasAnyTerm(title, [
    "sde 2",
    "sde ii",
    "software engineer 2",
    "software engineer ii",
    "engineer 2",
    "engineer ii",
    "l2",
    "l3",
    "level 2",
    "level 3",
    "p2",
    "p3",
    "ic2",
    "ic3",
    "applied scientist ii",
    "research scientist ii",
    "data scientist ii",
    "scientist ii",
  ]);
  const entryTitle = hasAnyTerm(title, [
    "junior",
    "associate",
    "entry level",
    "new grad",
    "graduate",
    "intern",
    "software engineer i",
    "engineer 1",
    "engineer i",
    "sde 1",
    "sde i",
    "member of technical staff",
    "technology analyst",
    "programmer analyst",
  ]);
  const earlyText = hasAnyTerm(text, [
    "0+ years",
    "1+ years",
    "2+ years",
    "0 to 2 years",
    "1 to 2 years",
  ]) || [...description.matchAll(/\b(\d{1,2})\s*(?:\+|plus)?\s*months?\s+(?:of\s+)?experience\b/g)]
    .some((match) => Number(match[1]) <= 48);
  const hiddenSeniorText = [
    /\b(?:this|the)\s+(?:role|position|opportunity|opening|job)\s+(?:is|will be|is for)\s+(?:a|an)?\s*(?:senior|staff|principal|lead)\b/,
    /\b(?:as|join us as|hiring)\s+(?:a|an)?\s*(?:senior|staff|principal|lead)\s+(?:individual contributor|software engineer|backend engineer|frontend engineer|fullstack engineer|full stack engineer|developer|platform engineer|application engineer)\b/,
    /\b(?:senior|staff|principal|lead)\s+(?:individual contributor|software engineer|backend engineer|frontend engineer|fullstack engineer|full stack engineer|developer|platform engineer|application engineer)\s+(?:role|position|opening)\b/,
  ].some((pattern) => pattern.test(description));

  return {
    title,
    requiredYears,
    managerTitle,
    intermediateTitle,
    seniorTitle,
    staffPlusTitle,
    sde2PlusTitle,
    entryTitle,
    earlyText,
    hiddenSeniorText,
  };
}

function classifyExperienceLevel(job) {
  const signals = getExperienceSignals(job);
  const minYears = signals.requiredYears.min;

  if (signals.managerTitle) return "manager";
  if (signals.staffPlusTitle || signals.seniorTitle || signals.hiddenSeniorText) return "senior";
  if (signals.intermediateTitle) return "mid";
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
  const maxYears = signals.requiredYears.max;
  const stackHitWeight = getStackHitWeight(job, user);
  const level = classifyExperienceLevel(job);
  const seniorOrManager =
    signals.managerTitle ||
    signals.staffPlusTitle ||
    signals.seniorTitle ||
    signals.hiddenSeniorText ||
    level === "senior" ||
    level === "manager";

  if (stage === "any") {
    return {
      eligible: true,
      hidden: false,
      label:
        level === "unknown"
          ? "experience open"
          : `${level} experience`,
      status: level === "unknown" ? "open_level" : "experience_verified",
      reason: "Experience is not restricted for this lane",
    };
  }

  if (stage === "senior_manager") {
    if (!seniorOrManager) {
      return {
        eligible: false,
        hidden: true,
        label: "non-senior role hidden",
        status: "experience_rejected",
        reason: "Senior lane requires senior, staff, principal, lead, manager, or 5+ YOE proof",
      };
    }

    return {
      eligible: true,
      hidden: false,
      label: signals.managerTitle || level === "manager" ? "senior/manager fit" : "senior fit",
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

    if (
      signals.entryTitle ||
      signals.earlyText ||
      level === "early" ||
      (minYears !== null && minYears < 3)
    ) {
      return {
        eligible: false,
        hidden: true,
        label: "junior role hidden",
        status: "experience_rejected",
        reason: "Too junior for selected experience",
      };
    }

    if (level === "unknown") {
      return {
        eligible: true,
        hidden: false,
        label: "open level",
        status: "open_level",
        reason: "No hard junior or senior requirement found",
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

  if (stage === "0_4") {
    if (
      signals.managerTitle ||
      signals.staffPlusTitle ||
      signals.seniorTitle ||
      signals.hiddenSeniorText ||
      signals.intermediateTitle ||
      minYears >= 5 ||
      (minYears === 4 && maxYears === null) ||
      level === "manager" ||
      level === "senior"
    ) {
      return {
        eligible: false,
        hidden: true,
        label: "senior/manager role hidden",
        status: "experience_rejected",
        reason: signals.intermediateTitle
          ? "Intermediate/mid-level role is not safe for 0-4 YOE"
          : minYears === 4 && maxYears === null
            ? "4+ YOE minimum is not safe for 0-4 YOE"
          : signals.hiddenSeniorText
            ? "JD describes a senior role"
          : "Not junior-friendly for 0-4 YOE",
      };
    }

    if (
      signals.sde2PlusTitle ||
      minYears === 3 ||
      (minYears === 4 && maxYears !== null && maxYears <= 4) ||
      level === "mid"
    ) {
      return {
        eligible: true,
        hidden: false,
        label: "0-4 fit",
        status: "experience_verified",
        reason: "Junior-friendly 0-4 YOE role",
      };
    }

    if (signals.entryTitle || signals.earlyText || minYears === 1 || minYears === 2) {
      return {
        eligible: true,
        hidden: false,
        label: "0-4 fit",
        status: "experience_verified",
        reason: "Junior-friendly early-career role",
      };
    }

    if (level === "unknown") {
      return {
        eligible: true,
        hidden: false,
        label: "open level",
        status: "open_level",
        reason: "No hard senior requirement found",
      };
    }

    return {
      eligible: true,
      hidden: false,
      label: "0-4 fit",
      status: "experience_verified",
      reason: "Junior-friendly role",
    };
  }

  if (stage === "2_4") {
    if (
      signals.managerTitle ||
      signals.staffPlusTitle ||
      signals.seniorTitle ||
      signals.hiddenSeniorText ||
      minYears >= 5 ||
      (minYears === 4 && maxYears === null) ||
      level === "senior" ||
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

    if (
      minYears !== null &&
      minYears >= 2 &&
      minYears <= 4 &&
      (maxYears === null || maxYears <= 4)
    ) {
      return {
        eligible: true,
        hidden: false,
        label: "2-4 fit",
        status: "experience_verified",
        reason: "Explicit 2-4 YOE requirement",
      };
    }

    if (signals.sde2PlusTitle || signals.intermediateTitle || level === "mid") {
      return {
        eligible: true,
        hidden: false,
        label: "2-4 fit",
        status: "experience_verified",
        reason: "Mid-level title fits selected experience",
      };
    }

    if (
      signals.entryTitle ||
      level === "early" ||
      (minYears !== null && minYears < 2)
    ) {
      return {
        eligible: false,
        hidden: true,
        label: "too junior hidden",
        status: "experience_rejected",
        reason: "Too junior for selected 2-4 YOE experience",
      };
    }

    if (level === "unknown") {
      return {
        eligible: true,
        hidden: false,
        label: "open level",
        status: "open_level",
        reason: "No hard 2-4 YOE requirement found",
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

function getOpportunityExperienceBonus(experienceFit = {}) {
  if (experienceFit.label === "0-2 fit") return 6;
  if (experienceFit.label === "0-4 fit") return 4;
  if (experienceFit.label === "senior fit") return 5;
  if (experienceFit.label === "senior/manager fit") return 5;
  if (experienceFit.label === "4+ fit") return 4;
  if (experienceFit.label === "stretch 3+ years fit") return -6;
  if (experienceFit.label === "stretch 3+ years") return -12;
  return 0;
}

function getDeliveryExperienceScore(experienceFit = {}) {
  if (experienceFit.status === "experience_verified" && experienceFit.label === "0-2 fit") {
    return 8;
  }
  if (experienceFit.status === "experience_verified" && experienceFit.label === "0-4 fit") {
    return 6;
  }
  if (experienceFit.status === "experience_verified" && experienceFit.label === "senior fit") {
    return 7;
  }
  if (
    experienceFit.status === "experience_verified" &&
    experienceFit.label === "senior/manager fit"
  ) {
    return 7;
  }
  if (experienceFit.status === "experience_verified" && experienceFit.label === "4+ fit") {
    return 6;
  }
  if (experienceFit.status === "stretch" && experienceFit.label === "stretch 3+ years fit") {
    return -8;
  }
  if (experienceFit.status === "stretch") return -14;
  if (experienceFit.status === "open_level") return 2;
  return experienceFit.status === "experience_verified" ? 4 : 0;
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
  const earlyCareerFit = getEarlyCareerFit(job, user);
  const badges = [];

  if (locationFit.status === "india_remote_verified" || locationFit.status === "india_verified") {
    badges.push({
      type: "location",
      level: "verified",
      label: "Remote India",
      detail: locationFit.reason,
    });
  } else if (locationFit.status === "global_india_eligible") {
    badges.push({
      type: "location",
      level: "verified",
      label: "Global Remote, India Eligible",
      detail: locationFit.reason,
    });
  } else if (locationFit.status === "india_hybrid_verified") {
    badges.push({
      type: "location",
      level: "verified",
      label: "Hybrid India",
      detail: locationFit.reason,
    });
  } else if (locationFit.status === "india_onsite_verified") {
    badges.push({
      type: "location",
      level: "verified",
      label: "Onsite India",
      detail: locationFit.reason,
    });
  } else if (locationFit.status === "no_restriction_remote") {
    badges.push({
      type: "location",
      level: "open",
      label: "No-Restriction Remote",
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

  if (earlyCareerFit.matched) {
    badges.push({
      type: "early_career",
      level: "verified",
      label: "Early Career Match",
      detail: earlyCareerFit.reason,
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

function hasEngineeringRoleAllowance(allowedFamilies = []) {
  const engineeringFamilies = new Set([
    "software",
    "backend",
    "frontend",
    "fullstack",
    "devops",
    "data",
    "ai",
    "qa",
    "security",
    "mobile",
    "embedded",
    "firmware",
    "fpga",
    "hardware",
    "iot",
  ]);

  return allowedFamilies.some((family) => engineeringFamilies.has(family));
}

function isEarlyCareerUser(user = {}) {
  const role = normalizeTerm(user.job_role || "");
  const stage = getUserExperienceLevel(user);

  return (
    stage === "0_2" ||
    stage === "0_4" ||
    hasAnyTerm(role, ["fresher", "associate engineer", "new grad"])
  );
}

function getEarlyCareerFit(job, user = {}) {
  if (!isEarlyCareerUser(user)) {
    return { matched: false, score: 0, signals: [], reason: "" };
  }

  const allowedFamilies = getAllowedRoleFamilies(user);
  if (!hasEngineeringRoleAllowance(allowedFamilies)) {
    return { matched: false, score: 0, signals: [], reason: "" };
  }

  const title = normalizeTerm(job.title || "");
  const text = getJobText(job);
  const experienceFit = getExperienceFit(job, user);
  if (!experienceFit.eligible || experienceFit.hidden) {
    return { matched: false, score: 0, signals: [], reason: "" };
  }

  const titleSignals = CONFIG.EARLY_CAREER_TITLE_TERMS.filter((term) =>
    includesTerm(title, term),
  );
  const textSignals = CONFIG.EARLY_CAREER_TEXT_TERMS.filter((term) =>
    includesTerm(text, term),
  );
  const requiredYears = extractRequiredYears(job);
  const classifiedLevel = classifyExperienceLevel(job);
  const yearSignal =
    requiredYears.min !== null
      ? requiredYears.max !== null
        ? `${requiredYears.min}-${requiredYears.max} years`
        : `${requiredYears.min}+ years`
      : "";
  const signals = uniqueLabels([
    ...titleSignals,
    ...textSignals,
    classifiedLevel === "early" ? "early level" : "",
    requiredYears.min !== null && requiredYears.min <= 4 ? yearSignal : "",
  ]);

  let score = 0;
  if (titleSignals.length) score += 16;
  if (textSignals.length) score += 12;
  if (classifiedLevel === "early") score += 10;
  if (experienceFit.label === "0-2 fit") score += 10;
  else if (experienceFit.label === "0-4 fit") score += 8;
  else if (experienceFit.status === "open_level") score += 4;
  if (requiredYears.min !== null && requiredYears.min <= 2) score += 8;
  else if (requiredYears.min !== null && requiredYears.min <= 4) score += 5;

  const matched = score >= 12;

  return {
    matched,
    score: matched ? Math.min(18, score) : Math.min(8, score),
    signals: signals.slice(0, 5),
    reason: signals.length
      ? `${signals.slice(0, 3).join(", ")} signal found`
      : "0-4 profile fit",
  };
}

function hasEngineeringTitleIntent(title = "") {
  return hasAnyTerm(title, [
    "engineer",
    "engineering",
    "developer",
    "software",
    "sde",
    "member of technical staff",
    "technical staff",
    "technology analyst",
    "programmer analyst",
    "backend",
    "back end",
    "frontend",
    "front end",
    "full stack",
    "fullstack",
    "platform",
    "infrastructure",
    "devops",
    "sre",
    "site reliability",
    "data scientist",
    "data engineer",
    "analytics engineer",
    "machine learning",
    "ml engineer",
    "ai engineer",
    "applied scientist",
    "research scientist",
    "qa",
    "sdet",
    "test automation",
    "security engineer",
    "mobile",
    "android",
    "ios",
    "firmware",
    "embedded",
  ]);
}

function hasBusinessTitleIntent(title, allowedFamilies = []) {
  if (allowedFamilies.includes("sales")) {
    return hasAnyTerm(title, [
      "sales",
      "account executive",
      "account manager",
      "business development",
      "bdr",
      "sdr",
      "partnerships",
      "partner manager",
      "channel partnerships",
      "revenue",
      "go to market",
      "gtm",
      "sales engineer",
      "solutions consultant",
    ]);
  }

  if (allowedFamilies.includes("marketing") || allowedFamilies.includes("content")) {
    return hasAnyTerm(title, [
      "marketing",
      "growth",
      "product marketing",
      "content marketing",
      "content writer",
      "seo",
      "demand generation",
      "performance marketing",
      "lifecycle",
      "campaign",
      "community",
      "brand",
      "social media",
    ]);
  }

  return true;
}

function isRoleEligibleForUser(job, user) {
  const classification = classifyJob(job);
  const allowed = getAllowedRoleFamilies(user);
  const title = normalizeTerm(job.title || "");
  const roleTerms = getRoleTerms(user.job_role);
  const hasRoleTitleSignal = roleTerms.some((term) => includesTerm(title, term));
  const hasEngineeringTitleSignal = hasEngineeringTitleIntent(title);
  const stackWeight = getStackMatchWeight(job, user);
  const hasEngineeringAllowance = hasEngineeringRoleAllowance(allowed);
  const hasBusinessOnlyAllowance =
    !hasEngineeringAllowance &&
    (allowed.includes("sales") || allowed.includes("marketing") || allowed.includes("content"));

  if (CONFIG.REJECT_ROLE_FAMILIES.includes(classification.role)) {
    return false;
  }

  if (hasBusinessOnlyAllowance && !hasBusinessTitleIntent(title, allowed)) {
    return false;
  }

  if (
    hasBusinessOnlyAllowance &&
    hasEngineeringTitleSignal &&
    !hasAnyTerm(title, ["sales engineer", "solutions consultant", "technical marketing engineer"])
  ) {
    return false;
  }

  if (hasEngineeringAllowance && !hasEngineeringTitleSignal) {
    return false;
  }

  if (!hasEngineeringAllowance && hasEngineeringTitleSignal && !hasRoleTitleSignal) {
    return false;
  }

  if (classification.role === "unknown") {
    return hasRoleTitleSignal || (hasEngineeringTitleSignal && stackWeight >= 3);
  }

  return (
    allowed.includes(classification.role) ||
    (classification.role === "software" && hasEngineeringAllowance)
  );
}

function hasFinanceDomainMismatchForEarlySoftwareUser(job, user) {
  if (!isEarlyCareerUser(user)) return false;

  const roleText = normalizeTerm(user.job_role || "");
  if (
    !hasAnyTerm(roleText, [
      "software engineer",
      "backend engineer",
      "full stack",
      "fullstack",
      "frontend engineer",
      "fresher",
      "associate engineer",
    ])
  ) {
    return false;
  }

  const allowedFamilies = getAllowedRoleFamilies(user);
  if (!["software", "backend", "frontend", "fullstack"].some((family) => allowedFamilies.includes(family))) {
    return false;
  }

  const title = normalizeTerm(job.title || "");
  return hasAnyTerm(title, CONFIG.SOFTWARE_DOMAIN_MISMATCH_TITLE_TERMS);
}

function isEarlySoftwareEngineerSearch(user = {}) {
  return isEarlyCareerUser(user) && normalizeTerm(user.job_role || "") === "software engineer";
}

function isEarlyCoreSoftwareSearch(user = {}) {
  if (!isEarlyCareerUser(user)) return false;

  const roleText = normalizeTerm(user.job_role || "");
  const allowedFamilies = getAllowedRoleFamilies(user);
  const coreFamilies = ["software", "backend", "frontend", "fullstack"];

  return (
    coreFamilies.some((family) => allowedFamilies.includes(family)) &&
    hasAnyTerm(roleText, [
      "software engineer",
      "backend engineer",
      "full stack",
      "fullstack",
      "frontend engineer",
      "fresher",
      "associate engineer",
    ])
  );
}

function hasSpecificSoftwareTitleIntent(title = "") {
  return hasAnyTerm(title, [
    "software",
    "software engineer",
    "software developer",
    "software development engineer",
    "sde",
    "developer",
    "backend",
    "back end",
    "frontend",
    "front end",
    "full stack",
    "fullstack",
    "platform",
    "product engineer",
    "member of technical staff",
    "technical staff",
    "technology analyst",
    "programmer analyst",
  ]);
}

function hasAmbiguousEarlyEngineerTitle(title = "") {
  return hasAnyTerm(title, [
    "associate engineer",
    "junior engineer",
    "graduate engineer",
    "engineer i",
    "engineer 1",
    "engineer ii",
    "engineer 2",
  ]);
}

function userExplicitlyAskedForQa(user = {}) {
  return hasAnyTerm(normalizeTerm(`${user.job_role || ""} ${normalizeList(user.keywords).join(" ")}`), [
    "qa",
    "sdet",
    "quality assurance",
    "test automation",
    "testing",
    "test engineer",
  ]);
}

function hasCustomerEngineeringOrQaMismatchForEarlySoftwareUser(job, user) {
  if (!isEarlyCoreSoftwareSearch(user)) return false;

  const title = normalizeTerm(job.title || "");
  const userText = normalizeTerm(`${user.job_role || ""} ${normalizeList(user.keywords).join(" ")}`);
  const qaRequested = userExplicitlyAskedForQa(user);
  const customerEngineeringTerms = [
    "customer engineering",
    "customer engineer",
    "pre sales",
    "pre-sales",
    "post sales",
    "post-sales",
    "presales",
    "postsales",
    "sales engineer",
    "solution engineer",
    "solutions engineer",
    "solutions consultant",
    "implementation engineer",
  ];
  const qaDeliveryTerms = [
    "automation testing",
    "test automation",
    "selenium",
    "qa",
    "sdet",
    "quality assurance",
  ];

  if (
    hasAnyTerm(title, customerEngineeringTerms) &&
    !hasAnyTerm(userText, ["customer engineer", "customer engineering", "sales engineer", "solutions engineer"])
  ) {
    return true;
  }

  return !qaRequested && hasAnyTerm(title, qaDeliveryTerms);
}

function hasNonSoftwareEngineeringDomainMismatchForEarlySoftwareUser(job, user) {
  if (!isEarlyCoreSoftwareSearch(user)) return false;

  const title = normalizeTerm(job.title || "");
  if (hasCustomerEngineeringOrQaMismatchForEarlySoftwareUser(job, user)) {
    return true;
  }

  if (hasSpecificSoftwareTitleIntent(title)) {
    return false;
  }

  if (hasAnyTerm(title, CONFIG.NON_SOFTWARE_ENGINEERING_TITLE_TERMS)) {
    return true;
  }

  if (
    hasAmbiguousEarlyEngineerTitle(title) &&
    !userExplicitlyAskedForQa(user) &&
    hasAnyTerm(title, ["test", "testing", "qa", "quality assurance"])
  ) {
    return true;
  }

  return false;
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

function getMatchedStackTerms(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);

  return uniqueTerms(
    getStackTerms(user).filter(
      (term) => includesTerm(title, term) || includesTerm(text, term),
    ),
  );
}

function getProfileRejectionReason(job, user, options = {}) {
  if (!options.skipFresh && !isFreshActiveJob(job)) return "stale";
  if (!isLocationEligibleForUser(job, user)) return "location";
  if (isBlockedCompany(job)) return "blocked";

  const text = getJobText(job);
  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) {
    return "blocked";
  }

  if (hasFinanceDomainMismatchForEarlySoftwareUser(job, user)) return "role";
  if (hasNonSoftwareEngineeringDomainMismatchForEarlySoftwareUser(job, user)) return "role";
  if (isClearlyRejectedRole(job)) return "role";
  if (!isRoleEligibleForUser(job, user)) return "role";
  if (!isExperienceEligibleForUser(job, user)) return "level";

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

  let locationScore = 0;
  if (CONFIG.REMOTE_KEYWORDS.some((remote) => includesTerm(location, remote))) {
    locationScore = Math.max(locationScore, 16);
  }

  if (userLocations.some((preferred) => includesTerm(location, preferred))) {
    locationScore = Math.max(locationScore, 20);
  }

  if (isIndiaBasedUser(user) && ["india_remote_verified", "india_verified"].includes(locationFit.status)) {
    locationScore = Math.max(locationScore, 20);
  } else if (isIndiaBasedUser(user) && locationFit.status === "global_india_eligible") {
    locationScore = Math.max(locationScore, 19);
  } else if (isIndiaBasedUser(user) && locationFit.status === "no_restriction_remote") {
    locationScore = Math.max(locationScore, 18);
  } else if (isIndiaBasedUser(user) && locationFit.status === "india_hybrid_verified") {
    locationScore = Math.max(locationScore, 16);
  } else if (isIndiaBasedUser(user) && locationFit.status === "india_onsite_verified") {
    locationScore = Math.max(locationScore, 13);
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
  if (freshness === "hot") freshnessBonus = 8;
  else if (freshness === "fresh" || freshness === "newly_discovered") freshnessBonus = 5;
  else if (freshness === "recent") freshnessBonus = 2;

  const penalty =
    CONFIG.REJECT_ROLE_FAMILIES.includes(classification.role) ||
    includesTerm(text, "vp of engineering")
      ? 100
      : 0;
  const experienceFit = getExperienceFit(job, user);
  const experienceBonus = getOpportunityExperienceBonus(experienceFit);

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

function getExactDirectAtsRoleBoost(
  job,
  user,
  classification,
  allowedRoles,
  roleTerms,
  skillScore,
  experienceFit,
) {
  if (!isDirectAtsJob(job)) return 0;
  if (skillScore >= 8) return 0;
  if (!["experience_verified", "open_level"].includes(experienceFit.status)) return 0;
  if (!allowedRoles.includes(classification.role)) return 0;

  const title = normalizeTerm(job.title || "");
  const titleHasUserRole =
    roleTerms.some((term) => includesTerm(title, term)) ||
    classification.role === allowedRoles[0];

  return titleHasUserRole ? 4 : 0;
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
    isBlockedCompany(job) ||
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

  let roleScore = 0;
  if (allowedRoles[0] === classification.role) roleScore = 28;
  else if (allowedRoles.includes(classification.role)) roleScore = 24;
  else if (classification.role === "software") roleScore = 20;
  else if (classification.role === "unknown") {
    const hasRoleTerm =
      roleTerms.some((term) => includesTerm(title, term)) ||
      roleTerms.some((term) => includesTerm(text, term));
    roleScore = hasRoleTerm || skillScore >= 12 ? 14 : 6;
  }

  let locationScore = 12;
  if (isIndiaBasedUser(user) && ["india_remote_verified", "india_verified"].includes(locationFit.status)) {
    locationScore = 24;
  }
  else if (isIndiaBasedUser(user) && locationFit.status === "global_india_eligible") {
    locationScore = 22;
  }
  else if (isIndiaBasedUser(user) && locationFit.status === "no_restriction_remote") {
    locationScore = 20;
  }
  else if (isIndiaBasedUser(user) && locationFit.status === "india_hybrid_verified") {
    locationScore = 18;
  }
  else if (isIndiaBasedUser(user) && locationFit.status === "india_onsite_verified") {
    locationScore = 16;
  }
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
  if (freshness === "hot") freshnessScore = 20;
  else if (freshness === "fresh") freshnessScore = 16;
  else if (freshness === "newly_discovered") freshnessScore = 14;
  else if (freshness === "recent") freshnessScore = 8;
  else if (freshness === "unknown") freshnessScore = 4;

  const sourceScore = isDirectAtsJob(job) ? 18 : 6;
  const experienceFit = getExperienceFit(job, user);
  const earlyCareerFit = getEarlyCareerFit(job, user);
  const experienceScore = getDeliveryExperienceScore(experienceFit);
  const exactDirectAtsRoleBoost = getExactDirectAtsRoleBoost(
    job,
    user,
    classification,
    allowedRoles,
    roleTerms,
    skillScore,
    experienceFit,
  );
  const baseScore =
    roleScore +
    skillScore +
    locationScore +
    freshnessScore +
    sourceScore +
    experienceScore +
    earlyCareerFit.score +
    exactDirectAtsRoleBoost;

  return Math.max(0, Math.min(100, baseScore));
}

function scorePreviewOpportunity(job, user, options = {}) {
  const locationFit = getLocationFit(job, user);
  const score = scoreOpportunityForUser(job, user, options);
  const isIndiaPossible = locationFit.status === "india_possible";
  const isNoRestrictionRemote = locationFit.status === "no_restriction_remote";
  const isHybridIndia = locationFit.status === "india_hybrid_verified";
  const isOnsiteIndia = locationFit.status === "india_onsite_verified";
  const isGlobalIndiaEligible = locationFit.status === "global_india_eligible";

  if (score >= CONFIG.MIN_SCORE) {
    const cappedScore = isIndiaPossible
      ? Math.min(score, 69)
      : isNoRestrictionRemote
        ? Math.min(score, 84)
        : isHybridIndia
          ? Math.min(score, 86)
          : isOnsiteIndia
            ? Math.min(score, 82)
            : score;
    return {
      score: cappedScore,
      tier: isIndiaPossible
        ? "Explore"
        : isNoRestrictionRemote
          ? "Open Remote"
          : isGlobalIndiaEligible
            ? "India Eligible"
            : isHybridIndia
              ? "Hybrid India"
              : isOnsiteIndia
                ? "Onsite India"
                : "Strong",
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
  if (isNoRestrictionRemote) previewScore = Math.min(previewScore, 76);
  if (isHybridIndia) previewScore = Math.min(previewScore, 78);
  if (isOnsiteIndia) previewScore = Math.min(previewScore, 72);

  previewScore = Math.max(1, Math.min(99, Math.round(previewScore)));

  if (previewScore >= 52) {
    return { score: previewScore, tier: "Stretch" };
  }

  if (stackWeight > 0 || isRoleEligibleForUser(job, user)) {
    return { score: Math.max(previewScore, 45), tier: "Explore" };
  }

  return { score: 0, tier: "" };
}

function getApplyWindow(job, user, score = null, options = {}) {
  const reasons = [];
  const risks = [];
  const rejectionReason = getProfileRejectionReason(job, user, options);
  const opportunityScore =
    score !== null && score !== undefined
      ? score
      : scoreOpportunityForUser(job, user, options);
  const freshness = getFreshnessInfo(job);
  const directAts = isDirectAtsJob(job);
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  let windowScore = 0;

  if (rejectionReason) {
    const reasonLabel = {
      stale: "Not fresh enough",
      location: "Not verified for India",
      blocked: "Blocked role/source signal",
      role: "Role mismatch",
      level: "Experience mismatch",
      stack: "Stack mismatch",
    }[rejectionReason] || "Profile mismatch";

    return {
      label: "Weak",
      score: 0,
      reasons: [],
      risks: [reasonLabel],
    };
  }

  if (freshness.bucket === "hot") {
    windowScore += 30;
    reasons.push(freshness.label);
  } else if (freshness.bucket === "fresh") {
    windowScore += 22;
    reasons.push(freshness.label);
  } else if (freshness.bucket === "recent") {
    windowScore += 12;
    reasons.push(freshness.label);
  } else if (freshness.bucket === "newly_discovered") {
    windowScore += 16;
    reasons.push("Discovered by NextOffer today");
  } else if (freshness.bucket === "older") {
    risks.push(`${freshness.label} - backup only`);
    windowScore -= 15;
  } else {
    risks.push(freshness.label || "Freshness unknown");
    windowScore -= 30;
  }

  if (directAts) {
    windowScore += 25;
    reasons.push("Direct company career page");
  } else {
    risks.push("Not a direct ATS source");
  }

  if (["india_remote_verified", "india_verified"].includes(locationFit.status)) {
    windowScore += 25;
    reasons.push("Remote India eligible");
  } else if (locationFit.status === "global_india_eligible") {
    windowScore += 23;
    reasons.push("Global remote, India eligible");
  } else if (locationFit.status === "no_restriction_remote") {
    windowScore += 18;
    reasons.push("Remote with no country restriction");
  } else if (locationFit.status === "india_hybrid_verified") {
    windowScore += 17;
    reasons.push("Hybrid India location verified");
  } else if (locationFit.status === "india_onsite_verified") {
    windowScore += 12;
    risks.push("Onsite India role");
  }

  if (experienceFit.status === "experience_verified") {
    windowScore += 15;
    reasons.push(experienceFit.label);
  } else if (experienceFit.status === "open_level") {
    windowScore += 10;
    reasons.push("Open-level role");
  } else if (experienceFit.status === "stretch") {
    windowScore -= 10;
    risks.push(experienceFit.label);
  }

  if (opportunityScore >= CONFIG.MIN_SCORE) {
    windowScore += 15;
    reasons.push(`Strong profile match ${opportunityScore}/100`);
  } else if (opportunityScore >= 55) {
    windowScore += 5;
    risks.push(`Moderate profile match ${opportunityScore}/100`);
  } else {
    risks.push(`Low profile match ${opportunityScore}/100`);
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(windowScore)));
  const label =
    normalizedScore >= 80
      ? "Strong"
      : normalizedScore >= 55
        ? "Okay"
        : "Weak";

  return {
    label,
    score: normalizedScore,
    reasons: uniqueTerms(reasons).slice(0, 4),
    risks: uniqueTerms(risks).slice(0, 4),
  };
}

const APPLY_TODAY_LOCATION_STATUSES = new Set([
  "india_remote_verified",
  "india_verified",
  "global_india_eligible",
  "no_restriction_remote",
]);

function getDecisionRoleMatch(job, user) {
  const primaryRole = getAllowedRoleFamilies(user)[0];
  const role = classifyJob(job).role;

  if (role === primaryRole) return "exact";
  if (getAllowedRoleFamilies(user).includes(role) || role === "software") {
    return "adjacent";
  }

  return "other";
}

function isStrictEarlyCareerSoftwareSearch(user = {}) {
  return isEarlyCareerUser(user) && hasEngineeringRoleAllowance(getAllowedRoleFamilies(user));
}

function isProfessionalOpenLevelStrongMatch(item = {}) {
  return (
    item.directAts &&
    item.experienceFit?.status === "open_level" &&
    ["exact", "adjacent"].includes(item.roleMatch) &&
    [
      "india_remote_verified",
      "india_verified",
      "global_india_eligible",
      "india_hybrid_verified",
      "india_onsite_verified",
    ].includes(
      item.locationFit?.status,
    ) &&
    Number(item.score || 0) >= 80 &&
    Number(item.applyWindow?.score || 0) >= 70
  );
}

function hasDecisionQueueEarlyCareerProof(item, user, options = {}) {
  if (!isStrictEarlyCareerSoftwareSearch(user)) return true;

  if (options.allowProfessionalOpenLevel && isProfessionalOpenLevelStrongMatch(item)) {
    return true;
  }

  return item.experienceFit.status === "experience_verified" || item.earlyCareerFit.matched;
}

function getDecisionLocationPriority(locationStatus) {
  const priorities = {
    india_remote_verified: 6,
    india_verified: 6,
    global_india_eligible: 5,
    india_hybrid_verified: 4,
    india_onsite_verified: 3,
    no_restriction_remote: 2,
  };

  return priorities[locationStatus] || 0;
}

function getDecisionJobTime(job) {
  return getDateTime(getSourcePostedAt(job)) || getDateTime(getFirstSeenAt(job));
}

function getDecisionCompanyKey(job = {}) {
  return (
    normalizeTerm(job.company || "") ||
    normalizeTerm(job.url || "") ||
    String(job.id || "unknown-company")
  );
}

function getDecisionTitleGroup(job = {}) {
  const rawTitle = String(job.title || "").toLowerCase();
  const title = normalizeTerm(job.title || "");
  if (!title) return "untitled";
  const compactTitle = title
    .replace(/\b(remote|india|bengaluru|bangalore|hyderabad|pune|mumbai|noida|onsite|hybrid)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (includesTerm(title, "associate software engineer")) return "associate software engineer";
  if (includesTerm(title, "software engineer i") || /\bsde[\s-]?1\b/.test(title)) {
    return "software engineer i";
  }
  if (includesTerm(title, "software engineer ii") || /\bsde[\s-]?2\b/.test(title)) {
    return "software engineer ii";
  }
  if (includesTerm(title, "software engineer")) return compactTitle || "software engineer";
  if (includesTerm(title, "backend engineer")) return compactTitle || "backend engineer";
  if (includesTerm(title, "frontend engineer")) return compactTitle || "frontend engineer";
  if (includesTerm(title, "fullstack engineer") || includesTerm(title, "full stack engineer")) {
    return compactTitle || "fullstack engineer";
  }
  if (includesTerm(title, "application engineer")) return compactTitle || "application engineer";
  if (includesTerm(title, "qa engineer")) return compactTitle || "qa engineer";
  if (includesTerm(title, "engineer")) {
    const hasUsefulQualifier = /[-–—,:/(]/.test(rawTitle);
    return hasUsefulQualifier ? compactTitle.slice(0, 80) : "engineer";
  }

  return compactTitle
    .replace(/\b(i|ii|iii|iv|l[1-6]|p[1-6]|ic[1-6])\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || title;
}

function getDecisionVariantKey(item = {}) {
  const job = item.job || {};
  return `${getDecisionCompanyKey(job)}::${getDecisionTitleGroup(job)}`;
}

function compareDecisionQueueItems(a, b) {
  const locationDiff = b.locationPriority - a.locationPriority;
  if (locationDiff !== 0) return locationDiff;

  const freshnessDiff = (b.freshness.rank || 0) - (a.freshness.rank || 0);
  if (freshnessDiff !== 0) return freshnessDiff;

  const aPostedAgeDays =
    a.freshness.posted_age_days === null || a.freshness.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : a.freshness.posted_age_days;
  const bPostedAgeDays =
    b.freshness.posted_age_days === null || b.freshness.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : b.freshness.posted_age_days;
  const postedAgeDiff = aPostedAgeDays - bPostedAgeDays;
  if (postedAgeDiff !== 0) return postedAgeDiff;

  const exactRoleDiff = Number(b.roleMatch === "exact") - Number(a.roleMatch === "exact");
  if (exactRoleDiff !== 0) return exactRoleDiff;

  const earlyCareerDiff = (b.earlyCareerPriority || 0) - (a.earlyCareerPriority || 0);
  if (earlyCareerDiff !== 0) return earlyCareerDiff;

  const applyWindowDiff = (b.applyWindow.score || 0) - (a.applyWindow.score || 0);
  if (applyWindowDiff !== 0) return applyWindowDiff;

  const scoreDiff = b.score - a.score;
  if (scoreDiff !== 0) return scoreDiff;

  return getDecisionJobTime(b.job) - getDecisionJobTime(a.job);
}

function compareVerifiedWebQueueItems(a, b) {
  const locationDiff = b.locationPriority - a.locationPriority;
  if (locationDiff !== 0) return locationDiff;

  const freshnessDiff = (b.freshness.rank || 0) - (a.freshness.rank || 0);
  if (freshnessDiff !== 0) return freshnessDiff;

  const aPostedAgeDays =
    a.freshness.posted_age_days === null || a.freshness.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : a.freshness.posted_age_days;
  const bPostedAgeDays =
    b.freshness.posted_age_days === null || b.freshness.posted_age_days === undefined
      ? Number.POSITIVE_INFINITY
      : b.freshness.posted_age_days;
  const postedAgeDiff = aPostedAgeDays - bPostedAgeDays;
  if (postedAgeDiff !== 0) return postedAgeDiff;

  const earlyCareerDiff = (b.earlyCareerPriority || 0) - (a.earlyCareerPriority || 0);
  if (earlyCareerDiff !== 0) return earlyCareerDiff;

  const exactRoleDiff = Number(b.roleMatch === "exact") - Number(a.roleMatch === "exact");
  if (exactRoleDiff !== 0) return exactRoleDiff;

  const applyWindowDiff = (b.applyWindow.score || 0) - (a.applyWindow.score || 0);
  if (applyWindowDiff !== 0) return applyWindowDiff;

  const scoreDiff = b.score - a.score;
  if (scoreDiff !== 0) return scoreDiff;

  return getDecisionJobTime(b.job) - getDecisionJobTime(a.job);
}

function takeDecisionQueueItems(items, limit, maxPerCompany, initialCompanyCounts = new Map()) {
  const companyCounts = new Map(initialCompanyCounts);
  const variantKeys = new Set(initialCompanyCounts.__variantKeys || []);
  const hiddenByCompany = new Map(initialCompanyCounts.__hiddenByCompany || []);
  const selected = [];

  for (const item of items) {
    if (selected.length >= limit) break;

    const companyKey = getDecisionCompanyKey(item.job);
    const variantKey = getDecisionVariantKey(item);
    const currentCount = companyCounts.get(companyKey) || 0;

    if (currentCount >= maxPerCompany || variantKeys.has(variantKey)) {
      hiddenByCompany.set(companyKey, (hiddenByCompany.get(companyKey) || 0) + 1);
      continue;
    }

    companyCounts.set(companyKey, currentCount + 1);
    variantKeys.add(variantKey);
    selected.push(item);
  }

  companyCounts.__variantKeys = variantKeys;
  companyCounts.__hiddenByCompany = hiddenByCompany;

  return { selected, companyCounts };
}

function buildUserDecisionQueue(jobs, user, options = {}) {
  const applyTodayLimit = Math.max(0, Number(options.applyTodayLimit ?? 5));
  const goodBackupLimit = Math.max(0, Number(options.goodBackupLimit ?? 5));
  const recentStrongRemoteLimit = Math.max(
    0,
    Number(options.recentStrongRemoteLimit ?? 0),
  );
  const exploreOlderLimit = Math.max(0, Number(options.exploreOlderLimit ?? 0));
  const verifiedWebLimit = Math.max(0, Number(options.verifiedWebLimit ?? 0));
  const maxPerCompany = Math.max(1, Number(options.maxPerCompany ?? 2));
  const freshnessWindow = options.freshnessWindow === "preview" ? "preview" : "delivery";
  const verifiedWebFreshnessEligible =
    options.verifiedWebFreshnessWindow === "preview"
      ? isPreviewFreshnessEligible
      : isVerifiedJuniorBackupFreshnessEligible;
  const excludedJobIds = options.excludeJobIds instanceof Set ? options.excludeJobIds : new Set();
  const uniqueJobs = dedupeJobs(Array.isArray(jobs) ? jobs : []);
  const breakdown = {
    freshness: 0,
    stale: 0,
    location: 0,
    blocked: 0,
    role: 0,
    level: 0,
    stack: 0,
    lowScore: 0,
    alreadySent: 0,
    indiaVerified: 0,
    noRestrictionRemote: 0,
    globalIndiaEligible: 0,
    indiaHybrid: 0,
    indiaOnsite: 0,
  };
  const candidates = [];

  for (const job of uniqueJobs) {
    const activeForWindow =
      freshnessWindow === "preview" ? isPreviewActiveJob(job) : isFreshActiveJob(job);

    if (!activeForWindow) {
      breakdown.freshness += 1;
      breakdown.stale += 1;
      continue;
    }

    const locationFit = getLocationFit(job, user);
    if (["india_remote_verified", "india_verified"].includes(locationFit.status)) {
      breakdown.indiaVerified += 1;
    }
    if (locationFit.status === "no_restriction_remote") {
      breakdown.noRestrictionRemote += 1;
    }
    if (locationFit.status === "global_india_eligible") {
      breakdown.globalIndiaEligible += 1;
    }
    if (locationFit.status === "india_hybrid_verified") {
      breakdown.indiaHybrid += 1;
    }
    if (locationFit.status === "india_onsite_verified") {
      breakdown.indiaOnsite += 1;
    }

    if (!isVerifiedLocationEligibleForUser(job, user)) {
      breakdown.location += 1;
      continue;
    }

    const rejectionReason = getProfileRejectionReason(job, user, { skipFresh: true });
    if (rejectionReason) {
      breakdown[rejectionReason] = (breakdown[rejectionReason] || 0) + 1;
      continue;
    }

    const score = scoreOpportunityForUser(job, user, { skipFresh: true });
    if (score < 65) {
      breakdown.lowScore += 1;
      continue;
    }

    if (excludedJobIds.has(job.id)) {
      breakdown.alreadySent += 1;
      continue;
    }

    const freshness = getFreshnessInfo(job);
    const experienceFit = getExperienceFit(job, user);
    const earlyCareerFit = getEarlyCareerFit(job, user);
    const roleMatch = getDecisionRoleMatch(job, user);
    const directAts = isDirectAtsJob(job);
    const applyWindow = getApplyWindow(job, user, score, { skipFresh: true });

    candidates.push({
      job,
      score,
      details: getMatchDetails(job, user),
      freshness,
      locationFit,
      locationPriority: getDecisionLocationPriority(locationFit.status),
      experienceFit,
      earlyCareerFit,
      earlyCareerPriority: earlyCareerFit.matched ? earlyCareerFit.score : 0,
      roleMatch,
      directAts,
      applyWindow,
    });
  }

  const orderedCandidates = candidates.sort(compareDecisionQueueItems);
  const applyTodayCandidates = orderedCandidates.filter(
    (item) =>
      item.score >= 80 &&
      item.directAts &&
      item.roleMatch === "exact" &&
      hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
      APPLY_TODAY_LOCATION_STATUSES.has(item.locationFit.status) &&
      ["experience_verified", "open_level"].includes(item.experienceFit.status) &&
      isApplyTodayFreshnessEligible(item.job) &&
      item.applyWindow.score >= 80,
  );
  const applyTodayResult = takeDecisionQueueItems(
    applyTodayCandidates,
    applyTodayLimit,
    maxPerCompany,
  );
  const applyTodayIds = new Set(applyTodayResult.selected.map((item) => item.job.id));
  const backupCandidates = orderedCandidates.filter(
    (item) =>
      item.directAts &&
      !applyTodayIds.has(item.job.id) &&
      hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
      item.roleMatch !== "other" &&
      (freshnessWindow !== "preview" || isPreviewGoodBackupFreshnessEligible(item.job)),
  );
  const goodBackupResult = takeDecisionQueueItems(
    backupCandidates,
    goodBackupLimit,
    maxPerCompany,
    applyTodayResult.companyCounts,
  );
  const primaryPreviewIds = new Set([
    ...applyTodayResult.selected.map((item) => item.job.id),
    ...goodBackupResult.selected.map((item) => item.job.id),
  ]);
  const recentStrongRemoteLocationStatuses = new Set([
    "india_remote_verified",
    "india_verified",
    "global_india_eligible",
    "no_restriction_remote",
  ]);
  const recentStrongRemoteCandidates =
    freshnessWindow === "preview"
      ? orderedCandidates
          .filter(
            (item) =>
              (item.directAts || isVerifiedWebSourceJob(item.job)) &&
              !primaryPreviewIds.has(item.job.id) &&
              hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
              item.roleMatch !== "other" &&
              recentStrongRemoteLocationStatuses.has(item.locationFit.status) &&
              (!isVerifiedWebSourceJob(item.job) ||
                hasVerifiedWebRemoteLocationLabel(item.job)) &&
              item.score >= 80 &&
              item.applyWindow.score >= 55 &&
              isRecentStrongRemoteFreshnessEligible(item.job) &&
              isRecentlyVerifiedForRecentStrongRemote(item.job),
          )
          .sort(compareVerifiedWebQueueItems)
      : [];
  const recentStrongRemoteResult = takeDecisionQueueItems(
    recentStrongRemoteCandidates,
    recentStrongRemoteLimit,
    maxPerCompany,
    goodBackupResult.companyCounts,
  );
  const recentStrongRemoteIds = new Set(
    recentStrongRemoteResult.selected.map((item) => item.job.id),
  );
  const exploreOlderCandidates =
    freshnessWindow === "preview"
      ? orderedCandidates.filter(
          (item) =>
            item.directAts &&
            !primaryPreviewIds.has(item.job.id) &&
            !recentStrongRemoteIds.has(item.job.id) &&
            hasDecisionQueueEarlyCareerProof(item, user) &&
            (!isStrictEarlyCareerSoftwareSearch(user) ||
              item.experienceFit.status === "experience_verified") &&
            item.roleMatch !== "other" &&
            item.score >= CONFIG.MIN_SCORE &&
            item.applyWindow.score >= 55 &&
            isPreviewExploreOlderFreshnessEligible(item.job),
        )
      : [];
  const exploreOlderResult = takeDecisionQueueItems(
    exploreOlderCandidates,
    exploreOlderLimit,
    maxPerCompany,
    recentStrongRemoteResult.companyCounts,
  );
  const queueIds = new Set([
    ...primaryPreviewIds,
    ...recentStrongRemoteResult.selected.map((item) => item.job.id),
    ...exploreOlderResult.selected.map((item) => item.job.id),
  ]);
  const verifiedWebLocationStatuses = new Set([
    "india_remote_verified",
    "india_verified",
    "global_india_eligible",
    "no_restriction_remote",
  ]);
  const verifiedWebCandidates =
    freshnessWindow === "preview"
      ? orderedCandidates.filter(
          (item) =>
            !item.directAts &&
            isVerifiedWebSourceJob(item.job) &&
            !queueIds.has(item.job.id) &&
            hasDecisionQueueEarlyCareerProof(item, user, { allowProfessionalOpenLevel: true }) &&
            item.roleMatch !== "other" &&
            verifiedWebFreshnessEligible(item.job) &&
            hasVerifiedWebRemoteLocationLabel(item.job) &&
            verifiedWebLocationStatuses.has(item.locationFit.status) &&
            item.score >= 80,
        ).sort(compareVerifiedWebQueueItems)
      : [];
  const verifiedWebResult = takeDecisionQueueItems(
    verifiedWebCandidates,
    verifiedWebLimit,
    maxPerCompany,
    exploreOlderResult.companyCounts,
  );

  return {
    totalScanned: uniqueJobs.length,
    totalQualified: orderedCandidates.length,
    totalRejected: Math.max(0, uniqueJobs.length - orderedCandidates.length),
    breakdown,
    hiddenByCompany: Object.fromEntries(verifiedWebResult.companyCounts.__hiddenByCompany || []),
    applyToday: applyTodayResult.selected,
    goodBackup: goodBackupResult.selected,
    recentStrongRemote: recentStrongRemoteResult.selected,
    exploreOlder: exploreOlderResult.selected,
    verifiedWeb: verifiedWebResult.selected,
    report: {
      show: applyTodayResult.selected.length < 3,
      exactMatches: applyTodayCandidates.length,
      freshCandidates: orderedCandidates.length,
      staleRejected: breakdown.freshness,
      roleRejected: breakdown.role,
      levelRejected: breakdown.level,
      locationRejected: breakdown.location,
      lowSignalRejected: breakdown.lowScore,
      indiaVerified: breakdown.indiaVerified,
      noRestrictionRemote: breakdown.noRestrictionRemote,
      recentStrongRemoteCandidates: recentStrongRemoteCandidates.length,
      exploreOlderCandidates: exploreOlderCandidates.length,
      verifiedWebCandidates: verifiedWebCandidates.length,
    },
  };
}

function getMatchDetails(job, user) {
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const roleTerms = getRoleTerms(user.job_role);
  const userLocations = normalizeList(user.location).map(normalizeTerm);
  const stackMatches = getMatchedStackTerms(job, user);
  const roleMatches = roleTerms.filter((term) => includesTerm(text, term));
  const titleMatches = [...stackTerms, ...roleTerms].filter((term) =>
    includesTerm(title, term),
  );
  const locationMatches = [
    ...CONFIG.REMOTE_KEYWORDS.filter((term) => includesTerm(location, term)),
    ...userLocations.filter((term) => includesTerm(location, term)),
  ];
  const opportunity = [];
  const freshness = getFreshnessInfo(job);
  const locationFit = getLocationFit(job, user);
  const experienceFit = getExperienceFit(job, user);
  const earlyCareerFit = getEarlyCareerFit(job, user);
  const trustBadges = getTrustBadges(job, user);

  if (["hot", "fresh", "recent", "newly_discovered"].includes(freshness.bucket)) {
    opportunity.push(freshness.label);
  }

  if (isDirectAtsJob(job)) opportunity.push("direct ats");
  if (["india_remote_verified", "india_verified"].includes(locationFit.status)) {
    opportunity.push("remote india");
  }
  else if (locationFit.status === "global_india_eligible") {
    opportunity.push("global remote india eligible");
  }
  else if (locationFit.status === "india_hybrid_verified") {
    opportunity.push("hybrid india");
  }
  else if (locationFit.status === "india_onsite_verified") {
    opportunity.push("onsite india");
  }
  else if (locationFit.status === "no_restriction_remote") {
    opportunity.push("no restriction remote");
  }
  else if (locationFit.status === "india_possible") opportunity.push("india possible");
  else if (isLocationEligibleForUser(job, user)) opportunity.push("location eligible");
  if (earlyCareerFit.matched) opportunity.push("early career match");
  opportunity.push(experienceFit.label);

  return {
    trust: trustBadges,
    keywords: uniqueTerms(stackMatches).slice(0, 8),
    role: uniqueTerms([classifyJob(job).role, ...roleMatches]).slice(0, 6),
    title: uniqueTerms(titleMatches).slice(0, 6),
    location: uniqueTerms(locationMatches).slice(0, 4),
    opportunity: uniqueTerms(opportunity).slice(0, 5),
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
  const sourcePostedAt = getSourcePostedAt(job);

  return {
    ...job,
    source_posted_at: sourcePostedAt,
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

const INDIA_CACHE_USER = {
  location: "India / Remote",
};

function isStrictIndiaCacheJob(job) {
  return isVerifiedLocationEligibleForUser(job, INDIA_CACHE_USER);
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
  isSendableIndiaLocationStatus,
  isSendableIndiaLocationStatusForUser,
  isNoRestrictionRemoteStatus,
  userExplicitlyAllowsOnsite,
  isDirectAtsJob,
  isVerifiedWebSourceJob,
  getSourceTrustLabel,
  hasVerifiedWebRemoteLocationLabel,
  isVerifiedJuniorBackupFreshnessEligible,
  isIndiaBasedUser,
  isIndiaEligibleJob,
  getIndiaEligibility,
  getLocationFit,
  isFreshActiveJob,
  isPreviewActiveJob,
  getFreshnessBucket,
  getFreshnessInfo,
  isApplyTodayFreshnessEligible,
  isCacheFreshnessEligible,
  isPreviewFreshnessEligible,
  isPreviewGoodBackupFreshnessEligible,
  isPreviewExploreOlderFreshnessEligible,
  isRecentStrongRemoteFreshnessEligible,
  isRecentlyVerifiedForRecentStrongRemote,
  isDeliveryFreshnessEligible,
  normalizeExperienceLevel,
  getUserExperienceLevel,
  extractRequiredYears,
  classifyExperienceLevel,
  getExperienceFit,
  getTrustBadges,
  getEarlyCareerFit,
  isExperienceEligibleForUser,
  getStackMatchWeight,
  getMatchedStackTerms,
  getProfileRejectionReason,
  scorePreviewOpportunity,
  getApplyWindow,
  getDecisionRoleMatch,
  getDecisionLocationPriority,
  hasDecisionQueueEarlyCareerProof,
  isProfessionalOpenLevelStrongMatch,
  compareDecisionQueueItems,
  takeDecisionQueueItems,
  buildUserDecisionQueue,
  classifyJob,
  classifyLevel,
  classifyRemoteScope,
  extractJobSkills,
  isRoleEligibleForUser,
  enrichJobForCache,
  isStrictIndiaCacheJob,
  safeText,
  matchesForPreview,
};
