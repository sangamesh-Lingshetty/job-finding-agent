"use strict";

// Reads the security code a job site emails you after you press Submit, from your
// own Gmail, so the agent can type it in and finish the application. Real example
// (Greenhouse, read over IMAP, 2 Dec 2026; the message is HTML only):
//   From: no-reply@us.greenhouse-mail.io
//   Subject: Security code for your application to Cleo (India)
//   Body: "<p>Copy and paste this code into the security code field on your
//          application:</p><h1>AB12CD34</h1><p>After you enter the code, resubmit..."
// Every Greenhouse application whose form ended in "enter the 8-character code"
// stopped there before (19-22 Nov 2026).
//
// Your mailbox only (Gmail over IMAP with an app password, the same one that sends
// your morning email), only messages from the job site that arrived after this
// Submit. Nothing is stored; the connection is closed when the code is found.

const SENDERS = ["greenhouse-mail.io"];

// The message as words: HTML tags, styles and spacing taken out.
const plain = (body) =>
  body
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?[a-z!][^>]*>/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ");

// "...security code field on your application: AB12CD34" (Greenhouse), "code:
// AB12CD34", or a code set apart as "# 92345235". Takes the message as sent,
// HTML or plain text. A code found by the loose patterns must hold a digit, so
// an ordinary word is never typed into the form.
function codeFromText(text) {
  const body = plain(String(text || "").replace(/=\r?\n/g, ""));
  const named = body.match(/\bsecurity code field on your application\s*:?\s*([A-Za-z0-9]{8})\b/i);
  if (named) return named[1];
  const match =
    body.match(/\b(?:security|verification) code(?: is)?\s*:?\s*((?=[A-Za-z]{0,11}\d)[A-Za-z0-9]{6,12})\b/i) ||
    body.match(/(?<!&)#\s*((?=[A-Za-z]{0,11}\d)[A-Za-z0-9]{6,12})\b/);
  return match ? match[1] : null;
}

// The message part to read: plain text if there is one, else HTML.
function textPart(node, want = "text/plain") {
  if (!node) return null;
  if (String(node.type).toLowerCase() === want) return node.part || "1";
  for (const child of node.childNodes || []) {
    const found = textPart(child, want);
    if (found) return found;
  }
  return null;
}

async function readStream(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

// waitForCode({ since, company }): polls the inbox until a code from a job site,
// sent after `since` (ms), shows up; null after timeoutMs.
function createCodeReader({ user, pass, host = "imap.gmail.com", port = 993, ImapFlow = null } = {}) {
  return async function waitForCode({ since = Date.now(), company = "", timeoutMs = 180000, pollMs = 5000 } = {}) {
    const Client = ImapFlow || require("imapflow").ImapFlow;
    const client = new Client({ host, port, secure: true, auth: { user, pass }, logger: false });
    await client.connect();
    const deadline = Date.now() + timeoutMs;
    const word = String(company).toLowerCase().split(/[^a-z0-9]+/).find((w) => w.length > 2) || "";
    try {
      while (Date.now() < deadline) {
        const lock = await client.getMailboxLock("INBOX");
        try {
          for (const sender of SENDERS) {
            const uids = (await client.search({ from: sender, since: new Date(since - 86400000) }, { uid: true })) || [];
            for (const uid of uids.slice(-5).reverse()) {
              const message = await client.fetchOne(uid, { envelope: true, internalDate: true, bodyStructure: true }, { uid: true });
              if (!message || new Date(message.internalDate).getTime() < since - 60000) continue;
              const subject = String(message.envelope?.subject || "");
              if (!/security code|verification code/i.test(subject)) continue;
              if (word && !subject.toLowerCase().includes(word)) continue;
              const part = textPart(message.bodyStructure) || textPart(message.bodyStructure, "text/html");
              let text = "";
              if (part) {
                const { content } = await client.download(uid, part, { uid: true });
                text = await readStream(content);
              } else {
                text = String((await client.fetchOne(uid, { source: true }, { uid: true }))?.source || "");
              }
              const code = codeFromText(text);
              if (code) return code;
            }
          }
        } finally {
          lock.release();
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      return null;
    } finally {
      await client.logout().catch(() => {});
    }
  };
}

// The reader for one person: only when they turned it on, and only their own
// mailbox (the Gmail this server can read is the one their applications use).
function codeReaderFor(profile = {}, env = process.env) {
  if (profile.readCodes !== "yes") return null;
  const user = String(env.AGENT_EMAIL_USER || "").trim();
  // Google shows app passwords in groups of four; the login wants them without spaces.
  const pass = String(env.AGENT_EMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return null;
  if (String(profile.email || "").trim().toLowerCase() !== String(user).trim().toLowerCase()) return null;
  return createCodeReader({ user, pass });
}

module.exports = { codeFromText, codeReaderFor, createCodeReader, textPart };
