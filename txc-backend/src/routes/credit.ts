// routes/credit.ts —— 信用分变动受信入口
// 非管理员只允许：给自己加减分，或凭真实交易/评价记录给对手方加/扣分

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";
import { query } from "../db/pool.js";
import { applyCredit, getCredit } from "../services/creditService.js";

const TRADE_RULES = new Set(["GOOD_REVIEW", "CONTINUOUS_GOOD", "ORDER_DONE"]);

export async function creditRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/credit/apply", async (req, reply) => {
    const user = await requireUser(req);
    const body = readJson(req.body);
    const userId = typeof body.userId === "string" ? body.userId : "";
    const ruleCode = typeof body.ruleCode === "string" ? body.ruleCode : "";
    const idempotentKey = typeof body.idempotentKey === "string" ? body.idempotentKey : "";
    const refId = typeof body.refId === "string" ? body.refId : undefined;
    const reason = typeof body.reason === "string" ? body.reason : "";
    if (!userId || !ruleCode || !idempotentKey) {
      throw new ApiError("VALIDATION_ERROR", "缺少 userId / ruleCode / idempotentKey", 400);
    }

    if (user.role !== "admin" && userId !== user.id) {
      if (!TRADE_RULES.has(ruleCode)) {
        throw new ApiError("FORBIDDEN", "无权调整其他用户的信用分", 403);
      }
      if (ruleCode === "ORDER_DONE") {
        if (!refId) throw new ApiError("VALIDATION_ERROR", "缺少订单 id", 400);
        const r = await query(
          "SELECT 1 FROM commissions WHERE id = $1 AND accepted_by = $2 AND status = '已完成'",
          [refId, userId],
        );
        if (r.rowCount === 0) throw new ApiError("FORBIDDEN", "订单不存在或未完成", 403);
      } else {
        const r = await query(
          "SELECT 1 FROM reviews WHERE to_user = $1 AND from_user = $2",
          [userId, user.id],
        );
        if (r.rowCount === 0) throw new ApiError("FORBIDDEN", "没有对应的评价记录", 403);
      }
    }

    const result = await applyCredit(userId, ruleCode, idempotentKey, refId, reason, user.id);
    const credit = await getCredit(userId);
    return reply.code(200).send(ok({ ...result, credit }));
  });
}
