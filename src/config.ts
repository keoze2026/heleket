import "dotenv/config";
import { setLogLevel } from "./logger.js";

// ---------------------------------------------------------------------------
// Env parsing helpers
// ---------------------------------------------------------------------------

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function optional(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : fallback;
}

function optionalOrUndefined(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

function numberFrom(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Parses a comma-separated list of positive integer Telegram user IDs. */
function parseIds(raw: string): Set<number> {
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0),
  );
}

/** Lowercased, de-duplicated set from a comma list (used for NOTIFY_STATUSES). */
function parseCsvSet(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Email/SMTP settings for payment notifications. Returns null (email disabled)
 * unless at least SMTP_HOST and MAIL_TO are provided. The bot still runs and
 * still generates payment links when this is null.
 */
function mailConfigFrom() {
  const host = optional("SMTP_HOST", "");
  const to = optional("MAIL_TO", "");
  if (!host || !to) return null;
  const user = optional("SMTP_USER", "");
  return {
    host,
    port: numberFrom("SMTP_PORT", 587),
    secure: optional("SMTP_SECURE", "false") === "true",
    user,
    pass: optional("SMTP_PASS", ""),
    from: optional("MAIL_FROM", user),
    to,
  };
}

// ---------------------------------------------------------------------------
// Assembled config
// ---------------------------------------------------------------------------

const logLevel = optional("LOG_LEVEL", "info");
setLogLevel(logLevel);

const publicBaseUrl = optionalOrUndefined("PUBLIC_BASE_URL")?.replace(/\/+$/, "");
const webhookPath = optional("WEBHOOK_PATH", "/webhook");

export const config = {
  logLevel,
  bot: {
    token: required("BOT_TOKEN"),
    adminIds: parseIds(optional("ADMIN_IDS", "")),
  },
  heleket: {
    baseUrl: optional("HELEKET_BASE_URL", "https://api.heleket.com").replace(/\/+$/, ""),
    merchantId: required("HELEKET_MERCHANT_ID"),
    apiKey: required("HELEKET_API_KEY"),
  },
  payment: {
    currency: optional("PAYMENT_CURRENCY", "USD"),
    toCurrency: optionalOrUndefined("PAYMENT_TO_CURRENCY"),
    network: optionalOrUndefined("PAYMENT_NETWORK"),
    defaultAmount: optional("DEFAULT_AMOUNT", "10"),
    minAmount: numberFrom("MIN_AMOUNT", 1),
    maxAmount: numberFrom("MAX_AMOUNT", 100000),
    lifetime: numberFrom("PAYMENT_LIFETIME", 3600),
    // The hosted checkout URL exposes the provider's domain. Hidden from users
    // by default so the bot stays provider-neutral; the address + QR are shown
    // instead. Set SHOW_PAYMENT_URL=true to include the link.
    showPaymentUrl: optional("SHOW_PAYMENT_URL", "false") === "true",
  },
  webhook: {
    port: numberFrom("WEBHOOK_PORT", 8080),
    // The provider POSTs payment callbacks here. Keep a hard-to-guess secret in
    // the path; the Heleket `sign` header is the second auth layer.
    path: webhookPath,
    verifySignature: optional("WEBHOOK_VERIFY_SIGNATURE", "true") !== "false",
    notifyStatuses: parseCsvSet(optional("NOTIFY_STATUSES", "paid,paid_over")),
    // Full callback URL handed to Heleket per payment, if a public base is set.
    callbackUrl: publicBaseUrl ? `${publicBaseUrl}${webhookPath}` : undefined,
  },
  mail: mailConfigFrom(),
} as const;

export type Config = typeof config;
