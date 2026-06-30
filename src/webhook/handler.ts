import type { IncomingMessage, ServerResponse } from "node:http";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { verifyWebhookSign } from "../heleket/signature.js";
import type { PaymentWebhook } from "../heleket/types.js";
import { notifyPayment } from "../notifications/notifier.js";

// ---------------------------------------------------------------------------
// Heleket -> webhook -> email. Two auth layers: the secret in WEBHOOK_PATH, and
// the Heleket `sign` field. We always ack 2xx so the provider stops retrying,
// and email is fired-and-forgotten so a slow SMTP server never blocks the ack.
// ---------------------------------------------------------------------------

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        req.destroy();
        reject(new Error("Webhook body too large"));
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, result: string): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ result }));
}

export async function handleWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const pathOnly = (req.url ?? "").split("?")[0];

  // Layer 1: exact path (secret) match.
  if (req.method !== "POST" || pathOnly !== config.webhook.path) {
    send(res, 404, "not_found");
    return;
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(await readBody(req));
    if (typeof parsed !== "object" || parsed === null) throw new Error("not an object");
    payload = parsed as Record<string, unknown>;
  } catch {
    send(res, 400, "bad_request");
    return;
  }

  // Layer 2: signature. If it fails we ack 200 (so Heleket doesn't retry a
  // request we'll keep rejecting) but do not act on the payload.
  if (config.webhook.verifySignature && !verifyWebhookSign(payload, config.heleket.apiKey)) {
    logger.warn("Webhook signature invalid — ignoring (possible forgery or serialization mismatch).");
    send(res, 200, "ignored");
    return;
  }

  const tx = payload as PaymentWebhook;
  const status = (tx.status ?? "").toLowerCase();

  if (status && config.webhook.notifyStatuses.has(status)) {
    logger.info(`Payment webhook [${status}]: ${tx.amount} ${tx.currency} (order ${tx.order_id})`);
    // Fire-and-forget: notifier never throws, but guard anyway.
    void notifyPayment(tx);
  } else {
    logger.debug(`Webhook ignored (status=${status || "none"} not in NOTIFY_STATUSES)`);
  }

  // Always ack so the provider doesn't retry endlessly.
  send(res, 200, "success");
}
