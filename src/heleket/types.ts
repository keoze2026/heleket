// ---------------------------------------------------------------------------
// Heleket API types (https://doc.heleket.com)
// ---------------------------------------------------------------------------

/** Parameters accepted by createPayment (mapped to the API's snake_case body). */
export interface CreatePaymentParams {
  /** Amount to charge, as a string. Decimals use "." e.g. "10.50". */
  amount: string;
  /** Price/fiat currency the invoice is denominated in (e.g. "USD"). */
  currency: string;
  /** Unique order id in our system (1-128 chars, [A-Za-z0-9_-]). */
  orderId: string;
  /** Crypto the customer pays in (e.g. "USDT"). Omit to let the payer choose. */
  toCurrency?: string;
  /** Blockchain network for that crypto (e.g. "tron" for TRC-20). */
  network?: string;
  /** Where Heleket POSTs payment-status webhooks. */
  urlCallback?: string;
  /** Invoice lifetime in seconds (300-43200). */
  lifetime?: number;
}

/** The `result` object returned by POST /v1/payment. */
export interface PaymentResult {
  uuid: string;
  order_id: string;
  amount: string;
  payment_amount: string | null;
  payer_amount: string | null;
  payer_currency: string | null;
  currency: string;
  network: string | null;
  address: string | null;
  from: string | null;
  txid: string | null;
  payment_status: string;
  /** Hosted payment page URL — the "payment link" we hand the user. */
  url: string;
  expired_at: number | null;
  is_final: boolean;
  additional_data: string | null;
  created_at: string;
  updated_at: string;
  /** Base64 PNG (or data URI) of the address QR, when provided. */
  address_qr_code?: string | null;
}

/** Standard Heleket envelope: state 0 = success. */
export interface ApiEnvelope<T> {
  state: number;
  result?: T;
  message?: string;
  errors?: Record<string, unknown>;
}

/** Webhook payload Heleket POSTs to url_callback. */
export interface PaymentWebhook {
  type?: string;
  uuid?: string;
  order_id?: string;
  amount?: string;
  payment_amount?: string;
  payment_amount_usd?: string;
  merchant_amount?: string;
  commission?: string;
  is_final?: boolean;
  status?: string;
  from?: string | null;
  wallet_address_uuid?: string | null;
  network?: string;
  currency?: string;
  payer_currency?: string;
  payer_amount?: string;
  txid?: string | null;
  additional_data?: string | null;
  sign?: string;
}
