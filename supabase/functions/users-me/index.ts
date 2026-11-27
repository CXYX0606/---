// users-me —— 本人资料：GET 读取 / PATCH 更新 / POST 实名认证

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { currentUser, serviceClient } from "../_shared/auth.ts";
import { logError, logEvent } from "../_shared/logger.ts";
import {
  assertPassword,
  assertPhone,
  assertSid,
  readJson,
  str,
  ValidationError,
} from "../_shared/validate.ts";

async function loadProfile(userId: string) {
  const admin = serviceClient();
  const { data: profile, error } = await admin
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error || !profile) return null;

  const { data: wallet } = await admin
    .from("wallets")
    .select("balance,frozen")
    .eq("user_id", userId)
    .maybeSingle();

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
    frozen: wallet?.frozen ?? 0
  };
}

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    const user = await currentUser(req);
    if (!user) return fail("UNAUTHORIZED", "请先登录", 401, origin, rid);

    if (user.banned) return fail("ACCOUNT_BANNED", "账号已被禁言", 403, origin, rid);

    const admin = serviceClient();

    if (req.method === "GET") {
      const data = await loadProfile(user.id);
      if (!data) return fail("NOT_FOUND", "用户不存在", 404, origin, rid);
      return ok(data, origin, rid);
    }

    if (req.method === "PATCH") {
      const body = await readJson(req);
      const patch: Record<string, unknown> = {};

      if (body.name !== undefined) patch.name = str(body.name, "姓名", 1, 20);
      if (body.class !== undefined) patch.class_name = str(body.class, "班级", 1, 30);
      if (body.bio !== undefined) patch.bio = String(body.bio).slice(0, 200);
      if (body.avatar !== undefined) patch.avatar_url = String(body.avatar).slice(0, 500);
      if (body.college !== undefined) patch.college_id = String(body.college).slice(0, 32);
      if (body.phone !== undefined) {
        const phone = assertPhone(body.phone);
        const { count } = await admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("phone", phone)
          .neq("id", user.id);
        if ((count ?? 0) >= 3) {
          return fail("PHONE_LIMIT_EXCEEDED", "同一手机号最多绑定 3 个账号", 409, origin, rid);
        }
        patch.phone = phone;
      }

      if (Object.keys(patch).length === 0) {
        return fail("VALIDATION_ERROR", "没有需要更新的字段", 400, origin, rid);
      }

      const { error } = await admin.from("profiles").update(patch).eq("id", user.id);
      if (error) throw error;

      await admin.from("audit_logs").insert({
        action: "profile_update",
        detail: "更新资料字段：" + Object.keys(patch).join(","),
        operator_id: user.id,
      });

      logEvent({ requestId: rid, fn: "users-me", method: "PATCH", userId: user.id });
      return ok(await loadProfile(user.id), origin, rid);
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      const { data: current } = await admin
        .from("profiles")
        .select("sid,name,class_name,phone")
        .eq("id", user.id)
        .maybeSingle();
      if (!current) return fail("NOT_FOUND", "用户不存在", 404, origin, rid);

      const sid = body.sid ? assertSid(body.sid) : current.sid;
      const name = body.name ? str(body.name, "姓名", 1, 20) : current.name;
      const className = body.class ? str(body.class, "班级", 1, 30) : current.class_name;
      const phone = body.phone ? assertPhone(body.phone) : current.phone;

      if (sid !== current.sid) {
        const { data: occupied } = await admin
          .from("profiles")
          .select("id")
          .eq("sid", sid)
          .maybeSingle();
        if (occupied && occupied.id !== user.id) {
          return fail("VALIDATION_ERROR", "该学号已被占用", 409, origin, rid, { sid: "已被占用" });
        }
      }

      const { error } = await admin
        .from("profiles")
        .update({
          sid,
          name,
          class_name: className,
          phone,
          verified: true,
        })
        .eq("id", user.id);
      if (error) throw error;

      await admin.from("audit_logs").insert({
        action: "verify",
        detail: "实名认证通过",
        operator_id: user.id,
      });

      logEvent({ requestId: rid, fn: "users-me", method: "POST", userId: user.id });
      return ok(await loadProfile(user.id), origin, rid);
    }

    return fail("VALIDATION_ERROR", "不支持的请求方法", 405, origin, rid);
  } catch (err) {
    if (err instanceof ValidationError) {
      return fail(err.code, err.message, 400, origin, rid, err.details);
    }
    logError({ requestId: rid, fn: "users-me", error: String(err) });
    return fail("INTERNAL_ERROR", "操作失败，请稍后重试", 500, origin, rid);
  }
});