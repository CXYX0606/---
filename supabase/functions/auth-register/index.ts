// auth-register —— 注册：创建 Auth 用户 + 资料 + 钱包

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { anonClient, clientIp, serviceClient } from "../_shared/auth.ts";
import { logError, logEvent } from "../_shared/logger.ts";
import {
  assertPassword,
  assertPhone,
  assertSid,
  optStr,
  readJson,
  requireFields,
  str,
  ValidationError,
} from "../_shared/validate.ts";

const EMAIL_DOMAIN = Deno.env.get("CAMPUS_EMAIL_DOMAIN") ?? "campus.local";
const PHONE_ACCOUNT_LIMIT = 3;

function sidToEmail(sid: string): string {
  return `${sid}@${EMAIL_DOMAIN}`;
}

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    if (req.method !== "POST") {
      return fail("VALIDATION_ERROR", "仅支持 POST", 405, origin, rid);
    }

    const body = await readJson(req);
    requireFields(body, ["sid", "name", "password", "class", "phone"]);

    const sid = assertSid(body.sid);
    const password = assertPassword(body.password);
    const phone = assertPhone(body.phone);
    const name = str(body.name, "姓名", 1, 20);
    const className = str(body.class, "班级", 1, 30);
    const college = optStr(body.college, 32, "学院");
    const inviteCode = optStr(body.inviteCode, 64, "邀请码");

    const admin = serviceClient();

    const { data: flags } = await admin
      .from("feature_flags")
      .select("key,value")
      .in("key", ["invite_required", "write"]);

    const flagMap = new Map<string, Record<string, unknown>>();
    (flags ?? []).forEach((row: { key: string; value: Record<string, unknown> }) => {
      flagMap.set(row.key, row.value ?? {});
    });

    if ((flagMap.get("write")?.enabled ?? true) === false) {
      return fail("FORBIDDEN", "当前暂停注册", 403, origin, rid);
    }

    if (flagMap.get("invite_required")?.enabled === true) {
      const expected = flagMap.get("invite_required")?.code;
      if (!inviteCode || inviteCode !== expected) {
        return fail("INVITE_INVALID", "邀请码不正确", 400, origin, rid);
      }
    }

    const { data: existed } = await admin
      .from("profiles")
      .select("id")
      .eq("sid", sid)
      .maybeSingle();
    if (existed) {
      return fail("DUPLICATE", "该学号已注册", 409, origin, rid);
    }

    const { count: phoneCount } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("phone", phone);
    if ((phoneCount ?? 0) >= PHONE_ACCOUNT_LIMIT) {
      return fail("PHONE_LIMIT_EXCEEDED", "同一手机号最多绑定 3 个账号", 409, origin, rid);
    }

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: sidToEmail(sid),
      password,
      email_confirm: true,
      app_metadata: { role: "user" },
      user_metadata: { sid, name },
    });

    if (createErr || !created.user) {
      const message = createErr?.message ?? "";
      if (/already|exists|registered/i.test(message)) {
        return fail("DUPLICATE", "该学号已注册", 409, origin, rid);
      }
      logError({ requestId: rid, fn: "auth-register", stage: "createUser", error: message });
      return fail("INTERNAL_ERROR", "注册失败，请稍后重试", 500, origin, rid);
    }

    const userId = created.user.id;

    const { data: profile, error: profileErr } = await admin.rpc("register_profile_and_wallet", {
      p_user: userId,
      p_sid: sid,
      p_name: name,
      p_class: className,
      p_phone: phone,
      p_college: college || null,
    });

    if (profileErr) {
      await admin.auth.admin.deleteUser(userId);
      const duplicate = /DUPLICATE_SID/.test(profileErr.message ?? "");
      return fail(
        duplicate ? "DUPLICATE" : "INTERNAL_ERROR",
        duplicate ? "该学号已注册" : "注册失败，请稍后重试",
        duplicate ? 409 : 500,
        origin,
        rid,
      );
    }

    const { data: signIn, error: signErr } = await anonClient().auth.signInWithPassword({
      email: sidToEmail(sid),
      password,
    });

    if (signErr || !signIn.session) {
      logError({ requestId: rid, fn: "auth-register", stage: "signIn", error: signErr?.message ?? "" });
      return fail("INTERNAL_ERROR", "注册成功但登录失败，请手动登录", 500, origin, rid);
    }

    await admin.from("sessions").insert({
      user_id: userId,
      expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      ip: clientIp(req),
      user_agent: req.headers.get("user-agent") ?? "",
    });

    logEvent({ requestId: rid, fn: "auth-register", userId, result: "ok" });

    return ok(
      {
        user: profile,
        accessToken: signIn.session.access_token,
        refreshToken: signIn.session.refresh_token,
        expiresIn: signIn.session.expires_in,
      },
      origin,
      rid,
      200,
    );
  } catch (err) {
    if (err instanceof ValidationError) {
      return fail(err.code, err.message, 400, origin, rid, err.details);
    }
    logError({ requestId: rid, fn: "auth-register", error: String(err) });
    return fail("INTERNAL_ERROR", "注册失败，请稍后重试", 500, origin, rid);
  }
});