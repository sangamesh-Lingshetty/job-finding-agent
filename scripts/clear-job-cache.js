require("dotenv").config();

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function countJobCache() {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/job_cache?select=id`, {
    headers: {
      ...headers("count=exact"),
      Range: "0-0",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Could not count job_cache: ${text || response.status}`);
  }

  const contentRange = response.headers.get("content-range") || "";
  const total = Number(contentRange.split("/")[1]);
  return Number.isFinite(total) ? total : 0;
}

async function clearJobCache() {
  const before = await countJobCache();

  const response = await fetch(`${SUPABASE_URL}/rest/v1/job_cache?id=not.is.null`, {
    method: "DELETE",
    headers: headers("return=minimal"),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Could not clear job_cache: ${text || response.status}`);
  }

  const after = await countJobCache();
  console.log(`job_cache cleared: ${before} -> ${after}`);
}

clearJobCache().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
