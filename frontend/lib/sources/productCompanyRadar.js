const {
  CONFIG,
  includesTerm,
  normalizeTerm,
  safeText,
} = require("../jobEngine");
const { parseStringPromise } = require("xml2js");

const RADAR_FETCH_TIMEOUT = Number(process.env.RADAR_FETCH_TIMEOUT || CONFIG.FETCH_TIMEOUT);

const RAW_PRODUCT_COMPANY_WATCHLIST = [
  { name: "GitLab", priority: 1, atsType: "greenhouse", atsSlug: "gitlab", careersUrl: "https://about.gitlab.com/jobs/all-jobs/", remoteIndiaConfidence: "high" },
  { name: "Canonical", priority: 1, atsType: "greenhouse", atsSlug: "canonical", careersUrl: "https://canonical.com/careers/all", remoteIndiaConfidence: "high" },
  { name: "Automattic", priority: 1, atsType: "greenhouse", atsSlug: "automattic", careersUrl: "https://automattic.com/work-with-us/", remoteIndiaConfidence: "high" },
  { name: "Atlassian", priority: 1, atsType: "greenhouse", atsSlug: "atlassian", careersUrl: "https://www.atlassian.com/company/careers/all-jobs", remoteIndiaConfidence: "high" },
  { name: "BrowserStack", priority: 1, atsType: "workday", atsSlug: "https://browserstack.wd3.myworkdayjobs.com/External", careersUrl: "https://www.browserstack.com/careers", remoteIndiaConfidence: "high" },
  { name: "Freshworks", priority: 1, atsType: "greenhouse", atsSlug: "freshworks", careersUrl: "https://www.freshworks.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "Postman", priority: 1, atsType: "greenhouse", atsSlug: "postman", careersUrl: "https://www.postman.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "HackerRank", priority: 1, atsType: "greenhouse", atsSlug: "hackerrank", careersUrl: "https://www.hackerrank.com/careers", remoteIndiaConfidence: "high" },
  { name: "Mindtickle", priority: 1, atsType: "lever", atsSlug: "mindtickle", careersUrl: "https://www.mindtickle.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Zuddl", priority: 1, atsType: "greenhouse", atsSlug: "zuddl", careersUrl: "https://www.zuddl.com/careers", remoteIndiaConfidence: "high" },
  { name: "MongoDB", priority: 1, atsType: "greenhouse", atsSlug: "mongodb", careersUrl: "https://www.mongodb.com/careers/jobs", remoteIndiaConfidence: "medium" },
  { name: "Elastic", priority: 1, atsType: "greenhouse", atsSlug: "elastic", careersUrl: "https://www.elastic.co/careers", remoteIndiaConfidence: "medium" },
  { name: "Cloudflare", priority: 1, atsType: "greenhouse", atsSlug: "cloudflare", careersUrl: "https://www.cloudflare.com/careers/jobs/", remoteIndiaConfidence: "medium" },
  { name: "HashiCorp", priority: 1, atsType: "greenhouse", atsSlug: "hashicorp", careersUrl: "https://www.hashicorp.com/careers/open-positions", remoteIndiaConfidence: "medium" },
  { name: "Zapier", priority: 1, atsType: "greenhouse", atsSlug: "zapier", careersUrl: "https://zapier.com/jobs", remoteIndiaConfidence: "medium" },
  { name: "Couchbase", priority: 1, atsType: "greenhouse", atsSlug: "couchbase", careersUrl: "https://www.couchbase.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Datadog", priority: 1, atsType: "greenhouse", atsSlug: "datadog", careersUrl: "https://careers.datadoghq.com/", remoteIndiaConfidence: "medium" },
  { name: "Okta", priority: 1, atsType: "greenhouse", atsSlug: "okta", careersUrl: "https://www.okta.com/company/careers/", remoteIndiaConfidence: "medium" },
  { name: "Confluent", priority: 1, atsType: "greenhouse", atsSlug: "confluent", careersUrl: "https://www.confluent.io/careers/", remoteIndiaConfidence: "medium" },
  { name: "ServiceNow", priority: 1, atsType: "greenhouse", atsSlug: "servicenow", careersUrl: "https://careers.servicenow.com/", remoteIndiaConfidence: "medium" },
  { name: "Akamai", priority: 2, atsType: "greenhouse", atsSlug: "akamai", careersUrl: "https://www.akamai.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Avalara", priority: 2, atsType: "greenhouse", atsSlug: "avalara", careersUrl: "https://www.avalara.com/us/en/about/careers.html", remoteIndiaConfidence: "medium" },
  { name: "Rubrik", priority: 2, atsType: "greenhouse", atsSlug: "rubrik", careersUrl: "https://www.rubrik.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "CrowdStrike", priority: 2, atsType: "workday", atsSlug: "crowdstrike.wd5.myworkdayjobs.com|crowdstrike|crowdstrikecareers", careersUrl: "https://crowdstrike.wd5.myworkdayjobs.com/crowdstrikecareers", remoteIndiaConfidence: "medium" },
  { name: "Salesforce", priority: 2, atsType: "greenhouse", atsSlug: "salesforce", careersUrl: "https://careers.salesforce.com/", remoteIndiaConfidence: "medium" },
  { name: "Nutanix", priority: 2, atsType: "greenhouse", atsSlug: "nutanix", careersUrl: "https://www.nutanix.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "Zoom", priority: 2, atsType: "greenhouse", atsSlug: "zoom", careersUrl: "https://careers.zoom.us/", remoteIndiaConfidence: "medium" },
  { name: "Shopify", priority: 2, atsType: "greenhouse", atsSlug: "shopify", careersUrl: "https://www.shopify.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Dropbox", priority: 2, atsType: "greenhouse", atsSlug: "dropbox", careersUrl: "https://jobs.dropbox.com/", remoteIndiaConfidence: "medium" },
  { name: "HubSpot", priority: 2, atsType: "greenhouse", atsSlug: "hubspot", careersUrl: "https://www.hubspot.com/careers/jobs", remoteIndiaConfidence: "medium" },
  { name: "Twilio", priority: 2, atsType: "greenhouse", atsSlug: "twilio", careersUrl: "https://www.twilio.com/en-us/company/jobs", remoteIndiaConfidence: "medium" },
  { name: "Rapid7", priority: 2, atsType: "greenhouse", atsSlug: "rapid7", careersUrl: "https://www.rapid7.com/careers/jobs/", remoteIndiaConfidence: "medium" },
  { name: "SentinelOne", priority: 2, atsType: "greenhouse", atsSlug: "sentinelone", careersUrl: "https://www.sentinelone.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Zscaler", priority: 2, atsType: "greenhouse", atsSlug: "zscaler", careersUrl: "https://www.zscaler.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Palo Alto Networks", priority: 2, atsType: "greenhouse", atsSlug: "paloaltonetworks", careersUrl: "https://jobs.paloaltonetworks.com/", remoteIndiaConfidence: "medium" },
  { name: "Sophos", priority: 2, atsType: "lever", atsSlug: "sophos", careersUrl: "https://careers.sophos.com/", remoteIndiaConfidence: "medium" },
  { name: "Snowflake", priority: 2, atsType: "greenhouse", atsSlug: "snowflake", careersUrl: "https://careers.snowflake.com/", remoteIndiaConfidence: "medium" },
  { name: "Indeed", priority: 2, atsType: "greenhouse", atsSlug: "indeed", careersUrl: "https://www.indeed.com/cmp/Indeed/jobs", remoteIndiaConfidence: "medium" },
  { name: "Five9", priority: 2, atsType: "greenhouse", atsSlug: "five9", careersUrl: "https://www.five9.com/about/careers", remoteIndiaConfidence: "medium" },
  { name: "Egnyte", priority: 2, atsType: "greenhouse", atsSlug: "egnyte", careersUrl: "https://www.egnyte.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Airbnb", priority: 3, atsType: "greenhouse", atsSlug: "airbnb", careersUrl: "https://careers.airbnb.com/", remoteIndiaConfidence: "low" },
  { name: "Stripe", priority: 3, atsType: "greenhouse", atsSlug: "stripe", careersUrl: "https://stripe.com/jobs", remoteIndiaConfidence: "low" },
  { name: "Notion", priority: 3, atsType: "ashby", atsSlug: "notion", careersUrl: "https://www.notion.com/careers", remoteIndiaConfidence: "low" },
  { name: "Miro", priority: 3, atsType: "greenhouse", atsSlug: "miro", careersUrl: "https://miro.com/careers/", remoteIndiaConfidence: "low" },
  { name: "Slack", priority: 3, atsType: "greenhouse", atsSlug: "slack", careersUrl: "https://slack.com/careers", remoteIndiaConfidence: "low" },
  { name: "Swiggy", priority: 3, atsType: "greenhouse", atsSlug: "swiggy", careersUrl: "https://careers.swiggy.com/", remoteIndiaConfidence: "medium" },
  { name: "Sense", priority: 3, atsType: "greenhouse", atsSlug: "sense", careersUrl: "https://www.sensehq.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Velocity", priority: 3, atsType: "greenhouse", atsSlug: "velocity", careersUrl: "https://velocity.in/careers", remoteIndiaConfidence: "medium" },
  { name: "Weave", priority: 3, atsType: "greenhouse", atsSlug: "weave", careersUrl: "https://www.getweave.com/careers/", remoteIndiaConfidence: "low" },
  { name: "Cimpress", priority: 3, atsType: "greenhouse", atsSlug: "cimpress", careersUrl: "https://careers.cimpress.com/", remoteIndiaConfidence: "low" },
  { name: "Hasura", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://hasura.io/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Atlan", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://atlan.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Chargebee", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.chargebee.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "CleverTap", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://clevertap.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Whatfix", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://whatfix.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Yellow.ai", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://yellow.ai/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Observe.AI", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.observe.ai/careers", remoteIndiaConfidence: "unverified" },
  { name: "Attentive.ai", priority: 3, atsType: "keka", atsSlug: "attentiveos.keka.com", careersUrl: "https://www.attentive.ai/careers", remoteIndiaConfidence: "unverified" },
  { name: "Razorpay", priority: 3, atsType: "greenhouse", atsSlug: "razorpaysoftwareprivatelimited", careersUrl: "https://razorpay.com/jobs/", remoteIndiaConfidence: "medium" },
  { name: "Druva", priority: 3, atsType: "greenhouse", atsSlug: "druva", careersUrl: "https://www.druva.com/about/careers", remoteIndiaConfidence: "unverified" },
  { name: "Scrut Automation", priority: 3, atsType: "keka", atsSlug: "scrut.keka.com|a971b7d4-5e38-406c-a779-c86a5727a4f9|default", careersUrl: "https://www.scrut.io/careers", remoteIndiaConfidence: "medium" },
  { name: "Signzy", priority: 3, atsType: "keka", atsSlug: "signzy.keka.com|54e30b3d-e138-4862-8055-8b2ce8c31009|default", careersUrl: "https://www.signzy.com/careers/", remoteIndiaConfidence: "high" },
  { name: "Loop Health", priority: 3, atsType: "keka", atsSlug: "loop.keka.com|3c648902-7075-4758-8ad3-c077e36641f4|default", careersUrl: "https://www.loophealth.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Open Financial Technologies", priority: 3, atsType: "keka", atsSlug: "openfinancial.keka.com|161570d3-d2be-4e8c-b233-d006f70cd371|default", careersUrl: "https://open.money/careers", remoteIndiaConfidence: "medium" },
  { name: "Glance", priority: 3, atsType: "greenhouse", atsSlug: "glance", careersUrl: "https://glance.com/careers", remoteIndiaConfidence: "high" },
  { name: "WebEngage", priority: 3, atsType: "keka", atsSlug: "webklipper.keka.com|db770a22-93d1-46f6-af73-c35e960ea796|default", careersUrl: "https://webengage.com/careers/", remoteIndiaConfidence: "high" },
  { name: "GoKwik", priority: 3, atsType: "keka", atsSlug: "gokwik.keka.com|19d678f6-8b79-4532-a5f0-d57b593a822e|default", careersUrl: "https://www.gokwik.co/careers", remoteIndiaConfidence: "high" },
  { name: "Teachmint", priority: 3, atsType: "keka", atsSlug: "teachmint.keka.com|a2d014c9-834b-4fa1-a3e5-d2a66769d64d|default", careersUrl: "https://www.teachmint.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Nanonets", priority: 3, atsType: "greenhouse", atsSlug: "nanonets", careersUrl: "https://nanonets.com/careers", remoteIndiaConfidence: "medium" },
  { name: "CloudSEK", priority: 3, atsType: "greenhouse", atsSlug: "cloudsek", careersUrl: "https://www.cloudsek.com/careers", remoteIndiaConfidence: "high" },
  { name: "Jupiter", priority: 3, atsType: "keka", atsSlug: "jupiter.keka.com|b5279857-cf81-4dde-a215-fc48957ee2b5|default", careersUrl: "https://jupiter.money/careers/", remoteIndiaConfidence: "medium" },
  { name: "Supabase", priority: 3, atsType: "ashby", atsSlug: "supabase", careersUrl: "https://supabase.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Vercel", priority: 3, atsType: "greenhouse", atsSlug: "vercel", careersUrl: "https://vercel.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Netlify", priority: 3, atsType: "greenhouse", atsSlug: "netlify", careersUrl: "https://www.netlify.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Render", priority: 3, atsType: "ashby", atsSlug: "render", careersUrl: "https://render.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Temporal", priority: 3, atsType: "greenhouse", atsSlug: "temporaltechnologies", careersUrl: "https://temporal.io/careers", remoteIndiaConfidence: "unverified" },
  { name: "Grafana Labs", priority: 3, atsType: "greenhouse", atsSlug: "grafanalabs", careersUrl: "https://grafana.com/about/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Sentry", priority: 3, atsType: "ashby", atsSlug: "sentry", careersUrl: "https://sentry.io/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Docker", priority: 3, atsType: "ashby", atsSlug: "docker", careersUrl: "https://www.docker.com/career-openings/", remoteIndiaConfidence: "unverified" },
  { name: "1Password", priority: 3, atsType: "ashby", atsSlug: "1password", careersUrl: "https://1password.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Oyster", priority: 3, atsType: "ashby", atsSlug: "oyster", careersUrl: "https://www.oysterhr.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Recharge", priority: 3, atsType: "ashby", atsSlug: "recharge", careersUrl: "https://getrecharge.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Modern Treasury", priority: 3, atsType: "ashby", atsSlug: "moderntreasury", careersUrl: "https://www.moderntreasury.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Mercury", priority: 3, atsType: "greenhouse", atsSlug: "mercury", careersUrl: "https://mercury.com/jobs", remoteIndiaConfidence: "unverified" },
  { name: "Ramp", priority: 3, atsType: "ashby", atsSlug: "ramp", careersUrl: "https://ramp.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Paytm", priority: 3, atsType: "lever", atsSlug: "paytm", careersUrl: "https://paytm.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Groww", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://groww.in/careers", remoteIndiaConfidence: "unverified" },
  { name: "Smallcase", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.smallcase.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Zerodha", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://zerodha.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "PhonePe", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.phonepe.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Meesho", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.meesho.io/jobs", remoteIndiaConfidence: "unverified" },
  { name: "Zomato", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.zomato.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Zoho", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.zoho.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Hevo Data", priority: 3, atsType: "lever", atsSlug: "hevodata", careersUrl: "https://hevodata.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Almabase", priority: 3, atsType: "ashby", atsSlug: "Almabase", careersUrl: "https://www.almabase.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "SigNoz", priority: 3, atsType: "ashby", atsSlug: "SigNoz", careersUrl: "https://signoz.io/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Sourcegraph", priority: 3, atsType: "greenhouse", atsSlug: "sourcegraph91", careersUrl: "https://sourcegraph.com/jobs", remoteIndiaConfidence: "unverified" },
  { name: "Twingate", priority: 3, atsType: "lever", atsSlug: "twingate", careersUrl: "https://www.twingate.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Pinecone", priority: 3, atsType: "ashby", atsSlug: "pinecone", careersUrl: "https://www.pinecone.io/careers/", remoteIndiaConfidence: "unverified" },
  { name: "ClickHouse", priority: 3, atsType: "greenhouse", atsSlug: "clickhouse", careersUrl: "https://clickhouse.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "Point72", priority: 3, atsType: "greenhouse", atsSlug: "point72", careersUrl: "https://careers.point72.com/", remoteIndiaConfidence: "medium" },
  { name: "Baseten", priority: 3, atsType: "ashby", atsSlug: "baseten", careersUrl: "https://www.baseten.co/careers", remoteIndiaConfidence: "unverified" },
  { name: "LangChain", priority: 3, atsType: "ashby", atsSlug: "langchain", careersUrl: "https://www.langchain.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Sarvam AI", priority: 3, atsType: "ashby", atsSlug: "sarvam", careersUrl: "https://www.sarvam.ai/careers", remoteIndiaConfidence: "unverified" },
  { name: "Yugabyte", priority: 3, atsType: "greenhouse", atsSlug: "yugabyte", careersUrl: "https://www.yugabyte.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Regrello", priority: 3, atsType: "lever", atsSlug: "regrello", careersUrl: "https://www.regrello.com/careers", remoteIndiaConfidence: "unverified" },
  { name: "Apna", priority: 3, atsType: "workable", atsSlug: "apna", careersUrl: "https://apna.co/careers", remoteIndiaConfidence: "unverified" },
  { name: "Uniphore", priority: 3, atsType: "workday", atsSlug: "uniphore.wd503.myworkdayjobs.com|uniphore|Uniphore", careersUrl: "https://uniphore.wd503.myworkdayjobs.com/Uniphore", remoteIndiaConfidence: "unverified" },
  { name: "Locus", priority: 3, atsType: "freshteam", atsSlug: "locus", careersUrl: "https://locus.freshteam.com/jobs", remoteIndiaConfidence: "medium" },
  { name: "Ninjacart", priority: 3, atsType: "freshteam", atsSlug: "ninjacart", careersUrl: "https://ninjacart.freshteam.com/jobs", remoteIndiaConfidence: "medium" },
];

const COMPANY_REGISTRY_DECISIONS = {
  Okta: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Zscaler: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Five9: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Stripe: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  MongoDB: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  GitLab: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Postman: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Rubrik: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Twilio: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Elastic: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Airbnb: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Datadog: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  HackerRank: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Cloudflare: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Mindtickle: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Sophos: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Razorpay: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Druva: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Supabase: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Vercel: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Netlify: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Render: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Temporal: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Grafana Labs": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Sentry: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Docker: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "1Password": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Oyster: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Recharge: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Modern Treasury": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Mercury: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Ramp: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Paytm: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  BrowserStack: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  CrowdStrike: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Notion: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Hevo Data": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Almabase: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  SigNoz: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Sourcegraph: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Sarvam AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Yugabyte: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Regrello: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Apna: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Uniphore: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Locus: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Ninjacart: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Attentive.ai": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Scrut Automation": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Signzy: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Loop Health": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Open Financial Technologies": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Glance: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  WebEngage: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  GoKwik: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Teachmint: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  CloudSEK: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Nanonets: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Jupiter: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  ClickHouse: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Point72: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Canonical: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Dropbox: { status: "remove_mvp", indiaHiring: "unverified", remotePolicy: "reject_for_mvp" },
  Weave: { status: "remove_mvp", indiaHiring: "unverified", remotePolicy: "reject_for_mvp" },
};

const STARTUP_RADAR_COMPANY_NAMES = new Set([
  "1Password",
  "Apna",
  "Attentive.ai",
  "Baseten",
  "BrowserStack",
  "ClickHouse",
  "CloudSEK",
  "Docker",
  "Glance",
  "GoKwik",
  "Grafana Labs",
  "Hevo Data",
  "Jupiter",
  "LangChain",
  "Loop Health",
  "Locus",
  "Nanonets",
  "Netlify",
  "Ninjacart",
  "Notion",
  "Oyster",
  "Pinecone",
  "Regrello",
  "Render",
  "Sarvam AI",
  "Sentry",
  "Signzy",
  "SigNoz",
  "Scrut Automation",
  "Open Financial Technologies",
  "Sourcegraph",
  "Supabase",
  "Teachmint",
  "Temporal",
  "Twingate",
  "Vercel",
  "WebEngage",
  "Yugabyte",
]);

const APPROVED_REGISTRY_STATUSES = new Set(["keep", "keep_watch"]);

function isStartupRadarCompany(companyOrName = "") {
  const name =
    typeof companyOrName === "string" ? companyOrName : companyOrName?.name || companyOrName?.company || "";
  return STARTUP_RADAR_COMPANY_NAMES.has(name);
}

function enrichRegistryCompany(company) {
  const decision = COMPANY_REGISTRY_DECISIONS[company.name] || {};

  return {
    ...company,
    registryStatus: decision.status || "candidate",
    indiaHiring: decision.indiaHiring || "unverified",
    remotePolicy: decision.remotePolicy || "india_only_until_verified",
  };
}

const PRODUCT_COMPANY_WATCHLIST = RAW_PRODUCT_COMPANY_WATCHLIST.map(enrichRegistryCompany);

function isApprovedRegistryCompany(company) {
  return APPROVED_REGISTRY_STATUSES.has(company.registryStatus);
}

const ENGINEERING_TERMS = [
  "software",
  "engineer",
  "engineering",
  "developer",
  "ai engineer",
  "ml engineer",
  "machine learning",
  "frontend",
  "front end",
  "backend",
  "back end",
  "full stack",
  "fullstack",
  "platform",
  "infrastructure",
  "devops",
  "sre",
  "site reliability",
  "data engineer",
  "security engineer",
  "application security",
  "cloud",
  "qa engineer",
  "sdet",
];

const SALES_MARKETING_TERMS = [
  "sales",
  "account executive",
  "account manager",
  "business development",
  "bdr",
  "sdr",
  "sales development",
  "revenue",
  "partnerships",
  "marketing",
  "growth",
  "product marketing",
  "content marketing",
  "seo",
  "performance marketing",
  "demand generation",
  "lifecycle",
  "brand",
  "community",
];

const RADAR_ROLE_TERMS = [...ENGINEERING_TERMS, ...SALES_MARKETING_TERMS];

const REJECT_TERMS = [
  "customer success",
  "recruiter",
  "talent acquisition",
  "finance",
  "legal",
  "hr",
  "human resources",
  "office manager",
  "executive assistant",
];

const LOCATION_REJECT_TERMS = [
  "us only",
  "usa only",
  "united states only",
  "remote us",
  "remote united states",
  "canada only",
  "remote canada",
  "uk only",
  "united kingdom only",
  "europe only",
  "remote europe",
  "australia only",
  "must be authorized to work in the us",
  "requires us work authorization",
  "us citizen",
  "hybrid -",
];

const LOCATION_ALLOW_TERMS = [
  "india",
  "remote india",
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
  "worldwide",
  "anywhere",
  "global",
  "apac",
  "asia",
  "remote",
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RADAR_FETCH_TIMEOUT);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "NextOfferBot/4.0 ProductCompanyRadar",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response, sourceName) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${sourceName} HTTP ${response.status}: ${safeText(text, 160)}`);
  }
  return text ? JSON.parse(text) : null;
}

function hasAny(text, terms) {
  return terms.some((term) => includesTerm(text, term));
}

function isRadarCandidate(job) {
  const title = normalizeTerm(job.title || "");
  const text = normalizeTerm(
    `${job.title || ""} ${job.location || ""} ${job.description || ""}`,
  );

  if (!hasAny(title, RADAR_ROLE_TERMS) && !hasAny(text, RADAR_ROLE_TERMS)) {
    return false;
  }

  if (hasAny(title, REJECT_TERMS)) return false;
  if (hasAny(text, LOCATION_REJECT_TERMS)) return false;

  return hasAny(text, LOCATION_ALLOW_TERMS);
}

function normalizeGreenhouseJob(company, job) {
  const location =
    job.location?.name ||
    job.offices?.map((office) => office.name).filter(Boolean).join(", ") ||
    "Remote";

  return {
    id: `radar-greenhouse-${company.atsSlug}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(location),
    salary: "",
    url: job.absolute_url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.content, 1800),
    posted: job.updated_at ? job.updated_at.slice(0, 10) : "",
  };
}

function normalizeAshbyJob(company, job) {
  const compensation = job.compensation;
  const salary =
    compensation?.min && compensation?.max
      ? `${compensation.currency || "$"}${compensation.min} - ${compensation.max}`
      : "";
  const locations = [
    job.location,
    ...(Array.isArray(job.secondaryLocations) ? job.secondaryLocations : []),
  ].filter(Boolean);

  return {
    id: `radar-ashby-${company.atsSlug}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(locations.join(", ") || (job.isRemote ? "Remote" : "")),
    salary,
    url: job.jobUrl || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.descriptionPlain || job.description, 1800),
    posted: job.publishedAt ? job.publishedAt.slice(0, 10) : "",
  };
}

function normalizeLeverJob(company, posting) {
  const salary = posting.salaryRange
    ? `${posting.salaryRange.currency || "$"}${posting.salaryRange.min} - ${posting.salaryRange.max}`
    : "";

  return {
    id: `radar-lever-${company.atsSlug}-${posting.id}`,
    title: safeText(posting.text),
    company: company.name,
    location: safeText(posting.categories?.location || posting.workplaceType || "Remote"),
    salary,
    url: posting.hostedUrl || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(posting.description || posting.descriptionPlain || "", 1800),
    posted: posting.createdAt ? new Date(posting.createdAt).toISOString().slice(0, 10) : "",
  };
}

function normalizeWorkableJob(company, job) {
  return {
    id: `radar-workable-${company.atsSlug}-${job.shortcode}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.location?.city || job.location?.country || "Remote"),
    salary: "",
    url: `https://apply.workable.com/${company.atsSlug}/j/${job.shortcode}`,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.description || "", 1800),
    posted: job.published_on ? job.published_on.slice(0, 10) : "",
  };
}

function normalizeRecruiteeJob(company, job) {
  const locations = Array.isArray(job.locations)
    ? job.locations
        .map((location) => location.name || [location.city, location.country].filter(Boolean).join(", "))
        .filter(Boolean)
    : [];

  return {
    id: `radar-recruitee-${company.atsSlug}-${job.id || job.slug}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(locations.join(", ") || job.location || "Remote"),
    salary: "",
    url: job.careers_url || job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.description || job.description_text || job.requirements || "", 1800),
    posted: (job.published_at || job.created_at || job.updated_at || "").slice(0, 10),
  };
}

function normalizeSmartRecruitersJob(company, job) {
  const location = job.location
    ? [job.location.city, job.location.region, job.location.country].filter(Boolean).join(", ")
    : "";

  return {
    id: `radar-smartrecruiters-${company.atsSlug}-${job.id || job.uuid}`,
    title: safeText(job.name || job.title),
    company: company.name,
    location: safeText(location || "Remote"),
    salary: "",
    url: job.ref || job.applyUrl || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.jobAd?.sections?.jobDescription?.text || job.department?.label || "", 1800),
    posted: (job.releasedDate || job.createdOn || "").slice(0, 10),
  };
}

function firstXmlValue(value) {
  if (Array.isArray(value)) return firstXmlValue(value[0]);
  if (value && typeof value === "object") {
    if ("_" in value) return safeText(value._);
    if ("$text" in value) return safeText(value.$text);
  }
  return safeText(value);
}

function collectXmlText(value, output = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectXmlText(item, output);
    return output;
  }

  if (!value || typeof value !== "object") {
    const text = safeText(value);
    if (text) output.push(text);
    return output;
  }

  for (const entry of Object.values(value)) {
    collectXmlText(entry, output);
  }
  return output;
}

function parsePersonioSlug(atsSlug = "") {
  const raw = safeText(atsSlug).replace(/\/$/, "");
  if (!raw) return null;

  try {
    const url = raw.startsWith("http") ? new URL(raw) : new URL(`https://${raw}`);
    const host = url.host;
    if (!host.endsWith(".jobs.personio.de")) return null;
    return {
      host,
      xmlUrl: `https://${host}/xml`,
      careersUrl: `https://${host}`,
    };
  } catch (_) {
    const slug = raw.replace(/\.jobs\.personio\.de$/i, "");
    if (!slug) return null;
    return {
      host: `${slug}.jobs.personio.de`,
      xmlUrl: `https://${slug}.jobs.personio.de/xml`,
      careersUrl: `https://${slug}.jobs.personio.de`,
    };
  }
}

function normalizePersonioJob(company, job) {
  const board = parsePersonioSlug(company.atsSlug);
  const id = firstXmlValue(job.id) || firstXmlValue(job.recruitingCategory) || firstXmlValue(job.name);
  const office = firstXmlValue(job.office);
  const location = [
    office,
    firstXmlValue(job.subcompany),
    firstXmlValue(job.department),
  ].filter(Boolean).join(", ");
  const description = collectXmlText(job.jobDescriptions || job.description || job)
    .filter(Boolean)
    .join(" ");

  return {
    id: `radar-personio-${board?.host || company.name}-${id}`,
    title: firstXmlValue(job.name || job.title),
    company: company.name,
    location: safeText(location || "Remote"),
    salary: "",
    url: firstXmlValue(job.recruitingUrl || job.url) || board?.careersUrl || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(description, 2400),
    posted: firstXmlValue(job.createdAt || job.created_at || job.publishedAt || job.updatedAt).slice(0, 10),
  };
}

function decodeHtmlText(value = "") {
  return safeText(value)
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(value = "") {
  return decodeHtmlText(String(value).replace(/<[^>]*>/g, " "));
}

function parseKekaBoard(atsSlug = "") {
  const raw = safeText(atsSlug);
  if (!raw) return null;

  if (raw.includes("|")) {
    const [hostPart, identifier, portalName = "default"] = raw
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    const host = hostPart.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!host.endsWith(".keka.com") || !identifier) return null;
    return {
      host,
      identifier,
      portalName,
      careersUrl: `https://${host}/careers`,
      activeJobsUrl: `https://${host}/careers/api/embedjobs/${portalName}/active/${identifier}`,
    };
  }

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    const host = url.host;
    if (!host.endsWith(".keka.com")) return null;
    return {
      host,
      careersUrl: `https://${host}/careers`,
    };
  } catch (_) {
    return null;
  }
}

function formatKekaLocation(job = {}) {
  const locations = Array.isArray(job.jobLocations) ? job.jobLocations : [];
  const labels = locations
    .map((location) =>
      [
        safeText(location.city || location.name),
        safeText(location.state),
        safeText(location.countryName),
      ]
        .filter(Boolean)
        .join(", "),
    )
    .filter(Boolean);

  return labels.length ? labels.join(" / ") : "India";
}

function extractKekaCareerportalUrls(html = "", baseUrl = "") {
  const urls = new Set();
  const patterns = [
    /fetch\(["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
    /["']([^"']*\/ats\/documents\/[^"']*\/careerportal\/[^"']+\.html)["']/gi,
  ];

  for (const pattern of patterns) {
    for (const match of String(html).matchAll(pattern)) {
      try {
        urls.add(new URL(match[1], baseUrl).toString());
      } catch (_) {
        continue;
      }
    }
  }

  return [...urls].slice(0, 3);
}

function extractKekaApiBoardFromHtml(html = "", fallbackHost = "") {
  const scriptMatch = String(html).match(
    /https?:\/\/([^/\s"']+\.keka\.com)\/careers\/api\/embedjobs\/js\/([a-f0-9-]+)/i,
  );

  if (scriptMatch) {
    const host = scriptMatch[1];
    const identifier = scriptMatch[2];
    return {
      host,
      identifier,
      portalName: "default",
      careersUrl: `https://${host}/careers`,
      activeJobsUrl: `https://${host}/careers/api/embedjobs/default/active/${identifier}`,
    };
  }

  const identifierMatch = String(html).match(/identifier\s*:\s*['"]([^'"]+)['"]/i);
  const domainMatch = String(html).match(/domain\s*:\s*['"]https?:\/\/([^/'"]+\.keka\.com)\/careers\/?['"]/i);
  const portalMatch = String(html).match(/portalName\s*:\s*['"]([^'"]+)['"]/i);
  const host = domainMatch?.[1] || fallbackHost;
  const identifier = identifierMatch?.[1];
  const portalName = portalMatch?.[1] || "default";

  if (!host || !identifier) return null;

  return {
    host,
    identifier,
    portalName,
    careersUrl: `https://${host}/careers`,
    activeJobsUrl: `https://${host}/careers/api/embedjobs/${portalName}/active/${identifier}`,
  };
}

async function discoverKekaApiBoard(board, html = "") {
  const embedded = extractKekaApiBoardFromHtml(html, board.host);
  if (embedded) return embedded;

  for (const url of extractKekaCareerportalUrls(html, board.careersUrl)) {
    const res = await fetchWithTimeout(url);
    if (!res.ok) continue;
    const documentHtml = await res.text();
    const fromDocument = extractKekaApiBoardFromHtml(documentHtml, board.host);
    if (fromDocument) return fromDocument;
  }

  return null;
}

function parseKekaJobs(company, html = "") {
  const jobs = [];
  const seen = new Set();
  const cardPattern =
    /<div[^>]+class="[^"]*(?:w-dyn-item|jobs-listing-card|careers-page-jobs-listing-card)[^"]*"[\s\S]*?<\/div>\s*<\/div>/gi;
  const linkPattern = /https?:\/\/[^"'\s<>]+\.keka\.com\/careers\/jobdetails\/(\d+)/gi;
  const cards = [...String(html).matchAll(cardPattern)].map((match) => match[0]);
  const blocks = cards.length ? cards : [String(html)];

  for (const block of blocks) {
    for (const linkMatch of block.matchAll(linkPattern)) {
      const url = linkMatch[0];
      const id = linkMatch[1];
      if (seen.has(id)) continue;

      const titleMatch =
        block.match(/fs-list-field="job-title"[^>]*>([\s\S]*?)<\/[^>]+>/i) ||
        block.match(/class="[^"]*(?:job-title|title)[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i);
      const locationMatch =
        block.match(/fs-list-field="job-type"[^>]*>([\s\S]*?)<\/[^>]+>/i) ||
        block.match(/class="[^"]*(?:job-type|location|city)[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i);
      const title = stripHtml(titleMatch?.[1] || "");
      const location = stripHtml(locationMatch?.[1] || "");

      seen.add(id);
      jobs.push({
        id,
        title: title || `Keka Job ${id}`,
        location: location || "India",
        url,
        description: stripHtml(block).slice(0, 500),
      });
    }
  }

  return jobs;
}

function normalizeKekaApiJob(company, job) {
  const board = parseKekaBoard(company.atsSlug);
  const host = board?.host || company.name;
  const id = safeText(job.id || job.jobNumber || job.title);
  const title = safeText(job.title);
  const experience = safeText(job.experience);
  const skills = Array.isArray(job.skillNames) ? job.skillNames.join(", ") : "";
  const description = stripHtml(
    [
      job.description,
      job.excerpt,
      experience ? `Experience: ${experience}` : "",
      skills ? `Skills: ${skills}` : "",
      job.departmentName ? `Department: ${job.departmentName}` : "",
    ]
      .filter(Boolean)
      .join(" "),
  );

  return {
    id: `radar-keka-${host}-${id}`,
    title,
    company: company.name,
    location: formatKekaLocation(job),
    salary: safeText(job.salaryRange),
    url: board
      ? `https://${board.host}/careers/jobdetails/${id}`
      : company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(description, 1200),
    posted: safeText(job.publishedOn).slice(0, 10),
  };
}

function normalizeKekaJob(company, job) {
  const board = parseKekaBoard(company.atsSlug);
  const host = board?.host || company.name;

  return {
    id: `radar-keka-${host}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.location || "India"),
    salary: "",
    url: job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.description || "", 1800),
    posted: "",
  };
}

function parseFreshteamBoard(company) {
  const raw = safeText(company.atsSlug || company.careersUrl);
  if (!raw) return null;

  try {
    const url = new URL(
      raw.startsWith("http")
        ? raw
        : raw.endsWith(".freshteam.com")
          ? `https://${raw}/jobs`
          : `https://${raw}.freshteam.com/jobs`,
    );
    if (!url.host.endsWith(".freshteam.com")) return null;
    return {
      host: url.host,
      slug: url.host.replace(/\.freshteam\.com$/, ""),
      jobsUrl: `https://${url.host}/jobs`,
    };
  } catch (_) {
    return null;
  }
}

function parseFreshteamJobs(company, html = "", jobsUrl = "") {
  const jobs = [];
  const seen = new Set();
  const cardPattern =
    /<a\b[^>]*href=["']([^"']*\/jobs\/[^"']+)["'][^>]*class=["'][^"']*\bheading\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi;

  for (const match of String(html).matchAll(cardPattern)) {
    const block = match[0];
    const href = match[1];
    let url = href;
    try {
      url = new URL(href, jobsUrl).toString();
    } catch (_) {
      url = jobsUrl || company.careersUrl;
    }

    if (seen.has(url)) continue;
    seen.add(url);

    const title =
      stripHtml(block.match(/<div[^>]+class=["'][^"']*\bjob-title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || "") ||
      stripHtml(block.match(/data-portal-title=["']([^"']+)["']/i)?.[1] || "");
    const portalLocation = stripHtml(block.match(/data-portal-location=["']([^"']+)["']/i)?.[1] || "");
    const visibleLocation = stripHtml(
      block.match(/<div[^>]+class=["'][^"']*\blocation-info\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || "",
    );
    const description = stripHtml(
      block.match(/<div[^>]+class=["'][^"']*\bjob-desc\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || block,
    );
    const id = url.split("/jobs/")[1] || title || url;

    jobs.push({
      id,
      title,
      location: portalLocation || visibleLocation || "India",
      url,
      description,
    });
  }

  return jobs;
}

function normalizeFreshteamJob(company, job) {
  const board = parseFreshteamBoard(company);
  const slug = board?.slug || company.atsSlug || company.name;

  return {
    id: `radar-freshteam-${slug}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.location || "India"),
    salary: "",
    url: job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.description || "", 1200),
    posted: "",
  };
}

function parseWorkdayBoard(atsSlug = "") {
  const raw = safeText(atsSlug);
  if (!raw) return null;

  if (raw.includes("|")) {
    const [host, tenant, site] = raw.split("|").map((part) => part.trim()).filter(Boolean);
    if (host && tenant && site) {
      return {
        host: host.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        tenant,
        site,
      };
    }
  }

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    const host = url.host;
    const tenant = host.split(".")[0];
    const site = url.pathname.split("/").filter(Boolean)[0];
    if (!host || !tenant || !site) return null;
    return { host, tenant, site };
  } catch (_) {
    return null;
  }
}

function normalizeWorkdayJob(company, job) {
  const board = parseWorkdayBoard(company.atsSlug);
  const origin = board ? `https://${board.host}` : company.careersUrl;
  const externalPath = safeText(job.externalPath);
  const jobId = job.bulletFields?.[0] || externalPath || job.title;

  return {
    id: `radar-workday-${board?.tenant || company.name}-${jobId}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.locationsText || "Remote"),
    salary: "",
    url: externalPath ? `${origin}${externalPath}` : company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText([job.title, job.locationsText, job.postedOn].filter(Boolean).join(" - "), 1800),
    posted: safeText(job.postedOn),
  };
}

async function fetchCompanyJobs(company) {
  if (!company.atsSlug || company.atsType === "unknown" || company.atsType === "custom") {
    return [];
  }

  if (company.atsType === "greenhouse") {
    const url = `https://boards-api.greenhouse.io/v1/boards/${company.atsSlug}/jobs?content=true`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    return (data.jobs || []).map((job) => normalizeGreenhouseJob(company, job));
  }

  if (company.atsType === "ashby") {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${company.atsSlug}?includeCompensation=true`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    return (data.jobs || []).map((job) => normalizeAshbyJob(company, job));
  }

  if (company.atsType === "lever") {
    const url = `https://api.lever.co/v0/postings/${company.atsSlug}?mode=json`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    return (Array.isArray(data) ? data : []).map((job) => normalizeLeverJob(company, job));
  }

  if (company.atsType === "workable") {
    const url = `https://apply.workable.com/api/v3/accounts/${company.atsSlug}/jobs`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "",
        location: [],
        workplace: ["remote"],
        department: [],
      }),
    });
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    return (data.results || []).map((job) => normalizeWorkableJob(company, job));
  }

  if (company.atsType === "recruitee") {
    const url = `https://${company.atsSlug}.recruitee.com/api/offers/`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    const offers = Array.isArray(data) ? data : data.offers || data.jobs || [];
    return offers.map((job) => normalizeRecruiteeJob(company, job));
  }

  if (company.atsType === "smartrecruiters") {
    const url = `https://api.smartrecruiters.com/v1/companies/${company.atsSlug}/postings`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    const postings = Array.isArray(data) ? data : data.content || data.postings || [];
    return postings.map((job) => normalizeSmartRecruitersJob(company, job));
  }

  if (company.atsType === "personio") {
    const board = parsePersonioSlug(company.atsSlug);
    if (!board) return [];
    const res = await fetchWithTimeout(board.xmlUrl, {
      headers: { Accept: "application/xml,text/xml;q=0.9,*/*;q=0.8" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const data = await parseStringPromise(xml, {
      explicitArray: true,
      trim: true,
      mergeAttrs: false,
    });
    const positions =
      data?.["workzag-jobs"]?.position ||
      data?.workzagJobs?.position ||
      data?.positions?.position ||
      data?.jobs?.job ||
      [];
    return positions.map((job) => normalizePersonioJob(company, job));
  }

  if (company.atsType === "keka") {
    const board = parseKekaBoard(company.atsSlug);
    if (!board) return [];
    if (board.activeJobsUrl) {
      const res = await fetchWithTimeout(board.activeJobsUrl, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
        return (Array.isArray(data) ? data : []).map((job) =>
          normalizeKekaApiJob(company, job),
        );
      }
    }

    const res = await fetchWithTimeout(board.careersUrl);
    let html = res.ok ? await res.text() : "";
    const discoveredBoard = await discoverKekaApiBoard(board, html);
    if (discoveredBoard?.activeJobsUrl) {
      const apiRes = await fetchWithTimeout(discoveredBoard.activeJobsUrl, {
        headers: { Accept: "application/json" },
      });
      if (apiRes.ok) {
        const data = await readJson(apiRes, `ProductCompanyRadar ${company.name}`);
        return (Array.isArray(data) ? data : []).map((job) =>
          normalizeKekaApiJob(
            { ...company, atsSlug: `${discoveredBoard.host}|${discoveredBoard.identifier}|${discoveredBoard.portalName}` },
            job,
          ),
        );
      }
    }

    let jobs = parseKekaJobs(company, html);

    if (jobs.length === 0 && company.careersUrl) {
      const fallbackRes = await fetchWithTimeout(company.careersUrl);
      if (fallbackRes.ok) html = await fallbackRes.text();
      jobs = parseKekaJobs(company, html);
    }

    return jobs.map((job) => normalizeKekaJob(company, job));
  }

  if (company.atsType === "freshteam") {
    const board = parseFreshteamBoard(company);
    if (!board) return [];
    const res = await fetchWithTimeout(board.jobsUrl);
    if (!res.ok) return [];
    const html = await res.text();
    return parseFreshteamJobs(company, html, board.jobsUrl).map((job) =>
      normalizeFreshteamJob(company, job),
    );
  }

  if (company.atsType === "workday") {
    const board = parseWorkdayBoard(company.atsSlug);
    if (!board) return [];
    const url = `https://${board.host}/wday/cxs/${board.tenant}/${board.site}/jobs`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        limit: 20,
        offset: 0,
        searchText: "",
      }),
    });
    if (!res.ok) return [];
    const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
    return (data.jobPostings || []).map((job) => normalizeWorkdayJob(company, job));
  }

  return [];
}

async function fetchProductCompanyJobs(options = {}) {
  const priorityLimit = Number(options.priorityLimit || process.env.RADAR_PRIORITY_LIMIT || 3);
  const companyOffset = Number(options.companyOffset || process.env.RADAR_COMPANY_OFFSET || 0);
  const companyLimit =
    options.companyLimit || process.env.RADAR_COMPANY_LIMIT
      ? Number(options.companyLimit || process.env.RADAR_COMPANY_LIMIT)
      : null;
  const includeUnproven =
    options.includeUnproven === true || process.env.RADAR_INCLUDE_UNPROVEN === "1";
  const eligibleCompanies = PRODUCT_COMPANY_WATCHLIST.filter(
    (company) =>
      company.priority <= priorityLimit &&
      (includeUnproven || isApprovedRegistryCompany(company)),
  );
  const companies =
    companyLimit === null
      ? eligibleCompanies.slice(companyOffset)
      : eligibleCompanies.slice(companyOffset, companyOffset + companyLimit);
  const jobs = [];
  let activeCompaniesCount = 0;

  for (const company of companies) {
    try {
      const companyJobs = await fetchCompanyJobs(company);
      const filtered = companyJobs.filter(isRadarCandidate);

      if (companyJobs.length) activeCompaniesCount += 1;
      jobs.push(...filtered);
    } catch (err) {
      console.error(`ProductCompanyRadar ${company.name} failed:`, err.message);
    }

    await sleep(200);
  }

  console.log(
    `ProductCompanyRadar: ${jobs.length} jobs from ${activeCompaniesCount}/${companies.length} companies (offset=${companyOffset}, total=${eligibleCompanies.length})`,
  );

  return jobs;
}

module.exports = {
  PRODUCT_COMPANY_WATCHLIST,
  COMPANY_REGISTRY_DECISIONS,
  STARTUP_RADAR_COMPANY_NAMES,
  fetchCompanyJobs,
  fetchProductCompanyJobs,
  isApprovedRegistryCompany,
  isRadarCandidate,
  isStartupRadarCompany,
};
