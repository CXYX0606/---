// routes/auth.ts —— 认证路由（等价 5 个 Edge Functions）

import { FastifyInstance, FastifyRequest } from "fastify";
import { register, login, logout, refresh, changePassword, resetPassword } from "../services/authService.js";
import { requireUser } from "../middlewares/auth.js";
import { readJson, ValidationError } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";

function clientIp(req: FastifyRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0].trim();
  return (req.headers["x-real-ip"] as string) ?? "";
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /api/auth/register
  app.post("/api/auth/register", async (req, reply) => {
    const body = readJson(req.body);
    const ip = clientIp(req);
    const ua = req.headers["user-agent"] ?? "";
    const result = await register(body, ip, ua);
    return reply.code(200).send(ok(result));
  });

  // POST /api/auth/login
  app.post("/api/auth/login", async (req, reply) => {
    const body = readJson(req.body);
    const ip = clientIp(req);
    const ua = req.headers["user-agent"] ?? "";
    const result = await login(body, ip, ua);
    return reply.code(200).send(ok(result));
  });

  // POST /api/auth/logout（requireUser）
  app.post("/api/auth/logout", async (req, reply) => {
    const user = await requireUser(req);
    const ip = clientIp(req);
    const ua = req.headers["user-agent"] ?? "";
    await logout(user.id, ip, ua);
    return reply.code(200).send(ok({ ok: true }));
  });

  // POST /api/auth/refresh（公开，凭 refreshToken）
  app.post("/api/auth/refresh", async (req, reply) => {
    const body = readJson(req.body);
    const refreshToken = body.refreshToken;
    if (!refreshToken || typeof refreshToken !== "string") {
      throw new ApiError("UNAUTHORIZED", "缺少 refreshToken", 401);
    }
    const result = await refresh(refreshToken);
    return reply.code(200).send(ok(result));
  });

  // POST /api/auth/change-password（requireUser）
  app.post("/api/auth/change-password", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const oldPassword = body.oldPassword;
    const newPassword = body.newPassword;
    if (typeof oldPassword !== "string" || !oldPassword) {
      throw new ValidationError("缺少旧密码");
    }
    if (typeof newPassword !== "string" || !newPassword) {
      throw new ValidationError("缺少新密码");
    }
    const ip = clientIp(req);
    const ua = req.headers["user-agent"] ?? "";
    await changePassword(user.id, oldPassword, newPassword, ip, ua);
    return reply.code(200).send(ok({ ok: true }));
  });

  // POST /api/auth/reset-password（公开：学号 + 手机号核验身份后重置）
  app.post("/api/auth/reset-password", async (req, reply) => {
    const body = readJson(req.body);
    const sid = body.sid;
    const phone = body.phone;
    const newPassword = body.newPassword;
    if (typeof sid !== "string" || !sid) {
      throw new ValidationError("缺少学号");
    }
    if (typeof phone !== "string" || !phone) {
      throw new ValidationError("缺少手机号");
    }
    if (typeof newPassword !== "string" || !newPassword) {
      throw new ValidationError("缺少新密码");
    }
    const ip = clientIp(req);
    const ua = req.headers["user-agent"] ?? "";
    await resetPassword(sid, phone, newPassword, ip, ua);
    return reply.code(200).send(ok({ ok: true }));
  });
}