"use strict";

// Tech skills a resume can mention, with spellings people actually use.
// kind decides how much a skill says about someone's main stack:
//   lang / framework / cloud / db  -> can be a core skill
//   tool / practice                -> supporting skill
// family hints help guess the role when titles are vague.
const SKILLS = [
  // Languages
  ["JavaScript", ["javascript", "js", "es6", "ecmascript"], "lang", ["frontend", "fullstack", "backend"]],
  ["TypeScript", ["typescript", "ts"], "lang", ["frontend", "fullstack", "backend"]],
  ["Python", ["python", "python3"], "lang", ["backend", "data_eng", "data_science"]],
  ["Java", ["java", "java 8", "java 11", "java 17", "core java", "j2ee"], "lang", ["backend"]],
  ["Go", ["golang", "go lang", "go"], "lang", ["backend", "devops"]],
  ["C#", ["c#", "csharp", "c sharp"], "lang", ["backend"]],
  ["C++", ["c++", "cpp"], "lang", ["backend", "embedded_hw"]],
  ["C", ["c programming", "c language", "embedded c"], "lang", ["embedded_hw"]],
  ["Ruby", ["ruby"], "lang", ["backend"]],
  ["PHP", ["php"], "lang", ["backend"]],
  ["Kotlin", ["kotlin"], "lang", ["mobile", "backend"]],
  ["Swift", ["swift", "swiftui"], "lang", ["mobile"]],
  ["Dart", ["dart"], "lang", ["mobile"]],
  ["Rust", ["rust"], "lang", ["backend"]],
  ["Scala", ["scala"], "lang", ["data_eng", "backend"]],
  ["SQL", ["sql", "pl/sql", "plsql", "t-sql"], "lang", ["backend", "data_eng"]],
  ["Bash", ["bash", "shell scripting", "shell script"], "tool", ["devops"]],
  ["R", ["r programming", "r language"], "lang", ["data_science"]],
  ["HTML", ["html", "html5"], "tool", ["frontend"]],
  ["CSS", ["css", "css3", "scss", "sass", "less"], "tool", ["frontend"]],

  // Backend frameworks and runtimes
  ["Node.js", ["node.js", "nodejs", "node js", "node"], "framework", ["backend", "fullstack"]],
  ["Express.js", ["express.js", "expressjs", "express"], "framework", ["backend"]],
  ["NestJS", ["nestjs", "nest.js", "nest js"], "framework", ["backend"]],
  ["Fastify", ["fastify"], "framework", ["backend"]],
  ["Django", ["django", "drf", "django rest framework"], "framework", ["backend"]],
  ["Flask", ["flask"], "framework", ["backend"]],
  ["FastAPI", ["fastapi"], "framework", ["backend"]],
  ["Spring Boot", ["spring boot", "springboot", "spring", "spring mvc"], "framework", ["backend"]],
  ["Hibernate", ["hibernate", "jpa"], "tool", ["backend"]],
  [".NET", [".net", "dotnet", "asp.net", ".net core", "asp.net core"], "framework", ["backend"]],
  ["Ruby on Rails", ["ruby on rails", "rails"], "framework", ["backend"]],
  ["Laravel", ["laravel"], "framework", ["backend"]],
  ["GraphQL", ["graphql", "apollo"], "tool", ["backend", "fullstack"]],
  ["gRPC", ["grpc"], "tool", ["backend"]],
  ["REST APIs", ["rest", "rest api", "rest apis", "restful", "restful apis"], "practice", ["backend"]],
  ["Microservices", ["microservices", "microservice", "micro services"], "practice", ["backend"]],
  ["Event-driven", ["event-driven", "event driven", "event-driven architecture", "pub/sub", "pubsub"], "practice", ["backend"]],
  ["Kafka", ["kafka", "apache kafka"], "tool", ["backend", "data_eng"]],
  ["RabbitMQ", ["rabbitmq"], "tool", ["backend"]],

  // Frontend and mobile
  ["React", ["react", "react.js", "reactjs"], "framework", ["frontend", "fullstack"]],
  ["Next.js", ["next.js", "nextjs", "next js"], "framework", ["frontend", "fullstack"]],
  ["Angular", ["angular", "angularjs"], "framework", ["frontend"]],
  ["Vue.js", ["vue", "vue.js", "vuejs", "nuxt"], "framework", ["frontend"]],
  ["Svelte", ["svelte", "sveltekit"], "framework", ["frontend"]],
  ["Redux", ["redux", "redux toolkit"], "tool", ["frontend"]],
  ["Tailwind CSS", ["tailwind", "tailwindcss", "tailwind css"], "tool", ["frontend"]],
  ["React Native", ["react native", "react-native"], "framework", ["mobile"]],
  ["Flutter", ["flutter"], "framework", ["mobile"]],
  ["Android", ["android", "android sdk", "jetpack compose"], "framework", ["mobile"]],
  ["iOS", ["ios", "uikit"], "framework", ["mobile"]],

  // Cloud and DevOps
  ["AWS", ["aws", "amazon web services"], "cloud", ["backend", "devops"]],
  ["AWS Lambda", ["lambda", "aws lambda"], "tool", ["backend"]],
  ["SQS/SNS", ["sqs", "sns"], "tool", ["backend"]],
  ["S3", ["s3"], "tool", ["backend"]],
  ["API Gateway", ["api gateway"], "tool", ["backend"]],
  ["GCP", ["gcp", "google cloud", "google cloud platform"], "cloud", ["backend", "devops"]],
  ["Azure", ["azure", "microsoft azure"], "cloud", ["backend", "devops"]],
  ["Docker", ["docker", "containers"], "tool", ["devops", "backend"]],
  ["Kubernetes", ["kubernetes", "k8s", "eks", "gke", "aks"], "tool", ["devops"]],
  ["Terraform", ["terraform"], "tool", ["devops"]],
  ["CloudFormation", ["cloudformation"], "tool", ["devops"]],
  ["CI/CD", ["ci/cd", "ci cd", "cicd", "continuous integration"], "practice", ["devops"]],
  ["GitHub Actions", ["github actions"], "tool", ["devops"]],
  ["Jenkins", ["jenkins"], "tool", ["devops"]],
  ["Linux", ["linux", "unix"], "tool", ["devops"]],
  ["Nginx", ["nginx"], "tool", ["devops"]],
  ["Prometheus", ["prometheus", "grafana"], "tool", ["devops"]],

  // Databases
  ["PostgreSQL", ["postgresql", "postgres"], "db", ["backend"]],
  ["MySQL", ["mysql", "mariadb"], "db", ["backend"]],
  ["MongoDB", ["mongodb", "mongo", "mongoose"], "db", ["backend"]],
  ["Redis", ["redis"], "db", ["backend"]],
  ["DynamoDB", ["dynamodb"], "db", ["backend"]],
  ["Elasticsearch", ["elasticsearch", "opensearch", "elk"], "db", ["backend"]],
  ["Cassandra", ["cassandra"], "db", ["backend"]],
  ["Oracle DB", ["oracle database", "oracle db"], "db", ["backend"]],
  ["SQL Server", ["sql server", "mssql"], "db", ["backend"]],
  ["Supabase", ["supabase"], "db", ["backend", "fullstack"]],
  ["Firebase", ["firebase", "firestore"], "db", ["mobile", "fullstack"]],
  ["Snowflake", ["snowflake"], "db", ["data_eng"]],

  // Data and AI
  ["Spark", ["spark", "pyspark", "apache spark"], "framework", ["data_eng"]],
  ["Airflow", ["airflow"], "tool", ["data_eng"]],
  ["dbt", ["dbt"], "tool", ["data_eng"]],
  ["Pandas", ["pandas", "numpy"], "tool", ["data_science", "data_eng"]],
  ["Machine Learning", ["machine learning", "ml"], "practice", ["data_science"]],
  ["Deep Learning", ["deep learning", "neural networks"], "practice", ["data_science"]],
  ["PyTorch", ["pytorch"], "framework", ["data_science"]],
  ["TensorFlow", ["tensorflow", "keras"], "framework", ["data_science"]],
  ["scikit-learn", ["scikit-learn", "sklearn"], "tool", ["data_science"]],
  ["LLMs", ["llm", "llms", "large language models", "genai", "gen ai", "generative ai", "openai", "langchain", "rag"], "practice", ["data_science", "backend"]],
  ["NLP", ["nlp", "natural language processing"], "practice", ["data_science"]],
  ["Computer Vision", ["computer vision", "opencv"], "practice", ["data_science"]],
  ["Power BI", ["power bi", "tableau"], "tool", ["data_eng"]],

  // Testing and quality
  ["Jest", ["jest"], "tool", ["frontend", "backend"]],
  ["Selenium", ["selenium"], "tool", ["qa"]],
  ["Cypress", ["cypress"], "tool", ["qa", "frontend"]],
  ["Playwright", ["playwright"], "tool", ["qa"]],
  ["JUnit", ["junit", "testng", "mockito"], "tool", ["backend", "qa"]],
  ["PyTest", ["pytest"], "tool", ["backend", "qa"]],
  ["Postman", ["postman"], "tool", ["backend", "qa"]],

  // Practices and misc
  ["Git", ["git", "github", "gitlab", "bitbucket"], "tool", []],
  ["System Design", ["system design", "distributed systems", "scalability"], "practice", ["backend"]],
  ["Auth (OAuth/JWT)", ["oauth", "jwt", "authentication", "authorization", "sso"], "practice", ["backend"]],
  ["WebSockets", ["websocket", "websockets", "socket.io"], "tool", ["backend", "fullstack"]],
  ["OpenAPI", ["openapi", "swagger"], "tool", ["backend"]],
  ["Agile", ["agile", "scrum", "jira"], "practice", []],
  ["Security", ["application security", "owasp", "penetration testing", "siem"], "practice", ["security"]],
];

const SKILL_LIST = SKILLS.map(([name, aliases, kind, families]) => ({ name, aliases, kind, families }));

// Aliases that are ordinary English words or substrings of others; they only
// count inside a skills section or next to other tech words.
const AMBIGUOUS_ALIASES = new Set(["go", "node", "express", "spring", "rest", "ml", "r programming", "containers", "ts", "js", "c programming", "ios", "rails", "less", "rag", "lambda", "s3", "sns", "sqs", "elk", "dbt", "apollo", "jira", "git", "agile", "scrum"]);

// How the agent profile spells skills (matches agent/lib/classify.js aliases).
const PROFILE_SKILL_NAMES = {
  "Node.js": "node.js",
  "Express.js": "express.js",
  "Next.js": "next.js",
  "REST APIs": "rest api",
  "Event-driven": "event-driven",
  PostgreSQL: "postgresql",
  "AWS Lambda": "lambda",
  "SQS/SNS": "sqs",
  LLMs: "llm",
};

function profileSkillName(name) {
  return PROFILE_SKILL_NAMES[name] || name.toLowerCase();
}

module.exports = { AMBIGUOUS_ALIASES, SKILL_LIST, profileSkillName };
