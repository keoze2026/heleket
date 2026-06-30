import nodemailer from "nodemailer";
import { config } from "../config.js";
import { logger } from "../logger.js";

// ---------------------------------------------------------------------------
// SMTP transport. Lazily created and entirely optional: if mail isn't
// configured, getMailer() returns null and callers simply skip sending. No
// other module's behaviour depends on this succeeding.
// ---------------------------------------------------------------------------

let mailer: ReturnType<typeof nodemailer.createTransport> | null = null;

export function getMailer() {
  const mail = config.mail;
  if (!mail) return null;
  if (!mailer) {
    mailer = nodemailer.createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure,
      auth: mail.user ? { user: mail.user, pass: mail.pass } : undefined,
    });
  }
  return mailer;
}

/** Best-effort startup check; logs the outcome but never throws. */
export async function verifyMailer(): Promise<void> {
  const mail = config.mail;
  const transport = getMailer();
  if (!mail || !transport) {
    logger.warn("Email notifications disabled (set SMTP_HOST and MAIL_TO to enable).");
    return;
  }
  try {
    await transport.verify();
    logger.info(`Email notifications enabled -> ${mail.to}`);
  } catch (err) {
    logger.error("SMTP verify failed (emails may not send):", err);
  }
}
