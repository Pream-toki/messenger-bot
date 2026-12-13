/**
 * mm-bot: Facebook Page Messenger reply bot.
 *
 * Meta webhook -> page facts (KV, editable from /admin) -> Gemini -> Send API.
 * Runs on Cloudflare Workers, so no device has to stay on.
 *
 * Secrets come from environment variables (wrangler secret put ...).
 * Page facts and tone live in KV, so the owner can change them live.
 */

import pageFacts from "./facts.js";
import { adminPage } from "./admin.js";
import { dataDeletionPage, privacyPage, termsPage } from "./legal.js";
import { payPage } from "./pay.js";
import {
  addImage,
  addPayment,
  addStudents,
  botToday,
  deleteImage,
  confirmPayment,
  deleteStudent,
  followUps,
  health,
  listAllPayments,
  listAllStudents,
  listLeads,
  listStudents,
  logConvo,
  parseStudents,
  getImage,
  listEvents,
  listImages,
  listPayments,
  logEvent,
  markLeadDone,
  markSeen,
  phoneOf,
  pickImage,
  recentFrom,
  rejectPayment,
  seenHas,
  stats,
  studentFromLead,
  touchLead,
  updateStudent,
} from "./db.js";
import {
  BLOCK_PATTERNS,
  CLOSERS,
  DEFAULT_PERSONA,
  LOOP_GUARD_SECONDS,
  GUARD_REPLY,
  HANDOFF_PHONE,
  RATE_LIMIT,
  SECRET_SHAPES,
  WANTS_HUMAN,
} from "./config.js";

const GRAPH = "https://graph.facebook.com/v21.0";
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";

// Tried in order after env.MODEL, in case one model name is not open to your key.
const FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
];

const FALLBACK_REPLY =
  "ခေတ္တစောင့်ပေးပါနော်။ စာလေးရောက်နေပါပြီ၊ ခဏနေရင် ပြန်ဖြေပေးပါမယ်။";

const MAX_INPUT_CHARS = 1000;
const MAX_FACTS_CHARS = 20000;

// Sent with every HTML page: no framing, no sniffing, no external scripts.
const HTML_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'self'; img-src * data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; form-action 'self'",
};

function sameSecret(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (!x || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

export default {
  // Runs every minute. Reads the page inbox directly, so a message is answered
  // even when Meta does not deliver a webhook (app in Development mode).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(pollInbox(env, { send: true }).catch((err) => console.error("poll failed", err && err.message)));
    ctx.waitUntil(dailyCleanup(env).catch((err) => console.error("cleanup failed", err && err.message)));
    ctx.waitUntil(dailyReport(env).catch((err) => console.error("report failed", err && err.message)));
    ctx.waitUntil(sendClassLinks(env).catch((err) => console.error("class link failed", err && err.message)));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/webhook") {
      if (request.method === "GET") return handleVerify(url, env);
      if (request.method === "POST") return handleEvent(request, env, ctx);
      return new Response("method not allowed", { status: 405 });
    }

    if (path === "/admin") {
      if (!env.ADMIN_TOKEN) {
        return new Response("Set the ADMIN_TOKEN secret first: npx wrangler secret put ADMIN_TOKEN", {
          status: 503,
        });
      }
      return new Response(adminPage(), { headers: { ...HTML_HEADERS, "cache-control": "no-store" } });
    }

    // Public pages. Meta needs the privacy and deletion URLs for App Review.
    const legal = { "/privacy": privacyPage, "/terms": termsPage, "/data-deletion": dataDeletionPage }[path];
    if (legal && request.method === "GET") {
      return new Response(legal(), { headers: { ...HTML_HEADERS, "cache-control": "public, max-age=3600" } });
    }

    // Public payment page (no admin token).
    if (path === "/pay" && request.method === "GET") {
      return new Response(payPage(await payInfo(env)), { headers: { ...HTML_HEADERS, "cache-control": "no-store" } });
    }
    if (path === "/api/pay" && request.method === "POST") return takePayment(request, env);
    if (path === "/tg" && request.method === "POST") return handleTelegram(request, env, ctx);

    // Public image links, so Messenger can fetch the pictures the bot sends.
    const img = path.match(/^\/img\/(\d+)$/);
    if (img && request.method === "GET" && env.DB) {
      const row = await getImage(env.DB, Number(img[1])).catch(() => null);
      if (!row) return new Response("not found", { status: 404 });
      const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
      return new Response(bytes, {
        headers: { "content-type": row.mime, "cache-control": "public, max-age=86400" },
      });
    }

    if (path.startsWith("/api/")) return handleAdminApi(request, env, path);

    return new Response("mm-bot is awake", { status: 200 });
  },
};

// --------------------------------------------------------------- telegram

const TG_API = "https://api.telegram.org/bot";

const TG_MENU = {
  keyboard: [
    [{ text: "/status" }, { text: "/money" }, { text: "/students" }],
    [{ text: "/pause" }, { text: "/resume" }, { text: "/admin" }],
    [{ text: "/help" }],
  ],
  resize_keyboard: true,
  one_time_keyboard: false,
};

