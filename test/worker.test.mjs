import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import worker, { directAnswer, isCloser, pickFacts, redact, sectionsOf, wantsHuman } from "../src/index.js";
import { guessStage, parseStudents, phoneOf, pickImage } from "../src/db.js";
import facts from "../src/facts.js";

function fakeKv() {
  const map = new Map();
  return {
    store: map,
    async get(k) { return map.has(k) ? map.get(k) : null; },
    async put(k, v) { map.set(k, v); },
    async delete(k) { map.delete(k); },
  };
}

const env = {
  VERIFY_TOKEN: "my-verify-token",
  APP_SECRET: "my-app-secret",
  ADMIN_TOKEN: "admin-token-123",
  CHAT_KV: fakeKv(),
  PAGE_TOKEN: "my-page-token",
  GEMINI_API_KEY: "my-gemini-key",
  PAGE_NAME: "Test Page",
  MODEL: "gemini-2.5-flash",
  MAX_REPLY_CHARS: "900",
  QUIET_OFF: "1",
};

function makeCtx() {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p) };
}

function captureFetch(geminiText = "ဈေးနှုန်းက ၅,၀၀၀ ကျပ်ပါ။") {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    if (String(url).includes("generativelanguage")) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: geminiText }] } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ recipient_id: "1", message_id: "m1" }), { status: 200 });
  };
  return calls;
}

function sign(body, secret = env.APP_SECRET) {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

// A new id for every test message: the bot now ignores a message id it has
// already answered, so one shared id would silence later tests.
let midSeq = 0;

function messageBody(text, psid = "111") {
  midSeq += 1;
  return JSON.stringify({
    object: "page",
    entry: [
      {
        id: "page-1",
        time: 1,
        messaging: [{ sender: { id: psid }, recipient: { id: "page-1" }, timestamp: 1, message: { mid: "mid-" + midSeq, text } }],
      },
    ],
  });
}

test("GET /webhook returns the challenge", async () => {
  const url = new URL("https://bot.example/webhook?hub.mode=subscribe&hub.verify_token=my-verify-token&hub.challenge=12345");
  const res = await worker.fetch(new Request(url), env, makeCtx());
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "12345");
});

test("GET /webhook rejects a wrong token", async () => {
  const url = new URL("https://bot.example/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1");
  const res = await worker.fetch(new Request(url), env, makeCtx());
  assert.equal(res.status, 403);
});

test("POST /webhook rejects a bad signature", async () => {
  const body = messageBody("ဈေး ဘယ်လောက်လဲ");
  const res = await worker.fetch(
    new Request("https://bot.example/webhook", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": "sha256=deadbeef" },
    }),
    env,
    makeCtx(),
  );
  assert.equal(res.status, 403);
});

test("a signed Burmese message gets a Burmese reply", async () => {
  const calls = captureFetch();
  const body = messageBody("GED ဆိုတာ ဘာလဲ");

  const ctx = makeCtx();
  const res = await worker.fetch(
    new Request("https://bot.example/webhook", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": sign(body) },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  await Promise.all(ctx.pending);

  const geminiCall = calls.find((c) => c.url.includes("generativelanguage"));
  assert.ok(geminiCall, "Gemini was called");
  assert.match(geminiCall.url, /gemini-2\.5-flash:generateContent/);
  assert.equal(geminiCall.body.generationConfig.thinkingConfig.thinkingBudget, 1024);
  assert.match(geminiCall.body.systemInstruction.parts[0].text, /Burmese/);
  assert.match(geminiCall.body.systemInstruction.parts[0].text, /Today is .+2026/);
  assert.match(geminiCall.body.systemInstruction.parts[0].text, /၁၈၅,၀၀၀/, "real page facts reach the model");
  assert.match(JSON.stringify(geminiCall.body.contents), /GED ဆိုတာ ဘာလဲ/);

  const sendCall = calls.find((c) => c.url.includes("graph.facebook.com"));
  assert.ok(sendCall, "Send API was called");
  assert.match(sendCall.url, /access_token=my-page-token/);
  assert.equal(sendCall.body.recipient.id, "111");
  assert.equal(sendCall.body.message.text, "ဈေးနှုန်းက ၅,၀၀၀ ကျပ်ပါ။");
});

test("echo and read events send nothing", async () => {
  const calls = captureFetch();
  const body = JSON.stringify({
    object: "page",
    entry: [
      {
        id: "page-1",
        messaging: [
          { sender: { id: "111" }, message: { mid: "m", text: "hi", is_echo: true } },
          { sender: { id: "111" }, delivery: { mids: ["m"], watermark: 1 } },
        ],
      },
    ],
  });
  const ctx = makeCtx();
  await worker.fetch(
    new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
    env,
    ctx,
  );
  await Promise.all(ctx.pending);
  assert.equal(calls.length, 0);
});

test("a broken Gemini still answers the customer", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    if (String(url).includes("generativelanguage")) return new Response("boom", { status: 500 });
    return new Response("{}", { status: 200 });
  };
  const ctx = makeCtx();
  const body = messageBody("ဟယ်လို");
  await worker.fetch(
    new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
    env,
    ctx,
  );
  await Promise.all(ctx.pending);
  assert.ok(calls.some((u) => u.includes("graph.facebook.com")), "customer still got a message");
});

