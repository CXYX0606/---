// middlewares/auth.ts —— 鉴权中间件（requireUser / requireAdmin / requireVerified）

import { FastifyRequest, FastifyReply } from "fastify";
import { resolveCurrentUser, CurrentUser } from "./jwt.js";
import { ApiError } from "../utils/response.js";

// 要求已登录
export async function requireUser(req: FastifyRequest): Promise<CurrentUser> {
  const user = await resolveCurrentUser(req);
  if (!user) throw new ApiError("UNAUTHORIZED", "请先登录", 401);
  req.user = user;
  return user;
}

// 要求管理员
export async function requireAdmin(req: FastifyRequest): Promise<CurrentUser> {
  const user = await requireUser(req);
  if (user.role !== "admin") throw new ApiError("FORBIDDEN", "仅管理员可操作", 403);
  return user;
}

// 要求已实名认证（管理员放行）
export async function requireVerified(req: FastifyRequest): Promise<CurrentUser> {
  const user = await requireUser(req);
  if (user.role !== "admin" && !user.verified) throw new ApiError("NOT_VERIFIED", "请先完成实名认证", 403);
  return user;
}

// Fastify preHandler 适配
export const requireUserHook = async (req: FastifyRequest, _reply: FastifyReply) => { await requireUser(req); };
export const requireAdminHook = async (req: FastifyRequest, _reply: FastifyReply) => { await requireAdmin(req); };
export const requireVerifiedHook = async (req: FastifyRequest, _reply: FastifyReply) => { await requireVerified(req); };