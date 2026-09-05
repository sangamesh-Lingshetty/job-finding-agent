# Strong Match Score Audit

Report-only score audit. It does not change scoring, preview delivery, job_cache, Telegram, or producer promotion.

Generated: 2026-09-05T10:08:36.537Z
Input: reports\producer-growth-crawl-diff-latest.json

## Meaning

`score >= 80` is an internal ranking score, not an 80% placement chance.

This report splits current `>=80` strong matches into:

- Opportunity Quality: freshness + source + location
- Profile Fit: role + skills + experience + early-career evidence

## Summary

- Audited strong matches: 11
- Overall >=80: 11
- Great profile fit: 0
- Moderate profile fit: 1
- Weak profile fit: 10
- Quality-carried >=80: 11
- >=80 with weak/open experience: 8
- >=80 with weak early-career evidence: 10

## Max Raw Points

```text
Opportunity Quality max: 62
Profile Fit max:          83
Raw total max:           145
Displayed final:         clamp/cap to 100, then location caps may apply
```

## Audited Jobs

| Decision | Company | Title | Reported | Opportunity | Profile | Experience | Flags |
| --- | --- | --- | ---: | ---: | ---: | --- | --- |
| SKIP | Honeywell | Advanced Software Engr | 86 | 71 | 14 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT, PROFILE_REJECT |
| SKIP | Honeywell | Advanced Software Engr | 86 | 71 | 14 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT, PROFILE_REJECT |
| SKIP | Honeywell | Advanced Software Engr | 86 | 71 | 14 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT, PROFILE_REJECT |
| WATCH | HackerRank | Customer Experience Engineer, L1 | 86 | 71 | 29 | 0-4 fit | OVERALL_80_PROFILE_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | Emerson | Software Developer-Backend | 86 | 90 | 51 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | HackerRank | Software Development Engineer in Test II | 86 | 71 | 51 | 0-4 fit | OVERALL_80_PROFILE_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | Supabase | Software Engineer - Branching | 84 | 74 | 55 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | Cursor | Software Engineer, User Operations | 84 | 74 | 55 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | Emerson | Software Engineer | 82 | 68 | 55 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | Emerson | Software Engineer | 82 | 68 | 55 | open level | OVERALL_80_PROFILE_WEAK, EXPERIENCE_OPEN_LEVEL_OR_WEAK, LOW_EARLY_CAREER_EVIDENCE, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |
| WATCH | American Express | Software Engineer II | 86 | 71 | 70 | 0-4 fit | OVERALL_80_PROFILE_WEAK, NOT_REMOTE_PRIMARY, COMPACT_ROW_SKILL_SCORE_MAY_UNDERCOUNT |

## Brutal Read

- Some `>=80` jobs are being carried by source/location/freshness quality more than personal fit.
- Do not change delivery from this report alone; use it to decide the next scoring refactor.
- The next product wording should move toward `Great opportunity + profile fit`, not a single magic score.

