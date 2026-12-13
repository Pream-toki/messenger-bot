# mm-bot — 24/7 Burmese Messenger Bot

[![CI](https://github.com/Pream-toki/messenger-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/Pream-toki/messenger-bot/actions/workflows/ci.yml)

Serverless Facebook Page Messenger assistant built on **Cloudflare Workers + D1 + KV** with Gemini primary + Groq fallback, a private `/admin` dashboard, `/pay` receipt verification, and a natural-language Telegram admin bot.

## Architecture

```
Messenger Webhook (/webhook, HMAC-SHA256) ─┐
Cron Inbox Poller (*/1 * * * *)            ├─▶ Deterministic Router (directAnswer)
Telegram Admin (/tg, secret + admin ID)   ─┘        │ (miss)
                                                    ▼
                                         Gemini 2.5/3.5 ─▶ Groq Fallback
                                                    │
                                                    ▼
                                      D1 (leads, students, payments) + KV (cache, facts)
```

## Key Features

| Module | Purpose |
|---|---|
| [src/index.js](src/index.js) | Webhook verification, cron poller, deterministic Q&A, Gemini/Groq failover, Telegram admin agent. |
| [src/db.js](src/db.js) | D1 queries for students, leads, follow-ups, payments, and image metadata. |
| [src/admin.js](src/admin.js) | Single-file `/admin` UI (token-gated, CSP-protected, CSV export, live KV facts editor). |
| [src/pay.js](src/pay.js) | Rate-limited `/pay` page + receipt vision verification. |
| [src/config.js](src/config.js) | Prompt-injection guard (`BLOCK_PATTERNS`), secret redaction (`SECRET_SHAPES`), rate limits. |
| [SECURITY.md](SECURITY.md) | STRIDE threat model and trust boundaries. |

## Local & CI Verification

```bash
npm ci
npm run check:secrets   # 0-dependency secret scanner
npm test                # 25 unit & integration tests
```

## Setup Overview

1. Copy `wrangler.example.toml` to `wrangler.toml` and fill your `PAGE_ID`, KV namespace ID, and D1 database ID.
2. Copy `.dev.vars.example` to `.dev.vars` for local dev (`npx wrangler dev`).
3. Apply D1 migrations (`migrations/0001_init.sql` through `0005_images.sql`).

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

Open `https://<your-worker>.workers.dev/admin`. Paste your **ADMIN_TOKEN** once.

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
