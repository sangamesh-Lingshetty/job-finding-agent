const test = require("node:test");
const assert = require("node:assert/strict");

// A fake Supabase Auth: no network, no real accounts.
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.ADMIN_EMAILS = "boss@example.com";
const accounts = require("../lib/accounts");

const calls = [];
let respond = () => ({ status: 200, body: {} });
global.fetch = async (url, init = {}) => {
  const call = { url: String(url), method: init.method || "GET", headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined };
  calls.push(call);
  const { status, body } = respond(call);
  return { ok: status < 400, status, json: async () => body };
};
const req = (cookies = "") => ({ headers: { cookie: cookies } });
const session = { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: { id: "u-1", email: "a@example.com" } };

test("sign up checks the email and password before calling Supabase", async () => {
  calls.length = 0;
  await assert.rejects(accounts.signUp({ email: "nope", password: "longenough" }), /doesn't look right/);
  await assert.rejects(accounts.signUp({ email: "a@example.com", password: "short" }), /at least 8/);
  assert.equal(calls.length, 0);
});

test("sign up: logged in straight away, or asked to confirm by email", async () => {
  respond = () => ({ status: 200, body: session });
  const now = await accounts.signUp({ email: " A@Example.com ", password: "longenough", redirectTo: "https://site.example/" });
  assert.equal(now.user.id, "u-1");
  assert.equal(calls.at(-1).body.email, "a@example.com", "email is trimmed and lower-cased");
  assert.match(calls.at(-1).url, /redirect_to=https%3A%2F%2Fsite\.example%2F/);
  respond = () => ({ status: 200, body: { id: "u-2", email: "b@example.com" } });
  assert.deepEqual(await accounts.signUp({ email: "b@example.com", password: "longenough" }), { confirm: true });
});

test("Supabase errors come back in plain words", async () => {
  respond = () => ({ status: 400, body: { error_description: "Invalid login credentials" } });
  await assert.rejects(accounts.logIn({ email: "a@example.com", password: "wrongpass" }), /don't match/);
  respond = () => ({ status: 422, body: { msg: "User already registered" } });
  await assert.rejects(accounts.signUp({ email: "a@example.com", password: "longenough" }), /Log in instead/);
  respond = () => ({ status: 429, body: { msg: "Email rate limit exceeded" } });
  await assert.rejects(accounts.logIn({ email: "a@example.com", password: "x" }), (error) => error.status === 429);
});

test("session cookies are HttpOnly, Secure, SameSite=Lax; logging out clears them", () => {
  const [access, refresh] = accounts.sessionCookies(session);
  for (const cookie of [access, refresh]) {
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Lax/);
  }
  assert.match(access, /^nx_at=at-1;.*Max-Age=3600/);
  assert.match(refresh, /^nx_rt=rt-1;.*Max-Age=2592000/);
  assert.ok(accounts.clearedCookies().every((cookie) => /Max-Age=0/.test(cookie)));
});

test("who is asking: the access cookie is checked once, then cached", async () => {
  calls.length = 0;
  respond = (call) => (call.url.endsWith("/user") && call.headers.Authorization === "Bearer at-good" ? { status: 200, body: { id: "u-1", email: "a@example.com" } } : { status: 401, body: {} });
  assert.equal((await accounts.currentUser(req("nx_at=at-good"))).user.id, "u-1");
  assert.equal((await accounts.currentUser(req("nx_at=at-good"))).user.id, "u-1");
  assert.equal(calls.length, 1, "second check comes from the cache");
  assert.equal((await accounts.currentUser(req())).user, null);
});

test("an expired access cookie is refreshed; a dead refresh cookie logs you out", async () => {
  respond = (call) => {
    if (call.url.endsWith("/user")) return { status: 401, body: {} };
    if (call.url.includes("grant_type=refresh_token")) return call.body.refresh_token === "rt-good" ? { status: 200, body: { ...session, access_token: "at-new" } } : { status: 400, body: {} };
    return { status: 500, body: {} };
  };
  const refreshed = await accounts.currentUser(req("nx_at=at-expired; nx_rt=rt-good"));
  assert.equal(refreshed.user.id, "u-1");
  assert.match(refreshed.cookies[0], /^nx_at=at-new;/);
  const dead = await accounts.currentUser(req("nx_at=at-expired2; nx_rt=rt-dead"));
  assert.equal(dead.user, null);
  assert.ok(dead.cookies.every((cookie) => /Max-Age=0/.test(cookie)));
});

test("deleting an account uses the server-only key; admins come from ADMIN_EMAILS", async () => {
  calls.length = 0;
  respond = () => ({ status: 200, body: {} });
  await accounts.deleteAuthUser("u-1");
  assert.equal(calls[0].method, "DELETE");
  assert.match(calls[0].url, /\/admin\/users\/u-1$/);
  assert.equal(calls[0].headers.apikey, "service-key");
  assert.equal(accounts.isAdmin({ email: "Boss@Example.com" }), true);
  assert.equal(accounts.isAdmin({ email: "a@example.com" }), false);
});

test("Google sign-in: the button asks Supabase if Google is on, and the link sends people there and back", async () => {
  calls.length = 0;
  respond = () => ({ status: 200, body: { external: { google: true, github: false } } });
  assert.equal(await accounts.googleEnabled(), true);
  assert.equal(await accounts.googleEnabled(), true);
  assert.equal(calls.filter((call) => call.url.endsWith("/auth/v1/settings")).length, 1, "remembered, not asked every time");
  const url = new URL(accounts.googleUrl("https://nextjoboffer.vercel.app/"));
  assert.equal(url.origin + url.pathname, "https://example.supabase.co/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "google");
  assert.equal(url.searchParams.get("redirect_to"), "https://nextjoboffer.vercel.app/");
});