async function sendTelegram(env, chat, text, markup) {
  if (!env.TELEGRAM_TOKEN) return;
  try {
    const body = { chat_id: chat, text: String(text).slice(0, 4000), disable_web_page_preview: true };
    if (markup !== false) body.reply_markup = TG_MENU;
    await fetch(`${TG_API}${env.TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error("telegram send failed", err && err.message ? err.message : err);
  }
}

/** Private Telegram admin chat. Only the owner's chat id is answered. */
async function handleTelegram(request, env, ctx) {
  if (!env.TELEGRAM_TOKEN) return new Response("telegram is off", { status: 503 });

  const secret = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (env.TELEGRAM_SECRET && !sameSecret(secret, env.TELEGRAM_SECRET)) {
    return new Response("forbidden", { status: 403 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("ok");
  }

  const msg = update.message || update.edited_message;
  const text = (msg && msg.text ? msg.text : "").trim();
  if (!msg || !text) return new Response("ok");

  const chat = String(msg.chat.id);
  ctx.waitUntil(answerTelegram(env, chat, text).catch((err) => console.error("tg failed", err && err.message)));
  return new Response("ok");
}

async function formatFollowUps(db, limit = 8) {
  const rows = await followUps(db);
  if (!rows.length) return "No leads waiting for follow-up (1–7 days).";
  const lines = rows.slice(0, limit).map((r, i) => {
    const q = String(r.last_text || "").replace(/\s+/g, " ").slice(0, 48);
    return `${i + 1}. [${r.stage}] ${r.phone || "no phone"} · ${q} (${r.psid})`;
  });
  return `Follow-ups (${rows.length}):\n` + lines.join("\n") + "\n\nReply '/done <phone or psid>' to mark done.";
}

async function resolveAndMarkDone(db, target) {
  const raw = String(target || "").trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const rows = await followUps(db);
  const match = rows.find((r) => r.psid === raw || (digits && r.phone && r.phone.includes(digits)));
  if (!match) return null;
  await markLeadDone(db, match.psid);
  return match;
}

async function limitsText(env) {
  const used = await dayUsed(env);
  const paused = await isPaused(env);
  const quiet = await quietNow(env);
  return [
    `Status: ${paused ? "PAUSED" : "ON"}${quiet ? " (night)" : ""}`,
    `Meta daily cap: ${used} / ${DAILY_CAP} replies today`,
    `KV writes: ~${used * 5}–${used * 6} / 1,000 free/day`,
    `AI quota: Gemini ~500/day + Groq ~1,000/day per model`,
    `Cron: every 1m (1,440 / 100k reqs/day)`,
  ].join("\n");
}

async function answerTelegram(env, chat, text) {
  // First run: tell the owner their id, so it can be pinned to this chat only.
  if (String(env.TELEGRAM_ADMIN_ID || "") !== chat) {
    // Private bot: nothing useful for anyone else, and no chat id shown.
    await sendTelegram(env, chat, "This bot is private.", false);
    return;
  }

  const cmd = text.toLowerCase();

  if (cmd === "/admin") {
    const base = publicBase(env) || "https://mm-bot.posmart-bot.workers.dev";
    await sendTelegram(env, chat, `Open ${base}/admin in your browser and sign in with your ADMIN_TOKEN.`);
    return;
  }

  if (cmd === "/followups") {
    if (!env.DB) return sendTelegram(env, chat, "No database yet.");
    await sendTelegram(env, chat, await formatFollowUps(env.DB));
    return;
  }

  if (cmd.startsWith("/done")) {
    if (!env.DB) return sendTelegram(env, chat, "No database yet.");
    const target = text.slice(5).trim();
    if (!target) return sendTelegram(env, chat, "Usage: /done <phone or psid>");
    const done = await resolveAndMarkDone(env.DB, target);
    await sendTelegram(env, chat, done ? `✅ Marked followed up: ${done.phone || done.psid}` : `No pending follow-up matching: ${target}`);
    return;
  }

  if (cmd === "/limits") {
    await sendTelegram(env, chat, await limitsText(env));
    return;
  }

  if (cmd === "/undo") {
    const r = await undoFacts(env);
    await sendTelegram(env, chat, (r.changed ? "✅ " : "ℹ️ ") + (r.say || "done"));
    return;
  }

  // Change a fact from this chat. Accepts "/teach <fact>" or "<fact> /teach".
  const teachSaid = teachTextFrom(text);
  if (teachSaid !== null) {
    if (!teachSaid) {
      await sendTelegram(env, chat, "Usage: /teach <fact>\nExample: /teach GED fee is 185,000 per month");
      return;
    }
    const r = await teachFacts(env, teachSaid);
    await sendTelegram(env, chat, (r.changed ? "✅ " : "ℹ️ ") + (r.say || "done"));
    return;
  }

  if (cmd === "/start" || cmd === "/help") {
    await sendTelegram(
      env,
      chat,
      [
        "PO Smart admin bot",
        "",
        "Commands:",
        "/status   - bot and numbers",
        "/limits   - daily cap, KV & AI usage",
        "/followups - quiet leads (1-7 days)",
        "/done <id> - mark follow-up done",
        "/money    - payments waiting",
        "/students - student counts",
        "/pause    - stop all replies",
        "/resume   - start again",
        "/undo     - revert last fact change",
        "/admin    - link to the admin panel",
        "",
        "Or just message naturally in Burmese/English:",
        "- Update price/date/facts (e.g. 'GED fee is 190,000')",
        "- Add or find a student (e.g. 'Add Mg Mg 0997... GED 185000')",
        "- Confirm a payment, pause/resume, or ask anything.",
      ].join("\n"),
    );
    return;
  }

  if (cmd === "/pause" || cmd === "/resume") {
    const paused = cmd === "/pause";
    await kvPut(env, "paused", paused ? "1" : "", 0);
    if (!paused) await kvDelete(env, "paused");
    await sendTelegram(env, chat, paused ? "Bot paused. No reply leaves the page." : "Bot is on again.");
    return;
  }

  if (cmd === "/status" || cmd === "/students" || cmd === "/money") {
    if (!env.DB) return sendTelegram(env, chat, "No database yet.");
    const h = await health(env.DB);
    if (cmd === "/money") {
      const waiting = await listPayments(env.DB, "pending");
      const lines = waiting.slice(0, 5).map((p) => `#${p.id} ${p.name || "?"} · ${p.amount}K · ${p.phone} · ${p.note || ""}`);
      return sendTelegram(env, chat, waiting.length ? `Waiting: ${waiting.length}\n` + lines.join("\n") : "Nothing waiting. Money in: " + h.money + " K");
    }
    if (cmd === "/students") {
      return sendTelegram(env, chat, `Students ${h.students}\nPaid ${h.paid}\nMessages today ${h.messagesToday}\nActive now ${h.activeNow}`);
    }
    return sendTelegram(
      env,
      chat,
      [
        (await isPaused(env) ? "Bot: PAUSED" : "Bot: ON") + (await quietNow(env) ? " (night)" : ""),
        `Replies today ${h.repliesToday} / ${DAILY_CAP}`,
        `Active now ${h.activeNow} · messages today ${h.messagesToday}`,
        `Leads ${h.leads} · students ${h.students} · paid ${h.paid}`,
        `Money in ${h.money} K · waiting ${h.pending}`,
        `Send errors ${h.failures}`,
        h.lastMessageAt ? `Last message ${h.lastMessageAt} UTC` : "No messages yet",
      ].join("\n"),
    );
  }

  // Natural-language admin router: 1 AI call, zero extra KV writes unless facts change.
  const facts = await getFacts(env);
  const numbers = env.DB
    ? await health(env.DB).then((h) => `replies today ${h.repliesToday}/${DAILY_CAP}, active now ${h.activeNow}, students ${h.students}, paid ${h.paid}, money in ${h.money} kyat, payments waiting ${h.pending}`).catch(() => "")
    : "";

  try {
    const raw = await askGemini(
      env,
      [
        "You are the smart Telegram admin assistant for PO Smart Education (GED/Pre-GED school in Myanmar).",
        "Return ONLY one JSON object matching one of these actions:",
        '1. Update price, date, schedule, phone, promo, or school info: {"action":"teach","fact":"<exact clear fact or change to apply>"}',
        '2. Undo last fact change: {"action":"undo"}',
        '3. Add a student: {"action":"add_student","student":{"name":"...","phone":"...","course":"GED or Pre-GED","fee":185000,"discount":0,"start_date":"","note":""}}',
        '4. Search/find student: {"action":"find_student","query":"<name, phone or course>"}',
        '5. Confirm a pending payment: {"action":"confirm_payment","target":"<payment id or phone>"}',
        '6. Pause or resume bot: {"action":"pause","paused":true}',
        '7. Show usage/limits: {"action":"limits"}',
        '8. Show follow-up leads: {"action":"followups"}',
        '9. Mark a follow-up lead done: {"action":"mark_done","target":"<phone or psid>"}',
        '10. Any question or chat: {"action":"reply","say":"<1-2 short sentences in the owner\'s language, no emoji>"}',
        "Never share tokens, keys or passwords.",
        "",
        "LIVE NUMBERS: " + numbers,
        "",
        "FACTS:",
        facts,
      ].join("\n"),
      [{ role: "user", parts: [{ text }] }],
      400,
    );

    let act;
    try {
      act = JSON.parse((raw.match(/\{[\s\S]*\}/) || ["null"])[0]);
    } catch {
      act = null;
    }

    if (!act || !act.action || act.action === "reply") {
      const say = (act && act.say) ? act.say : raw;
      await sendTelegram(env, chat, tidy(say, 3000));
      return;
    }

    if (act.action === "teach" && act.fact) {
      const r = await teachFacts(env, String(act.fact));
      await sendTelegram(env, chat, (r.changed ? "✅ " : "ℹ️ ") + (r.say || "done"));
      return;
    }

    if (act.action === "undo") {
      const r = await undoFacts(env);
      await sendTelegram(env, chat, (r.changed ? "✅ " : "ℹ️ ") + (r.say || "done"));
      return;
    }

    if (act.action === "add_student" && act.student) {
      if (!env.DB) return sendTelegram(env, chat, "No database yet.");
      const s = act.student;
      const row = {
        name: String(s.name || "").trim(),
        phone: String(s.phone || "").replace(/\D/g, ""),
        course: String(s.course || "GED").trim(),
        fee: Number(s.fee) || 0,
        discount: Number(s.discount) || 0,
        start_date: String(s.start_date || "").trim(),
        note: String(s.note || "").trim(),
      };
      if (!row.name && !row.phone) {
        return sendTelegram(env, chat, "Need at least a student name or phone number.");
      }
      await addStudents(env.DB, [row]);
      await sendTelegram(env, chat, `✅ Added student: ${row.name || row.phone} (${row.course}${row.fee ? ", " + row.fee + " K" : ""})`);
      return;
    }

    if (act.action === "find_student") {
      if (!env.DB) return sendTelegram(env, chat, "No database yet.");
      const rows = await listStudents(env.DB, String(act.query || ""));
      if (!rows.length) return sendTelegram(env, chat, "No matching students found.");
      const lines = rows.slice(0, 6).map((s) => `${s.name || "?"} · ${s.phone || "-"} · ${s.course} · ${s.status}`);
      await sendTelegram(env, chat, lines.join("\n"));
      return;
    }

    if (act.action === "confirm_payment" && act.target) {
      if (!env.DB) return sendTelegram(env, chat, "No database yet.");
      const target = String(act.target).trim();
      const waiting = await listPayments(env.DB, "pending");
      const match = waiting.find((p) => String(p.id) === target || (p.phone && p.phone.includes(target.replace(/\D/g, ""))));
      if (!match) return sendTelegram(env, chat, "No pending payment matching: " + target);
      await confirmPayment(env.DB, match.id);
      await sendTelegram(env, chat, `✅ Confirmed payment #${match.id} (${match.name || match.phone}, ${match.amount} K).`);
      return;
    }

    if (act.action === "pause") {
      const paused = !!act.paused;
      await kvPut(env, "paused", paused ? "1" : "", 0);
      if (!paused) await kvDelete(env, "paused");
      await sendTelegram(env, chat, paused ? "Bot paused. No reply leaves the page." : "Bot is on again.");
      return;
    }

    if (act.action === "limits") {
      await sendTelegram(env, chat, await limitsText(env));
      return;
    }

    if (act.action === "followups") {
      if (!env.DB) return sendTelegram(env, chat, "No database yet.");
      await sendTelegram(env, chat, await formatFollowUps(env.DB));
      return;
    }

    if (act.action === "mark_done" && act.target) {
      if (!env.DB) return sendTelegram(env, chat, "No database yet.");
      const done = await resolveAndMarkDone(env.DB, act.target);
      await sendTelegram(env, chat, done ? `✅ Marked followed up: ${done.phone || done.psid}` : `No pending follow-up matching: ${act.target}`);
      return;
    }

    await sendTelegram(env, chat, tidy(act.say || raw, 3000));
  } catch (err) {
    await sendTelegram(env, chat, "Sorry, the AI is not answering right now: " + (err.message || "error"));
  }
}

// --------------------------------------------------------------- payments

const PAYINFO_KEY = "payinfo";

function teachTextFrom(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  let m = t.match(/^\/teach\s+([\s\S]+)$/i);
  if (m) return m[1].trim();
  m = t.match(/^([\s\S]+?)\s*\/teach\s*$/i);
  if (m && m[1].trim()) return m[1].trim();
  if (/^\/teach\s*$/i.test(t)) return "";
  return null;
}

export async function teachFacts(env, said) {
  const current = await getFacts(env);
  const prev = (await kvGet(env, "facts_prev")) || "";
  const raw = await askGemini(
    env,
    TEACH_PROMPT,
    [{ role: "user", parts: [{ text: "CURRENT FACTS:\n" + current + "\n\nPREVIOUS VERSION (for undo/revert; empty if none):\n" + (prev || "(none)") + "\n\nOWNER SAYS:\n" + said }] }],
    4096,
  );
  const parsed = JSON.parse((raw.match(/\{[\s\S]*\}/) || ["{}"])[0]);
  const facts = String(parsed.facts || "").trim();
  if (!facts || facts.length < 50 || !facts.includes("##")) {
    return { changed: false, say: parsed.say || "ဒီအချက်ကို မထည့်နိုင်သေးပါ။ နည်းနည်း ရှင်းရှင်း ပြောပေးပါ။" };
  }
  await kvPut(env, "facts_prev", current, 0);
  await kvPut(env, "facts", facts.slice(0, MAX_FACTS_CHARS), 0);
  await bumpVersion(env);
  return { changed: true, say: parsed.say || "ထည့်ပြီးပါပြီ။", facts };
}

