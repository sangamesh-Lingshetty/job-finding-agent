# Supply Memory

Generated: 2026-08-25T18:00:09.703Z
Memory: data\supply-memory\state.json

## Rule

Report-only supply memory. It persists discovery state, hiring surfaces, signals, and fingerprints; it does not edit ProductCompanyRadar, write job_cache, or send Telegram.

## Summary

- Companies: 507 (+0)
- Hiring surfaces: 382 (+0)
- Verified surfaces: 240
- Candidate surfaces: 132
- Checked/never-checked surfaces: 322/60
- Surface tiers A/B/C: 219/31/132
- Producing surfaces: 194
- Pending-resolution companies: 325
- Raw job signals: 257 (+0)
- Job fingerprints: 10222

## Ingested

- ProductCompanyRadar companies: 217
- ProductCompanyRadar surfaces: 203
- Tavily rows remembered: 0
- Tavily promote candidates in latest report: 0

## Next Due Surfaces

- Honeywell | oracle_cloud | verified | tier=A score=662 | last=2026-08-23T15:32:46.812Z | https://ibqbjb.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/Honeywell
- Nike | workday | verified | tier=A score=556 | last=2026-08-23T15:32:46.966Z | https://nike.wd1.myworkdayjobs.com/nke
- SaaS Labs | kula | verified | tier=A score=482 | last=2026-08-24T19:46:12.055Z | https://careers.kula.ai/saas-labs
- Emerson | oracle_cloud | verified | tier=A score=432 | last=2026-08-23T15:32:46.977Z | https://hdjq.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1
- Sarvam AI | ashby | verified | tier=A score=406 | last=2026-08-23T15:32:51.123Z | https://www.sarvam.ai/careers
- BrowserStack | workday | verified | tier=A score=378 | last=2026-08-23T15:32:46.982Z | https://www.browserstack.com/careers
- Pitney Bowes | workday | verified | tier=A score=354 | last=2026-08-23T15:33:06.112Z | https://pitneybowes.wd1.myworkdayjobs.com
- American Express | oracle_cloud | verified | tier=A score=338 | last=2026-08-23T15:33:08.943Z | https://egug.fa.us2.oraclecloud.com
- GitLab | greenhouse | verified | tier=A score=324 | last=2026-08-23T15:33:04.297Z | https://about.gitlab.com/jobs/all-jobs
- Paytm | lever | verified | tier=A score=320 | last=2026-08-23T15:32:53.240Z | https://paytm.com/careers
- JumpCloud | lever | verified | tier=A score=315 | last=2026-08-24T19:46:10.437Z | https://jobs.lever.co/jumpcloud?department=Engineering
- JPMorgan Chase | oracle_cloud | verified | tier=A score=314 | last=2026-08-23T15:32:56.476Z | https://careers.jpmorgan.com/global/en/home
- Vertiv Group | oracle_cloud | verified | tier=A score=314 | last=2026-08-23T15:32:57.898Z | https://www.vertiv.com/en-in/about/career-center
- NielsenIQ | smartrecruiters | verified | tier=A score=296 | last=2026-08-23T15:33:02.211Z | https://nielseniq.com/global/en/careers/careers-in-india
- Finastra Technology | workday | verified | tier=A score=288 | last=2026-08-23T15:33:10.931Z | https://finastra.wd3.myworkdayjobs.com
- Crop.photo | official_jsonld | verified | tier=A score=275 | last=2026-08-24T19:46:16.064Z | https://jobs.workable.com/view/8FzS4a98SSwnRumnrqap9j/remote-software-developer-in-india-at-crop.photo
- Light & Wonder | workday | verified | tier=A score=270 | last=2026-08-23T15:33:24.333Z | https://lnw.wd5.myworkdayjobs.com/LightWonderExternalCareers
- Maersk | workday | verified | tier=A score=250 | last=2026-08-23T15:33:38.325Z | https://maersk.wd3.myworkdayjobs.com/Maersk_Manual
- Skylo | ashby | verified | tier=A score=242 | last=2026-08-23T15:33:23.132Z | https://www.skylo.tech/careers
- GoKwik | keka | verified | tier=A score=237 | last=2026-08-23T15:33:25.913Z | https://www.gokwik.co/careers

## Pending Company Resolution

- Atlassian | candidate | product_company_radar_registry
- Automattic | candidate | product_company_radar_registry
- Couchbase | candidate | product_company_radar_registry
- Freshworks | candidate | product_company_radar_registry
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

## Next Move

- Run `npm.cmd run supply:fresh:diff` to crawl due official surfaces and detect first-seen fresh jobs.
- Run `npm.cmd run supply:fresh:radar` to run wide open-web discovery, ingest it, then crawl the due memory surfaces.
- Keep discovery report-only until strong matches are proven by official source plus existing gates.
