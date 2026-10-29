# NextOffer Agent

A personal job agent for India-based software engineers. It reads ~33,000 company job boards
directly (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Workday, Oracle Cloud,
Keka, Darwinbox, plus Amazon, Microsoft and Google career sites), keeps the listings that are
India-located or remote, and ranks them against your profile: remote roles open to India, and
hybrid/onsite roles in the cities you choose. Every job links to the company's own apply page.

```
npm install
cp agent/profile.example.json agent/profile.json   # then edit it
node agent/run.js daily                            # crawl due boards, rank, write the digest
node agent/run.js serve                            # open http://localhost:4321
```

Requires Node.js 22.5+ (uses the built-in `node:sqlite`). No paid services are needed.

## Layout

```
agent/
  run.js               CLI: daily | boards | crawl | rank | serve | find | why | status
  run-daily.cmd        Windows Task Scheduler launcher
  profile.example.json Profile template (your copy, profile.json, is git-ignored)
  boards.extra.json    Company boards added by hand or with `find`
  lib/                 Crawler, adapters, location/role classifiers, ranking, digest
  lib/legacy/          Reused parts of the v1 engine (Keka/Oracle adapters, years parser)
  seeds/               Company seed lists imported into the board registry
  test/                Tests (`npm test` or `node --test agent/test/*.test.js`)
  data/, out/          Local database and digests (git-ignored)
```

See [agent/README.md](agent/README.md) for the full guide (profile fields, commands, scheduling,
optional free AI check and Telegram) and [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for the
architecture, decisions and roadmap.
