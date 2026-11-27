// _shared/response.ts —— 统一响应结构与错误码

import { corsHeaders } from "./cors.ts";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "PHONE_LIMIT_EXCEEDED"
  | "INVITE_INVALID"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_BANNED"
  | "ACCOUNT_LOCKED"
  | "NOT_VERIFIED"
  | "INVALID_STATE"
  | "INSUFFICIENT_BALANCE"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "ORIGIN_FORBIDDEN"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "DB_UNAVAILABLE"
  | "INTERNAL_ERROR";

export function requestId(req: Request): string {
  const incoming = req.headers.get("x-request-id");
  if (incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming)) return incoming;
  return crypto.randomUUID();
}

export function baseHeaders(origin: string | null, rid: string): Record<string, string> {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "X-Request-Id": rid,
    "Cache-Control": "no-store",
    ...corsHeaders(origin),
  };
}

export function ok(
  data: unknown,
  origin: string | null,
  rid: string,
  status = 200,
  extra: Record<string, unknown> = {},
): Response {
  return new Response(JSON.stringify({ data, requestId: rid, ...extra }), {
    status,
    headers: baseHeaders(origin, rid),
  });
}

export function page<T>(
  data: T[],
  meta: { page: number; pageSize: number; total: number },
  origin: string | null,
  rid: string,
): Response {
  return ok(data, origin, rid, 200, {
    page: meta.page,
    pageSize: meta.pageSize,
    total: meta.total,
  });
}

export function fail(
  code: ErrorCode | string,
  message: string,
  status: number,
  origin: string | null,
  rid: string,
  details?: unknown,
): Response {
  const payload: Record<string, unknown> = { code, message, requestId: rid };
  if (details !== undefined) payload.details = details;
  return new Response(JSON.stringify(payload), {
    status,
    headers: baseHeaders(origin, rid),
  });
}