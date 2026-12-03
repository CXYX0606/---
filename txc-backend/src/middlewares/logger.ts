// middlewares/logger.ts —— pino 结构化日志中间件
// 每请求注入 requestId，记录 {requestId,userId,method,path,status,duration}

import pino from "pino";
import { loadConfig } from "../config/loader.js";
import { randomUUID } from "crypto";

const config = loadConfig();
export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: ["password", "token", "accessToken", "refreshToken", "authorization", "apikey", "serviceRoleKey"],
    censor: "***",
  },
});

export interface LogContext {
  requestId: string;
  userId?: string;
  method: string;
  path: string;
  status?: number;
  duration?: number;
}

export function newRequestId(incoming?: string): string {
  if (incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming)) return incoming;
  return randomUUID();
}

export function logEvent(ctx: LogContext & Record<string, unknown>): void {
  logger.info(ctx);
}

export function logError(ctx: LogContext & Record<string, unknown>, err?: unknown): void {
  logger.error({ ...ctx, error: err instanceof Error ? err.message : String(err ?? "") });
}