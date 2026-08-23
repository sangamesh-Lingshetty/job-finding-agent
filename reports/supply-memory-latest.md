# Supply Memory

Generated: 2026-08-23T10:26:25.411Z
Memory: data\supply-memory\state.json

## Rule

Report-only supply memory. It persists discovery state, hiring surfaces, signals, and fingerprints; it does not edit ProductCompanyRadar, write job_cache, or send Telegram.

## Summary

- Companies: 425 (+0)
- Hiring surfaces: 290 (+0)
- Verified surfaces: 129
- Candidate surfaces: 121
- Pending-resolution companies: 258
- Raw job signals: 257 (+0)
- Job fingerprints: 2355

## Ingested

- ProductCompanyRadar companies: 212
- ProductCompanyRadar surfaces: 198
- Tavily rows remembered: 42
- Tavily promote candidates in latest report: 4

## Next Due Surfaces

- CertifyOS | ashby | verified | last=never | https://www.certifyos.com/company/careers
- ClickHouse | greenhouse | verified | last=never | https://clickhouse.com/company/careers
- Cloudflare | greenhouse | verified | last=never | https://www.cloudflare.com/careers/jobs
- CloudSEK | greenhouse | verified | last=never | https://www.cloudsek.com/careers
- CodeVector | official_jsonld | verified | last=never | https://www.codevector.in/careers
- Coinbase | greenhouse | verified | last=never | https://www.coinbase.com/careers/positions
- Comprinno | keka | verified | last=never | https://comprinno.net/careers
- CrowdStrike | workday | verified | last=never | https://crowdstrike.wd5.myworkdayjobs.com/crowdstrikecareers
- Cyberhaven | ashby | verified | last=never | https://www.cyberhaven.com/company/careers
- Datadog | greenhouse | verified | last=never | https://careers.datadoghq.com/
- Drivetrain | lever | verified | last=never | https://www.drivetrain.ai/careers
- Druva | greenhouse | verified | last=never | https://www.druva.com/about/careers
- Ecolab.Wd1.Myworkdayjobs.Com | workday | verified | last=never | https://ecolab.wd1.myworkdayjobs.com
- Elastic | greenhouse | verified | last=never | https://www.elastic.co/careers
- Emergence Software | ashby | verified | last=never | https://jobs.ashbyhq.com/emergence
- Emerson | oracle_cloud | verified | last=never | https://hdjq.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1
- Endpoint Clinical | lever | verified | last=never | https://www.endpointclinical.com/careers
- Everis | ashby | verified | last=never | https://jobs.ashbyhq.com/everis/11609271-e3db-4894-a003-2f3cbd067878
- Finastra Technology | workday | verified | last=never | https://finastra.wd3.myworkdayjobs.com
- Five9 | greenhouse | verified | last=never | https://www.five9.com/about/careers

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
- Salesforce | candidate | product_company_radar_registry
- SentinelOne | candidate | product_company_radar_registry
- Shopify | candidate | product_company_radar_registry
- Snowflake | candidate | product_company_radar_registry

## Next Move

- Run `npm.cmd run supply:fresh:diff` to crawl due official surfaces and detect first-seen fresh jobs.
- Run `npm.cmd run supply:fresh:radar` to run wide open-web discovery, ingest it, then crawl the due memory surfaces.
- Keep discovery report-only until strong matches are proven by official source plus existing gates.
