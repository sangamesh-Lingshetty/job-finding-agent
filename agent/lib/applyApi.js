"use strict";

// Local API behind the Auto-apply page (served on 127.0.0.1 only).

const fs = require("node:fs");
const path = require("node:path");
const apps = require("./applications");
const { OUT_DIR } = require("./report");
const { readQueuedForms, reclassify } = require("./formReader");
const { createFillManager } = require("./filler");
const { contactFromResume, extractResumeText } = require("./resume");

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

function state(db, filler) {
  const resume = apps.resumeInfo(db, USER);
  return {
    fill: filler ? filler.status() : null,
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
  const filler = createFillManager(db, USER, { log });
  const st = () => state(db, filler);
  const routes = {
    "GET /api/apply": async () => st(),
    "POST /api/apply/plan": async () => ({ plan: planFromDigest(db), ...st() }),
    "POST /api/apply/profile": async (req) => {
      const body = await readJson(req, 32 * 1024);
      apps.saveApplyProfile(db, USER, body.profile || {});
      reclassify(db, USER);
      return st();
    },
    // Saves the file to attach, and suggests profile facts read from it for
    // the fields you haven't filled yet. Suggestions are not saved.
    "POST /api/apply/resume": async (req) => {
      const body = await readJson(req, 8 * 1024 * 1024);
      const filename = String(body.filename || "resume.pdf");
      const buffer = Buffer.from(String(body.data || "").replace(/^data:[^,]*,/, ""), "base64");
      apps.saveResumeFile(db, USER, filename, buffer);
      reclassify(db, USER);
      let suggestions = {};
      try {
        const current = apps.getApplyProfile(db, USER);
        const found = contactFromResume(await extractResumeText(buffer, filename));
        suggestions = Object.fromEntries(Object.entries(found).filter(([key]) => !current[key]));
      } catch (_) {
        // The file is still saved for attaching; suggestions are a bonus.
      }
      return { ...st(), suggestions };
    },
    // Phase 3: open a form in a visible Edge window, fill it, wait for your Submit.
    "GET /api/apply/fill": async () => ({ fill: filler.status() }),
    "POST /api/apply/fill": async (req) => {
      const body = await readJson(req, 4 * 1024);
      filler.start(Number(body.id));
      return st();
    },
    "POST /api/apply/fill/start": async () => {
      filler.startContinuous();
      return st();
    },
    "POST /api/apply/fill/stop": async () => {
      filler.stop();
      return st();
    },
    // Phase 2: read queued forms (read-only, never submits). Takes ~10 s per browser-read form.
    "POST /api/apply/read": async (req) => {
      const body = await readJson(req, 4 * 1024);
      const result = await readQueuedForms(db, USER, { limit: Math.min(12, Number(body.limit) || 12), includeRead: Boolean(body.reread), log: () => {} });
      return { read: result, ...st() };
    },
    "POST /api/apply/status": async (req) => {
      const body = await readJson(req, 8 * 1024);
      apps.setApplicationStatus(db, USER, Number(body.id), String(body.status || ""));
      return st();
    },
    // What happened after you applied: interview, offer, rejected, no response.
    "POST /api/apply/outcome": async (req) => {
      const body = await readJson(req, 4 * 1024);
      apps.setOutcome(db, USER, Number(body.id), body.outcome === undefined ? null : String(body.outcome));
      return st();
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
      return st();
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