export async function undoFacts(env) {
  const prev = await kvGet(env, "facts_prev");
  if (!prev) return { changed: false, say: "ပြင်ဆင်မှု မရှိသေးပါ။" };
  const current = await getFacts(env);
  await kvPut(env, "facts", prev, 0);
  await kvPut(env, "facts_prev", current, 0);
  await bumpVersion(env);
  return { changed: true, say: "နောက်ဆုံး ပြင်ဆင်မှုကို ပြန်ဖျက်ပြီးပါပြီ။", facts: prev };
}

const TEACH_PROMPT = `You keep the FACTS document of a Burmese school's Messenger bot.
The owner writes a new fact, a correction or a price change.
Change ONLY what the owner says. Keep every other line exactly as it is.
Keep the "## heading" blocks and the short "- line" style. Write Burmese in Unicode.
If the owner gives a fact that already exists, replace the old value.
If the owner asks a question instead of giving a fact, do not change anything: explain in "say".
If the owner asks to remove, delete, undo or revert a fact or the last change, do it: delete that line or restore it from the PREVIOUS VERSION. Explain in "say".
Write Burmese in spoken style. Never use ကျွန်ုပ် or official letter style. Keep "say" to one short sentence.
Return ONLY JSON: {"say":"<one short Burmese sentence telling what you changed>","facts":"<the full updated document>"}`;

// Payment details the bot may say. Filled from /admin -> Money.
async function payBlock(env) {
  const info = await payInfo(env);
  if (!info.number && !info.wave) {
    return [
      "",
      "## ငွေပေးချေမှု",
      "- ငွေလွှဲရန် အသေးစိတ်ကို ဒီ Messenger မှာ မကြာခင် ပို့ပေးပါမယ်။",
      "- အတည်ပြုရန် ဖုန်း +959 979 458090 ကို ဆက်သွယ်ပါ။",
    ].join("\n");
  }
  return [
    "",
    "## ငွေပေးချေမှု",
    info.number ? `- လွှဲရန် ဖုန်းနံပါတ်: ${info.number}` : "",
    info.name ? `- အကောင့်နာမည်: ${info.name}` : "",
    info.wave ? `- Wave Money: ${info.wave}` : "",
    "- ငွေလွှဲပြီးလျှင် ပြေစာ (screenshot) ကို Messenger မှာ ပို့ပေးပါ။",
    "- ငွေလွှဲနည်း မေးလျှင် ဤနံပါတ်နှင့် နာမည်ကို ပြောပါ၊ QR ပုံကို စနစ်က ပို့ပေးမည်။",
  ]
    .filter(Boolean)
    .join("\n");
}

async function payInfo(env) {
  const raw = await kvGet(env, PAYINFO_KEY);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Public: a customer tells us they paid. Rate limited, so it cannot be flooded. */
async function takePayment(request, env) {
  if (!env.DB) return json({ error: "payments are not set up yet" }, 503);

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  if (await overLimit(env, "payip:" + ip, 10, 3600)) return json({ error: "too many tries, wait an hour" }, 429);

  const body = await readJson(request);
  const phone = phoneOf(String(body.phone || "")) || String(body.phone || "").replace(/[^0-9]/g, "");
  const name = String(body.name || "").trim().slice(0, 80);
  if (!name) return json({ error: "name is required" }, 400);
  if (phone.length < 7) return json({ error: "phone number looks wrong" }, 400);

  const amount = Math.max(0, Math.round(Number(body.amount) || 0));
  await addPayment(env.DB, {
    name,
    phone,
    course: String(body.course || "").slice(0, 40),
    amount,
    method: String(body.method || "").slice(0, 30),
    note: body.note,
  });
  await logMessage(env, "[payment note] " + name, phone + " · " + amount + " kyat");
  return json({ ok: true });
}

// ------------------------------------------------------- reports and links

function yangonDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Yangon" }).format(now);
}

// Once a day at 21:00 Yangon time, send the owner a short report.
async function dailyReport(env) {
  const now = new Date();
  if (now.getUTCHours() !== 14 || now.getUTCMinutes() !== 30) return;
  const key = "report:" + yangonDate(now);
  if (await kvGet(env, key)) return;
  await kvPut(env, key, "1", 172800);

  const info = await payInfo(env);
  const to = info.owner || env.OWNER_PSID;
  const tgTo = env.TELEGRAM_TOKEN && env.TELEGRAM_ADMIN_ID ? String(env.TELEGRAM_ADMIN_ID) : "";
  if ((!to && !tgTo) || !env.DB) return;

  const s = await stats(env.DB);
  const fu = await followUps(env.DB);
  const fuLines = fu.slice(0, 3).map((r) => `• ${r.phone || r.psid} (${r.stage}): ${String(r.last_text || "").slice(0, 35)}`);
  const text = [
    "📋 ဒီနေ့ အခြေအနေ",
    `စာရင်း	signed ${s.paid} ဦး · ပေးပြီး ${s.paid} ဦး`,
    `စာရင်းသွင်း ${s.registered} · ပယ်ဖျက် ${s.cancelled}`,
    `ငွေစစ်ရန် ${s.pendingPayments} ခု · ရငွေ ${s.paidTotal} ကျပ်`,
    `မက်ဆေ့ချ် ${s.today} ခု၊ လူ ${s.leads} ဦး`,
    fu.length ? `\nFollow-up (${fu.length}):\n` + fuLines.join("\n") : "",
  ].filter(Boolean).join("\n");
  if (to) await sendText(env, to, text);
  if (tgTo) await sendTelegram(env, tgTo, text);
}

// On the class start date, send the Zoom link to everyone already paid.
async function sendClassLinks(env) {
  const now = new Date();
  if (now.getUTCHours() !== 2 || now.getUTCMinutes() !== 30) return; // 09:00 Yangon
  const info = await payInfo(env);
  if (!info.join || !info.classDate || !env.DB) return;
  if (info.classDate !== yangonDate(now)) return;

  const key = "classlink:" + info.classDate;
  if (await kvGet(env, key)) return;
  await kvPut(env, key, "1", 172800);

  const { results } = await env.DB.prepare(
    "SELECT psid FROM payments WHERE status = 'confirmed' AND psid IS NOT NULL AND psid != ''",
  ).all();
  for (const row of results || []) {
    await sendText(env, row.psid, "ဒီနေ့ အတန်း စပါပြီရှင်။ ဒီ link ကနေ ဝင်ပါ။\n" + info.join).catch(() => {});
  }
}

// ------------------------------------------------------------------ inbox

// Old chats are deleted, so the data does not live forever.
const KEEP_CONVO_DAYS = 180;
const KEEP_LEAD_DAYS = 365;

async function dailyCleanup(env) {
  if (!env.DB) return { skipped: "no db" };
  const today = new Date().toISOString().slice(0, 10);
  if (await kvGet(env, "clean")) return { skipped: "done today" };
  await kvPut(env, "clean", today, 172800);
  const convos = await env.DB.prepare(
    `DELETE FROM convos WHERE created_at < datetime('now', '-${KEEP_CONVO_DAYS} day')`,
  ).run();
  await env.DB.prepare("DELETE FROM seen WHERE at < datetime('now', '-30 day')").run();
  const leads = await env.DB.prepare(
    `DELETE FROM leads WHERE last_at < datetime('now', '-${KEEP_LEAD_DAYS} day')`,
  ).run();
  return { convos: convos.meta && convos.meta.changes, leads: leads.meta && leads.meta.changes };
}

const POLL_KEY = "pollSince";
const PER_PERSON = { max: 10, window: 3600 }; // 10 replies per person per hour (Meta-safe)
const DAILY_CAP = 50; // lowered for new Pages to avoid Meta messaging restrictions

async function isPaused(env) {
  return Boolean(await kvGet(env, "paused"));
}

function minutesOf(hhmm, fallback) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Night hours in Yangon time. No message leaves the bot then, so a stranger
 * who writes at 3am gets the reply in the morning, not a ping at 3am.
 */
export async function quietNow(env, now = new Date()) {
  if (env.QUIET_OFF) return false;
  const info = await payInfo(env);
  // No window saved means 24/7, which is the default.
  if (!info.quietFrom || !info.quietTo) return false;
  const from = minutesOf(info.quietFrom, 0);
  const to = minutesOf(info.quietTo, 0);
  if (from === to) return false;
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Yangon",
  }).format(now);
  const cur = minutesOf(hhmm, 0);
  return from < to ? cur >= from && cur < to : cur >= from || cur < to;
}

// KV writes are limited to 1,000 a day. These helpers use the SQL database
// (100,000 writes a day) first, so a busy day does not hit the KV limit.
async function alreadySeen(env, mid) {
  if (!mid) return false;
  if (env.DB) {
    try {
      return await seenHas(env.DB, mid);
    } catch { /* fall through */ }
  }
  return Boolean(await kvGet(env, "m:" + mid));
}

async function rememberSeen(env, mid) {
  if (!mid) return;
  if (env.DB) {
    try {
      await markSeen(env.DB, mid);
      return;
    } catch { /* fall through */ }
  }
  await kvPut(env, "m:" + mid, "1", 3 * 86400);
}

// Atomically claim a message id. Returns true if this caller won the claim
// (new message), false if it was already claimed (duplicate/retry).
// Uses INSERT OR IGNORE + meta.changes, so concurrent callers cannot both win.
async function claimMessage(env, mid) {
  if (!mid) return true;
  if (env.DB) {
    try {
      return (await markSeen(env.DB, mid)) === 1;
    } catch { /* fall through to KV */ }
  }
  // KV fallback (best effort; not atomic across isolates, but rare path).
  const existing = await kvGet(env, "m:" + mid);
  if (existing) return false;
  await kvPut(env, "m:" + mid, "1", 3 * 86400);
  return true;
}

