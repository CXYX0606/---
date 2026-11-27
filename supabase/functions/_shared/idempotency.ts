// _shared/idempotency.ts —— 幂等键读写（24 小时）

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface IdempotencyHit {
  hit: true;
  response: unknown;
}

export interface IdempotencyMiss {
  hit: false;
  key: string;
}

export function idempotencyKey(req: Request, body?: Record<string, unknown>): string | null {
  const header = req.headers.get("idempotency-key") ?? req.headers.get("x-idempotency-key");
  if (header && header.trim()) return header.trim().slice(0, 120);
  const fromBody = body?.idempotencyKey;
  if (typeof fromBody === "string" && fromBody.trim()) return fromBody.trim().slice(0, 120);
  return null;
}

export async function checkIdempotency(
  admin: SupabaseClient,
  key: string,
  userId: string,
): Promise<IdempotencyHit | IdempotencyMiss> {
  const { data, error } = await admin
    .from("idempotency_keys")
    .select("response, expires_at")
    .eq("key", key)
    .maybeSingle();

  if (error) {
    if (error.code === "PGRST116") return { hit: false, key };
    throw error;
  }
  if (!data) return { hit: false, key };

  const expiredAt = data.expires_at ? Date.parse(data.expires_at as string) : 0;
  if (expiredAt && expiredAt < Date.now()) {
    await admin.from("idempotency_keys").delete().eq("key", key);
    return { hit: false, key };
  }
  if (!data.response) return { hit: false, key };
  return { hit: true, response: data.response };
}

export async function saveIdempotency(
  admin: SupabaseClient,
  key: string,
  userId: string,
  response: unknown,
): Promise<void> {
  await admin.from("idempotency_keys").upsert({
    key,
    user_id: userId,
    response,
    expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
  }, { onConflict: "key" });
}