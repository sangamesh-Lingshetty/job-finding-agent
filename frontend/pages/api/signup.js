import { randomUUID } from "crypto";

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function getBotUsername() {
  const username = process.env.TELEGRAM_BOT_USERNAME;

  if (!username) {
    throw new Error("TELEGRAM_BOT_USERNAME is not configured.");
  }

  return username.replace(/^@/, "");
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

function validateBody(body) {
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const jobRole = String(body.job_role || "").trim();
  const keywords = parseKeywords(body.keywords);
  const location = String(body.location || "").trim();

  if (!name || !email || !jobRole || !keywords.length || !location) {
    return { error: "All fields are required." };
  }

  return { name, email, jobRole, keywords, location };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const validated = validateBody(req.body || {});

    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }

    const { url, key } = getSupabaseConfig();
    const botUsername = getBotUsername();
    const signupToken = randomUUID();

    const response = await fetch(`${url}/rest/v1/users?on_conflict=email`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({
        name: validated.name,
        email: validated.email,
        job_role: validated.jobRole,
        keywords: validated.keywords,
        location: validated.location,
        signup_token: signupToken,
        active: false,
        telegram_chat_id: null,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.message || "Could not save signup.",
      });
    }

    return res.status(200).json({
      telegramUrl: `https://t.me/${botUsername}?start=${signupToken}`,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