async function personBusy(env, psid) {
  if (env.DB) {
    try {
      return (await recentFrom(env.DB, psid, 60)) >= PER_PERSON.max;
    } catch { /* fall through */ }
  }
  return overLimit(env, "pp:" + psid, PER_PERSON.max, 3600);
}

function dayKey(now = new Date()) {
  return "day:" + now.toISOString().slice(0, 10);
}

async function dayUsed(env) {
  if (env.DB) {
    try {
      return await botToday(env.DB);
    } catch { /* fall through */ }
  }
  return Number((await kvGet(env, dayKey())) || 0);
}

// The count now comes from the database, so nothing is written here.
async function bumpDay(env) {
  if (!env.DB) await kvPut(env, dayKey(), String((await dayUsed(env)) + 1), 2 * 86400);
}

async function overLimit(env, key, max, windowSeconds) {
  if (!env.CHAT_KV) return true;
  const count = Number((await kvGet(env, key)) || 0);
  if (count >= max) return true;
  await kvPut(env, key, String(count + 1), windowSeconds);
  return false;
}

async function pageId(env) {
  if (env.PAGE_ID) return env.PAGE_ID;
  const res = await fetch(`${GRAPH}/me?fields=id&access_token=${encodeURIComponent(env.PAGE_TOKEN)}`);
  const data = await res.json().catch(() => ({}));
  return data.id || "";
}

/**
 * Read the latest page conversations and answer messages the webhook missed.
 * send=false is a dry run: it reports what it sees and changes nothing.
 */
export async function pollInbox(env, { send = false, limit = 6 } = {}) {
  if (!env.PAGE_TOKEN) return { error: "PAGE_TOKEN is not set", handled: [] };
  if (send && (await quietNow(env))) return { quiet: true, handled: [] };
  // Without KV the duplicate guard cannot work. Then we do not send at all.
  if (send && !env.CHAT_KV) return { error: "KV missing: sending stopped", handled: [] };
  if (send && (await isPaused(env))) return { paused: true, handled: [] };

  const me = await pageId(env);
  // Start from the last 30 minutes only. A fresh install must not answer old chats.
  const since = (await kvGet(env, POLL_KEY)) || new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const url =
    `${GRAPH}/${me}/conversations?limit=15` +
    `&fields=participants,messages.limit(10){id,message,from,created_time}` +
    `&access_token=${encodeURIComponent(env.PAGE_TOKEN)}`;
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: `graph ${res.status}: ${JSON.stringify(data).slice(0, 200)}`, handled: [] };

  const handled = [];
  let newest = since;
  let sent = 0;

  for (const convo of data.data || []) {
    const msgs = ((convo.messages && convo.messages.data) || []).slice().reverse();
    for (const m of msgs) {
      const from = m.from && m.from.id;
      const text = (m.message || "").trim();
      if (!from || from === me || !text) continue;
      if (m.created_time && new Date(m.created_time).toISOString() < since) continue;
      if (await alreadySeen(env, m.id)) continue;

      const ageHours = m.created_time ? (Date.now() - Date.parse(m.created_time)) / 3600000 : 0;
      const item = { psid: from, text: text.slice(0, 80), at: m.created_time, ageHours: Math.round(ageHours) };
      handled.push(item);

      if (!send) continue;
      await kvPut(env, "m:" + m.id, "1", 3 * 86400);
      if (m.created_time) newest = new Date(Math.max(Date.parse(newest), Date.parse(m.created_time))).toISOString();

      // Meta allows 24 hours. We answer only the last hour, so nobody gets a
      // reply for something they wrote yesterday.
      if (ageHours > 1) continue;
      if (sent >= limit) continue;

      // Safety rails: one person cannot get a flood, and the day has a ceiling.
      if (await personBusy(env, from)) continue;
      if ((await dayUsed(env)) >= DAILY_CAP) {
        console.error("daily cap reached, holding replies");
        return { handled, sent, capped: true, pageId: me, since };
      }

      if (isBlocked(text)) {
        await sendText(env, from, GUARD_REPLY);
        await rememberSeen(env, m.id);
        sent += 1;
        continue;
      }
      const tries = Number((await kvGet(env, "r:" + m.id)) || 0);
      if (tries >= 3) continue;

      if (isCloser(text)) {
        const botLast = await lastBotSaid(env, from);
        if (isCloser(botLast) || (await kvGet(env, "cl:" + from))) {
          await rememberSeen(env, m.id);
          continue;
        }
        await kvPut(env, "cl:" + from, "1", LOOP_GUARD_SECONDS);
        // Fixed short reply for closers. Do not call the model.
        const closerReply = "ကျေးဇူးပါရှင်။ နောက်မှ ပြန်တွေ့မယ်နော်။";
        const ok = await sendText(env, from, closerReply);
        if (ok) {
          await record(env, from, text, closerReply);
          await setHistory(env, from, [
            { role: "user", parts: [{ text }] },
            { role: "model", parts: [{ text: closerReply }] },
          ]);
          await rememberSeen(env, m.id);
          await bumpDay(env);
          await logMessage(env, text, closerReply);
          sent += 1;
        }
        continue;
      }

      // Small delay before replying: looks more human and avoids Meta rate limits.
      await new Promise((resolve) => setTimeout(resolve, 1000 + Math.floor(Math.random() * 2001)));

      try {
        const answer = tidy(await draftReply(env, text, await getHistory(env, from)), Number(env.MAX_REPLY_CHARS) || 900);
        if (!answer) continue;
        const isHandover = wantsHuman(text);
        const ok = await sendText(env, from, isHandover && !containsPhone(answer) ? `${answer}\nဖုန်းနံပါတ် ${handoffPhone(env)} ကို ဆက်သွယ်နိုင်ပါတယ်။` : answer);
        if (!ok) {
          await kvPut(env, "r:" + m.id, String(tries + 1), 86400);
          // Auto-pause may have triggered. Stop processing more messages.
          if (await isPaused(env)) return { handled, sent, paused: true, pageId: me, since };
          continue;
        }
        // Hand over to a human: notify the admin on success (smooth, no AI trace in the reply).
        if (isHandover) {
          await notifyHandover(env, from, text);
          await kvPut(env, "ho:" + from, "1", 7200);
        }
        await record(env, from, text, answer);
        await setHistory(env, from, [
          { role: "user", parts: [{ text }] },
          { role: "model", parts: [{ text: answer }] },
        ]);
        await rememberSeen(env, m.id);
        await bumpDay(env);
        await logMessage(env, text, answer);
        sent += 1;
      } catch (err) {
        // Do not mark it seen: the next run tries again.
        console.error("poll reply failed", err && err.message ? err.message : err);
        await kvPut(env, "r:" + m.id, String(tries + 1), 86400);
      }
    }
  }

  // Only write the marker when something new arrived: a write every minute
  // would use up the KV daily write limit on its own.
  if (send && newest !== since) await kvPut(env, POLL_KEY, newest, 0);
  return { handled, sent, pageId: me, since };
}

// ---------------------------------------------------------------- webhook

function handleVerify(url, env) {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (!env.VERIFY_TOKEN) return new Response("VERIFY_TOKEN is not set", { status: 500 });
  if (mode === "subscribe" && sameSecret(token, env.VERIFY_TOKEN)) {
    return new Response(challenge || "", { status: 200 });
  }
  return new Response("forbidden", { status: 403 });
}

