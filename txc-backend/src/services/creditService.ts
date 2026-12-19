// services/creditService.ts —— 信用分受信服务（等价 Credit.apply）
// 按 ruleCode 查 credit_rules 取 delta，夹逼到 [min_val,max_val]，幂等键保证只扣一次

import { query, withTx, TxClient } from "../db/pool.js";
import { ApiError } from "../utils/response.js";

export interface CreditApplyResult {
  userId: string;
  ruleCode: string;
  delta: number;
  beforeVal: number;
  afterVal: number;
  idempotentKey: string;
}

// 应用信用规则（幂等：同一 idempotentKey 只扣一次）
export async function applyCredit(
  userId: string,
  ruleCode: string,
  idempotentKey: string,
  refId?: string,
  reason = "",
  operator = "system",
): Promise<CreditApplyResult> {
  return withTx(async (client) => {
    await client.query("SET LOCAL row_security = off");

    // 1. 查规则
    const ruleResult = await client.query<{ delta: number; enabled: boolean }>(
      "SELECT delta, enabled FROM credit_rules WHERE code = $1",
      [ruleCode],
    );
    if (ruleResult.rows.length === 0) throw new ApiError("VALIDATION_ERROR", `信用规则 ${ruleCode} 不存在`, 400);
    const rule = ruleResult.rows[0];
    if (!rule.enabled) throw new ApiError("VALIDATION_ERROR", `信用规则 ${ruleCode} 已禁用`, 400);

    // 2. 幂等检查
    const existed = await client.query("SELECT id FROM credit_logs WHERE idempotent_key = $1", [idempotentKey]);
    if (existed.rows.length > 0) {
      // 已应用过，返回既有结果
      const log = await client.query<{ before_val: number; after_val: number }>(
        "SELECT before_val, after_val FROM credit_logs WHERE idempotent_key = $1",
        [idempotentKey],
      );
      return {
        userId,
        ruleCode,
        delta: rule.delta,
        beforeVal: log.rows[0].before_val,
        afterVal: log.rows[0].after_val,
        idempotentKey,
      };
    }

    // 3. 查当前信用分
    const profileResult = await client.query<{ credit: number }>("SELECT credit FROM profiles WHERE id = $1", [userId]);
    if (profileResult.rows.length === 0) throw new ApiError("INTERNAL_ERROR", "用户不存在", 500);
    const beforeVal = profileResult.rows[0].credit;

    // 4. 查 credit_config 夹逼
    const configResult = await client.query<{ min_val: number; max_val: number }>(
      "SELECT min_val, max_val FROM credit_config WHERE id = 1",
    );
    const minVal = configResult.rows[0]?.min_val ?? 0;
    const maxVal = configResult.rows[0]?.max_val ?? 100;
    const afterVal = Math.min(maxVal, Math.max(minVal, beforeVal + rule.delta));

    // 5. 更新信用分
    await client.query("UPDATE profiles SET credit = $2 WHERE id = $1", [userId, afterVal]);

    // 6. 写流水
    await client.query(
      `INSERT INTO credit_logs (user_id, delta, before_val, after_val, rule_code, ref_id, reason, operator, idempotent_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [userId, rule.delta, beforeVal, afterVal, ruleCode, refId ?? null, reason, operator, idempotentKey],
    );

    // 7. 写审计（审计日志只追加；operator 非 uuid（如 system）时不写 operator_id）
    const operatorId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operator)
      ? operator
      : null;
    await client.query(
      `INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id)
       VALUES ($1, $2, $3, 'user', $4)`,
      [
        rule.delta < 0 ? "信用扣分" : "信用加分",
        `用户 ${userId} ${ruleCode} ${rule.delta}（${beforeVal}→${afterVal}）${reason ? `：${reason}` : ""}｜操作者 ${operator}`,
        operatorId,
        userId,
      ],
    );

    return { userId, ruleCode, delta: rule.delta, beforeVal, afterVal, idempotentKey };
  });
}

// 查询用户信用分
export async function getCredit(userId: string): Promise<number> {
  const result = await query<{ credit: number }>("SELECT credit FROM profiles WHERE id = $1", [userId]);
  return result.rows[0]?.credit ?? 0;
}