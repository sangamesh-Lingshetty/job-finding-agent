# Junior Producer Verify

Generated: 2026-08-02T15:06:00.703Z

## Input Leads

1. Phenom
2. Light & Wonder
3. Capgemini
4. Amazon
5. Vertiv Group
6. Align Technology
7. veralto
8. Upland Software
9. American Express
10. London Stock Exchange Group
11. Maersk
12. KLA
13. Pitney Bowes
14. Finastra Technology
15. The Walt Disney Company

## Verification Summary

- keep_watch_candidate_junior: 3
- keep_watch_candidate: 1
- watch_candidate: 1
- reject_no_strict_india_jobs: 1
- reject_no_verified_direct_source: 9

## Candidate Seed Output

- Candidate rows: 3
- File: D:\job hunting agent\data\company-seeds\junior-producer-direct-ats-candidates.json

1. American Express: oracle_cloud:egug.fa.us2.oraclecloud.com|CX
2. Finastra Technology: workday:finastra.wd3.myworkdayjobs.com|finastra|finc
3. Pitney Bowes: workday:pitneybowes.wd1.myworkdayjobs.com|pitneybowes|pbcareers

## Top Verification Results

- [keep_watch_candidate_junior] Finastra Technology: direct=61, strictIndia=20, freshStrict=14, 0-4=7, fresh0-4=3
  - ATS: workday:finastra.wd3.myworkdayjobs.com|finastra|finc jobs=61
  - 0-4 sample: Associate Software Engineer | Pune | Posted 1d ago
  - 0-4 sample: Technical QA Automation Engineer | Bengaluru | Posted 2d ago
- [keep_watch_candidate_junior] Vertiv Group: direct=105, strictIndia=29, freshStrict=9, 0-4=7, fresh0-4=1
  - ATS: oracle_cloud:egup.fa.us2.oraclecloud.com|CX jobs=105
  - 0-4 sample: Associate Engineer Software | Pune, India | Posted 22d ago
  - 0-4 sample: Engineer I Test Engineering | Pune, India | Posted 17d ago
- [keep_watch_candidate_junior] American Express: direct=75, strictIndia=8, freshStrict=6, 0-4=2, fresh0-4=1
  - ATS: oracle_cloud:egug.fa.us2.oraclecloud.com|CX jobs=75
  - 0-4 sample: Software Engineer II | Bengaluru, KA, India, Hybrid | Posted 5d ago
  - 0-4 sample: Pipeline - Future Software Engineer Opportunity, Enterprise Technology Services (ETS) | Gurugram, HR, India, Hybrid | Posted 19d ago
- [keep_watch_candidate] Light & Wonder: direct=49, strictIndia=6, freshStrict=3, 0-4=1, fresh0-4=0
  - ATS: workday:lnw.wd5.myworkdayjobs.com|lnw|lightwonderexternalcareers jobs=49
  - 0-4 sample: Associate QA Engineer, Math | Bangalore, India | Posted 29d ago
- [watch_candidate] Pitney Bowes: direct=33, strictIndia=8, freshStrict=3, 0-4=0, fresh0-4=0
  - ATS: workday:pitneybowes.wd1.myworkdayjobs.com|pitneybowes|pbcareers jobs=33
- [reject_no_strict_india_jobs] Amazon: direct=3, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
  - ATS: personio:amazon.jobs.personio.de jobs=3
- [reject_no_verified_direct_source] Phenom: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
- [reject_no_verified_direct_source] Capgemini: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
- [reject_no_verified_direct_source] Align Technology: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
- [reject_no_verified_direct_source] veralto: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
- [reject_no_verified_direct_source] Upland Software: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0
- [reject_no_verified_direct_source] London Stock Exchange Group: direct=0, strictIndia=0, freshStrict=0, 0-4=0, fresh0-4=0

## Rule

- Do not promote raw web leads.
- Promote only verified direct ATS companies with India/Remote or India office roles.
- For the 0-4 lane, require junior, graduate, associate, SDE I, Software Engineer I, Engineer I, or explicit 0-4 YOE proof.
- Use the candidate file as scout input, not as automatic production promotion.

