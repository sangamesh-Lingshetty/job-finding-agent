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

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });
}

function readStartToken(text) {
  const match = String(text || "").match(/^\/start(?:@\w+)?\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const message = req.body?.message;
    const chatId = message?.chat?.id;
    const text = message?.text || "";
    const token = readStartToken(text);

    if (!chatId || !token) {
      return res.status(200).json({ ok: true });
    }

    const { url, key } = getSupabaseConfig();
    const encodedToken = encodeURIComponent(token);
    const userResponse = await fetch(
      `${url}/rest/v1/users?signup_token=eq.${encodedToken}&select=id,name`,
      { headers: supabaseHeaders(key) },
    );

    const users = await userResponse.json().catch(() => []);
    const user = users[0];

    if (!user) {
      await sendTelegramMessage(
        chatId,
        "I could not find that signup token. Please sign up again and use the latest Telegram link.",
      );

      return res.status(200).json({ ok: true });
    }

    const updateResponse = await fetch(`${url}/rest/v1/users?id=eq.${user.id}`, {
      method: "PATCH",
      headers: supabaseHeaders(key, "return=minimal"),
      body: JSON.stringify({
        telegram_chat_id: String(chatId),
        active: true,
      }),
    });

    if (!updateResponse.ok) {
      throw new Error("Could not activate Telegram alerts.");
    }

    await sendTelegramMessage(
      chatId,
      `Welcome${user.name ? `, ${user.name}` : ""}! Your job alerts are active.`,
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
