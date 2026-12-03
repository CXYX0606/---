// auth-change-password —— 修改密码（单文件版，内联 _shared 依赖，适配 Supabase Via Editor 部署）

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

/* ---------- 内联 _shared/cors.ts ---------- */
const DEFAULT_ORIGINS = [
  "http://localhost:8080", "http://127.0.0.1:8080",
  "http://localhost:5173", "http://127.0.0.1:5173",
  "http://localhost:3000",
];
function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}
function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGINS") ?? "";
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : DEFAULT_ORIGINS;
}
function originAllowed(origin: string | null): boolean {
  if (!origin) return false;
  return allowedOrigins().some((p) => p === "*" ? true : patternToRegExp(p).test(origin));
}
function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,idempotency-key,x-request-id",
    "Access-Control-Max-Age": "86400", "Vary": "Origin",
  };
  if (origin && originAllowed(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function handlePreflight(req: Request): Response | null {
  if (req.method !== "OPTIONS") return null;
  const origin = req.headers.get("origin");
  if (!originAllowed(origin)) {
    return new Response(JSON.stringify({ code: "ORIGIN_FORBIDDEN", message: "来源不允许" }), {
      status: 403, headers: { "Content-Type": "application/json", "Vary": "Origin" },
    });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

/* ---------- 内联 _shared/response.ts ---------- */
function requestId(req: Request): string {
  const incoming = req.headers.get("x-request-id");
  if (incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming)) return incoming;
  return crypto.randomUUID();
}
function baseHeaders(origin: string | null, rid: string): Record<string, string> {
  return { "Content-Type": "application/json; charset=utf-8", "X-Request-Id": rid, "Cache-Control": "no-store", ...corsHeaders(origin) };
}
function ok(data: unknown, origin: string | null, rid: string, status = 200): Response {
  return new Response(JSON.stringify({ data, requestId: rid }), { status, headers: baseHeaders(origin, rid) });
}
function fail(code: string, message: string, status: number, origin: string | null, rid: string, details?: unknown): Response {
  const payload: Record<string, unknown> = { code, message, requestId: rid };
  if (details !== undefined) payload.details = details;
  return new Response(JSON.stringify(payload), { status, headers: baseHeaders(origin, rid) });
}

/* ---------- 内联 _shared/auth.ts ---------- */
interface AuthUser { id: string; app_metadata?: Record<string, unknown>; }
interface CurrentUser { id: string; role: "user" | "admin"; verified: boolean; banned: boolean; name: string; sid: string; }
function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) throw new Error("MISSING_SUPABASE_ENV");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
function anonClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!url || !key) throw new Error("MISSING_SUPABASE_ENV");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
function bearerToken(req: Request): string | null {
  if (new URL(req.url).searchParams.has("token")) return null;
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}
async function verifyToken(token: string): Promise<AuthUser | null> {
  const admin = serviceClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user as AuthUser;
}
async function currentUser(req: Request): Promise<CurrentUser | null> {
  const token = bearerToken(req);
  if (!token) return null;
  const authUser = await verifyToken(token);
  if (!authUser) return null;
  const admin = serviceClient();
  const { data: profile, error } = await admin.from("profiles").select("id,name,sid,role,verified,banned").eq("id", authUser.id).maybeSingle();
  if (error || !profile) return null;
  const jwtRole = (authUser.app_metadata?.role as string | undefined) ?? profile.role;
  return { id: profile.id, name: profile.name, sid: profile.sid, role: jwtRole === "admin" ? "admin" : "user", verified: !!profile.verified, banned: !!profile.banned };
}
function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "";
}

/* ---------- 内联 _shared/logger.ts ---------- */
function logError(event: Record<string, unknown>): void {
  try { console.error(JSON.stringify({ level: "error", time: new Date().toISOString(), ...event })); } catch { /* noop */ }
}
function logEvent(event: Record<string, unknown>): void {
  try { console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), ...event })); } catch { /* noop */ }
}

/* ---------- 内联 _shared/validate.ts ---------- */
class ValidationError extends Error {
  code: string; details?: Record<string, string>;
  constructor(message: string, details?: Record<string, string>, code = "VALIDATION_ERROR") { super(message); this.name = "ValidationError"; this.code = code; this.details = details; }
}
async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) throw new ValidationError("请求体必须是 JSON 对象");
    return body as Record<string, unknown>;
  } catch (err) { if (err instanceof ValidationError) throw err; throw new ValidationError("请求体不是合法 JSON"); }
}
function requireFields(body: Record<string, unknown>, fields: string[]): void {
  const missing: Record<string, string> = {};
  for (const field of fields) {
    const value = body[field];
    if (value === undefined || value === null || String(value).trim() === "") missing[field] = "不能为空";
  }
  if (Object.keys(missing).length > 0) throw new ValidationError("缺少必填字段", missing);
}
function assertPassword(value: unknown): string {
  const text = String(value ?? "");
  if (text.length < 6 || text.length > 64) throw new ValidationError("密码长度需为 6~64 位", { password: "长度不合法" });
  return text;
}

/* ---------- 主逻辑 ---------- */
const EMAIL_DOMAIN = Deno.env.get("CAMPUS_EMAIL_DOMAIN") ?? "campus.local";

Deno.serve(async (req: Request) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get("origin");
  const rid = requestId(req);

  try {
    if (req.method !== "POST") return fail("VALIDATION_ERROR", "仅支持 POST", 405, origin, rid);

    const user = await currentUser(req);
    if (!user) return fail("UNAUTHORIZED", "请先登录", 401, origin, rid);

    const body = await readJson(req);
    requireFields(body, ["oldPassword", "newPassword"]);

    const oldPassword = assertPassword(body.oldPassword);
    const newPassword = assertPassword(body.newPassword);
    if (oldPassword === newPassword) return fail("VALIDATION_ERROR", "新密码不能与旧密码相同", 400, origin, rid);

    const ip = clientIp(req);
    const ua = req.headers.get("user-agent") ?? "";
    const admin = serviceClient();

    const { data: signIn, error: signErr } = await anonClient().auth.signInWithPassword({
      email: `${user.sid}@${EMAIL_DOMAIN}`, password: oldPassword,
    });
    if (signErr || !signIn.session) {
      await admin.from("audit_logs").insert({ action: "change_password_failed", detail: `旧密码错误 ip=${ip}`, operator_id: user.id, ip, user_agent: ua }).catch(() => undefined);
      return fail("INVALID_CREDENTIALS", "旧密码错误", 401, origin, rid);
    }
    await anonClient().auth.signOut(signIn.session.access_token).catch(() => undefined);

    const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, { password: newPassword });
    if (updateErr) {
      logError({ requestId: rid, fn: "auth-change-password", error: String(updateErr) });
      return fail("INTERNAL_ERROR", "修改密码失败，请稍后重试", 500, origin, rid);
    }

    await admin.from("sessions").update({ revoked: true, revoked_at: new Date().toISOString() }).eq("user_id", user.id).eq("revoked", false).catch(() => undefined);
    await admin.from("audit_logs").insert({ action: "change_password", detail: `修改密码成功 ip=${ip}`, operator_id: user.id, ip, user_agent: ua });
    logEvent({ requestId: rid, fn: "auth-change-password", userId: user.id, result: "ok" });

    return ok({ ok: true }, origin, rid);
  } catch (err) {
    if (err instanceof ValidationError) return fail(err.code, err.message, 400, origin, rid, err.details);
    logError({ requestId: rid, fn: "auth-change-password", error: String(err) });
    return fail("INTERNAL_ERROR", "修改密码失败，请稍后重试", 500, origin, rid);
  }
});