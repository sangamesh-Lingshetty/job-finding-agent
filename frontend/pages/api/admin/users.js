const { getFreshnessInfo } = require("../../../lib/jobEngine");
const { buildRadarCacheQualitySummary } = require("../../../lib/radarCacheHealth");
const { isStartupRadarCompany } = require("../../../lib/sources/productCompanyRadar");

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function requireAdmin(req) {
  const adminToken = process.env.ADMIN_TOKEN;
  const authHeader = req.headers.authorization || "";
  const headerToken = req.headers["x-admin-token"];
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : "";

  if (!adminToken) {
    return "ADMIN_TOKEN is not configured.";
  }

  if (headerToken !== adminToken && bearerToken !== adminToken) {
    return "Unauthorized.";
  }

  return "";
}

function supabaseHeaders(key, prefer) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function readJson(response) {
  return response.json().catch(() => null);
}

function parseKeywords(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function sanitizeUserBody(body = {}) {
  const payload = {};

  if ("name" in body) payload.name = String(body.name || "").trim();
  if ("email" in body) payload.email = String(body.email || "").trim().toLowerCase();
  if ("job_role" in body) payload.job_role = String(body.job_role || "").trim();
  if ("experience_level" in body) {
    payload.experience_level = String(body.experience_level || "0-2 years").trim();
  }
  if ("location" in body) payload.location = String(body.location || "").trim();
  if ("keywords" in body) payload.keywords = parseKeywords(body.keywords);
  if ("active" in body) payload.active = Boolean(body.active);

  return payload;
}

function safeUser(user) {
  return {
    id: user.id,
    name: user.name || "",
    email: user.email || "",
    telegram_connected: Boolean(user.telegram_chat_id),
    job_role: user.job_role || "",
    experience_level: user.experience_level || "0-2 years",
    keywords: user.keywords || [],
    location: user.location || "",
    active: Boolean(user.active),
    created_at: user.created_at || "",
  };
}

async function supabaseFetch(path, options = {}) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders(key, options.prefer),
      ...(options.headers || {}),
    },
  });
  const data = await readJson(response);

  if (!response.ok) {
    throw new Error(data?.message || `Supabase request failed (${response.status}).`);
  }

  return data;
}

async function supabaseCount(path) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method: "GET",
    headers: {
      ...supabaseHeaders(key, "count=exact"),
      Range: "0-0",
    },
  });
  const data = await readJson(response);

  if (!response.ok) {
    throw new Error(data?.message || `Supabase count failed (${response.status}).`);
  }

  const contentRange = response.headers.get("content-range") || "";
  const total = Number(contentRange.split("/")[1]);

  return Number.isFinite(total) ? total : 0;
}

