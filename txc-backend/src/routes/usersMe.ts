// routes/usersMe.ts —— 本人资料：GET 读取 / PATCH 更新 / POST 实名认证

import { FastifyInstance, FastifyRequest } from "fastify";
import { query } from "../db/pool.js";
import { requireUser } from "../middlewares/auth.js";
import { readJson, assertPhone, assertSid, str, ValidationError } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";

async function loadProfile(userId: string): Promise<Record<string, unknown> | null> {
  const profileResult = await query(
    `SELECT id, name, sid, class_name, phone, college_id, verified, role, banned, credit, bio, avatar_url
     FROM profiles WHERE id = $1`,
    [userId],
  );
  if (profileResult.rows.length === 0) return null;
  const profile = profileResult.rows[0] as Record<string, unknown>;

  const walletResult = await query("SELECT balance, frozen FROM wallets WHERE user_id = $1", [userId]);
  const wallet = walletResult.rows[0] as Record<string, unknown> | undefined;

  return {
    id: profile.id,
    name: profile.name,
    sid: profile.sid,
    class: profile.class_name,
    phone: profile.phone,
    college: profile.college_id,
    verified: profile.verified,
    role: profile.role,
    credit: profile.credit,
    bio: profile.bio,
    avatar: profile.avatar_url,
    banned: profile.banned,
    balance: wallet?.balance ?? 0,
    frozen: wallet?.frozen ?? 0,
  };
}

export async function usersMeRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/users/me
  app.get("/api/users/me", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const data = await loadProfile(user.id);
    if (!data) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    return reply.code(200).send(ok(data));
  });

  // PATCH /api/users/me（修改资料，学号不可改）
  app.patch("/api/users/me", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const body = readJson(req.body);
    const patch: Record<string, unknown> = {};

    if (body.name !== undefined) patch.name = str(body.name, "姓名", 1, 20);
    if (body.class !== undefined) patch.class_name = str(body.class, "班级", 1, 30);
    if (body.bio !== undefined) patch.bio = String(body.bio).slice(0, 200);
    if (body.avatar !== undefined) patch.avatar_url = String(body.avatar).slice(0, 500);
    if (body.college !== undefined) patch.college_id = String(body.college).slice(0, 32);
    if (body.phone !== undefined) {
      const phone = assertPhone(body.phone);
      const countResult = await query("SELECT count(*)::int as count FROM profiles WHERE phone = $1 AND id <> $2", [phone, user.id]);
      if (countResult.rows[0].count >= 3) {
        throw new ApiError("PHONE_LIMIT_EXCEEDED", "同一手机号最多绑定 3 个账号", 409);
      }
      patch.phone = phone;
    }

    if (Object.keys(patch).length === 0) {
      throw new ValidationError("没有需要更新的字段");
    }

    await query(
      `UPDATE profiles SET ${Object.entries(patch).map(([k], i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1`,
      [user.id, ...Object.values(patch)],
    );

    await query(
      "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('profile_update', $1, $2)",
      [`更新资料字段：${Object.keys(patch).join(",")}`, user.id],
    );

    const data = await loadProfile(user.id);
    return reply.code(200).send(ok(data));
  });

  // POST /api/users/me（实名认证）
  app.post("/api/users/me", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const body = readJson(req.body);

    const currentResult = await query("SELECT sid, name, class_name, phone FROM profiles WHERE id = $1", [user.id]);
    if (currentResult.rows.length === 0) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    const current = currentResult.rows[0] as Record<string, unknown>;

    const sid = body.sid ? assertSid(body.sid) : current.sid;
    const name = body.name ? str(body.name, "姓名", 1, 20) : current.name;
    const className = body.class ? str(body.class, "班级", 1, 30) : current.class_name;
    const phone = body.phone ? assertPhone(body.phone) : current.phone;

    if (sid !== current.sid) {
      const occupied = await query("SELECT id FROM profiles WHERE sid = $1", [sid]);
      if (occupied.rows.length > 0 && (occupied.rows[0] as { id: string }).id !== user.id) {
        throw new ApiError("VALIDATION_ERROR", "该学号已被占用", 409, { sid: "已被占用" });
      }
    }

    await query(
      "UPDATE profiles SET sid = $2, name = $3, class_name = $4, phone = $5, verified = true WHERE id = $1",
      [user.id, sid, name, className, phone],
    );

    await query(
      "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('verify', '实名认证通过', $1)",
      [user.id],
    );

    const data = await loadProfile(user.id);
    return reply.code(200).send(ok(data));
  });
}