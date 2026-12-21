// routes/admin.ts —— 后台管理路由（/api/admin/*，全部 requireAdmin）
// 列表统一支持服务端分页 + 关键词/状态筛选；操作类接口写审计日志并通知相关用户

import { FastifyInstance } from "fastify";
import { requireAdmin } from "../middlewares/auth.js";
import { readJson, pagination } from "../utils/validate.js";
import { ok, page } from "../utils/response.js";
import {
  getStats, getContentList, getCommentList, getUsers, setUserBanned, adjustCredit,
  getOrders, getReports, handleReport, getAuditLogs, offshelfCommission,
  getCreditOverview, getCreditLogs, createCreditRule, updateCreditRule, deleteCreditRule, updateCreditConfig,
  getRealNameList, getRealNameDetail, approveRealName, rejectRealName,
  getArbitrations, getArbitrationDetail, decideArbitration,
} from "../services/adminService.js";
import { query } from "../db/pool.js";
import { ApiError } from "../utils/response.js";

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/admin/stats
  app.get("/api/admin/stats", async (req, reply) => {
    await requireAdmin(req);
    const data = await getStats();
    return reply.code(200).send(ok(data));
  });

  // GET /api/admin/content?page=&pageSize=&kw=&status=
  app.get("/api/admin/content", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getContentList(p, s, text(q.kw), text(q.status));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/comments?page=&pageSize=&kw=
  app.get("/api/admin/comments", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getCommentList(p, s, text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // DELETE /api/admin/posts/:id
  app.delete("/api/admin/posts/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE posts SET status = 'deleted', updated_at = now() WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_post', '管理员删帖', $1, 'post', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // DELETE /api/admin/comments/:id
  app.delete("/api/admin/comments/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE comments SET status = 'deleted', updated_at = now() WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_comment', '管理员删评论', $1, 'comment', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/goods/:id/offshelf
  app.patch("/api/admin/goods/:id/offshelf", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE goods SET status = '已下架', updated_at = now() WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('offshelf_goods', '管理员下架商品', $1, 'goods', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/commissions/:id/offshelf
  app.patch("/api/admin/commissions/:id/offshelf", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await offshelfCommission(id, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // GET /api/admin/users?page=&pageSize=&kw=&status=
  app.get("/api/admin/users", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getUsers(p, s, text(q.kw), text(q.status));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // PATCH /api/admin/users/:id/ban
  app.patch("/api/admin/users/:id/ban", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    await setUserBanned(id, !!body.banned, String(body.reason ?? ""), admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/users/:id/credit
  app.patch("/api/admin/users/:id/credit", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const delta = Number(body.delta);
    if (!Number.isFinite(delta)) throw new ApiError("VALIDATION_ERROR", "delta 需为数字", 400);
    await adjustCredit(id, delta, String(body.reason ?? ""), admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // GET /api/admin/orders?page=&pageSize=&type=commission|goods&status=&kw=
  app.get("/api/admin/orders", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const type = text(q.type) === "goods" ? "goods" : "commission";
    const result = await getOrders(p, s, type, text(q.status), text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/reports?page=&pageSize=&status=&type=&kw=
  app.get("/api/admin/reports", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getReports(p, s, text(q.status), text(q.type), text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // PATCH /api/admin/reports/:id { status, result, penalize }
  app.patch("/api/admin/reports/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const status = body.status === "已处理" ? "已处理" : "待处理";
    const result = await handleReport(id, status, String(body.result ?? ""), admin.id, body.penalize === true);
    return reply.code(200).send(ok(result));
  });

  // GET /api/admin/audit-logs?page=&pageSize=&action=&kw=
  app.get("/api/admin/audit-logs", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getAuditLogs(p, s, text(q.action), text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  /* ===================== 信用管理 ===================== */

  // GET /api/admin/credit/overview
  app.get("/api/admin/credit/overview", async (req, reply) => {
    await requireAdmin(req);
    const data = await getCreditOverview();
    return reply.code(200).send(ok(data));
  });

  // GET /api/admin/credit/logs?page=&pageSize=&kw=&ruleCode=
  app.get("/api/admin/credit/logs", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getCreditLogs(p, s, text(q.kw), text(q.ruleCode));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // POST /api/admin/credit/rules
  app.post("/api/admin/credit/rules", async (req, reply) => {
    const admin = await requireAdmin(req);
    const body = readJson(req.body);
    await createCreditRule({
      code: String(body.code ?? ""),
      name: String(body.name ?? ""),
      delta: Number(body.delta) || 0,
      scene: String(body.scene ?? "其他"),
      description: String(body.desc ?? body.description ?? ""),
      enabled: body.enabled !== false,
    }, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/credit/rules/:code
  app.patch("/api/admin/credit/rules/:code", async (req, reply) => {
    const admin = await requireAdmin(req);
    const code = (req.params as Record<string, unknown>).code as string;
    const body = readJson(req.body);
    await updateCreditRule(code, {
      name: body.name === undefined ? undefined : String(body.name),
      delta: body.delta === undefined ? undefined : Number(body.delta) || 0,
      scene: body.scene === undefined ? undefined : String(body.scene),
      description: body.desc === undefined && body.description === undefined
        ? undefined
        : String(body.desc ?? body.description ?? ""),
      enabled: body.enabled === undefined ? undefined : !!body.enabled,
    }, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // DELETE /api/admin/credit/rules/:code
  app.delete("/api/admin/credit/rules/:code", async (req, reply) => {
    const admin = await requireAdmin(req);
    const code = (req.params as Record<string, unknown>).code as string;
    await deleteCreditRule(code, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/credit/config
  app.patch("/api/admin/credit/config", async (req, reply) => {
    const admin = await requireAdmin(req);
    const body = readJson(req.body);
    await updateCreditConfig({
      initial: Number(body.initial),
      min: Number(body.min ?? body.minVal),
      max: Number(body.max ?? body.maxVal),
      excellent: Number(body.excellent),
      good: Number(body.good),
      warnThreshold: Number(body.warnThreshold ?? body.warn_threshold),
      lowThreshold: Number(body.lowThreshold ?? body.low_threshold),
      recoverStreak: Number(body.recoverStreak ?? body.recover_streak ?? 3),
      noReviewDays: Number(body.noReviewDays ?? body.no_review_days ?? 7),
    }, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  /* ===================== 实名认证 ===================== */

  // GET /api/admin/realname-list（实名认证列表，支持 status 筛选 + kw 搜索）
  app.get("/api/admin/realname-list", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getRealNameList(p, s, text(q.status), text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/realname-detail/:userId
  app.get("/api/admin/realname-detail/:userId", async (req, reply) => {
    await requireAdmin(req);
    const userId = (req.params as Record<string, unknown>).userId as string;
    const data = await getRealNameDetail(userId);
    if (!data) throw new ApiError("NOT_FOUND", "用户不存在", 404);
    return reply.code(200).send(ok(data));
  });

  // POST /api/admin/realname-approve { userId }
  app.post("/api/admin/realname-approve", async (req, reply) => {
    const admin = await requireAdmin(req);
    const body = readJson(req.body);
    const userId = body.userId;
    if (typeof userId !== "string" || !userId) {
      throw new ApiError("VALIDATION_ERROR", "缺少 userId", 400);
    }
    await approveRealName(userId, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // POST /api/admin/realname-reject { userId, reason }
  app.post("/api/admin/realname-reject", async (req, reply) => {
    const admin = await requireAdmin(req);
    const body = readJson(req.body);
    const userId = body.userId;
    const reason = body.reason;
    if (typeof userId !== "string" || !userId) {
      throw new ApiError("VALIDATION_ERROR", "缺少 userId", 400);
    }
    if (typeof reason !== "string" || !reason.trim()) {
      throw new ApiError("VALIDATION_ERROR", "请填写驳回原因", 400);
    }
    await rejectRealName(userId, reason, admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  /* ===================== 委托争议仲裁 ===================== */

  // GET /api/admin/arbitrations?page=&pageSize=&status=&kw=
  app.get("/api/admin/arbitrations", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const result = await getArbitrations(p, s, text(q.status), text(q.kw));
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/arbitrations/:id —— 争议订单 + 凭证 + 聊天记录
  app.get("/api/admin/arbitrations/:id", async (req, reply) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    const data = await getArbitrationDetail(id);
    return reply.code(200).send(ok(data));
  });

  // POST /api/admin/arbitrations/:id/decide { result: 确认完成|取消订单, note }
  app.post("/api/admin/arbitrations/:id/decide", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const result = body.result;
    if (result !== "确认完成" && result !== "取消订单") {
      throw new ApiError("VALIDATION_ERROR", "判定结果需为「确认完成」或「取消订单」", 400);
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
    const data = await decideArbitration(id, result, note, admin.id);
    return reply.code(200).send(ok(data));
  });
}
