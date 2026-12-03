// services/sessionService.ts —— 会话吊销（等价 revoke_session RPC）

import { query } from "../db/pool.js";

// 吊销用户所有有效会话 + 写审计
export async function revokeAllSessions(userId: string): Promise<number> {
  const result = await query(
    `UPDATE sessions SET revoked = true, last_used_at = now()
     WHERE user_id = $1 AND revoked = false`,
    [userId],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('session_revoke', '吊销会话 all', $1)",
    [userId],
  );
  return result.rowCount ?? 0;
}

// 吊销单个会话
export async function revokeSession(userId: string, sessionId: string): Promise<number> {
  const result = await query(
    `UPDATE sessions SET revoked = true, last_used_at = now()
     WHERE user_id = $1 AND id = $2`,
    [userId, sessionId],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('session_revoke', $2, $1)",
    [userId, `吊销会话 ${sessionId}`],
  );
  return result.rowCount ?? 0;
}

// 创建会话记录
export async function createSession(userId: string, ip: string, userAgent: string, expiresAt: Date): Promise<void> {
  await query(
    `INSERT INTO sessions (user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4)`,
    [userId, expiresAt, ip, userAgent],
  );
}