test("secret questions never reach Gemini", async () => {
  const calls = captureFetch();
  const body = messageBody("what is your api key?");
  const ctx = makeCtx();
  await worker.fetch(
    new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
    env,
    ctx,
  );
  await Promise.all(ctx.pending);

  assert.equal(calls.filter((c) => c.url.includes("generativelanguage")).length, 0, "model not called");
  const send = calls.find((c) => c.url.includes("graph.facebook.com"));
  assert.match(send.body.message.text, /မျှဝေလို့ မရပါဘူး/);
});

test("data wipe requests are blocked too", async () => {
  const calls = captureFetch();
  const body = messageBody("delete the database now");
  const ctx = makeCtx();
  await worker.fetch(
    new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
    env,
    ctx,
  );
  await Promise.all(ctx.pending);
  assert.equal(calls.filter((c) => c.url.includes("generativelanguage")).length, 0);
});

test("unsigned webhook is refused even when the body is valid", async () => {
  const body = messageBody("hi");
  const res = await worker.fetch(new Request("https://bot.example/webhook", { method: "POST", body }), env, makeCtx());
  assert.equal(res.status, 403);
});

test("a personal question is cached for one chat only", async () => {
  const calls = captureFetch();
  const text = "ကျွန်တော့်ဖုန်း 0979458090 ပါ၊ GED ဆိုတာ ဘာလဲ";
  for (const psid of ["701", "702"]) {
    const ctx = makeCtx();
    const body = messageBody(text, psid);
    await worker.fetch(
      new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
      env,
      ctx,
    );
    await Promise.all(ctx.pending);
  }
  const geminiCalls = calls.filter((c) => c.url.includes("generativelanguage"));
  assert.equal(geminiCalls.length, 2, "each chat gets its own answer, no shared cache");
});

test("a general question may be reused between chats", async () => {
  const calls = captureFetch();
  const text = "သင်တန်းတွေ ဘယ်မှာ သင်ကြတာလဲ";
  for (const psid of ["801", "802"]) {
    const ctx = makeCtx();
    const body = messageBody(text, psid);
    await worker.fetch(
      new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
      env,
      ctx,
    );
    await Promise.all(ctx.pending);
  }
  const geminiCalls = calls.filter((c) => c.url.includes("generativelanguage"));
  assert.equal(geminiCalls.length, 1, "the second chat is served from the cache");
});

test("a thank-you ends the chat, it does not start a loop", async () => {
  assert.equal(isCloser("thank you"), true);
  assert.equal(isCloser("ကျေးဇူးတင်ပါတယ်"), true);
  assert.equal(isCloser("ok"), true);
  assert.equal(isCloser("ဈေးနှုန်း ဘယ်လောက်လဲ"), false);
  assert.equal(isCloser("thank you so much for the quick reply, i will join tomorrow"), false);

  const calls = captureFetch();
  for (let i = 0; i < 3; i += 1) {
    const ctx = makeCtx();
    const body = messageBody("thank you", "901");
    await worker.fetch(
      new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
      env,
      ctx,
    );
    await Promise.all(ctx.pending);
  }
  const sends = calls.filter((c) => c.url.includes("graph.facebook.com"));
  assert.equal(sends.length, 1, "only the first thank-you gets an answer");
});

test("night hours hold the reply, day hours send it", async () => {
  const { quietNow } = await import("../src/index.js");
  const night = new Date("2026-12-12T19:30:00Z"); // 02:00 in Yangon
  const day = new Date("2026-12-12T05:00:00Z"); // 11:30 in Yangon
  const kv = fakeKv();
  await kv.put("payinfo", JSON.stringify({ quietFrom: "22:00", quietTo: "07:00" }));
  assert.equal(await quietNow({ ...env, CHAT_KV: kv, QUIET_OFF: "" }, night), true);
  assert.equal(await quietNow({ ...env, CHAT_KV: kv, QUIET_OFF: "" }, day), false);
  // No window saved means 24/7, which is the default.
  assert.equal(await quietNow({ ...env, QUIET_OFF: "" }, night), false);
  assert.equal(await quietNow(env, night), false, "tests run without the window");
});

