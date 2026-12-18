// routes/bids.ts —— 接单申请专用接口
// POST /api/bids/:id/withdraw —— 接单者撤回自己尚未被选中的接单申请

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { withdrawBid } from "../services/bidService.js";
import { ok, ApiError } from "../utils/response.js";

export async function bidsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/bids/:id/withdraw", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少申请 id", 400);
    const data = await withdrawBid(id, user.id);
    return reply.code(200).send(ok(data));
  });
}
