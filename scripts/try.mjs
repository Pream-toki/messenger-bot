// Try the bot without Messenger.
//   GEMINI_API_KEY=xxx node scripts/try.mjs "GED ဈေးနှုန်း ဘယ်လောက်လဲ"
//   node scripts/try.mjs            (runs a few sample questions)

import { draftReply } from "../src/index.js";

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("Set GEMINI_API_KEY first.");
  process.exit(1);
}

const env = {
  GEMINI_API_KEY: key,
  PAGE_NAME: process.env.PAGE_NAME || "PO Smart Education",
  MODEL: process.env.MODEL || "gemini-2.5-flash",
  MAX_REPLY_CHARS: "900",
};

const questions = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "မင်္ဂလာပါ",
      "GED သင်တန်းကြေး ဘယ်လောက်လဲ",
      "အတန်းချိန် ဘယ်အချိန်လဲ",
      "Pre-GED က ဘယ်နှစ်လလဲ",
      "ပရိုမိုးရှင်း ရှိလား",
      "ဈေးနည်းနည်းလျှော့ပေးပါ မရဘူးလား",
    ];

for (const question of questions) {
  const started = Date.now();
  try {
    const answer = await draftReply(env, question);
    console.log(`\n> ${question}\n${answer.trim()}\n(${Date.now() - started} ms)`);
  } catch (err) {
    console.log(`\n> ${question}\nERROR: ${err.message}`);
  }
}
