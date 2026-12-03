// routes/admin.ts —— 后台管理路由（12 个 /api/admin/*，全部 requireAdmin）

import { FastifyInstance } from "fastify";
import { requireAdmin } from "../middlewares/auth.js";
import { readJson, pagination } from "../utils/validate.js";
import { ok, page } from "../utils/response.js";
import {
  getStats, getContentList, getUsers, setUserBanned, adjustCredit,
  getOrders, getReports, handleReport, getAuditLogs,
  getRealNameList, getRealNameDetail, approveRealName, rejectRealName,
} from "../services/adminService.js";
import { query } from "../db/pool.js";
import { ApiError } from "../utils/response.js";

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/admin/stats
  app.get("/api/admin/stats", async (req, reply) => {
    await requireAdmin(req);
    const data = await getStats();
    return reply.code(200).send(ok(data));
  });

  // GET /api/admin/content
  app.get("/api/admin/content", async (req, reply) => {
    await requireAdmin(req);
    const { page: p, pageSize: s } = pagination((req.query as Record<string, unknown>).page, (req.query as Record<string, unknown>).pageSize);
    const result = await getContentList(p, s);
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // DELETE /api/admin/posts/:id
  app.delete("/api/admin/posts/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE posts SET status = 'deleted' WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_post', '管理员删帖', $1, 'post', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // DELETE /api/admin/comments/:id
  app.delete("/api/admin/comments/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE comments SET status = 'deleted' WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('delete_comment', '管理员删评论', $1, 'comment', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // PATCH /api/admin/goods/:id/offshelf
  app.patch("/api/admin/goods/:id/offshelf", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    await query("UPDATE goods SET status = '已下架' WHERE id = $1", [id]);
    await query("INSERT INTO audit_logs (action, detail, operator_id, target_type, target_id) VALUES ('offshelf_goods', '管理员下架商品', $1, 'goods', $2)", [admin.id, id]);
    return reply.code(200).send(ok({ ok: true }));
  });

  // GET /api/admin/users
  app.get("/api/admin/users", async (req, reply) => {
    await requireAdmin(req);
    const { page: p, pageSize: s } = pagination((req.query as Record<string, unknown>).page, (req.query as Record<string, unknown>).pageSize);
    const result = await getUsers(p, s);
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

  // GET /api/admin/orders
  app.get("/api/admin/orders", async (req, reply) => {
    await requireAdmin(req);
    const { page: p, pageSize: s } = pagination((req.query as Record<string, unknown>).page, (req.query as Record<string, unknown>).pageSize);
    const result = await getOrders(p, s);
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/reports
  app.get("/api/admin/reports", async (req, reply) => {
    await requireAdmin(req);
    const { page: p, pageSize: s } = pagination((req.query as Record<string, unknown>).page, (req.query as Record<string, unknown>).pageSize);
    const result = await getReports(p, s);
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // PATCH /api/admin/reports/:id
  app.patch("/api/admin/reports/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    await handleReport(id, body.status === "已处理" ? "已处理" : "待处理", String(body.result ?? ""), admin.id);
    return reply.code(200).send(ok({ ok: true }));
  });

  // GET /api/admin/audit-logs
  app.get("/api/admin/audit-logs", async (req, reply) => {
    await requireAdmin(req);
    const { page: p, pageSize: s } = pagination((req.query as Record<string, unknown>).page, (req.query as Record<string, unknown>).pageSize);
    const result = await getAuditLogs(p, s);
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/realname-list（实名认证列表，支持 status 筛选 + kw 搜索）
  app.get("/api/admin/realname-list", async (req, reply) => {
    await requireAdmin(req);
    const q = req.query as Record<string, unknown>;
    const { page: p, pageSize: s } = pagination(q.page, q.pageSize);
    const status = typeof q.status === "string" ? q.status : undefined;
    const kw = typeof q.kw === "string" ? q.kw : undefined;
    const result = await getRealNameList(p, s, status, kw);
    return reply.code(200).send(page(result.data, { page: p, pageSize: s, total: result.total }));
  });

  // GET /api/admin/realname-detail/:userId
  app.get("/api/admin/realname-detail/:userId", async (req, reply) => {
    const admin = await requireAdmin(req);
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
}