# Heleket TOPUP Bot

A Telegram bot built with **TypeScript** and [grammY](https://grammy.dev) that
generates crypto **payment links** via the [Heleket](https://doc.heleket.com)
payment gateway. Optionally emails you when a payment is received.

It is **modular by design**: the payment-link path and the notification path are
fully decoupled, so **if email/webhooks are misconfigured or down, `/pay`
still produces a functional payment link.**

## Project structure

```
heleket/
├── src/
│   ├── index.ts              # Composition root: wires the 3 subsystems, lifecycle
│   ├── config.ts             # Env parsing & validation
│   ├── logger.ts             # Leveled logger (no deps)
│   ├── heleket/
│   │   ├── client.ts         # Heleket API client (POST /v1/payment)
│   │   ├── signature.ts      # Request/webhook signing (md5(base64(body)+key))
│   │   └── types.ts          # API request/response/webhook types
│   ├── bot/
│   │   ├── bot.ts            # Bot wiring & startup
│   │   ├── commands.ts       # /start /help /pay /stop (Heleket client only)
│   │   ├── messages.ts       # User-facing copy & HTML rendering
│   │   └── state.ts          # Pause state + admin check
│   ├── notifications/
│   │   ├── mailer.ts         # SMTP transport (optional, lazy)
│   │   └── notifier.ts       # Formats & sends payment emails (never throws)
│   └── webhook/
│       ├── server.ts         # HTTP server (best-effort; can't crash the bot)
│       └── handler.ts        # Path + signature auth, dispatch to notifier
├── .env.example              # Template — copy to .env
├── package.json
├── tsconfig.json
├── README.md
└── NOTIFICATIONS.md          # Webhook + email setup / deploy guide
```

## Why it stays up when notifications fail

- `bot/commands.ts` imports **only** the Heleket client, config and rendering —
  never the mailer or webhook code. `/pay` cannot be broken by SMTP.
- `notifications/notifier.ts#notifyPayment` **never throws** — it logs and
  returns. The webhook handler fires it and acks immediately.
- `webhook/server.ts` swallows bind/runtime errors (e.g. port in use); the bot
  keeps long-polling regardless.
- Email is **optional**: if `SMTP_HOST`/`MAIL_TO` are blank it's disabled and the
  bot runs normally.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a bot with [@BotFather](https://t.me/BotFather) and copy the token.

3. Get your **Merchant UUID** and **Payment API key** from the Heleket dashboard.

4. Copy the env template and fill it in:

   ```bash
   cp .env.example .env
   ```

   At minimum set `BOT_TOKEN`, `HELEKET_MERCHANT_ID`, and `HELEKET_API_KEY`.

## The `/pay` command

`/pay` calls Heleket — `POST /v1/payment` with a unique `order_id` — so it
creates a **brand-new invoice (payment link) every time it is run**. Auth is the
`merchant` + `sign` headers (`sign = md5(base64(body) + API_KEY)`).

- `/pay` → uses `DEFAULT_AMOUNT`.
- `/pay 50` → creates a $50 invoice (bounded by `MIN_AMOUNT`/`MAX_AMOUNT`).

By default the invoice is priced in `PAYMENT_CURRENCY` (USD) and the customer
pays `PAYMENT_TO_CURRENCY` (USDT) on `PAYMENT_NETWORK` (tron / TRC-20).

### Provider anonymity (user-facing)

The bot is **provider-neutral to end users**: replies contain only the on-chain
address, the exact amount to send, and a QR — none of which reveal the payment
provider. The hosted checkout URL *does* carry the provider's domain, so it is
**hidden by default** and only included when `SHOW_PAYMENT_URL=true` (or as a
fallback when the provider returns no upfront address — which is why anonymous
address mode needs `PAYMENT_TO_CURRENCY` + `PAYMENT_NETWORK` set). The provider
name only appears in server-side config/logs, never in chat. To hide the
provider even when showing a link, you'd need a white-label/custom checkout
domain from the provider (or a reverse proxy) — that's infra, not code.

## Notifications (optional)

Heleket has no email feature — only outgoing webhooks. The bot runs a small HTTP
server that receives payment callbacks and emails you. See
[NOTIFICATIONS.md](NOTIFICATIONS.md) for the full setup, deploy and HTTPS guide.

## Scripts

| Command             | Description                              |
| ------------------- | ---------------------------------------- |
| `npm run dev`       | Run in watch mode (tsx, no build needed) |
| `npm run build`     | Compile TypeScript to `dist/`            |
| `npm start`         | Run the compiled bot from `dist/`        |
| `npm run typecheck` | Type-check without emitting              |

## Adding features

Each concern lives in its own module. To add a command: write a handler in
`src/bot/commands.ts` (it receives the Heleket client), register it in
`src/bot/bot.ts`, and add an entry to `commandList` so it shows in the Telegram
menu.
