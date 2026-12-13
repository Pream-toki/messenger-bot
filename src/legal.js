// Public legal pages. Meta requires a privacy policy URL before it will let
// the app answer people outside the app roles (App Review -> pages_messaging).

const STYLE = `
  body{margin:0;background:#f6f5f2;color:#1d1d1b;font:16px/1.65 system-ui,"Segoe UI",Padauk,sans-serif}
  main{max-width:720px;margin:0 auto;padding:40px 20px 80px}
  h1{font-size:26px;margin:0 0 6px}h2{font-size:18px;margin:28px 0 8px}
  .muted{color:#6b6b66;font-size:14px}ul{padding-left:20px}li{margin:6px 0}
  a{color:#0b6b4f}footer{margin-top:40px;border-top:1px solid #ddd8ce;padding-top:16px}
`;

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — PO Smart Education</title><style>${STYLE}</style></head>
<body><main>${body}
<footer class="muted">PO SMART EDUCATION (For Innovative Learning) · Messenger: @posmarteducation ·
Phone / WhatsApp: +959 979 458090</footer></main></body></html>`;
}

const CONTACT = `<p>Contact us: <b>+959 979 458090</b> (phone / WhatsApp) or the page
<a href="https://www.facebook.com/posmarteducation">@posmarteducation</a>.</p>`;

export function privacyPage() {
  return page(
    "Privacy Policy",
    `<h1>Privacy Policy</h1>
<p class="muted">Last updated: 12 December 2026</p>

<p>PO SMART EDUCATION ("we") runs a Messenger reply assistant on our Facebook Page.
This page explains what we collect when you message us.</p>

<h2>What we collect</h2>
<ul>
<li>Your message text, and the time you sent it.</li>
<li>Your page-scoped ID (a number Meta gives us for your conversation; not your profile).</li>
<li>Your phone number, only if you type it in a message.</li>
<li>Anything you choose to tell us, such as your name or which class you want.</li>
</ul>

<h2>Why we use it</h2>
<ul>
<li>To answer your question about our classes, prices, timetable and enrolment.</li>
<li>To let a teacher follow up if you ask for a person or leave your phone number.</li>
<li>To see which questions are common, so we can improve the answers.</li>
</ul>

<h2>Who processes it</h2>
<ul>
<li><b>Meta Platforms</b> delivers the messages (Messenger Platform).</li>
<li><b>Cloudflare</b> runs the reply service and stores the conversation log.</li>
<li><b>Google (Gemini API)</b> writes the reply from your message. On Google's free API tier,
message content may be used by Google to improve its products, as described in
Google's API terms. Do not send sensitive personal data, passwords or ID numbers.</li>
</ul>
<p>We never sell your data, and we never share it for advertising.</p>

<h2>How long we keep it</h2>
<p>Conversation logs are kept up to 180 days. Phone numbers you leave for follow-up are kept
until you enrol or ask us to delete them.</p>

<h2>Your choices</h2>
<p>You can ask us to delete your conversation at any time. Message the page with
"delete my data", or call us, and we remove it. You can also stop messaging us at any time.</p>

${CONTACT}
<p>သင့်စာများကို ကျွန်ုပ်တို့ သင်တန်းအချက်အလက် ဖြေကြားရန်နှင့် ဆက်သွယ်ရန်သာ အသုံးပြုပါသည်။
မည်သူ့ကိုမျှ ရောင်းချခြင်း မရှိပါ။ သင့်စာများကို ဖျက်ပေးရန် Messenger မှ ပြောနိုင်ပါသည်။</p>`,
  );
}

export function termsPage() {
  return page(
    "Terms of Use",
    `<h1>Terms of Use</h1>
<p class="muted">Last updated: 12 December 2026</p>
<p>The Messenger assistant answers questions about PO SMART EDUCATION classes: GED and
Pre-GED, prices, timetable and enrolment.</p>
<ul>
<li>Answers are automated. They are for information only and do not create a contract.</li>
<li>Prices, dates and promotions can change. The price confirmed by our team is the final one.</li>
<li>Do not use the assistant to send illegal, abusive or misleading content.</li>
<li>Do not try to obtain passwords, keys or other people's data through the assistant.</li>
</ul>
${CONTACT}`,
  );
}

export function dataDeletionPage() {
  return page(
    "Data Deletion",
    `<h1>Data Deletion Instructions</h1>
<p>To delete the messages you sent to our Messenger assistant and your phone number,
do one of these:</p>
<ul>
<li>Message the page <a href="https://www.facebook.com/posmarteducation">@posmarteducation</a> with the words
<b>delete my data</b>.</li>
<li>Call or WhatsApp <b>+959 979 458090</b> and say you want your chat data deleted.</li>
</ul>
<p>We delete the conversation log and the phone number within 7 days, and confirm to you in
Messenger. No other copy is kept.</p>
${CONTACT}`,
  );
}
