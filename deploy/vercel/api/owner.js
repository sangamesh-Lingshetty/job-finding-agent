"use strict";

// Everyone's own pages on the live site, behind their account: today's list,
// Applied/Saved/Hidden, Tracker, Auto-apply. The same API the laptop serves
// (lib/applyApi.js), scoped to the signed-in person's Supabase user id.
//
// Vercel environment variables (Settings -> Environment Variables):
//   SUPABASE_URL, SUPABASE_ANON_KEY       accounts (lib/accounts.js)
//   SUPABASE_SERVICE_ROLE_KEY             server-only; account deletion
//   SUPABASE_DB_URL                       everyone's data (Transaction pooler link)
//   ADMIN_EMAILS                          who sees the admin view
//   GITHUB_DISPATCH_TOKEN, GITHUB_REPOSITORY   Apply now (lib/applyApi.js)
//   TELEGRAM_TOKEN                        Telegram link + test alert (lib/alerts.js)
//   AGENT_EMAIL_USER, AGENT_EMAIL_APP_PASSWORD   the test email

const accounts = require("../lib/accounts");
const { adminOverview } = require("../lib/admin");
const { rememberAccount } = require("../lib/alerts");
const { rateLimiter } = require("../lib/api");
const { createOwnerApi } = require("../lib/applyApi");
const { deleteUserData, openStore } = require("../lib/store");
const { SECURITY_HEADERS, loadPool, parsedBody, sendJson } = require("./_shared");

// Per address: sign-up and log-in tries. Enough for typos, useless for guessing.
const attempts = rateLimiter(20);

let store = null;
let handle = null;
async function ownerApi() {
  if (handle) return { handle, store };
  if (!process.env.SUPABASE_DB_URL && !process.env.TURSO_DATABASE_URL) throw Object.assign(new Error("The database isn't connected yet: add SUPABASE_DB_URL in Vercel."), { status: 503 });
  store = await openStore();
  // The job pool is large: load it only when something needs it (matching a
  // resume, looking up a job), never for ordinary page loads.
  handle = createOwnerApi(store, { poolLoader: () => loadPool().pool, canFill: false, log: console.log });
  return { handle, store };
}

const publicUser = (user) => (user ? { id: user.id, email: user.email } : null);

module.exports = async function owner(req, res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  // vercel.json rewrites /api/<route>?x=y to /api/owner?route=<route>&x=y.
  const url = new URL(req.url, "http://local");
  const route = url.searchParams.get("route") || "";
  url.searchParams.delete("route");
  const query = url.searchParams.toString();
  // Every change must be JSON: a form on another site can't send JSON without
  // the browser asking this site first. Checked before Vercel's body parsing,
  // which would otherwise happily read a form post.
  if (req.method === "POST" && !/^application\/json/i.test(String(req.headers["content-type"] || ""))) {
    return sendJson(res, 415, { error: "Send JSON." });
  }
  const body = parsedBody(req);
  if (body === null) return sendJson(res, 400, { error: "Invalid JSON." });
  const reply = (status, payload, cookies) => {
    if (cookies?.length) res.setHeader("Set-Cookie", cookies);
    return sendJson(res, status, payload);
  };
  const fail = (error) => reply(error.status || 500, { error: error.status ? error.message : "Something went wrong. Please try again." });
  if (!accounts.configured()) return reply(503, { error: "Accounts aren't set up yet: add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel." });
  const client = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";

  try {
    if (route === "session") {
      const { user, cookies } = await accounts.currentUser(req);
      return reply(200, { user: publicUser(user), admin: accounts.isAdmin(user), google: await accounts.googleEnabled() }, cookies);
    }
    if (route === "google" && req.method === "GET") {
      // Off in Supabase: back to the login page, which says so.
      const origin = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
      res.statusCode = 302;
      res.setHeader("Location", (await accounts.googleEnabled()) ? accounts.googleUrl(`${origin}/`) : "/#/login");
      res.setHeader("Cache-Control", "no-store");
      return res.end();
    }
    if (route === "signup" && req.method === "POST") {
      if (!attempts(client)) return reply(429, { error: "Too many tries. Wait a while and try again." });
      if (body.consent !== true) return reply(400, { error: "Please agree to how your data is used (see Privacy) to create an account." });
      const origin = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
      const result = await accounts.signUp({ email: body.email, password: body.password, redirectTo: `${origin}/` });
      if (result.confirm) return reply(200, { confirm: true });
      return reply(200, { user: publicUser(result.user) }, accounts.sessionCookies(result.session));
    }
    if (route === "login" && req.method === "POST") {
      if (!attempts(client)) return reply(429, { error: "Too many tries. Wait a while and try again." });
      const { session, user } = await accounts.logIn({ email: body.email, password: body.password });
      return reply(200, { user: publicUser(user) }, accounts.sessionCookies(session));
    }
    if (route === "adopt" && req.method === "POST") {
      const { user, cookies } = await accounts.adoptSession(body);
      return reply(200, { user: publicUser(user) }, cookies);
    }
    if (route === "logout" && req.method === "POST") return reply(200, { ok: true }, await accounts.logOut(req));

    const { user, cookies } = await accounts.currentUser(req);
    if (cookies?.length) res.setHeader("Set-Cookie", cookies);
    if (!user) return sendJson(res, 401, { error: "Log in first." });

    if (route === "account/delete" && req.method === "POST") {
      if (body.confirm !== "DELETE") return sendJson(res, 400, { error: 'Type DELETE to confirm.' });
      const { store: db } = await ownerApi();
      await deleteUserData(db, user.id);
      await accounts.deleteAuthUser(user.id);
      return reply(200, { ok: true }, accounts.clearedCookies());
    }

    if (route === "admin/stats" && req.method === "GET") {
      // Only the operator; everyone else gets the same answer as a missing page.
      if (!accounts.isAdmin(user)) return sendJson(res, 404, { error: "Not found" });
      return sendJson(res, 200, await adminOverview((await ownerApi()).store));
    }

    req.url = `/api/${route}${query ? `?${query}` : ""}`;
    req.parsedBody = body;
    const { handle: api, store: db } = await ownerApi();
    // Alerts go to the address they signed up with.
    await rememberAccount(db, user).catch(() => {});
    if (!(await api(req, res, user.id))) sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) fail(error);
  }
};
