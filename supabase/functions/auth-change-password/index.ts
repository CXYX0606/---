// auth-change-password —— 修改密码：校验旧密码 + 更新 Auth 用户密码 + 审计留痕

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { anonClient, clientIp, currentUser, serviceClient } from "../_shared/auth.ts";
import { logError, logEvent } from "../_shared/logger.ts";
import { assertPassword, readJson, requireFields, ValidationError } from "../_shared/validate.ts";

const EMAIL_DOMAIN = Deno.env.get("CAMPUS_EMAIL_DOMAIN") ?? "campus.local";

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    if (req.method !== "POST") {
      return fail("VALIDATION_ERROR", "仅支持 POST", 405, origin, rid);
    }

    const user = await currentUser(req);
    if (!user) {
      return fail("UNAUTHORIZED", "请先登录", 401, origin, rid);
    }

    const body = await readJson(req);
    requireFields(body, ["oldPassword", "newPassword"]);

    const oldPassword = assertPassword(body.oldPassword);
    const newPassword = assertPassword(body.newPassword);
    if (oldPassword === newPassword) {
      return fail("VALIDATION_ERROR", "新密码不能与旧密码相同", 400, origin, rid);
    }

    const ip = clientIp(req);
    const ua = req.headers.get("user-agent") ?? "";
    const admin = serviceClient();

    /* 用旧密码尝试登录验证身份；成功后立即登出该临时会话 */
    const { data: signIn, error: signErr } = await anonClient().auth.signInWithPassword({
      email: `${user.sid}@${EMAIL_DOMAIN}`,
      password: oldPassword,
    });

    if (signErr || !signIn.session) {
      await admin.from("audit_logs").insert({
        action: "change_password_failed",
        detail: `旧密码错误 ip=${ip}`,
        operator_id: user.id,
        ip,
        user_agent: ua,
      }).catch(() => undefined);
      return fail("INVALID_CREDENTIALS", "旧密码错误", 401, origin, rid);
    }

    /* 旧密码正确，立即吊销临时会话 */
    await anonClient().auth.signOut(signIn.session.access_token).catch(() => undefined);

    /* 更新为新密码 */
    const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
      password: newPassword,
    });

    if (updateErr) {
      logError({ requestId: rid, fn: "auth-change-password", error: String(updateErr) });
      return fail("INTERNAL_ERROR", "修改密码失败，请稍后重试", 500, origin, rid);
    }

    /* 吊销该用户其他设备会话，强制重新登录 */
    await admin.from("sessions").update({ revoked: true, revoked_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("revoked", false)
      .catch(() => undefined);

    await admin.from("audit_logs").insert({
      action: "change_password",
      detail: `修改密码成功 ip=${ip}`,
      operator_id: user.id,
      ip,
      user_agent: ua,
    });

    logEvent({ requestId: rid, fn: "auth-change-password", userId: user.id, result: "ok" });

    return ok({ ok: true }, origin, rid);
  } catch (err) {
    if (err instanceof ValidationError) {
      return fail(err.code, err.message, 400, origin, rid, err.details);
    }
    logError({ requestId: rid, fn: "auth-change-password", error: String(err) });
    return fail("INTERNAL_ERROR", "修改密码失败，请稍后重试", 500, origin, rid);
  }
});