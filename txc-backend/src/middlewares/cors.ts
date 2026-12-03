// middlewares/cors.ts —— CORS 中间件（等价原 _shared/cors.ts）
// Origin 白名单从 ALLOWED_ORIGINS 读取，非白名单返回 403 ORIGIN_FORBIDDEN

import { loadConfig } from "../config/loader.js";

function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

export function originAllowed(origin: string | null): boolean {
  if (!origin) return false;
  const { allowedOrigins } = loadConfig();
  return allowedOrigins.some((pattern) =>
    pattern === "*" ? true : patternToRegExp(pattern).test(origin),
  );
}

export const corsOptions = {
  origin: (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => {
    if (originAllowed(origin ?? null)) cb(null, true);
    else cb(new Error("ORIGIN_FORBIDDEN"), false);
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "authorization",
    "apikey",
    "content-type",
    "x-client-info",
    "idempotency-key",
    "x-request-id",
  ],
  exposedHeaders: ["x-request-id"],
  maxAge: 86400,
  credentials: false,
};