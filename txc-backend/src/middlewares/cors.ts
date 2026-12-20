// middlewares/cors.ts —— CORS 中间件（等价原 _shared/cors.ts）
// 规则：
// 1) 无 Origin 头（健康检查、curl、服务端到服务端调用）→ 直接放行；
// 2) 有 Origin 头 → ALLOWED_ORIGINS 为空时仅允许同源，否则按白名单（支持 * 通配）匹配；
// 3) Origin 存在但不匹配 → 403 ORIGIN_FORBIDDEN。

import type { FastifyRequest } from "fastify";
import type { FastifyCorsOptions } from "@fastify/cors";
import { loadConfig } from "../config/loader.js";

const CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const CORS_ALLOWED_HEADERS = [
  "authorization",
  "apikey",
  "content-type",
  "prefer",
  "x-client-info",
  "idempotency-key",
  "x-request-id",
];

/* 静态托管默认来源：本项目文档站固定在 GitHub Pages，主站可能发布到 Netlify / Pages。
 * 线上 ALLOWED_ORIGINS 一旦漏配，浏览器会直接 CORS 403，前端表现为全部接口“网络异常”；
 * 这里把项目实际使用的托管域名作为内置兜底，与环境变量白名单取并集。 */
const BUILTIN_ORIGIN_PATTERNS = [
  "https://cxyx0606.github.io",
  "https://*.netlify.app",
  "https://*.pages.dev",
  /* CloudBase 静态托管默认域名（前端当前发布在 *.tcloudbaseapp.com） */
  "https://*.tcloudbaseapp.com",
  "http://localhost:*",
  "http://127.0.0.1:*",
];

function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

/** Origin 与请求自身 host/protocol 一致视为同源（优先取反向代理的 x-forwarded-*） */
function isSameOrigin(origin: string, req: FastifyRequest): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.host.toLowerCase() === req.hostname.toLowerCase() &&
      `${parsed.protocol}` === `${req.protocol}:`
    );
  } catch {
    return false;
  }
}

export function originAllowed(origin: string | null, req?: FastifyRequest): boolean {
  // 无 Origin：非浏览器跨域场景，直接放行
  if (!origin) return true;
  /* 微信/夸克等 WebView 在隐私模式、沙箱或被代理改写时会发送 "Origin: null"，
   * 浏览器随后按 ACAO: null 校验，白名单里没有它就会整站 403。
   * 这里只对只读请求（GET/HEAD 及其预检）放行，写请求仍走白名单，避免跨站写入。 */
  if (origin === "null") {
    if (!req) return false;
    if (req.method === "OPTIONS") {
      const acrm = String(req.headers["access-control-request-method"] ?? "").toUpperCase();
      return acrm === "GET" || acrm === "HEAD";
    }
    return req.method === "GET" || req.method === "HEAD";
  }
  const { allowedOrigins } = loadConfig();
  // 白名单为空：只允许同源，不退化为全放行
  if (allowedOrigins.length === 0) {
    return req ? isSameOrigin(origin, req) : false;
  }
  return [...allowedOrigins, ...BUILTIN_ORIGIN_PATTERNS].some((pattern) =>
    pattern === "*" ? true : patternToRegExp(pattern).test(origin),
  );
}

function corsDelegator(
  req: FastifyRequest,
  cb: (err: Error | null, options?: FastifyCorsOptions) => void,
): void {
  const origin = req.headers.origin ?? null;
  if (!originAllowed(origin, req)) {
    cb(new Error("ORIGIN_FORBIDDEN"));
    return;
  }
  cb(null, {
    // 无 Origin 时关闭 CORS 响应头（请求仍继续处理）
    origin: origin ?? false,
    methods: CORS_METHODS,
    allowedHeaders: CORS_ALLOWED_HEADERS,
    exposedHeaders: ["x-request-id"],
    maxAge: 86400,
    credentials: false,
  });
}

export const corsOptions = { delegator: corsDelegator };
