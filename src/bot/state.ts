import { config } from "../config.js";

// ---------------------------------------------------------------------------
// Runtime pause state. The bot is always on once started; an admin can pause
// request handling with /stop and resume with /start. Pausing does NOT stop the
// process or the webhook server.
// ---------------------------------------------------------------------------

let paused = false;

export const PAUSED_MESSAGE = "The bot is currently paused. Please try again later.";

export const isPaused = (): boolean => paused;
export const setPaused = (value: boolean): void => {
  paused = value;
};

export const isAdmin = (userId?: number): boolean =>
  !!userId && config.bot.adminIds.has(userId);
