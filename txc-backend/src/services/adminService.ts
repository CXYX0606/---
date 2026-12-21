// services/adminService.ts —— 后台管理服务
// stats 看板统计 / 内容审计 / 用户禁言 / 信用调整 / 订单 / 举报 / 审计日志 / 信用规则

import { query } from "../db/pool.js";
import { applyCredit } from "./creditService.js";
import { notifyUser } from "./notifyService.js";
import { ApiError } from "../utils/response.js";

type Row = Record<string, unknown>;

interface ListResult {
  data: Row[];
  total: number;
}

function kwLike(kw?: string): string | null {
  const text = (kw ?? "").trim();
  return text ? `%${text}%` : null;
}

function offsetOf(page: number, pageSize: number): number {
  return (page - 1) * pageSize;
}

function toCountMap(rows: Row[]): Record<string, number> {
  return rows.reduce<Record<string, number>>((acc, row) => {
    acc[String(row.status)] = Number(row.count) || 0;
    return acc;
  }, {});
}

// 看板统计
export async function getStats(): Promise<Record<string, unknown>> {
  const [users, posts, commissions, goods, reports, revenue, txCount, reviewCount, commStatus, goodsStatus, tags, recentTx] =
    await Promise.all([
      query("SELECT count(*)::int as count FROM profiles WHERE role = 'user'"),
      query("SELECT count(*)::int as count FROM posts WHERE status = 'active'"),
      query("SELECT count(*)::int as count FROM commissions"),
      query("SELECT count(*)::int as count FROM goods WHERE status = '在售'"),
      query("SELECT count(*)::int as count FROM reports WHERE status = '待处理'"),
      query("SELECT coalesce(sum(amount),0)::numeric as total FROM transactions WHERE type IN ('委托结算','闲置收入')"),
      query("SELECT count(*)::int as count FROM transactions"),
      query("SELECT count(*)::int as count FROM reviews"),
      query("SELECT status, count(*)::int as count FROM commissions GROUP BY status"),
      query("SELECT status, count(*)::int as count FROM goods GROUP BY status"),
      query(
        `SELECT tag, count(*)::int as count FROM posts, unnest(tags) as tag
         WHERE status = 'active' GROUP BY tag ORDER BY count DESC LIMIT 8`,
      ),
      query(
        `SELECT t.id, t.type, t.from_user, t.to_user, t.amount, t.order_no, t.description, t.created_at,
                pf.name as from_name, pt.name as to_name
         FROM transactions t
         LEFT JOIN profiles pf ON pf.id = t.from_user
         LEFT JOIN profiles pt ON pt.id = t.to_user
         ORDER BY t.created_at DESC LIMIT 10`,
      ),
    ]);
  return {
    users: users.rows[0].count,
    posts: posts.rows[0].count,
    commissions: commissions.rows[0].count,
    goods: goods.rows[0].count,
    reports: reports.rows[0].count,
    revenue: revenue.rows[0].total,
    txAmount: revenue.rows[0].total,
    txCount: txCount.rows[0].count,
    reviewCount: reviewCount.rows[0].count,
    commByStatus: toCountMap(commStatus.rows as Row[]),
    goodsByStatus: toCountMap(goodsStatus.rows as Row[]),
    hotTags: (tags.rows as Row[]).map((row) => [row.tag, Number(row.count)]),
    recentTransactions: recentTx.rows as Row[],
  };
}

