import { logger } from "../logger.js";
import { signPayload } from "./signature.js";
import type {
  ApiEnvelope,
  CreatePaymentParams,
  PaymentResult,
} from "./types.js";

// ---------------------------------------------------------------------------
// Heleket API client. Self-contained: depends only on config values passed in,
// the logger, and the signing helpers. Nothing here touches email/webhooks, so
// payment-link generation can never be broken by the notification path.
// ---------------------------------------------------------------------------

export interface HeleketConfig {
  baseUrl: string;
  merchantId: string;
  apiKey: string;
}

/** Thrown for any failure to obtain a payment from Heleket. */
export class HeleketError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "HeleketError";
  }
}

export class HeleketClient {
  constructor(private readonly cfg: HeleketConfig) {}

  /**
   * POST /v1/payment — create an invoice and get back a hosted payment link
   * (plus an address + QR for direct on-chain payment).
   */
  async createPayment(params: CreatePaymentParams): Promise<PaymentResult> {
    const body: Record<string, unknown> = {
      amount: params.amount,
      currency: params.currency,
      order_id: params.orderId,
    };
    if (params.toCurrency) body.to_currency = params.toCurrency;
    if (params.network) body.network = params.network;
    if (params.urlCallback) body.url_callback = params.urlCallback;
    if (params.lifetime) body.lifetime = params.lifetime;

    const result = await this.post<PaymentResult>("/v1/payment", body);
    if (!result?.url && !result?.address) {
      logger.error("Heleket payment response missing url/address:", result);
      throw new HeleketError("Provider returned no payment link");
    }
    return result;
  }

  /** Signed POST returning the unwrapped `result`, with rich error handling. */
  private async post<T>(path: string, payload: Record<string, unknown>): Promise<T> {
    const url = `${this.cfg.baseUrl}${path}`;
    const { body, sign } = signPayload(payload, this.cfg.apiKey);

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          merchant: this.cfg.merchantId,
          sign,
        },
        body,
      });
    } catch (err) {
      logger.error(`Heleket request failed (network error) on ${path}:`, err);
      throw new HeleketError("Failed to reach the payment provider");
    }

    const raw = await res.text();
    let parsed: unknown;
    try {
      parsed = raw ? JSON.parse(raw) : undefined;
    } catch {
      parsed = raw;
    }

    // A non-JSON body usually means we were blocked at the network edge
    // (WAF / IP allowlist) rather than by the application.
    if (typeof parsed !== "object" || parsed === null) {
      logger.error(
        `Heleket ${path} -> ${res.status}, non-JSON body (edge block / IP not allowlisted?): ${String(parsed)}`,
      );
      throw new HeleketError(`Payment provider blocked the request (${res.status})`, res.status);
    }

    const envelope = parsed as ApiEnvelope<T>;
    if (!res.ok || envelope.state !== 0) {
      const detail = envelope.message || describeErrors(envelope.errors) || `HTTP ${res.status}`;
      logger.error(`Heleket ${path} -> ${res.status} state=${envelope.state}: ${detail}`);
      throw new HeleketError(detail, res.status);
    }

    if (envelope.result === undefined) {
      logger.error(`Heleket ${path} returned state 0 but no result:`, envelope);
      throw new HeleketError("Payment provider returned an empty result");
    }
    return envelope.result;
  }
}

function describeErrors(errors?: Record<string, unknown>): string | undefined {
  if (!errors) return undefined;
  const parts = Object.entries(errors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`);
  return parts.length ? parts.join("; ") : undefined;
}
