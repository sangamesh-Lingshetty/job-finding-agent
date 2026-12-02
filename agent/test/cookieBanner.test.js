const test = require("node:test");
const assert = require("node:assert/strict");

const { declineCookies, launchBrowser } = require("../lib/forms");

// Workable's cookie banner as read from a live form (1 Dec 2026): a backdrop over
// the page, so the Submit button can't be clicked until the banner is closed.
const PAGE = (buttons) => `<!doctype html><html><body>
  <form onsubmit="return false"><button type="submit" data-ui="apply-button" onclick="window.sent = true">Submit application</button></form>
  <div id="banner">
    <div data-ui="backdrop" style="position:fixed;inset:0;background:rgba(0,0,0,.5)"></div>
    <div data-ui="cookie-consent" style="position:fixed;bottom:0;left:0">This website uses cookies.${buttons}</div>
  </div></body></html>`;
const button = (ui, text, flag) => `<button data-ui="${ui}" onclick="window.${flag} = true; document.getElementById('banner').remove()">${text}</button>`;

test("cookie banner: declined so Submit can be clicked; never accepted", async (t) => {
  let browser;
  try {
    browser = await launchBrowser({ headless: true });
  } catch (_) {
    t.skip("Edge or Chrome is not installed");
    return;
  }
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.setContent(PAGE(button("cookie-consent-accept", "Accept all", "accepted") + button("cookie-consent-decline", "Decline all", "declined")));
  await assert.rejects(page.click("[data-ui=apply-button]", { timeout: 1500 }), /Timeout/);
  assert.equal(await declineCookies(page), true);
  await page.click("[data-ui=apply-button]", { timeout: 3000 });
  assert.deepEqual(await page.evaluate(() => [window.sent, window.declined, window.accepted || false]), [true, true, false]);

  // A banner that only offers to accept is left alone.
  await page.setContent(PAGE(button("cookie-consent-accept", "Accept all", "accepted")));
  assert.equal(await declineCookies(page), false);
  assert.equal(await page.evaluate(() => Boolean(window.accepted)), false);
});
