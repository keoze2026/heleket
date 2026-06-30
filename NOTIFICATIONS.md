# Payment Email Notifications (Heleket)

Email alerts whenever a Heleket invoice is **paid**, deployed on a VPS. The
notification path is fully optional — the bot keeps generating payment links
even if every part of this is unconfigured or broken.

---

## 1. How it works (per the Heleket docs)

Heleket has **no email feature**. Its only payment-event mechanism is an
**outgoing webhook** it POSTs to the `url_callback` you set on each invoice. Each
callback includes a `status` field (`paid`, `paid_over`, `confirm_check`,
`wrong_amount`, `fail`, `cancel`, `refund_*`, …) and a `sign` for verification.

The bot runs a small HTTP server that receives these callbacks and emails you
(via SMTP). Flow:

```
Heleket  ──POST {status, amount, txid, sign, …}──▶  bot webhook (:8080)
                                                       │
                                                       ├─ path secret matches?
                                                       ├─ Heleket `sign` valid?
                                                       ├─ status in NOTIFY_STATUSES?
                                                       │     └─ yes ──▶ email (SMTP) ──▶ MAIL_TO
                                                       └─ reply 200 {"result":"success"}
```

The webhook always replies `200 {"result":"success"}` so Heleket doesn't retry,
and email is sent asynchronously so a slow SMTP server never blocks the ack.

### Two auth layers
1. **Path secret** — put a long random string in `WEBHOOK_PATH`; exact-match.
2. **Signature** — `sign = md5( base64( body_without_sign ) + API_KEY )`, verified
   in constant time. Disable with `WEBHOOK_VERIFY_SIGNATURE=false` only to debug.

---

## 2. Requirements

**On the VPS**
- Node.js 20+ and npm
- pm2 (process manager)
- The bot deployed with a working `.env`
- An open inbound port for the webhook (default `8080`), or a reverse proxy
- The server's public IP **allowlisted by Heleket** if they restrict source IPs

**From Heleket**
- A **Merchant UUID** and **Payment API key** (dashboard)
- The webhook is configured **per invoice** via `url_callback`, which the bot
  builds automatically from `PUBLIC_BASE_URL` + `WEBHOOK_PATH`. You can also set
  a default callback in the Heleket dashboard.

**Email sending (one of)**
- A **Gmail account + App Password** (needs 2-Step Verification), or
- Any SMTP service (Brevo / SendGrid / Mailgun / Outlook / your host)

---

## 3. Configuration (`.env`)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PUBLIC_BASE_URL` | for webhooks | — | Public base Heleket calls back, e.g. `https://yourdomain.com`. Blank = no `url_callback` sent (links still work) |
| `WEBHOOK_PORT` | no | `8080` | Port the webhook server listens on |
| `WEBHOOK_PATH` | **yes** | `/webhook` | Callback path — **put a long random secret in it** |
| `WEBHOOK_VERIFY_SIGNATURE` | no | `true` | Verify the Heleket `sign` on each webhook |
| `NOTIFY_STATUSES` | no | `paid,paid_over` | Which statuses email you |
| `SMTP_HOST` | **yes (for email)** | — | SMTP server host |
| `SMTP_PORT` | no | `587` | SMTP port (`587` STARTTLS, `465` SSL) |
| `SMTP_SECURE` | no | `false` | `true` only for port `465` |
| `SMTP_USER` | yes | — | SMTP login |
| `SMTP_PASS` | yes | — | SMTP password / app password |
| `MAIL_FROM` | no | = `SMTP_USER` | From address (Gmail requires = `SMTP_USER`) |
| `MAIL_TO` | **yes (for email)** | — | Where alerts are delivered |

If `SMTP_HOST` or `MAIL_TO` is blank, email is **disabled** (bot still runs; the
webhook still acks). Startup logs say which.

