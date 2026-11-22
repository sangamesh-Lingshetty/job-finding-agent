"use strict";

// Draws the link-preview card (LinkedIn, WhatsApp, Slack, X) as a 1200x630 PNG:
//   node agent/tools/og-image.js [boards]
// Writes agent/web/og.png; export-site publishes it at /og.png.

const fs = require("node:fs");
const path = require("node:path");
const { launchBrowser } = require("../lib/forms");

const boards = Number(process.argv[2] || 32883).toLocaleString("en-IN");
const OUT = path.join(__dirname, "..", "web", "og.png");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; font-family: "Segoe UI", Inter, system-ui, sans-serif; background: #0b1220; color: #f8fafc;
         display: flex; flex-direction: column; justify-content: space-between; padding: 72px 80px; position: relative; overflow: hidden; }
  body::after { content: ""; position: absolute; right: -180px; top: -180px; width: 620px; height: 620px; border-radius: 50%;
                background: radial-gradient(circle, rgba(99,102,241,.55), rgba(99,102,241,0) 70%); }
  .brand { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 700; }
  .mark { width: 56px; height: 56px; border-radius: 14px; background: #4338ca; display: grid; place-items: center; }
  .mark svg { width: 34px; height: 34px; stroke: #fff; stroke-width: 3; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  h1 { font-size: 76px; line-height: 1.02; letter-spacing: -.03em; font-weight: 800; }
  h1 span { color: #a5b4fc; }
  p { font-size: 28px; color: #cbd5e1; margin-top: 22px; max-width: 900px; line-height: 1.35; }
  .chips { display: flex; gap: 12px; flex-wrap: wrap; position: relative; z-index: 1; }
  .chip { padding: 10px 18px; border-radius: 999px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); font-size: 22px; color: #e2e8f0; }
</style></head><body>
  <div class="brand"><span class="mark"><svg viewBox="0 0 32 32"><path d="M9 22V10l14 12V10"/></svg></span>NextOffer</div>
  <div style="position:relative;z-index:1">
    <h1>Your job search,<br><span>on autopilot.</span></h1>
    <p>Remote and India jobs straight from company career pages, ranked against your resume, applications filled for you.</p>
  </div>
  <div class="chips"><span class="chip">${boards} career pages daily</span><span class="chip">13 hiring platforms + 6 feeds</span><span class="chip">Free</span></div>
</body></html>`;

(async () => {
  const browser = await launchBrowser({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.screenshot({ path: OUT, type: "png" });
  await browser.close();
  console.log(`Wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
