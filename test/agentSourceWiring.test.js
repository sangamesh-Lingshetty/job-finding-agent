const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const AGENT_PATH = path.join(process.cwd(), "agent.js");

test("scheduled Telegram agent uses the shared India-first source engine", () => {
  const source = fs.readFileSync(AGENT_PATH, "utf8");
  const fetchAllJobsMatch = source.match(
    /async function fetchAllJobs\(users = \[\]\) \{[\s\S]*?\n\}/,
  );

  assert.ok(fetchAllJobsMatch, "fetchAllJobs function should exist");
  assert.match(
    source,
    /fetchIndiaFirstJobs:\s*fetchSharedIndiaFirstJobs/,
    "agent.js should import fetchIndiaFirstJobs from the shared source package",
  );
  assert.match(
    fetchAllJobsMatch[0],
    /return fetchSharedIndiaFirstJobs\(users\);/,
    "Telegram delivery should call the shared source engine",
  );
  assert.doesNotMatch(
    fetchAllJobsMatch[0],
    /runSource\("ProductCompanyRadar"|Promise\.all\(\[/,
    "Telegram delivery should not maintain a separate stale source list",
  );
});
