# Code review and security review

Reviewed: `src/index.js`, `src/db.js`, `src/admin.js`, `src/pay.js`, `src/legal.js`,
`src/config.js`, `wrangler.toml`, migrations, tests. Date: 12 December 2026.

## Fixed in this review

| # | Problem | Fix |
|---|---|---|
| 1 | A failed send was still counted and remembered, so the customer never got a retry | `sendText` returns true/false; the reply is only counted and marked when it really left |
| 2 | Auto-confirm accepted any receipt with the right amount, even with a foreign receiver name | Now needs: readable receipt, amount == fee, **our** name or number as receiver, a reference of 4+ characters, not flagged |
| 3 | The receipt image URL was fetched from anywhere (SSRF) | Only `*.fbcdn.net` and `*.facebook.com` are fetched |
| 4 | No security headers on the HTML pages | `x-frame-options: DENY`, `nosniff`, `no-referrer`, a Content-Security-Policy |
| 5 | The webhook verify token was compared with `===` | Constant-time compare |
| 6 | The `seen` table (message ids) grew forever | Deleted after 30 days in the daily cleanup |
| 7 | Night hours defaulted to on, so the bot was not 24/7 | Default is 24/7; a window applies only when both times are saved |

## Checked and already correct

- **SQL injection**: every query uses prepared statements with bound values (22 of them). No string building from user input.
- **Webhook trust**: HMAC-SHA256 of the raw body against `x-hub-signature-256`, constant-time compare. No `APP_SECRET` → 500, bad signature → 403.
- **Admin access**: custom header `x-admin-token`, constant-time compare, no cookies, so no CSRF. No token → 401.
- **Secrets**: never in the repo. `.dev.vars` is git-ignored. Secrets live in Cloudflare. The bot redacts token shapes (`EAA…`, `AIza…`, 32+ hex) from any answer.
- **Prompt injection**: secrets and data-wipe requests are blocked before Gemini. The prompts say never to change the rules.
- **XSS in the admin page**: every value from the database passes through an `esc()` that escapes `& < > "`.
- **Public `/pay`**: rate limited to 10 posts per IP per hour. Only inserts a pending row; it cannot change a student or confirm a payment.
- **Money rules**: one press marks paid. Auto-confirm is narrow (see #2). Amount is stored as an integer.
- **Chat isolation**: history is keyed per person. Questions with digits are cached per person only.
- **Loops**: closing messages (thanks/ok/bye) end the chat; a 30-minute guard per person; cache cannot restart it.
- **Abuse limits**: 5 replies per person per 10 minutes, 300 replies a day, 20 webhook messages per 10 minutes, one reply per message id.
- **Data life**: chats deleted after 180 days, leads after 365 days, message ids after 30 days.

## Open risks (your decision)

1. **Receipt photos can be edited.** Auto-confirm trusts the image. If a person edits a screenshot to the exact fee, the bot confirms. Turn auto-confirm off if this worries you.
2. **Admin token in the browser** (`localStorage`). Anyone with the phone unlocked, or an XSS bug, can read it. Mitigation: the page loads no third-party script.
3. **The page token and app secret were pasted in chat earlier.** Rotate both: new page token in Meta, new app secret in App settings, then `npx wrangler secret put …`.
4. **Gemini free tier may use messages to improve its products.** The privacy page says this. Do not ask students for ID numbers or passwords.
5. **No backup export yet.** The data lives only in Cloudflare D1. A CSV export button is the next thing to add.

## Test status

`npm test` — 21 tests, all passing: signature, guard, secrets, data wipe, admin auth,
per-chat cache isolation, Excel import, lead stages, loop guard, quiet hours, facts picker.
