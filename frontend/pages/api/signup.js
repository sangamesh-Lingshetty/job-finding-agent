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
  const experienceLevel = String(body.experience_level || "Any experience").trim();
  const keywords = parseKeywords(body.keywords);
  const location = String(body.location || "").trim();

  if (!name || !email || !jobRole || !experienceLevel || !location) {
    return { error: "All fields are required." };
  }

  const normalizedLocation = location.toLowerCase();
  const locationAliases = new Set([
    "india / remote",
    "india/remote",
    "remote india",
    "india remote",
    "remote + hybrid backup",
  ]);

  if (!locationAliases.has(normalizedLocation)) {
    return { error: "NextOffer beta supports only India / Remote right now." };
  }

  return { name, email, jobRole, experienceLevel, keywords, location: "India / Remote" };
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
    const encodedEmail = encodeURIComponent(validated.email);

    const existingResponse = await fetch(
      `${url}/rest/v1/users?email=eq.${encodedEmail}&select=id,active,telegram_chat_id`,
      { headers: supabaseHeaders(key) },
    );
    const existingUsers = await readJson(existingResponse);

    if (!existingResponse.ok) {
      return res.status(existingResponse.status).json({
        error: existingUsers?.message || "Could not check existing signup.",
      });
    }

    const existingUser = existingUsers[0];
    const alreadyActive = Boolean(
      existingUser?.active && existingUser?.telegram_chat_id,
    );
    const payload = {
      name: validated.name,
      email: validated.email,
      job_role: validated.jobRole,
      experience_level: validated.experienceLevel,
      keywords: validated.keywords,
      location: validated.location,
      ...(alreadyActive ? {} : { signup_token: signupToken }),
    };

    const response = existingUser
      ? await fetch(
          `${url}/rest/v1/users?id=eq.${encodeURIComponent(existingUser.id)}`,
          {
            method: "PATCH",
            headers: supabaseHeaders(key, "return=representation"),
            body: JSON.stringify({
              ...payload,
              active: alreadyActive,
            }),
          },
        )
      : await fetch(`${url}/rest/v1/users`, {
          method: "POST",
          headers: supabaseHeaders(key, "return=representation"),
          body: JSON.stringify({
            ...payload,
            active: false,
            telegram_chat_id: null,
          }),
        });

    const data = await readJson(response);

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.message || "Could not save signup.",
      });
    }

    if (!Array.isArray(data) || data.length !== 1) {
      return res.status(500).json({
        error: "Signup was saved, but the saved user row was not returned.",
      });
    }

    return res.status(200).json({
      alreadyActive,
      active: alreadyActive,
      telegramUrl: `https://t.me/${botUsername}?start=${signupToken}`,
      telegramAppUrl: `tg://resolve?domain=${botUsername}&start=${signupToken}`,
      startCommand: `/start ${signupToken}`,
      signupToken: alreadyActive ? "" : signupToken,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
