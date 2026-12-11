// routes/usersMe.ts —— 本人资料：GET 读取 / PATCH 更新 / POST 实名认证

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { query } from "../db/pool.js";
import { requireUser } from "../middlewares/auth.js";
import { readJson, assertPhone, assertSid, assertEnum, str, ValidationError } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";

// 证件号脱敏：保留首位与末位，中间全部星号（与前端 U.maskIdCard 保持一致）
function maskIdCardNo(value: string): string {
  if (value.length <= 2) return "*".repeat(value.length);
  return value.charAt(0) + "*".repeat(value.length - 2) + value.charAt(value.length - 1);
}

interface RealNameSubmitResult {
  realNameStatus: "待审核";
  alreadyPending: boolean;
  idCardType?: string;
  idCardNoMasked?: string;
  realNameSubmitAt?: Date;
}

// 实名资料提交（共享逻辑）：只写 real_name_* 列，不直接改 verified
async function submitRealNameForReview(
  userId: string,
  idCardType: string,
  idCardNo: string,
): Promise<RealNameSubmitResult> {
  // 原子更新：只有“未提交/已驳回”且未认证的用户才进入待审核
  const updated = await query(
    `UPDATE profiles
     SET id_card_type = $2, id_card_no = $3,
         real_name_status = '待审核', real_name_submit_at = now(),
         real_name_audit_at = NULL, real_name_auditor = NULL, real_name_reject_reason = ''
     WHERE id = $1 AND verified = false AND real_name_status IN ('未提交', '已驳回')
     RETURNING real_name_submit_at`,
    [userId, idCardType, idCardNo],
  );

  if (updated.rows.length === 0) {
    const currentResult = await query("SELECT verified, real_name_status FROM profiles WHERE id = $1", [userId]);
    if (currentResult.rows.length === 0) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    const current = currentResult.rows[0] as { verified: boolean; real_name_status: string };

    if (current.verified || current.real_name_status === "已通过") {
      throw new ApiError("INVALID_STATE", "已通过实名认证，无需重复提交", 409);
    }
    if (current.real_name_status === "待审核") {
      // 幂等：重复提交不改状态、不改提交时间、不再写审计
      return { realNameStatus: "待审核", alreadyPending: true };
    }
    throw new ApiError("INVALID_STATE", "当前状态不允许提交实名认证", 409);
  }

  await query(
    "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('realname_submit', $1, $2)",
    [`提交实名认证：${idCardType} ${maskIdCardNo(idCardNo)}`, userId],
  );

  return {
    realNameStatus: "待审核",
    alreadyPending: false,
    idCardType,
    idCardNoMasked: maskIdCardNo(idCardNo),
    realNameSubmitAt: (updated.rows[0] as { real_name_submit_at: Date }).real_name_submit_at,
  };
}

