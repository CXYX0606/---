// health —— 公开健康检查：数据库连通性

import { handlePreflight } from "../_shared/cors.ts";
import { fail, ok, requestId } from "../_shared/response.ts";
import { serviceClient } from "../_shared/auth.ts";
import { logError } from "../_shared/logger.ts";

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    const admin = serviceClient();
    const { error } = await admin.from("colleges").select("id").limit(1);
    if (error) throw error;

    return ok(
      {
        status: "ok",
        db: "ok",
        version: Deno.env.get("APP_VERSION") ?? "p0",
        time: new Date().toISOString(),
      },
      origin,
      rid,
    );
  } catch (err) {
    logError({ requestId: rid, fn: "health", error: String(err) });
    return fail("DB_UNAVAILABLE", "服务暂时不可用", 503, origin, rid);
  }
});