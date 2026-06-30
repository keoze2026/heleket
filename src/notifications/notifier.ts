import { config } from "../config.js";
import { logger } from "../logger.js";
import type { PaymentWebhook } from "../heleket/types.js";
import { getMailer } from "./mailer.js";

// ---------------------------------------------------------------------------
// Turns a verified payment webhook into an email alert. This module is the only
// consumer of the mailer, and notifyPayment() is designed to NEVER throw — the
// webhook handler can call it and ack immediately regardless of SMTP health.
// ---------------------------------------------------------------------------

/** Human-friendly labels for Heleket payment_status values. */
const STATUS_LABEL: Record<string, string> = {
  paid: "✅ Payment received",
  paid_over: "✅ Payment received (overpaid)",
  confirm_check: "⏳ Payment detected, confirming",
  wrong_amount: "⚠️ Wrong amount paid",
  process: "⏳ Processing",
  fail: "❌ Payment failed",
  cancel: "❌ Payment cancelled",
  system_fail: "❌ System failure",
  refund_process: "↩️ Refund processing",
  refund_fail: "↩️ Refund failed",
  refund_paid: "↩️ Refund paid",
};

/**
 * Send an email for a payment event. Swallows all errors (logs them) so the
 * caller never has to handle a failure. Returns true if an email was sent.
 */
export async function notifyPayment(tx: PaymentWebhook): Promise<boolean> {
  try {
    const mail = config.mail;
    const transport = getMailer();
    if (!mail || !transport) {
      logger.warn("Payment event received but email is not configured (set SMTP_HOST + MAIL_TO).");
      return false;
    }

    const status = (tx.status ?? "unknown").toLowerCase();
    const label = STATUS_LABEL[status] ?? `Payment update (${status})`;
    const amount = `${tx.payment_amount ?? tx.amount ?? "?"} ${tx.payer_currency ?? tx.currency ?? ""}`.trim();

    const text = [
      `${label}.`,
      ``,
      `Order ID:     ${tx.order_id ?? "?"}`,
      `Invoice:      ${tx.uuid ?? "?"}`,
      `Amount:       ${amount}`,
      tx.amount ? `Invoiced:     ${tx.amount} ${tx.currency ?? ""}`.trim() : "",
      tx.merchant_amount ? `Credited:     ${tx.merchant_amount} ${tx.payer_currency ?? ""}`.trim() : "",
      tx.payment_amount_usd ? `In USD:       $${tx.payment_amount_usd}` : "",
      tx.network ? `Network:      ${tx.network}` : "",
      tx.from ? `From:         ${tx.from}` : "",
      tx.txid ? `Tx hash:      ${tx.txid}` : "",
      tx.commission ? `Commission:   ${tx.commission}` : "",
      `Status:       ${status}`,
      typeof tx.is_final === "boolean" ? `Final:        ${tx.is_final ? "yes" : "no"}` : "",
      tx.additional_data ? `Note:         ${tx.additional_data}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await transport.sendMail({
      from: mail.from || mail.user,
      to: mail.to,
      subject: `${label}: ${amount}`,
      text,
    });
    logger.info(`Notification email sent to ${mail.to} (${status} / ${amount})`);
    return true;
  } catch (err) {
    logger.error("notifyPayment failed:", err);
    return false;
  }
}
