"use strict";

// Local API behind the Auto-apply page (served on 127.0.0.1 only).

const fs = require("node:fs");
const path = require("node:path");
const apps = require("./applications");
const { OUT_DIR } = require("./report");
const { readQueuedForms, reclassify } = require("./formReader");

const USER = "me";

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request too large."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (_) {
        reject(Object.assign(new Error("Invalid JSON."), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function planFromDigest(db) {
  const digestPath = path.join(OUT_DIR, "digest.json");
  if (!fs.existsSync(digestPath)) return { added: 0, note: "No digest yet. Run npm run agent first." };
  const digest = JSON.parse(fs.readFileSync(digestPath, "utf8"));
  return apps.planApplications(db, USER, digest.jobs || []);
}

function state(db) {
  const resume = apps.resumeInfo(db, USER);
  return {
    fields: apps.PROFILE_FIELDS,
    profile: apps.getApplyProfile(db, USER),
    resume: resume ? { name: resume.name, bytes: resume.bytes, at: resume.at } : null,
    completeness: apps.profileCompleteness(db, USER),
    settings: apps.getApplySettings(db, USER),
    supportedAts: apps.AUTO_APPLY_ATS,
    applications: apps.listApplications(db, USER),
    answers: apps.listAnswers(db, USER),
  };
}

function createApplyApi(db, { log = console.log } = {}) {
  const routes = {
    "GET /api/apply": async () => state(db),
    "POST /api/apply/plan": async () => ({ plan: planFromDigest(db), ...state(db) }),
    "POST /api/apply/profile": async (req) => {
      const body = await readJson(req, 32 * 1024);
      apps.saveApplyProfile(db, USER, body.profile || {});
      reclassify(db, USER);
      return state(db);
    },
    "POST /api/apply/resume": async (req) => {
      const body = await readJson(req, 8 * 1024 * 1024);
      const buffer = Buffer.from(String(body.data || "").replace(/^data:[^,]*,/, ""), "base64");
      apps.saveResumeFile(db, USER, String(body.filename || "resume.pdf"), buffer);
      reclassify(db, USER);
      return state(db);
    },
    // Phase 2: read queued forms (read-only, never submits). Takes ~10 s per browser-read form.
    "POST /api/apply/read": async (req) => {
      const body = await readJson(req, 4 * 1024);
      const result = await readQueuedForms(db, USER, { limit: Math.min(12, Number(body.limit) || 12), includeRead: Boolean(body.reread), log: () => {} });
      return { read: result, ...state(db) };
    },
    "POST /api/apply/status": async (req) => {
      const body = await readJson(req, 8 * 1024);
      apps.setApplicationStatus(db, USER, Number(body.id), String(body.status || ""));
      return state(db);
    },
    "POST /api/apply/events": async (req) => {
      const body = await readJson(req, 8 * 1024);
      return { events: apps.applicationEvents(db, USER, Number(body.id)) };
    },
    "POST /api/apply/answer": async (req) => {
      const body = await readJson(req, 16 * 1024);
      if (body.delete) apps.deleteAnswer(db, USER, String(body.question || ""));
      else apps.saveAnswer(db, USER, String(body.question || ""), String(body.answer || ""));
      reclassify(db, USER);
      return state(db);
    },
  };

  return async function handle(req, res) {
    const route = routes[`${req.method} ${req.url.split("?")[0]}`];
    if (!route) return false;
    const send = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    };
    try {
      send(200, await route(req));
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) log(`Apply API failed: ${error.stack || error.message}`);
      send(status, { error: status < 500 ? error.message : "Something went wrong. Please try again." });
    }
    return true;
  };
}

module.exports = { createApplyApi, planFromDigest };
