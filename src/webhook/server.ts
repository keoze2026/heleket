import { createServer, type Server } from "node:http";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { handleWebhook } from "./handler.js";

// ---------------------------------------------------------------------------
// HTTP server hosting the webhook receiver. Failures here (e.g. port already in
// use) are logged but never propagate: the bot must keep generating payment
// links even if the notification receiver can't start.
// ---------------------------------------------------------------------------

export function startWebhookServer(): Server {
  const server = createServer((req, res) => {
    handleWebhook(req, res).catch((err) => {
      logger.error("Webhook handler error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ result: "error" }));
      }
    });
  });

  server.on("error", (err) => {
    logger.error(`Webhook server error (notifications may be unavailable): ${String(err)}`);
  });

  server.listen(config.webhook.port, () => {
    logger.info(`Webhook listening on :${config.webhook.port}${config.webhook.path}`);
  });

  return server;
}
