// seeds/run.ts —— 种子数据一键执行脚本

import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { getPool, query } from "../src/db/pool.js";
import { loadConfig } from "../src/config/loader.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const SEEDS = [
  "colleges.sql",
  "creditRules.sql",
  "creditConfig.sql",
  "featureFlags.sql",
];

async function executeSqlFile(filePath: string): Promise<void> {
  const sql = readFileSync(filePath, "utf-8");
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("SET LOCAL row_security = off");
    await client.query(sql);
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  loadConfig();
  console.log("[seed] 开始执行种子初始化");

  for (const file of SEEDS) {
    const filePath = join(__dirname, file);
    console.log(`[seed] 执行 ${file} ...`);
    await executeSqlFile(filePath);
    console.log(`[seed] ${file} 完成`);
  }

  // 管理员账号（需单独处理密码哈希）
  const { default: createAdmin } = await import("./admin.js");
  await createAdmin();

  // 验证
  const colleges = await query("SELECT count(*)::int as count FROM colleges");
  const rules = await query("SELECT count(*)::int as count FROM credit_rules");
  const flags = await query("SELECT count(*)::int as count FROM feature_flags");
  console.log(`[seed] 验证: 学院=${colleges.rows[0].count} 信用规则=${rules.rows[0].count} 功能开关=${flags.rows[0].count}`);

  console.log("[seed] 种子初始化完成");
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed] 种子初始化失败", err);
  process.exit(1);
});