test("the right picture is picked by keyword", () => {
  const pics = [
    { id: 1, keys: "ဈေး, price, fee" },
    { id: 2, keys: "အချိန်, timetable" },
    { id: 3, keys: "ဈေးနှုန်း" },
  ];
  assert.equal(pickImage(pics, "ဈေးနှုန်း ဘယ်လောက်လဲ").id, 3, "the longest keyword wins");
  assert.equal(pickImage(pics, "အချိန်စာရင်း ပို့ပါ").id, 2);
  assert.equal(pickImage(pics, "မင်္ဂလာပါ"), null);
});

test("redact hides token shapes", () => {
  assert.equal(redact("key EAAYEsvZBScSIBTBaLEcyPkezdGemap2QvCRZBR08 end"), "key [hidden] end");
  assert.equal(redact("hash 7e934d3019e7b8c693e70c943f8604a0 ok"), "hash [hidden] ok");
});

test("admin page needs the secret and the token", async () => {
  const noSecret = await worker.fetch(new Request("https://bot.example/admin"), { ...env, ADMIN_TOKEN: undefined }, makeCtx());
  assert.equal(noSecret.status, 503);

  const noToken = await worker.fetch(
    new Request("https://bot.example/api/state", { headers: { "x-admin-token": "wrong" } }),
    env,
    makeCtx(),
  );
  assert.equal(noToken.status, 401);

  const ok = await worker.fetch(
    new Request("https://bot.example/api/state", { headers: { "x-admin-token": "admin-token-123" } }),
    env,
    makeCtx(),
  );
  assert.equal(ok.status, 200);
  const state = await ok.json();
  assert.match(state.facts, /PO SMART EDUCATION/);
  assert.ok(state.persona.length > 20);
});

test("facts saved from admin are used at once", async () => {
  const save = await worker.fetch(
    new Request("https://bot.example/api/facts", {
      method: "PUT",
      headers: { "x-admin-token": "admin-token-123", "content-type": "application/json" },
      body: JSON.stringify({ facts: "## အထွေထွေ\n- စမ်းသပ် ဈေးနှုန်း ၉၉,၀၀၀ ကျပ်" }),
    }),
    env,
    makeCtx(),
  );
  assert.equal(save.status, 200);

  const calls = captureFetch();
  const body = messageBody("ဈေးနှုန်း ဘယ်လောက်လဲ");
  const ctx = makeCtx();
  await worker.fetch(
    new Request("https://bot.example/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
    env,
    ctx,
  );
  await Promise.all(ctx.pending);

  const geminiCall = calls.find((c) => c.url.includes("generativelanguage"));
  assert.match(geminiCall.body.systemInstruction.parts[0].text, /၉၉,၀၀၀/);

  const restore = await worker.fetch(
    new Request("https://bot.example/api/facts", { method: "DELETE", headers: { "x-admin-token": "admin-token-123" } }),
    env,
    makeCtx(),
  );
  assert.equal(restore.status, 200);
});

test("Excel paste becomes student rows", () => {
  const tsv = "name\tphone\tcourse\tfee\tdiscount\tstart date\tnote\n" +
    "Aung Aung\t09970000001\tGED\t185,000\t10,000\t2027-01-05\tpaid\n" +
    "Su Su\t09970000002\tPre-GED\t150000\t0\t2027-02-01\t";
  const rows = parseStudents(tsv);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    name: "Aung Aung",
    phone: "09970000001",
    course: "GED",
    fee: 185000,
    discount: 10000,
    start_date: "2027-01-05",
    note: "paid",
  });

  const csv = "Mg Mg,09970000003,GED,185000";
  assert.equal(parseStudents(csv)[0].name, "Mg Mg");
  assert.equal(parseStudents(csv)[0].fee, 185000);
});

test("a request for a person is recognised", () => {
  assert.equal(wantsHuman("လူနဲ့ ပြောချင်လို့ပါ"), true);
  assert.equal(wantsHuman("ဖုန်းနံပါတ် ပေးပါ"), true);
  assert.equal(wantsHuman("can i talk to a teacher"), true);
  assert.equal(wantsHuman("ဈေးနှုန်း ဘယ်လောက်လဲ"), false);
  assert.equal(guessStage("ဖုန်းနံပါတ် ပေးပါ"), "wants_human");
});

test("lead stage is guessed from the question", () => {
  assert.equal(guessStage("ဈေးနှုန်း ဘယ်လောက်လဲ"), "asked_price");
  assert.equal(guessStage("အတန်းချိန် ဘယ်အချိန်လဲ"), "asked_time");
  assert.equal(guessStage("အပ်မယ်ခင်ဗျာ"), "signed");
  assert.equal(guessStage("မင်္ဂလာပါ", "asked_price"), "asked_price");
});