async function handleEvent(request, env, ctx) {
  const raw = await request.text();

  if (!env.APP_SECRET) {
    return new Response("APP_SECRET is not set", { status: 500 });
  }
  if (!(await signatureOk(env.APP_SECRET, raw, request.headers.get("x-hub-signature-256")))) {
    return new Response("bad signature", { status: 403 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }

  // Meta needs a fast 200. Reply work runs after the response.
  for (const entry of body.entry || []) {
    for (const event of entry.messaging || []) {
      const psid = event.sender && event.sender.id;
      const message = event.message;
      if (!psid || !message || message.is_echo) continue;

      const text = (message.text || "").trim().slice(0, MAX_INPUT_CHARS);
      const attachments = Array.isArray(message.attachments) ? message.attachments : [];
      const hasFiles = attachments.length > 0;
      if (!text && !hasFiles) continue;

      const mid = message.mid;

      ctx.waitUntil(
        (async () => {
          // The inbox poll and the webhook must not answer the same message twice.
          // At night nothing is sent and nothing is marked, so the morning run answers it.
          if (await quietNow(env)) return;
          // Claim the message id atomically. If it was already claimed (a retry
          // or a concurrent delivery), skip. This stops the 60-second retry storm.
          if (mid && !(await claimMessage(env, mid))) return;
          const image = attachments.find((a) => a.type === "image" && a.payload && a.payload.url);
          if (image) await handleReceipt(env, psid, text, image.payload.url);
          else await reply(env, psid, text, hasFiles);
        })().catch((err) => {
          console.error("reply failed", err && err.message ? err.message : err);
        }),
      );
    }
  }

  return new Response("EVENT_RECEIVED", { status: 200 });
}

async function signatureOk(secret, rawBody, header) {
  if (!header || !header.startsWith("sha256=")) return false;
  const given = header.slice(7);

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const hex = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (hex.length !== given.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i += 1) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// ------------------------------------------------------------------ reply

export function isBlocked(text) {
  return BLOCK_PATTERNS.some((re) => re.test(String(text || "")));
}

export function isCloser(text) {
  const t = String(text || "").trim();
  if (!t || t.length > 40) return false;
  return CLOSERS.some((re) => re.test(t));
}

export function wantsHuman(text) {
  return WANTS_HUMAN.some((re) => re.test(String(text || "")));
}

export function redact(text) {
  let out = String(text || "");
  for (const re of SECRET_SHAPES) out = out.replace(re, "[hidden]");
  return out;
}

async function reply(env, psid, text, hasFiles) {
  if (!text && hasFiles) {
    await sendText(env, psid, "ပုံ/ဖိုင် ရောက်ပါပြီ။ ဘာအကြောင်း မေးတာလဲဆိုတာ စာနဲ့ ရေးပေးပါနော်။");
    return;
  }

  // 1. Guard: no secrets, no data wipes. Never reaches the model.
  if (isBlocked(text)) {
    await sendText(env, psid, GUARD_REPLY);
    await logMessage(env, text, "[blocked]");
    return;
  }

  // 2. Pause switch and night hours, then rate limits.
  if (await isPaused(env)) return;
  if (await quietNow(env)) return;
  if (await tooManyMessages(env, psid)) return;
  if ((await dayUsed(env)) >= DAILY_CAP) return;

  const history = await getHistory(env, psid);

  // Loop guard, before the cache: a cached answer must not restart a chat
  // that has already ended.
  if (isCloser(text)) {
    const lastBot = [...history].reverse().find((m) => m.role === "model");
    const lastText = (lastBot && lastBot.parts && lastBot.parts[0] && lastBot.parts[0].text) || "";
    if (isCloser(lastText) || (await kvGet(env, "cl:" + psid))) return;
    await kvPut(env, "cl:" + psid, "1", LOOP_GUARD_SECONDS);
    // Fixed short reply for closers. Do not call the model: it tends to add a question.
    const closerReply = "ကျေးဇူးပါရှင်။ နောက်မှ ပြန်တွေ့မယ်နော်။";
    await sendText(env, psid, closerReply);
    await logMessage(env, text, closerReply);
    return;
  }

  const cached = await kvGet(env, await cacheId(env, text, psid));
  if (cached) {
    await sendText(env, psid, cached);
    await logMessage(env, text, cached);
    return;
  }

  // Small delay before replying: looks more human and avoids Meta rate limits.
  await new Promise((resolve) => setTimeout(resolve, 1000 + Math.floor(Math.random() * 2001)));

  let answer;
  try {
    answer = await draftReply(env, text, history);
  } catch (err) {
    console.error("gemini failed", err && err.message ? err.message : err);
    await sendText(env, psid, FALLBACK_REPLY);
    return;
  }

  let clean = tidy(answer, Number(env.MAX_REPLY_CHARS) || 900);

  // If they asked for a person, the number must be in the reply. Always.
  if (clean && wantsHuman(text) && !containsPhone(clean)) {
    clean = `${clean}\nဖုန်းနံပါတ် ${handoffPhone(env)} ကို ဆက်သွယ်နိုင်ပါတယ်။`;
  }

  if (!clean) {
    await sendText(env, psid, FALLBACK_REPLY);
    return;
  }

  const sentOk = await sendText(env, psid, clean);
  if (!sentOk) return; // do not count or remember a reply that never left
  // Hand over to a human: notify the admin on success (smooth, no AI trace in the reply).
  if (wantsHuman(text)) {
    await notifyHandover(env, psid, text);
    await kvPut(env, "ho:" + psid, "1", 7200);
  }
  await bumpDay(env);
  await maybeSendQr(env, psid, text);
  await record(env, psid, text, clean);
  await setHistory(env, psid, [
    ...history.slice(-5),
    { role: "user", parts: [{ text }] },
    { role: "model", parts: [{ text: clean }] },
  ]);
  await kvPut(env, await cacheId(env, text, psid), clean, 43200);
  await logMessage(env, text, clean);
}

/** Ask Gemini for one reply. Also used by /api/test and scripts/try.mjs. */
export async function draftReply(env, text, history = [], factsText, persona) {
  const allFacts = factsText ? null : await getFacts(env);
  const base = factsText ?? pickFacts(text, allFacts, (history || []).filter((m) => m.role === "user").slice(-2).map((m) => (m.parts && m.parts[0] && m.parts[0].text) || "").join(" "));
  // Deterministic answers for common factual questions: guarantees the right fact
  // instead of relying on the model to pick it.
  const direct = directAnswer(text, allFacts || factsText || "");
  if (direct) return direct;
  const facts = base + (await payBlock(env));
  const tone = persona ?? (await getPersona(env));
  return askGemini(env, systemPrompt(env, facts, todayInYangon(), tone, text), [
    ...history,
    { role: "user", parts: [{ text }] },
  ]);
}

export function directAnswer(text, factsText) {
  const t = String(text || "").toLowerCase();
  const facts = String(factsText || "");
  // Compound questions (asking about syllabus, enrollment, comparison, etc. alongside price/date)
  // need the full model so both parts are answered.
  const isCompound = /ဘာသင်|ဘယ်လို|အပ်ချင်|အပ်မယ်|ကွာ|အကြောင်း|explain|syllabus|enroll|register|difference/.test(t);
  // Phone / contact.
  if (
    (/ဖုန်း/.test(t) && (/နံပါတ်|ဆက်သွယ်|ဘယ်|ပေး/.test(t) || t.includes("phone"))) ||
    /\b(phone\s*(number|no)?|contact\s*(number|no)?|ph\s*no)\b/.test(t)
  ) {
    const m = facts.match(/ဖုန်း\s*\/\s*WhatsApp:\s*([^\n]+)/);
    if (m) return `ဖုန်းနံပါတ်က ${m[1].trim()} ပါရှင်။`;
  }
  if (isCompound) return null;
  // Start date.
  if (/စတင်|ဘယ်တော့စ|ဘယ်နေ့စ/.test(t) || /\b(start\s*date|when\s*(?:does|do|is)\s*(?:it|class|batch)?\s*start)\b/.test(t)) {
    const sec = sectionOf(facts, /စတင်မည့်ရက်/);
    if (sec) {
      const lines = sec.split("\n").slice(1).map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean);
      if (lines.length) return lines[0] + " ပါရှင်။";
    }
  }
  // Timetable.
  if (/အချိန်|ချိန်/.test(t) || /\b(timetable|schedule|class\s*time)\b/.test(t)) {
    const sec = sectionOf(facts, /အချိန်စာရင်း/);
    if (sec) {
      const lines = sec.split("\n").slice(1).map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean);
      if (lines.length) return lines.join("၊ ") + " ပါရှင်။";
    }
  }
  // Price / fee.
  if (/ကြေး|ဈေး|ကုန်ကျ|ပေးရ/.test(t) || /\b(price|fee|fees|tuition|cost|how\s+much)\b/.test(t)) {
    const sec = sectionOf(facts, /သင်တန်းကြေး/);
    if (sec) {
      const lines = sec.split("\n").slice(1).map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean);
      // Pick the line matching the course mentioned, else first price line.
      let pick = lines[0];
      if (/pre[-\s]?ged/i.test(t) || /ပရီ/i.test(t)) {
        const pre = lines.find((l) => /pre/i.test(l) || /ပရီ/.test(l));
        if (pre) pick = pre;
      } else if (/ged/i.test(t)) {
        const ged = lines.find((l) => /^ged/i.test(l) || /ged:/i.test(l));
        if (ged) pick = ged;
      }
      if (pick) return pick + " ကျပါတယ်ရှင်။";
    }
  }
  return null;
}

