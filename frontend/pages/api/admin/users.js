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
  if ("location" in body) payload.location = String(body.location || "").trim();
  if ("keywords" in body) payload.keywords = parseKeywords(body.keywords);
  if ("active" in body) payload.active = Boolean(body.active);

  return payload;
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

function getRecentCutoff() {
  return new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
}

function attachSentJobStats(users, sentJobs) {
  const statsByUser = new Map();
  const cutoff = new Date(getRecentCutoff()).getTime();

  for (const row of sentJobs || []) {
    const userId = row.user_id;
    if (!userId) continue;

    const current =
      statsByUser.get(userId) ||
      {
        sent_jobs_count: 0,
        recent_sent_jobs_count: 0,
        last_sent_at: "",
      };
    const sentAtTime = row.sent_at ? new Date(row.sent_at).getTime() : 0;

    current.sent_jobs_count += 1;

    if (sentAtTime && sentAtTime >= cutoff) {
      current.recent_sent_jobs_count += 1;
    }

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
    ...user,
    sent_jobs_count: statsByUser.get(user.id)?.sent_jobs_count || 0,
    recent_sent_jobs_count: statsByUser.get(user.id)?.recent_sent_jobs_count || 0,
    last_sent_at: statsByUser.get(user.id)?.last_sent_at || "",
  }));
}

export default async function handler(req, res) {
  const authError = requireAdmin(req);

  if (authError) {
    const status = authError === "Unauthorized." ? 401 : 500;
    return res.status(status).json({ error: authError });
  }

  try {
    if (req.method === "GET") {
      const users = await supabaseFetch(
        "users?select=id,name,email,telegram_chat_id,job_role,keywords,location,active,created_at&order=created_at.desc",
      );
      const sentJobs = await supabaseFetch(
        "sent_jobs?select=user_id,job_id,sent_at&order=sent_at.desc&limit=5000",
      );

      return res.status(200).json({
        users: attachSentJobStats(users, sentJobs),
        sentJobs: {
          total: sentJobs.length,
          recent: sentJobs.filter(
            (row) =>
              row.sent_at &&
              new Date(row.sent_at).getTime() >= new Date(getRecentCutoff()).getTime(),
          ).length,
          ttlDays: 2,
        },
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
        )}&select=id,name,email,telegram_chat_id,job_role,keywords,location,active,created_at`,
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
          ...users[0],
          sent_jobs_count: 0,
          recent_sent_jobs_count: 0,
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
