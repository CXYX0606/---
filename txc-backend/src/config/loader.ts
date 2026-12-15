// config/loader.ts —— 环境变量配置加载器（CFG-01~11）
// 缺必填项启动即失败，绝不静默降级到不安全默认值

import dotenv from "dotenv";
dotenv.config();

export interface AppConfig {
  port: number;
  apiBase: string;
  databaseUrl: string;
  serviceRoleKey: string;
  jwtSecret: string;
  adminInitPassword: string;
  allowedOrigins: string[];
  campusEmailDomain: string;
  loginMaxFailures: number;
  loginLockMinutes: number;
  seedBalance: number;
  logLevel: string;
  cos: {
    secretId: string;
    secretKey: string;
    bucket: string;
    region: string;
  };
  grayRatio: number;
  // DeepSeek 大模型（可选；仅服务端可见，缺失 Key 时 AI 接口返回 AI_NOT_CONFIGURED）
  deepseek: {
    apiBase: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
  };
}

function required(key: string): string {
  const value = process.env[key];
  if (!value || value.trim() === "") {
    throw new Error(`[config] 缺少必填环境变量 ${key}，请检查 .env 配置`);
  }
  return value.trim();
}

function optional(key: string, defaultValue: string): string {
  return (process.env[key] ?? defaultValue).trim();
}

function int(key: string, defaultValue: number): number {
  const raw = process.env[key];
  if (!raw) return defaultValue;
  const num = parseInt(raw, 10);
  if (!Number.isFinite(num)) throw new Error(`[config] ${key} 必须是整数`);
  return num;
}

let cached: AppConfig | null = null;

export function loadConfig(): AppConfig {
  if (cached) return cached;

  cached = {
    port: int("PORT", 8080),
    apiBase: required("API_BASE"),
    databaseUrl: required("DATABASE_URL"),
    serviceRoleKey: required("SERVICE_ROLE_KEY"),
    jwtSecret: required("JWT_SECRET"),
    adminInitPassword: required("ADMIN_INIT_PASSWORD"),
    allowedOrigins: optional(
      "ALLOWED_ORIGINS",
      "http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173",
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    campusEmailDomain: optional("CAMPUS_EMAIL_DOMAIN", "campus.local"),
    loginMaxFailures: int("LOGIN_MAX_FAILURES", 5),
    loginLockMinutes: int("LOGIN_LOCK_MINUTES", 15),
    seedBalance: int("SEED_BALANCE", 200),
    logLevel: optional("LOG_LEVEL", "info"),
    cos: {
      secretId: optional("COS_SECRET_ID", ""),
      secretKey: optional("COS_SECRET_KEY", ""),
      bucket: optional("COS_BUCKET", ""),
      region: optional("COS_REGION", "ap-guangzhou"),
    },
    grayRatio: Math.min(100, Math.max(0, int("GRAY_RATIO", 0))),
    deepseek: {
      apiBase: optional("DEEPSEEK_API_BASE", "https://api.deepseek.com"),
      apiKey: optional("DEEPSEEK_API_KEY", ""),
      model: optional("DEEPSEEK_MODEL", "deepseek-chat"),
      // 一次性返回模式：长回答可能耗时较久，默认 60s；下限 5s，避免误配成极小值
      timeoutMs: Math.max(5000, int("DEEPSEEK_TIMEOUT_MS", 60000)),
    },
  };

  if (cached.jwtSecret.length < 32) {
    throw new Error("[config] JWT_SECRET 至少 32 字节");
  }
  if (cached.adminInitPassword.length < 8) {
    throw new Error("[config] ADMIN_INIT_PASSWORD 至少 8 位，禁止弱口令");
  }

  return cached;
}