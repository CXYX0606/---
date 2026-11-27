// auth-logout —— 登出：吊销 refresh token 与会话

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { bearerToken, clientIp, currentUser, serviceClient } from "../_shared/auth.ts";
import { logError, logEvent } from "../_shared/logger.ts";

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    if (req.method !== "POST") {
      return fail("VALIDATION_ERROR", "仅支持 POST", 405, origin, rid);
    }

    const token = bearerToken(req);
    const user = await currentUser(req);
    if (!token || !user) {
      return fail("UNAUTHORIZED", "请先登录", 401, origin, rid);
    }

    const admin = serviceClient();
    const ip = clientIp(req);

    try {
      await admin.auth.admin.signOut(token);
    } catch (err) {
      logError({ requestId: rid, fn: "auth-logout", stage: "signOut", error: String(err) });
    }

    await admin
      .from("sessions")
      .update({ revoked: true, last_used_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("revoked", false);

    await admin.from("audit_logs").insert({
      action: "logout",
      detail: `登出 ip=${ip}`,
      operator_id: user.id,
      ip,
      user_agent: req.headers.get("user-agent") ?? "",
    });

    logEvent({ requestId: rid, fn: "auth-logout", userId: user.id, result: "ok" });
    return ok({ ok: true }, origin, rid);
  } catch (err) {
    logError({ requestId: rid, fn: "auth-logout", error: String(err) });
    return fail("INTERNAL_ERROR", "登出失败", 500, origin, rid);
  }
});