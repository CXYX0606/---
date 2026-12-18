// routes/commissions.ts —— 委托专用接口
// POST /api/commissions/:id/grab —— 急单一键接单（服务端原子抢占，只有一人能成功）

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { grabUrgentCommission } from "../services/commissionGrabService.js";
import { ok, ApiError } from "../utils/response.js";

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
}
