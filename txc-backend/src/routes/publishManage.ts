// routes/publishManage.ts —— 已发布内容的作者编辑 / 删除接口
// PATCH/DELETE /api/posts/:id       作者编辑（24 小时内）/ 软删除
// PATCH/DELETE /api/commissions/:id 委托人编辑 / 删除（仅「待接单」且编辑限 24 小时内）
// PATCH/DELETE /api/goods/:id       卖家编辑 / 删除（仅「在售」且无有效预订，编辑限 24 小时内）

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { readJson } from "../utils/validate.js";
import { ok, ApiError } from "../utils/response.js";
import {
  deleteCommission,
  deleteGoods,
  deletePost,
  editCommission,
  editGoods,
  editPost,
} from "../services/publishManageService.js";

function idFrom(params: unknown): string {
  const id = (params as { id?: string } | undefined)?.id;
  if (!id) throw new ApiError("VALIDATION_ERROR", "缺少记录 id", 400);
  return id;
}

export async function publishManageRoutes(app: FastifyInstance): Promise<void> {
  app.patch("/api/posts/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await editPost(idFrom(req.params), user, readJson(req.body));
    return reply.code(200).send(ok(data));
  });

  app.delete("/api/posts/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await deletePost(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.patch("/api/commissions/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await editCommission(idFrom(req.params), user, readJson(req.body));
    return reply.code(200).send(ok(data));
  });

  app.delete("/api/commissions/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await deleteCommission(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });

  app.patch("/api/goods/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await editGoods(idFrom(req.params), user, readJson(req.body));
    return reply.code(200).send(ok(data));
  });

  app.delete("/api/goods/:id", async (req, reply) => {
    const user = await requireUser(req);
    const data = await deleteGoods(idFrom(req.params), user);
    return reply.code(200).send(ok(data));
  });
}
