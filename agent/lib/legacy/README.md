# Legacy v1 engine (kept on purpose)

These files are the parts of the original NextOffer v1 engine that the agent still uses.
They were moved here unchanged when the rest of v1 was removed.

| File | Used for |
| --- | --- |
| `sources/productCompanyRadar.js` | Keka and Oracle Cloud adapters (`fetchCompanyJobs`) and the v1 company watchlist imported into the board registry |
| `jobEngine.js` | `extractRequiredYears` (years-of-experience parser), plus helpers the radar needs |
| `companyRegistry.js` | Config required by `jobEngine.js` |
| `sources/officialCareersJsonLd.js` | JSON-LD career page parsing required by the radar |

Most of `jobEngine.js` (v1 scoring, decision queues) is no longer called. The intended cleanup is
to port `extractRequiredYears` and the Keka/Oracle adapters into `agent/lib/` and delete this
folder; until then, do not edit these files except to fix agent-visible bugs.
