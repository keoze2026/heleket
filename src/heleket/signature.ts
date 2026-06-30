import { createHash, timingSafeEqual } from "node:crypto";

// ---------------------------------------------------------------------------
// Heleket request/webhook signing.
//
// Every request and webhook is authenticated with:
//   sign = md5( base64( body ) + apiKey )
//
// `body` is the JSON string with forward slashes escaped the way PHP's
// json_encode does by default (`/` -> `\/`). Heleket's backend is PHP, so we
// reproduce that escaping; otherwise signatures mismatch whenever a value
// contains a URL (url_callback) or a slash. We always *sign the exact bytes we
// send*, so requests stay self-consistent regardless.
// ---------------------------------------------------------------------------

/** Serialize a payload to the exact string Heleket signs (PHP-style slashes). */
export function serialize(payload: unknown): string {
  return JSON.stringify(payload).replace(/\//g, "\\/");
}

/** Compute the `sign` for an already-serialized body string. */
export function signBody(body: string, apiKey: string): string {
  const base64 = Buffer.from(body, "utf8").toString("base64");
  return createHash("md5").update(base64 + apiKey).digest("hex");
}

/** Convenience: serialize a payload and sign it. Returns { body, sign }. */
export function signPayload(payload: unknown, apiKey: string): { body: string; sign: string } {
  const body = serialize(payload);
  return { body, sign: signBody(body, apiKey) };
}

/**
 * Verify a webhook: re-sign the payload (minus its own `sign`) and compare in
 * constant time. The caller passes the parsed object as received so key order
 * is preserved (JSON.parse keeps insertion order, matching what Heleket sent).
 */
export function verifyWebhookSign(
  payload: Record<string, unknown>,
  apiKey: string,
): boolean {
  const received = payload.sign;
  if (typeof received !== "string" || received.length === 0) return false;

  const { sign: _omit, ...rest } = payload;
  const expected = signBody(serialize(rest), apiKey);

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
