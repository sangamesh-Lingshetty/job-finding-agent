function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function supabaseHeaders(key) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

async function readJson(response) {
  return response.json().catch(() => null);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const token = String(req.query.token || "").trim();

    if (!token) {
      return res.status(400).json({ error: "Signup token is required." });
    }

    const { url, key } = getSupabaseConfig();
    const response = await fetch(
      `${url}/rest/v1/users?signup_token=eq.${encodeURIComponent(
        token,
      )}&select=active,telegram_chat_id`,
      { headers: supabaseHeaders(key) },
    );
    const users = await readJson(response);

    if (!response.ok) {
      return res.status(response.status).json({
        error: users?.message || "Could not check signup status.",
      });
    }

    const user = users[0];

    if (!user) {
      return res.status(404).json({ error: "Signup was not found." });
    }

    return res.status(200).json({
      active: Boolean(user.active && user.telegram_chat_id),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
