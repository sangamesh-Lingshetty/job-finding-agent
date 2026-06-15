function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
}

function getTelegramToken() {
  const token = process.env.TELEGRAM_TOKEN;

  if (!token) {
    throw new Error("TELEGRAM_TOKEN is not configured.");
  }

  return token;
}

function supabaseHeaders(key, prefer) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function sendTelegramMessage(chatId, text) {
  const token = getTelegramToken();

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || "Telegram sendMessage failed.");
  }
}

function readStartToken(text) {
  const match = String(text || "").match(/^\/start(?:@\w+)?\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

async function readJson(response) {
  return response.json().catch(() => null);
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      endpoint: "telegram-webhook",
      telegramConfigured: Boolean(process.env.TELEGRAM_TOKEN),
      supabaseConfigured: Boolean(
        process.env.SUPABASE_URL && process.env.SUPABASE_KEY,
      ),
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const message = req.body?.message || req.body?.edited_message;
    const chatId = message?.chat?.id;
    const text = message?.text || "";
    const token = readStartToken(text);

    console.log("Telegram webhook received", {
      hasMessage: Boolean(message),
      chatId: chatId ? String(chatId) : null,
      hasStartToken: Boolean(token),
      tokenPrefix: token ? token.slice(0, 8) : null,
    });

    if (!chatId || !token) {
      return res.status(200).json({ ok: true });
    }

    const { url, key } = getSupabaseConfig();
    const encodedToken = encodeURIComponent(token);
    const userResponse = await fetch(
      `${url}/rest/v1/users?signup_token=eq.${encodedToken}&select=id,name`,
      { headers: supabaseHeaders(key) },
    );

    const users = await readJson(userResponse);

    if (!userResponse.ok) {
      throw new Error(
        users?.message || `Could not read signup token (${userResponse.status}).`,
      );
    }

    const user = users[0];

    if (!user) {
      await sendTelegramMessage(
        chatId,
        "I could not find that signup token. Please sign up again and use the latest Telegram link.",
      );

      return res.status(200).json({ ok: true });
    }

    const updateResponse = await fetch(
      `${url}/rest/v1/users?id=eq.${encodeURIComponent(
        user.id,
      )}&select=id,telegram_chat_id,active`,
      {
        method: "PATCH",
        headers: supabaseHeaders(key, "return=representation"),
        body: JSON.stringify({
          telegram_chat_id: String(chatId),
          active: true,
        }),
      },
    );

    const updatedUsers = await readJson(updateResponse);

    if (!updateResponse.ok) {
      throw new Error(
        updatedUsers?.message ||
          `Could not activate Telegram alerts (${updateResponse.status}).`,
      );
    }

    if (!Array.isArray(updatedUsers) || updatedUsers.length !== 1) {
      throw new Error("Telegram activation did not update any user row.");
    }

    console.log("Telegram user activated", {
      userId: user.id,
      chatId: String(chatId),
    });

    await sendTelegramMessage(
      chatId,
      `Welcome${user.name ? `, ${user.name}` : ""}! Your job alerts are active.`,
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Telegram webhook failed:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