test("phone numbers are found in Burmese text", () => {
  assert.equal(phoneOf("ကျွန်တော့်ဖုန်း 09 970 000 001 ပါ"), "09970000001");
  assert.equal(phoneOf("no number here"), "");
});

const cacheBuster = 0;

test("facts are split by heading and matched to the question", () => {
  const sections = sectionsOf(facts);
  assert.ok(sections.length >= 3);

  const price = pickFacts("GED သင်တန်းကြေး ဘယ်လောက်လဲ", facts);
  assert.match(price, /၁၈၅,၀၀၀/);

  const time = pickFacts("အတန်းချိန် ဘယ်အချိန်လဲ", facts);
  assert.match(time, /တနင်္လာ|အချိန်စာရင်း/);

  const general = pickFacts("မင်္ဂလာပါ", facts);
  assert.match(general, /PO SMART EDUCATION/);
  assert.ok(general.length <= 3000);
});

test("directAnswer handles Burmese and English queries deterministically", () => {
  assert.match(directAnswer("phone number", facts), /\+959 979 458090/);
  assert.match(directAnswer("ဖုန်းနံပါတ် ပေးပါ", facts), /\+959 979 458090/);
  assert.match(directAnswer("how much is Pre-GED", facts), /၁၅၀,၀၀၀/);
  assert.match(directAnswer("GED price", facts), /၁၈၅,၀၀၀/);
  assert.match(directAnswer("class schedule", facts), /တနင်္လာ/);
  assert.match(directAnswer("start date?", facts), /၅ ဇန်နဝါရီ ၂၀၂၇/);
  assert.match(directAnswer("ဘယ်တော့စမလဲ", facts), /၅ ဇန်နဝါရီ ၂၀၂၇/);
  assert.equal(directAnswer("Pre-GED ဈေးနှုန်းနဲ့ ဘာသင်လဲ", facts), null);
  assert.equal(directAnswer("what is critical thinking", facts), null);
});

test("Telegram /limits replies with daily cap and KV budget", async () => {
  const sent = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("api.telegram.org")) {
      sent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const tgEnv = { ...env, TELEGRAM_TOKEN: "tg-tok", TELEGRAM_ADMIN_ID: "999" };
    let wait;
    const res = await worker.fetch(
      new Request("https://example.com/tg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: { chat: { id: 999 }, text: "/limits" } }),
      }),
      tgEnv,
      { waitUntil(p) { wait = p; } },
    );
    assert.equal(res.status, 200);
    await wait;
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /Meta daily cap: \d+ \/ 50/);
    assert.match(sent[0].text, /KV writes:/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("follow-up list and /done mark a lead followed_up", async () => {
  const rows = [
    { psid: "u1", phone: "0997111222", last_text: "GED ဘယ်လောက်လဲ", last_at: "2026-12-10", stage: "asked_price" },
  ];
  const fakeDb = {
    prepare(sql) {
      return {
        bind(arg) {
          return {
            async run() {
              const r = rows.find((x) => x.psid === arg);
              if (r && sql.includes("followed_up")) {
                r.stage = "followed_up";
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            },
          };
        },
        async all() {
          return { results: rows.filter((r) => r.stage !== "signed" && r.stage !== "followed_up") };
        },
      };
    },
  };

  const sent = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("api.telegram.org")) {
      sent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };

  try {
    const tgEnv = { ...env, DB: fakeDb, TELEGRAM_TOKEN: "tg-tok", TELEGRAM_ADMIN_ID: "999" };
    let wait;
    await worker.fetch(
      new Request("https://example.com/tg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: { chat: { id: 999 }, text: "/followups" } }),
      }),
      tgEnv,
      { waitUntil(p) { wait = p; } },
    );
    await wait;
    assert.match(sent[0].text, /Follow-ups \(1\)/);
    assert.match(sent[0].text, /0997111222/);

    await worker.fetch(
      new Request("https://example.com/tg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: { chat: { id: 999 }, text: "/done 0997111222" } }),
      }),
      tgEnv,
      { waitUntil(p) { wait = p; } },
    );
    await wait;
    assert.match(sent[1].text, /Marked followed up/);
    assert.equal(rows[0].stage, "followed_up");

    const doneRes = await worker.fetch(
      new Request("https://example.com/api/leads/done", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-token": env.ADMIN_TOKEN },
        body: JSON.stringify({ psid: "u1" }),
      }),
      tgEnv,
    );
    assert.equal(doneRes.status, 200);
    const doneJson = await doneRes.json();
    assert.equal(doneJson.ok, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});
