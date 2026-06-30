import { Bot } from "grammy";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { HeleketClient } from "../heleket/client.js";
import { createCommands } from "./commands.js";
import { PAUSED_MESSAGE, isPaused } from "./state.js";

// ---------------------------------------------------------------------------
// Telegram bot wiring. Builds a Bot, injects a Heleket client into the command
// handlers, and registers everything. Returns the Bot so the entry point owns
// the lifecycle (start/stop).
// ---------------------------------------------------------------------------

const commandList = [
  { command: "start", description: "Start the bot" },
  { command: "help", description: "Show available commands" },
  { command: "pay", description: "Create a crypto payment link" },
];

export function buildBot(): Bot {
  const bot = new Bot(config.bot.token);
  const client = new HeleketClient(config.heleket);
  const commands = createCommands(client);

  // Request logging.
  bot.use(async (ctx, next) => {
    const from = ctx.from?.username ?? ctx.from?.id ?? "unknown";
    logger.debug(`Update ${ctx.update.update_id} from ${from}`);
    await next();
  });

  bot.command("start", commands.start);
  bot.command("help", commands.help);
  bot.command("pay", commands.pay);
  bot.command("stop", commands.stop); // admin-only pause (enforced inside)

  // Fallback text handler, registered after commands so commands win.
  bot.on("message:text", async (ctx) => {
    if (isPaused()) {
      await ctx.reply(PAUSED_MESSAGE);
      return;
    }
    await ctx.reply("Send /pay to create a payment link, or /help for options.");
  });

  // A single bad update must never crash the process.
  bot.catch((err) => {
    logger.error(`Error handling update ${err.ctx.update.update_id}:`, err.error);
  });

  return bot;
}

export async function startBot(bot: Bot): Promise<void> {
  await bot.api.setMyCommands(commandList);
  logger.info("Starting bot (long polling)...");
  await bot.start({
    onStart: (info) => logger.info(`Bot @${info.username} is up and running`),
  });
}
