# Supply Memory

Generated: 2026-09-05T08:03:27.854Z
Memory: data\supply-memory\state.json

## Rule

Report-only supply memory. It persists discovery state, hiring surfaces, signals, and fingerprints; it does not edit ProductCompanyRadar, write job_cache, or send Telegram.

## Summary

- Companies: 628 (+0)
- Hiring surfaces: 405 (+0)
- Verified surfaces: 248
- Candidate surfaces: 132
- Checked/never-checked surfaces: 389/16
- Surface tiers A/B/C: 222/51/132
- Producing surfaces: 198
- Pending-resolution companies: 418
- Raw job signals: 487 (+0)
- Job fingerprints: 14763

## Ingested

- ProductCompanyRadar companies: 217
- ProductCompanyRadar surfaces: 203
- Tavily rows remembered: 46
- Tavily promote candidates in latest report: 7

## Next Due Surfaces

- Honeywell | oracle_cloud | verified | tier=A score=1832 | last=2026-09-04T17:45:24.383Z | https://ibqbjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Honeywell
- Nike | workday | verified | tier=A score=1186 | last=2026-09-04T17:46:15.614Z | https://nike.wd1.myworkdayjobs.com/nke
- Supabase | ashby | verified | tier=A score=1128 | last=2026-09-04T17:46:43.556Z | https://supabase.com/careers
- Vertiv Group | oracle_cloud | verified | tier=A score=904 | last=2026-09-04T17:44:22.994Z | https://www.vertiv.com/en-in/about/career-center
- Mem0 | ashby | verified | tier=A score=880 | last=2026-09-04T17:47:14.856Z | https://mem0.ai/careers
- Emerson | oracle_cloud | verified | tier=A score=862 | last=2026-09-04T17:46:04.243Z | https://hdjq.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1
- GoKwik | keka | verified | tier=A score=728 | last=2026-09-04T17:47:57.219Z | https://www.gokwik.co/careers
- NielsenIQ | smartrecruiters | verified | tier=A score=716 | last=2026-09-04T17:47:04.504Z | https://nielseniq.com/global/en/careers/careers-in-india
- Netomi | lever | verified | tier=A score=676 | last=2026-09-04T17:54:33.543Z | https://jobs.lever.co/netomi/bed4b390-8100-4bef-99c2-e9eb84ba9cd7/apply
- Soulside AI | ashby | verified | tier=A score=586 | last=2026-09-04T17:54:38.850Z | https://jobs.ashbyhq.com/Soulside%20AI/041401b5-bd04-4c78-aff4-4b713c3627ae
- American Express | oracle_cloud | verified | tier=A score=558 | last=2026-09-04T17:45:44.451Z | https://egug.fa.us2.oraclecloud.com
- Crop.photo | official_jsonld | verified | tier=A score=558 | last=2026-09-04T17:54:39.648Z | https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo
- Micron | workday | verified | tier=A score=544 | last=2026-09-04T17:44:40.870Z | https://micron.wd1.myworkdayjobs.com/External
- Sarvam AI | ashby | verified | tier=A score=536 | last=2026-09-04T17:47:31.498Z | https://www.sarvam.ai/careers
- Light & Wonder | workday | verified | tier=A score=510 | last=2026-09-04T17:46:27.274Z | https://lnw.wd5.myworkdayjobs.com/LightWonderExternalCareers
- JumpCloud | lever | verified | tier=A score=506 | last=2026-09-04T17:52:31.220Z | https://jobs.lever.co/jumpcloud?department=Engineering
- Pitney Bowes | workday | verified | tier=A score=488 | last=2026-09-04T17:46:51.000Z | https://pitneybowes.wd1.myworkdayjobs.com
- SaaS Labs | kula | verified | tier=A score=460 | last=2026-09-04T17:46:18.554Z | https://careers.kula.ai/saas-labs
- Finastra Technology | workday | verified | tier=A score=458 | last=2026-09-04T17:47:04.490Z | https://finastra.wd3.myworkdayjobs.com
- Meraki-Labs | ashby | verified | tier=A score=438 | last=2026-09-04T17:49:30.231Z | https://jobs.ashbyhq.com/Meraki-Labs

## Pending Company Resolution

- Couchbase | candidate | product_company_radar_registry
- HashiCorp | candidate | product_company_radar_registry
- ServiceNow | candidate | product_company_radar_registry
- Zapier | candidate | product_company_radar_registry
- Akamai | candidate | product_company_radar_registry
- Avalara | candidate | product_company_radar_registry
- Dropbox | candidate | product_company_radar_registry
- Egnyte | candidate | product_company_radar_registry
- HubSpot | candidate | product_company_radar_registry
- Indeed | candidate | product_company_radar_registry
- Nutanix | candidate | product_company_radar_registry
- Palo Alto Networks | candidate | product_company_radar_registry, verified-platform-company-inbox.json
- Rapid7 | candidate | product_company_radar_registry
- SentinelOne | candidate | product_company_radar_registry
- Shopify | candidate | product_company_radar_registry
- Snowflake | candidate | product_company_radar_registry
- Zoom | candidate | product_company_radar_registry
- Atlan | candidate | product_company_radar_registry
- Baseten | candidate | product_company_radar_registry
- Chargebee | candidate | product_company_radar_registry

## Next Move

- Run `npm.cmd run supply:fresh:diff` to crawl due official surfaces and detect first-seen fresh jobs.
- Run `npm.cmd run supply:fresh:radar` to run wide open-web discovery, ingest it, then crawl the due memory surfaces.
- Keep discovery report-only until strong matches are proven by official source plus existing gates.
