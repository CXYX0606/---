// seeds/admin.ts —— 管理员账号创建脚本
// 学号 admin 放行，role=admin，verified=true，密码从 ADMIN_INIT_PASSWORD 读取（不弱口令预填）

import { randomUUID } from "crypto";
import { query, withTx, TxClient } from "../src/db/pool.js";
import { hashPassword } from "../src/utils/bcrypt.js";
import { loadConfig } from "../src/config/loader.js";

async function createAdmin(): Promise<void> {
  const config = loadConfig();
  const sid = "admin";
  const email = `${sid}@${config.campusEmailDomain}`;
  const password = config.adminInitPassword;

  // 检查是否已存在
  const existed = await query("SELECT id FROM profiles WHERE sid = 'admin'");
  if (existed.rows.length > 0) {
    console.log("[seed] admin 账号已存在，跳过");
    return;
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(password);

  await withTx(async (client: TxClient) => {
    await client.query("SET LOCAL row_security = off");

    // auth_users
    await client.query(
      "INSERT INTO auth_users (id, email, password_hash, email_confirm, app_metadata, user_metadata) VALUES ($1, $2, $3, true, $4, $5)",
      [userId, email, passwordHash, JSON.stringify({ role: "admin" }), JSON.stringify({ sid, name: "管理员" })],
    );

    // profiles（admin 放行学号校验，role=admin，verified=true）
    await client.query(
      `INSERT INTO profiles (id, name, sid, verified, role, credit, bio)
       VALUES ($1, '管理员', 'admin', true, 'admin', 100, '系统管理员')`,
      [userId],
    );

    // wallets
    await client.query(
      "INSERT INTO wallets (user_id, balance, frozen, version) VALUES ($1, 0, 0, 0)",
      [userId],
    );

    // audit_logs
    await client.query(
      "INSERT INTO audit_logs (action, detail, operator_id) VALUES ('register', '创建管理员账号', $1)",
      [userId],
    );
  });

  console.log("[seed] admin 账号创建成功");
}

createAdmin().catch((err) => {
  console.error("[seed] admin 账号创建失败", err);
  process.exit(1);
});