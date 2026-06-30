import { InputFile, type Context } from "grammy";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { HeleketClient } from "../heleket/client.js";
import type { PaymentResult } from "../heleket/types.js";
import {
  PAYMENT_FAILED_MESSAGE,
  renderInvalidAmount,
  renderPayment,
  renderWelcome,
} from "./messages.js";
import { PAUSED_MESSAGE, isAdmin, isPaused, setPaused } from "./state.js";

// ---------------------------------------------------------------------------
// Command handlers. This module depends ONLY on the Heleket client, config and
// presentation helpers — never on the notification stack. That isolation is
// what guarantees /pay keeps producing payment links even if email/webhooks
// are misconfigured or down.
// ---------------------------------------------------------------------------

const HTML_OPTS = {
  parse_mode: "HTML",
  link_preview_options: { is_disabled: true },
} as const;

export function createCommands(client: HeleketClient) {
  async function start(ctx: Context): Promise<void> {
    if (isPaused()) {
      if (isAdmin(ctx.from?.id)) {
        setPaused(false);
        logger.info(`Bot resumed by admin ${ctx.from?.id}`);
        await ctx.reply("✅ Bot resumed. It is accepting requests again.");
        return;
      }
      await ctx.reply(PAUSED_MESSAGE);
      return;
    }
    await ctx.reply(renderWelcome(ctx.from?.first_name), HTML_OPTS);
  }

  async function help(ctx: Context): Promise<void> {
    await ctx.reply(renderWelcome(ctx.from?.first_name), HTML_OPTS);
  }

  async function stop(ctx: Context): Promise<void> {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply("This command is restricted to bot admins.");
      return;
    }
    if (isPaused()) {
      await ctx.reply("The bot is already paused. Send /start to resume.");
      return;
    }
    setPaused(true);
    logger.info(`Bot paused by admin ${ctx.from?.id}`);
    await ctx.reply("⏸️ Bot paused. Send /start to resume.");
  }

  /**
   * /pay [amount] — create a fresh Heleket payment link. A unique order_id is
   * sent per call so the provider returns a new invoice every time.
   */
  async function pay(ctx: Context): Promise<void> {
    if (isPaused()) {
      await ctx.reply(PAUSED_MESSAGE);
      return;
    }

    const amount = parseAmount(typeof ctx.match === "string" ? ctx.match : undefined);
    if (amount === null) {
      await ctx.reply(renderInvalidAmount(config.payment.minAmount, config.payment.maxAmount), HTML_OPTS);
      return;
    }

    await ctx.replyWithChatAction("typing");
    try {
      const orderId = `tg-${ctx.from?.id ?? "unknown"}-${Date.now()}`;
      const payment = await client.createPayment({
        amount,
        currency: config.payment.currency,
        orderId,
        toCurrency: config.payment.toCurrency,
        network: config.payment.network,
        urlCallback: config.webhook.callbackUrl,
        lifetime: config.payment.lifetime,
      });

      await ctx.reply(
        renderPayment(payment, config.payment.currency, config.payment.showPaymentUrl),
        HTML_OPTS,
      );
      await trySendQr(ctx, payment);
    } catch (err) {
      logger.error("/pay failed:", err);
      await ctx.reply(PAYMENT_FAILED_MESSAGE);
    }
  }

  return { start, help, stop, pay };
}

/**
 * Parse the amount argument. Returns the default when empty, or null when the
 * supplied value is invalid / out of bounds.
 */
function parseAmount(raw: string | undefined): string | null {
  const text = (raw ?? "").trim();
  if (text === "") return config.payment.defaultAmount;

  const normalized = text.replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value < config.payment.minAmount || value > config.payment.maxAmount) return null;

  // Keep the user's formatting but capped to 2 decimals for fiat.
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/** Best-effort QR send. The QR is a nicety; failing to send it is non-fatal. */
async function trySendQr(ctx: Context, payment: PaymentResult): Promise<void> {
  const qr = payment.address_qr_code;
  if (!qr) return;
  const caption = payment.address ? `Pay address: ${payment.address}` : "Scan to pay";
  try {
    if (qr.startsWith("http://") || qr.startsWith("https://")) {
      await ctx.replyWithPhoto(qr, { caption });
    } else {
      const base64 = qr.startsWith("data:") ? qr.slice(qr.indexOf(",") + 1) : qr;
      const buffer = Buffer.from(base64, "base64");
      await ctx.replyWithPhoto(new InputFile(buffer, "qr.png"), { caption });
    }
  } catch (err) {
    logger.warn("Failed to send QR image:", err);
  }
}
