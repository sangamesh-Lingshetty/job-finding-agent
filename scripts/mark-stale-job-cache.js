require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");

const REPORTS_DIR = path.join(process.cwd(), "reports");
const OUTPUT_JSON =
  process.env.CACHE_STALE_MARK_JSON ||
  path.join(REPORTS_DIR, "job-cache-stale-mark-latest.json");
const OUTPUT_MD =
  process.env.CACHE_STALE_MARK_MD ||
  path.join(REPORTS_DIR, "job-cache-stale-mark-latest.md");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const ACTIVE_CACHE_WINDOW_HOURS = Number(process.env.ACTIVE_CACHE_WINDOW_HOURS || 36);
const PREVIEW_MAX_JOB_AGE_DAYS = Number(process.env.PREVIEW_MAX_JOB_AGE_DAYS || 14);
const FETCH_TIMEOUT_MS = Math.max(1000, Number(process.env.CACHE_STALE_MARK_TIMEOUT_MS || 15000));

function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }
}

function headers(prefer) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function supabaseFetch(pathname, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let response;

  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...headers(options.prefer),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`${pathname}: timed out after ${FETCH_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || `${pathname}: ${response.status}`);
  }

  return { response, data };
}

async function countRows(filter) {
  const { response } = await supabaseFetch(`job_cache?${filter}&select=id`, {
    headers: {
      Range: "0-0",
    },
    prefer: "count=exact",
  });
  const contentRange = response.headers.get("content-range") || "";
  const total = Number(contentRange.split("/")[1]);
  return Number.isFinite(total) ? total : 0;
}

async function markRows(filter, reason) {
  const before = await countRows(filter);
  await supabaseFetch(`job_cache?${filter}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: JSON.stringify({ status: "stale" }),
  });
  const after = await countRows(filter);

  return {
    reason,
    filter,
    before,
    after,
    marked: Math.max(0, before - after),
  };
}

function buildMarkdown(report) {
  const lines = [
    "# Job Cache Stale Mark",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Summary",
    "",
    `- Active before: ${report.before.active}`,
    `- Stale before: ${report.before.stale}`,
    `- Active after: ${report.after.active}`,
    `- Stale after: ${report.after.stale}`,
    `- Marked stale: ${report.markedTotal}`,
    "",
    "## Operations",
    "",
  ];

  for (const op of report.operations) {
    lines.push(`- ${op.reason}: before=${op.before}, after=${op.after}, marked=${op.marked}`);
  }

  lines.push("");
  lines.push("## Rule");
  lines.push("");
  lines.push(
    "This command only marks stale rows. It does not delete job_cache rows and does not send Telegram.",
  );

  return `${lines.join("\n")}\n`;
}

async function main() {
  requireConfig();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const activeCutoff = new Date(
    Date.now() - ACTIVE_CACHE_WINDOW_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const postedCutoff = new Date(
    Date.now() - PREVIEW_MAX_JOB_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const before = {
    active: await countRows("status=eq.active"),
    stale: await countRows("status=eq.stale"),
  };
  const operations = [];

  operations.push(
    await markRows(
      `status=eq.active&last_seen=lt.${encodeURIComponent(activeCutoff)}`,
      `last_seen older than ${ACTIVE_CACHE_WINDOW_HOURS}h`,
    ),
  );
  operations.push(
    await markRows(
      `status=eq.active&posted=lt.${encodeURIComponent(postedCutoff)}`,
      `posted older than ${PREVIEW_MAX_JOB_AGE_DAYS}d`,
    ),
  );

  const after = {
    active: await countRows("status=eq.active"),
    stale: await countRows("status=eq.stale"),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    mode: "mark_stale_only",
    activeCutoff,
    postedCutoff,
    before,
    after,
    operations,
    markedTotal: operations.reduce((sum, op) => sum + op.marked, 0),
  };

  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUTPUT_MD, buildMarkdown(report));

  console.log(
    `Job cache stale mark: active ${before.active} -> ${after.active}, stale ${before.stale} -> ${after.stale}, marked=${report.markedTotal}`,
  );
  console.log(`Reports: ${OUTPUT_MD} and ${OUTPUT_JSON}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
