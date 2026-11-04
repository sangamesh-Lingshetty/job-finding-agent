"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { chooseBackend } = require("../lib/store");

const ENV = { SUPABASE_DB_URL: "postgresql://x@host:6543/postgres", TURSO_DATABASE_URL: "libsql://t" };

test("the commands that pass the local database still use Supabase when it is configured", () => {
  // run.js opens the store with { db }: that is only the local fallback.
  assert.equal(chooseBackend({ db: {} }, ENV).backend, "postgres");
  assert.equal(chooseBackend({}, ENV).backend, "postgres");
});

test("Supabase beats Turso, Turso beats the local file", () => {
  assert.equal(chooseBackend({}, { TURSO_DATABASE_URL: "libsql://t" }).backend, "turso");
  assert.equal(chooseBackend({ db: {} }, {}).backend, "local");
});

test("a backend named in options is never overridden by the environment", () => {
  assert.equal(chooseBackend({ url: "file:/tmp/x.db" }, ENV).backend, "turso");
  assert.equal(chooseBackend({ pgUrl: "postgresql://y@h/p", pgSchema: "t" }, {}).backend, "postgres");
  assert.equal(chooseBackend({ url: undefined, pgUrl: undefined }, ENV).backend, "local");
});
