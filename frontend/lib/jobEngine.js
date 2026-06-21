const CONFIG = {
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  SUPABASE_URL: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  FINDWORK_API_KEY: process.env.FINDWORK_API_KEY,

  MAX_JOBS_PER_USER: 12,
  FETCH_TIMEOUT: 12000,
  CRON_SCHEDULE: "0 9 * * *",
  MAX_JOB_AGE_DAYS: 14,
  MIN_SCORE: 10,
  SOURCE_COUNT: 12,
  SENT_JOB_TTL_DAYS: 2,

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

function getStackTerms(user) {
  const explicitKeywords = normalizeList(user.keywords);
  const explicitTerms = uniqueTerms(explicitKeywords.flatMap(expandTerm));
  const genericTerms = new Set(CONFIG.GENERIC_PROFILE_TERMS.map(normalizeTerm));
  const hasSpecificKeyword = explicitKeywords.some((keyword) => {
    const normalized = normalizeTerm(keyword);
    return normalized && !genericTerms.has(normalized);
  });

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

function getJobText(job) {
  return normalizeTerm(`${job.title || ""} ${job.company || ""} ${job.description || ""}`);
}

function includesTerm(text, term) {
  const normalized = normalizeTerm(term);
  if (!normalized) return false;

  if (normalized.length <= 2) {
    return new RegExp(`\\b${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text);
  }

  return text.includes(normalized);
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

function isIndiaEligibleJob(job) {
  const jobLocationText = normalizeTerm(`${job.location || ""} ${job.description || ""}`);

  if (
    CONFIG.LOCATION_RULES.INDIA_EXCLUDE_PATTERNS.some((term) =>
      includesTerm(jobLocationText, term),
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

  if (indiaOfficePattern.some((term) => includesTerm(jobLocationText, term))) {
    return true;
  }

  return (
    CONFIG.LOCATION_RULES.INDIA_FRIENDLY_PATTERNS.some((term) =>
      includesTerm(jobLocationText, term),
    ) || CONFIG.REMOTE_KEYWORDS.some((term) => includesTerm(jobLocationText, term))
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

function scoreJobForUser(job, user) {
  let score = 0;
  const text = getJobText(job);
  const title = normalizeTerm(job.title);
  const location = normalizeTerm(job.location);
  const stackTerms = getStackTerms(user);
  const userLocations = normalizeList(user.location).map(normalizeTerm);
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

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function matchesForPreview(job, user) {
  const text = getJobText(job);

  if (CONFIG.BLOCKLIST.some((blocked) => includesTerm(text, blocked))) {
    return false;
  }

  const stackTerms = getStackTerms(user);
  return stackTerms.some((term) => includesTerm(text, term));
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
  scoreJobForUser,
  getMatchDetails,
  formatMatchDetails,
  extractSalary,
  escapeHtml,
  isLocationEligibleForUser,
  isIndiaBasedUser,
  isIndiaEligibleJob,
  safeText,
  matchesForPreview,
};
