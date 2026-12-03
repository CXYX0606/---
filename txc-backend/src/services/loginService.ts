// services/loginService.ts —— 登录失败计数与锁定（等价 login_failure/login_success RPC）

import { query } from "../db/pool.js";
import { loadConfig } from "../config/loader.js";

export interface FailureResult {
  failedCount: number;
  lockedUntil: Date | null;
}

// 登录失败：计数 + 达阈值锁定
export async function loginFailure(userKey: string, ip: string): Promise<FailureResult> {
  const config = loadConfig();
  const result = await query<{ failed_count: number }>(
    `INSERT INTO login_attempts (user_key, ip, failed_count)
     VALUES ($1, coalesce($2, ''), 1)
     ON CONFLICT (user_key, ip)
     DO UPDATE SET failed_count = login_attempts.failed_count + 1, updated_at = now()
     RETURNING failed_count`,
    [userKey, ip],
  );
  const failedCount = result.rows[0].failed_count;

  let lockedUntil: Date | null = null;
  if (failedCount >= config.loginMaxFailures) {
    lockedUntil = new Date(Date.now() + config.loginLockMinutes * 60 * 1000);
    await query(
      `UPDATE login_attempts SET locked_until = $3 WHERE user_key = $1 AND ip = coalesce($2, '')`,
      [userKey, ip, lockedUntil],
    );
  }

  return { failedCount, lockedUntil };
}

// 登录成功：清零计数
export async function loginSuccess(userKey: string, ip: string): Promise<void> {
  await query(
    `UPDATE login_attempts SET failed_count = 0, locked_until = null, updated_at = now()
     WHERE user_key = $1 AND ip = coalesce($2, '')`,
    [userKey, ip],
  );
}

// 查询锁定状态
export async function getLockStatus(userKey: string, ip: string): Promise<{ lockedUntil: Date | null; failedCount: number }> {
  const result = await query<{ locked_until: Date | null; failed_count: number }>(
    "SELECT locked_until, failed_count FROM login_attempts WHERE user_key = $1 AND ip = coalesce($2, '')",
    [userKey, ip],
  );
  if (result.rows.length === 0) return { lockedUntil: null, failedCount: 0 };
  return { lockedUntil: result.rows[0].locked_until, failedCount: result.rows[0].failed_count };
}