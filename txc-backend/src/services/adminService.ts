// services/adminService.ts —— 后台管理服务
// stats 看板统计 / 内容审计 / 用户禁言 / 信用调整 / 订单 / 举报 / 审计日志

import { query } from "../db/pool.js";
import { applyCredit } from "./creditService.js";
import { notifyUser } from "./notifyService.js";
import { ApiError } from "../utils/response.js";

// 看板统计
export async function getStats(): Promise<Record<string, unknown>> {
  const [users, posts, commissions, goods, reports, revenue] = await Promise.all([
    query("SELECT count(*)::int as count FROM profiles WHERE role = 'user'"),
    query("SELECT count(*)::int as count FROM posts WHERE status = 'active'"),
    query("SELECT count(*)::int as count FROM commissions"),
    query("SELECT count(*)::int as count FROM goods WHERE status = '在售'"),
    query("SELECT count(*)::int as count FROM reports WHERE status = '待处理'"),
    query("SELECT coalesce(sum(amount),0)::numeric as total FROM transactions WHERE type IN ('委托结算','闲置收入')"),
  ]);
  return {
    users: users.rows[0].count,
    posts: posts.rows[0].count,
    commissions: commissions.rows[0].count,
    goods: goods.rows[0].count,
    reports: reports.rows[0].count,
    revenue: revenue.rows[0].total,
  };
}

// 内容审计列表（含匿名追溯）
export async function getContentList(page = 1, pageSize = 20): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const data = await query(
    `SELECT p.id, p.title, p.author_id, p.anonymous, p.status, p.created_at,
            pr.name as author_name, pr.sid as author_sid
     FROM posts p LEFT JOIN profiles pr ON pr.id = p.author_id
     ORDER BY p.created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize, offset],
  );
  const total = await query("SELECT count(*)::int as total FROM posts");
  return { data: data.rows as Record<string, unknown>[], total: total.rows[0].total };
}

// 用户列表
export async function getUsers(page = 1, pageSize = 20): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const data = await query(
    `SELECT id, name, sid, class_name, phone, college_id, verified, role, banned, credit, created_at
     FROM profiles ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize, offset],
  );
  const total = await query("SELECT count(*)::int as total FROM profiles");
  return { data: data.rows as Record<string, unknown>[], total: total.rows[0].total };
}

// 禁言/解禁用户
export async function setUserBanned(userId: string, banned: boolean, reason = "", operatorId: string): Promise<void> {
  await query(
    "UPDATE profiles SET banned = $2, banned_reason = $3 WHERE id = $1",
    [userId, banned, reason],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('ban_user', $2, $3, 'user', $4)",
    [userId, banned ? `禁言：${reason}` : "解禁", operatorId, userId],
  );
  await notifyUser(userId, "系统", banned ? `你的账号已被禁言${reason ? "：" + reason : ""}` : "你的账号已解除禁言", null, null);
}

// 管理员调整信用分
export async function adjustCredit(userId: string, delta: number, reason: string, operatorId: string): Promise<void> {
  const idempotentKey = `MANUAL_${operatorId}_${userId}_${Date.now()}`;
  // 直接调整（不走规则表，用 MANUAL_SET）
  await query(
    "UPDATE profiles SET credit = greatest(0, least(100, credit + $2)) WHERE id = $1",
    [userId, delta],
  );
  await query(
    `INSERT INTO credit_logs (user_id, delta, before_val, after_val, rule_code, reason, operator, idempotent_key)
     VALUES ($1, $2, $3, $4, 'MANUAL_SET', $5, $6, $7)`,
    [userId, delta, 0, 0, reason, operatorId, idempotentKey],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_adjust', $2, $3, 'user', $4)",
    [userId, `信用调整 ${delta}：${reason}`, operatorId, userId],
  );
  await notifyUser(userId, "系统", `信用分调整 ${delta > 0 ? "+" : ""}${delta}${reason ? "：" + reason : ""}`, null, null);
}

// 订单列表
export async function getOrders(page = 1, pageSize = 20): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const data = await query(
    `SELECT id, order_no, publisher_id, title, price, status, created_at FROM commissions
     ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize, offset],
  );
  const total = await query("SELECT count(*)::int as total FROM commissions");
  return { data: data.rows as Record<string, unknown>[], total: total.rows[0].total };
}

// 举报列表
export async function getReports(page = 1, pageSize = 20): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const data = await query(
    `SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.status, r.created_at,
            pr.name as reporter_name
     FROM reports r LEFT JOIN profiles pr ON pr.id = r.reporter_id
     ORDER BY r.created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize, offset],
  );
  const total = await query("SELECT count(*)::int as total FROM reports");
  return { data: data.rows as Record<string, unknown>[], total: total.rows[0].total };
}

