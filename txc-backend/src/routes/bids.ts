// routes/bids.ts —— 接单申请专用接口
// POST /api/bids/:id/withdraw —— 接单者撤回自己尚未被选中的接单申请
// POST /api/bids/:id/reapply  —— 撤回/未被选中后重新提交接单申请（复用同一条记录）

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { withdrawBid, reapplyBid } from "../services/bidService.js";
import { ok, ApiError } from "../utils/response.js";

export async function bidsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/bids/:id/withdraw", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少申请 id", 400);
    const data = await withdrawBid(id, user.id);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/bids/:id/reapply", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少申请 id", 400);
    const body = (req.body || {}) as { quote?: number | string; note?: string };
    const data = await reapplyBid(id, user.id, Number(body.quote), String(body.note || ""));
    return reply.code(200).send(ok(data));
  });
}
