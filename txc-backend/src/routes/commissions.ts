// routes/commissions.ts —— 委托专用接口
// POST /api/commissions/:id/grab                   —— 急单一键接单（服务端原子抢占）
// POST /api/commissions/:id/select-bidder         —— 委托人选定接单人（进入进行中 + 自动建会话）
// POST /api/commissions/:id/submit-completion     —— 接单人提交完成（进入待核验）
// POST /api/commissions/:id/review-completion     —— 委托人确认完成 / 驳回
// POST /api/commissions/:id/cancel-request        —— 任一方发起取消申请
// POST /api/commissions/:id/cancel-request/respond—— 对方同意 / 拒绝取消申请
// POST /api/commissions/:id/arbitration           —— 任一方申请后台仲裁
// GET  /api/commissions/:id/flow                  —— 委托流程快照（双方与管理员）

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { grabUrgentCommission } from "../services/commissionGrabService.js";
import {
  getCommissionFlow, requestArbitration, requestCancel, respondCancel, reviewCompletion, selectBidder, submitCompletion,
} from "../services/commissionFlowService.js";
import { ok, ApiError } from "../utils/response.js";
import { readJson } from "../utils/validate.js";

export async function commissionRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/commissions/:id/grab", async (req, reply) => {
    const user = await requireUser(req);
    if (!user.verified && user.role !== "admin") {
      throw new ApiError("NOT_VERIFIED", "接单前请先完成实名认证", 403);
    }
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少委托 id", 400);
    const data = await grabUrgentCommission(id, user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/select-bidder", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const bidId = String(body.bidId ?? body.bid_id ?? "");
    if (!bidId) throw new ApiError("VALIDATION_ERROR", "缺少接单申请 id", 400);
    const data = await selectBidder(id, bidId, user);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/submit-completion", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const data = await submitCompletion(id, user, readJson(req.body));
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/review-completion", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const data = await reviewCompletion(id, user, String(body.action ?? ""), body.reason);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/cancel-request", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const data = await requestCancel(id, user, body.reason);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/cancel-request/respond", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const requestId = String(body.requestId ?? body.request_id ?? "");
    if (!requestId) throw new ApiError("VALIDATION_ERROR", "缺少取消申请 id", 400);
    const data = await respondCancel(id, user, requestId, body.agree === true, body.note);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/commissions/:id/arbitration", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const body = readJson(req.body);
    const data = await requestArbitration(id, user, body.reason);
    return reply.code(200).send(ok(data));
  });

  app.get("/api/commissions/:id/flow", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const data = await getCommissionFlow(id, user);
    return reply.code(200).send(ok(data));
  });
}