// 帖子列表（含匿名追溯：真实作者姓名/学号/班级/手机）
export async function getContentList(
  page = 1,
  pageSize = 20,
  kw?: string,
  status?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(
      `(pr.name ILIKE $${params.length} OR pr.sid ILIKE $${params.length}
        OR pr.class_name ILIKE $${params.length} OR pr.phone ILIKE $${params.length}
        OR p.title ILIKE $${params.length})`,
    );
  }
  if (status && ["active", "hidden", "deleted"].includes(status)) {
    params.push(status);
    where.push(`p.status = $${params.length}`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const data = await query(
    `SELECT p.id, p.title, p.content, p.author_id, p.anonymous, p.tags, p.images, p.is_notice,
            p.like_count, p.comment_count, p.report_count, p.status, p.college_id, p.created_at,
            pr.name as author_name, pr.sid as author_sid, pr.class_name, pr.phone
     FROM posts p LEFT JOIN profiles pr ON pr.id = p.author_id
     ${whereClause}
     ORDER BY p.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(
    `SELECT count(*)::int as total FROM posts p LEFT JOIN profiles pr ON pr.id = p.author_id ${whereClause}`,
    params,
  );
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 评论列表（含真实作者与所属帖子标题）
export async function getCommentList(page = 1, pageSize = 20, kw?: string): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(
      `(pr.name ILIKE $${params.length} OR pr.sid ILIKE $${params.length}
        OR pr.class_name ILIKE $${params.length} OR pr.phone ILIKE $${params.length}
        OR c.content ILIKE $${params.length})`,
    );
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const data = await query(
    `SELECT c.id, c.post_id, c.author_id, c.content, c.status, c.created_at,
            pr.name as author_name, pr.sid as author_sid, pr.class_name, pr.phone,
            p.title as post_title, p.status as post_status
     FROM comments c
     LEFT JOIN profiles pr ON pr.id = c.author_id
     LEFT JOIN posts p ON p.id = c.post_id
     ${whereClause}
     ORDER BY c.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(
    `SELECT count(*)::int as total FROM comments c LEFT JOIN profiles pr ON pr.id = c.author_id ${whereClause}`,
    params,
  );
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 用户列表（按姓名/学号/班级/手机搜索 + 状态筛选）
export async function getUsers(
  page = 1,
  pageSize = 20,
  kw?: string,
  status?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = ["p.role <> 'admin'"];
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(
      `(p.name ILIKE $${params.length} OR p.sid ILIKE $${params.length}
        OR p.class_name ILIKE $${params.length} OR p.phone ILIKE $${params.length})`,
    );
  }
  if (status === "banned") where.push("p.banned = true");
  else if (status === "normal") where.push("p.banned = false");
  else if (status === "verified") where.push("p.verified = true");
  else if (status === "unverified") where.push("p.verified = false");
  const whereClause = "WHERE " + where.join(" AND ");
  const data = await query(
    `SELECT p.id, p.name, p.sid, p.class_name, p.phone, p.college_id, p.verified, p.role,
            p.banned, p.banned_reason, p.credit, p.real_name_status, p.created_at
     FROM profiles p ${whereClause}
     ORDER BY p.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(`SELECT count(*)::int as total FROM profiles p ${whereClause}`, params);
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 禁言/解禁用户
export async function setUserBanned(userId: string, banned: boolean, reason = "", operatorId: string): Promise<void> {
  const result = await query(
    "UPDATE profiles SET banned = $2, banned_reason = $3 WHERE id = $1 AND role <> 'admin'",
    [userId, banned, reason],
  );
  if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "用户不存在或不可操作", 404);
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('ban_user', $1, $2, 'user', $3)",
    [banned ? `禁言：${reason}` : "解禁", operatorId, userId],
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
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_adjust', $1, $2, 'user', $3)",
    [`信用调整 ${delta}：${reason}`, operatorId, userId],
  );
  await notifyUser(userId, "系统", `信用分调整 ${delta > 0 ? "+" : ""}${delta}${reason ? "：" + reason : ""}`, null, null);
}

// 订单列表：type=commission 委托 / goods 闲置
export async function getOrders(
  page = 1,
  pageSize = 20,
  type = "commission",
  status?: string,
  kw?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  const like = kwLike(kw);
  const isGoods = type === "goods";

  if (like) {
    params.push(like);
    where.push(
      isGoods
        ? `(g.title ILIKE $${params.length} OR g.order_no ILIKE $${params.length} OR ps.name ILIKE $${params.length} OR ps.sid ILIKE $${params.length})`
        : `(c.title ILIKE $${params.length} OR c.order_no ILIKE $${params.length} OR pp.name ILIKE $${params.length} OR pp.sid ILIKE $${params.length})`,
    );
  }
  if (status) {
    params.push(status);
    where.push(isGoods ? `g.status = $${params.length}` : `c.status = $${params.length}`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";

  if (isGoods) {
    const data = await query(
      `SELECT g.id, g.order_no, g.seller_id, g.title, g.description, g.category, g.quality,
              g.price, g.origin, g.location, g.location_area, g.location_detail, g.contact, g.status, g.buyer_id, g.sold_at, g.created_at,
              ps.name as seller_name, ps.sid as seller_sid, pb.name as buyer_name, pb.sid as buyer_sid
       FROM goods g
       LEFT JOIN profiles ps ON ps.id = g.seller_id
       LEFT JOIN profiles pb ON pb.id = g.buyer_id
       ${whereClause}
       ORDER BY g.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offsetOf(page, pageSize)],
    );
    const total = await query(
      `SELECT count(*)::int as total FROM goods g LEFT JOIN profiles ps ON ps.id = g.seller_id ${whereClause}`,
      params,
    );
    return { data: data.rows as Row[], total: total.rows[0].total };
  }

  const data = await query(
    `SELECT c.id, c.order_no, c.publisher_id, c.title, c.description, c.category, c.price,
            c.status, c.accepted_by, c.deadline, c.images, c.created_at,
            pp.name as publisher_name, pp.sid as publisher_sid,
            pa.name as accepted_name, pa.sid as accepted_sid
     FROM commissions c
     LEFT JOIN profiles pp ON pp.id = c.publisher_id
     LEFT JOIN profiles pa ON pa.id = c.accepted_by
     ${whereClause}
     ORDER BY c.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(
    `SELECT count(*)::int as total FROM commissions c LEFT JOIN profiles pp ON pp.id = c.publisher_id ${whereClause}`,
    params,
  );
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 举报列表（含目标标题与被举报人）
export async function getReports(
  page = 1,
  pageSize = 20,
  status?: string,
  type?: string,
  kw?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  const like = kwLike(kw);
  if (status === "待处理" || status === "已处理") {
    params.push(status);
    where.push(`r.status = $${params.length}`);
  }
  if (type && ["post", "comment", "commission", "goods", "user"].includes(type)) {
    params.push(type);
    where.push(`r.target_type = $${params.length}`);
  }
  if (like) {
    params.push(like);
    where.push(
      `(pr.name ILIKE $${params.length} OR pr.sid ILIKE $${params.length}
        OR r.reason ILIKE $${params.length}
        OR COALESCE(p.title, g.title, c.title, cm.content) ILIKE $${params.length})`,
    );
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const from = `FROM reports r
    LEFT JOIN profiles pr ON pr.id = r.reporter_id
    LEFT JOIN posts p ON r.target_type = 'post' AND p.id = r.target_id
    LEFT JOIN comments cm ON r.target_type = 'comment' AND cm.id = r.target_id
    LEFT JOIN goods g ON r.target_type = 'goods' AND g.id = r.target_id
    LEFT JOIN commissions c ON r.target_type = 'commission' AND c.id = r.target_id
    LEFT JOIN profiles owner ON owner.id = COALESCE(p.author_id, cm.author_id, g.seller_id, c.publisher_id)`;
  const data = await query(
    `SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.status, r.result,
            r.verify_status, r.penalized, r.handled_at, r.created_at,
            pr.name as reporter_name, pr.sid as reporter_sid,
            COALESCE(p.title, g.title, c.title, cm.content) as target_title,
            owner.id as owner_id, owner.name as owner_name
     ${from} ${whereClause}
     ORDER BY r.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(`SELECT count(*)::int as total ${from} ${whereClause}`, params);
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 处理举报：penalize=true 时核实通过，扣被举报人信用分并下架/删帖，同时通知举报人
export async function handleReport(
  reportId: string,
  status: "待处理" | "已处理",
  result: string,
  operatorId: string,
  penalize = false,
): Promise<Record<string, unknown>> {
  const verifyStatus = status === "已处理" ? (penalize ? "核实通过" : "驳回") : "待审核";
  const updated = await query<{
    reporter_id: string | null;
    target_type: string | null;
    target_id: string | null;
  }>(
    `UPDATE reports
     SET status = $2::report_status, result = $3, handled_by = $4, handled_at = now(),
         verify_status = $5::text, verify_reason = $3::text,
         penalized = CASE WHEN $2::text = '已处理' THEN $6::boolean ELSE penalized END
     WHERE id = $1
     RETURNING reporter_id, target_type, target_id`,
    [reportId, status, result, operatorId, verifyStatus, penalize],
  );
  if (updated.rowCount === 0) throw new ApiError("NOT_FOUND", "举报不存在", 404);

  const report = updated.rows[0];
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('handle_report', $1, $2, 'report', $3)",
    [`处理举报：${result || (penalize ? "核实通过" : "驳回")}`, operatorId, reportId],
  );

  let ownerId: string | null = null;
  if (penalize && status === "已处理" && report.target_type && report.target_id) {
    ownerId = await findTargetOwner(report.target_type, report.target_id);
    if (ownerId) {
      try {
        await applyCredit(ownerId, "REPORT_VERIFIED", `REPORT_${reportId}`, reportId, result || "举报核实通过", operatorId);
      } catch (err) {
        console.warn("[admin] 举报扣分失败", err instanceof Error ? err.message : String(err));
      }
      await applyPenalty(report.target_type, report.target_id, operatorId);
      await notifyUser(ownerId, "系统", `你的内容被举报并核实违规，已下架并扣减信用分`, null, null);
    }
  }

  if (report.reporter_id && status === "已处理") {
    await notifyUser(report.reporter_id, "系统", `你的举报已处理：${result || (penalize ? "核实通过" : "已处理")}`, null, null);
  }
  return { ok: true, penalized: penalize, ownerId };
}

async function findTargetOwner(targetType: string, targetId: string): Promise<string | null> {
  let sql = "";
  if (targetType === "post") sql = "SELECT author_id as owner FROM posts WHERE id = $1";
  else if (targetType === "comment") sql = "SELECT author_id as owner FROM comments WHERE id = $1";
  else if (targetType === "goods") sql = "SELECT seller_id as owner FROM goods WHERE id = $1";
  else if (targetType === "commission") sql = "SELECT publisher_id as owner FROM commissions WHERE id = $1";
  if (!sql) return null;
  const result = await query<{ owner: string | null }>(sql, [targetId]);
  return result.rows[0]?.owner ?? null;
}

async function applyPenalty(targetType: string, targetId: string, operatorId: string): Promise<void> {
  if (targetType === "post") {
    await query("UPDATE posts SET status = 'deleted', updated_at = now() WHERE id = $1", [targetId]);
    await query(
      "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_post', '举报核实删帖', $1, 'post', $2)",
      [operatorId, targetId],
    );
  } else if (targetType === "comment") {
    await query("UPDATE comments SET status = 'deleted', updated_at = now() WHERE id = $1", [targetId]);
    await query(
      "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_comment', '举报核实删评', $1, 'comment', $2)",
      [operatorId, targetId],
    );
  } else if (targetType === "goods") {
    await query("UPDATE goods SET status = '已下架', updated_at = now() WHERE id = $1 AND status <> '已售出'", [targetId]);
    await query(
      "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('offshelf_goods', '举报核实下架', $1, 'goods', $2)",
      [operatorId, targetId],
    );
  }
}

// 管理员下架委托：置为已取消并通知发布人/接单人
export async function offshelfCommission(commissionId: string, operatorId: string): Promise<void> {
  const found = await query<{ id: string; title: string; status: string; publisher_id: string; accepted_by: string | null }>(
    "SELECT id, title, status, publisher_id, accepted_by FROM commissions WHERE id = $1",
    [commissionId],
  );
  if (found.rowCount === 0) throw new ApiError("NOT_FOUND", "委托不存在", 404);
  const commission = found.rows[0];
  if (commission.status === "已取消" || commission.status === "已过期") {
    throw new ApiError("INVALID_STATE", "该委托已关闭", 409);
  }
  await query(
    `UPDATE commissions
     SET status = '已取消', cancel_reason = '管理员下架', cancel_by = $2, updated_at = now()
     WHERE id = $1`,
    [commissionId, operatorId],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('offshelf_commission', '管理员下架委托', $1, 'commission', $2)",
    [operatorId, commissionId],
  );
  await notifyUser(commission.publisher_id, "系统", `你的委托《${commission.title}》已被管理员下架`, "commission", commissionId);
  if (commission.accepted_by) {
    await notifyUser(commission.accepted_by, "系统", `你接单的委托《${commission.title}》已被管理员下架`, "commission", commissionId);
  }
}

// 操作留痕（按动作/关键词筛选）
export async function getAuditLogs(
  page = 1,
  pageSize = 20,
  action?: string,
  kw?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  if (action) {
    params.push(action);
    where.push(`l.action = $${params.length}`);
  }
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(`(l.detail ILIKE $${params.length} OR op.name ILIKE $${params.length} OR l.action ILIKE $${params.length})`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const data = await query(
    `SELECT l.id, l.action, l.detail, l.operator_id, l.target_type, l.target_id, l.ip, l.created_at,
            op.name as operator_name
     FROM audit_logs l LEFT JOIN profiles op ON op.id = l.operator_id
     ${whereClause}
     ORDER BY l.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(
    `SELECT count(*)::int as total FROM audit_logs l LEFT JOIN profiles op ON op.id = l.operator_id ${whereClause}`,
    params,
  );
  return { data: data.rows as Row[], total: total.rows[0].total };
}

/* ===================== 信用管理 ===================== */

interface CreditConfigRow {
  initial: number;
  min: number;
  max: number;
  excellent: number;
  good: number;
  warnThreshold: number;
  lowThreshold: number;
  recoverStreak: number;
  noReviewDays: number;
}

async function readCreditConfig(): Promise<Record<string, unknown>> {
  const result = await query(
    `SELECT initial, min_val as min, max_val as max, excellent, good,
            warn_threshold as warn_threshold, low_threshold as low_threshold,
            recover_streak as recover_streak, no_review_days as no_review_days, updated_at
     FROM credit_config WHERE id = 1`,
  );
  return (result.rows[0] as Record<string, unknown>) ?? {};
}

export async function getCreditOverview(): Promise<Record<string, unknown>> {
  const [rules, config, credits, ruleTop, recent7, logsTotal] = await Promise.all([
    query(
      `SELECT code, name, delta, deduct, enabled, scene, description as description, created_at
       FROM credit_rules ORDER BY code`,
    ),
    readCreditConfig(),
    query<{ credit: number }>("SELECT credit FROM profiles WHERE role = 'user'"),
    query(
      `SELECT rule_code, count(*)::int as count FROM credit_logs
       GROUP BY rule_code ORDER BY count DESC LIMIT 5`,
    ),
    query("SELECT count(*)::int as count FROM credit_logs WHERE ts >= now() - interval '7 days'"),
    query("SELECT count(*)::int as count FROM credit_logs"),
  ]);

  const excellent = Number(config.excellent ?? 85);
  const good = Number(config.good ?? 60);
  const warn = Number(config.warn_threshold ?? 60);
  const low = Number(config.low_threshold ?? 40);
  const dist = { excellent: 0, good: 0, poor: 0, warn: 0, blocked: 0 };
  credits.rows.forEach((row) => {
    const score = Number(row.credit) || 0;
    if (score >= excellent) dist.excellent += 1;
    else if (score >= good) dist.good += 1;
    else dist.poor += 1;
    if (score < warn) dist.warn += 1;
    if (score < low) dist.blocked += 1;
  });

  const lowUsers = await query(
    `SELECT id, name, sid, credit FROM profiles
     WHERE role = 'user' AND credit < $1 ORDER BY credit ASC LIMIT 50`,
    [warn],
  );

  return {
    stats: {
      total: credits.rows.length,
      dist,
      ruleTop: (ruleTop.rows as Row[]).map((row) => [row.rule_code, Number(row.count)]),
      totalLogs: Number(logsTotal.rows[0].count) || 0,
      recent7: Number(recent7.rows[0].count) || 0,
    },
    lowUsers: lowUsers.rows,
    rules: rules.rows,
    config,
  };
}

export async function getCreditLogs(
  page = 1,
  pageSize = 20,
  kw?: string,
  ruleCode?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  if (ruleCode) {
    params.push(ruleCode);
    where.push(`l.rule_code = $${params.length}`);
  }
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(`(p.name ILIKE $${params.length} OR p.sid ILIKE $${params.length})`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const data = await query(
    `SELECT l.id, l.user_id, l.delta, l.before_val, l.after_val, l.rule_code, l.ref_id,
            l.reason, l.operator, l.ts,
            p.name as user_name, p.sid as user_sid, op.name as operator_name
     FROM credit_logs l
     LEFT JOIN profiles p ON p.id = l.user_id
     LEFT JOIN profiles op ON op.id::text = l.operator
     ${whereClause}
     ORDER BY l.ts DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(
    `SELECT count(*)::int as total FROM credit_logs l LEFT JOIN profiles p ON p.id = l.user_id ${whereClause}`,
    params,
  );
  return { data: data.rows as Row[], total: total.rows[0].total };
}

export interface CreditRuleInput {
  code?: string;
  name?: string;
  delta?: number;
  scene?: string;
  description?: string;
  enabled?: boolean;
}

export async function createCreditRule(input: CreditRuleInput, operatorId: string): Promise<void> {
  const code = String(input.code ?? "").trim().toUpperCase();
  const name = String(input.name ?? "").trim();
  if (!/^[A-Z0-9_]{2,40}$/.test(code)) throw new ApiError("VALIDATION_ERROR", "规则编码需为 2~40 位大写字母/数字/下划线", 400);
  if (!name) throw new ApiError("VALIDATION_ERROR", "规则名称必填", 400);
  const delta = Number.isFinite(Number(input.delta)) ? Number(input.delta) : 0;
  const inserted = await query(
    `INSERT INTO credit_rules (code, name, delta, deduct, enabled, scene, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (code) DO NOTHING RETURNING code`,
    [code, name, delta, delta < 0 ? -delta : 0, input.enabled !== false, String(input.scene ?? "其他"), String(input.description ?? "")],
  );
  if (inserted.rowCount === 0) throw new ApiError("DUPLICATE", "规则编码已存在", 409);
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_rule_create', $1, $2, 'credit_rule', $3)",
    [`新增规则 ${code} ${name} delta=${delta}`, operatorId, code],
  );
}

export async function updateCreditRule(code: string, input: CreditRuleInput, operatorId: string): Promise<void> {
  const patch: string[] = [];
  const params: unknown[] = [];
  if (input.name !== undefined) {
    params.push(String(input.name).trim());
    patch.push(`name = $${params.length}`);
  }
  if (input.delta !== undefined) {
    const delta = Number(input.delta) || 0;
    params.push(delta);
    patch.push(`delta = $${params.length}`);
    params.push(delta < 0 ? -delta : 0);
    patch.push(`deduct = $${params.length}`);
  }
  if (input.scene !== undefined) {
    params.push(String(input.scene));
    patch.push(`scene = $${params.length}`);
  }
  if (input.description !== undefined) {
    params.push(String(input.description));
    patch.push(`description = $${params.length}`);
  }
  if (input.enabled !== undefined) {
    params.push(!!input.enabled);
    patch.push(`enabled = $${params.length}`);
  }
  if (!patch.length) throw new ApiError("VALIDATION_ERROR", "没有需要更新的字段", 400);
  params.push(code);
  const result = await query(
    `UPDATE credit_rules SET ${patch.join(", ")} WHERE code = $${params.length} RETURNING code`,
    params,
  );
  if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "规则不存在", 404);
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_rule_update', $1, $2, 'credit_rule', $3)",
    [`更新规则 ${code}`, operatorId, code],
  );
}