function sectionOf(facts, headingRe) {
  const parts = String(facts).split(/\n(?=##\s)/);
  for (const p of parts) {
    if (headingRe.test(p)) return p;
  }
  return null;
}

function tidy(text, maxChars) {
  let out = redact(String(text || "").trim());
  // Drop a trailing sentence that was cut off mid-way (token cut). Keep only complete sentences.
  const termAt = Math.max(out.lastIndexOf("။"), out.lastIndexOf("."), out.lastIndexOf("!"), out.lastIndexOf("?"), out.lastIndexOf("\n"));
  if (termAt >= 0 && termAt < out.length - 1) {
    const tail = out.slice(termAt + 1).trim();
    if (tail.length > 0 && !/[။.!?]$/.test(tail)) out = out.slice(0, termAt + 1).trim();
  } else if (termAt < 0 && out.length > 40) {
    // No sentence terminator at all: likely cut mid-sentence. Trim back to the
    // last space so we never send a dangling half-word.
    const sp = Math.max(out.lastIndexOf(" "), out.lastIndexOf("၊"));
    if (sp > out.length / 2) out = out.slice(0, sp).trim();
  }
  // Strip formal Burmese words; keep the tone soft and spoken. Only replace
  // standalone words, never inside compound words such as "သင်တန်း".
  out = out.replace(/ကျွန်ုပ်/g, "").replace(/ကျွန်မ/g, "").replace(/ခင်ဗျား/g, "ရှင်").replace(/ဖြစ်ပါသည်/g, "ဖြစ်ပါတယ်");
  out = out.replace(/(^|[\s၊။?!])သင်([\s၊။?!]|$)/g, "$1$2");
  // Clean up double spaces left by removals.
  out = out.replace(/  +/g, " ").replace(/ +([။?!])/g, "$1").trim();
  // No emojis in replies. The tone rule is enforced here so the model cannot slip one in.
  out = out.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/gu, "");
  out = out.replace(/\*\*/g, "").replace(/^#+\s*/gm, "");
  // Broken characters from a cut emoji or a stray control code show up as "?".
  out = out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  out = out.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
  // A line break inside a Burmese word breaks the word on screen.
  out = out.replace(/([\u1000-\u109F])\r?\n([\u1000-\u109F])/g, "$1$2");
  if (out.length > maxChars) {
    const cut = Array.from(out).slice(0, maxChars).join("");
    const stop = Math.max(cut.lastIndexOf("။"), cut.lastIndexOf("."), cut.lastIndexOf("\n"));
    out = stop > maxChars / 2 ? cut.slice(0, stop + 1) : cut;
  }
  return out.trim();
}

// Best effort: save the conversation and move the lead along. Never blocks a reply.
async function record(env, psid, question, answer) {
  if (!env.DB) return;
  try {
    await logConvo(env.DB, psid, "user", question);
    await logConvo(env.DB, psid, "bot", answer);
    await touchLead(env.DB, psid, question);
  } catch (err) {
    console.error("db write failed", err && err.message ? err.message : err);
  }
}

// ---------------------------------------------------------------- receipts

const RECEIPT_ASK = `You read a photo that a customer sent to a school's Messenger.
Decide if it is a payment receipt (KBZPay, Wave, bank transfer, AYA, CB pay, screenshot of a
transfer). If it is, return ONLY this JSON, no other words:
{"receipt":true,"amount":<number in kyat, 0 if unreadable>,"receiver":"<name or phone of the person who received>","sender":"<name if visible>","ref":"<transaction id or reference>","date":"<date if visible>","looks_fake":false}
If it is not a receipt, return {"receipt":false}.
Set looks_fake true only if the image is clearly edited, a screenshot of a different app, or a
receipt for a different business. Do not guess numbers you cannot read.`;

async function handleReceipt(env, psid, text, url) {
  const info = await payInfo(env);
  if (await isPaused(env)) return;

  let parsed = null;
  try {
    // Only Meta's own image hosts. A signed webhook should never point elsewhere.
    const host = new URL(url).hostname;
    if (!/(^|\.)(fbcdn\.net|facebook\.com)$/.test(host)) throw new Error("unexpected image host");
    const img = await fetch(url);
    if (!img.ok) throw new Error("download " + img.status);
    const buf = new Uint8Array(await img.arrayBuffer());
    if (buf.length > 4_000_000) throw new Error("image too big");
    const b64 = toBase64(buf);
    const mime = img.headers.get("content-type") || "image/jpeg";
    const raw = await askGeminiVision(env, RECEIPT_ASK, b64, mime);
    parsed = JSON.parse((raw.match(/\{[\s\S]*\}/) || ["{}"])[0]);
  } catch (err) {
    console.error("receipt read failed", err && err.message ? err.message : err);
  }

  const amount = Number(parsed && parsed.amount) || 0;
  const nameMatch = parsed && info.name && String(parsed.receiver || "").includes(info.name);
  const numMatch = parsed && info.number && String(parsed.receiver || "").replace(/[^0-9]/g, "").includes(String(info.number).replace(/[^0-9]/g, ""));
  const ok = Boolean(parsed && parsed.receipt && !parsed.looks_fake && (amount > 0 || nameMatch || numMatch));

  const note = parsed && parsed.receipt
    ? `receipt: ${amount} kyat, to ${parsed.receiver || "?"}, ref ${parsed.ref || "?"}${parsed.looks_fake ? ", LOOKS FAKE" : ""}`
    : "image, not a clear receipt";

  const linked = await findLeadPhone(env, psid);
  let payId = null;
  if (env.DB) {
    try {
      payId = await addPayment(env.DB, {
        name: (parsed && parsed.sender) || "",
        phone: linked || (info.number || ""),
        course: "",
        amount,
        method: "receipt photo",
        note: note.slice(0, 200),
        psid,
      });
      await logMessage(env, "[receipt photo] " + (linked || psid), note);
    } catch (err) {
      console.error("receipt save failed", err && err.message ? err.message : err);
    }
  }

  // No auto-confirm. Every payment waits for a person in /admin -> Money.
  const replyText = ok
    ? "ပြေစာ ရပါပြီ။ စစ်ဆေးပြီးတာနဲ့ အတည်ပြုပေးပါမယ်နော်။"
    : "ပုံ ရပါပြီ။ ပြေစာကို သေချာ မဖတ်နိုင်လို့ ကျောင်းက စစ်ပေးပါမယ်။ နာမည်နဲ့ ဖုန်းနံပါတ် ရိုက်ပို့ပေးပါဦး။";
  await sendText(env, psid, replyText);
  if (env.DB) {
    try {
      await logConvo(env.DB, psid, "user", "[photo] " + (text || ""));
      await logConvo(env.DB, psid, "bot", replyText);
    } catch { /* ignore */ }
  }
}

async function lastBotSaid(env, psid) {
  if (!env.DB) return "";
  try {
    const row = await env.DB.prepare(
      "SELECT text FROM convos WHERE psid = ? AND role = 'bot' ORDER BY id DESC LIMIT 1",
    )
      .bind(psid)
      .first();
    return (row && row.text) || "";
  } catch {
    return "";
  }
}

async function findLeadPhone(env, psid) {
  if (!env.DB) return "";
  try {
    const row = await env.DB.prepare("SELECT phone FROM leads WHERE psid = ?").bind(psid).first();
    return (row && row.phone) || "";
  } catch {
    return "";
  }
}

function toBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function askGeminiVision(env, prompt, b64, mime) {
  const model = env.MODEL || "gemini-3.5-flash-lite";
  const res = await fetch(`${GEMINI}/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 300 },
    }),
  });
  if (!res.ok) throw new Error("gemini vision " + res.status);
  const data = await res.json();
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  return parts.map((p) => p.text || "").join("");
}

async function sendImage(env, psid, url) {
  try {
    const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(env.PAGE_TOKEN)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        recipient: { id: psid },
        messaging_type: "RESPONSE",
        message: { attachment: { type: "image", payload: { url, is_reusable: true } } },
      }),
    });
    if (!res.ok) {
      const why = (await res.text().catch(() => "")).slice(0, 160);
      console.error("image send failed", res.status, why);
      await logMessage(env, "[IMAGE FAILED " + res.status + "]", why);
    }
  } catch (err) {
    console.error("image send failed", err && err.message ? err.message : err);
  }
}

function publicBase(env) {
  return env.PUBLIC_URL || "https://mm-bot.posmart-bot.workers.dev";
}

// Send the QR when someone asks how to pay, or the picture that matches the topic.
async function maybeSendQr(env, psid, text) {
  const info = await payInfo(env);
  if (info.qr && /(ပေး|ငွေ|ကျပ်|လွှဲ|အကောင့်|ပုံ|qr|pay|transfer|kbz|wave|deposit)/i.test(text)) {
    await sendImage(env, psid, info.qr);
    return;
  }

  if (!env.DB) return;
  try {
    const pics = await listImages(env.DB);
    const match = pickImage(pics, text);
    if (match) await sendImage(env, psid, `${publicBase(env)}/img/${match.id}`);
  } catch (err) {
    console.error("picture pick failed", err && err.message ? err.message : err);
  }
}

function handoffPhone(env) {
  return env.HANDOFF_PHONE || HANDOFF_PHONE;
}

// Tell the admin on Telegram that a handover to a human succeeded.
async function notifyHandover(env, psid, text) {
  if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_ADMIN_ID) return;
  const msg = `🤝 Handover to human (success).\nUser: ${psid}\nMessage: ${String(text || "").slice(0, 200)}\nPhone given: ${handoffPhone(env)}`;
  await sendTelegram(env, String(env.TELEGRAM_ADMIN_ID), msg);
}

function containsPhone(text) {
  const digits = String(text || "").replace(/[^0-9]/g, "");
  return digits.includes("0979458090") || digits.includes("959979458090");
}

async function sendText(env, psid, text) {
  if (!env.PAGE_TOKEN) throw new Error("PAGE_TOKEN is not set");

  const chunks = [];
  let rest = String(text || "");
  while (rest.length > 1900) {
    const head = rest.slice(0, 1900);
    const cutAt = Math.max(head.lastIndexOf("\n"), head.lastIndexOf("။"), head.lastIndexOf(" "));
    const splitAt = cutAt > 950 ? cutAt + 1 : 1900;
    chunks.push(rest.slice(0, splitAt).trimEnd());
    rest = rest.slice(splitAt).trimStart();
  }
  if (rest) chunks.push(rest);

  let allOk = true;
  for (const chunk of chunks) {
    const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(env.PAGE_TOKEN)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        recipient: { id: psid },
        messaging_type: "RESPONSE",
        message: { text: chunk },
      }),
    });
    if (!res.ok) {
      allOk = false;
      const why = await res.text().catch(() => "");
      console.error("send failed", res.status, why);
      // Show it in the admin log, so a silent failure is never invisible again.
      await logMessage(env, "[SEND FAILED " + res.status + "]", why.slice(0, 200));

      // Track consecutive failures. After 3 in a row, pause the bot to stop
      // hammering Meta and making the restriction worse.
      if (env.CHAT_KV) {
        try {
          const fails = Number((await kvGet(env, "sendfail")) || 0) + 1;
          await kvPut(env, "sendfail", String(fails), 3600);
          if (fails >= 3) {
            await kvPut(env, "paused", "1", 0);
            await logMessage(env, "[AUTO-PAUSED]", "3 consecutive send failures. Bot paused. Check Meta Account Quality.");
            // Tell the admin on Telegram right away.
            if (env.TELEGRAM_TOKEN && env.TELEGRAM_ADMIN_ID) {
              await sendTelegram(env, String(env.TELEGRAM_ADMIN_ID), "⚠ Bot auto-paused.\n3 sends failed in a row (Meta is blocking).\nCheck Meta Account Quality, then tap /resume to start again.");
            }
          }
        } catch { /* ignore KV errors */ }
      }
    }
  }

  // Reset the failure counter on success.
  if (allOk && env.CHAT_KV) {
    try { await kvDelete(env, "sendfail"); } catch { /* ignore */ }
  }
  return allOk;
}

// ----------------------------------------------------------------- gemini

async function askGemini(env, system, contents, maxOut = 500) {
  // Gemini first: better at Burmese and at following the facts. Groq is the backup.
  if (env.GEMINI_API_KEY) {
    const models = [...new Set(["gemini-2.5-flash", env.MODEL, ...FALLBACK_MODELS].filter(Boolean))];
    let lastError;
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const text = await callModel(env, model, system, contents, maxOut);
          if (text && text.trim()) return text;
          break;
        } catch (err) {
          lastError = err;
          const msg = String(err.message);
          const temporary =
            /^gemini (429|500|502|503|504)/.test(msg) ||
            err?.name === "TimeoutError" ||
            err?.name === "AbortError";
          if (temporary && attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            continue;
          }
          if (temporary || /^gemini (400|403|404)/.test(msg)) break;
          throw err;
        }
      }
    }
    console.error("gemini failed", lastError && lastError.message ? lastError.message : lastError);
    if (!env.GROQ_API_KEY) throw (lastError || new Error("gemini returned nothing"));
  }
  if (env.GROQ_API_KEY) {
    try {
      return await askGroq(env, system, contents, maxOut);
    } catch (err) {
      console.error("groq failed", err && err.message ? err.message : err);
      throw err;
    }
  }
  throw new Error("no AI key set");
}

// Groq uses the OpenAI format, so the parts are turned into plain messages.
async function askGroq(env, system, contents, maxOut = 800) {
  // Each free model has its own daily token pool, so two models double the room.
  const models = [...new Set([env.GROQ_MODEL || "llama-3.3-70b-versatile", "openai/gpt-oss-120b"])];
  const messages = [{ role: "system", content: system }].concat(
    (contents || []).map((c) => ({
      role: c.role === "model" ? "assistant" : "user",
      content: (c.parts || []).map((p) => p.text || "").join("\n"),
    })),
  );

  let last = "";
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { authorization: "Bearer " + env.GROQ_API_KEY, "content-type": "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ model, messages, max_tokens: maxOut, temperature: 0.0 }),
      });
      if (res.ok) {
        const data = await res.json();
        const first = data.choices && data.choices[0];
        const text = (first && first.message && first.message.content) || "";
        if (text.trim()) return text;
        break;
      }
      last = `groq ${res.status}: ` + (await res.text().catch(() => "")).slice(0, 160);
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break; // next model on 429 / 5xx / model gone
    }
  }
  throw new Error(last || "groq returned nothing");
}

async function callModel(env, model, system, contents, maxOut = 800) {
  const generationConfig = { temperature: 0.0, topP: 0.9, maxOutputTokens: maxOut };
  if (model.includes("2.5")) generationConfig.thinkingConfig = { thinkingBudget: 1024 };

  const res = await fetch(`${GEMINI}/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig,
    }),
  });

  if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("\n");
}

