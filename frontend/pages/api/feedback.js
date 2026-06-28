function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;

  if (!url || !key) {
    throw new Error("Supabase environment variables are not configured.");
  }

  return { url: url.replace(/\/$/, ""), key };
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

function cleanContext(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  try {
    const clone = JSON.parse(JSON.stringify(value));
    const serialized = JSON.stringify(clone);

    if (serialized.length > 6000) {
      return {
        truncated: true,
        role: clone.role || "",
        keywords: clone.keywords || "",
        location: clone.location || "",
        experienceLevel: clone.experienceLevel || "",
        previewStats: clone.previewStats || null,
        previewDone: Boolean(clone.previewDone),
      };
    }

    return clone;
  } catch (_) {
    return {};
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const rating = Number(req.body?.rating || 0);
    const message = String(req.body?.message || "").trim().slice(0, 1000);
    const context = cleanContext(req.body?.context);

    if ((!Number.isInteger(rating) || rating < 1 || rating > 4) && !message) {
      return res.status(400).json({ error: "Add a rating or a short note." });
    }

    const { url, key } = getSupabaseConfig();
    const response = await fetch(`${url}/rest/v1/landing_feedback`, {
      method: "POST",
      headers: supabaseHeaders(key, "return=minimal"),
      body: JSON.stringify({
        rating: Number.isInteger(rating) && rating >= 1 && rating <= 4 ? rating : null,
        message,
        page: "landing",
        context,
      }),
    });
    const data = await readJson(response);

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.message || "Could not save feedback.",
      });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
