// routes/goodsReservation.ts —— 闲置预订相关专用接口
// POST /api/goods/:id/cancel-reservation —— 卖家或买家手动取消预订，物品回到「在售」
// POST /api/wants/:id/withdraw           —— 买家撤回自己的预订申请

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { cancelReservation, withdrawWant } from "../services/reservationService.js";
import { ok, ApiError } from "../utils/response.js";

export async function goodsReservationRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/goods/:id/cancel-reservation", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少物品 id", 400);
    const data = await cancelReservation(id, user.id);
    return reply.code(200).send(ok(data));
  });

  app.post("/api/wants/:id/withdraw", async (req, reply) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    if (!id) throw new ApiError("VALIDATION_ERROR", "缺少申请 id", 400);
    const data = await withdrawWant(id, user.id);
    return reply.code(200).send(ok(data));
  });
}
