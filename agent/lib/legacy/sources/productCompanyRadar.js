const {
  CONFIG,
  includesTerm,
  normalizeTerm,
  safeText,
} = require("../jobEngine");
const { parseStringPromise } = require("xml2js");
const {
  extractJobPostings,
  extractOfficialJobLinks,
  isFreshJobPosting,
  stableJobId,
  toOfficialUrl,
} = require("./officialCareersJsonLd");

const RADAR_FETCH_TIMEOUT = Number(process.env.RADAR_FETCH_TIMEOUT || CONFIG.FETCH_TIMEOUT);
const SMARTRECRUITERS_DETAIL_LIMIT = Number(process.env.SMARTRECRUITERS_DETAIL_LIMIT || 20);
const OFFICIAL_JSONLD_DETAIL_LIMIT = Number(process.env.OFFICIAL_JSONLD_DETAIL_LIMIT || 30);
const GREENHOUSE_DETAIL_LIMIT = Number(process.env.GREENHOUSE_DETAIL_LIMIT || 30);
const GREENHOUSE_DETAIL_CONCURRENCY = Number(process.env.GREENHOUSE_DETAIL_CONCURRENCY || 4);
const GREENHOUSE_LIST_WITH_CONTENT = process.env.GREENHOUSE_LIST_WITH_CONTENT === "1";
const WORKABLE_MARKDOWN_DETAIL_LIMIT = Number(process.env.WORKABLE_MARKDOWN_DETAIL_LIMIT || 10);
const WORKABLE_MARKDOWN_FALLBACK = process.env.WORKABLE_MARKDOWN_FALLBACK === "1";
const KULA_DETAIL_LIMIT = Number(process.env.KULA_DETAIL_LIMIT || 25);
const KULA_DETAIL_CONCURRENCY = Number(process.env.KULA_DETAIL_CONCURRENCY || 4);
const RIPPLING_DETAIL_LIMIT = Number(process.env.RIPPLING_DETAIL_LIMIT || 25);
const RIPPLING_DETAIL_CONCURRENCY = Number(process.env.RIPPLING_DETAIL_CONCURRENCY || 4);
const PYJAMAHR_DETAIL_LIMIT = Number(process.env.PYJAMAHR_DETAIL_LIMIT || 25);
const RADAR_COMPANY_CONCURRENCY = Number(process.env.RADAR_COMPANY_CONCURRENCY || 4);
const RADAR_COMPANY_TIMEOUT_MS = Number(process.env.RADAR_COMPANY_TIMEOUT_MS || 45000);
const SLOW_ATS_FETCH_TIMEOUT = Number(
  process.env.SLOW_ATS_FETCH_TIMEOUT || Math.max(RADAR_FETCH_TIMEOUT, 15000),
);
const WORKDAY_SEARCH_LIMIT = Number(process.env.WORKDAY_SEARCH_LIMIT || 20);
const WORKDAY_SEARCH_CONCURRENCY = Number(process.env.WORKDAY_SEARCH_CONCURRENCY || 4);
const WORKDAY_SEARCH_TIMEOUT = Number(
  process.env.WORKDAY_SEARCH_TIMEOUT || SLOW_ATS_FETCH_TIMEOUT,
);
const WORKDAY_DETAIL_LIMIT = Number(process.env.WORKDAY_DETAIL_LIMIT || 10);
const WORKDAY_DETAIL_CONCURRENCY = Number(process.env.WORKDAY_DETAIL_CONCURRENCY || 4);
const WORKDAY_DETAIL_TIMEOUT = Number(
  process.env.WORKDAY_DETAIL_TIMEOUT || SLOW_ATS_FETCH_TIMEOUT,
);
const ORACLE_CLOUD_SEARCH_LIMIT = Number(process.env.ORACLE_CLOUD_SEARCH_LIMIT || 25);
const ORACLE_CLOUD_SEARCH_TIMEOUT = Number(
  process.env.ORACLE_CLOUD_SEARCH_TIMEOUT || SLOW_ATS_FETCH_TIMEOUT,
);
const WORKDAY_SEARCH_TERMS = [
  "",
  "software engineer",
  "associate software engineer",
  "software engineer i",
  "sde",
  "junior engineer",
  "graduate engineer",
  "backend engineer",
  "frontend engineer",
  "full stack engineer",
  "product engineer",
];
const ORACLE_CLOUD_SEARCH_TERMS = [
  "software engineer",
  "associate software engineer",
  "software",
  "engineer i",
  "sde",
  "developer",
];

