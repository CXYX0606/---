// services/authService.ts —— 认证服务（封装 register/login/logout/refresh）
// 等价原 5 个 Edge Functions 的业务逻辑

import { randomUUID } from "crypto";
import { query, withTx, TxClient } from "../db/pool.js";
import { loadConfig } from "../config/loader.js";
import { comparePassword } from "../utils/bcrypt.js";
import { signTokens, verifyToken, JwtPayload } from "../utils/jwt.js";
import { ApiError } from "../utils/response.js";
import { registerUser, RegisterInput } from "./registerService.js";
import { loginFailure, loginSuccess, getLockStatus } from "./loginService.js";
import { createSession, revokeAllSessions } from "./sessionService.js";
import { assertSid, assertPhone, assertPassword, str, optStr, ValidationError } from "../utils/validate.js";
import { hashPassword } from "../utils/bcrypt.js";

const SESSION_DAYS = 30;
const PHONE_ACCOUNT_LIMIT = 3;

function sidToEmail(sid: string): string {
  const config = loadConfig();
  return `${sid}@${config.campusEmailDomain}`;
}

export interface AuthResult {
  user: Record<string, unknown>;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// 加载用户完整资料 + 钱包
async function loadFullProfile(userId: string): Promise<Record<string, unknown> | null> {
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

// 注册
export async function register(body: Record<string, unknown>, ip: string, userAgent: string): Promise<AuthResult> {
  const sid = assertSid(body.sid);
  const password = assertPassword(body.password);
  const phone = assertPhone(body.phone);
  const name = str(body.name, "姓名", 1, 20);
  const className = str(body.class, "班级", 1, 30);
  const college = optStr(body.college, 32, "学院");
  const inviteCode = optStr(body.inviteCode, 64, "邀请码");

  // feature_flags 检查
  const flagsResult = await query("SELECT key, value FROM feature_flags WHERE key IN ('invite_required', 'write')");
  const flagMap = new Map<string, Record<string, unknown>>();
  for (const row of flagsResult.rows as { key: string; value: Record<string, unknown> }[]) {
    flagMap.set(row.key, row.value ?? {});
  }

  if ((flagMap.get("write")?.enabled ?? true) === false) {
    throw new ApiError("FORBIDDEN", "当前暂停注册", 403);
  }
  if (flagMap.get("invite_required")?.enabled === true) {
    const expected = flagMap.get("invite_required")?.code;
    if (!inviteCode || inviteCode !== expected) {
      throw new ApiError("INVITE_INVALID", "邀请码不正确", 400);
    }
  }

  // 原子创建
  const { userId } = await registerUser({ sid, name, password, className, phone, college });

  // 签发双令牌
  const payload: JwtPayload = { sub: userId, role: "user", sid, app_metadata: { role: "user" } };
  const tokens = signTokens(payload);

  // 会话落库
  await createSession(userId, ip, userAgent, new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000));

  const user = await loadFullProfile(userId);
  return { user: user!, ...tokens };
}

// 登录
export async function login(body: Record<string, unknown>, ip: string, userAgent: string): Promise<AuthResult> {
  const sid = assertSid(body.sid);
  const password = String(body.password ?? "");

  // 检查锁定
  const lock = await getLockStatus(sid, ip);
  if (lock.lockedUntil && lock.lockedUntil.getTime() > Date.now()) {
    const remainingMs = lock.lockedUntil.getTime() - Date.now();
    throw new ApiError("ACCOUNT_LOCKED", "账号已临时锁定", 429, {
      remainingSeconds: Math.ceil(remainingMs / 1000),
      remainingMinutes: Math.ceil(remainingMs / 60000),
    });
  }

  // 查 profile
  const profileResult = await query(
    `SELECT id, name, sid, class_name, phone, college_id, verified, role, banned, banned_reason, credit, bio, avatar_url
     FROM profiles WHERE sid = $1`,
    [sid],
  );
  const profile = profileResult.rows[0] as Record<string, unknown> | undefined;

  if (profile?.banned) {
    throw new ApiError("ACCOUNT_BANNED", (profile.banned_reason as string) || "账号已被禁言，无法登录", 403);
  }

  // 查 auth_users 校验密码
  const email = sidToEmail(sid);
  const authResult = await query("SELECT id, password_hash FROM auth_users WHERE email = $1", [email]);
  if (authResult.rows.length === 0) {
    throw new ApiError("INVALID_CREDENTIALS", "学号或密码错误", 401);
  }

  const authUser = authResult.rows[0] as { id: string; password_hash: string };
  const passwordOk = await comparePassword(password, authUser.password_hash);
  if (!passwordOk) {
    if (profile) {
      const failure = await loginFailure(sid, ip);
      if (failure.lockedUntil) {
        throw new ApiError("ACCOUNT_LOCKED", "密码错误次数过多，账号已锁定", 429, {
          remainingMinutes: loadConfig().loginLockMinutes,
        });
      }
    }
    throw new ApiError("INVALID_CREDENTIALS", "学号或密码错误", 401);
  }

  if (!profile) {
    throw new ApiError("INVALID_CREDENTIALS", "学号或密码错误", 401);
  }

  // 成功：清零计数
  await loginSuccess(sid, ip);

  // 签发双令牌
  const role = (profile.role as string) === "admin" ? "admin" : "user";
  const payload: JwtPayload = { sub: profile.id as string, role: role as "user" | "admin", sid, app_metadata: { role: role as "user" | "admin" } };
  const tokens = signTokens(payload);

  // 会话落库
  await createSession(profile.id as string, ip, userAgent, new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000));

