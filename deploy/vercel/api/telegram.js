"use strict";

// The Telegram bot's webhook: someone presses Start on the link from Profile ->
// Morning alerts, Telegram posts the message here, and their chat is linked to
// their account. Set once with `node agent/run.js telegram-webhook`.
//
//   TELEGRAM_TOKEN, TELEGRAM_WEBHOOK_SECRET   (Vercel environment variables)

const crypto = require("node:crypto");
const { completeTelegramLink, telegramApi, unlinkTelegramChat } = require("../lib/alerts");
const { openStore } = require("../lib/store");

let store = null;

function sameSecret(given) {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(want);
  return Boolean(want) && a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async function telegram(req, res) {
  res.setHeader("Cache-Control", "no-store");
  // Only Telegram (it sends the secret we gave it) may call this.
  if (req.method !== "POST" || !sameSecret(req.headers["x-telegram-bot-api-secret-token"])) {
    res.statusCode = 403;
    return res.end("Forbidden");
  }
  try {
    const message = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}).message;
    const chatId = message?.chat?.id;
    const text = String(message?.text || "").trim();
    if (chatId && message.chat.type === "private") {
      store = store || (await openStore());
      const say = (reply) => telegramApi("sendMessage", { chat_id: chatId, text: reply }).catch(() => {});
      const start = text.match(/^\/start\s+([a-f0-9]{12})$/);
      if (start) {
        const user = await completeTelegramLink(store, start[1], chatId);
        await say(user ? "Connected. Your new job matches will arrive here every morning. Send /stop any time to turn this off." : "That link has expired. Open NextOffer, go to Profile → Morning alerts and press Connect Telegram again.");
      } else if (/^\/stop\b/.test(text)) {
        await say((await unlinkTelegramChat(store, chatId)) ? "Telegram alerts are off. You can connect again from Profile." : "Nothing was connected to this chat.");
      } else if (/^\/start\b/.test(text)) {
        await say("Hi! To get your job matches here, open NextOffer → Profile → Morning alerts → Connect Telegram.");
      }
    }
  } catch (error) {
    console.error(error);
  }
  // Always 200 so Telegram doesn't keep retrying.
  res.statusCode = 200;
  res.end("ok");
};
