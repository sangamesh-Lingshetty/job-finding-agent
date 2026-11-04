"use strict";

// Accounts for the live site, through Supabase Auth: sign up, log in, stay
// logged in, log out, delete your account. Every person's data is stored under
// their Supabase user id (user_key), so nobody sees anyone else's.
//
//   SUPABASE_URL                project URL
//   SUPABASE_ANON_KEY           public key, used for sign-up / log-in calls
//   SUPABASE_SERVICE_ROLE_KEY   (or SUPABASE_KEY) server-only; needed to delete accounts
//   ADMIN_EMAILS                comma-separated emails that see the admin view
//
// The browser never sees Supabase tokens: they live in HttpOnly cookies on
// this site (scripts can't read them), sent only to this site (SameSite=Lax),
// over HTTPS only (Secure).

const ACCESS = "nx_at";
const REFRESH = "nx_rt";
const REFRESH_DAYS = 30;

const base = () => String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const anon = () => process.env.SUPABASE_ANON_KEY || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || "";

function configured() {
  return Boolean(base() && anon());
}

function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function sessionCookies(session) {
  return [cookie(ACCESS, session.access_token, Number(session.expires_in) || 3600), cookie(REFRESH, session.refresh_token, REFRESH_DAYS * 86400)];
}

function clearedCookies() {
  return [cookie(ACCESS, "", 0), cookie(REFRESH, "", 0)];
}

function readCookie(req, name) {
  for (const part of String(req.headers?.cookie || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

// Supabase's messages, in plain words.
function friendly(status, body) {
  const text = String(body?.msg || body?.error_description || body?.message || body?.error || "");
  if (/invalid login credentials/i.test(text)) return "That email and password don't match.";
  if (/email not confirmed/i.test(text)) return "Confirm your email first: open the link we sent you.";
  if (/already registered|already been registered|user already exists/i.test(text)) return "There's already an account with this email. Log in instead.";
  if (/password should be at least/i.test(text)) return "Use a password of at least 8 characters.";
  if (/rate limit|too many/i.test(text) || status === 429) return "Too many tries. Wait a few minutes and try again.";
  if (/invalid.*email|unable to validate email/i.test(text)) return "That email address doesn't look right.";
  return text || "Something went wrong. Please try again.";
}

async function call(path, { method = "POST", body, token, key = anon() } = {}) {
  const res = await fetch(`${base()}/auth/v1${path}`, {
    method,
    headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(friendly(res.status, data)), { status: res.status === 429 ? 429 : res.status >= 500 ? 502 : 400 });
  return data;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// redirectTo: where the confirmation link brings you back (this site).
async function signUp({ email, password, redirectTo }) {
  // Pasted emails often carry spaces: clean first, then check.
  const address = String(email || "").trim().toLowerCase();
  if (!EMAIL.test(address)) throw Object.assign(new Error("That email address doesn't look right."), { status: 400 });
  if (String(password || "").length < 8) throw Object.assign(new Error("Use a password of at least 8 characters."), { status: 400 });
  const query = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : "";
  const data = await call(`/signup${query}`, { body: { email: address, password: String(password) } });
  // Email confirmation on: no session until the link is opened.
  return data.access_token ? { session: data, user: data.user } : { confirm: true };
}

async function logIn({ email, password }) {
  const data = await call("/token?grant_type=password", { body: { email: String(email || "").trim().toLowerCase(), password: String(password || "") } });
  return { session: data, user: data.user };
}

// Who is asking: checks the access cookie with Supabase (cached a few minutes),
// refreshing it when it has expired. Returns { user, cookies } or { user: null }.
const seen = new Map();
async function currentUser(req) {
  if (!configured()) return { user: null };
  const access = readCookie(req, ACCESS);
  if (access) {
    const cached = seen.get(access);
    if (cached && cached.until > Date.now()) return { user: cached.user };
    try {
      const user = await call("/user", { method: "GET", token: access });
      seen.set(access, { user, until: Date.now() + 5 * 60000 });
      if (seen.size > 500) seen.delete(seen.keys().next().value);
      return { user };
    } catch (_) {
      // Expired or revoked: try the refresh token below.
    }
  }
  const refresh = readCookie(req, REFRESH);
  if (!refresh) return { user: null };
  try {
    const session = await call("/token?grant_type=refresh_token", { body: { refresh_token: refresh } });
    return { user: session.user, cookies: sessionCookies(session) };
  } catch (_) {
    return { user: null, cookies: clearedCookies() };
  }
}

// The confirmation link lands on the site with the tokens in the address; the
// page hands them here once, and they move into cookies.
async function adoptSession({ access_token: accessToken, refresh_token: refreshToken }) {
  const user = await call("/user", { method: "GET", token: String(accessToken || "") });
  return { user, cookies: sessionCookies({ access_token: accessToken, refresh_token: refreshToken, expires_in: 3600 }) };
}

async function logOut(req) {
  const access = readCookie(req, ACCESS);
  if (access) {
    seen.delete(access);
    await call("/logout", { token: access }).catch(() => {});
  }
  return clearedCookies();
}

// Deletes the account itself (Supabase Auth). Your data rows are removed by
// the caller first (lib/store.js deleteUserData).
async function deleteAuthUser(userId) {
  if (!serviceKey()) throw Object.assign(new Error("Account deletion isn't set up: add SUPABASE_SERVICE_ROLE_KEY on the server."), { status: 503 });
  await call(`/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE", key: serviceKey(), token: serviceKey() });
}

// Is "Continue with Google" switched on in Supabase (Authentication > Providers)?
// Asked of Supabase itself and remembered for ten minutes, so the button never
// sends anyone to an error page.
let googleSeen = { at: 0, on: false };
async function googleEnabled() {
  if (!configured()) return false;
  if (Date.now() - googleSeen.at < 10 * 60000) return googleSeen.on;
  try {
    const res = await fetch(`${base()}/auth/v1/settings`, { headers: { apikey: anon() } });
    const data = await res.json();
    googleSeen = { at: Date.now(), on: Boolean(data?.external?.google) };
  } catch (_) {
    // Keep the last answer and ask again in ten minutes.
    googleSeen = { ...googleSeen, at: Date.now() };
  }
  return googleSeen.on;
}

// Where the browser goes to sign in with Google. Supabase sends it back to
// redirectTo with the login in the address, which the page adopts like an email link.
function googleUrl(redirectTo) {
  return `${base()}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
}

function isAdmin(user) {
  const admins = String(process.env.ADMIN_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email && admins.includes(user.email.toLowerCase()));
}

module.exports = { googleEnabled, googleUrl, adoptSession, clearedCookies, configured, currentUser, deleteAuthUser, isAdmin, logIn, logOut, sessionCookies, signUp };
