// ---------------------------------------------------------------------------
// Tiny leveled logger. No deps so every other module can import it freely.
// ---------------------------------------------------------------------------

export type Level = "debug" | "info" | "warn" | "error";

const levelOrder: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold = levelOrder.info;

/** Set the minimum level that gets printed. Called once from config bootstrap. */
export function setLogLevel(level: string): void {
  threshold = levelOrder[(level as Level)] ?? levelOrder.info;
}

function emit(level: Level, message: string, ...args: unknown[]): void {
  if (levelOrder[level] < threshold) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
  if (level === "error") console.error(line, ...args);
  else if (level === "warn") console.warn(line, ...args);
  else console.log(line, ...args);
}

export const logger = {
  debug: (m: string, ...a: unknown[]) => emit("debug", m, ...a),
  info: (m: string, ...a: unknown[]) => emit("info", m, ...a),
  warn: (m: string, ...a: unknown[]) => emit("warn", m, ...a),
  error: (m: string, ...a: unknown[]) => emit("error", m, ...a),
};
