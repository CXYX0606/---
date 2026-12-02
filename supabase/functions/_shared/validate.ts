// _shared/validate.ts —— 入参校验

export class ValidationError extends Error {
  code: string;
  details?: Record<string, string>;
  constructor(message: string, details?: Record<string, string>, code = "VALIDATION_ERROR") {
    super(message);
    this.name = "ValidationError";
    this.code = code;
    this.details = details;
  }
}

type Body = Record<string, unknown>;

export async function readJson(req: Request): Promise<Body> {
  try {
    const body = await req.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new ValidationError("请求体必须是 JSON 对象");
    }
    return body as Body;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError("请求体不是合法 JSON");
  }
}

export function requireFields(body: Body, fields: string[]): void {
  const missing: Record<string, string> = {};
  for (const field of fields) {
    const value = body[field];
    if (value === undefined || value === null || String(value).trim() === "") {
      missing[field] = "不能为空";
    }
  }
  if (Object.keys(missing).length > 0) {
    throw new ValidationError("缺少必填字段", missing);
  }
}

export function str(value: unknown, field: string, min: number, max: number): string {
  const text = value === undefined || value === null ? "" : String(value).trim();
  if (text.length < min || text.length > max) {
    throw new ValidationError(`${field} 长度需在 ${min}~${max} 之间`, { [field]: "长度不合法" });
  }
  return text;
}

export function optStr(value: unknown, max: number, field: string): string {
  const text = value === undefined || value === null ? "" : String(value).trim();
  if (text.length > max) {
    throw new ValidationError(`${field} 长度不能超过 ${max}`, { [field]: "长度不合法" });
  }
  return text;
}

export function assertSid(value: unknown): string {
  const text = String(value ?? "").trim();
  /* 管理员账号 admin 放行；普通学生学号需 8~12 位数字 */
  if (text === "admin") return text;
  if (!/^\d{8,12}$/.test(text)) {
    throw new ValidationError("学号需为 8~12 位数字", { sid: "格式不合法" });
  }
  return text;
}

export function assertPhone(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!/^1\d{10}$/.test(text)) {
    throw new ValidationError("手机号需为 11 位且以 1 开头", { phone: "格式不合法" });
  }
  return text;
}

export function assertPassword(value: unknown): string {
  const text = String(value ?? "");
  if (text.length < 6 || text.length > 64) {
    throw new ValidationError("密码长度需为 6~64 位", { password: "长度不合法" });
  }
  return text;
}

export function assertIntRange(value: unknown, min: number, max: number, field: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new ValidationError(`${field} 需为 ${min}~${max} 的整数`, { [field]: "范围不合法" });
  }
  return num;
}

export function assertEnum(value: unknown, allowed: string[], field: string): string {
  const text = String(value ?? "");
  if (!allowed.includes(text)) {
    throw new ValidationError(`${field} 取值不合法`, { [field]: `可选值：${allowed.join("/")}` });
  }
  return text;
}

export function assertPositiveMoney(value: unknown, field: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > 99999999) {
    throw new ValidationError(`${field} 需为大于 0 的金额`, { [field]: "金额不合法" });
  }
  return Math.round(num * 100) / 100;
}

export function pagination(url: URL, defaultSize = 20, maxSize = 50): { page: number; pageSize: number } {
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const rawSize = Number(url.searchParams.get("pageSize") ?? defaultSize) || defaultSize;
  const pageSize = Math.min(maxSize, Math.max(1, rawSize));
  return { page, pageSize };
}