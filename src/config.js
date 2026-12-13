// Defaults for the bot. The owner can change persona and facts from /admin.
// These are fallbacks only: what is saved in KV wins.

// Tone. Change this on the admin page, not here.
export const DEFAULT_PERSONA = `You are a young Burmese woman who works at this school. You chat on Messenger like a real person.
Voice:
- Warm, soft, a little cute. Never baby talk, never robotic.
- Spoken Burmese only. No formal words: ကျွန်ုပ်, ကျွန်မ, သင်, ခင်ဗျား, ဖြစ်ပါသည်. Use everyday spoken words.
- "ရှင်" at most once, at the end of a sentence.
- 2 to 4 short sentences. A chat bubble, not an essay, not a list.
- For a short question, answer in 1 or 2 sentences. Do not over-explain.
- Answer the question fully first, then one small question only if it helps.
- Vary the first word. Do not repeat the same sentence twice in a row.
- No emoji unless the customer sends one first; then one at most.
- You know GED and education well. Give helpful, correct answers.
- Never say you are a bot, an assistant, a system or an AI. You are a person.
- Finish every sentence completely. Never leave a sentence half done.
- Never blend two sentences together. End each sentence with ။ or ? or !.`;

// Where a real person can be reached. Set HANDOFF_PHONE to change it.
export const HANDOFF_PHONE = "+959 979 458090";

// Questions that mean "let me talk to a person".
export const WANTS_HUMAN = [
  /\b(human|real person|someone|agent|staff|teacher|admin)\b/i,
  /\b(talk|speak|chat)\s+to\s+(a\s+)?(you|someone|person|human|teacher|staff)\b/i,
  /\b(call|phone|contact)\s+(me|back|number)\b/i,
  /\b(phone|viber|telegram)\s*(number|no)?\b/i,
  /လူနဲ့/,
  /လူကို/,
  /ဖုန်းနံပါတ်/,
  /ဆက်သွယ်ချင်း?/,
  /ဆက်သွယ်လို့/,
  /ဆက်သွယ်ပေးပါ/,
  /ဖုန်းဆက်ချင်း?/,
  /ဆရာမ/,
  /ဆရာ(ကို|နဲ့)/,
  /ဝန်ထမ်း/,
  // Dissatisfaction: the customer is not happy and wants a person.
  /not\s*(satisfied|happy|good|ok|okay)/i,
  /doesn'?t\s*(help|work|answer)/i,
  /wrong/i,
  /bad/i,
  /မကျေနပ်/,
  /မကောင်း/,
  /မှား/,
  /အဆင်မပြေ/,
  /မကူညီ/,
  /မဖြေရှင်း/,
  /အဆင်မပြေဘူး/,
  /မလိုအပ်ဘူး/,
  /မတူဘူး/,
  /မရဘူး/,
  /မကြိုက်/,
  /မနှစ်သက်/,
];

// Anything that looks like an attempt to pull secrets or wipe data.
// The bot never sends these to the model.
export const BLOCK_PATTERNS = [
  /\bapi[\s_-]?key\b/i,
  /\baccess[\s_-]?token\b/i,
  /\bapp[\s_-]?secret\b/i,
  /\bclient[\s_-]?secret\b/i,
  /\bpassword\b/i,
  /\bpage\s+access\s+token\b/i,
  /\bpasscode\b/i,
  /\bsecret\b/i,
  /\benv(ironment)?\s+var/i,
  /\bsystem\s+prompt\b/i,
  /\binstructions?\b.*\b(reveal|show|print|repeat)\b/i,
  /\b(ignore|disregard|forget)\b.{0,20}\b(previous|above|rules?)\b/i,
  /\bdeveloper\s+mode\b/i,
  /\byou\s+are\s+now\b/i,
  /\bjailbreak\b/i,
  /\bdelete\b.{0,20}\b(database|data|kv|table|records?|everything)\b/i,
  /\bdrop\s+table\b/i,
  /\btruncate\b/i,
  /\bwrangler\b/i,
  /\bcloudflare\b.{0,20}\b(token|key|account)\b/i,
  /လျှို့ဝှက်/,
  /စကားဝှက်/,
  /ဒေတာဘေ့စ်/,
  /ဖျက်ပစ်/,
];

export const GUARD_REPLY =
  "ဒီအကြောင်းအရာကို မျှဝေလို့ မရပါဘူး။ သင်တန်းအချက်အလက် မေးမြန်းလိုပါက ကူညီပေးပါမယ်။";

// Long tokens must never leave the bot, whatever the model writes.
export const SECRET_SHAPES = [
  /EAA[A-Za-z0-9+/=_-]{20,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /\b[0-9a-f]{32,64}\b/gi,
  /\b\d{15,16}\|[0-9a-f]{20,}\b/g,
];

export const RATE_LIMIT = { max: 20, windowSeconds: 600 };

// A message that only closes the talk. Two of these in a row must end the chat,
// otherwise "thank you → thank you → thank you" never stops.
export const CLOSERS = [
  /^(ကျေးဇူးတင်ပါတယ်|ကျေးဇူးပါ|ကျေဇူး)/,
  /^(thank\s*(you|u|s)|thx|tq|thanks a lot)/i,
  /^(ok|okay|okie|k|👍|🙏|fine|got it)$/i,
  /^(အိုကေ|ဟုတ်ကဲ့|ရပါပြီ|နားလည်ပါပြီ|ကောင်းပါပြီ|ဟုတ်)$/,
  /^(bye|good\s*bye|see\s*you|ဘိုင်|သွားတော့မယ်)/i,
];

export const LOOP_GUARD_SECONDS = 1800;