// ----------------------------------------------------------------- facts

export function sectionsOf(facts) {
  return String(facts)
    .split(/\n(?=##\s)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function keySet(text) {
  const keys = new Set();
  // \p{M} keeps Burmese vowel and tone marks inside the word.
  const words = String(text || "").toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  for (const word of words) {
    keys.add(word);
    if (word.length > 3 && /[\u1000-\u109f]/.test(word)) {
      for (let i = 0; i < word.length - 1; i += 1) keys.add(word.slice(i, i + 2));
    }
  }
  return keys;
}

export function pickFacts(text, factsText = pageFacts, historyText = "") {
  const all = sectionsOf(factsText);
  if (all.length === 0) return "";

  // Short follow-ups ("ဘယ်လောက်လဲ") carry little signal on their own, so fold
  // in the recent user turns to recover the topic.
  const query = [text, historyText].filter(Boolean).join(" ");
  const keys = keySet(query);
  const scored = all
    .map((section, index) => {
      const lower = section.toLowerCase();
      let score = 0;
      for (const key of keys) if (key.length > 1 && lower.includes(key)) score += key.length;
      // Boost a section whose heading overlaps the question (strong signal).
      const heading = (section.split("\n")[0] || "").replace(/^##\s*/, "").trim().toLowerCase();
      let overlap = 0;
      for (let i = 0; i + 5 <= query.length; i += 1) {
        if (heading.includes(query.slice(i, i + 5))) { overlap = 1; break; }
      }
      if (overlap) score += 40;
      return { section, index, score };
    })
    .sort((a, b) => b.score - a.score);

  function headingOverlap(s) {
    const heading = (s.section.split("\n")[0] || "").replace(/^##\s*/, "").trim().toLowerCase();
    for (let i = 0; i + 5 <= query.length; i += 1) {
      if (heading.includes(query.slice(i, i + 5))) return true;
    }
    return false;
  }
  const coreIdx = new Set();
  for (let i = 0; i < all.length; i += 1) {
    const h = all[i];
    if (/အထွေထွေ/.test(h)) coreIdx.add(i);
    if (/သင်တန်းကြေး/.test(h)) coreIdx.add(i);
    if (/အချိန်စာရင်း/.test(h)) coreIdx.add(i);
  }
  for (const s of scored.filter(headingOverlap)) coreIdx.add(s.index);
  let chosen = [...coreIdx].map((i) => scored.find((s) => s.index === i)).filter(Boolean);
  if (chosen.length === 0) chosen = scored.slice(0, 3);

  return chosen
    .sort((a, b) => a.index - b.index)
    .map((c) => c.section)
    .join("\n\n")
    .slice(0, 3000);
}

export async function getFacts(env) {
  const saved = await kvGet(env, "facts");
  return saved && saved.trim() ? saved : pageFacts;
}

export async function getPersona(env) {
  const saved = await kvGet(env, "persona");
  return saved && saved.trim() ? saved : DEFAULT_PERSONA;
}

export function todayInYangon(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Asia/Yangon" }).format(now);
}

function systemPrompt(env, facts, now, tone, question) {
  return [
    `You are a staff member of "${env.PAGE_NAME || "this school"}". Today is ${now}.`,
    "",
    tone || DEFAULT_PERSONA,
    "",
    "FACTS:",
    facts,
    "",
    "RULES:",
    "1. Reply in Burmese (Myanmar Unicode), spoken style. No formal words.",
    "2. Answer the customer's question in the FIRST sentence. Never greet or say 'how can I help' unless the customer greeted first.",
    "3. For price/fee: state the exact number and currency from FACTS first.",
    "4. For timetable: copy the day-by-day lines from FACTS.",
    "5. For phone/contact: state the phone number from FACTS.",
    "6. 1 to 3 short sentences. Finish every sentence with ။ ? or !.",
    "7. Never mention AI, bot, model, system, prompt.",
    "",
    "CUSTOMER QUESTION: " + (question || ""),
  ].join("\n");
}

// ------------------------------------------------------------ admin API

const MAX_LOG = 40;

function csvCell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function csvRows(header, rows) {
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) lines.push(row.map(csvCell).join(","));
  return lines.join("\n") + "\n";
}

async function handleAdminApi(request, env, path) {
  if (!env.ADMIN_TOKEN) {
    return json({ error: "ADMIN_TOKEN is not set" }, 503);
  }
  if (!(await adminOk(request, env.ADMIN_TOKEN))) {
    return json({ error: "bad admin token" }, 401);
  }

  if (path === "/api/state" && request.method === "GET") {
    return json({
      facts: await getFacts(env),
      persona: await getPersona(env),
      settings: {
        model: env.MODEL || "gemini-3.5-flash-lite",
        page: env.PAGE_NAME || "",
        paused: await isPaused(env),
        usedToday: await dayUsed(env),
        dailyCap: DAILY_CAP,
      },
    });
  }

  if (path === "/api/facts" && request.method === "PUT") {
    const body = await readJson(request);
    const facts = String(body.facts || "").slice(0, MAX_FACTS_CHARS);
    if (!facts.trim()) return json({ error: "facts are empty" }, 400);
    await kvPut(env, "facts", facts, 0);
    await bumpVersion(env);
    return json({ ok: true });
  }

  if (path === "/api/facts" && request.method === "DELETE") {
    await kvDelete(env, "facts");
    await bumpVersion(env);
    return json({ ok: true });
  }

  if (path === "/api/persona" && request.method === "PUT") {
    const body = await readJson(request);
    const persona = String(body.persona || "").slice(0, 4000);
    if (!persona.trim()) return json({ error: "tone is empty" }, 400);
    await kvPut(env, "persona", persona, 0);
    await bumpVersion(env);
    return json({ ok: true });
  }

  if (path === "/api/test" && request.method === "POST") {
    const body = await readJson(request);
    const message = String(body.message || "").slice(0, MAX_INPUT_CHARS).trim();
    if (!message) return json({ error: "message is empty" }, 400);
    if (isBlocked(message)) return json({ reply: GUARD_REPLY, blocked: true });
    try {
      const rf = await getFacts(env);
      const da = directAnswer(message, rf);
      const reply = da || tidy(await draftReply(env, message), Number(env.MAX_REPLY_CHARS) || 900);
      return json({ reply });
    } catch (err) {
      return json({ reply: "Error: " + (err.message || "failed") }, 502);
    }
  }

  if (path === "/api/students" && request.method === "GET") {
    if (!env.DB) return json({ students: [], db: false });
    const url = new URL(request.url);
    return json({ students: await listStudents(env.DB, url.searchParams.get("q") || ""), db: true });
  }

  if (path === "/api/students/export" && request.method === "GET") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const rows = await listAllStudents(env.DB);
    const header = ["id", "name", "phone", "course", "fee", "discount", "paid_amount", "start_date", "note", "stage", "status", "created_at", "updated_at"];
    const body = csvRows(header, rows.map((r) => header.map((h) => r[h])));
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="students.csv"',
        "cache-control": "no-store",
      },
    });
  }

  if (path === "/api/students/import" && request.method === "POST") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const body = await readJson(request);
    const rows = parseStudents(body.text);
    if (!rows.length) return json({ error: "no rows found" }, 400);
    const added = await addStudents(env.DB, rows.slice(0, 500));
    return json({ added });
  }

  if (path.startsWith("/api/students/") && (request.method === "PUT" || request.method === "DELETE")) {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const id = Number(path.split("/").pop());
    if (!id) return json({ error: "bad id" }, 400);
    if (request.method === "DELETE") {
      await deleteStudent(env.DB, id);
      return json({ ok: true });
    }
    await updateStudent(env.DB, id, await readJson(request));
    return json({ ok: true });
  }

  if (path === "/api/pause" && request.method === "POST") {
    const body = await readJson(request);
    const paused = Boolean(body.paused);
    await kvPut(env, "paused", paused ? "1" : "", 0);
    if (!paused) await kvDelete(env, "paused");
    return json({ paused });
  }

  if (path === "/api/restart" && request.method === "POST") {
    // Soft restart: unpause, clear failure counter, clear daily-cleanup flag,
    // and bump cache version. No redeploy, no data loss.
    await kvDelete(env, "paused");
    await kvDelete(env, "sendfail");
    await kvDelete(env, "clean");
    await bumpVersion(env);
    return json({ ok: true, paused: false });
  }

  if (path === "/api/clean" && request.method === "POST") {
    await kvDelete(env, "clean");
    return json(await dailyCleanup(env));
  }

  if (path === "/api/health" && request.method === "GET") {
    const base = {
      paused: await isPaused(env),
      quiet: await quietNow(env),
      usedToday: await dayUsed(env),
      dailyCap: DAILY_CAP,
      model: env.MODEL || "gemini-3.5-flash-lite",
      at: new Date().toISOString(),
    };
    if (!env.DB) return json({ ...base, db: false });
    try {
      return json({ ...base, ...(await health(env.DB)), db: true });
    } catch (err) {
      return json({ ...base, db: false, error: err.message }, 200);
    }
  }

  if (path === "/api/poll" && request.method === "GET") {
    const url = new URL(request.url);
    const send = url.searchParams.get("send") === "1";
    return json(await pollInbox(env, { send }));
  }

  // Talk to the bot to add or fix a fact. It edits the facts for you.
  if (path === "/api/teach" && request.method === "POST") {
    const body = await readJson(request);
    const said = String(body.message || "").slice(0, 1500).trim();
    if (!said) return json({ error: "message is empty" }, 400);
    try {
      return json(await teachFacts(env, said));
    } catch (err) {
      return json({ error: "teach failed: " + (err.message || "unknown") }, 502);
    }
  }

  if (path === "/api/undo" && request.method === "POST") {
    try {
      return json(await undoFacts(env));
    } catch (err) {
      return json({ error: "undo failed: " + (err.message || "unknown") }, 502);
    }
  }

  if (path === "/api/images" && request.method === "GET") {
    if (!env.DB) return json({ images: [], db: false });
    return json({ images: await listImages(env.DB), base: publicBase(env) });
  }

  if (path === "/api/images" && request.method === "POST") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const body = await readJson(request);
    if (!body.title || !body.keys) return json({ error: "title and keywords are required" }, 400);
    if (!/^image\/(jpeg|png|webp)$/.test(String(body.mime || ""))) return json({ error: "only JPG, PNG or WebP" }, 400);
    const id = await addImage(env.DB, body);
    if (!id) return json({ error: "picture too big (max about 2 MB)" }, 413);
    return json({ id, url: `${publicBase(env)}/img/${id}` });
  }

      if (path.startsWith("/api/images/") && request.method === "DELETE") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    await deleteImage(env.DB, Number(path.split("/").pop()));
    return json({ ok: true });
  }

  if (path === "/api/payinfo" && request.method === "GET") return json(await payInfo(env));

  if (path === "/api/payinfo" && request.method === "PUT") {
    const body = await readJson(request);
    const info = {
      number: String(body.number || "").slice(0, 40),
      name: String(body.name || "").slice(0, 80),
      wave: String(body.wave || "").slice(0, 40),
      qr: String(body.qr || "").slice(0, 300),
      fee: Math.round(Number(body.fee) || 0),
      next: String(body.next || "").slice(0, 800),
      owner: String(body.owner || "").slice(0, 40),
      classDate: String(body.classDate || "").slice(0, 20),
      join: String(body.join || "").slice(0, 300),
      quietFrom: String(body.quietFrom || "").slice(0, 5),
      quietTo: String(body.quietTo || "").slice(0, 5),
    };
    await kvPut(env, PAYINFO_KEY, JSON.stringify(info), 0);
    return json(info);
  }

  if (path === "/api/payments" && request.method === "GET") {
    if (!env.DB) return json({ pending: [], db: false });
    const url = new URL(request.url);
    return json({ pending: await listPayments(env.DB, url.searchParams.get("status") || "pending"), db: true });
  }

  if (path === "/api/payments/export" && request.method === "GET") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const rows = await listAllPayments(env.DB);
    const header = ["id", "name", "phone", "course", "amount", "method", "note", "status", "psid", "created_at", "confirmed_at"];
    const body = csvRows(header, rows.map((r) => header.map((h) => r[h])));
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="payments.csv"',
        "cache-control": "no-store",
      },
    });
  }

  if (path.startsWith("/api/payments/") && request.method === "PUT") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const id = Number(path.split("/").pop());
    if (!id) return json({ error: "bad id" }, 400);
    const body = await readJson(request);
    if (body.status === "confirmed") {
      const pay = await confirmPayment(env.DB, id);
      if (pay && pay.psid) {
        const info = await payInfo(env);
        const done =
          "ငွေ ရရှိပါပြီ၊ အတည်ပြုပြီးပါပြီရှင်။" +
          (info.next ? "\n" + info.next : "") +
          "\nအခြား မေးချင်တာ ရှိရင် ပြောပါဦးနော်။";
        await sendText(env, pay.psid, done).catch(() => {});
        await logMessage(env, "[paid confirmed] " + (pay.name || pay.phone), done.slice(0, 120));
      }
      return json({ ok: Boolean(pay) });
    }
    await rejectPayment(env.DB, id);
    return json({ ok: true });
  }

  if (path === "/api/students/from-lead" && request.method === "POST") {
    if (!env.DB) return json({ error: "DB is not set up" }, 503);
    const body = await readJson(request);
    if (!body.psid) return json({ error: "psid missing" }, 400);
    const made = await studentFromLead(env.DB, String(body.psid));
    if (!made) return json({ error: "lead not found" }, 404);
    return json({ ok: true, ...made });
  }

  if (path === "/api/leads" && request.method === "GET") {
    if (!env.DB) return json({ leads: [], followUps: [], db: false });
    return json({ leads: await listLeads(env.DB), followUps: await followUps(env.DB), db: true });
  }

  if (path === "/api/leads/done" && request.method === "POST") {
    if (!env.DB) return json({ error: "no database" }, 503);
    const body = await readJson(request);
    if (!body.psid) return json({ error: "psid missing" }, 400);
    const changes = await markLeadDone(env.DB, String(body.psid));
    return json({ ok: changes > 0, changes });
  }

  if (path === "/api/stats" && request.method === "GET") {
    if (!env.DB) return json({ students: 0, leads: 0, convos: 0, today: 0, db: false });
    return json({ ...(await stats(env.DB)), db: true });
  }

  if (path === "/api/log" && request.method === "GET") {
    if (env.DB) {
      try {
        return json({ items: await listEvents(env.DB) });
      } catch { /* fall through */ }
    }
    const raw = await kvGet(env, "log");
    let items = [];
    try {
      items = JSON.parse(raw || "[]");
    } catch {
      items = [];
    }
    return json({ items: Array.isArray(items) ? items : [] });
  }

  return json({ error: "not found" }, 404);
}