// 处理举报
export async function handleReport(reportId: string, status: "待处理" | "已处理", result: string, operatorId: string): Promise<void> {
  const updated = await query<{ reporter_id: string | null; target_type: string | null; target_id: string | null }>(
    `UPDATE reports SET status = $2, result = $3, handled_by = $4, handled_at = now()
     WHERE id = $1 RETURNING reporter_id, target_type, target_id`,
    [reportId, status, result, operatorId],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('handle_report', $2, $3, 'report', $4)",
    [reportId, `处理举报：${result}`, operatorId, reportId],
  );
  const reporter = updated.rows[0]?.reporter_id;
  if (reporter && status === "已处理") {
    await notifyUser(reporter, "系统", `你的举报已处理：${result || "已处理"}`, null, null);
  }
}

// 审计日志查询
export async function getAuditLogs(page = 1, pageSize = 20): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const data = await query(
    "SELECT id, action, detail, operator_id, target_type, target_id, ip, created_at FROM audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2",
    [pageSize, offset],
  );
  const total = await query("SELECT count(*)::int as total FROM audit_logs");
  return { data: data.rows as Record<string, unknown>[], total: total.rows[0].total };
}
// 实名认证列表（支持按状态筛选 + 关键词搜索）
export async function getRealNameList(
  page = 1,
  pageSize = 20,
  status?: string,
  kw?: string,
): Promise<{ data: Record<string, unknown>[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const where: string[] = [];
  const params: unknown[] = [];
  if (status && ["未提交", "待审核", "已通过", "已驳回"].includes(status)) {
    params.push(status);
    where.push(`real_name_status = $${params.length}`);
  }
  if (kw) {
    params.push(`%${kw}%`);
    where.push(`(name ILIKE $${params.length} OR sid ILIKE $${params.length})`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const data = await query(
    `SELECT id, name, sid, class_name, phone, id_card_type, id_card_no,
            real_name_status, real_name_submit_at, real_name_audit_at, real_name_reject_reason
     FROM profiles ${whereClause}
     ORDER BY real_name_submit_at DESC NULLS LAST, created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset],
  );
  const totalResult = await query(`SELECT count(*)::int as total FROM profiles ${whereClause}`, params);
  return { data: data.rows as Record<string, unknown>[], total: totalResult.rows[0].total };
}

// 实名认证详情
export async function getRealNameDetail(userId: string): Promise<Record<string, unknown> | null> {
  const result = await query(
    `SELECT id, name, sid, class_name, phone, id_card_type, id_card_no,
            real_name_status, real_name_submit_at, real_name_audit_at, real_name_reject_reason
     FROM profiles WHERE id = $1`,
    [userId],
  );
  return (result.rows[0] as Record<string, unknown>) ?? null;
}

// 通过实名认证
export async function approveRealName(userId: string, operatorId: string): Promise<void> {
  const result = await query(
    `UPDATE profiles
     SET real_name_status = '已通过', verified = true,
         real_name_audit_at = now(), real_name_auditor = $2,
         real_name_reject_reason = ''
     WHERE id = $1 AND real_name_status = '待审核'`,
    [userId, operatorId],
  );
  if (result.rowCount === 0) {
    throw new ApiError("VALIDATION_ERROR", "该用户不在待审核状态，无法通过", 400);
  }
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('realname_approve', $1, $2, 'user', $3)",
    [`通过实名认证`, operatorId, userId],
  );
  await notifyUser(userId, "系统", "实名认证已通过", "user", userId);
}

// 驳回实名认证
export async function rejectRealName(userId: string, reason: string, operatorId: string): Promise<void> {
  if (!reason || !reason.trim()) {
    throw new ApiError("VALIDATION_ERROR", "请填写驳回原因", 400);
  }
  const result = await query(
    `UPDATE profiles
     SET real_name_status = '已驳回', verified = false,
         real_name_audit_at = now(), real_name_auditor = $2,
         real_name_reject_reason = $3
     WHERE id = $1 AND real_name_status = '待审核'`,
    [userId, operatorId, reason.trim()],
  );
  if (result.rowCount === 0) {
    throw new ApiError("VALIDATION_ERROR", "该用户不在待审核状态，无法驳回", 400);
  }
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('realname_reject', $1, $2, 'user', $3)",
    [`驳回实名认证：${reason.trim()}`, operatorId, userId],
  );
  await notifyUser(userId, "系统", `实名认证被驳回：${reason.trim()}`, "user", userId);
}