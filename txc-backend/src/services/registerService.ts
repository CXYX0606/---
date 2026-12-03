// services/registerService.ts —— 注册服务（等价 register_profile_and_wallet RPC）
// 事务内原子建 auth_users + profiles + wallets + audit_logs，失败回滚

import { randomUUID } from "crypto";
import { withTx, TxClient } from "../db/pool.js";
import { hashPassword } from "../utils/bcrypt.js";
import { loadConfig } from "../config/loader.js";
import { ApiError } from "../utils/response.js";

export interface RegisterInput {
  sid: string;
  name: string;
  password: string;
  className: string;
  phone: string;
  college?: string;
}

export interface RegisterResult {
  userId: string;
  profile: Record<string, unknown>;
}

function sidToEmail(sid: string): string {
  const config = loadConfig();
  return `${sid}@${config.campusEmailDomain}`;
}

// 事务内原子创建 auth_users + profiles + wallets + audit_logs
export async function registerUser(input: RegisterInput): Promise<RegisterResult> {
  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const email = sidToEmail(input.sid);
  const config = loadConfig();

  return withTx(async (client: TxClient) => {
    await client.query("SET LOCAL row_security = off");

    // 1. 查重学号
    const existed = await client.query("SELECT id FROM profiles WHERE sid = $1", [input.sid]);
    if (existed.rows.length > 0) {
      throw new ApiError("DUPLICATE", "该学号已注册", 409);
    }

    // 2. 手机号≤3 账号
    const phoneCount = await client.query("SELECT count(*)::int as count FROM profiles WHERE phone = $1", [input.phone]);
    if (phoneCount.rows[0].count >= 3) {
      throw new ApiError("PHONE_LIMIT_EXCEEDED", "同一手机号最多绑定 3 个账号", 409);
    }

    // 3. 创建 auth_users
    try {
      await client.query(
        "INSERT INTO auth_users (id, email, password_hash, email_confirm, app_metadata, user_metadata) VALUES ($1, $2, $3, true, $4, $5)",
        [userId, email, passwordHash, JSON.stringify({ role: "user" }), JSON.stringify({ sid: input.sid, name: input.name })],
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/duplicate|unique/i.test(msg)) throw new ApiError("DUPLICATE", "该学号已注册", 409);
      throw err;
    }

    // 4. 创建 profiles + wallets + audit_logs（等价 register_profile_and_wallet）
    const seedBalance = config.seedBalance;
    const profile = await client.query(
      `INSERT INTO profiles (id, name, sid, class_name, phone, college_id, verified, role, credit)
       VALUES ($1, $2, $3, $4, $5, $6, false, 'user', 80) RETURNING *`,
      [userId, input.name, input.sid, input.className, input.phone, input.college || null],
    );

    await client.query(
      "INSERT INTO wallets (user_id, balance, frozen, version) VALUES ($1, $2, 0, 0)",
      [userId, seedBalance],
    );

    await client.query(
      "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('register', $1, $2)",
      [`新用户 ${input.sid}`, userId],
    );

    return {
      userId,
      profile: profile.rows[0],
    };
  });
}