export async function deleteCreditRule(code: string, operatorId: string): Promise<void> {
  if (["TRADE_CANCEL", "REPORT_VERIFIED"].includes(code)) {
    throw new ApiError("VALIDATION_ERROR", "核心规则不可删除，可停用", 400);
  }
  const result = await query("DELETE FROM credit_rules WHERE code = $1 RETURNING code", [code]);
  if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "规则不存在", 404);
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_rule_delete', $1, $2, 'credit_rule', $3)",
    [`删除规则 ${code}`, operatorId, code],
  );
}

export async function updateCreditConfig(input: CreditConfigRow, operatorId: string): Promise<void> {
  const { initial, min, max, excellent, good, warnThreshold, lowThreshold, recoverStreak, noReviewDays } = input;
  if (![initial, min, max, excellent, good, warnThreshold, lowThreshold].every((v) => Number.isFinite(Number(v)))) {
    throw new ApiError("VALIDATION_ERROR", "配置项需为数字", 400);
  }
  if (!(Number(min) < Number(max))) throw new ApiError("VALIDATION_ERROR", "最小值需小于最大值", 400);
  if (!(Number(good) < Number(excellent))) throw new ApiError("VALIDATION_ERROR", "良好阈值需小于优秀阈值", 400);
  if (!(Number(lowThreshold) < Number(warnThreshold))) throw new ApiError("VALIDATION_ERROR", "受限门槛需小于预警门槛", 400);
  await query(
    `UPDATE credit_config
     SET initial = $1, min_val = $2, max_val = $3, excellent = $4, good = $5,
         warn_threshold = $6, low_threshold = $7, recover_streak = $8, no_review_days = $9,
         updated_at = now()
     WHERE id = 1`,
    [initial, min, max, excellent, good, warnThreshold, lowThreshold, recoverStreak, noReviewDays],
  );
  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('credit_config_update', $1, $2, 'credit_config', '1')",
    [`信用配置：初始 ${initial}，范围 ${min}~${max}，优秀≥${excellent}，良好≥${good}，预警<${warnThreshold}，受限<${lowThreshold}`, operatorId],
  );
}

