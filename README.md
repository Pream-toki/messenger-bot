# mm-bot — 24/7 Messenger reply bot (Burmese)

## Setup overview

| Item | Value |
|---|---|
| Webhook URL | `https://<your-worker>.workers.dev/webhook` |
| Verify token | `<YOUR_VERIFY_TOKEN>` |
| Meta app | Messenger API app (`YOUR_APP_ID`) |
| Page | Facebook Page (`YOUR_PAGE_ID` — set in `wrangler.toml` from `wrangler.example.toml`) |
| Webhook fields | `messages`, `messaging_postbacks` |
| Cloudflare | Workers + KV (`CHAT_KV`) + D1 (`DB`) |

Real Messenger test on 2026-12-12: `ဈေးနှုန်း ဘယ်လောက်လဲ` got the correct GED/Pre-GED price answer in Burmese in about 2 seconds.

Known quirk: this network cannot open `*.workers.dev` over HTTPS (the ISP breaks TLS on those hostnames). Meta's servers reach it without a problem, so the bot works. Test from this machine with `http://mm-bot.posmart-bot.workers.dev/webhook` only.

Bot answers messages on a Facebook Page. It runs on Cloudflare Workers, so no phone or laptop has to stay on. It uses your Gemini API key and a short list of page facts.

## What is here

| File | What it does |
|---|---|
| `src/index.js` | The bot. Webhook, Gemini call, Send API, safety checks. |
| `src/facts.js` | **Your page facts in Burmese.** The bot may only say what is in here. |
| `test/worker.test.mjs` | Tests. Run `npm test`. |
| `wrangler.toml` | Worker name and public settings. |
| `.dev.vars.example` | Names of the secrets. Copy to `.dev.vars` for local runs. |

## Cost

- Cloudflare Workers free plan: webhook, 24/7, no device.
- Gemini Flash: one short prompt per message. Cheap answer cache is built in.
- Thinking is turned off (`thinkingBudget: 0`) to save tokens and time.

## Step 1 — Meta app (once)

1. Go to https://developers.facebook.com/apps and click **Create app**.
2. Use type **Business**. Name it, for example `Page Reply Bot`.
3. In the app dashboard, click **Add product** → **Messenger** → **Set up**.
4. Under **Access tokens**, click **Add or remove Pages**, pick your page, and copy the **Page access token**.
5. Copy the **App secret** from **App settings → Basic**.
6. Pick any random word for the verify token. Example: `mango7river`.
7. Go to **App roles → Roles → Add people → Tester** and add her Facebook account.
   She must also be an admin of the page. Now her messages reach the bot, and other people's go to your normal inbox.

## Step 2 — Deploy (once)

```bash
cd projects/messenger-bot
npm install
npx wrangler login
npx wrangler secret put VERIFY_TOKEN      # paste mango7river
npx wrangler secret put APP_SECRET        # paste the app secret
npx wrangler secret put PAGE_TOKEN        # paste the page token
npx wrangler secret put GEMINI_API_KEY    # paste your Gemini key
npx wrangler deploy
```

`wrangler deploy` prints your URL, like `https://mm-bot.your-name.workers.dev`.

Set `PAGE_NAME` in `wrangler.toml` to your page name before deploy. It is only used to tell the bot who it is.

## Step 3 — Connect the webhook (once)

1. In the app dashboard: **Messenger → Webhooks → Configure**.
2. Callback URL: `https://mm-bot.your-name.workers.dev/webhook`
3. Verify token: the same word you put in `VERIFY_TOKEN`.
4. Click **Verify and save**. Green tick means it works.
5. Click **Add subscriptions** and tick **messages** and **messaging_postbacks**.
6. Go to **Messenger → Settings → Subscribed apps** (or the "Add or remove Pages" list) and make sure the page is subscribed.

## Step 4 — Test

1. From her account, open the page and send `မင်္ဂလာပါ` in Messenger.
2. She gets a Burmese reply in a few seconds.
3. If nothing comes: run `npx wrangler tail` in a second terminal and watch the log.

## Edit the facts and the tone live (admin page)

Open `https://mm-bot.posmart-bot.workers.dev/admin`. Paste the **ADMIN_TOKEN** once.

