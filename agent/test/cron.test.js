const test = require("node:test");
const assert = require("node:assert/strict");

const { createCron } = require("../../deploy/vercel/api/cron");

// GitHub, faked: the daily runs it knows about, and the dispatches it received.
function github(runs = []) {
  const dispatched = [];
  const fetchImpl = async (url, options = {}) => {
    if (url.endsWith("/runs?per_page=10")) return { ok: true, status: 200, json: async () => ({ workflow_runs: runs }) };
    if (url.endsWith("/dispatches") && options.method === "POST") {
      dispatched.push(JSON.parse(options.body));
      return { ok: true, status: 204 };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchImpl, dispatched };
}

async function call(handler, headers = {}) {
  const res = { statusCode: 0, body: "", setHeader() {}, end(text) { this.body = String(text); } };
  await handler({ headers }, res);
  return res;
}

function withEnv(env, fn) {
  const saved = {};
  for (const key of Object.keys(env)) {
    saved[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

const NOW = Date.parse("2026-11-19T01:00:00Z");
const BASE = { GITHUB_DISPATCH_TOKEN: "test-token", GITHUB_REPOSITORY: "me/repo", GITHUB_REF_NAME: undefined };

test("cron: without CRON_SECRET, Vercel's scheduler starts the day's run; anyone else is refused", () =>
  withEnv({ ...BASE, CRON_SECRET: undefined }, async () => {
    const gh = github();
    const handler = createCron({ fetchImpl: gh.fetchImpl, now: () => NOW });
    assert.equal((await call(handler, { "user-agent": "curl/8.0" })).statusCode, 403);
    const res = await call(handler, { "user-agent": "vercel-cron/1.0" });
    assert.deepEqual([res.statusCode, res.body], [200, "Daily run started"]);
    assert.deepEqual(gh.dispatched, [{ ref: "main", inputs: { notify: "true", deploy: "true" } }]);
  }));

test("cron: with CRON_SECRET set, only the secret works (the user agent alone doesn't)", () =>
  withEnv({ ...BASE, CRON_SECRET: "s3cret-value" }, async () => {
    const gh = github();
    const handler = createCron({ fetchImpl: gh.fetchImpl, now: () => NOW });
    assert.equal((await call(handler, { "user-agent": "vercel-cron/1.0" })).statusCode, 403);
    assert.equal((await call(handler, { authorization: "Bearer wrong" })).statusCode, 403);
    assert.equal((await call(handler, { authorization: "Bearer s3cret-value" })).statusCode, 200);
    assert.equal(gh.dispatched.length, 1);
  }));

test("cron: a late-night backup run belongs to yesterday and never blocks this morning's", () =>
  withEnv({ ...BASE, CRON_SECRET: undefined }, async () => {
    const agent = { "user-agent": "vercel-cron/1.0" };
    // 23:38 IST the evening before, seven hours ago (the real 1 Dec 2026 case).
    let gh = github([{ created_at: "2026-11-18T18:08:00Z", status: "completed", conclusion: "success" }]);
    let res = await call(createCron({ fetchImpl: gh.fetchImpl, now: () => NOW }), agent);
    assert.equal(res.body, "Daily run started");
    // A run that finished after 05:00 IST today does count.
    gh = github([{ created_at: "2026-11-19T00:00:00Z", status: "completed", conclusion: "success" }]);
    res = await call(createCron({ fetchImpl: gh.fetchImpl, now: () => NOW }), agent);
    assert.match(res.body, /already started/);
    assert.equal(gh.dispatched.length, 0);
  }));

test("cron: one run a day, so a repeated call doesn't start another", () =>
  withEnv({ ...BASE, CRON_SECRET: undefined }, async () => {
    const agent = { "user-agent": "vercel-cron/1.0" };
    // Started three hours ago, still running: nothing new.
    let gh = github([{ created_at: "2026-11-18T22:00:00Z", status: "in_progress", conclusion: null }]);
    let res = await call(createCron({ fetchImpl: gh.fetchImpl, now: () => NOW }), agent);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /already started/);
    assert.equal(gh.dispatched.length, 0);
    // Yesterday's afternoon run (over 12 hours ago) and a failed one an hour ago don't count.
    gh = github([
      { created_at: "2026-11-18T09:14:03Z", status: "completed", conclusion: "success" },
      { created_at: "2026-11-19T00:00:00Z", status: "completed", conclusion: "failure" },
    ]);
    res = await call(createCron({ fetchImpl: gh.fetchImpl, now: () => NOW }), agent);
    assert.equal(res.body, "Daily run started");
    assert.equal(gh.dispatched.length, 1);
  }));