/* ===================== 实名认证 ===================== */

// 实名认证列表（支持按状态筛选 + 关键词搜索）
export async function getRealNameList(
  page = 1,
  pageSize = 20,
  status?: string,
  kw?: string,
): Promise<ListResult> {
  const where: string[] = ["role <> 'admin'"];
  const params: unknown[] = [];
  if (status && ["未提交", "待审核", "已通过", "已驳回"].includes(status)) {
    params.push(status);
    where.push(`real_name_status = $${params.length}`);
  }
  if (kw) {
    params.push(`%${kw}%`);
    where.push(`(name ILIKE $${params.length} OR sid ILIKE $${params.length})`);
  }
  const whereClause = "WHERE " + where.join(" AND ");
  const data = await query(
    `SELECT id, name, sid, class_name, phone, id_card_type, id_card_no,
            real_name_status, real_name_submit_at, real_name_audit_at, real_name_reject_reason
     FROM profiles ${whereClause}
     ORDER BY real_name_submit_at DESC NULLS LAST, created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const totalResult = await query(`SELECT count(*)::int as total FROM profiles ${whereClause}`, params);
  return { data: data.rows as Row[], total: totalResult.rows[0].total };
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

/* ===================== 委托争议仲裁 ===================== */

// 仲裁列表：默认按待处理优先、时间倒序
export async function getArbitrations(
  page = 1,
  pageSize = 20,
  status?: string,
  kw?: string,
): Promise<ListResult> {
  const params: unknown[] = [];
  const where: string[] = [];
  if (status === "待处理" || status === "已判定") {
    params.push(status);
    where.push(`a.status = $${params.length}`);
  }
  const like = kwLike(kw);
  if (like) {
    params.push(like);
    where.push(`(c.title ILIKE $${params.length} OR c.order_no ILIKE $${params.length}
      OR pp.name ILIKE $${params.length} OR pa.name ILIKE $${params.length}
      OR a.reason ILIKE $${params.length})`);
  }
  const whereClause = where.length ? "WHERE " + where.join(" AND ") : "";
  const from = `FROM commission_arbitrations a
    JOIN commissions c ON c.id = a.commission_id
    LEFT JOIN profiles pp ON pp.id = c.publisher_id
    LEFT JOIN profiles pa ON pa.id = c.accepted_by
    LEFT JOIN profiles ap ON ap.id = a.applicant_id`;
  const data = await query(
    `SELECT a.id, a.commission_id, a.applicant_id, a.reason, a.status, a.result, a.decision_note,
            a.admin_id, a.decided_at, a.created_at,
            c.title, c.order_no, c.status as commission_status, c.price,
            pp.name as publisher_name, pp.id as publisher_id,
            pa.name as accepted_name, pa.id as accepted_id,
            ap.name as applicant_name
     ${from} ${whereClause}
     ORDER BY (a.status = '待处理') DESC, a.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offsetOf(page, pageSize)],
  );
  const total = await query(`SELECT count(*)::int as total ${from} ${whereClause}`, params);
  return { data: data.rows as Row[], total: total.rows[0].total };
}