  // 审计
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, ip, user_agent) VALUES ('login', $1, $2, $3, $4)",
    [`登录成功 ip=${ip}`, profile.id, ip, userAgent],
  );

  const user = await loadFullProfile(profile.id as string);
  return { user: user!, ...tokens };
}

// 登出
export async function logout(userId: string, ip: string, userAgent: string): Promise<void> {
  await revokeAllSessions(userId);
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, ip, user_agent) VALUES ('logout', $1, $2, $3, $4)",
    [`登出 ip=${ip}`, userId, ip, userAgent],
  );
}

// 刷新令牌
export async function refresh(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }> {
  const payload = verifyToken(refreshToken);
  if (!payload) {
    throw new ApiError("UNAUTHORIZED", "刷新令牌无效或已过期", 401);
  }

  // 检查会话是否被吊销（简化：只要 token 有效且用户存在即允许）
  const userResult = await query("SELECT id FROM profiles WHERE id = $1", [payload.sub]);
  if (userResult.rows.length === 0) {
    throw new ApiError("UNAUTHORIZED", "用户不存在", 401);
  }

  // 签发新 accessToken
  const newPayload: JwtPayload = { sub: payload.sub, role: payload.role, sid: payload.sid, app_metadata: payload.app_metadata };
  const accessToken = signTokens(newPayload).accessToken;

  return { accessToken, expiresIn: 3600 };
}
// 修改密码：校验旧密码 → 更新 auth_users.password_hash → 审计
export async function changePassword(
  userId: string,
  oldPassword: string,
  newPassword: string,
  ip: string,
  userAgent: string,
): Promise<void> {
  // 新密码强度校验（与注册一致）
  const newPwd = assertPassword(newPassword);
  if (oldPassword === newPwd) {
    throw new ApiError("VALIDATION_ERROR", "新密码不能与旧密码相同", 400);
  }

  // 查 profile 拿 sid → email
  const profileResult = await query("SELECT sid FROM profiles WHERE id = $1", [userId]);
  if (profileResult.rows.length === 0) {
    throw new ApiError("NOT_FOUND", "用户不存在", 404);
  }
  const sid = profileResult.rows[0].sid as string;
  const email = sidToEmail(sid);

  // 校验旧密码
  const authResult = await query("SELECT password_hash FROM auth_users WHERE email = $1", [email]);
  if (authResult.rows.length === 0) {
    throw new ApiError("NOT_FOUND", "账号凭证记录不存在", 404);
  }
  const oldHash = authResult.rows[0].password_hash as string;
  const oldOk = await comparePassword(oldPassword, oldHash);
  if (!oldOk) {
    throw new ApiError("INVALID_CREDENTIALS", "旧密码错误", 401);
  }

  // 更新密码哈希
  const newHash = await hashPassword(newPwd);
  await query("UPDATE auth_users SET password_hash = $1 WHERE email = $2", [newHash, email]);

  // 审计
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, ip, user_agent) VALUES ('change_password', $1, $2, $3, $4)",
    [`修改密码成功 sid=${sid} ip=${ip}`, userId, ip, userAgent],
  );
}
// 找回密码（未登录）：学号 + 手机号核验身份 → 重置密码
export async function resetPassword(
  sid: string,
  phone: string,
  newPassword: string,
  ip: string,
  userAgent: string,
): Promise<void> {
  const sidVal = assertSid(sid);
  const phoneVal = assertPhone(phone);
  const newPwd = assertPassword(newPassword);

  // 查 profile：校验学号与手机号匹配
  const profileResult = await query(
    "SELECT id, phone FROM profiles WHERE sid = $1",
    [sidVal],
  );
  if (profileResult.rows.length === 0) {
    throw new ApiError("NOT_FOUND", "该学号未注册", 404);
  }
  const profile = profileResult.rows[0] as { id: string; phone: string };
  if (profile.phone !== phoneVal) {
    throw new ApiError("INVALID_CREDENTIALS", "学号与手机号不匹配", 401);
  }

  // 更新密码
  const email = sidToEmail(sidVal);
  const newHash = await hashPassword(newPwd);
  await query("UPDATE auth_users SET password_hash = $1 WHERE email = $2", [newHash, email]);

  // 审计
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, ip, user_agent) VALUES ('reset_password', $1, $2, $3, $4)",
    [`找回密码成功 sid=${sidVal} ip=${ip}`, profile.id, ip, userAgent],
  );
}