function getCutoff(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function attachSentJobStats(users, sentJobs) {
  const statsByUser = new Map();
  const sevenDayCutoff = new Date(getCutoff(7)).getTime();

  for (const row of sentJobs || []) {
    const userId = row.user_id;
    if (!userId) continue;

    const current =
      statsByUser.get(userId) ||
      {
        sent_jobs_count: 0,
        sent_7d_count: 0,
        applied_count: 0,
        skipped_count: 0,
        pending_count: 0,
        last_sent_at: "",
      };
    const sentAtTime = row.sent_at ? new Date(row.sent_at).getTime() : 0;
    const status = row.status || "sent";

    current.sent_jobs_count += 1;

    if (sentAtTime && sentAtTime >= sevenDayCutoff) {
      current.sent_7d_count += 1;
    }

    if (status === "applied") current.applied_count += 1;
    else if (status === "skipped") current.skipped_count += 1;
    else current.pending_count += 1;

    if (
      row.sent_at &&
      (!current.last_sent_at ||
        new Date(row.sent_at).getTime() > new Date(current.last_sent_at).getTime())
    ) {
      current.last_sent_at = row.sent_at;
    }

    statsByUser.set(userId, current);
  }

  return users.map((user) => ({
    ...safeUser(user),
    sent_jobs_count: statsByUser.get(user.id)?.sent_jobs_count || 0,
    sent_7d_count: statsByUser.get(user.id)?.sent_7d_count || 0,
    applied_count: statsByUser.get(user.id)?.applied_count || 0,
    skipped_count: statsByUser.get(user.id)?.skipped_count || 0,
    pending_count: statsByUser.get(user.id)?.pending_count || 0,
    last_sent_at: statsByUser.get(user.id)?.last_sent_at || "",
  }));
}

function summarizeSentJobs(sentJobs) {
  const sevenDayCutoff = new Date(getCutoff(7)).getTime();
  const byStatus = { sent: 0, applied: 0, skipped: 0 };
  let recent = 0;

  for (const row of sentJobs || []) {
    const status = row.status || "sent";
    byStatus[status] = (byStatus[status] || 0) + 1;

    if (row.sent_at && new Date(row.sent_at).getTime() >= sevenDayCutoff) {
      recent += 1;
    }
  }

  return {
    total: sentJobs.length,
    recent,
    ttlDays: 90,
    byStatus,
  };
}

function countTop(rows, key, limit = 6) {
  const counts = new Map();

  for (const row of rows || []) {
    const value = row[key] || "unknown";
    counts.set(value, (counts.get(value) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function summarizeJobCache(rows, exactTotal = null) {
  let active = 0;
  let fresh = 0;
  let stale = 0;
  let startupRadar = 0;
  const freshnessBuckets = {
    hot: 0,
    fresh: 0,
    recent: 0,
    older: 0,
    archive: 0,
    newly_discovered: 0,
    unknown_old: 0,
    unknown: 0,
  };
  let latestLastSeen = "";

  for (const row of rows || []) {
    const status = row.status || "active";
    const lastSeenTime = row.last_seen ? new Date(row.last_seen).getTime() : 0;
    const freshness = getFreshnessInfo(row);

    if (status === "active") active += 1;
    else stale += 1;

    freshnessBuckets[freshness.bucket] = (freshnessBuckets[freshness.bucket] || 0) + 1;

    if (status === "active" && ["hot", "fresh", "recent", "newly_discovered"].includes(freshness.bucket)) {
      fresh += 1;
    }

    if (isStartupRadarCompany(row.company)) {
      startupRadar += 1;
    }

    if (
      row.last_seen &&
      (!latestLastSeen ||
        new Date(row.last_seen).getTime() > new Date(latestLastSeen).getTime())
    ) {
      latestLastSeen = row.last_seen;
    }
  }

  return {
    total: exactTotal ?? rows.length,
    sampled: rows.length,
    active,
    fresh,
    stale,
    freshnessBuckets,
    latestLastSeen,
    startupRadar,
    topSources: countTop(rows, "source"),
    topRoles: countTop(rows, "role"),
    topStartupCompanies: countTop(
      rows.filter((row) => isStartupRadarCompany(row.company)),
      "company",
    ),
    radarQuality: buildRadarCacheQualitySummary(rows),
  };
}

function getFeedbackResponse(row = {}) {
  const context = row.context && typeof row.context === "object" ? row.context : {};
  const response = String(context.response || "").toLowerCase();

  if (response === "yes" || response === "no") return response;
  if (row.rating >= 4) return "yes";
  if (row.rating <= 1 && row.rating !== null && row.rating !== undefined) return "no";
  return "other";
}

function getFeedbackType(row = {}) {
  const context = row.context && typeof row.context === "object" ? row.context : {};
  return context.type || row.message || "feedback";
}

function safeFeedback(row = {}) {
  const context = row.context && typeof row.context === "object" ? row.context : {};
  const previewJobs = Array.isArray(context.previewJobs)
    ? context.previewJobs.slice(0, 5).map((job) => ({
        title: job?.title || "",
        company: job?.company || "",
        source: job?.source || "",
        workMode: job?.workMode || "",
      }))
    : [];

  return {
    id: row.id,
    rating: row.rating,
    response: getFeedbackResponse(row),
    message: row.message || "",
    page: row.page || "landing",
    type: getFeedbackType(row),
    created_at: row.created_at || "",
    role: context.role || "",
    experience_level: context.experienceLevel || context.experience_level || "",
    location: context.location || "",
    email: context.email || "",
    user_id: context.userId || "",
    telegram_chat_id: context.telegramChatId || "",
    preview_count: context.previewStats?.visibleCount || 0,
    source: context.source || context.section || context.scope || "",
    preview_jobs: previewJobs,
  };
}

function summarizeFeedback(rows, exactTotal = null) {
  const sevenDayCutoff = new Date(getCutoff(7)).getTime();
  const recent = (rows || []).map(safeFeedback);
  const responseCounts = { yes: 0, no: 0, other: 0 };
  let last7 = 0;
  let latestAt = "";

  for (const row of recent) {
    responseCounts[row.response] = (responseCounts[row.response] || 0) + 1;

    if (row.created_at && new Date(row.created_at).getTime() >= sevenDayCutoff) {
      last7 += 1;
    }

    if (
      row.created_at &&
      (!latestAt || new Date(row.created_at).getTime() > new Date(latestAt).getTime())
    ) {
      latestAt = row.created_at;
    }
  }

  return {
    ready: true,
    total: exactTotal ?? recent.length,
    sampled: recent.length,
    last7,
    latestAt,
    responseCounts,
    byPage: countTop(recent, "page"),
    byType: countTop(recent, "type"),
    recent: recent.slice(0, 30),
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const authError = requireAdmin(req);

  if (authError) {
    const status = authError === "Unauthorized." ? 401 : 500;
    return res.status(status).json({ error: authError });
  }

  try {
    if (req.method === "GET") {
      const users = await supabaseFetch(
        "users?select=id,name,email,telegram_chat_id,job_role,experience_level,keywords,location,active,created_at&order=created_at.desc",
      );
      const sentJobs = await supabaseFetch(
        "sent_jobs?select=user_id,job_id,status,sent_at&order=sent_at.desc&limit=5000",
      );
      let jobCacheRows = [];
      let jobCacheReady = true;
      let jobCacheTotal = null;
      let feedbackRows = [];
      let feedbackReady = true;
      let feedbackTotal = null;

      try {
        jobCacheTotal = await supabaseCount("job_cache?select=id");
        jobCacheRows = await supabaseFetch(
          "job_cache?select=id,title,company,location,url,source,status,role,posted,first_seen,last_seen&order=last_seen.desc&limit=5000",
        );
      } catch (_) {
        jobCacheReady = false;
      }

      try {
        feedbackTotal = await supabaseCount("landing_feedback?select=id");
        feedbackRows = await supabaseFetch(
          "landing_feedback?select=id,rating,message,page,context,created_at&order=created_at.desc&limit=300",
        );
      } catch (_) {
        feedbackReady = false;
      }

      return res.status(200).json({
        users: attachSentJobStats(users, sentJobs),
        sentJobs: summarizeSentJobs(sentJobs),
        jobCache: {
          ready: jobCacheReady,
          ...summarizeJobCache(jobCacheRows, jobCacheTotal),
        },
        feedback: feedbackReady
          ? summarizeFeedback(feedbackRows, feedbackTotal)
          : {
              ready: false,
              total: 0,
              sampled: 0,
              last7: 0,
              latestAt: "",
              responseCounts: { yes: 0, no: 0, other: 0 },
              byPage: [],
              byType: [],
              recent: [],
            },
        refreshedAt: new Date().toISOString(),
      });
    }

    if (req.method === "PATCH") {
      const id = String(req.query.id || "").trim();

      if (!id) {
        return res.status(400).json({ error: "User id is required." });
      }

      const payload = sanitizeUserBody(req.body);
      const users = await supabaseFetch(
        `users?id=eq.${encodeURIComponent(
          id,
        )}&select=id,name,email,telegram_chat_id,job_role,experience_level,keywords,location,active,created_at`,
        {
          method: "PATCH",
          prefer: "return=representation",
          body: JSON.stringify(payload),
        },
      );

      if (!Array.isArray(users) || users.length !== 1) {
        return res.status(404).json({ error: "User was not found." });
      }

      return res.status(200).json({
        user: {
          ...safeUser(users[0]),
          sent_jobs_count: 0,
          sent_7d_count: 0,
          applied_count: 0,
          skipped_count: 0,
          pending_count: 0,
          last_sent_at: "",
        },
      });
    }

    if (req.method === "DELETE") {
      const id = String(req.query.id || "").trim();

      if (!id) {
        return res.status(400).json({ error: "User id is required." });
      }

      await supabaseFetch(`sent_jobs?user_id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
        prefer: "return=minimal",
      });
      await supabaseFetch(`users?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
        prefer: "return=minimal",
      });

      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