### Gmail App Password
1. Enable 2-Step Verification: <https://myaccount.google.com/security>
2. Create an App Password: <https://myaccount.google.com/apppasswords> → copy the
   16 characters (drop the spaces) → use as `SMTP_PASS`.

### Other SMTP presets
| Provider | SMTP_HOST | SMTP_PORT | SMTP_SECURE |
|---|---|---|---|
| Gmail | smtp.gmail.com | 587 | false |
| Outlook/Office365 | smtp.office365.com | 587 | false |
| Brevo | smtp-relay.brevo.com | 587 | false |
| SendGrid | smtp.sendgrid.net | 587 | false |
| Mailgun | smtp.mailgun.org | 587 | false |

---

## 4. Deployment guide (VPS)

```bash
ssh root@<vps-ip>
cd ~/heleket-bot

# 1. Pull the code
git pull                 # or scp the project

# 2. Install dependencies
npm install

# 3. Build (only if you run the compiled dist/ version)
npm run build

# 4. Edit secrets
nano .env                # BOT_TOKEN + HELEKET_* + WEBHOOK_PATH secret + SMTP_* + MAIL_TO

# 5. Open the webhook port
ufw allow 8080

# 6. Start with pm2
pm2 start dist/index.js --name heleket-bot   # or: pm2 start "npm run dev" --name heleket-bot
pm2 logs heleket-bot
```

Healthy startup logs show:
```
Webhook listening on :8080/webhook/<secret>
Email notifications enabled -> keoze2026@gmail.com
Bot @<name> is up and running
```
(If you see `Email notifications disabled`, `SMTP_HOST`/`MAIL_TO` are blank — the
bot still works, it just won't email.)

---

## 5. Testing (no real money needed)

Because the webhook is signature-checked, the easiest end-to-end test is to set
`WEBHOOK_VERIFY_SIGNATURE=false` temporarily and POST a fake payload:

```bash
curl -s -X POST "http://localhost:8080/webhook/<your-secret>" \
  -H "Content-Type: application/json" \
  -d '{"type":"payment","uuid":"test-1","order_id":"tg-1-1","status":"paid","amount":"5","currency":"USD","payment_amount":"5","payer_currency":"USDT","network":"tron","txid":"abc","is_final":true}'
```

It should return `{"result":"success"}` and deliver an email to `MAIL_TO`. Set
`WEBHOOK_VERIFY_SIGNATURE=true` again afterwards. Then do one small **real**
payment on a `/pay` link to confirm Heleket actually calls your webhook.

> Heleket also has a "Test Webhook" API endpoint and a "Resend Webhook" endpoint
> you can use to replay a real callback — see the Heleket docs.

---

## 6. HTTPS (recommended / often required)

Most providers only accept `https://` webhooks. A raw `http://IP:8080` cert can't
be issued by Let's Encrypt, so you'd need a domain:

1. Point a (sub)domain's A record at your VPS IP.
2. Install nginx + certbot; reverse-proxy `https://yourdomain/webhook/...` → `http://127.0.0.1:8080`.
3. Set `PUBLIC_BASE_URL=https://yourdomain` and close `8080` to the public (only
   nginx talks to it).

Ask and I'll add the exact nginx + certbot config.

---

## 7. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `Email notifications disabled` at startup | `SMTP_HOST` or `MAIL_TO` blank in `.env` |
| `SMTP verify failed` | Wrong host/port/credentials; Gmail needs an **App Password** |
| `Webhook signature invalid — ignoring` | Wrong `HELEKET_API_KEY`, or a serialization edge case — temporarily set `WEBHOOK_VERIFY_SIGNATURE=false` to confirm, then re-enable |
| Real payments don't notify | `PUBLIC_BASE_URL` unset (no `url_callback` sent), URL not reachable, or HTTPS required |
| `Cannot find package 'nodemailer'` | Run `npm install` after pulling |
| No email but webhook logs the event | SMTP send failing — check logs for `notifyPayment failed` |
| `/pay` works but no emails | Expected when notifications are off — the two paths are independent by design |
