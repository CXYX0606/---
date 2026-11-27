// _shared/auth.ts —— Supabase 客户端与 JWT 校验

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface AuthUser {
  id: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export interface CurrentUser {
  id: string;
  role: "user" | "admin";
  verified: boolean;
  banned: boolean;
  name: string;
  sid: string;
}

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) throw new Error("MISSING_SUPABASE_ENV");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function anonClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!url || !key) throw new Error("MISSING_SUPABASE_ENV");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function bearerToken(req: Request): string | null {
  if (new URL(req.url).searchParams.has("token")) return null;
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  const admin = serviceClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user as AuthUser;
}

export async function currentUser(req: Request): Promise<CurrentUser | null> {
  const token = bearerToken(req);
  if (!token) return null;

  const authUser = await verifyToken(token);
  if (!authUser) return null;

  const admin = serviceClient();
  const { data: profile, error } = await admin
    .from("profiles")
    .select("id,name,sid,role,verified,banned")
    .eq("id", authUser.id)
    .maybeSingle();

  if (error || !profile) return null;

  const jwtRole = (authUser.app_metadata?.role as string | undefined) ?? profile.role;
  return {
    id: profile.id,
    name: profile.name,
    sid: profile.sid,
    role: jwtRole === "admin" ? "admin" : "user",
    verified: !!profile.verified,
    banned: !!profile.banned,
  };
}

export async function requireUser(req: Request): Promise<CurrentUser | null> {
  return currentUser(req);
}

export async function requireAdmin(req: Request): Promise<CurrentUser | null> {
  const user = await currentUser(req);
  if (!user || user.role !== "admin") return null;
  return user;
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "";
}