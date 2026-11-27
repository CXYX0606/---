// auth-login —— 登录：禁言 / 锁定 / 凭证校验 / 会话落库

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { anonClient, clientIp, serviceClient } from "../_shared/auth.ts";
import { logError, logEvent } from "../_shared/logger.ts";
import { assertSid, readJson, requireFields, ValidationError } from "../_shared/validate.ts";

const EMAIL_DOMAIN = Deno.env.get("CAMPUS_EMAIL_DOMAIN") ?? "campus.local";
const MAX_FAILURES = Number(Deno.env.get("LOGIN_MAX_FAILURES") ?? 5);
const LOCK_MINUTES = Number(Deno.env.get("LOGIN_LOCK_MINUTES") ?? 15);
const SESSION_DAYS = 30;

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
    requireFields(body, ["sid", "password"]);

    const sid = assertSid(body.sid);
    const password = String(body.password ?? "");
    const ip = clientIp(req);
    const ua = req.headers.get("user-agent") ?? "";
    const admin = serviceClient();

    const { data: attempt } = await admin
      .from("login_attempts")
      .select("failed_count,locked_until")
      .eq("user_key", sid)
      .eq("ip", ip)
      .maybeSingle();

    if (attempt?.locked_until) {
      const remaining = Date.parse(attempt.locked_until as string) - Date.now();
      if (remaining > 0) {
        return fail("ACCOUNT_LOCKED", "账号已临时锁定", 429, origin, rid, {
          remainingSeconds: Math.ceil(remaining / 1000),
          remainingMinutes: Math.ceil(remaining / 60000),
        });
      }
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("id,name,sid,class_name,phone,college_id,verified,role,banned,banned_reason,credit,bio,avatar_url")
      .eq("sid", sid)
      .maybeSingle();

    if (profile?.banned) {
      return fail("ACCOUNT_BANNED", profile.banned_reason || "账号已被禁言，无法登录", 403, origin, rid);
    }

    const { data: signIn, error: signErr } = await anonClient().auth.signInWithPassword({
      email: `${sid}@${EMAIL_DOMAIN}`,
      password,
    });

    if (signErr || !signIn.session || !signIn.user) {
      if (profile) {
        const { data: failure } = await admin.rpc("login_failure", {
          p_user_key: sid,
          p_ip: ip,
          p_limit: MAX_FAILURES,
          p_lock_minutes: LOCK_MINUTES,
        });
        const lockedUntil = failure?.lockedUntil as string | null | undefined;
        if (lockedUntil) {
          return fail("ACCOUNT_LOCKED", "密码错误次数过多，账号已锁定", 429, origin, rid, {
            remainingMinutes: LOCK_MINUTES,
          });
        }
      }
      return fail("INVALID_CREDENTIALS", "学号或密码错误", 401, origin, rid);
    }

    if (!profile) {
      await admin.auth.admin.signOut(signIn.session.access_token).catch(() => undefined);
      return fail("INVALID_CREDENTIALS", "学号或密码错误", 401, origin, rid);
    }

    await admin.rpc("login_success", { p_user_key: sid, p_ip: ip });

    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();

    await admin.from("sessions").insert({
      user_id: profile.id,
      expires_at: expiresAt,
      ip,
      user_agent: ua,
    });

    const { data: wallet } = await admin
      .from("wallets")
      .select("balance,frozen")
      .eq("user_id", profile.id)
      .maybeSingle();

    await admin.from("audit_logs").insert({
      action: "login",
      detail: `登录成功 ip=${ip}`,
      operator_id: profile.id,
      ip,
      user_agent: ua,
    });

    logEvent({ requestId: rid, fn: "auth-login", userId: profile.id, result: "ok" });

    return ok(
      {
        user: {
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
          balance: wallet?.balance ?? 0,
          frozen: wallet?.frozen ?? 0,
        },
        accessToken: signIn.session.access_token,
        refreshToken: signIn.session.refresh_token,
        expiresIn: signIn.session.expires_in,
      },
      origin,
      rid,
    );
  } catch (err) {
    if (err instanceof ValidationError) {
      return fail(err.code, err.message, 400, origin, rid, err.details);
    }
    logError({ requestId: rid, fn: "auth-login", error: String(err) });
    return fail("INTERNAL_ERROR", "登录失败，请稍后重试", 500, origin, rid);
  }
});