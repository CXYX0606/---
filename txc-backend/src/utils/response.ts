// utils/response.ts —— 统一响应结构与错误码（等价原 _shared/response.ts）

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
  | "METHOD_NOT_ALLOWED"
  | "NICKNAME_COOLDOWN"
  | "INSUFFICIENT_BALANCE"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "DM_LIMIT_REACHED"
  | "ORIGIN_FORBIDDEN"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "DB_UNAVAILABLE"
  | "AI_NOT_CONFIGURED"
  | "AI_UPSTREAM_ERROR"
  | "AI_BALANCE_INSUFFICIENT"
  | "AI_PARSE_FAILED"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  code: ErrorCode;
  status: number;
  details?: unknown;
  constructor(code: ErrorCode, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function ok(data: unknown, extra: Record<string, unknown> = {}) {
  return { data, ...extra };
}

export function page<T>(data: T[], meta: { page: number; pageSize: number; total: number }) {
  return { data, page: meta.page, pageSize: meta.pageSize, total: meta.total };
}

export function fail(code: ErrorCode, message: string, status: number, details?: unknown): ApiError {
  return new ApiError(code, message, status, details);
}

// 错误码 → HTTP 状态码映射（供 Fastify errorHandler 统一处理）
export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  PHONE_LIMIT_EXCEEDED: 409,
  INVITE_INVALID: 400,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_BANNED: 403,
  ACCOUNT_LOCKED: 429,
  NOT_VERIFIED: 403,
  INVALID_STATE: 409,
  METHOD_NOT_ALLOWED: 405,
  NICKNAME_COOLDOWN: 409,
  INSUFFICIENT_BALANCE: 409,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  DM_LIMIT_REACHED: 403,
  ORIGIN_FORBIDDEN: 403,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  DB_UNAVAILABLE: 503,
  AI_NOT_CONFIGURED: 503,
  AI_UPSTREAM_ERROR: 502,
  AI_BALANCE_INSUFFICIENT: 402,
  AI_PARSE_FAILED: 502,
  INTERNAL_ERROR: 500,
};