const RAW_PRODUCT_COMPANY_WATCHLIST = [
  { name: "GitLab", priority: 1, atsType: "greenhouse", atsSlug: "gitlab", careersUrl: "https://about.gitlab.com/jobs/all-jobs/", remoteIndiaConfidence: "high" },
  { name: "Canonical", priority: 1, atsType: "greenhouse", atsSlug: "canonical", careersUrl: "https://canonical.com/careers/all", remoteIndiaConfidence: "high" },
  { name: "Automattic", priority: 1, atsType: "greenhouse", atsSlug: "automattic", careersUrl: "https://automattic.com/work-with-us/", remoteIndiaConfidence: "high" },
  { name: "Atlassian", priority: 1, atsType: "greenhouse", atsSlug: "atlassian", careersUrl: "https://www.atlassian.com/company/careers/all-jobs", remoteIndiaConfidence: "high" },
  { name: "Binance", priority: 1, atsType: "lever", atsSlug: "binance", careersUrl: "https://jobs.lever.co/binance", remoteIndiaConfidence: "medium" },
  { name: "Honeywell", priority: 1, atsType: "oracle_cloud", atsSlug: "ibqbjb.fa.ocs.oraclecloud.com|Honeywell", careersUrl: "https://ibqbjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Honeywell", remoteIndiaConfidence: "medium" },
  { name: "Honeywell Aerospace", priority: 2, atsType: "oracle_cloud", atsSlug: "icfcjb.fa.ocs.oraclecloud.com|Aerospace", careersUrl: "https://icfcjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Aerospace", remoteIndiaConfidence: "medium" },
  { name: "Emerson", priority: 2, atsType: "oracle_cloud", atsSlug: "hdjq.fa.us2.oraclecloud.com|CX_1", careersUrl: "https://hdjq.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1", remoteIndiaConfidence: "medium" },
  { name: "TransUnion", priority: 2, atsType: "workday", atsSlug: "transunion.wd5.myworkdayjobs.com|transunion|TransUnion", careersUrl: "https://transunion.wd5.myworkdayjobs.com/TransUnion", remoteIndiaConfidence: "medium" },
  { name: "BrowserStack", priority: 1, atsType: "workday", atsSlug: "https://browserstack.wd3.myworkdayjobs.com/External", careersUrl: "https://www.browserstack.com/careers", remoteIndiaConfidence: "high" },
  { name: "Freshworks", priority: 1, atsType: "greenhouse", atsSlug: "freshworks", careersUrl: "https://www.freshworks.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "Postman", priority: 1, atsType: "greenhouse", atsSlug: "postman", careersUrl: "https://www.postman.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "HackerRank", priority: 1, atsType: "greenhouse", atsSlug: "hackerrank", careersUrl: "https://www.hackerrank.com/careers", remoteIndiaConfidence: "high" },
  { name: "NielsenIQ", priority: 1, atsType: "smartrecruiters", atsSlug: "NielsenIQ", careersUrl: "https://nielseniq.com/global/en/careers/careers-in-india/", remoteIndiaConfidence: "medium" },
  { name: "Redwood Software", priority: 3, atsType: "greenhouse", atsSlug: "redwoodsoftware", careersUrl: "https://www.redwood.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Skylo", priority: 1, atsType: "ashby", atsSlug: "skylo", careersUrl: "https://www.skylo.tech/careers", remoteIndiaConfidence: "medium" },
  { name: "Ontic", priority: 3, atsType: "ashby", atsSlug: "Ontic", careersUrl: "https://ontic.co/company/careers/", remoteIndiaConfidence: "medium" },
  { name: "Mindtickle", priority: 1, atsType: "lever", atsSlug: "mindtickle", careersUrl: "https://www.mindtickle.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Netomi", priority: 2, atsType: "lever", atsSlug: "netomi", careersUrl: "https://www.netomi.com/careers", remoteIndiaConfidence: "high" },
  { name: "Zuddl", priority: 1, atsType: "keka", atsSlug: "zuddl.keka.com|deb3aadf-d15f-4d65-a118-28e05ab0fb5e|default", careersUrl: "https://www.zuddl.com/careers", remoteIndiaConfidence: "high" },
  { name: "MongoDB", priority: 1, atsType: "greenhouse", atsSlug: "mongodb", careersUrl: "https://www.mongodb.com/careers/jobs", remoteIndiaConfidence: "medium" },
  { name: "Elastic", priority: 1, atsType: "greenhouse", atsSlug: "elastic", careersUrl: "https://www.elastic.co/careers", remoteIndiaConfidence: "medium" },
  { name: "Cloudflare", priority: 1, atsType: "greenhouse", atsSlug: "cloudflare", careersUrl: "https://www.cloudflare.com/careers/jobs/", remoteIndiaConfidence: "medium" },
  { name: "HashiCorp", priority: 1, atsType: "greenhouse", atsSlug: "hashicorp", careersUrl: "https://www.hashicorp.com/careers/open-positions", remoteIndiaConfidence: "medium" },
  { name: "Zapier", priority: 1, atsType: "greenhouse", atsSlug: "zapier", careersUrl: "https://zapier.com/jobs", remoteIndiaConfidence: "medium" },
  { name: "Couchbase", priority: 1, atsType: "greenhouse", atsSlug: "couchbase", careersUrl: "https://www.couchbase.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Datadog", priority: 1, atsType: "greenhouse", atsSlug: "datadog", careersUrl: "https://careers.datadoghq.com/", remoteIndiaConfidence: "medium" },
  { name: "Okta", priority: 1, atsType: "greenhouse", atsSlug: "okta", careersUrl: "https://www.okta.com/company/careers/", remoteIndiaConfidence: "medium" },
  { name: "Confluent", priority: 1, atsType: "ashby", atsSlug: "confluent", careersUrl: "https://www.confluent.io/careers/", remoteIndiaConfidence: "medium" },
  { name: "ServiceNow", priority: 1, atsType: "greenhouse", atsSlug: "servicenow", careersUrl: "https://careers.servicenow.com/", remoteIndiaConfidence: "medium" },
  { name: "Akamai", priority: 2, atsType: "greenhouse", atsSlug: "akamai", careersUrl: "https://www.akamai.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Avalara", priority: 2, atsType: "greenhouse", atsSlug: "avalara", careersUrl: "https://www.avalara.com/us/en/about/careers.html", remoteIndiaConfidence: "medium" },
  { name: "Rubrik", priority: 2, atsType: "greenhouse", atsSlug: "rubrik", careersUrl: "https://www.rubrik.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "CrowdStrike", priority: 2, atsType: "workday", atsSlug: "crowdstrike.wd5.myworkdayjobs.com|crowdstrike|crowdstrikecareers", careersUrl: "https://crowdstrike.wd5.myworkdayjobs.com/crowdstrikecareers", remoteIndiaConfidence: "medium" },
  { name: "Light & Wonder", priority: 2, atsType: "workday", atsSlug: "lnw.wd5.myworkdayjobs.com|lnw|LightWonderExternalCareers", careersUrl: "https://lnw.wd5.myworkdayjobs.com/LightWonderExternalCareers", remoteIndiaConfidence: "medium" },
  { name: "Maersk", priority: 2, atsType: "workday", atsSlug: "maersk.wd3.myworkdayjobs.com|maersk|Maersk_Manual", careersUrl: "https://maersk.wd3.myworkdayjobs.com/Maersk_Manual", remoteIndiaConfidence: "medium" },
  { name: "Vertiv Group", priority: 2, atsType: "oracle_cloud", atsSlug: "egup.fa.us2.oraclecloud.com|CX", careersUrl: "https://www.vertiv.com/en-in/about/career-center/", remoteIndiaConfidence: "medium" },
  { name: "JPMorgan Chase", priority: 1, atsType: "oracle_cloud", atsSlug: "jpmc.fa.oraclecloud.com|CX_1001", careersUrl: "https://careers.jpmorgan.com/global/en/home", remoteIndiaConfidence: "medium" },
  { name: "Ecolab", priority: 2, atsType: "workday", atsSlug: "ecolab.wd1.myworkdayjobs.com|ecolab|ecolab_external", careersUrl: "https://ecolab.wd1.myworkdayjobs.com/Ecolab_External", remoteIndiaConfidence: "medium" },
  { name: "LSEG", priority: 2, atsType: "workday", atsSlug: "lseg.wd3.myworkdayjobs.com|lseg|careers", careersUrl: "https://lseg.wd3.myworkdayjobs.com/Careers", remoteIndiaConfidence: "medium" },
  { name: "Finastra Technology", priority: 2, atsType: "workday", atsSlug: "finastra.wd3.myworkdayjobs.com|finastra|finc", careersUrl: "https://finastra.wd3.myworkdayjobs.com/FINC", remoteIndiaConfidence: "medium" },
  { name: "Pitney Bowes", priority: 2, atsType: "workday", atsSlug: "pitneybowes.wd1.myworkdayjobs.com|pitneybowes|pbcareers", careersUrl: "https://pitneybowes.wd1.myworkdayjobs.com/PBCareers", remoteIndiaConfidence: "medium" },
  { name: "American Express", priority: 2, atsType: "oracle_cloud", atsSlug: "egug.fa.us2.oraclecloud.com|CX", careersUrl: "https://egug.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX", remoteIndiaConfidence: "medium" },
  { name: "KLDiscovery", priority: 1, atsType: "oracle_cloud", atsSlug: "ekug.fa.us6.oraclecloud.com|CX_1", careersUrl: "https://ekug.fa.us6.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1", remoteIndiaConfidence: "high" },
  { name: "Nike", priority: 2, atsType: "workday", atsSlug: "nike.wd1.myworkdayjobs.com|nike|nke", careersUrl: "https://nike.wd1.myworkdayjobs.com/nke", remoteIndiaConfidence: "medium" },
  { name: "Salesforce", priority: 2, atsType: "workday", atsSlug: "salesforce.wd12.myworkdayjobs.com|salesforce|External_Career_Site", careersUrl: "https://salesforce.wd12.myworkdayjobs.com/External_Career_Site", remoteIndiaConfidence: "medium" },
  { name: "Mem0", priority: 1, atsType: "ashby", atsSlug: "mem0", careersUrl: "https://mem0.ai/careers", remoteIndiaConfidence: "high" },
  { name: "Meraki-Labs", priority: 2, atsType: "ashby", atsSlug: "Meraki-Labs", careersUrl: "https://jobs.ashbyhq.com/Meraki-Labs", remoteIndiaConfidence: "medium" },
  { name: "Kaseya", priority: 2, atsType: "greenhouse", atsSlug: "kaseya", careersUrl: "https://www.kaseya.com/careers", remoteIndiaConfidence: "medium" },
  { name: "GoGuardian", priority: 2, atsType: "greenhouse", atsSlug: "goguardian", careersUrl: "https://www.goguardian.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Tazapay", priority: 2, atsType: "freshteam", atsSlug: "tazapay.freshteam.com", careersUrl: "https://tazapay.freshteam.com/jobs", remoteIndiaConfidence: "medium" },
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
  { name: "Weave", priority: 1, atsType: "ashby", atsSlug: "weave", careersUrl: "https://www.getweave.com/careers/", remoteIndiaConfidence: "high" },
  { name: "Cimpress", priority: 3, atsType: "greenhouse", atsSlug: "cimpress", careersUrl: "https://careers.cimpress.com/", remoteIndiaConfidence: "low" },
  { name: "Hasura", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://hasura.io/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Atlan", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://atlan.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Chargebee", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.chargebee.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "CleverTap", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://clevertap.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Whatfix", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://whatfix.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Yellow.ai", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://yellow.ai/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Observe.AI", priority: 3, atsType: "unknown", atsSlug: "", careersUrl: "https://www.observe.ai/careers", remoteIndiaConfidence: "unverified" },
  { name: "Attentive.ai", priority: 3, atsType: "keka", atsSlug: "attentiveos.keka.com", careersUrl: "https://www.attentive.ai/careers", remoteIndiaConfidence: "medium" },
  { name: "Coinbase", priority: 3, atsType: "greenhouse", atsSlug: "coinbase", careersUrl: "https://www.coinbase.com/careers/positions", remoteIndiaConfidence: "medium" },
  { name: "Sardine", priority: 3, atsType: "ashby", atsSlug: "sardine", careersUrl: "https://www.sardine.ai/careers", remoteIndiaConfidence: "medium" },
  { name: "BJAK", priority: 3, atsType: "ashby", atsSlug: "bjakcareer", careersUrl: "https://bjak.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Reacher", priority: 3, atsType: "ashby", atsSlug: "reacher", careersUrl: "https://www.reacher.co/careers", remoteIndiaConfidence: "medium" },
  { name: "FurtherAI", priority: 3, atsType: "ashby", atsSlug: "furtherai", careersUrl: "https://www.furtherai.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Outmarket AI", priority: 1, atsType: "ashby", atsSlug: "outmarket", careersUrl: "https://outmarket.ai/careers", remoteIndiaConfidence: "high" },
  { name: "Everis", priority: 1, atsType: "ashby", atsSlug: "everis", careersUrl: "https://jobs.ashbyhq.com/everis", remoteIndiaConfidence: "high" },
  { name: "Pavago", priority: 1, atsType: "workable", atsSlug: "pavago", careersUrl: "https://apply.workable.com/pavago/", remoteIndiaConfidence: "high", workableSearchTerms: ["Full Stack Engineer", "Software Engineer"] },
  {
    name: "Crop.photo",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
    careersUrl: "https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo",
    officialHosts: ["jobs.workable.com"],
    remoteIndiaConfidence: "high",
  },
  { name: "Benchmark Construction Technology", priority: 1, atsType: "rippling", atsSlug: "benchmark-construction-technology", careersUrl: "https://ats.rippling.com/benchmark-construction-technology/jobs", remoteIndiaConfidence: "high" },
  { name: "Merkle Science", priority: 2, atsType: "lever", atsSlug: "merklescience", careersUrl: "https://jobs.lever.co/merklescience", remoteIndiaConfidence: "medium" },
  { name: "Emergence Software", priority: 1, atsType: "ashby", atsSlug: "emergence", careersUrl: "https://jobs.ashbyhq.com/emergence", remoteIndiaConfidence: "high" },
  { name: "YipitData", priority: 1, atsType: "greenhouse", atsSlug: "yipitdata", careersUrl: "https://www.yipitdata.com/jobs", remoteIndiaConfidence: "high" },
  { name: "Apollo.io", priority: 1, atsType: "greenhouse", atsSlug: "apolloio", careersUrl: "https://www.apollo.io/careers", remoteIndiaConfidence: "high" },
  { name: "SingleStore", priority: 1, atsType: "greenhouse", atsSlug: "singlestore", careersUrl: "https://www.singlestore.com/careers/", remoteIndiaConfidence: "high" },
  { name: "G-P", priority: 1, atsType: "greenhouse", atsSlug: "globalizationpartners", careersUrl: "https://www.globalization-partners.com/about-us/careers/", remoteIndiaConfidence: "high" },
  { name: "Oliv AI", priority: 1, atsType: "greenhouse", atsSlug: "olivai", careersUrl: "https://www.oliv.ai/careers", remoteIndiaConfidence: "high" },
  { name: "Particle41", priority: 2, atsType: "greenhouse", atsSlug: "particle41llc", careersUrl: "https://www.particle41.com/careers", remoteIndiaConfidence: "high" },
  { name: "Precision AQ", priority: 2, atsType: "greenhouse", atsSlug: "precisionaq", careersUrl: "https://www.precisionaq.com/careers", remoteIndiaConfidence: "high" },
  { name: "InfoTrust", priority: 1, atsType: "greenhouse", atsSlug: "infotrust", careersUrl: "https://www.infotrust.com/careers/", remoteIndiaConfidence: "high" },
  { name: "Sezzle", priority: 1, atsType: "greenhouse", atsSlug: "sezzle", careersUrl: "https://sezzle.com/careers", remoteIndiaConfidence: "high" },
  { name: "Salary Finance", priority: 2, atsType: "greenhouse", atsSlug: "salaryfinance", careersUrl: "https://www.salaryfinance.com/us/careers/", remoteIndiaConfidence: "high" },
  { name: "LivePerson", priority: 2, atsType: "greenhouse", atsSlug: "liveperson", careersUrl: "https://www.liveperson.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "Tech Holding", priority: 2, atsType: "greenhouse", atsSlug: "techholding", careersUrl: "https://www.techholding.co/careers", remoteIndiaConfidence: "high" },
  { name: "Sprinto", priority: 2, atsType: "lever", atsSlug: "Sprinto", careersUrl: "https://sprinto.com/careers/", remoteIndiaConfidence: "high" },
  { name: "Yassir", priority: 3, atsType: "lever", atsSlug: "Yassir", careersUrl: "https://yassir.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Endpoint Clinical", priority: 3, atsType: "lever", atsSlug: "endpointclinical", careersUrl: "https://www.endpointclinical.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "AHEAD", priority: 2, atsType: "lever", atsSlug: "thinkahead", careersUrl: "https://www.ahead.com/careers/", remoteIndiaConfidence: "high" },
  { name: "Symmetry AI", priority: 2, atsType: "ashby", atsSlug: "symmetry", careersUrl: "https://www.symmetry.dev/careers", remoteIndiaConfidence: "high" },
  { name: "Joist AI", priority: 2, atsType: "ashby", atsSlug: "joist-ai", careersUrl: "https://www.joist.ai/careers", remoteIndiaConfidence: "high" },
  { name: "Cyberhaven", priority: 2, atsType: "ashby", atsSlug: "cyberhaven", careersUrl: "https://www.cyberhaven.com/company/careers", remoteIndiaConfidence: "high" },
  { name: "Granica", priority: 2, atsType: "ashby", atsSlug: "granica", careersUrl: "https://www.granica.ai/careers", remoteIndiaConfidence: "high" },
  {
    name: "Gravity AI",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://careers.gravity.fast/",
    careersUrl: "https://careers.gravity.fast/",
    officialHosts: ["careers.gravity.fast"],
    remoteIndiaConfidence: "medium",
    officialStaticJobs: [
      {
        title: "Full Stack Developer",
        url: "https://careers.gravity.fast/jobs/cmqdma84i0bc8pezfzqra4bpl",
        location: "Bengaluru, India / Work From Home",
        posted: "2026-07-30",
        employmentType: "Full-time",
        requiredEvidence: ["Full Stack Developer", "building scalable full-stack web apps", "Work From Home"],
        description: "Full-stack product engineering role for 1-3 years experience. Stack proof includes React, Python, Kubernetes, and browser automation. Location proof from official careers page: Bengaluru or Work From Home.",
        freshnessEvidence: "Wellfound role-first discovery showed the matching Gravity AI full-stack role as posted about 1 week ago on 2026-07-30.",
        sourceEvidence: "Official company job URL at careers.gravity.fast.",
      },
    ],
  },
  {
    name: "Troopr.ai",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://troopr.freshteam.com/jobs",
    careersUrl: "https://troopr.freshteam.com/jobs",
    officialHosts: ["troopr.freshteam.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "MERN Stack Software Product Developer (Remote)",
        url: "https://troopr.freshteam.com/jobs/eqRkOkjUJvtw/mern-stack-software-product-developer-remote",
        location: "Bengaluru, India / Remote India",
        posted: "2026-08-11",
        employmentType: "Full Time",
        requiredEvidence: [
          "MERN Stack Software Product Developer (Remote)",
          "Bengaluru, India",
          "Remote",
        ],
        description: "Official Freshteam role for Troopr Labs / Enjo. MERN product developer role using React, Node.js, MongoDB, and AI products. Wellfound cross-check shows Remote India and 1+ years junior-friendly proof.",
        freshnessEvidence: "Wellfound Remote India result showed the matching Troopr.ai AI-First MERN Stack Developer as posted today on 2026-08-11.",
        sourceEvidence: "Official Troopr Freshteam job URL.",
      },
    ],
  },
  {
    name: "Wysa",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.wysa.com/careers",
    careersUrl: "https://www.wysa.com/careers",
    officialHosts: ["www.wysa.com", "wysa.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Associate Full Stack Engineer",
        url: "https://www.wysa.com/careers",
        location: "Bengaluru, India / Remote India",
        firstSeen: "2026-08-11",
        employmentType: "Full Time",
        requiredEvidence: ["Associate Full Stack Engineer"],
        description: "Official Wysa careers page lists Associate Full Stack Engineer under current openings. Wellfound cross-check shows the matching junior/full-stack India remote lane with 1+ years proof.",
        freshnessEvidence: "First seen on the official Wysa careers page by NextOffer on 2026-08-11; the official page does not expose a posted date.",
        sourceEvidence: "Official Wysa careers page.",
      },
    ],
  },
  {
    name: "Matrice AI",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://matrice.ai/careers",
    careersUrl: "https://matrice.ai/careers",
    officialHosts: ["matrice.ai"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer (Go - Internship)",
        url: "https://matrice.ai/careers#software-engineer-go-internship",
        location: "India (Remote)",
        firstSeen: "2026-08-05",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer (Go - Internship)", "India (Remote)", "Internship"],
        description: "Official active India Remote internship engineering role. Page-level source is used because the public role detail links currently return Job Not Found while the official careers page still lists the role card.",
        freshnessEvidence: "First seen by NextOffer on the official Matrice AI careers page on 2026-08-05; the page does not expose a posted date.",
        sourceEvidence: "Official Matrice AI careers page lists this role under open roles with India (Remote).",
      },
      {
        title: "ML Engineer (CV/LLM - Internship)",
        url: "https://matrice.ai/careers#ml-engineer-cv-llm-internship",
        location: "India (Remote)",
        firstSeen: "2026-08-05",
        employmentType: "Internship",
        requiredEvidence: ["ML Engineer (CV/LLM - Internship)", "India (Remote)", "Internship"],
        description: "Official active India Remote AI/ML internship role. Page-level source is used because the public role detail links currently return Job Not Found while the official careers page still lists the role card.",
        freshnessEvidence: "First seen by NextOffer on the official Matrice AI careers page on 2026-08-05; the page does not expose a posted date.",
        sourceEvidence: "Official Matrice AI careers page lists this role under open roles with India (Remote).",
      },
      {
        title: "Software Engineer (Go - All Levels)",
        url: "https://matrice.ai/careers#software-engineer-go-all-levels",
        location: "India (Remote)",
        firstSeen: "2026-08-05",
        employmentType: "Full-time",
        requiredEvidence: ["Software Engineer (Go - All Levels)", "India (Remote)", "Full-time"],
        description: "Official active India Remote software engineering role. Page-level source is used because the public role detail links currently return Job Not Found while the official careers page still lists the role card.",
        freshnessEvidence: "First seen by NextOffer on the official Matrice AI careers page on 2026-08-05; the page does not expose a posted date.",
        sourceEvidence: "Official Matrice AI careers page lists this role under open roles with India (Remote).",
      },
      {
        title: "ML Engineer (CV/LLM - All Levels)",
        url: "https://matrice.ai/careers#ml-engineer-cv-llm-all-levels",
        location: "India (Remote)",
        firstSeen: "2026-08-05",
        employmentType: "Full-time",
        requiredEvidence: ["ML Engineer (CV/LLM - All Levels)", "India (Remote)", "Full-time"],
        description: "Official active India Remote AI/ML engineering role. Page-level source is used because the public role detail links currently return Job Not Found while the official careers page still lists the role card.",
        freshnessEvidence: "First seen by NextOffer on the official Matrice AI careers page on 2026-08-05; the page does not expose a posted date.",
        sourceEvidence: "Official Matrice AI careers page lists this role under open roles with India (Remote).",
      },
    ],
  },
  {
    name: "StepSecurity",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.stepsecurity.io/company",
    careersUrl: "https://www.stepsecurity.io/company",
    officialHosts: ["www.stepsecurity.io", "stepsecurity.io"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer",
        url: "https://www.stepsecurity.io/company#careers",
        location: "India (Remote)",
        firstSeen: "2026-08-11",
        employmentType: "Full Time",
        requiredEvidence: ["Software Engineer", "India (Remote)", "Golang"],
        description: "Official StepSecurity careers page lists a Software Engineer role for India (Remote), designing and building backend services in Golang for its CI/CD security platform. Cutshort role-first proof shows the matching Golang Backend Engineer lane as Remote India with 1-5 years experience.",
        freshnessEvidence: "First seen by NextOffer on the official StepSecurity company careers page on 2026-08-11; the official page does not expose a posted date.",
        sourceEvidence: "Official StepSecurity company careers page lists Software Engineer under India (Remote).",
      },
    ],
  },
  {
    name: "ByteSimplified",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://bytesimplified.com/careers",
    careersUrl: "https://bytesimplified.com/careers",
    officialHosts: ["bytesimplified.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer - Backend (1+ YoE)",
        url: "https://bytesimplified.com/careers#software-engineer-backend",
        location: "India (Remote)",
        firstSeen: "2026-08-12",
        employmentType: "Full-Time",
        requiredEvidence: ["Software Engineer - Backend", "Location: India", "Remote", "1+ YoE"],
        description: "Official ByteSimplified careers page lists a backend software engineering role for India Remote with 1+ years / 1+ YoE proof. Stack proof includes Python, Django, Flask, FastAPI, REST, GraphQL, scalable pipelines, and ML prototype integration.",
        freshnessEvidence: "First seen by NextOffer on the official ByteSimplified careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official ByteSimplified careers page lists Software Engineering - All Levels with Location: India / Remote.",
      },
      {
        title: "Frontend Developer (1+ YoE)",
        url: "https://bytesimplified.com/careers#frontend-developer",
        location: "India (Remote)",
        firstSeen: "2026-08-12",
        employmentType: "Full-Time",
        requiredEvidence: ["Frontend Developer", "Location: India", "Remote", "1+ YoE"],
        description: "Official ByteSimplified careers page lists a frontend developer role for India Remote with 1+ years / 1+ YoE proof. Stack proof includes React, Vue, Angular, Storybook, GraphQL subscriptions, WebSockets, PWA, performance, accessibility, and SEO.",
        freshnessEvidence: "First seen by NextOffer on the official ByteSimplified careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official ByteSimplified careers page lists Software Engineering - All Levels with Location: India / Remote.",
      },
      {
        title: "Development Intern (0-1 YoE)",
        url: "https://bytesimplified.com/careers#development-intern",
        location: "India (Remote)",
        firstSeen: "2026-08-12",
        employmentType: "Internship",
        requiredEvidence: ["Development Intern", "0-1 YoE", "Location: India", "Remote"],
        description: "Official ByteSimplified careers page lists a development internship for India Remote. Work includes ML, deep learning, information retrieval, cloud computing, Flask prototypes, documentation, and production-quality delivery.",
        freshnessEvidence: "First seen by NextOffer on the official ByteSimplified careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official ByteSimplified careers page lists Software Engineering - All Levels with Location: India / Remote.",
      },
    ],
  },
  {
    name: "StackBinary",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.stackbinary.io/careers",
    careersUrl: "https://www.stackbinary.io/careers",
    officialHosts: ["www.stackbinary.io", "stackbinary.io"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer Intern",
        url: "https://www.stackbinary.io/careers#software-engineer-intern",
        location: "Mumbai, India / Remote India",
        firstSeen: "2026-08-12",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer Intern", "Mumbai | Remote (India)", "Internship"],
        description: "Official StackBinary careers page lists Software Engineer Intern under Internships. The role works on real product features with mentorship, code reviews, team development processes, and software development best practices. Location proof is Mumbai | Remote (India).",
        freshnessEvidence: "First seen by NextOffer on the official StackBinary careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official StackBinary careers page lists the role under open roles.",
      },
      {
        title: "Senior Backend Engineer (Node.js)",
        url: "https://www.stackbinary.io/careers#senior-backend-engineer-node-js",
        location: "Mumbai, India / Remote India",
        firstSeen: "2026-08-12",
        employmentType: "Full-time",
        requiredEvidence: ["Senior Backend Engineer (Node.js)", "Mumbai | Remote (India)", "Full-time"],
        description: "Official StackBinary careers page lists Senior Backend Engineer (Node.js). Work includes scalable REST and GraphQL APIs, microservices, observability, database optimization, caching, queues, and event-driven architecture. Location proof is Mumbai | Remote (India).",
        freshnessEvidence: "First seen by NextOffer on the official StackBinary careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official StackBinary careers page lists the role under open roles.",
      },
      {
        title: "Senior Frontend Engineer (React/Next.js)",
        url: "https://www.stackbinary.io/careers#senior-frontend-engineer-react-next-js",
        location: "Mumbai, India / Remote India",
        firstSeen: "2026-08-12",
        employmentType: "Full-time",
        requiredEvidence: ["Senior Frontend Engineer (React/Next.js)", "Mumbai | Remote (India)", "Full-time"],
        description: "Official StackBinary careers page lists Senior Frontend Engineer (React/Next.js). Work includes complex React applications, SSR/ISR, performance budgets, reusable component libraries, and design systems. Location proof is Mumbai | Remote (India).",
        freshnessEvidence: "First seen by NextOffer on the official StackBinary careers page on 2026-08-12; the official page does not expose a posted date.",
        sourceEvidence: "Official StackBinary careers page lists the role under open roles.",
      },
    ],
  },
  {
    name: "CodeVector",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.codevector.in/careers",
    careersUrl: "https://www.codevector.in/careers",
    officialHosts: ["www.codevector.in", "codevector.in"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Junior Full-Stack Engineer",
        url: "https://www.codevector.in/careers#junior-full-stack-engineer",
        location: "Bengaluru, India / Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Full-time",
        requiredEvidence: ["Junior Full-Stack Engineer", "Remote (India)", "TypeScript Next.js Remix PostgreSQL"],
        description: "Official CodeVector careers page lists Junior Full-Stack Engineer as a full-time platform role in Bengaluru / Remote India. The role is 0-3 years and builds end-to-end features across Next.js, Remix, GraphQL, PostgreSQL, and storefront systems.",
        freshnessEvidence: "First seen by NextOffer on the official CodeVector careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official CodeVector careers page lists Junior Full-Stack Engineer under open roles with Bengaluru / Remote (India) location and 0-3 years proof.",
      },
    ],
  },
  {
    name: "Football Paradise",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.footballparadise.com/career/associate-software-engineer",
    careersUrl: "https://www.footballparadise.com/career/associate-software-engineer",
    officialHosts: ["www.footballparadise.com", "footballparadise.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Associate Software Engineer - Intern-to-Hire",
        url: "https://www.footballparadise.com/career/associate-software-engineer",
        location: "Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Paid Internship",
        requiredEvidence: ["Associate Software Engineer - Intern-to-Hire", "Paid Internship", "Remote (India-based preferred)"],
        description: "Official Football Paradise careers page lists an Associate Software Engineer intern-to-hire role. It is a paid remote India-preferred internship supporting senior engineers and cofounders on a football intelligence platform, with frontend React/Svelte, Node.js/Express, MongoDB, testing, and debugging work.",
        freshnessEvidence: "First seen by NextOffer on the official Football Paradise role page on 2026-08-13; the official page says start date is immediate and does not expose a posted date.",
        sourceEvidence: "Official Football Paradise role page lists Associate Software Engineer - Intern-to-Hire with paid internship and Remote India-based preferred proof.",
      },
    ],
  },
  {
    name: "Veloria Tech",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://veloriatech.com/careers",
    careersUrl: "https://veloriatech.com/careers",
    officialHosts: ["veloriatech.com", "www.veloriatech.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Junior Full-Stack Engineer",
        url: "https://veloriatech.com/careers#junior-full-stack-engineer",
        location: "Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Full-time",
        requiredEvidence: ["Junior Full-Stack Engineer", "Remote Engineering Full-time"],
        description: "Official Veloria Tech careers page lists Junior Full-Stack Engineer as a remote full-time engineering role. The role contributes across React, Node.js, and cloud services to deliver web platforms, and is described as ideal for early-career engineers learning full-stack development.",
        freshnessEvidence: "First seen by NextOffer on the official Veloria Tech careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Veloria Tech careers page lists Junior Full-Stack Engineer under open positions with Remote Engineering Full-time proof.",
      },
      {
        title: "Junior Flutter Developer",
        url: "https://veloriatech.com/careers#junior-flutter-developer",
        location: "Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Full-time",
        requiredEvidence: ["Junior Flutter Developer", "Remote Engineering Full-time"],
        description: "Official Veloria Tech careers page lists Junior Flutter Developer as a remote full-time engineering role. The role ships mobile apps for iOS and Android and works alongside senior engineers on features from UI polish to App Store releases.",
        freshnessEvidence: "First seen by NextOffer on the official Veloria Tech careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Veloria Tech careers page lists Junior Flutter Developer under open positions with Remote Engineering Full-time proof.",
      },
      {
        title: "Junior AI/ML Engineer",
        url: "https://veloriatech.com/careers#junior-ai-ml-engineer",
        location: "Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Full-time",
        requiredEvidence: ["Junior AI/ML Engineer", "Remote Engineering Full-time"],
        description: "Official Veloria Tech careers page lists Junior AI/ML Engineer as a remote full-time engineering role. The role supports LLM-powered features, RAG pipelines, model integration, and conversational AI for real-world products.",
        freshnessEvidence: "First seen by NextOffer on the official Veloria Tech careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Veloria Tech careers page lists Junior AI/ML Engineer under open positions with Remote Engineering Full-time proof.",
      },
    ],
  },
  {
    name: "Nugen Intelligence",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://nugen.in/careers",
    careersUrl: "https://nugen.in/careers",
    officialHosts: ["nugen.in", "www.nugen.in"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer (Fullstack)",
        url: "https://nugen.in/careers#software-engineer-fullstack",
        location: "Mumbai, India / Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Full Time",
        requiredEvidence: ["Software Engineer (Fullstack)", "Full Time Mumbai, San Francisco, Remote"],
        description: "Official Nugen Intelligence careers page lists Software Engineer (Fullstack) as a full-time role with Mumbai, San Francisco, Remote location evidence. The role is software-family and open-level, so it can pass the 0-4 lane only when the existing gate finds no senior requirement.",
        freshnessEvidence: "First seen by NextOffer on the official Nugen Intelligence careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Nugen Intelligence careers page lists Software Engineer (Fullstack) under open positions with Full Time Mumbai, San Francisco, Remote proof.",
      },
      {
        title: "Software Engineer (Intern)",
        url: "https://nugen.in/careers#software-engineer-intern",
        location: "Mumbai, India / Remote India",
        firstSeen: "2026-08-13",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer (Intern)", "Internship Mumbai, San Francisco, Remote"],
        description: "Official Nugen Intelligence careers page lists Software Engineer (Intern) as an internship with Mumbai, San Francisco, Remote location evidence. This is a software-family internship role suitable for the 0-4 lane when it passes existing quality gates.",
        freshnessEvidence: "First seen by NextOffer on the official Nugen Intelligence careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Nugen Intelligence careers page lists Software Engineer (Intern) under open positions with Internship Mumbai, San Francisco, Remote proof.",
      },
    ],
  },
  {
    name: "Veloxio Technologies",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.veloxio.in/careers",
    careersUrl: "https://www.veloxio.in/careers",
    officialHosts: ["www.veloxio.in", "veloxio.in"],
    remoteIndiaConfidence: "medium",
    officialStaticJobs: [
      {
        title: "Software Engineer Intern",
        url: "https://www.veloxio.in/careers#software-engineer-intern",
        location: "India (Remote)",
        firstSeen: "2026-08-11",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer Intern", "Engineering", "Remote", "internship"],
        description: "Official Veloxio careers page lists Software Engineer Intern as an Engineering remote internship. Wellfound/LinkedIn role-first proof ties Veloxio Technologies internships to Remote India and junior software hiring.",
        freshnessEvidence: "First seen by NextOffer on the official Veloxio careers page on 2026-08-11; the official page does not expose a posted date.",
        sourceEvidence: "Official Veloxio careers page lists active Engineering remote internships.",
      },
      {
        title: "Mern Stack Intern",
        url: "https://www.veloxio.in/careers#mern-stack-intern",
        location: "India (Remote)",
        firstSeen: "2026-08-11",
        employmentType: "Internship",
        requiredEvidence: ["Mern Stack Intern", "Engineering", "Remote", "internship"],
        description: "Official Veloxio careers page lists Mern Stack Intern as an Engineering remote internship. Stack fit covers React, Node.js, MongoDB, JavaScript, and full-stack software work.",
        freshnessEvidence: "First seen by NextOffer on the official Veloxio careers page on 2026-08-11; the official page does not expose a posted date.",
        sourceEvidence: "Official Veloxio careers page lists active Engineering remote internships.",
      },
    ],
  },
  {
    name: "Vitraga",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://www.vitraga.com/careers",
    careersUrl: "https://www.vitraga.com/careers",
    officialHosts: ["www.vitraga.com", "vitraga.com"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer Intern (Next.js, Supabase & AI)",
        url: "https://www.vitraga.com/careers#software-engineer-intern-nextjs-supabase-ai",
        location: "India (Remote)",
        firstSeen: "2026-08-13",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer Intern", "Remote", "Internship"],
        description: "Official Vitraga careers page lists Software Engineer Intern as a remote internship building product features with Next.js, Supabase, and AI workflows.",
        freshnessEvidence: "First seen by NextOffer on the official Vitraga careers page on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Vitraga careers page lists Software Engineer Intern with remote internship proof.",
      },
    ],
  },
  {
    name: "Xendworks",
    priority: 1,
    atsType: "official_jsonld",
    atsSlug: "https://xendworks.jobspage.co/",
    careersUrl: "https://xendworks.jobspage.co/",
    officialHosts: ["xendworks.jobspage.co"],
    remoteIndiaConfidence: "high",
    officialStaticJobs: [
      {
        title: "Software Engineer Intern",
        url: "https://xendworks.jobspage.co/#software-engineer-intern",
        location: "Chennai, India / Remote friendly",
        firstSeen: "2026-08-13",
        employmentType: "Internship",
        requiredEvidence: ["Software Engineer Intern", "Remote friendly", "Internship"],
        description: "Official Xendworks Jobspage board lists Software Engineer Intern as an engineering internship in Chennai, India / Remote friendly.",
        freshnessEvidence: "First seen by NextOffer on the official Xendworks Jobspage board on 2026-08-13; the official page does not expose a posted date.",
        sourceEvidence: "Official Xendworks Jobspage board lists Software Engineer Intern with Remote friendly internship proof.",
      },
    ],
  },
  {
    name: "SaaS Labs",
    priority: 2,
    atsType: "kula",
    atsSlug: "saas-labs",
    careersUrl: "https://careers.kula.ai/saas-labs",
    remoteIndiaConfidence: "medium",
    kulaJobIds: ["51723"],
    kulaPostedDates: {
      51723: "2026-07-25",
    },
  },
  { name: "OneOrigin", priority: 3, atsType: "rippling", atsSlug: "oneorigin", careersUrl: "https://ats.rippling.com/oneorigin/jobs", remoteIndiaConfidence: "medium" },
  { name: "Esper", priority: 3, atsType: "rippling", atsSlug: "esper", careersUrl: "https://ats.rippling.com/esper/jobs", remoteIndiaConfidence: "medium" },
  { name: "Swimlane", priority: 3, atsType: "rippling", atsSlug: "swimlane", careersUrl: "https://ats.rippling.com/swimlane/jobs", remoteIndiaConfidence: "medium" },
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
  { name: "66degrees", priority: 3, atsType: "greenhouse", atsSlug: "66degrees", careersUrl: "https://www.66degrees.com/careers", remoteIndiaConfidence: "medium" },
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
  { name: "Veeva Systems", priority: 2, atsType: "lever", atsSlug: "veeva", careersUrl: "https://careers.veeva.com/", remoteIndiaConfidence: "medium" },
  { name: "Kobie", priority: 2, atsType: "lever", atsSlug: "kobie", careersUrl: "https://kobie.com/culture/", remoteIndiaConfidence: "medium" },
  { name: "Comprinno", priority: 2, atsType: "keka", atsSlug: "comprinno.keka.com", careersUrl: "https://comprinno.net/careers/", remoteIndiaConfidence: "medium" },
  { name: "Skyflow", priority: 2, atsType: "ashby", atsSlug: "skyflow", careersUrl: "https://www.skyflow.com/careers", remoteIndiaConfidence: "high" },
  { name: "CertifID", priority: 2, atsType: "lever", atsSlug: "certifid", careersUrl: "https://www.certifid.com/company/careers", remoteIndiaConfidence: "high" },
  { name: "LiveKit", priority: 2, atsType: "ashby", atsSlug: "livekit", careersUrl: "https://livekit.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Zeta", priority: 2, atsType: "lever", atsSlug: "zeta", careersUrl: "https://www.zeta.tech/in/careers/work-with-us", remoteIndiaConfidence: "medium" },
  { name: "Headout", priority: 1, atsType: "greenhouse", atsSlug: "headoutlinkedin", careersUrl: "https://www.headout.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Karat", priority: 2, atsType: "greenhouse", atsSlug: "karat", careersUrl: "https://karat.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Precision Medicine Group", priority: 2, atsType: "greenhouse", atsSlug: "precisionmedicinegroup", careersUrl: "https://careers.precisiongroupcompanies.com/", remoteIndiaConfidence: "medium" },
  { name: "MariaDB", priority: 2, atsType: "greenhouse", atsSlug: "mariadbplc", careersUrl: "https://mariadb.com/about-us/careers/", remoteIndiaConfidence: "medium" },
  { name: "AlphaSense", priority: 2, atsType: "greenhouse", atsSlug: "alphasense", careersUrl: "https://www.alpha-sense.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Bugcrowd", priority: 3, atsType: "greenhouse", atsSlug: "bugcrowd", careersUrl: "https://www.bugcrowd.com/careers/", remoteIndiaConfidence: "medium" },
  { name: "Veza", priority: 2, atsType: "greenhouse", atsSlug: "veza", careersUrl: "https://veza.com/company/careers/", remoteIndiaConfidence: "high" },
  { name: "CertifyOS", priority: 3, atsType: "ashby", atsSlug: "certifyos", careersUrl: "https://www.certifyos.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "Harvey", priority: 3, atsType: "ashby", atsSlug: "harvey", careersUrl: "https://www.harvey.ai/careers", remoteIndiaConfidence: "medium" },
  { name: "NETGEAR", priority: 3, atsType: "ashby", atsSlug: "netgear", careersUrl: "https://www.netgear.com/about/careers/", remoteIndiaConfidence: "medium" },
  { name: "d-Matrix", priority: 3, atsType: "ashby", atsSlug: "d-Matrix", careersUrl: "https://www.d-matrix.ai/careers/", remoteIndiaConfidence: "medium" },
  { name: "Reo.Dev", priority: 3, atsType: "ashby", atsSlug: "reo-dev", careersUrl: "https://www.reo.dev/careers", remoteIndiaConfidence: "medium" },
  { name: "FUTO", priority: 3, atsType: "lever", atsSlug: "futo-org", careersUrl: "https://careers.futo.tech/", remoteIndiaConfidence: "unverified" },
  { name: "Juniper Square", priority: 3, atsType: "ashby", atsSlug: "junipersquare", careersUrl: "https://www.junipersquare.com/careers/", remoteIndiaConfidence: "unverified" },
  { name: "Drivetrain", priority: 1, atsType: "lever", atsSlug: "drivetrain", careersUrl: "https://www.drivetrain.ai/careers", remoteIndiaConfidence: "high" },
  { name: "Lucidworks", priority: 1, atsType: "lever", atsSlug: "lucidworks", careersUrl: "https://lucidworks.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "Inflection.io", priority: 1, atsType: "ashby", atsSlug: "inflectionio", careersUrl: "https://www.inflection.io/careers", remoteIndiaConfidence: "high" },
  { name: "PlayPower Labs", priority: 2, atsType: "ashby", atsSlug: "playpowerlabs", careersUrl: "https://jobs.ashbyhq.com/playpowerlabs", remoteIndiaConfidence: "high" },
  { name: "Kantiv", priority: 2, atsType: "ashby", atsSlug: "kantiv", careersUrl: "https://www.kantiv.com/careers", remoteIndiaConfidence: "high" },
  { name: "Socure", priority: 2, atsType: "ashby", atsSlug: "socure", careersUrl: "https://www.socure.com/company/careers", remoteIndiaConfidence: "medium" },
  { name: "SupplyHouse.com", priority: 2, atsType: "greenhouse", atsSlug: "supplyhouse", careersUrl: "https://www.supplyhouse.com/careers", remoteIndiaConfidence: "medium" },
  { name: "Blueberry Digital Labs", priority: 3, atsType: "smartrecruiters", atsSlug: "blueberrydigitallabs", careersUrl: "https://careers.smartrecruiters.com/BlueberryLabsPrivateLimited", remoteIndiaConfidence: "medium" },
  { name: "UiPath", priority: 2, atsType: "ashby", atsSlug: "uipath", careersUrl: "https://jobs.ashbyhq.com/uipath", remoteIndiaConfidence: "medium" },
];

const COMPANY_REGISTRY_DECISIONS = {
  Okta: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Zscaler: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Five9: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Stripe: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  MongoDB: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  GitLab: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Postman: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Binance: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Honeywell: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Honeywell Aerospace": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Emerson: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  TransUnion: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Rubrik: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Twilio: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Elastic: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Airbnb: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Datadog: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  HackerRank: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Cloudflare: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Mindtickle: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Zuddl: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Confluent: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Netomi: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Ontic: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Gravity AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Troopr.ai": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Wysa: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Matrice AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  StepSecurity: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  ByteSimplified: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  StackBinary: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  CodeVector: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Football Paradise": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Veloria Tech": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Nugen Intelligence": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  YipitData: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Apollo.io": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  SingleStore: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "G-P": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Oliv AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Particle41: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Precision AQ": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  InfoTrust: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Sezzle: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Salary Finance": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  LivePerson: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Tech Holding": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Sprinto: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Yassir: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Endpoint Clinical": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  AHEAD: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Symmetry AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Joist AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Cyberhaven: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Granica: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Veloxio Technologies": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Vitraga: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Xendworks: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "SaaS Labs": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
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
  "Redwood Software": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  BrowserStack: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  CrowdStrike: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Light & Wonder": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Maersk: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Vertiv Group": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "JPMorgan Chase": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Ecolab: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  LSEG: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Finastra Technology": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Pitney Bowes": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "American Express": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  KLDiscovery: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Nike: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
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
  "Attentive.ai": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Coinbase: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Sardine: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  BJAK: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Reacher: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  FurtherAI: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Salesforce: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Mem0: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Meraki-Labs": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Kaseya: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  GoGuardian: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Tazapay: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Outmarket AI": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Everis: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Pavago: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Crop.photo": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Benchmark Construction Technology": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Merkle Science": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Emergence Software": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  OneOrigin: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Esper: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Swimlane: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Scrut Automation": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Signzy: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Loop Health": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "Open Financial Technologies": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Glance: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  WebEngage: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  GoKwik: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Teachmint: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  CloudSEK: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Nanonets: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  "66degrees": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Jupiter: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  ClickHouse: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Point72: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  Canonical: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_or_global_ok" },
  NielsenIQ: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Skylo: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Veeva Systems": { status: "watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Kobie: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Comprinno: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Skyflow: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  CertifID: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  LiveKit: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Zeta: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Headout: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Karat: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "Precision Medicine Group": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  MariaDB: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  AlphaSense: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Bugcrowd: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Veza: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  CertifyOS: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Harvey: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  NETGEAR: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "d-Matrix": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Reo.Dev": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  FUTO: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Juniper Square": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  Drivetrain: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Lucidworks: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Inflection.io": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  "PlayPower Labs": { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Kantiv: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Socure: { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "SupplyHouse.com": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  "Blueberry Digital Labs": { status: "watch", indiaHiring: "possible", remotePolicy: "india_only_until_verified" },
  UiPath: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
  Dropbox: { status: "remove_mvp", indiaHiring: "unverified", remotePolicy: "reject_for_mvp" },
  Weave: { status: "keep_watch", indiaHiring: "verified", remotePolicy: "india_only_until_verified" },
};

const STARTUP_RADAR_COMPANY_NAMES = new Set([
  "1Password",
  "Apna",
  "Attentive.ai",
  "Baseten",
  "Blueberry Digital Labs",
  "BrowserStack",
  "BJAK",
  "ClickHouse",
  "CloudSEK",
  "Coinbase",
  "CertifID",
  "CertifyOS",
  "Docker",
  "Drivetrain",
  "d-Matrix",
  "Esper",
  "FUTO",
  "FurtherAI",
  "Glance",
  "GoKwik",
  "Grafana Labs",
  "Headout",
  "Hevo Data",
  "Inflection.io",
  "Jupiter",
  "Kantiv",
  "LangChain",
  "Loop Health",
  "Locus",
  "LiveKit",
  "Lucidworks",
  "Matrice AI",
  "Nanonets",
  "Netomi",
  "Netlify",
  "Ontic",
  "Ninjacart",
  "Notion",
  "OneOrigin",
  "Oyster",
  "Pinecone",
  "PlayPower Labs",
  "CodeVector",
  "Football Paradise",
  "Veloria Tech",
  "Vitraga",
  "Nugen Intelligence",
  "Xendworks",
  "Reo.Dev",
  "Regrello",
  "Render",
  "SaaS Labs",
  "Sarvam AI",
  "Sentry",
  "Signzy",
  "SigNoz",
  "Skylo",
  "Scrut Automation",
  "Socure",
  "Swimlane",
  "Open Financial Technologies",
  "Outmarket AI",
  "Emergence Software",
  "Sourcegraph",
  "Sardine",
  "Reacher",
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

const PRODUCT_COMPANY_WATCHLIST = RAW_PRODUCT_COMPANY_WATCHLIST.map(enrichRegistryCompany).sort(
  (left, right) => {
    if ((left.priority || 9) !== (right.priority || 9)) {
      return (left.priority || 9) - (right.priority || 9);
    }
    return String(left.name || "").localeCompare(String(right.name || ""));
  },
);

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
  "remote romania",
  "romania",
  "cluj",
  "cluj napoca",
  "australia only",
  "must be authorized to work in the us",
  "requires us work authorization",
  "us citizen",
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

const INDIA_SCOPE_OVERRIDE_TERMS = [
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
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = RADAR_FETCH_TIMEOUT) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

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

function hasBlockedLocationScope(text) {
  return hasAny(text, LOCATION_REJECT_TERMS) && !hasAny(text, INDIA_SCOPE_OVERRIDE_TERMS);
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
  if (hasBlockedLocationScope(text)) return false;

  return hasAny(text, LOCATION_ALLOW_TERMS);
}

function normalizeGreenhouseJob(company, job) {
  const location =
    (typeof job.location === "string" ? job.location : "") ||
    job.location?.name ||
    job.offices?.map((office) => office.name).filter(Boolean).join(", ") ||
    "Remote";

  return {
    id: `radar-greenhouse-${company.atsSlug}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(location),
    salary: "",
    url: job.absolute_url || job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.content, 8000),
    // Board-list `updated_at` changes when a company edits a job. Only the
    // individual job record's `first_published` is a trustworthy posted date.
    posted: job.first_published ? job.first_published.slice(0, 10) : "",
  };
}

const INDIA_LOCATION_PATTERN = /\b(?:india|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|new delhi|noida|gurgaon|gurugram|chennai|ahmedabad|kochi|kolkata)\b/i;
const OPEN_REMOTE_PATTERN = /\b(?:remote|worldwide|global|anywhere|work from home|wfh)\b/i;
const FOREIGN_REMOTE_PATTERN = /\b(?:united states|\bu\.?s\.?a?\b|canada|united kingdom|\bu\.?k\.?\b|europe|emea|australia|new zealand|latin america|latam)\b/i;

function greenhouseDetailPriority(company, job) {
  const normalized = normalizeGreenhouseJob(company, job);
  const title = normalizeTerm(normalized.title);
  const location = normalizeTerm(normalized.location);
  const text = normalizeTerm(`${normalized.title} ${normalized.location} ${normalized.description}`);
  const hasRoleTitle = hasAny(title, RADAR_ROLE_TERMS);
  const hasRoleText = hasRoleTitle || hasAny(text, RADAR_ROLE_TERMS);
  const unknownOrGenericLocation =
    !location ||
    location === "n/a" ||
    location === "n a" ||
    location === "remote" ||
    location === "multiple locations" ||
    /\b\d+\s+locations?\b/i.test(location);

  if (!hasRoleText) return null;
  if (hasAny(title, REJECT_TERMS)) return null;
  if (hasBlockedLocationScope(text)) return null;

  if (INDIA_LOCATION_PATTERN.test(text)) return 0;

  if (
    company.remotePolicy === "india_or_global_ok" &&
    OPEN_REMOTE_PATTERN.test(text) &&
    !FOREIGN_REMOTE_PATTERN.test(text)
  ) {
    return 1;
  }

  if (
    company.indiaHiring === "verified" &&
    hasRoleTitle &&
    unknownOrGenericLocation &&
    !FOREIGN_REMOTE_PATTERN.test(text)
  ) {
    return 2;
  }

  return null;
}

async function mapWithConcurrency(items, concurrency, iteratee) {
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await iteratee(items[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker),
  );
  return results;
}

async function fetchGreenhouseJobDetail(company, job) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company.atsSlug}/jobs/${job.id}`;
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    return readJson(res, `ProductCompanyRadar ${company.name} job ${job.id}`);
  } catch (_) {
    return null;
  }
}

function extractGreenhouseRemixContext(html = "") {
  const match = String(html).match(/window\.__remixContext\s*=\s*({[\s\S]*?});\s*<\/script>/i);
  if (!match) return null;

  try {
    return JSON.parse(match[1]);
  } catch (_) {
    return null;
  }
}

function collectGreenhouseHostedJobRows(value, output = []) {
  if (!value || typeof value !== "object") return output;

  if (Array.isArray(value)) {
    for (const item of value) collectGreenhouseHostedJobRows(item, output);
    return output;
  }

  if (
    Array.isArray(value.data) &&
    value.data.some((item) => item?.id && item?.title && item?.absolute_url)
  ) {
    output.push(...value.data);
  }

  for (const child of Object.values(value)) {
    if (child && typeof child === "object") collectGreenhouseHostedJobRows(child, output);
  }

  return output;
}

function parseGreenhouseHostedBoardJobs(html = "") {
  const context = extractGreenhouseRemixContext(html);
  if (!context) return [];

  const seen = new Set();
  return collectGreenhouseHostedJobRows(context)
    .filter((job) => job?.id && job?.title && job?.absolute_url)
    .filter((job) => {
      const key = String(job.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((job) => ({
      id: job.id,
      title: job.title,
      location: typeof job.location === "string" ? job.location : job.location?.name,
      absolute_url: job.absolute_url,
      content: [
        job.department?.name ? `Department: ${job.department.name}` : "",
        job.location ? `Location: ${typeof job.location === "string" ? job.location : job.location.name}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      first_published: job.published_at || job.first_published || "",
      updated_at: job.updated_at || "",
    }));
}

async function fetchGreenhouseHostedBoardJobs(company) {
  const res = await fetchWithTimeout(`https://job-boards.greenhouse.io/${company.atsSlug}`);
  if (!res.ok) return [];

  const html = await res.text();
  const jobs = parseGreenhouseHostedBoardJobs(html);
  return jobs
    .map((job) => ({ job, priority: greenhouseDetailPriority(company, job) }))
    .filter((item) => item.priority !== null)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, GREENHOUSE_DETAIL_LIMIT)
    .map(({ job }) => normalizeGreenhouseJob(company, job));
}

async function fetchGreenhouseJobs(company) {
  const url =
    `https://boards-api.greenhouse.io/v1/boards/${company.atsSlug}/jobs` +
    (GREENHOUSE_LIST_WITH_CONTENT ? "?content=true" : "");
  const res = await fetchWithTimeout(url);
  if (!res.ok) return fetchGreenhouseHostedBoardJobs(company);

  const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
  const selected = (data.jobs || [])
    .map((job) => ({ job, priority: greenhouseDetailPriority(company, job) }))
    .filter((item) => item.priority !== null)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, GREENHOUSE_DETAIL_LIMIT);

  const details = await mapWithConcurrency(
    selected,
    GREENHOUSE_DETAIL_CONCURRENCY,
    async ({ job }) => fetchGreenhouseJobDetail(company, job),
  );

  // Greenhouse list rows include `first_published`, so they are safe fallback
  // rows when slow detail endpoints time out. Never fall back to `updated_at`.
  const normalized = details
    .map((job, index) => job || selected[index]?.job)
    .filter((job) => job?.first_published)
    .map((job) => normalizeGreenhouseJob(company, job));
  return normalized.length > 0 ? normalized : fetchGreenhouseHostedBoardJobs(company);
}

function normalizeAshbyJob(company, job) {
  const compensation = job.compensation;
  const salary =
    compensation?.min && compensation?.max
      ? `${compensation.currency || "$"}${compensation.min} - ${compensation.max}`
      : "";
  const locations = [
    ashbyLocationText(job.location),
    ...(Array.isArray(job.secondaryLocations)
      ? job.secondaryLocations.map(ashbyLocationText)
      : []),
  ].filter(Boolean);
  const workplaceType = safeText(job.workplaceType || "");
  const hasWorkplaceType = locations.some(
    (location) => normalizeTerm(location) === normalizeTerm(workplaceType),
  );
  if (workplaceType && !hasWorkplaceType) locations.push(workplaceType);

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

function ashbyLocationText(location) {
  if (!location) return "";
  if (typeof location === "string") return location;
  if (typeof location !== "object") return "";

  const postal = location.address?.postalAddress || {};
  return [
    location.location,
    location.name,
    location.city,
    location.region,
    location.country,
    postal.addressLocality,
    postal.addressRegion,
    postal.addressCountry,
  ]
    .map((part) => safeText(part))
    .filter(Boolean)
    .join(", ");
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

function cleanWorkableMarkdownCell(value = "") {
  const text = safeText(value, 1000)
    .replace(/\\\|/g, "|")
    .replace(/<br\s*\/?>/gi, " ");
  return text === "\u2014" ? "" : text;
}

function stripMarkdown(value = "", limit = 2400) {
  return safeText(
    String(value || "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`>#]/g, " ")
      .replace(/^-+\s*/gm, "")
      .replace(/\s+/g, " "),
    limit,
  );
}

function extractWorkableMarkdownLink(value = "") {
  const match = String(value || "").match(/\[[^\]]+\]\((https?:\/\/apply\.workable\.com\/[^)]+)\)/i);
  return match ? match[1] : "";
}

function extractWorkableJobId(value = "") {
  const text = String(value || "");
  try {
    const url = new URL(text);
    const match =
      url.pathname.match(/\/jobs\/view\/([^/.?#]+)/i) ||
      url.pathname.match(/\/j\/([^/.?#]+)/i);
    return match ? match[1] : "";
  } catch (_) {
    const match = text.match(/\/(?:jobs\/view|j)\/([^/.?#\s]+)/i);
    return match ? match[1] : "";
  }
}

function parseWorkableMarkdownRows(markdown = "") {
  const rows = [];

  for (const line of String(markdown || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || !trimmed.includes("[View](")) continue;

    const cells = trimmed
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map(cleanWorkableMarkdownCell);
    if (cells.length < 7) continue;

    const detailCell = cells.at(-1);
    const detailUrl = extractWorkableMarkdownLink(detailCell);
    if (!detailUrl) continue;

    rows.push({
      title: cleanWorkableMarkdownCell(cells.slice(0, -6).join("|")),
      department: cells.at(-6),
      location: cells.at(-5),
      workType: cells.at(-4),
      salary: cells.at(-3),
      posted: cells.at(-2),
      detailUrl,
      shortcode: extractWorkableJobId(detailUrl),
    });
  }

  return rows.filter((row) => row.title && row.detailUrl);
}

function normalizeWorkableMarkdownJob(company, row = {}) {
  const shortcode = row.shortcode || extractWorkableJobId(row.detailUrl) || stableJobId(company, row);
  const detailUrl = safeText(row.detailUrl, 600);
  return {
    id: `radar-workable-${company.atsSlug}-${shortcode}`,
    title: safeText(row.title),
    company: company.name,
    location: safeText(row.location || "Remote"),
    salary: safeText(row.salary),
    url: safeText(row.applyUrl || detailUrl.replace(/\.md(?=$|[?#])/, "") || company.careersUrl),
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(row.description || row.department || "", 2400),
    posted: safeText(row.posted, 80).slice(0, 10),
  };
}

function parseWorkableMarkdownDetail(company, markdown = "", detailUrl = "", fallback = {}) {
  const title = String(markdown || "").match(/^#\s+(.+)$/m)?.[1] || fallback.title || "";
  const meta = String(markdown || "").match(/^>\s+(.+)$/m)?.[1] || "";
  const posted = String(markdown || "").match(/\bPosted\s+(\d{4}-\d{2}-\d{2})\b/i)?.[1] || fallback.posted || "";
  const applyUrl = extractWorkableMarkdownLink(
    String(markdown || "").match(/## Apply[\s\S]*?(\[[^\]]+\]\([^)]+\))/i)?.[1] || "",
  );
  const description =
    String(markdown || "").match(/## Description\s+([\s\S]*?)(?:\n## |\n---|$)/i)?.[1] ||
    fallback.description ||
    "";
  const metaParts = meta
    .split(/\s+\u00b7\s+/)
    .map((part) => safeText(part))
    .filter(Boolean);
  const location = fallback.location || metaParts[1] || "";

  return normalizeWorkableMarkdownJob(company, {
    ...fallback,
    title,
    location,
    posted,
    detailUrl,
    applyUrl,
    description: stripMarkdown(description, 2400),
    shortcode: fallback.shortcode || extractWorkableJobId(detailUrl) || extractWorkableJobId(applyUrl),
  });
}

function workableSearchTermsFor(company = {}) {
  const configured = [
    ...(Array.isArray(company.workableSearchTerms) ? company.workableSearchTerms : []),
    ...(Array.isArray(company.exactRoleTitles) ? company.exactRoleTitles : []),
    ...(Array.isArray(company.sourceRoleTitles) ? company.sourceRoleTitles : []),
  ]
    .map((term) => safeText(term, 120))
    .filter(Boolean);

  if (configured.length) return [...new Set(configured)];
  if (!WORKABLE_MARKDOWN_FALLBACK) return [];

  return [
    "software engineer",
    "backend engineer",
    "frontend engineer",
    "full stack engineer",
    "sde",
    "developer",
  ];
}

function isWorkableMarkdownSearchCandidate(row = {}) {
  const title = normalizeTerm(row.title || "");
  const location = normalizeTerm(row.location || "");
  return hasAny(title, ENGINEERING_TERMS) && hasAny(location, LOCATION_ALLOW_TERMS);
}

async function fetchWorkableMarkdownDetail(company, row) {
  try {
    const res = await fetchWithTimeout(row.detailUrl, {
      headers: { Accept: "text/markdown,text/plain;q=0.9,*/*;q=0.8" },
    });
    if (!res.ok) return row.title ? normalizeWorkableMarkdownJob(company, row) : null;
    return parseWorkableMarkdownDetail(company, await res.text(), row.detailUrl, row);
  } catch (_) {
    return row.title ? normalizeWorkableMarkdownJob(company, row) : null;
  }
}

async function fetchWorkableMarkdownJobs(company) {
  const slug = safeText(company.atsSlug, 120);
  const terms = workableSearchTermsFor(company);
  const exactIds = Array.isArray(company.workableJobIds)
    ? company.workableJobIds.map((id) => safeText(id, 80)).filter(Boolean)
    : [];
  const rowsByUrl = new Map();

  for (const term of terms) {
    try {
      const url = new URL(`https://apply.workable.com/${slug}/jobs.md`);
      url.searchParams.set("query", term);
      url.searchParams.set("location[0][country]", "India");
      url.searchParams.set("workplace", "remote");
      const res = await fetchWithTimeout(url.toString(), {
        headers: { Accept: "text/markdown,text/plain;q=0.9,*/*;q=0.8" },
      });
      if (!res.ok) continue;
      for (const row of parseWorkableMarkdownRows(await res.text())) {
        if (isWorkableMarkdownSearchCandidate(row)) rowsByUrl.set(row.detailUrl, row);
      }
    } catch (_) {
      continue;
    }
  }

  for (const id of exactIds) {
    const detailUrl = `https://apply.workable.com/${slug}/jobs/view/${id}.md`;
    rowsByUrl.set(detailUrl, {
      title: "",
      location: "India (Remote)",
      posted: "",
      detailUrl,
      shortcode: id,
    });
  }

  const selectedRows = [...rowsByUrl.values()].slice(0, WORKABLE_MARKDOWN_DETAIL_LIMIT);
  const jobs = await Promise.all(selectedRows.map((row) => fetchWorkableMarkdownDetail(company, row)));
  return jobs.filter(Boolean);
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
    url: job.postingUrl || job.applyUrl || job.ref || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(job.jobAd?.sections?.jobDescription?.text || job.department?.label || "", 1800),
    posted: (job.releasedDate || job.createdOn || "").slice(0, 10),
  };
}

function parsePyjamaHrBoard(company = {}) {
  const slug = safeText(company.atsSlug || "", 120).replace(/^\/+|\/+$/g, "");
  if (!slug) return null;
  return {
    slug,
    boardUrl: `https://jobs.pyjamahr.com/${slug}`,
  };
}

function pyjamaHrJobUrl(company = {}, job = {}) {
  const board = parsePyjamaHrBoard(company);
  const slug = safeText(job.slug || job.jobSlug || "", 200).replace(/^\/+|\/+$/g, "");
  if (!board || !slug) return company.careersUrl || board?.boardUrl || "";
  return `https://jobs.pyjamahr.com/${board.slug}/${slug}`;
}

function normalizePyjamaHrJob(company, job) {
  const otherLocations = Array.isArray(job.other_locations)
    ? job.other_locations
        .map((location) =>
          typeof location === "string"
            ? location
            : [location.city, location.state, location.country, location.name]
                .filter(Boolean)
                .join(", "),
        )
        .filter(Boolean)
    : [];
  const workplace = safeText(job.workplace_type || (job.remote ? "REMOTE" : ""), 80);
  const location = [
    workplace,
    job.location,
    ...otherLocations,
    job.country,
  ]
    .map((value) => safeText(value, 160))
    .filter(Boolean)
    .join(", ");
  const experience =
    job.min_experience !== undefined || job.max_experience !== undefined
      ? `Experience: ${job.min_experience ?? ""} - ${job.max_experience ?? ""} years.`
      : "";
  const skills = Array.isArray(job.skill) && job.skill.length
    ? `Skills: ${job.skill.join(", ")}.`
    : "";
  const employmentType = job.job_type || job.employmentType || "";

  return {
    id: `radar-pyjamahr-${company.atsSlug}-${job.id || job.uuid || job.slug || stableJobId(company, job)}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(location || "India"),
    salary:
      job.min_salary || job.max_salary
        ? [job.currency, job.min_salary, job.max_salary].filter(Boolean).join(" ")
        : "",
    url: pyjamaHrJobUrl(company, job),
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(
      [
        stripHtml(job.description || ""),
        job.department_name,
        employmentType,
        experience,
        skills,
      ]
        .filter(Boolean)
        .join(" "),
      8000,
    ),
    posted: safeText(job.created_at || job.datePosted || "", 40).slice(0, 10),
  };
}

function extractPyjamaHrNextData(html = "") {
  const match = String(html || "").match(
    /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (!match?.[1]) return null;
  try {
    return JSON.parse(decodeHtmlEntities(match[1]));
  } catch (_error) {
    return null;
  }
}

function parsePyjamaHrJobSlugsFromHtml(company = {}, html = "") {
  const board = parsePyjamaHrBoard(company);
  if (!board) return [];
  const slugs = new Set();
  const pattern = new RegExp(
    `href=["']/+${board.slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/([^"'/?#]+)`,
    "gi",
  );
  for (const match of String(html || "").matchAll(pattern)) {
    const slug = safeText(decodeURIComponent(match[1] || ""), 200);
    if (slug && !["apply", "careers"].includes(slug.toLowerCase())) slugs.add(slug);
  }
  for (const slug of Array.isArray(company.pyjamaHrJobSlugs) ? company.pyjamaHrJobSlugs : []) {
    const normalized = safeText(slug, 200).replace(/^\/+|\/+$/g, "");
    if (normalized) slugs.add(normalized);
  }
  return [...slugs].slice(0, PYJAMAHR_DETAIL_LIMIT);
}

async function fetchPyjamaHrJobDetail(company, slug) {
  const board = parsePyjamaHrBoard(company);
  if (!board || !slug) return null;
  const url = `https://jobs.pyjamahr.com/${board.slug}/${slug}`;
  const res = await fetchWithTimeout(url, {
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
  });
  if (!res.ok) return null;
  const html = await res.text();
  const data = extractPyjamaHrNextData(html);
  const job = data?.props?.pageProps?.jobDetails || null;
  return job ? { ...job, slug } : null;
}

async function fetchPyjamaHrJobs(company) {
  const board = parsePyjamaHrBoard(company);
  if (!board) return [];
  const apiUrl = `${board.boardUrl.replace(/\/$/, "")}/../api/career/jobs/?company_slug=${encodeURIComponent(board.slug)}&page=1`;
  const jobs = [];

  try {
    const res = await fetchWithTimeout(new URL(apiUrl).toString(), {
      headers: {
        Accept: "application/json",
        Referer: board.boardUrl,
      },
    });
    if (res.ok) {
      const data = await readJson(res, `ProductCompanyRadar ${company.name}`);
      jobs.push(...(Array.isArray(data?.results) ? data.results : []));
    }
  } catch (_error) {
    // PyjamaHR's public API can redirect differently by runtime. The official
    // job detail pages remain the trustworthy fallback.
  }

  const boardRes = await fetchWithTimeout(board.boardUrl, {
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
  });
  const boardHtml = boardRes.ok ? await boardRes.text() : "";
  const detailSlugs = parsePyjamaHrJobSlugsFromHtml(company, boardHtml);
  const details = await Promise.all(detailSlugs.map((slug) => fetchPyjamaHrJobDetail(company, slug)));
  jobs.push(...details.filter(Boolean));

  const byId = new Map();
  for (const job of jobs) {
    const key = String(job.id || job.uuid || job.slug || job.title || "");
    if (!key) continue;
    const existing = byId.get(key);
    if (!existing || (!existing.slug && job.slug) || (!existing.description && job.description)) {
      byId.set(key, { ...existing, ...job });
    }
  }

  return [...byId.values()].map((job) => normalizePyjamaHrJob(company, job));
}

function isSmartRecruitersDetailCandidate(job = {}) {
  const location = normalizeTerm(
    [job.location?.city, job.location?.region, job.location?.country].filter(Boolean).join(" "),
  );

  return hasAny(location, LOCATION_ALLOW_TERMS);
}

async function fetchSmartRecruitersPostingDetail(company, job) {
  const postingId = job.id || job.uuid;
  if (!postingId) return job;

  const url = job.ref ||
    `https://api.smartrecruiters.com/v1/companies/${company.atsSlug}/postings/${postingId}`;
  const response = await fetchWithTimeout(url);
  if (!response.ok) return job;

  const detail = await readJson(response, `ProductCompanyRadar ${company.name}`);
  return {
    ...job,
    ...detail,
    location: detail.location || job.location,
    releasedDate: detail.releasedDate || job.releasedDate,
    ref: detail.ref || job.ref,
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

function decodeHtmlEntities(value = "") {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : "";
    })
    .replace(/&#(\d+);/g, (_, number) => {
      const codePoint = Number.parseInt(number, 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : "";
    });
}

function stripHtmlLong(value = "", max = 2400) {
  return safeText(decodeHtmlEntities(String(value).replace(/<[^>]*>/g, " ")), max);
}

function parseKulaBoard(company = {}) {
  const raw = safeText(company.atsSlug || company.careersUrl);
  if (!raw) return null;

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://careers.kula.ai/${raw}`);
    if (url.host !== "careers.kula.ai") return null;
    const [accountName] = url.pathname.split("/").filter(Boolean);
    if (!accountName) return null;
    return {
      accountName,
      jobsUrl: `https://careers.kula.ai/${accountName}`,
    };
  } catch (_) {
    const accountName = raw.replace(/^\/+|\/+$/g, "");
    if (!accountName || /[/?#]/.test(accountName)) return null;
    return {
      accountName,
      jobsUrl: `https://careers.kula.ai/${accountName}`,
    };
  }
}

function kulaJobIdFromUrl(value = "") {
  try {
    const url = new URL(value.startsWith("http") ? value : `https://careers.kula.ai${value}`);
    const parts = url.pathname.split("/").filter(Boolean);
    return safeText(parts[1] || "", 80);
  } catch (_) {
    const match = String(value || "").match(/\/[a-z0-9-]+\/(\d+)\/?/i);
    return safeText(match?.[1] || "", 80);
  }
}

function parseKulaJobLinks(company = {}, html = "", boardUrl = "") {
  const board = parseKulaBoard(company);
  if (!board) return [];

  const links = new Set();
  const baseUrl = boardUrl || board.jobsUrl;
  const content = String(html || "")
    .replace(/\\u002F/gi, "/")
    .replace(/&amp;/g, "&");
  const linkPattern = new RegExp(
    `href=["']((?:https://careers\\.kula\\.ai)?/${board.accountName}/\\d+/?(?:[?#][^"']*)?)["']`,
    "gi",
  );

  for (const match of content.matchAll(linkPattern)) {
    try {
      links.add(new URL(match[1], baseUrl).toString().replace(/\/$/, ""));
    } catch (_) {
      continue;
    }
  }

  for (const jobId of Array.isArray(company.kulaJobIds) ? company.kulaJobIds : []) {
    const id = safeText(jobId, 80);
    if (id) links.add(`https://careers.kula.ai/${board.accountName}/${id}`);
  }

  for (const url of Array.isArray(company.officialJobUrls) ? company.officialJobUrls : []) {
    const id = kulaJobIdFromUrl(safeText(url, 500));
    if (id) links.add(`https://careers.kula.ai/${board.accountName}/${id}`);
  }

  return [...links];
}

function extractHtmlMeta(html = "", key = "") {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<meta\\s+(?:name|property)=["']${escaped}["']\\s+content=["']([^"']*)["']`,
    "i",
  );
  return decodeHtmlText(pattern.exec(String(html || ""))?.[1] || "");
}

function decodeKulaNextPayload(html = "") {
  return decodeHtmlEntities(String(html || ""))
    .replace(/\\u003c/gi, "<")
    .replace(/\\u003e/gi, ">")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u002F/gi, "/")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, " ");
}

function extractKulaDescription(html = "", title = "") {
  const decoded = decodeKulaNextPayload(html);
  const anchors = [
    "Why this role exists",
    "About the job",
    "What you'll actually do",
    "What we're looking for",
  ].filter(Boolean);
  const anchorIndex = anchors
    .map((anchor) => decoded.lastIndexOf(anchor))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];

  if (anchorIndex >= 0) {
    return stripHtmlLong(decoded.slice(anchorIndex, anchorIndex + 9000), 8000);
  }

  const metaDescription = extractHtmlMeta(html, "description") ||
    extractHtmlMeta(html, "og:description");
  const selected = metaDescription ||
    (title ? `${title}. ${extractHtmlMeta(html, "job:location")}` : "");

  return stripHtmlLong(selected, 8000);
}

function parseKulaDetailJob(company = {}, html = "", url = "") {
  const title = extractHtmlMeta(html, "job:title") ||
    extractHtmlMeta(html, "og:title").replace(/\s+-\s+.+$/, "");
  if (!title) return null;

  const jobId = kulaJobIdFromUrl(url);
  const posted =
    safeText(company.kulaPostedDates?.[jobId] || company.kulaPostedDates?.[url] || "", 80);
  const workplace = extractHtmlMeta(html, "job:workplace");
  const location = [
    extractHtmlMeta(html, "job:location"),
    workplace && !/office/i.test(workplace) ? workplace : "",
  ]
    .filter(Boolean)
    .join(" / ");
  const employmentType = extractHtmlMeta(html, "job:employment_type")
    .replace(/_/g, " ");
  const description = extractKulaDescription(html, title);

  return {
    id: jobId || stableJobId(company, { title, url }),
    title,
    location: safeText(location || "Remote", 300),
    url,
    employmentType,
    description,
    posted,
  };
}

function normalizeKulaJob(company, job) {
  return {
    id: `radar-kula-${company.atsSlug}-${job.id}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.location || "Remote"),
    salary: "",
    url: job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(
      [
        job.description,
        job.employmentType ? `Employment type: ${job.employmentType}` : "",
      ]
        .filter(Boolean)
        .join(" "),
      8000,
    ),
    posted: safeText(job.posted).slice(0, 10),
  };
}

async function fetchKulaJobs(company) {
  const board = parseKulaBoard(company);
  if (!board) return [];

  const res = await fetchWithTimeout(board.jobsUrl, {
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
  });
  const html = res.ok ? await res.text() : "";
  const detailUrls = parseKulaJobLinks(company, html, board.jobsUrl).slice(0, KULA_DETAIL_LIMIT);
  const detailPages = await mapWithConcurrency(
    detailUrls,
    KULA_DETAIL_CONCURRENCY,
    async (url) => {
      try {
        const detailRes = await fetchWithTimeout(url, {
          headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
        });
        if (!detailRes.ok) return null;
        const detailHtml = await detailRes.text();
        return parseKulaDetailJob(company, detailHtml, detailRes.url || url);
      } catch (_) {
        return null;
      }
    },
  );

  return detailPages.filter(Boolean).map((job) => normalizeKulaJob(company, job));
}

function parseRipplingBoard(company = {}) {
  const raw = safeText(company.atsSlug || company.careersUrl);
  if (!raw) return null;

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://ats.rippling.com/${raw}/jobs`);
    if (url.host !== "ats.rippling.com") return null;
    const [slug] = url.pathname.split("/").filter(Boolean);
    if (!slug || slug === "jobs") return null;
    return {
      slug,
      jobsUrl: `https://ats.rippling.com/${slug}/jobs`,
    };
  } catch (_) {
    const slug = raw.replace(/^\/+|\/+$/g, "");
    if (!slug || /[/?#]/.test(slug)) return null;
    return {
      slug,
      jobsUrl: `https://ats.rippling.com/${slug}/jobs`,
    };
  }
}

function parseRipplingJobLinks(company = {}, html = "", boardUrl = "") {
  const board = parseRipplingBoard(company);
  if (!board) return [];

  const links = new Set();
  const baseUrl = boardUrl || board.jobsUrl;
  const content = String(html || "")
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&");
  const patterns = [
    /<a\b[^>]*href=["']([^"']*\/jobs\/[0-9a-f-]{12,}[^"']*)["'][^>]*>/gi,
    /https?:\/\/ats\.rippling\.com\/[^/\s"'<>]+\/jobs\/[0-9a-f-]{12,}[^)\s"'<>]*/gi,
  ];

  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) {
      const raw = match[1] || match[0];
      try {
        const url = new URL(raw, baseUrl);
        const [slug, jobsPath, id] = url.pathname.split("/").filter(Boolean);
        if (url.host !== "ats.rippling.com") continue;
        if (slug !== board.slug || jobsPath !== "jobs" || !id) continue;
        url.search = "";
        url.hash = "";
        links.add(url.toString());
      } catch (_) {
        continue;
      }
    }
  }

  return [...links];
}

function isRipplingNoiseLine(line = "") {
  const text = safeText(line, 300);
  if (!text) return true;
  if (/^image:/i.test(text)) return true;
  if (/^(apply now|view job|share on:?|terms of service|privacy|cookies|powered by rippling)$/i.test(text)) {
    return true;
  }
  if (/^\.(css|sc)-/i.test(text)) return true;
  if (text.length > 220 && /background-color|font:|border-radius|display:-webkit/i.test(text)) {
    return true;
  }
  return false;
}

function extractRipplingVisibleLines(html = "") {
  const text = decodeHtmlEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6]|section|article|ul|ol|header|footer|button)>/gi, "\n")
      .replace(/<[^>]+>/g, "\n"),
  );

  return text
    .split(/\r?\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => !isRipplingNoiseLine(line));
}

function extractRipplingTitle(html = "", lines = []) {
  const title =
    stripHtmlLong(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "", 180) ||
    stripHtmlLong(html.match(/<meta\b[^>]*(?:property|name)=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] || "", 180) ||
    stripHtmlLong(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "", 180) ||
    safeText(lines[0] || "", 180);
  return safeText(title.replace(/\s*\|\s*.+$/g, ""), 180);
}

function extractRipplingLocation(lines = []) {
  const locationPattern =
    /\b(remote\s*\(?india\)?|india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram|scottsdale|long beach|bellevue|california|az|wa|united states|usa)\b/i;
  const candidates = lines.filter((line) => line.length <= 140 && locationPattern.test(line));
  return safeText(candidates[candidates.length - 1] || "", 180);
}

function parseRipplingNextData(html = "") {
  const match = String(html || "").match(
    /<script id=["']__NEXT_DATA__["'] type=["']application\/json["']>([\s\S]*?)<\/script>/i,
  );
  if (!match) return null;

  try {
    return JSON.parse(decodeHtmlEntities(match[1]));
  } catch (_) {
    try {
      return JSON.parse(match[1]);
    } catch (_) {
      return null;
    }
  }
}

function findRipplingJobPostData(value) {
  if (!value || typeof value !== "object") return null;
  if (value.jobPost && typeof value.jobPost === "object" && value.jobPost.uuid) {
    return value.jobPost;
  }

  for (const child of Object.values(value)) {
    const result = findRipplingJobPostData(child);
    if (result) return result;
  }

  return null;
}

function extractRipplingJobPostData(html = "") {
  return findRipplingJobPostData(parseRipplingNextData(html));
}

function extractRipplingDescription(jobPost = {}, lines = []) {
  const sections = jobPost.description && typeof jobPost.description === "object"
    ? Object.values(jobPost.description)
    : [];
  const text = sections.length
    ? sections.map((section) => stripHtmlLong(section, 3000)).join(" ")
    : lines.join(" ");
  return safeText(text, 6000);
}

function normalizeRipplingJob(company, html = "", url = "") {
  const board = parseRipplingBoard(company);
  const jobPost = extractRipplingJobPostData(html) || {};
  const lines = extractRipplingVisibleLines(html);
  const title = safeText(jobPost.name || extractRipplingTitle(html, lines), 180);
  if (!title) return null;

  const id = safeText(
    jobPost.uuid ||
      url.match(/\/jobs\/([^/?#]+)/i)?.[1] ||
      title,
    120,
  );
  const location = Array.isArray(jobPost.workLocations) && jobPost.workLocations.length
    ? safeText(jobPost.workLocations.join(", "), 180)
    : extractRipplingLocation(lines);

  return {
    id: `radar-rippling-${board?.slug || company.name}-${id}`,
    title,
    company: company.name,
    location,
    salary: "",
    url: url || company.careersUrl || board?.jobsUrl || "",
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: extractRipplingDescription(jobPost, lines),
    posted: safeText(jobPost.createdOn || "").slice(0, 10),
  };
}

async function fetchRipplingJobs(company) {
  const board = parseRipplingBoard(company);
  if (!board) return [];

  const res = await fetchWithTimeout(board.jobsUrl, {
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
  });
  if (!res.ok) return [];

  const html = await res.text();
  const detailUrls = parseRipplingJobLinks(company, html, res.url || board.jobsUrl)
    .slice(0, RIPPLING_DETAIL_LIMIT);
  const details = await mapWithConcurrency(
    detailUrls,
    RIPPLING_DETAIL_CONCURRENCY,
    async (url) => {
      const detailRes = await fetchWithTimeout(url, {
        headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      });
      if (!detailRes.ok) return null;
      const detailHtml = await detailRes.text();
      return normalizeRipplingJob(company, detailHtml, detailRes.url || url);
    },
  );

  return details.filter(Boolean);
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
  const jobId = job.jobReqId || job.bulletFields?.[0] || externalPath || job.title;
  const location = safeText(job.location || job.locationsText || "Remote");

  return {
    id: `radar-workday-${board?.tenant || company.name}-${jobId}`,
    title: safeText(job.title),
    company: company.name,
    location,
    salary: "",
    url: job.externalUrl || (externalPath ? `${origin}${externalPath}` : company.careersUrl),
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(
      [job.jobDescription, job.description, job.title, location, job.postedOn]
        .filter(Boolean)
        .join(" - "),
      8000,
    ),
    posted: safeText(job.postedOn || job.posted || job.startDate),
  };
}

function workdayDetailPriority(company, job = {}) {
  const normalized = normalizeWorkdayJob(company, job);
  const title = normalizeTerm(normalized.title);
  const text = normalizeTerm(`${normalized.title} ${normalized.location} ${normalized.description}`);

  if (!hasAny(title, RADAR_ROLE_TERMS) && !hasAny(text, RADAR_ROLE_TERMS)) return null;
  if (hasAny(title, REJECT_TERMS)) return null;

  if (INDIA_LOCATION_PATTERN.test(text)) return 0;

  if (
    company.remotePolicy === "india_or_global_ok" &&
    OPEN_REMOTE_PATTERN.test(text) &&
    !FOREIGN_REMOTE_PATTERN.test(text)
  ) {
    return 1;
  }

  if (company.indiaHiring === "verified" && /\b\d+\s+locations?\b/i.test(normalized.location)) {
    return 2;
  }

  return null;
}

async function fetchWorkdayJobDetail(company, board, job) {
  const externalPath = safeText(job.externalPath);
  if (!externalPath) return job;

  try {
    const url = `https://${board.host}/wday/cxs/${board.tenant}/${board.site}${externalPath}`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: { Accept: "application/json" },
      },
      WORKDAY_DETAIL_TIMEOUT,
    );
    if (!res.ok) return job;

    const data = await readJson(res, `ProductCompanyRadar ${company.name} Workday detail`);
    const info = data?.jobPostingInfo;
    if (!info) return job;

    return {
      ...job,
      title: info.title || job.title,
      jobDescription: info.jobDescription || job.jobDescription,
      location: info.location || job.location,
      locationsText: info.location || info.locationsText || job.locationsText,
      postedOn: info.postedOn || info.posted || job.postedOn,
      posted: info.posted || job.posted,
      startDate: info.startDate || job.startDate,
      jobReqId: info.jobReqId || job.jobReqId,
      externalUrl: info.externalUrl || job.externalUrl,
    };
  } catch (_) {
    return job;
  }
}

function parseOracleCloudBoard(atsSlug = "") {
  const raw = safeText(atsSlug);
  if (!raw) return null;

  if (raw.includes("|")) {
    const [host, siteNumber = "CX"] = raw.split("|").map((part) => part.trim()).filter(Boolean);
    if (host) {
      return {
        host: host.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        siteNumber,
      };
    }
  }

  try {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    if (!url.host.endsWith(".oraclecloud.com")) return null;
    const siteNumber =
      url.pathname.match(/\/sites\/([^/\s?#]+)/i)?.[1] ||
      url.search.match(/siteNumber=([^,&]+)/i)?.[1] ||
      "CX";
    return {
      host: url.host,
      siteNumber: decodeURIComponent(siteNumber),
    };
  } catch (_) {
    return null;
  }
}

function formatOracleCloudLocation(job = {}) {
  const locations = [
    job.PrimaryLocation,
    job.WorkLocation,
    job.WorkLocationName,
    job.PrimaryLocationCountry === "IN" && !safeText(job.PrimaryLocation).includes("India")
      ? "India"
      : "",
    job.WorkplaceType,
  ]
    .map((value) => safeText(value))
    .filter(Boolean);
  return [...new Set(locations)].join(", ") || "Remote";
}

function normalizeOracleCloudJob(company, job) {
  const board = parseOracleCloudBoard(company.atsSlug);
  const host = board?.host || company.name;
  const siteNumber = board?.siteNumber || "CX";
  const jobId = safeText(job.Id || job.RequisitionId || job.Title);
  const origin = board ? `https://${board.host}` : company.careersUrl;
  const description = [
    job.ShortDescriptionStr,
    job.ExternalResponsibilitiesStr,
    job.ExternalQualificationsStr,
    job.JobFamily ? `Job family: ${job.JobFamily}` : "",
    job.JobFunction ? `Job function: ${job.JobFunction}` : "",
    job.WorkerType ? `Worker type: ${job.WorkerType}` : "",
    job.JobSchedule ? `Schedule: ${job.JobSchedule}` : "",
    job.Department ? `Department: ${job.Department}` : "",
    job.Organization ? `Organization: ${job.Organization}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    id: `radar-oracle-cloud-${host}-${jobId}`,
    title: safeText(job.Title),
    company: company.name,
    location: formatOracleCloudLocation(job),
    salary: "",
    url: jobId
      ? `${origin}/hcmUI/CandidateExperience/en/sites/${siteNumber}/job/${jobId}`
      : company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(description, 1800),
    posted: safeText(job.PostedDate || job.PostingStartDate || "").slice(0, 10),
  };
}

async function fetchWorkdaySearch(company, board, searchText) {
  try {
    const url = `https://${board.host}/wday/cxs/${board.tenant}/${board.site}/jobs`;
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          limit: WORKDAY_SEARCH_LIMIT,
          offset: 0,
          searchText,
        }),
      },
      WORKDAY_SEARCH_TIMEOUT,
    );
    if (!res.ok) return [];
    const data = await readJson(
      res,
      `ProductCompanyRadar ${company.name} Workday search ${searchText || "all"}`,
    );
    return Array.isArray(data?.jobPostings) ? data.jobPostings : [];
  } catch (_) {
    return [];
  }
}

async function fetchWorkdayJobs(company) {
  const board = parseWorkdayBoard(company.atsSlug);
  if (!board) return [];

  const jobMap = new Map();
  const searchedTerms = [...new Set(WORKDAY_SEARCH_TERMS.map((term) => safeText(term)))];

  const searchResults = await mapWithConcurrency(
    searchedTerms,
    WORKDAY_SEARCH_CONCURRENCY,
    async (searchText) => ({
      searchText,
      jobs: await fetchWorkdaySearch(company, board, searchText),
    }),
  );

  for (const result of searchResults) {
    const jobs = result.jobs || [];
    for (const job of jobs) {
      const key =
        safeText(job.externalPath) ||
        safeText(job.id) ||
        safeText(`${job.title}-${job.locationsText}-${job.postedOn}`);
      if (key && !jobMap.has(key)) {
        jobMap.set(key, job);
      }
    }
  }

  const jobs = [...jobMap.values()];
  const selected = jobs
    .map((job) => ({ job, priority: workdayDetailPriority(company, job) }))
    .filter((item) => item.priority !== null)
    .sort((left, right) => left.priority - right.priority)
    .slice(0, WORKDAY_DETAIL_LIMIT);
  const selectedKeys = new Set(
    selected.map(({ job }) => safeText(job.externalPath) || safeText(job.id) || safeText(job.title)),
  );
  const detailJobs = await mapWithConcurrency(
    selected,
    WORKDAY_DETAIL_CONCURRENCY,
    async ({ job }) => fetchWorkdayJobDetail(company, board, job),
  );
  const detailsByKey = new Map(
    detailJobs.map((job) => [
      safeText(job.externalPath) || safeText(job.id) || safeText(job.title),
      job,
    ]),
  );

  return jobs.map((job) => {
    const key = safeText(job.externalPath) || safeText(job.id) || safeText(job.title);
    if (selectedKeys.has(key) && detailsByKey.has(key)) {
      return normalizeWorkdayJob(company, detailsByKey.get(key));
    }
    return normalizeWorkdayJob(company, job);
  });
}

async function fetchOracleCloudSearch(company, board, searchText) {
  const finder = `findReqs;siteNumber=${encodeURIComponent(board.siteNumber)},keyword=${encodeURIComponent(searchText)}`;
  const url =
    `https://${board.host}/hcmRestApi/resources/11.13.18.05/recruitingCEJobRequisitions` +
    `?onlyData=true&expand=requisitionList&limit=${ORACLE_CLOUD_SEARCH_LIMIT}&finder=${finder}`;
  const res = await fetchWithTimeout(url, {
    headers: { Accept: "application/json" },
  }, ORACLE_CLOUD_SEARCH_TIMEOUT);
  if (!res.ok) return [];
  const data = await readJson(
    res,
    `ProductCompanyRadar ${company.name} Oracle Cloud search ${searchText}`,
  );
  return (data?.items || []).flatMap((item) =>
    Array.isArray(item?.requisitionList) ? item.requisitionList : [],
  );
}

async function fetchOracleCloudJobs(company) {
  const board = parseOracleCloudBoard(company.atsSlug || company.careersUrl);
  if (!board) return [];

  const jobMap = new Map();
  const searchedTerms = [...new Set(ORACLE_CLOUD_SEARCH_TERMS.map((term) => safeText(term)))];

  const searchResults = await Promise.allSettled(
    searchedTerms.map(async (searchText) => ({
      searchText,
      jobs: await fetchOracleCloudSearch(company, board, searchText),
    })),
  );

  for (const result of searchResults) {
    if (result.status === "rejected") {
      console.warn(`ProductCompanyRadar ${company.name} Oracle Cloud search failed: ${result.reason.message}`);
      continue;
    }

    const jobs = result.value.jobs || [];
    for (const job of jobs) {
      const key =
        safeText(job.Id) ||
        safeText(job.RequisitionId) ||
        safeText(`${job.Title}-${job.PrimaryLocation}-${job.PostedDate}`);
      if (key && !jobMap.has(key)) {
        jobMap.set(key, job);
      }
    }
  }

  return [...jobMap.values()].map((job) => normalizeOracleCloudJob(company, job));
}

function normalizeOfficialJsonLdJob(company, job) {
  return {
    id: `radar-official-jsonld-${stableJobId(company, job)}`,
    title: safeText(job.title),
    company: company.name,
    location: safeText(job.location || "Remote"),
    salary: "",
    url: job.url || company.careersUrl,
    source: "ProductCompanyRadar",
    company_registry_status: company.registryStatus,
    company_india_hiring: company.indiaHiring,
    company_remote_policy: company.remotePolicy,
    india_hiring_verified: company.indiaHiring === "verified",
    description: safeText(
      [
        job.description,
        job.employmentType ? `Employment type: ${job.employmentType}` : "",
      ]
        .filter(Boolean)
        .join(" "),
      2400,
    ),
    posted: safeText(job.datePosted || job.firstSeen || job.discoveredAt).slice(0, 10),
    freshness_kind: job.datePosted ? "posted" : "first_seen",
  };
}

function staticEvidenceMatches(html = "", job = {}) {
  const haystack = safeText(html, 2000000).toLowerCase();
  const evidenceTerms = [
    job.title,
    ...(Array.isArray(job.requiredEvidence) ? job.requiredEvidence : []),
  ]
    .map((term) => safeText(term, 160).toLowerCase())
    .filter(Boolean);

  return evidenceTerms.every((term) => haystack.includes(term));
}

async function fetchConfiguredOfficialJobs(company) {
  const configuredJobs = Array.isArray(company.officialStaticJobs)
    ? company.officialStaticJobs
    : [];
  if (!configuredJobs.length) return [];

  const baseUrl = company.careersUrl || company.atsSlug;
  const jobs = [];

  for (const configuredJob of configuredJobs.slice(0, OFFICIAL_JSONLD_DETAIL_LIMIT)) {
    const url = toOfficialUrl(configuredJob.url, baseUrl, company);
    const title = safeText(configuredJob.title, 300);
    const datePosted = safeText(
      configuredJob.posted || configuredJob.datePosted,
      80,
    );
    const firstSeen = safeText(configuredJob.firstSeen || configuredJob.discoveredAt, 80);
    if (!url || !title || (!datePosted && !firstSeen)) continue;

    const freshnessProbe = {
      datePosted,
      firstSeen,
      validThrough: safeText(configuredJob.validThrough, 80),
    };
    if (!isFreshJobPosting(freshnessProbe, CONFIG.PREVIEW_MAX_JOB_AGE_DAYS * 24)) {
      continue;
    }

    try {
      const res = await fetchWithTimeout(url, {
        headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      });
      if (!res.ok) continue;

      const html = await res.text();
      if (!staticEvidenceMatches(html, configuredJob)) continue;

      jobs.push({
        identifier: configuredJob.identifier || url,
        title,
        location: safeText(configuredJob.location || "Remote", 300),
        url,
        datePosted,
        firstSeen,
        validThrough: safeText(configuredJob.validThrough, 80),
        employmentType: safeText(configuredJob.employmentType, 120),
        description: safeText(
          [
            configuredJob.description,
            configuredJob.freshnessEvidence
              ? `Freshness evidence: ${configuredJob.freshnessEvidence}`
              : "",
            configuredJob.sourceEvidence
              ? `Official source evidence: ${configuredJob.sourceEvidence}`
              : "",
          ]
            .filter(Boolean)
            .join(" "),
          2400,
        ),
      });
    } catch (_) {
      continue;
    }
  }

  return jobs;
}

async function readOfficialJsonLdPage(company, url, allowPageUrlFallback = false) {
  const res = await fetchWithTimeout(url, {
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
  });
  if (!res.ok) return { jobs: [], links: [] };

  const html = await res.text();
  return {
    jobs: extractJobPostings(html, res.url || url, company, { allowPageUrlFallback }),
    links: extractOfficialJobLinks(html, res.url || url, company, OFFICIAL_JSONLD_DETAIL_LIMIT),
  };
}

async function fetchOfficialJsonLdJobs(company) {
  const indexUrl = company.careersUrl || company.atsSlug;
  if (!indexUrl) return [];

  const index = await readOfficialJsonLdPage(company, indexUrl);
  const configuredDetails = Array.isArray(company.officialJobUrls) ? company.officialJobUrls : [];
  const detailUrls = [...new Set([...configuredDetails, ...index.links])]
    .slice(0, OFFICIAL_JSONLD_DETAIL_LIMIT);
  const detailPages = await Promise.all(
    detailUrls.map((url) => readOfficialJsonLdPage(company, url, true)),
  );
  const jobsByUrl = new Map();

  const configuredJobs = await fetchConfiguredOfficialJobs(company);

  for (const job of [
    ...index.jobs,
    ...detailPages.flatMap((page) => page.jobs),
    ...configuredJobs,
  ]) {
    if (!job.url || !isFreshJobPosting(job, CONFIG.PREVIEW_MAX_JOB_AGE_DAYS * 24)) continue;
    jobsByUrl.set(job.url, job);
  }

  return [...jobsByUrl.values()].map((job) => normalizeOfficialJsonLdJob(company, job));
}

async function fetchCompanyJobs(company) {
  if (
    (!company.atsSlug && company.atsType !== "official_jsonld") ||
    company.atsType === "unknown" ||
    company.atsType === "custom"
  ) {
    return [];
  }

  if (company.atsType === "official_jsonld") {
    return fetchOfficialJsonLdJobs(company);
  }

  if (company.atsType === "greenhouse") {
    return fetchGreenhouseJobs(company);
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
    const data = res.ok ? await readJson(res, `ProductCompanyRadar ${company.name}`) : null;
    const accountJobs = (data?.results || []).map((job) => normalizeWorkableJob(company, job));
    const markdownJobs = await fetchWorkableMarkdownJobs(company);
    const byKey = new Map();
    for (const job of [...accountJobs, ...markdownJobs]) {
      const key = job.id || job.url || `${job.title}-${job.location}`;
      if (key && !byKey.has(key)) byKey.set(key, job);
    }
    return [...byKey.values()];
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
    const eligibleDetails = postings
      .filter(isSmartRecruitersDetailCandidate)
      .slice(0, SMARTRECRUITERS_DETAIL_LIMIT);
    const detailedPostings = await Promise.all(
      eligibleDetails.map((job) => fetchSmartRecruitersPostingDetail(company, job)),
    );
    const detailsById = new Map(
      detailedPostings.map((job) => [String(job.id || job.uuid), job]),
    );

    const enrichedPostings = postings.map((job) =>
      detailsById.get(String(job.id || job.uuid)) || job,
    );
    return enrichedPostings.map((job) => normalizeSmartRecruitersJob(company, job));
  }

  if (company.atsType === "pyjamahr") {
    return fetchPyjamaHrJobs(company);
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

  if (company.atsType === "kula") {
    return fetchKulaJobs(company);
  }

  if (company.atsType === "rippling") {
    return fetchRipplingJobs(company);
  }

  if (company.atsType === "workday") {
    return fetchWorkdayJobs(company);
  }

  if (company.atsType === "oracle_cloud") {
    return fetchOracleCloudJobs(company);
  }

  return [];
}

async function fetchCompanyJobsWithinTimeout(company, timeoutMs) {
  let timeoutId;
  try {
    return await Promise.race([
      fetchCompanyJobs(company),
      new Promise((resolve) => {
        timeoutId = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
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
  const concurrency = Number(options.concurrency || process.env.RADAR_COMPANY_CONCURRENCY || RADAR_COMPANY_CONCURRENCY);
  const companyTimeoutMs = Number(
    options.companyTimeoutMs || process.env.RADAR_COMPANY_TIMEOUT_MS || RADAR_COMPANY_TIMEOUT_MS,
  );
  const results = await mapWithConcurrency(companies, concurrency, async (company) => {
    try {
      const companyJobs = await fetchCompanyJobsWithinTimeout(company, companyTimeoutMs);
      if (!Array.isArray(companyJobs)) {
        console.error(`ProductCompanyRadar ${company.name} timed out after ${companyTimeoutMs}ms`);
        return { active: false, jobs: [] };
      }
      const filtered = companyJobs.filter(isRadarCandidate);

      return {
        active: companyJobs.length > 0,
        jobs: filtered,
      };
    } catch (err) {
      console.error(`ProductCompanyRadar ${company.name} failed:`, err.message);
      return { active: false, jobs: [] };
    } finally {
      await sleep(200);
    }
  });

  let activeCompaniesCount = 0;
  for (const result of results) {
    if (result.active) activeCompaniesCount += 1;
    jobs.push(...result.jobs);
  }

  console.log(
    `ProductCompanyRadar: ${jobs.length} jobs from ${activeCompaniesCount}/${companies.length} companies (offset=${companyOffset}, total=${eligibleCompanies.length}, concurrency=${concurrency})`,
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
  normalizeGreenhouseJob,
  normalizeAshbyJob,
  normalizeOracleCloudJob,
  normalizeKulaJob,
  normalizePyjamaHrJob,
  normalizeRipplingJob,
  parseGreenhouseHostedBoardJobs,
  parseKulaJobLinks,
  parseRipplingJobLinks,
  greenhouseDetailPriority,
  isRadarCandidate,
  isStartupRadarCompany,
};
