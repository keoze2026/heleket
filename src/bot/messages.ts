import type { PaymentResult } from "../heleket/types.js";

// ---------------------------------------------------------------------------
// All user-facing copy and HTML rendering lives here.
// ---------------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const WELCOME_TEMPLATE = [
  "<b>Welcome${name}</b>",
  "",
  "I generate crypto deposit details on demand — no login required.",
  "",
  "<b>How to use</b>",
  "<code>/pay</code> — create a payment for the default amount",
  "<code>/pay 50</code> — create a payment for a specific amount",
  "",
  "Each command creates a fresh address and QR for a single payment.",
  "",
  "Type /help any time to see this again.",
].join("\n");

export function renderWelcome(firstName?: string): string {
  const name = firstName ? `, ${escapeHtml(firstName)}` : "";
  return WELCOME_TEMPLATE.replace("${name}", name);
}

/**
 * The payment message. The on-chain address + amount + QR are provider-neutral,
 * so they are the primary content. The hosted checkout URL carries the
 * provider's domain, so it is only shown when `showUrl` is true (or as a
 * fallback when no address is available).
 */
export function renderPayment(
  payment: PaymentResult,
  displayCurrency: string,
  showUrl: boolean,
): string {
  const lines = [
    "<b>Payment request created!</b>",
    "",
    `<b>Amount:</b> ${escapeHtml(payment.amount)} ${escapeHtml(displayCurrency)}`,
  ];

  if (payment.network) {
    lines.push(`<b>Network:</b> ${escapeHtml(payment.network)}`);
  }

  if (payment.address) {
    if (payment.payer_amount && payment.payer_currency) {
      lines.push(
        `<b>Send exactly:</b> <code>${escapeHtml(payment.payer_amount)}</code> ${escapeHtml(payment.payer_currency)}`,
      );
    }
    lines.push(`<b>Address:</b> <code>${escapeHtml(payment.address)}</code>`);
    if (showUrl && payment.url) {
      lines.push(`<b>Payment page:</b> ${escapeHtml(payment.url)}`);
    }
    lines.push("", "Send the exact amount to the address above to complete the payment.");
  } else if (payment.url) {
    // No address yet (e.g. payer picks the currency on the hosted page): the
    // checkout link is the only way to pay, so show it regardless of showUrl.
    lines.push(`<b>Payment page:</b> ${escapeHtml(payment.url)}`);
    lines.push("", "Open the payment page above to complete the payment.");
  }

  return lines.join("\n");
}

export const PAYMENT_FAILED_MESSAGE =
  "Could not create a payment right now. Please try again later.";

export function renderInvalidAmount(min: number, max: number): string {
  return `Please send a valid amount between ${min} and ${max}. Example: <code>/pay 25</code>`;
}