// 仲裁详情：争议订单信息 + 交付凭证 + 取消申请 + 双方聊天记录
export async function getArbitrationDetail(arbitrationId: string): Promise<Record<string, unknown>> {
  const result = await query(
    `SELECT a.*, c.title, c.order_no, c.description, c.category, c.price, c.status as commission_status,
            c.deadline, c.publisher_id, c.accepted_by, c.dm_conversation_id,
            pp.name as publisher_name, pp.sid as publisher_sid,
            pa.name as accepted_name, pa.sid as accepted_sid,
            ap.name as applicant_name
     FROM commission_arbitrations a
     JOIN commissions c ON c.id = a.commission_id
     LEFT JOIN profiles pp ON pp.id = c.publisher_id
     LEFT JOIN profiles pa ON pa.id = c.accepted_by
     LEFT JOIN profiles ap ON ap.id = a.applicant_id
     WHERE a.id = $1`,
    [arbitrationId],
  );
  const row = result.rows[0] as Row | undefined;
  if (!row) throw new ApiError("NOT_FOUND", "仲裁记录不存在", 404);

  const commissionId = String(row.commission_id);
  const [submissions, cancels, chat] = await Promise.all([
    query(
      `SELECT s.id, s.submitter_id, s.proof_text, s.proof_images, s.status, s.reject_reason,
              s.reviewed_at, s.created_at, p.name as submitter_name
       FROM commission_submissions s LEFT JOIN profiles p ON p.id = s.submitter_id
       WHERE s.commission_id = $1 ORDER BY s.created_at DESC LIMIT 30`,
      [commissionId],
    ),
    query(
      `SELECT r.id, r.requester_id, r.reason, r.status, r.respond_note, r.responded_at, r.created_at,
              p.name as requester_name
       FROM commission_cancel_requests r LEFT JOIN profiles p ON p.id = r.requester_id
       WHERE r.commission_id = $1 ORDER BY r.created_at DESC LIMIT 30`,
      [commissionId],
    ),
    row.dm_conversation_id
      ? query(
        `SELECT m.id, m.sender_id, m.receiver_id, m.msg_type, m.content, m.created_at, p.name as sender_name
         FROM dm_messages m LEFT JOIN profiles p ON p.id = m.sender_id
         WHERE m.conversation_id = $1 ORDER BY m.created_at ASC LIMIT 200`,
        [String(row.dm_conversation_id)],
      )
      : Promise.resolve({ rows: [] as Row[] }),
  ]);

  const chatRows = (chat.rows as Row[]).map((msg) => {
    const content = String(msg.content ?? "");
    return {
      ...msg,
      content: msg.msg_type === "image" ? "[图片]" : content.slice(0, 500),
      contentPreview: content.slice(0, 500),
    };
  });

  return {
    arbitration: row,
    submissions: submissions.rows,
    cancelRequests: cancels.rows,
    chat: chatRows,
  };
}