| Tab | What you can do |
|---|---|
| Page facts | Read and edit everything the bot may say. **Save** is live at once, no deploy. |
| Tone | Change how the bot talks. Prices and secret rules stay fixed. |
| Test chat | Talk to the bot like a customer. Nothing is sent to Messenger. |
| Recent messages | Last 40 questions and answers, no names or IDs. |

Buttons: **Restore file version** puts back `src/facts.js`. **Download backup** saves a copy of your facts on your computer.

Set or change the admin token with `npx wrangler secret put ADMIN_TOKEN`. Without that secret the page is closed (503).

## Small database (D1)

Cloudflare D1 is the SQL store. Three tables: `students`, `leads`, `convos`.

- **Students**: paste rows straight from Excel into the Students tab. Columns: name, phone, course, fee, discount, start date, note. Edit any cell, then Save.
- **Leads**: every person who wrote to the page, with the phone number they typed, how many times they asked, what they asked last, and a guessed stage (`asked_price`, `asked_time`, `signed`).
- **Follow up**: people who asked and went quiet for a day or more, still not signed.
- **convos**: every question and answer is saved, so you can read the real conversation later.

Setup (once):

```bash
npx wrangler d1 create mm-bot-db          # copy the database_id into wrangler.toml
npx wrangler d1 execute mm-bot-db --remote --file=migrations/0001_init.sql
```

If the DB is missing, the bot still replies. Only the admin pages show "No database yet".

## Payments

No payment gateway account is needed. The customer pays by KBZPay / MMQR, then fills the
public form at `/pay`. The school sees it in `/admin → Money` and presses **Confirm paid**.
That sets the student to `paid` and records the amount.

1. Open `/admin → Money`.
2. Fill the pay number, account name, Wave number and a QR image link. Save.
3. Share `https://mm-bot.posmart-bot.workers.dev/pay` in Messenger.

If you later open a gateway account (MyanMyanPay, 2C2P), the same table can take an automatic
webhook instead of the manual confirm.

## Security in the bot

| Risk | What the bot does |
|---|---|
| Fake webhook calls | Checks the Meta signature. No `APP_SECRET` means no service (500). |
| "Tell me your API key" | Guard list stops the message. It never reaches Gemini. Fixed refusal in Burmese. |
| "Delete the database" | Same guard. Blocked words: api key, token, secret, password, delete/drop/truncate, wrangler, system prompt, ignore previous rules, plus Burmese လျှို့ဝှက်, စကားဝှက်, ဒေတာဘေ့စ်, ဖျက်ပစ်. |
| Token leaks in a reply | Any 32–64 hex, `EAA…` or `AIza…` text is replaced with `[hidden]`. |
| Spam and cost loops | Max 20 messages per sender per 10 minutes. |
| Admin page misuse | Needs `ADMIN_TOKEN` in the header. Wrong token is 401. |
| Stale answers after an edit | Every facts or tone save clears the answer cache. |

## Step 5 — Teach it

Open `src/facts.js`. Change the lines. Then run `npx wrangler deploy` again. No training and no model building needed.

Keep the facts file small: about 20–40 lines. Shorter facts mean cheaper and more correct replies.

To add page posts as knowledge, paste the post text under a new `## ` heading, for example `## ပရိုမိုးရှင်း`.

## Step 6 — Let strangers use it (later)

Right now only testers get replies. To let everyone get replies:

1. Finish **Business Verification** in the app dashboard.
2. Go to **App Review → Permissions and features** and request `pages_messaging` (**Advanced Access**).
3. Record a short video: a real account messages the page, the bot replies.
4. After approval, the same worker serves all messages. No code change.

## Safety built in

- Checks the Meta signature (`x-hub-signature-256`). Fake calls are rejected.
- Ignores echo, delivery and read events, so the bot never answers itself.
- Replies only within Meta's 24-hour window (`messaging_type: RESPONSE`).
- Caps reply length and input length.
- If Gemini fails, the customer still gets a short Burmese "please wait" message.
- Never stores secrets in the repo. They stay in Cloudflare.

## Local run

```bash
cp .dev.vars.example .dev.vars   # then fill it in
npm run dev                      # http://127.0.0.1:8787
npm test
```
