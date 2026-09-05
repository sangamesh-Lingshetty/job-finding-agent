# Supply Control Plane Sync

Generated: 2026-09-05T08:04:58.725Z

## Rule

Mirrors existing supply memory into Supabase control-plane tables. It does not send Telegram, does not write raw platform jobs into job_cache, and does not change ProductCompanyRadar.

## Summary

- Write DB: no
- Supabase configured: yes
- Memory companies/surfaces/fingerprints: 628/405/14782
- Payload companies: 628
- Payload surfaces: 405
- Payload producer scores: 405
- Payload fingerprints: 14782
- Payload discovered jobs: 15269
- Payload job verdicts: 14782
- Payload crawl runs: 50
- Payload resolution queue rows: 487
- Skipped reason: dry_run

## Tables


## Next Move

- Apply `SUPABASE_SUPPLY_CONTROL_PLANE_SCHEMA.sql` in Supabase.
- Run this command in dry-run mode first.
- Enable `SUPPLY_CONTROL_PLANE_SYNC_WRITE=1` only after the schema exists.
- Keep delivery on the current path until DB mirror counts match the JSON/report counts.