async function adminOk(request, expected) {
  const given = request.headers.get("x-admin-token") || "";
  if (!given || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i += 1) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// ---------------------------------------------------- KV: facts, memory, log

async function kvGet(env, key) {
  if (!env.CHAT_KV) return null;
  try {
    return await env.CHAT_KV.get(key);
  } catch {
    return null;
  }
}

async function kvPut(env, key, value, ttl) {
  if (!env.CHAT_KV) return;
  try {
    await env.CHAT_KV.put(key, value, ttl ? { expirationTtl: ttl } : {});
  } catch (err) {
    console.error("kv put failed", err && err.message ? err.message : err);
  }
}

async function kvDelete(env, key) {
  if (!env.CHAT_KV) return;
  try {
    await env.CHAT_KV.delete(key);
  } catch {
    /* ignore */
  }
}

async function logMessage(env, question, answer) {
  if (env.DB) {
    try {
      await logEvent(env.DB, question, answer);
      return;
    } catch { /* fall through */ }
  }
  const raw = await kvGet(env, "log");
  let items = [];
  try {
    items = JSON.parse(raw || "[]");
  } catch {
    items = [];
  }
  items.unshift({
    at: new Date().toISOString().slice(0, 16).replace("T", " "),
    q: String(question).slice(0, 160),
    a: String(answer).slice(0, 220),
  });
  await kvPut(env, "log", JSON.stringify(items.slice(0, MAX_LOG)), 0);
}

async function tooManyMessages(env, psid) {
  if (!env.CHAT_KV) return false;
  const key = "rl:" + psid;
  const raw = await kvGet(env, key);
  const count = Number(raw || 0);
  if (count >= RATE_LIMIT.max) return true;
  await kvPut(env, key, String(count + 1), RATE_LIMIT.windowSeconds);
  return false;
}

// ------------------------------------------------------------- chat memory

function cacheKey(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 180);
}

function hasDigits(text) {
  return /[0-9\u1040-\u1049]/.test(String(text || ""));
}

// Every facts or tone edit bumps the version, so old cached answers stop at once.
// A question with a number in it may be personal (a phone, a date, an amount),
// so its answer is cached for that one person only. Nothing crosses between chats.
async function cacheId(env, text, psid = "") {
  const version = (await kvGet(env, "ver")) || "0";
  const scope = hasDigits(text) ? "u:" + psid : "g";
  return "a:" + version + ":" + scope + ":" + cacheKey(text);
}

async function bumpVersion(env) {
  await kvPut(env, "ver", String(Date.now()), 0);
}

async function getHistory(env, psid) {
  const raw = await kvGet(env, "h:" + psid);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.slice(-6) : [];
  } catch {
    return [];
  }
}

async function setHistory(env, psid, contents) {
  await kvPut(env, "h:" + psid, JSON.stringify(contents.slice(-6)), 3600);
}
