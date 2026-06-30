import { config } from "./config.js";
import { logger } from "./logger.js";
import { buildBot, startBot } from "./bot/bot.js";
import { startWebhookServer } from "./webhook/server.js";
import { verifyMailer } from "./notifications/mailer.js";

// ---------------------------------------------------------------------------
// Entry point. Composition root: it owns process lifecycle and wires the three
// independent subsystems together.
//
//   1. Telegram bot         — generates payment links (the core feature)
//   2. Webhook receiver      — accepts Heleket callbacks
//   3. Email notifier        — optional alerts on payment events
//
// Subsystems 2 and 3 are started best-effort: if either fails, subsystem 1
// keeps working so /pay always produces a functional payment link.
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const bot = buildBot();

  // Notifications path — never allowed to take down the bot.
  try {
    startWebhookServer();
  } catch (err) {
    logger.error("Failed to start webhook server (notifications disabled):", err);
  }
  void verifyMailer();

  if (!config.webhook.callbackUrl) {
    logger.warn(
      "PUBLIC_BASE_URL is not set — payments will be created without a url_callback, so no webhooks/emails will fire. Payment links still work.",
    );
  }

  // Only shut down on a real OS termination signal; /stop just pauses handling.
  process.once("SIGINT", () => {
    logger.info("SIGINT received, shutting down...");
    void bot.stop();
  });
  process.once("SIGTERM", () => {
    logger.info("SIGTERM received, shutting down...");
    void bot.stop();
  });

  await startBot(bot);
}

// Keep the process alive even if a stray error escapes a handler — the bot
// should stay on once started.
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception:", err);
});

main().catch((err) => {
  logger.error("Fatal error during startup:", err);
  process.exit(1);
});