async function loadProfile(userId: string): Promise<Record<string, unknown> | null> {
  const profileResult = await query(
    `SELECT id, name, sid, class_name, phone, college_id, verified, role, banned, credit, bio, avatar_url,
            nickname, real_name_status, real_name_submit_at, real_name_audit_at, real_name_auditor,
            real_name_reject_reason, id_card_type, id_card_no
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
    nickname: profile.nickname || "",
    /* verified 优先作为「已认证」唯一判定；real_name_status 仅展示细分状态 */
    realNameStatus: profile.verified ? "已通过" : (profile.real_name_status || "未提交"),
    idCardType: profile.id_card_type || "",
    idCardNoMasked: profile.id_card_no ? maskIdCardNo(String(profile.id_card_no)) : "",
    realNameSubmitAt: profile.real_name_submit_at ?? null,
    realNameAuditAt: profile.real_name_audit_at ?? null,
    realNameAuditor: profile.real_name_auditor ?? null,
    realNameRejectReason: profile.verified ? "" : (profile.real_name_reject_reason || ""),
    balance: wallet?.balance ?? 0,
    frozen: wallet?.frozen ?? 0,
  };
}

// 本人资料可写字段（入参名）；其余字段一律忽略并在响应中列出
const PROFILE_WRITABLE_KEYS = new Set(["name", "sid", "class", "phone", "college", "avatar", "bio", "nickname"]);
const REALNAME_KEYS = new Set(["idCardType", "idCardNo"]);

interface MyProfilePatchResult {
  profile: Record<string, unknown>;
  updated: string[];
  ignored: string[];
  realNameSubmission?: RealNameSubmitResult;
}

async function applyMyProfilePatch(userId: string, body: Record<string, unknown>): Promise<MyProfilePatchResult> {
  const ignored = Object.keys(body).filter((k) => !PROFILE_WRITABLE_KEYS.has(k) && !REALNAME_KEYS.has(k));

  // 实名字段：复用统一状态机；同请求里的资料字段不再落库，统一列入 ignored
  if (body.idCardType !== undefined || body.idCardNo !== undefined) {
    const idCardType = assertEnum(body.idCardType, ["身份证", "护照", "学生证"], "证件类型");
    const idCardNo = str(body.idCardNo, "证件号", 6, 30);
    const result = await submitRealNameForReview(userId, idCardType, idCardNo);
    const profile = await loadProfile(userId);
    const notApplied = Object.keys(body).filter((k) => PROFILE_WRITABLE_KEYS.has(k));
    return {
      profile: profile as Record<string, unknown>,
      updated: [],
      ignored: [...ignored, ...notApplied],
      realNameSubmission: result,
    };
  }

  const patch: Record<string, unknown> = {};
  const updated: string[] = [];

  if (body.name !== undefined) {
    patch.name = str(body.name, "姓名", 1, 20);
    updated.push("name");
  }
  if (body.sid !== undefined) {
    const sid = assertSid(body.sid);
    const occupied = await query("SELECT id FROM profiles WHERE sid = $1", [sid]);
    if (occupied.rows.length > 0 && (occupied.rows[0] as { id: string }).id !== userId) {
      throw new ApiError("VALIDATION_ERROR", "该学号已被占用", 409, { sid: "已被占用" });
    }
    patch.sid = sid;
    updated.push("sid");
  }
  if (body.class !== undefined) {
    patch.class_name = str(body.class, "班级", 1, 30);
    updated.push("class");
  }
  if (body.phone !== undefined) {
    const phone = assertPhone(body.phone);
    const countResult = await query("SELECT count(*)::int as count FROM profiles WHERE phone = $1 AND id <> $2", [phone, userId]);
    if (countResult.rows[0].count >= 3) {
      throw new ApiError("PHONE_LIMIT_EXCEEDED", "同一手机号最多绑定 3 个账号", 409);
    }
    patch.phone = phone;
    updated.push("phone");
  }
  if (body.college !== undefined) {
    patch.college_id = String(body.college).slice(0, 32);
    updated.push("college");
  }
  if (body.bio !== undefined) {
    patch.bio = String(body.bio).slice(0, 200);
    updated.push("bio");
  }
  if (body.avatar !== undefined) {
    const avatar = String(body.avatar);
    if (avatar.length > 500000) throw new ValidationError("头像数据过大");
    patch.avatar_url = avatar;
    updated.push("avatar");
  }
  if (body.nickname !== undefined) {
    const nickname = String(body.nickname || "").trim();
    if (nickname.length < 2 || nickname.length > 20 || !nickname.replace(/\s/g, "")) {
      throw new ValidationError("昵称需2-20个字符");
    }
    const currentResult = await query("SELECT nickname, nickname_updated_at FROM profiles WHERE id = $1", [userId]);
    if (currentResult.rows.length === 0) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    const current = currentResult.rows[0] as { nickname: string | null; nickname_updated_at: Date | null };
    if (nickname !== (current.nickname || "")) {
      const last = current.nickname_updated_at ? new Date(current.nickname_updated_at).getTime() : 0;
      const waitMs = 7 * 86400000 - (Date.now() - last);
      if (last && waitMs > 0) {
        throw new ApiError("NICKNAME_COOLDOWN", `昵称每7天可修改一次，还需等待${Math.ceil(waitMs / 86400000)}天`, 409);
      }
      patch.nickname = nickname;
      patch.nickname_updated_at = new Date();
      updated.push("nickname");
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new ValidationError("没有需要更新的字段");
  }

  await query(
    `UPDATE profiles SET ${Object.entries(patch).map(([k], i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1`,
    [userId, ...Object.values(patch)],
  );

  await query(
    "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('profile_update', $1, $2)",
    [`更新资料字段：${updated.join(",")}`, userId],
  );

  const profile = await loadProfile(userId);
  return { profile: profile as Record<string, unknown>, updated, ignored };
}

async function updateMyProfileHandler(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const user = await requireUser(req);
  if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
  const body = readJson(req.body);
  const data = await applyMyProfilePatch(user.id, body);
  return reply.code(200).send(ok(data));
}

export async function usersMeRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/users/public?ids=uuid1,uuid2 —— 仅暴露公开资料（昵称/头像），供跨设备展示作者
  app.get("/api/users/public", async (req, reply) => {
    const raw = String((req.query as { ids?: string }).ids ?? "");
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = raw.split(",").map((s) => s.trim()).filter((s) => uuidRe.test(s)).slice(0, 100);
    if (ids.length === 0) return reply.code(200).send(ok([]));

    const result = await query<{ id: string; name: string; nickname: string | null; avatar_url: string | null }>(
      "SELECT id, name, nickname, avatar_url FROM profiles WHERE id = ANY($1::uuid[])",
      [ids],
    );
    return reply.code(200).send(ok(result.rows.map((r) => ({
      id: r.id,
      name: r.name,
      nickname: r.nickname || "",
      avatarUrl: r.avatar_url,
    }))));
  });

  // GET /api/users/me
  app.get("/api/users/me", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const data = await loadProfile(user.id);
    if (!data) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    return reply.code(200).send(ok(data));
  });

  // PATCH /api/users/me/profile（专用资料写入口；/api/users/me 保留同名别名）
  app.patch("/api/users/me/profile", updateMyProfileHandler);
  app.patch("/api/users/me", updateMyProfileHandler);

  // POST /api/users/me/realname（提交实名资料，进入待审核）
  // 入参与前端一致：{ idCardType, idCardNo }
  app.post("/api/users/me/realname", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const body = readJson(req.body);

    const idCardType = assertEnum(body.idCardType, ["身份证", "护照", "学生证"], "证件类型");
    const idCardNo = str(body.idCardNo, "证件号", 6, 30);

    const result = await submitRealNameForReview(user.id, idCardType, idCardNo);
    return reply.code(200).send(ok(result));
  });

  // POST /api/users/me（资料更新；实名字段转交待审核流程，不再直接置 verified）
  app.post("/api/users/me", async (req, reply) => {
    const user = await requireUser(req);
    if (user.banned) throw new ApiError("ACCOUNT_BANNED", "账号已被禁言", 403);
    const body = readJson(req.body);

    // 实名字段：复用统一的待审核提交逻辑，禁止本接口直接改 verified / real_name_status
    if (body.idCardType !== undefined || body.idCardNo !== undefined) {
      const idCardType = assertEnum(body.idCardType, ["身份证", "护照", "学生证"], "证件类型");
      const idCardNo = str(body.idCardNo, "证件号", 6, 30);
      const result = await submitRealNameForReview(user.id, idCardType, idCardNo);
      return reply.code(200).send(ok(result));
    }

    // 仅允许更新以下白名单字段；verified、real_name_status、审核相关列一律忽略
    const patch: Record<string, unknown> = {};
    if (body.sid !== undefined) {
      const sid = assertSid(body.sid);
      const occupied = await query("SELECT id FROM profiles WHERE sid = $1", [sid]);
      if (occupied.rows.length > 0 && (occupied.rows[0] as { id: string }).id !== user.id) {
        throw new ApiError("VALIDATION_ERROR", "该学号已被占用", 409, { sid: "已被占用" });
      }
      patch.sid = sid;
    }
    if (body.name !== undefined) patch.name = str(body.name, "姓名", 1, 20);
    if (body.class !== undefined) patch.class_name = str(body.class, "班级", 1, 30);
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
}