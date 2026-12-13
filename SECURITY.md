# Security & Threat Model (STRIDE)

`mm-bot` is designed for public-facing Messenger webhooks + private admin operations on Cloudflare Workers, KV, and D1.

## Trust Boundaries
1. **Public Internet → Worker (`/webhook`, `/pay`, `/tg`)**
   - `/webhook` verifies `x-hub-signature-256` (HMAC-SHA256 over raw body, constant-time compare) before processing.
   - `/tg` checks `x-telegram-bot-api-secret-token` (when set) and restricts replies strictly to `TELEGRAM_ADMIN_ID`.
   - `/pay` is IP rate-limited (10/hour) and can only insert `pending` rows; it cannot confirm payments or modify students.
2. **Worker → Admin (`/admin`, `/api/*`)**
   - Protected by `x-admin-token` header with constant-time compare (`sameSecret`), `X-Frame-Options: DENY`, `nosniff`, and strict CSP.
   - Zero third-party scripts loaded on `/admin`.
3. **User Input → LLM (Gemini / Groq)**
   - `BLOCK_PATTERNS` intercepts prompt-injection, secret-extraction, and destructive SQL/KV requests before reaching any model.
   - `SECRET_SHAPES` redacts token-shaped strings (`EAA...`, `AIza...`, 32–64 hex) from all outbound replies.
   - Receipt URLs fetched for vision verification are allowlisted to `*.fbcdn.net` and `*.facebook.com` (SSRF mitigation).

## Secret Management
- All runtime secrets (`PAGE_TOKEN`, `APP_SECRET`, `ADMIN_TOKEN`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `TELEGRAM_TOKEN`, `TELEGRAM_ADMIN_ID`) live in Cloudflare Worker secrets (`npx wrangler secret put ...`), never in git.
- CI enforces `npm run check:secrets` on every push and pull request.
