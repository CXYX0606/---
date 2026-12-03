// middlewares/jwt.ts —— JWT 解析中间件
// 从 Authorization Bearer 头解析 JWT，注入 req.user；token 出现在 URL 查询参数时拒绝

import { FastifyRequest } from "fastify";
import { verifyToken, JwtPayload } from "../utils/jwt.js";
import { ApiError } from "../utils/response.js";

export interface CurrentUser {
  id: string;
  role: "user" | "admin";
  sid: string;
  verified: boolean;
  banned: boolean;
  name: string;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: CurrentUser;
    jwtPayload?: JwtPayload;
  }
}

// 从请求头解析 Bearer token；token 出现在 URL 查询参数时拒绝（安全要求）
export function bearerToken(req: FastifyRequest): string | null {
  if (req.query && typeof req.query === "object" && "token" in (req.query as Record<string, unknown>)) {
    return null;
  }
  const header = req.headers.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

// 解析 JWT 并注入 req.jwtPayload（不强制要求登录）
export function parseJwt(req: FastifyRequest): JwtPayload | null {
  const token = bearerToken(req);
  if (!token) return null;
  return verifyToken(token);
}

// 查询 profiles 补全 CurrentUser（需数据库连接）
export async function resolveCurrentUser(req: FastifyRequest): Promise<CurrentUser | null> {
  const payload = parseJwt(req);
  if (!payload) return null;
  const { query } = await import("../db/pool.js");
  const result = await query<{ id: string; name: string; sid: string; role: string; verified: boolean; banned: boolean }>(
    "SELECT id, name, sid, role, verified, banned FROM profiles WHERE id = $1",
    [payload.sub],
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  const role = (payload.app_metadata?.role ?? row.role) === "admin" ? "admin" : "user";
  return {
    id: row.id,
    name: row.name,
    sid: row.sid,
    role,
    verified: !!row.verified,
    banned: !!row.banned,
  };
}