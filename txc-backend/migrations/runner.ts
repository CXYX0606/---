// migrations/runner.ts —— 迁移脚本运行器
// 按序执行 016→001→002→...→015→017→018，每脚本检查 migration_runs 幂等跳过，失败中止

import { readFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { getPool, query, withTx } from "../src/db/pool.js";
import { loadConfig } from "../src/config/loader.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = __dirname;

// 迁移执行顺序（016 先建 auth_users，再 001~015）
const ORDER = [
  "016_auth_users.sql",
  "001_extensions_enums.sql",
  "002_core_tables.sql",
  "003_business_tables.sql",
  "004_constraints_indexes.sql",
  "005_rls_policies.sql",
  "006_views.sql",
  "007_wallet_functions.sql",
  "008_register_function.sql",
  "009_login_attempts.sql",
  "010_session_functions.sql",
  "011_real_name_credit.sql",
  "012_credit_rules_extend.sql",
  "013_colleges_sync.sql",
  "014_grant_service_role.sql",
  "015_rls_write_policies.sql",
  "017_campus_area_schedule.sql",
  "018_schedule_pdf_weeks.sql",
  "019_goods_trade_loop.sql",
];

interface RunResult {
  file: string;
  status: "completed" | "skipped" | "failed";
  durationMs: number;
  error?: string;
}

// 用 service_role 专用连接执行（绕过 RLS）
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

// 检查是否已执行（用专用表 tracking，避免依赖 migration_runs 的 user_id）
async function isCompleted(file: string): Promise<boolean> {
  try {
    const result = await query<{ count: string }>(
      "SELECT count(*)::text as count FROM migration_tracking WHERE file = $1 AND status = 'completed'",
      [file],
    );
    return result.rows.length > 0 && result.rows[0].count === "1";
  } catch {
    // migration_tracking 表可能还未创建，首次执行时建立
    await query(`
      CREATE TABLE IF NOT EXISTS migration_tracking (
        file text primary key,
        status text not null default 'pending',
        executed_at timestamptz default now(),
        duration_ms int
      )
    `);
    return false;
  }
}

async function markCompleted(file: string, durationMs: number): Promise<void> {
  await query(
    `INSERT INTO migration_tracking (file, status, duration_ms)
     VALUES ($1, 'completed', $2)
     ON CONFLICT (file) DO UPDATE SET status = 'completed', executed_at = now(), duration_ms = $2`,
    [file, durationMs],
  );
}

async function markFailed(file: string, error: string): Promise<void> {
  await query(
    `INSERT INTO migration_tracking (file, status)
     VALUES ($1, 'failed')
     ON CONFLICT (file) DO UPDATE SET status = 'failed', executed_at = now()`,
    [file],
  );
  console.error(`[migrate] ${file} 失败: ${error}`);
}

async function main(): Promise<void> {
  loadConfig();
  console.log(`[migrate] 开始执行迁移，共 ${ORDER.length} 个脚本`);

  const results: RunResult[] = [];

  for (const file of ORDER) {
    const filePath = join(MIGRATIONS_DIR, file);
    const start = Date.now();

    try {
      const completed = await isCompleted(file);
      if (completed) {
        results.push({ file, status: "skipped", durationMs: 0 });
        console.log(`[migrate] ${file} 已完成，跳过`);
        continue;
      }

      console.log(`[migrate] 执行 ${file} ...`);
      await executeSqlFile(filePath);
      const durationMs = Date.now() - start;
      await markCompleted(file, durationMs);
      results.push({ file, status: "completed", durationMs });
      console.log(`[migrate] ${file} 完成 (${durationMs}ms)`);
    } catch (err) {
      const durationMs = Date.now() - start;
      const errorMsg = err instanceof Error ? err.message : String(err);
      await markFailed(file, errorMsg);
      results.push({ file, status: "failed", durationMs, error: errorMsg });
      console.error(`[migrate] ${file} 失败，中止后续脚本`);
      break;
    }
  }

  // 输出报告
  console.log("\n=== 迁移报告 ===");
  const completed = results.filter((r) => r.status === "completed").length;
  const skipped = results.filter((r) => r.status === "skipped").length;
  const failed = results.filter((r) => r.status === "failed").length;
  console.log(`完成: ${completed}  跳过: ${skipped}  失败: ${failed}  总计: ${results.length}`);
  results.forEach((r) => {
    const mark = r.status === "completed" ? "✓" : r.status === "skipped" ? "·" : "✗";
    console.log(`  ${mark} ${r.file} ${r.status} (${r.durationMs}ms)${r.error ? " " + r.error : ""}`);
  });

  if (failed > 0) process.exit(1);
  process.exit(0);
}

main().catch((err) => {
  console.error("[migrate] 运行器异常", err);
  process.exit(1);
});