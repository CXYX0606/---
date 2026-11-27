// _shared/logger.ts —— 结构化日志，敏感字段脱敏

const MASK_KEYS = [
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "access_token",
  "refresh_token",
  "service_role",
  "serviceRoleKey",
  "authorization",
  "apikey",
  "phone",
  "sid",
];

function maskValue(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.length > 8) return `${value.slice(0, 2)}***${value.slice(-2)}`;
    return "***";
  }
  return "***";
}

export function sanitize(input: unknown, depth = 0): unknown {
  if (depth > 4 || input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map((item) => sanitize(item, depth + 1));
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const lowered = key.toLowerCase();
      out[key] = MASK_KEYS.some((mask) => lowered.includes(mask.toLowerCase()))
        ? maskValue(value)
        : sanitize(value, depth + 1);
    }
    return out;
  }
  return input;
}

export function logEvent(event: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify({
      level: "info",
      time: new Date().toISOString(),
      ...sanitize(event),
    }));
  } catch {
    console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), message: "log_serialize_failed" }));
  }
}

export function logError(event: Record<string, unknown>): void {
  try {
    console.error(JSON.stringify({
      level: "error",
      time: new Date().toISOString(),
      ...sanitize(event),
    }));
  } catch {
    console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), message: "log_serialize_failed" }));
  }
}