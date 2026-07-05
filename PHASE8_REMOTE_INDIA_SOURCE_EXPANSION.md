# Phase 8: Remote India Source Expansion

Goal: grow Remote India supply without turning NextOffer into another scraper.

The product lane is now:

- Remote India only
- Any experience
- Engineering, AI/ML, Sales, Business Development, Marketing, and Growth
- Direct ATS/company-first supply whenever possible

## Hard Rules

- Seed companies are not trusted by default.
- API jobs are not sent directly to users.
- A company can graduate only after ATS verification and Remote India evidence.
- Plain India office jobs do not count unless remote work is confirmed.
- Global remote jobs count only when India eligibility is verified or the company has India hiring proof.

## What Changed

`data/company-seeds/india-product-companies.txt` now has a Phase 8 candidate block across:

- India SaaS/product companies
- India fintech/product companies
- India AI/security companies
- India consumer and edtech product companies
- Global remote/product companies that may hire from India
- Devtools, data, and infra companies

These are candidates, not production sources.

## Active India-Only Backup Sources

- RemotiveIndia
- TheMuseIndia
- AdzunaIndia

These sources are allowed only as India-filtered backup volume. Generic global versions stay out of the active product path unless a source-quality report proves they produce trusted Remote India jobs.

Audit-only:

- HimalayasIndia returned `raw=0` in report-only mode, so it is not active in preview or alerts.

## ATS Expansion Rule

ProductCompanyRadar now supports these ATS fetchers:

- Greenhouse
- Ashby
- Lever
- Workable
- Recruitee
- SmartRecruiters

Do not add an ATS as a broad source. Add company slugs only after the verifier proves the slug works, the company has India hiring signal, and the jobs survive the Remote India cache gate.

## Audit Commands

Seed summary:

```powershell
node scripts\seed-company-registry.js
```

Verify ATS for seed candidates in slices:

```powershell
$env:REGISTRY_SOURCE="seeds"
$env:COMPANY_LIMIT="25"
$env:COMPANY_OFFSET="0"
$env:REPORT_PATH="reports\phase8-ats-seeds-0-25.json"
node scripts\verify-company-ats.js
```

Promotion audit after ATS verification:

```powershell
$env:REGISTRY_SOURCE="seeds"
$env:COMPANY_LIMIT="25"
$env:COMPANY_OFFSET="0"
$env:REPORT_PATH="reports\phase8-registry-promotion-0-25.json"
node scripts\audit-registry-promotion.js
```

Supply channel audit by lane:

```powershell
$env:AUDIT_CHANNELS="productCompanyRadar,adzunaIndia,jooble,findWork"
$env:AUDIT_QUERY_LIMIT="2"
node scripts\audit-supply-channels.js
```

Direct ATS radar audit in slices:

```powershell
$env:AUDIT_CHANNELS="productCompanyRadar"
$env:RADAR_INCLUDE_UNPROVEN="1"
$env:RADAR_PRIORITY_LIMIT="3"
$env:RADAR_COMPANY_OFFSET="80"
$env:RADAR_COMPANY_LIMIT="10"
$env:RADAR_FETCH_TIMEOUT="6000"
node scripts\audit-supply-channels.js
```

Cache warmer source-quality report without writing cache:

```powershell
$env:WARM_REPORT_ONLY="1"
$env:WARM_INPUT="radar"
$env:RADAR_INCLUDE_UNPROVEN="1"
$env:RADAR_PRIORITY_LIMIT="3"
$env:RADAR_COMPANY_OFFSET="80"
$env:RADAR_COMPANY_LIMIT="10"
$env:RADAR_FETCH_TIMEOUT="6000"
node scripts\warm-strict-india-cache.js
```

Only run real cache writes after the report shows useful sendable/strong supply:

```powershell
$env:WARM_REPORT_ONLY="0"
$env:WARM_INPUT="radar"
node scripts\warm-strict-india-cache.js
```

## Graduation Rule

Promote to `keep_watch` only when a company has:

- clean ATS access,
- relevant role supply,
- explicit Remote India verified jobs or verified India hiring plus global/remote eligibility,
- direct apply links,
- low staffing/services/training noise.

`no_restriction_remote` jobs can be sent to users, but they do not count as company-registry proof by themselves.

Everything else stays `candidate`, `watch`, `needs_ats`, `fix_ats`, or `remove_mvp`.