// 仲裁判定：确认完成 / 取消订单，并通知双方、记审计
export async function decideArbitration(
  arbitrationId: string,
  result: "确认完成" | "取消订单",
  note: string,
  operatorId: string,
): Promise<Record<string, unknown>> {
  const detail = await query<{ commission_id: string; status: string; publisher_id: string; accepted_by: string | null; title: string }>(
    `SELECT a.commission_id, a.status, c.publisher_id, c.accepted_by, c.title
     FROM commission_arbitrations a JOIN commissions c ON c.id = a.commission_id
     WHERE a.id = $1`,
    [arbitrationId],
  );
  const row = detail.rows[0];
  if (!row) throw new ApiError("NOT_FOUND", "仲裁记录不存在", 404);
  if (row.status !== "待处理") throw new ApiError("INVALID_STATE", "该仲裁已判定，请刷新后重试", 409);

  const nextStatus = result === "确认完成" ? "已完成" : "已取消";
  const updated = await query(
    `UPDATE commissions
     SET status = $2::commission_status, updated_at = now(),
         timeline = coalesce(timeline, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', $2::text, 'ts', (extract(epoch from now()) * 1000)::bigint))
     WHERE id = $1 RETURNING status`,
    [row.commission_id, nextStatus],
  );
  if (updated.rowCount === 0) throw new ApiError("NOT_FOUND", "委托不存在", 404);

  await query(
    `UPDATE commission_arbitrations
     SET status = '已判定', result = $2, decision_note = $3, admin_id = $4, decided_at = now()
     WHERE id = $1 AND status = '待处理'`,
    [arbitrationId, result, note, operatorId],
  );

  await query(
    "INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('arbitration_decide', $1, $2, 'commission', $3)",
    [`仲裁判定：${result}${note ? "｜" + note : ""}`, operatorId, row.commission_id],
  );

  const content = `委托《${row.title}》的仲裁已判定：${result}${note ? `（${note}）` : ""}`;
  await notifyUser(row.publisher_id, "订单状态", content, "commission", row.commission_id);
  if (row.accepted_by) {
    await notifyUser(row.accepted_by, "订单状态", content, "commission", row.commission_id);
  }

  return { commissionStatus: nextStatus, result };
}
